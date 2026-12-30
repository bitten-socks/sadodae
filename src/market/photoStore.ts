// 사진에서 읽은 가격을 모으는 DB 작업 (docs/spec-travel.md §4). 사진 파일은 저장하지 않는다.
import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { getDb } from "../db/client";
import { prices, productCandidates, products, shelfSubmissions, stores } from "../db/schema";
import type { ReadLabel, StoredItem } from "../shelf/confirmLines";
import { resolveStore, SHELF_SOURCE_ID } from "../shelf/store";
import type { City } from "./city";
import { isListed, pendingRows, planReview, REVIEWED_NAME, withNone, withUserLines, type Decision, type PendingRow, type ReviewPlan, type UserLine } from "./review";

type Db = NonNullable<ReturnType<typeof getDb>>;
type Conn = Pick<PostgresJsDatabase, "select" | "insert" | "update">;

/** 바로 찍은 사진이면 가격을 읽은 줄을 검토 대기로 표시한다. 목록에 없는 술은 후보 표(review:candidates)로 간다 */
export const markPending = (items: StoredItem[]): StoredItem[] => items.map((i) => (i.yen != null && isListed(i) ? { ...i, review: "pending" } : i));

const candidateRow = (q: { submissionId: string; read: ReadLabel; yen: number; city: City; storeId: number | null; observedOn: string }) => ({
  submissionId: q.submissionId, labelText: q.read.label, nameKo: q.read.nameKo || null, nameEn: q.read.nameEn || null, category: q.read.category, volumeMl: q.read.volumeMl, ageYears: q.read.ageYears, priceYen: q.yen, city: q.city, storeId: q.storeId, observedOn: q.observedOn,
});

export async function saveUnknownDrinks(db: Conn, q: { submissionId: string; city: City; day: string; items: StoredItem[] }) {
  const rows = q.items.flatMap((i) => (!isListed(i) && i.read && i.yen != null ? candidateRow({ submissionId: q.submissionId, read: i.read, yen: i.yen, city: q.city, storeId: null, observedOn: q.day }) : []));
  if (rows.length) await db.insert(productCandidates).values(rows);
}

const ownSubmission = (q: { submissionId: string; deviceId: string }) => and(eq(shelfSubmissions.id, q.submissionId), eq(shelfSubmissions.deviceId, q.deviceId), eq(shelfSubmissions.status, "ok"), isNotNull(shelfSubmissions.city));

export type AttachResult = { ok: true } | { ok: false; reason: "not_found" | "already" | "no_store" };

/** 고객이 고른 매장을 그 사진의 기록에 더한다. 그 기기가 바로 찍은 사진에 한 번만. city: 화면에서 고른 지역 (매장이 있는 곳) */
export async function attachStore(db: Db, q: { submissionId: string; deviceId: string; city: City; store: { id?: number; name?: string }; lines: UserLine[] }): Promise<AttachResult> {
  return db.transaction(async (tx) => {
    const [sub] = await tx.select().from(shelfSubmissions).where(and(ownSubmission(q), eq(shelfSubmissions.capture, "live"))).for("update");
    if (!sub) return { ok: false, reason: "not_found" };
    if (sub.confirmedAt) return { ok: false, reason: "already" };
    const storeId = await resolveStore(tx, q.city, q.store);
    if (!storeId) return { ok: false, reason: "no_store" };
    const items = withUserLines((sub.items ?? []) as StoredItem[], q.lines);
    await tx.update(shelfSubmissions).set({ city: q.city, storeId, items, confirmedAt: new Date() }).where(eq(shelfSubmissions.id, sub.id));
    // 목록에 없는 술: 줄마다 자기 후보 하나만 고친다 (같은 술이 가격 둘로 읽힐 수 있다). 후보가 없으면 지금 넣는다
    const left = await tx.select({ id: productCandidates.id, label: productCandidates.labelText, yen: productCandidates.priceYen }).from(productCandidates).where(eq(productCandidates.submissionId, sub.id)).orderBy(asc(productCandidates.id));
    for (const i of items) {
      const yen = i.user?.yen ?? i.yen;
      if (isListed(i) || !i.read || yen == null) continue;
      const at = left.findIndex((c) => c.label === i.read!.label && c.yen === i.yen);
      const [own] = at < 0 ? [] : left.splice(at, 1);
      if (own) await tx.update(productCandidates).set({ city: q.city, storeId, priceYen: yen }).where(eq(productCandidates.id, own.id));
      else await tx.insert(productCandidates).values(candidateRow({ submissionId: sub.id, read: i.read, yen, city: q.city, storeId, observedOn: sub.createdOn }));
    }
    return { ok: true };
  });
}

/** 결과를 보면서 바꾼 것: 지역, "이 술이 아니에요". 검토했거나 매장을 고른 사진의 지역은 바꾸지 않는다. 그 사진에 나온 술 id를 돌려준다 */
export async function updateSubmission(db: Db, q: { submissionId: string; deviceId: string; city?: City; none?: { index: number; value: boolean } }): Promise<string[] | null> {
  return db.transaction(async (tx) => {
    const [sub] = await tx.select().from(shelfSubmissions).where(ownSubmission(q)).for("update");
    if (!sub) return null;
    const before = (sub.items ?? []) as StoredItem[];
    const items = q.none ? withNone(before, q.none.index, q.none.value) : before;
    const free = !sub.confirmedAt && !items.some((i) => i.review && i.review !== "pending");
    const city = q.city && free ? q.city : sub.city;
    await tx.update(shelfSubmissions).set({ city, items }).where(eq(shelfSubmissions.id, sub.id));
    if (city !== sub.city) await tx.update(productCandidates).set({ city }).where(and(eq(productCandidates.submissionId, sub.id), eq(productCandidates.status, "pending")));
    return items.flatMap((i) => [i.productId ?? [], i.choices ?? []].flat());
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
  if (plan.candidates.length) await tx.insert(productCandidates).values(plan.candidates.map(candidateRow));
  for (const s of subs) {
    const marks = plan.marks.filter((m) => m.submissionId === s.id);
    if (!marks.length) continue;
    const items = [...(s.items as StoredItem[])];
    for (const m of marks) items[m.index] = { ...items[m.index]!, review: m.review };
    await tx.update(shelfSubmissions).set({ items }).where(eq(shelfSubmissions.id, s.id));
  }
  return plan;
}
