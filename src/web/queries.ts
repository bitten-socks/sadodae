// 3단계 화면이 읽는 데이터. 데이터는 하루 1회(03:00 KST 수집·계산) 바뀌므로 1시간 캐시한다.
// 직접 조사 후 `npm run compute`를 돌리면 1시간 안에 화면에 반영된다.
import { and, asc, desc, eq, gte, inArray, isNull, max } from "drizzle-orm";
import { cacheLife } from "next/cache";
import { getDb } from "@/db/client";
import { fairPrices, fairStorePrices, prices, products } from "@/db/schema";
import { AIRPORT_SOURCES } from "@/pricing/airport";
import { loadKnown } from "@/shelf/known";
import { AIRPORT_FRESH_DAYS, latestAirportRows, type AirportRow } from "./airport";
import type { RetailRow } from "./picks";
import type { CityStorePrice } from "./stores";
import { isCity, type City, type Place, type Domestic, type JapanBest, type ListItem } from "./pricing";
import { imageDonor, productImage } from "./images";

const CITY_IDS: City[] = ["fukuoka", "osaka", "tokyo"];

/** 캐시 함수가 던진 오류를 캐시 밖에서 받아 안내로 바꾼다. */
async function uncachedError<T>(p: Promise<LoadResult<T>>): Promise<LoadResult<T>> {
  try {
    return await p;
  } catch {
    return { ok: false, reason: "error" };
  }
}

export const getListData = (place: Place) => uncachedError(cachedListData(place));
export const getProductDetail = (id: string, place: Place) => uncachedError(cachedProductDetail(id, place));
export const getLatestFx = () => uncachedError(cachedLatestFx());
export const getStorePrices = () => uncachedError(cachedStorePrices());
export const getRetailRows = () => uncachedError(cachedRetailRows());
export const getAirportRows = () => uncachedError(cachedAirportRows());
export const getKnownProducts = () => uncachedError(cachedKnownProducts());

/** 사진에서 읽은 이름을 견줄 술 목록 (src/shelf/known.ts) */
async function cachedKnownProducts(): Promise<LoadResult<Awaited<ReturnType<typeof loadKnown>>>> {
  "use cache";
  cacheLife("hours");
  const db = getDb();
  if (!db) return { ok: false, reason: "no_db" };
  try {
    return { ok: true, data: await loadKnown(db) };
  } catch (err) {
    console.error("getKnownProducts failed", err);
    throw err;
  }
}

export type LoadResult<T> = { ok: true; data: T } | { ok: false; reason: "no_db" | "error" };

export interface ListData {
  computedOn: string | null; // 계산 결과가 아직 없으면 null
  fxJpy: number | null;
  fxUsd: number | null;
  items: ListItem[];
}

type FairRow = typeof fairPrices.$inferSelect;
type ProductRow = typeof products.$inferSelect;

function toDomestic(r: FairRow | undefined): Domestic | null {
  if (!r || r.domesticKrw == null) return null;
  return {
    krw: r.domesticKrw,
    sourceName: r.domesticSourceName ?? "",
    price: r.domesticPrice ?? 0,
    currency: r.domesticCurrency ?? "",
    observedOn: r.domesticOn ?? "",
    url: r.domesticUrl,
  };
}

function toDutyFree(r: FairRow | undefined): Domestic | null {
  if (!r) return null;
  // 나눠 저장하기 전에 계산한 날의 행은 기준가의 통화로 구분한다
  if (r.dutyFreeKrw == null) return r.retailKrw == null && r.domesticCurrency === "USD" ? toDomestic(r) : null;
  return {
    krw: r.dutyFreeKrw,
    sourceName: r.dutyFreeSourceName ?? "",
    price: r.dutyFreePrice ?? 0,
    currency: r.dutyFreeCurrency ?? "USD",
    observedOn: r.dutyFreeOn ?? "",
    url: r.dutyFreeUrl,
  };
}

function toRetail(r: FairRow | undefined): Domestic | null {
  if (!r) return null;
  if (r.retailKrw == null) return r.dutyFreeKrw == null && r.domesticCurrency === "KRW" ? toDomestic(r) : null;
  return {
    krw: r.retailKrw,
    sourceName: r.retailSourceName ?? "",
    price: r.retailKrw,
    currency: "KRW",
    observedOn: r.retailOn ?? "",
    url: r.retailUrl,
    ...(r.retailStoreCount ? { stores: { count: r.retailStoreCount, min: r.retailMinKrw ?? r.retailKrw, max: r.retailMaxKrw ?? r.retailKrw } } : {}),
  };
}

function toJapan(r: FairRow | undefined): JapanBest | null {
  if (!r || r.bestKrw == null) return null;
  return {
    area: r.area,
    status: r.status as JapanBest["status"],
    savingsRate: r.savingsRate,
    storeName: r.bestStoreName ?? "",
    priceYen: r.bestPriceYen ?? 0,
    taxFreeYen: r.bestTaxFreeYen ?? 0,
    krw: r.bestKrw,
    observedOn: r.bestOn ?? "",
    storeCount: r.storeCount,
  };
}

/** 고른 도시의 가격. 한국에서 살 때는 세 도시에서 확인된 면세가 중 가장 싼 것 */
function japanRow(rows: FairRow[], place: Place): FairRow | undefined {
  if (isCity(place)) return rows.find((r) => r.area === place);
  return rows
    .filter((r) => CITY_IDS.includes(r.area as City) && r.bestKrw != null)
    .sort((a, b) => a.bestKrw! - b.bestKrw!)[0];
}

function toItem(p: ProductRow, rows: FairRow[], place: Place, donor?: ProductRow): ListItem {
  const all = rows.find((r) => r.area === "all");
  return {
    id: p.id,
    no: p.catalogNo,
    category: p.category,
    subcategory: p.subcategory,
    brand: p.brand,
    nameKo: p.nameKo,
    nameJa: p.nameJa,
    volumeMl: p.volumeMl,
    isLimited: p.isLimited,
    priceBandEst: p.priceBandEst,
    ...productImage(p, donor),
    multiBottle: all?.multiBottle ?? false,
    domestic: toDomestic(all),
    dutyFree: toDutyFree(all),
    retail: toRetail(all),
    retailPromo: all?.retailPromoKrw != null ? { krw: all.retailPromoKrw, observedOn: all.retailPromoOn ?? "" } : null,
    domestic90d:
      all?.domesticMin90d != null && all.domesticMax90d != null
        ? { minKrw: all.domesticMin90d, maxKrw: all.domesticMax90d, days: all.domesticDays90d ?? 0 }
        : null,
    japan: toJapan(japanRow(rows, place)),
    japanCities: CITY_IDS.filter((c) => rows.some((r) => r.area === c && r.bestKrw != null)),
  };
}

async function latestComputedOn(db: NonNullable<ReturnType<typeof getDb>>): Promise<string | null> {
  const [row] = await db.select({ d: fairPrices.computedOn }).from(fairPrices).orderBy(desc(fairPrices.computedOn)).limit(1);
  return row?.d ?? null;
}

async function cachedListData(place: Place): Promise<LoadResult<ListData>> {
  "use cache";
  cacheLife("hours");
  const db = getDb();
  if (!db) return { ok: false, reason: "no_db" };
  try {
    const [productRows, computedOn] = await Promise.all([
      // 가격이 없는 술도 함께 돌려준다(사진 판정이 쓴다). 목록 화면은 filterItems로 거른다
      db.select().from(products).orderBy(asc(products.catalogNo), asc(products.id)),
      latestComputedOn(db),
    ]);
    const rows = computedOn ? await db.select().from(fairPrices).where(eq(fairPrices.computedOn, computedOn)) : [];
    const productById = new Map(productRows.map((p) => [p.id, p]));
    const byProduct = new Map<string, FairRow[]>();
    for (const r of rows) byProduct.set(r.productId, [...(byProduct.get(r.productId) ?? []), r]);
    return {
      ok: true,
      data: {
        computedOn,
        fxJpy: rows[0]?.fxJpy ?? null,
        fxUsd: rows[0]?.fxUsd ?? null,
        items: productRows.map((p) => toItem(p, byProduct.get(p.id) ?? [], place, productById.get(imageDonor(p) ?? ""))),
      },
    };
  } catch (err) {
    // 실패를 값으로 돌려주면 그대로 몇 시간 캐시된다. 던지면 캐시에 남지 않는다
    console.error("getListData failed", err);
    throw err;
  }
}

export interface AreaSummary {
  area: string;
  status: string;
  holdReason: string | null;
  savingsRate: number | null;
  storeCount: number;
  best: JapanBest | null;
  trend: { spanDays: number; shopKrw: number; fxKrw: number; fromOn: string } | null;
}

export interface StorePrice {
  area: string;
  storeName: string;
  sourceId: string;
  priceYen: number;
  taxFreeYen: number;
  krw: number;
  observedOn: string;
  url: string | null;
  savingsRate: number | null;
  withinCity: boolean;
  fair: boolean;
}

export interface HistoryPoint {
  date: string;
  area: string;
  domesticKrw: number | null;
  bestKrw: number | null;
  bestTaxFreeYen: number | null;
}

export interface DetailData {
  computedOn: string | null;
  fxJpy: number | null;
  fxUsd: number | null;
  item: ListItem;
  areas: AreaSummary[];
  stores: StorePrice[];
  history: HistoryPoint[]; // 최근 90일, area = all·도시·online
}

async function cachedProductDetail(id: string, place: Place): Promise<LoadResult<DetailData | null>> {
  "use cache";
  cacheLife("hours");
  const db = getDb();
  if (!db) return { ok: false, reason: "no_db" };
  try {
    const [product] = await db.select().from(products).where(eq(products.id, id));
    if (!product) return { ok: true, data: null };
    const donorId = imageDonor(product);
    const [donor] = donorId ? await db.select().from(products).where(eq(products.id, donorId)) : [];
    const computedOn = await latestComputedOn(db);
    if (!computedOn) {
      return { ok: true, data: { computedOn, fxJpy: null, fxUsd: null, item: toItem(product, [], place, donor), areas: [], stores: [], history: [] } };
    }
    const from = new Date(`${computedOn}T00:00:00Z`);
    from.setUTCDate(from.getUTCDate() - 90);
    const [rows, storeRows, historyRows] = await Promise.all([
      db.select().from(fairPrices).where(and(eq(fairPrices.computedOn, computedOn), eq(fairPrices.productId, id))),
      db
        .select()
        .from(fairStorePrices)
        .where(and(eq(fairStorePrices.computedOn, computedOn), eq(fairStorePrices.productId, id)))
        .orderBy(asc(fairStorePrices.krw)),
      db
        .select({
          date: fairPrices.computedOn,
          area: fairPrices.area,
          domesticKrw: fairPrices.domesticKrw,
          bestKrw: fairPrices.bestKrw,
          bestTaxFreeYen: fairPrices.bestTaxFreeYen,
        })
        .from(fairPrices)
        .where(
          and(
            eq(fairPrices.productId, id),
            gte(fairPrices.computedOn, from.toISOString().slice(0, 10)),
            inArray(fairPrices.area, ["all", "online", ...CITY_IDS]),
          ),
        )
        .orderBy(asc(fairPrices.computedOn)),
    ]);
    // 가격이 없는 술은 계산 행이 없다(scripts/compute.ts). 환율은 그날 계산의 아무 행에서나 읽는다
    const [fx] = rows.length
      ? rows
      : await db.select({ fxJpy: fairPrices.fxJpy, fxUsd: fairPrices.fxUsd }).from(fairPrices).where(eq(fairPrices.computedOn, computedOn)).limit(1);
    return {
      ok: true,
      data: {
        computedOn,
        fxJpy: fx?.fxJpy ?? null,
        fxUsd: fx?.fxUsd ?? null,
        item: toItem(product, rows, place, donor),
        areas: rows.map((r) => ({
          area: r.area,
          status: r.status,
          holdReason: r.holdReason,
          savingsRate: r.savingsRate,
          storeCount: r.storeCount,
          best: toJapan(r),
          trend:
            r.trendSpanDays != null && r.trendShopKrw != null && r.trendFxKrw != null && r.trendFromOn
              ? { spanDays: r.trendSpanDays, shopKrw: r.trendShopKrw, fxKrw: r.trendFxKrw, fromOn: r.trendFromOn }
              : null,
        })),
        stores: storeRows.map((s) => ({
          area: s.area,
          storeName: s.storeName,
          sourceId: s.sourceId,
          priceYen: s.priceYen,
          taxFreeYen: s.taxFreeYen,
          krw: s.krw,
          observedOn: s.observedOn,
          url: s.url,
          savingsRate: s.savingsRate,
          withinCity: s.withinCity,
          fair: s.fair,
        })),
        history: historyRows,
      },
    };
  } catch (err) {
    // 실패를 값으로 돌려주면 그대로 몇 시간 캐시된다. 던지면 캐시에 남지 않는다
    console.error("getProductDetail failed", err);
    throw err;
  }
}

/** 담기의 매장 비교용: 일본 세 도시 매장별 가격 (최근 계산, 60일 안에 확인한 것) */
async function cachedStorePrices(): Promise<LoadResult<CityStorePrice[]>> {
  "use cache";
  cacheLife("hours");
  const db = getDb();
  if (!db) return { ok: false, reason: "no_db" };
  try {
    const computedOn = await latestComputedOn(db);
    if (!computedOn) return { ok: true, data: [] };
    const rows = await db
      .select({
        area: fairStorePrices.area,
        storeKey: fairStorePrices.storeKey,
        storeName: fairStorePrices.storeName,
        productId: fairStorePrices.productId,
        taxFreeYen: fairStorePrices.taxFreeYen,
        observedOn: fairStorePrices.observedOn,
      })
      .from(fairStorePrices)
      .where(and(eq(fairStorePrices.computedOn, computedOn), inArray(fairStorePrices.area, CITY_IDS)));
    return { ok: true, data: rows.map((r) => ({ ...r, area: r.area as City })) };
  } catch (err) {
    console.error("getStorePrices failed", err);
    throw err;
  }
}

/** 추천의 "국내에서 싸게 나온 술"용: 90일 안에 국내 매장에서 확인한 정상가와 행사가 */
async function cachedRetailRows(): Promise<LoadResult<RetailRow[]>> {
  "use cache";
  cacheLife("hours");
  const db = getDb();
  if (!db) return { ok: false, reason: "no_db" };
  try {
    const since = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
    const rows = await db
      .select({ productId: prices.productId, storeId: prices.storeId, price: prices.price, promo: prices.promo, promoUntil: prices.promoUntil, on: prices.collectedOn })
      .from(prices)
      .where(and(eq(prices.currency, "KRW"), isNull(prices.voidedAt), gte(prices.collectedOn, since)));
    return { ok: true, data: rows };
  } catch (err) {
    console.error("getRetailRows failed", err);
    throw err;
  }
}

/** 일본 공항 면세점 가격: 공항마다 가장 최근 수집일의 것. 시내 가격과 섞지 않게 따로 읽는다 (spec §8-⑭) */
async function cachedAirportRows(): Promise<LoadResult<AirportRow[]>> {
  "use cache";
  cacheLife("hours");
  const db = getDb();
  if (!db) return { ok: false, reason: "no_db" };
  try {
    const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10); // 수집일은 KST
    const since = new Date(Date.parse(today) - AIRPORT_FRESH_DAYS * 86_400_000).toISOString().slice(0, 10);
    const where = and(inArray(prices.sourceId, AIRPORT_SOURCES), isNull(prices.voidedAt), gte(prices.collectedOn, since));
    const latest = db
      .select({ sourceId: prices.sourceId, on: max(prices.collectedOn).as("latest_on") })
      .from(prices)
      .where(where)
      .groupBy(prices.sourceId)
      .as("latest");
    const rows = await db
      .select({ productId: prices.productId, sourceId: prices.sourceId, price: prices.price, listPrice: prices.listPrice, on: prices.collectedOn, url: prices.url })
      .from(prices)
      .innerJoin(latest, and(eq(latest.sourceId, prices.sourceId), eq(latest.on, prices.collectedOn)))
      .where(where);
    return { ok: true, data: latestAirportRows(rows, today) };
  } catch (err) {
    console.error("getAirportRows failed", err);
    throw err;
  }
}

/** 담기 화면용: 가장 최근 계산의 환율. */
async function cachedLatestFx(): Promise<LoadResult<{ fxJpy: number; fxUsd: number; computedOn: string } | null>> {
  "use cache";
  cacheLife("hours");
  const db = getDb();
  if (!db) return { ok: false, reason: "no_db" };
  try {
    const [row] = await db
      .select({ fxJpy: fairPrices.fxJpy, fxUsd: fairPrices.fxUsd, computedOn: fairPrices.computedOn })
      .from(fairPrices)
      .orderBy(desc(fairPrices.computedOn))
      .limit(1);
    return { ok: true, data: row ?? null };
  } catch (err) {
    // 실패를 값으로 돌려주면 그대로 몇 시간 캐시된다. 던지면 캐시에 남지 않는다
    console.error("getLatestFx failed", err);
    throw err;
  }
}
