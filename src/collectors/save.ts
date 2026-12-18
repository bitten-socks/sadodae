// 수집 결과를 DB에 넣는다. 가격 원본은 넣기만 하고 지우거나 고치지 않는다 (spec §9-4).
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import catalogJson from "../../data/catalog.json";
import { toMatchProducts, type CatalogEntry } from "../catalog/aliases";
import { createMatcher, type MatchAlias } from "../catalog/match";
import { collectRuns, fxRates, prices, productAliases, products, stores } from "../db/schema";
import type { FxRow } from "./fx";
import type { KnownAliases, Matcher, MatchResult } from "./pipeline";
import type { CatalogProductLite } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = PostgresJsDatabase<any>;

export interface CatalogState {
  products: CatalogProductLite[];
  matcher: Matcher;
  withoutImage: Set<string>;
  knownFor(sourceId: string): KnownAliases;
}

/** DB의 products·product_aliases로 매칭기를 만든다 (공용 이름 별칭 + 수집기가 넣은 출처별 별칭). */
export async function loadCatalog(db: Db): Promise<CatalogState> {
  const rows = await db.select().from(products).orderBy(products.catalogNo);
  const aliasRows = await db.select().from(productAliases);

  // 변형 표시·제외 단어 검사에는 원래 표기가 필요하므로 카탈로그 원본(시드와 같은 파일)에서 만든다.
  // DB에 없는 제품(catalog.json에 넣고 시드를 안 돌린 경우)은 매칭하지 않는다. 가격 저장이 FK로 실패하지 않게.
  const dbIds = new Set(rows.map((p) => p.id));
  const matchProducts = toMatchProducts(catalogJson as CatalogEntry[]).filter((p) => dbIds.has(p.id));
  const missing = (catalogJson as CatalogEntry[]).filter((e) => !dbIds.has(e.id)).map((e) => e.id);
  if (missing.length > 0) console.warn(`catalog.json에 있지만 DB에 없는 제품(npm run db:seed 필요): ${missing.join(", ")}`);
  const aliases: MatchAlias[] = aliasRows.map((a) => ({
    productId: a.productId,
    sourceId: a.sourceId,
    kind: a.kind,
    value: a.value,
  }));

  return {
    products: rows.map((p) => ({
      id: p.id,
      catalogNo: p.catalogNo,
      category: p.category,
      brand: p.brand,
      nameJa: p.nameJa,
      nameEn: p.nameEn,
      nameKo: p.nameKo,
      volumeMl: p.volumeMl,
    })),
    matcher: createMatcher(matchProducts, aliases),
    withoutImage: new Set(rows.filter((p) => !p.imageUrl).map((p) => p.id)),
    knownFor(sourceId) {
      return {
        skus: new Set(aliasRows.filter((a) => a.kind === "source_sku" && a.sourceId === sourceId).map((a) => a.value)),
        jans: new Set(
          aliasRows.filter((a) => a.kind === "jan" && (a.sourceId === sourceId || !a.sourceId)).map((a) => a.value),
        ),
      };
    },
  };
}

export async function startRun(db: Db, sourceId: string): Promise<number> {
  // 이전 실행이 중간에 죽어(시간 초과 등) running으로 남았으면 failed로 닫는다.
  await db
    .update(collectRuns)
    .set({ status: "failed", finishedAt: new Date(), error: "끝나지 않음 (프로세스 중단)" })
    .where(and(eq(collectRuns.sourceId, sourceId), eq(collectRuns.status, "running")));
  const [row] = await db.insert(collectRuns).values({ sourceId }).returning({ id: collectRuns.id });
  return row.id;
}

export async function finishRun(
  db: Db,
  runId: number,
  status: "ok" | "partial" | "failed",
  stats: { fetched: number; matched: number; productsCovered: number },
  error: string | null,
) {
  await db
    .update(collectRuns)
    .set({ status, finishedAt: new Date(), ...stats, error })
    .where(eq(collectRuns.id, runId));
}

/** 직전 성공 실행에서 가격이 생긴 제품 수. 없으면 null. */
export async function previousCovered(db: Db, sourceId: string, excludeRunId: number): Promise<number | null> {
  const [row] = await db
    .select({ n: collectRuns.productsCovered })
    .from(collectRuns)
    .where(and(eq(collectRuns.sourceId, sourceId), eq(collectRuns.status, "ok"), sql`${collectRuns.id} <> ${excludeRunId}`))
    .orderBy(desc(collectRuns.startedAt))
    .limit(1);
  return row?.n ?? null;
}

/**
 * 한 트랜잭션으로 매장·가격·별칭·이미지를 넣는다.
 * 같은 날 다시 돌리면 prices_daily_key에 걸려 기존 행을 그대로 둔다 (먼저 받은 값이 원본).
 */
export async function saveResult(
  db: Db,
  args: { sourceId: string; runId: number; collectedOn: string; sourceName: string; result: MatchResult },
): Promise<{ inserted: number }> {
  const { sourceId, runId, collectedOn, sourceName, result } = args;
  return db.transaction(async (tx) => {
    const storeIds = new Map<string, number>();
    if (result.stores.length > 0) {
      const rows = await tx
        .insert(stores)
        .values(result.stores.map((s) => ({ sourceId, code: s.code, name: s.name, url: s.url ?? null })))
        .onConflictDoUpdate({
          target: [stores.sourceId, stores.code],
          set: { name: sql`excluded.name`, url: sql`excluded.url` },
        })
        .returning({ id: stores.id, code: stores.code });
      for (const r of rows) storeIds.set(r.code, r.id);
    }

    let inserted = 0;
    const CHUNK = 500;
    for (let i = 0; i < result.matched.length; i += CHUNK) {
      const values = result.matched.slice(i, i + CHUNK).map(({ productId, offer }) => ({
        productId,
        sourceId,
        storeId: offer.store ? (storeIds.get(offer.store.code) ?? null) : null,
        runId,
        collectedOn,
        currency: offer.currency,
        price: offer.price,
        listPrice: offer.listPrice ?? null,
        memberPrice: offer.memberPrice ?? null,
        kind: "online" as const,
        taxIncluded: offer.taxIncluded ?? null,
        sourceSku: offer.sku,
        sourceName: offer.name,
        url: offer.url ?? null,
      }));
      const rows = await tx.insert(prices).values(values).onConflictDoNothing().returning({ id: prices.id });
      inserted += rows.length;
    }

    if (result.newAliases.length > 0) {
      await tx.insert(productAliases).values(result.newAliases).onConflictDoNothing();
    }

    for (const img of result.images) {
      await tx
        .update(products)
        .set({
          imageUrl: img.imageUrl,
          imageSource: img.pageUrl ? `${sourceName} ${img.pageUrl}` : sourceName,
          updatedAt: new Date(),
        })
        .where(and(eq(products.id, img.productId), isNull(products.imageUrl)));
    }

    return { inserted };
  });
}

/** 환율을 넣는다. 같은 날짜·통화가 이미 있으면 그대로 둔다. */
export async function saveFx(db: Db, rows: FxRow[]): Promise<number> {
  if (rows.length === 0) return 0;
  const inserted = await db.insert(fxRates).values(rows).onConflictDoNothing().returning({ q: fxRates.quote });
  return inserted.length;
}

/** 오늘 가격이 하나도 없는 제품 (실행 요약용). */
export async function productsWithoutPrice(db: Db, collectedOn: string, sourceIds: string[]): Promise<string[]> {
  if (sourceIds.length === 0) return [];
  const covered = await db
    .selectDistinct({ id: prices.productId })
    .from(prices)
    .where(and(eq(prices.collectedOn, collectedOn), inArray(prices.sourceId, sourceIds), isNull(prices.voidedAt)));
  const coveredSet = new Set(covered.map((r) => r.id));
  const all = await db.select({ id: products.id, no: products.catalogNo }).from(products).orderBy(products.catalogNo);
  return all.filter((p) => !coveredSet.has(p.id)).map((p) => `#${p.no} ${p.id}`);
}

