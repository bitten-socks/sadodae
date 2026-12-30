// 매대 사진에서 나온, 목록에 없는 술의 승인·거절 (spec §4-3, 4.5단계 C). scripts/review-candidates.ts가 트랜잭션 안에서 부른다.
// 승인하면 술과 그 가격이 함께 올라간다. 사람이 확인하지 않은 술은 목록에 나오지 않는다.
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { extractAgeYears } from "../catalog/normalize";
import { displayName, findSimilar, productKey, type ExistingProduct } from "../catalog/register";
import { prices, productCandidates, products, stores } from "../db/schema";
import { ensureReportSource } from "../korea/review";
import { SHELF_SOURCE_ID } from "./store";
import { wonRows } from "./won";

export type Candidate = typeof productCandidates.$inferSelect;
type Tx = Pick<PostgresJsDatabase, "select" | "insert" | "update">;

export interface Decision {
  /** approve = 새 술로, force = 비슷한 술이 있어도 새 술로, link = 이미 있는 술의 가격으로, reject = 올리지 않음 */
  kind: "approve" | "force" | "link" | "reject";
  productId?: string; // link
  nameKo?: string; // 고친 이름
  volumeMl?: number; // 못 읽은 용량
  storeId?: number; // 모르는 매장
  noPrice?: true; // 가격은 버리고 술만
}

/** "--approve 3,5 --link 4=yamazaki-12-700 --name 3=아란 10년 --volume 3=700 --store 3=36 --reject 6" */
export function parseDecisions(argv: string[]): Map<number, Decision> {
  const out = new Map<number, Decision>();
  const extra: { id: number; set: Partial<Decision> }[] = [];
  const num = (s: string, arg: string) => {
    const n = Number(s);
    if (!Number.isInteger(n) || n <= 0) throw new Error(`번호가 아닙니다: ${arg} ${s}`);
    return n;
  };
  const put = (id: number, d: Decision) => {
    if (out.has(id)) throw new Error(`${id}번을 두 번 적었습니다`);
    out.set(id, d);
  };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i]!;
    const value = argv[i + 1] ?? "";
    if (key === "--approve" || key === "--force" || key === "--reject") {
      for (const s of value.split(",")) put(num(s, key), { kind: key.slice(2) as Decision["kind"] });
    } else if (key === "--no-price") {
      for (const s of value.split(",")) extra.push({ id: num(s, key), set: { noPrice: true } });
    } else if (key === "--link" || key === "--name" || key === "--volume" || key === "--store") {
      const at = value.indexOf("=");
      const id = num(value.slice(0, Math.max(at, 0)), key);
      const v = value.slice(at + 1).trim();
      if (!v) throw new Error(`${key} ${id}= 뒤가 비었습니다`);
      if (key === "--link") put(id, { kind: "link", productId: v });
      else extra.push({ id, set: key === "--name" ? { nameKo: v } : key === "--store" ? { storeId: num(v, key) } : { volumeMl: num(v, key) } });
    } else throw new Error(`모르는 인자: ${key}`);
  }
  for (const { id, set } of extra) {
    const d = out.get(id);
    const forLink = d?.kind === "link" && (set.storeId != null || set.noPrice);
    if (!d || (d.kind !== "approve" && d.kind !== "force" && !forLink)) throw new Error(`${id}번은 --approve나 --force에도 적어 주세요`);
    Object.assign(d, set);
  }
  return out;
}

export interface CandidatePlan {
  created: (typeof products.$inferInsert)[];
  prices: { candidate: Candidate; productId: string }[];
}

/** 무엇을 올릴지 정한다. 순수 함수. 문제가 하나라도 있으면 모두 모아 오류로 던진다 */
export function planCandidates(rows: Candidate[], decisions: Map<number, Decision>, existing: ExistingProduct[], storeCity: Map<number, string | null> = new Map()): CandidatePlan {
  const plan: CandidatePlan = { created: [], prices: [] };
  const errors: string[] = [];
  const pool = [...existing];
  const byKey = new Map(existing.flatMap((p) => p.names.map((n) => [productKey(n, p.volumeMl), p.id] as const)));
  for (const row of [...rows].sort((a, b) => a.id - b.id)) {
    const d = decisions.get(row.id);
    if (!d || d.kind === "reject") continue;
    if (d.storeId != null && storeCity.get(d.storeId) !== row.city) {
      errors.push(`${row.id}번: 매장 ${d.storeId}은 이 사진의 지역(${row.city ?? "국내"}) 매장이 아닙니다`);
      continue;
    }
    const c: Candidate = { ...row, storeId: d.storeId ?? row.storeId, ...(d.noPrice ? { priceYen: null, priceKrw: null } : {}) };
    // 매장을 모르면 엔 가격을 넣을 수 없다. 조용히 버리지 않고 묻는다
    if (c.priceYen != null && c.storeId == null) {
      errors.push(`${c.id}번: 매장을 모릅니다. --store ${c.id}=매장번호, 가격 없이 술만 올리려면 --no-price ${c.id}`);
      continue;
    }
    if (d.kind === "link") {
      if (pool.some((p) => p.id === d.productId)) plan.prices.push({ candidate: c, productId: d.productId! });
      else errors.push(`${c.id}번: 목록에 없는 제품 ${d.productId}`);
      continue;
    }
    const nameKo = displayName(d.nameKo ?? c.nameKo ?? "");
    const volumeMl = d.volumeMl ?? c.volumeMl;
    if (!nameKo || !volumeMl || !c.category) {
      errors.push(`${c.id}번: ${!nameKo ? `한국어 이름이 없습니다 (--name ${c.id}=이름)` : !volumeMl ? `용량을 못 읽었습니다 (--volume ${c.id}=700)` : "품목이 없습니다"}`);
      continue;
    }
    const same = byKey.get(productKey(nameKo, volumeMl));
    if (same) {
      plan.prices.push({ candidate: c, productId: same });
      continue;
    }
    const near = d.kind === "force" ? null : findSimilar(nameKo, volumeMl, pool);
    if (near) {
      errors.push(`${c.id}번 ${nameKo}: 비슷한 술이 있습니다 — ${near.name} (${near.id}). 같은 술이면 --link ${c.id}=${near.id}, 다른 술이면 --force ${c.id}`);
      continue;
    }
    const id = `photo-${c.id}`;
    // 이름을 고쳤으면 연수도 고친 이름을 따른다. 연수가 다른 외국어 이름은 잘못 읽은 것이라 버린다
    const written = extractAgeYears(nameKo);
    const ageYears = d.nameKo == null ? (c.ageYears ?? written) : (written ?? (extractAgeYears(c.nameKo ?? "") == null ? c.ageYears : null));
    const sameAge = (n: string | null) => (n && d.nameKo != null && (extractAgeYears(n) ?? ageYears) !== ageYears ? null : n);
    const nameJa = sameAge(/[ぁ-んァ-ヶ一-龠]/.test(c.labelText) ? c.labelText : null);
    const nameEn = sameAge(c.nameEn);
    const names = [...new Set([nameKo, nameJa, nameEn].filter((n): n is string => Boolean(n)))];
    plan.created.push({
      id,
      origin: "reviewed",
      category: c.category,
      brand: nameKo.split(" ")[0]!,
      nameKo,
      nameJa,
      nameEn,
      volumeMl,
      ageYears,
      matchNames: names,
    });
    plan.prices.push({ candidate: c, productId: id });
    pool.push({ id, volumeMl, names });
    byKey.set(productKey(nameKo, volumeMl), id);
  }
  if (errors.length) throw new Error(`${errors.join("\n")}\n아무것도 바꾸지 않았습니다`);
  return plan;
}

/** 실제로 가격이 들어가는 줄 */
export const pricedOf = (plan: CandidatePlan) => plan.prices.filter(({ candidate: c }) => c.priceKrw != null || c.priceYen != null);

export const loadExisting = async (db: Pick<Tx, "select">): Promise<ExistingProduct[]> =>
  (await db.select().from(products)).map((p) => ({ id: p.id, volumeMl: p.volumeMl, names: [...new Set([p.nameKo, ...p.matchNames])] }));

export const loadPending = (db: Pick<Tx, "select">): Promise<Candidate[]> =>
  db.select().from(productCandidates).where(eq(productCandidates.status, "pending")).orderBy(asc(productCandidates.nameKo), asc(productCandidates.id));

/** 하나라도 대기 중이 아니거나 문제가 있으면 오류를 던져 전부 되돌린다 */
export async function applyCandidates(tx: Tx, decisions: Map<number, Decision>): Promise<CandidatePlan> {
  const rows: Candidate[] = [];
  for (const [id, d] of decisions) {
    const [row] = await tx
      .update(productCandidates)
      .set({ status: d.kind === "reject" ? "rejected" : "approved", reviewedAt: new Date() })
      .where(and(eq(productCandidates.id, id), eq(productCandidates.status, "pending")))
      .returning();
    if (!row) throw new Error(`${id}번은 확인 대기가 아닙니다. 아무것도 바꾸지 않았습니다`);
    rows.push(row);
  }
  const plan = planCandidates(rows, decisions, await loadExisting(tx), new Map((await tx.select({ id: stores.id, city: stores.city }).from(stores)).map((s) => [s.id, s.city])));
  if (plan.created.length) await tx.insert(products).values(plan.created);
  for (const { candidate: c, productId } of plan.prices) {
    await tx.update(productCandidates).set({ productId, storeId: c.storeId }).where(eq(productCandidates.id, c.id));
    if (c.priceKrw != null) {
      const sourceId = await ensureReportSource(tx);
      await tx
        .insert(prices)
        .values(
          wonRows({ krw: c.priceKrw, regularKrw: c.regularKrw, promo: c.promo, promoUntil: c.promoUntil }).map((r) => ({
            productId,
            sourceId,
            storeId: c.storeId, // 모름이면 비움
            collectedOn: c.observedOn,
            currency: "KRW",
            price: r.krw,
            kind: "manual" as const,
            promo: r.promo,
            promoUntil: r.promoUntil,
            sourceSku: r.promo ? `${productId}:promo` : productId,
            sourceName: "국내 매장 사진(확인 후 등록)",
          })),
        )
        .onConflictDoNothing();
      continue;
    }
    if (c.priceYen == null || c.storeId == null) continue;
    await tx
      .insert(prices)
      .values({
        productId,
        sourceId: SHELF_SOURCE_ID,
        storeId: c.storeId,
        collectedOn: c.observedOn,
        currency: "JPY",
        price: c.priceYen,
        kind: "shelf",
        taxIncluded: true,
        sourceSku: productId,
        sourceName: "매대 사진(확인 후 등록)",
      })
      // 같은 매장·제품·날짜는 싼 값을 남긴다 (store.ts의 가격 보내기와 같은 규칙)
      .onConflictDoUpdate({
        target: [prices.sourceId, prices.storeId, prices.sourceSku, prices.collectedOn],
        set: { price: sql`least(${prices.price}, excluded.price)`, collectedAt: sql`now()` },
        setWhere: isNull(prices.voidedAt),
      });
  }
  return plan;
}
