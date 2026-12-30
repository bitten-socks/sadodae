// 사진에서 읽은 가격을 모으는 DB 작업 (docs/spec-travel.md §4). 사진 파일은 저장하지 않는다.
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { getDb } from "../db/client";
import { prices, productCandidates, products, shelfSubmissions, stores } from "../db/schema";
import type { StoredItem } from "../shelf/confirmLines";
import { resolveStore, SHELF_SOURCE_ID } from "../shelf/store";
import { isCity, type City } from "./city";
import { pendingRows, planReview, REVIEWED_NAME, withUserLines, type Decision, type PendingRow, type ReviewPlan, type UserLine } from "./review";

type Db = NonNullable<ReturnType<typeof getDb>>;
type Conn = Pick<PostgresJsDatabase, "select" | "insert" | "update">;

/** 바로 찍은 사진이면 가격을 읽은 줄을 검토 대기로 표시한다. 목록에 없는 술은 후보 표(review:candidates)로 간다 */
export const markPending = (items: StoredItem[]): StoredItem[] => items.map((i) => (i.yen != null && (i.productId || i.choices?.length) ? { ...i, review: "pending" } : i));

export async function saveUnknownDrinks(db: Conn, q: { submissionId: string; city: City; day: string; items: StoredItem[] }) {
  const rows = q.items.flatMap((i) =>
    i.read && i.yen != null && !i.choices?.length
      ? { submissionId: q.submissionId, labelText: i.read.label, nameKo: i.read.nameKo || null, nameEn: i.read.nameEn || null, category: i.read.category, volumeMl: i.read.volumeMl, ageYears: i.read.ageYears, priceYen: i.yen, city: q.city, observedOn: q.day }
      : [],
  );
  if (rows.length) await db.insert(productCandidates).values(rows);
}

export type AttachResult = { ok: true } | { ok: false; reason: "not_found" | "already" | "no_store" };

/** 고객이 고른 매장을 그 사진의 기록에 더한다. 그 기기가 바로 찍은 사진에 한 번만 */
export async function attachStore(db: Db, q: { submissionId: string; deviceId: string; store: { id?: number; name?: string }; lines: UserLine[] }): Promise<AttachResult> {
  return db.transaction(async (tx) => {
    const [sub] = await tx
      .select()
      .from(shelfSubmissions)
      .where(and(eq(shelfSubmissions.id, q.submissionId), eq(shelfSubmissions.deviceId, q.deviceId), eq(shelfSubmissions.status, "ok"), eq(shelfSubmissions.capture, "live")))
      .for("update");
    if (!sub || !isCity(sub.city)) return { ok: false, reason: "not_found" };
    if (sub.confirmedAt) return { ok: false, reason: "already" };
    const storeId = await resolveStore(tx, sub.city, q.store);
    if (!storeId) return { ok: false, reason: "no_store" };
    const items = withUserLines((sub.items ?? []) as StoredItem[], q.lines);
    await tx.update(shelfSubmissions).set({ storeId, items, confirmedAt: new Date() }).where(eq(shelfSubmissions.id, sub.id));
    await tx.update(productCandidates).set({ storeId }).where(eq(productCandidates.submissionId, sub.id));
    for (const i of items) {
      if (i.user && !i.user.productId && i.read) {
        await tx.update(productCandidates).set({ priceYen: i.user.yen }).where(and(eq(productCandidates.submissionId, sub.id), eq(productCandidates.labelText, i.read.label)));
      }
    }
    return { ok: true };
  });
}

const waiting = and(isNotNull(shelfSubmissions.city), eq(shelfSubmissions.status, "ok"), sql`${shelfSubmissions.items} @> '[{"review":"pending"}]'::jsonb`);

export async function loadPhotoRows(db: Pick<Conn, "select">): Promise<PendingRow[]> {
  const subs = await db.select().from(shelfSubmissions).where(waiting).orderBy(desc(shelfSubmissions.createdAt));
  return pendingRows(subs.map((s) => ({ id: s.id, city: s.city, storeId: s.storeId, observedOn: s.createdOn, items: s.items as StoredItem[] })));
}

/** 트랜잭션 안에서 부른다. 문제가 있으면 오류를 던져 전부 되돌린다 */
export async function applyPhotoReview(tx: Conn, decisions: Map<string, Decision>): Promise<ReviewPlan> {
  const subs = await tx.select().from(shelfSubmissions).where(waiting).for("update");
  const rows = pendingRows(subs.map((s) => ({ id: s.id, city: s.city, storeId: s.storeId, observedOn: s.createdOn, items: s.items as StoredItem[] })));
  const storeCity = new Map((await tx.select({ id: stores.id, city: stores.city }).from(stores)).map((s) => [s.id, s.city]));
  const wanted = [...decisions].flatMap(([key, d]) => d.productId ?? rows.find((r) => r.key === key)?.productId ?? []);
  const known = new Set(wanted.length ? (await tx.select({ id: products.id }).from(products).where(inArray(products.id, wanted))).map((p) => p.id) : []);
  const plan = planReview(rows, decisions, storeCity, known);
  for (const p of plan.prices) {
    await tx
      .insert(prices)
      .values({ productId: p.productId, sourceId: SHELF_SOURCE_ID, storeId: p.storeId, collectedOn: p.observedOn, currency: "JPY", price: p.yen, kind: "shelf", taxIncluded: true, sourceSku: p.productId, sourceName: REVIEWED_NAME })
      // 같은 매장·술·날짜: 이미 확인한 가격이면 싼 쪽, 확인하지 않은 가격이면 확인한 값으로
      .onConflictDoUpdate({
        target: [prices.sourceId, prices.storeId, prices.sourceSku, prices.collectedOn],
        set: {
          price: sql`case when ${prices.sourceName} = excluded.source_name and ${prices.voidedAt} is null then least(${prices.price}, excluded.price) else excluded.price end`,
          sourceName: sql`excluded.source_name`,
          voidedAt: null,
          voidReason: null,
          collectedAt: sql`now()`,
        },
      });
  }
  for (const s of subs) {
    const marks = plan.marks.filter((m) => m.submissionId === s.id);
    if (!marks.length) continue;
    const items = [...(s.items as StoredItem[])];
    for (const m of marks) items[m.index] = { ...items[m.index]!, review: m.review };
    await tx.update(shelfSubmissions).set({ items }).where(eq(shelfSubmissions.id, s.id));
  }
  return plan;
}
