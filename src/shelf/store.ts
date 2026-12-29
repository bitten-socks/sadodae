// 매대 사진 DB 작업: 매장 목록·찾기/만들기, 하루 사용량, 접수 기록, 확인된 가격 저장.
import { createHash, createHmac } from "node:crypto";
import { and, asc, eq, exists, inArray, isNull, or, sql } from "drizzle-orm";
import type { getDb } from "../db/client";
import { priceReports, prices, productCandidates, shelfSubmissions, stores } from "../db/schema";
import { storeRow, type KoreaStore } from "../korea/stores";
import { checkConfirmLines, type ConfirmLine } from "./confirmLines";
import { limitHit, type Capture, type City, type LimitHit, type UsageToday } from "./reward";
import type { ShelfMode } from "./recognize";
import type { StoredItem } from "./confirmLines";
import { checkWonLines, wonRows, type WonConfirm, type WonStored } from "./won";

type Db = NonNullable<ReturnType<typeof getDb>>;
/** 트랜잭션 안팎 어디서나 */
type Conn = Pick<Db, "select" | "insert">;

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

/** 사용자가 적은 매장은 유효한 가격이 하나라도 있어야 모두에게 보인다 (시험·오타·장난 이름 거르기) */
export async function listStores(db: Db, city: City): Promise<StoreOption[]> {
  const hasPrice = exists(
    db
      .select({ one: sql`1` })
      .from(prices)
      .where(and(eq(prices.storeId, stores.id), isNull(prices.voidedAt))),
  );
  return db
    .select({ id: stores.id, name: stores.name })
    .from(stores)
    .where(and(eq(stores.city, city), inArray(stores.sourceId, STORE_SOURCES), or(eq(stores.sourceId, "manual_survey"), hasPrice)))
    .orderBy(asc(stores.name));
}

/** 고른 매장(id) 또는 적은 이름 → 매장 id. 없으면 null(단품 모드는 매장 없이도 된다) */
export async function resolveStore(db: Conn, city: City, pick: { id?: number; name?: string }): Promise<number | null> {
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

async function usageToday(db: Conn, q: { mode: ShelfMode; deviceId: string; ipHash: string; day: string }): Promise<UsageToday> {
  const [row] = await db
    .select({
      device: sql<number>`(count(*) filter (where ${shelfSubmissions.deviceId} = ${q.deviceId} and ${shelfSubmissions.mode} = ${q.mode}))::int`,
      ip: sql<number>`(count(*) filter (where ${shelfSubmissions.ipHash} = ${q.ipHash}))::int`,
      total: sql<number>`count(*)::int`,
    })
    .from(shelfSubmissions)
    .where(eq(shelfSubmissions.createdOn, q.day));
  return row ?? { device: 0, ip: 0, total: 0 };
}

export type OpenResult = { ok: true; id: string; storeId: number | null } | { ok: false; reason: "limit"; hit: LimitHit } | { ok: false; reason: "no_store" };

/**
 * 한도 확인과 접수 기록을 한 번에 한다. 동시에 온 요청이 같은 사용량을 보고 모두 통과하지 않게
 * 잠금을 잡은 동안 세고 기록한다 (트랜잭션이 끝나면 풀린다. AI 호출은 이 밖에서 한다).
 */
export async function openSubmission(
  db: Db,
  v: Omit<NewSubmission, "storeId"> & { store: { id?: number; name?: string } },
): Promise<OpenResult> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('shelf_submissions_limit'))`);
    const hit = limitHit(v.mode, await usageToday(tx, v));
    if (hit) return { ok: false, reason: "limit", hit };
    // 국내 사진은 가격을 보낼 때 매장을 고른다
    const storeId = v.city && (await resolveStore(tx, v.city, v.store));
    if (v.city && v.mode === "shelf" && !storeId) return { ok: false, reason: "no_store" };
    return { ok: true, id: await createSubmission(tx, { ...v, storeId }), storeId };
  });
}

/** 같은 기기가 그날 낸 매대 사진 지문 (반복 사진 판정). 매장 이름만 바꿔 다시 내는 것을 막으려고 매장은 보지 않는다 */
export async function earlierHashes(db: Db, q: { deviceId: string; day: string; exceptId: string }): Promise<string[]> {
  const rows = await db
    .select({ h: shelfSubmissions.imageHash, id: shelfSubmissions.id })
    .from(shelfSubmissions)
    .where(
      and(
        eq(shelfSubmissions.deviceId, q.deviceId),
        eq(shelfSubmissions.createdOn, q.day),
        eq(shelfSubmissions.mode, "shelf"),
        eq(shelfSubmissions.status, "ok"),
      ),
    );
  return rows.filter((r) => r.id !== q.exceptId && r.h).map((r) => r.h!);
}

interface NewSubmission {
  day: string;
  mode: ShelfMode;
  deviceId: string;
  ipHash: string;
  city: City | null; // null = 국내 매장
  storeId: number | null;
  capture: Capture;
  inCity: boolean | null;
  imageHash: string | null;
  model: string;
}

async function createSubmission(db: Conn, v: NewSubmission): Promise<string> {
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

export type ConfirmResult = { ok: true; saved: number } | { ok: false; reason: "not_found" | "already" | "no_store" | "not_live" | "bad_lines" };

/** 확인된 가격을 prices에, 목록에 없는 술은 product_candidates에 넣는다. 바로 찍은 사진에서 읽은 줄만, 접수당 한 번만 */
export async function confirmPrices(db: Db, q: { submissionId: string; deviceId: string; lines: ConfirmLine[] }): Promise<ConfirmResult> {
  return db.transaction(async (tx) => {
    const [sub] = await tx
      .select()
      .from(shelfSubmissions)
      .where(and(eq(shelfSubmissions.id, q.submissionId), eq(shelfSubmissions.deviceId, q.deviceId), eq(shelfSubmissions.status, "ok")))
      .for("update");
    if (!sub?.city) return { ok: false, reason: "not_found" };
    if (sub.confirmedAt) return { ok: false, reason: "already" };
    if (!sub.storeId) return { ok: false, reason: "no_store" };
    // 앨범 사진은 언제 찍었는지 알 수 없어 판정만 한다 (spec §4-4)
    if (sub.capture !== "live") return { ok: false, reason: "not_live" };
    const checked = checkConfirmLines((sub.items ?? []) as StoredItem[], q.lines);
    if (!checked) return { ok: false, reason: "bad_lines" };
    const { prices: lines, candidates } = checked;
    if (candidates.length) {
      await tx.insert(productCandidates).values(
        candidates.map(({ read, yen }) => ({
          submissionId: sub.id,
          labelText: read.label,
          nameKo: read.nameKo || null,
          nameEn: read.nameEn || null,
          category: read.category,
          volumeMl: read.volumeMl,
          ageYears: read.ageYears,
          priceYen: yen,
          city: sub.city,
          storeId: sub.storeId,
          observedOn: sub.createdOn,
        })),
      );
    }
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
    return { ok: true, saved: lines.length + candidates.length };
  });
}

/**
 * 국내 사진에서 확인된 가격을 확인 대기로 넣는다 (spec §8-⑪: 운영자가 확인한 뒤 국내 판매가에 반영).
 * 목록의 술은 price_reports, 없는 술은 product_candidates. 행사가와 정상가는 각각 한 줄. 접수당 한 번만
 */
export async function confirmWonPrices(db: Db, q: { submissionId: string; deviceId: string; store: KoreaStore | null; lines: WonConfirm[] }): Promise<ConfirmResult> {
  return db.transaction(async (tx) => {
    const [sub] = await tx
      .select()
      .from(shelfSubmissions)
      .where(and(eq(shelfSubmissions.id, q.submissionId), eq(shelfSubmissions.deviceId, q.deviceId), eq(shelfSubmissions.status, "ok"), isNull(shelfSubmissions.city)))
      .for("update");
    if (!sub) return { ok: false, reason: "not_found" };
    if (sub.confirmedAt) return { ok: false, reason: "already" };
    if (sub.capture !== "live") return { ok: false, reason: "not_live" };
    const checked = checkWonLines((sub.items ?? []) as WonStored[], q.lines);
    if (!checked || checked.prices.length + checked.candidates.length === 0) return { ok: false, reason: "bad_lines" };
    const { store } = q;
    if (checked.prices.length) {
      await tx.insert(priceReports).values(
        checked.prices.flatMap((p) =>
          wonRows(p).map((r) => ({
            createdOn: sub.createdOn,
            productId: p.productId,
            priceKrw: r.krw,
            promo: r.promo,
            promoUntil: r.promoUntil,
            submissionId: sub.id,
            chain: store?.chain ?? null,
            storeName: store ? (store.chain === null ? store.name : store.branch) : null,
            region: store && store.chain === null ? store.region : null,
            deviceId: sub.deviceId,
            ipHash: sub.ipHash,
          })),
        ),
      );
    }
    if (checked.candidates.length) {
      // 매장은 유효한 가격이 생기기 전에는 다른 사람의 목록에 보이지 않는다 (/api/price-reports)
      const row = store && storeRow(store);
      if (row) await tx.insert(stores).values({ sourceId: "manual_survey", ...row }).onConflictDoNothing();
      const [saved] = row ? await tx.select({ id: stores.id }).from(stores).where(and(eq(stores.sourceId, "manual_survey"), eq(stores.code, row.code))) : [];
      await tx.insert(productCandidates).values(
        checked.candidates.map(({ read, krw, regularKrw, promo, promoUntil }) => ({
          submissionId: sub.id,
          labelText: read.label,
          nameKo: read.nameKo || null,
          nameEn: read.nameEn || null,
          category: read.category,
          volumeMl: read.volumeMl,
          ageYears: read.ageYears,
          priceKrw: krw,
          regularKrw,
          promo,
          promoUntil,
          storeId: saved?.id ?? null,
          observedOn: sub.createdOn,
        })),
      );
    }
    await tx.update(shelfSubmissions).set({ confirmedAt: new Date() }).where(eq(shelfSubmissions.id, sub.id));
    return { ok: true, saved: checked.prices.length + checked.candidates.length };
  });
}
