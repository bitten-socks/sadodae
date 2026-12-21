// 매대 사진 DB 작업: 매장 목록·찾기/만들기, 하루 사용량, 접수 기록, 확인된 가격 저장.
import { createHash, createHmac } from "node:crypto";
import { and, asc, count, eq, inArray, isNull, sql } from "drizzle-orm";
import type { getDb } from "../db/client";
import { prices, shelfSubmissions, stores } from "../db/schema";
import type { Capture, City, UsageToday } from "./reward";
import type { ShelfMode } from "./recognize";

type Db = NonNullable<ReturnType<typeof getDb>>;

export const SHELF_SOURCE_ID = "shelf_photo";
/** 매장 목록에 보여 줄 출처: 직접 조사 매장 + 사용자가 매대 사진에서 적은 매장 (온라인몰 가게는 빼기) */
const STORE_SOURCES = ["manual_survey", SHELF_SOURCE_ID];

/** KST 날짜 (하루 한도·가격 날짜 기준) */
export const kstToday = (at = new Date()) => new Date(at.getTime() + 9 * 3600_000).toISOString().slice(0, 10);

/** IP는 그대로 남기지 않는다. 날마다 바뀌는 비밀 키로 HMAC → 다른 날과 이어 볼 수 없고 되돌릴 수 없다 */
export function hashIp(ip: string, day: string): string {
  const secret = process.env.SHELF_IP_SALT || process.env.ANTHROPIC_API_KEY || "sadodae";
  return createHmac("sha256", secret).update(`${day}|${ip}`).digest("hex").slice(0, 32);
}

/** 사용자가 적은 매장 이름 → 같은 매장이면 같은 코드 */
export function normalizeStoreName(name: string): string {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}
export const userStoreCode = (city: City, name: string) =>
  `u-${city}-${createHash("sha256").update(normalizeStoreName(name)).digest("hex").slice(0, 12)}`;

export interface StoreOption {
  id: number;
  name: string;
}

export async function listStores(db: Db, city: City): Promise<StoreOption[]> {
  return db
    .select({ id: stores.id, name: stores.name })
    .from(stores)
    .where(and(eq(stores.city, city), inArray(stores.sourceId, STORE_SOURCES)))
    .orderBy(asc(stores.name));
}

/** 고른 매장(id) 또는 적은 이름 → 매장 id. 없으면 null(단품 모드는 매장 없이도 된다) */
export async function resolveStore(db: Db, city: City, pick: { id?: number; name?: string }): Promise<number | null> {
  if (pick.id) {
    const [row] = await db
      .select({ id: stores.id })
      .from(stores)
      .where(and(eq(stores.id, pick.id), eq(stores.city, city), inArray(stores.sourceId, STORE_SOURCES)));
    return row?.id ?? null;
  }
  const name = pick.name?.normalize("NFKC").trim().replace(/\s+/g, " ").slice(0, 60);
  if (!name || name.length < 2) return null;
  const [row] = await db
    .insert(stores)
    .values({ sourceId: SHELF_SOURCE_ID, code: userStoreCode(city, name), name, city })
    // 처음 적은 이름을 유지한다 (returning을 받으려고 같은 값으로 갱신)
    .onConflictDoUpdate({ target: [stores.sourceId, stores.code], set: { name: sql`${stores.name}` } })
    .returning({ id: stores.id });
  return row?.id ?? null;
}

export async function usageToday(db: Db, q: { mode: ShelfMode; deviceId: string; ipHash: string; day: string }): Promise<UsageToday> {
  const day = eq(shelfSubmissions.createdOn, q.day);
  const [[device], [ip], [total]] = await Promise.all([
    db.select({ n: count() }).from(shelfSubmissions).where(and(day, eq(shelfSubmissions.deviceId, q.deviceId), eq(shelfSubmissions.mode, q.mode))),
    db.select({ n: count() }).from(shelfSubmissions).where(and(day, eq(shelfSubmissions.ipHash, q.ipHash))),
    db.select({ n: count() }).from(shelfSubmissions).where(day),
  ]);
  return { device: device?.n ?? 0, ip: ip?.n ?? 0, total: total?.n ?? 0 };
}

/** 같은 기기·매장·날짜에 낸 매대 사진 지문 (반복 사진 판정) */
export async function earlierHashes(db: Db, q: { deviceId: string; storeId: number; day: string; exceptId: string }): Promise<string[]> {
  const rows = await db
    .select({ h: shelfSubmissions.imageHash, id: shelfSubmissions.id })
    .from(shelfSubmissions)
    .where(
      and(
        eq(shelfSubmissions.deviceId, q.deviceId),
        eq(shelfSubmissions.storeId, q.storeId),
        eq(shelfSubmissions.createdOn, q.day),
        eq(shelfSubmissions.mode, "shelf"),
        eq(shelfSubmissions.status, "ok"),
      ),
    );
  return rows.filter((r) => r.id !== q.exceptId && r.h).map((r) => r.h!);
}

export async function createSubmission(
  db: Db,
  v: { day: string; mode: ShelfMode; deviceId: string; ipHash: string; city: City; storeId: number | null; capture: Capture; inCity: boolean | null; imageHash: string | null; model: string },
): Promise<string> {
  const [row] = await db
    .insert(shelfSubmissions)
    .values({ createdOn: v.day, mode: v.mode, deviceId: v.deviceId, ipHash: v.ipHash, city: v.city, storeId: v.storeId, capture: v.capture, inCity: v.inCity, imageHash: v.imageHash, model: v.model })
    .returning({ id: shelfSubmissions.id });
  return row!.id;
}

export async function finishSubmission(
  db: Db,
  id: string,
  v: Partial<Pick<typeof shelfSubmissions.$inferInsert, "status" | "recognizedCount" | "pricedCount" | "usd" | "rewardEligible" | "rewardReason" | "items">>,
) {
  await db.update(shelfSubmissions).set(v).where(eq(shelfSubmissions.id, id));
}

export interface ConfirmLine {
  productId: string;
  yen: number; // 세금 포함
  userEdited: boolean;
}

export type ConfirmResult = { ok: true; saved: number } | { ok: false; reason: "not_found" | "already" | "no_store" | "bad_lines" };

/** 엔 가격 상식 범위 (사용자가 고친 값의 오타 방지) */
const plausible = (yen: number, read: number | null) =>
  Number.isInteger(yen) && yen >= 300 && yen <= 3_000_000 && (read == null || (yen >= read * 0.5 && yen <= read * 2));

/** 확인된 가격을 prices에 넣는다. 그 접수에서 읽은 제품만, 접수당 한 번만 */
export async function confirmPrices(db: Db, q: { submissionId: string; deviceId: string; lines: ConfirmLine[] }): Promise<ConfirmResult> {
  return db.transaction(async (tx) => {
    const [sub] = await tx
      .select()
      .from(shelfSubmissions)
      .where(and(eq(shelfSubmissions.id, q.submissionId), eq(shelfSubmissions.deviceId, q.deviceId), eq(shelfSubmissions.status, "ok")))
      .for("update");
    if (!sub) return { ok: false, reason: "not_found" };
    if (sub.confirmedAt) return { ok: false, reason: "already" };
    if (!sub.storeId) return { ok: false, reason: "no_store" };
    const read = new Map((sub.items ?? []).map((i) => [i.productId, i.yen]));
    const byProduct = new Map<string, ConfirmLine>();
    for (const l of q.lines) {
      if (!read.has(l.productId) || !plausible(l.yen, l.userEdited ? read.get(l.productId) ?? null : null)) return { ok: false, reason: "bad_lines" };
      // 같은 제품이 여러 줄(상자 유무 등)이면 싼 쪽
      const prev = byProduct.get(l.productId);
      if (!prev || l.yen < prev.yen) byProduct.set(l.productId, l);
    }
    const lines = [...byProduct.values()];
    if (lines.length) {
      await tx
        .insert(prices)
        .values(
          lines.map((l) => ({
            productId: l.productId,
            sourceId: SHELF_SOURCE_ID,
            storeId: sub.storeId,
            collectedOn: sub.createdOn,
            currency: "JPY",
            price: l.yen,
            kind: "shelf" as const,
            taxIncluded: true,
            sourceSku: l.productId,
            sourceName: l.userEdited ? "매대 사진(사용자가 고친 가격)" : "매대 사진",
          })),
        )
        // 같은 매장·제품·날짜에 또 찍으면 싼 값을 남긴다 (상자 유무 등)
        .onConflictDoUpdate({
          target: [prices.sourceId, prices.storeId, prices.sourceSku, prices.collectedOn],
          set: { price: sql`least(${prices.price}, excluded.price)`, collectedAt: sql`now()` },
          setWhere: isNull(prices.voidedAt),
        });
    }
    await tx.update(shelfSubmissions).set({ confirmedAt: new Date() }).where(eq(shelfSubmissions.id, sub.id));
    return { ok: true, saved: lines.length };
  });
}
