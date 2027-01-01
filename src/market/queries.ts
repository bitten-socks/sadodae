// 화면이 읽는 데이터. 가격 원본(prices)에서 바로 평균을 낸다: fair_prices는 30일 지난 일본 가격을 빼므로 쓰지 않는다.
// 수집과 계산은 main 브랜치에서만 돌고, 여기서는 읽기만 한다 (사진 접수 기록은 예외).
import { and, desc, eq, gte, inArray, isNull, max, or } from "drizzle-orm";
import { cacheLife } from "next/cache";
import { getDb } from "@/db/client";
import { fairPrices, fxRates, prices, products, stores } from "@/db/schema";
import { AIRPORT_SOURCES } from "@/pricing/airport";
import { loadKnown } from "@/shelf/known";
import { AIRPORT_FRESH_DAYS, latestAirportRows } from "@/web/airport";
import { describe } from "@/web/describe";
import { imageDonor, productImage } from "@/web/images";
import type { Category, Subcategory } from "@/web/pricing";
import { airportsIn, type AirportPrice } from "./airport";
import type { City } from "./city";
import { buildMarkets, type Market } from "./market";
import { REVIEWED_NAME } from "./review";

export interface DutyFreePrice {
  krw: number;
  usd: number | null;
  sourceName: string;
  url: string | null;
}

export interface MarketItem {
  id: string;
  category: Category;
  subcategory: Subcategory | null;
  nameKo: string;
  nameJa: string | null;
  volumeMl: number;
  imageUrl: string | null;
  imageSource: string | null;
  market: Market | null; // 이 지역 가격을 모르는 술
  dutyFree: DutyFreePrice | null; // 참고용
  airports: AirportPrice[]; // 이 지역 공항의 면세가, 싼 순서
}

export interface MarketData {
  fxJpy: number;
  fxUsd: number;
  fxOn: string;
  items: MarketItem[]; // 아는 술 전부
  stores: { id: number; name: string }[]; // 이 지역에서 가격이 있는 매장
}

/** 사진과 이름으로 찾은 술 한 병의 정보 (가격 확인 결과) */
export interface DrinkInfo {
  id: string;
  nameKo: string;
  volumeMl: number;
  imageUrl: string | null;
  market: Market | null;
  dutyFreeKrw: number | null;
  airports: AirportPrice[];
  about: string | null; // 짧은 설명. 확실한 술만
}

export function drinkInfo(i: MarketItem): DrinkInfo {
  const d = describe(i);
  return { id: i.id, nameKo: i.nameKo, volumeMl: i.volumeMl, imageUrl: i.imageUrl, market: i.market, dutyFreeKrw: i.dutyFree?.krw ?? null, airports: i.airports, about: d.general ? null : (d.line ?? d.taste) };
}

/** 사진에서 찾은 술의 정보. 두 목록은 따로 캐시되므로, 새로 등록돼 시세 목록에 아직 없는 술은 이름만으로 채운다 */
export function drinkMap(known: { id: string; volumeMl: number; names: string[] }[], items: MarketItem[]): Map<string, DrinkInfo> {
  return new Map<string, DrinkInfo>([
    ...known.map((k) => [k.id, { id: k.id, nameKo: k.names[0] ?? k.id, volumeMl: k.volumeMl, imageUrl: null, market: null, dutyFreeKrw: null, airports: [], about: null }] satisfies [string, DrinkInfo]),
    ...items.map((i) => [i.id, drinkInfo(i)] satisfies [string, DrinkInfo]),
  ]);
}

export type LoadResult<T> = { ok: true; data: T } | { ok: false; reason: "no_db" | "error" };

/** 캐시 함수가 던진 오류를 캐시 밖에서 받아 안내로 바꾼다. */
async function uncachedError<T>(p: Promise<LoadResult<T>>): Promise<LoadResult<T>> {
  try {
    return await p;
  } catch {
    return { ok: false, reason: "error" };
  }
}

export const getMarket = (city: City) => uncachedError(cachedMarket(city));
export const getKnownProducts = () => uncachedError(cachedKnownProducts());

async function cachedMarket(city: City): Promise<LoadResult<MarketData>> {
  "use cache";
  cacheLife("hours");
  const db = getDb();
  if (!db) return { ok: false, reason: "no_db" };
  try {
    const latestFx = (quote: "JPY" | "USD") =>
      db.select({ krw: fxRates.krwPerUnit, on: fxRates.rateDate }).from(fxRates).where(eq(fxRates.quote, quote)).orderBy(desc(fxRates.rateDate)).limit(1);
    // 공항마다 가장 최근에 수집한 날의 가격 (1차의 getAirportRows와 같다)
    const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10); // 수집일은 KST
    const since = new Date(Date.parse(today) - AIRPORT_FRESH_DAYS * 86_400_000).toISOString().slice(0, 10);
    const atAirport = and(inArray(prices.sourceId, AIRPORT_SOURCES), isNull(prices.voidedAt), gte(prices.collectedOn, since));
    const latestAirport = db.select({ sourceId: prices.sourceId, on: max(prices.collectedOn).as("latest_on") }).from(prices).where(atAirport).groupBy(prices.sourceId).as("latest");
    const [rows, productRows, [jpy], [usd], [last], airportRows] = await Promise.all([
      // 직접 조사한 가격과, 사진에서 읽어 사람이 확인한 가격만 (npm run review:photos)
      db
        .select({ productId: prices.productId, storeId: stores.id, storeName: stores.name, date: prices.collectedOn, price: prices.price, taxIncluded: prices.taxIncluded })
        .from(prices)
        .innerJoin(stores, eq(prices.storeId, stores.id))
        .where(and(eq(stores.city, city), or(eq(prices.kind, "manual"), and(eq(prices.kind, "shelf"), eq(prices.sourceName, REVIEWED_NAME))), eq(prices.currency, "JPY"), isNull(prices.voidedAt))),
      db.select().from(products),
      latestFx("JPY"),
      latestFx("USD"),
      db.select({ on: fairPrices.computedOn }).from(fairPrices).orderBy(desc(fairPrices.computedOn)).limit(1),
      db
        .select({ productId: prices.productId, sourceId: prices.sourceId, price: prices.price, listPrice: prices.listPrice, on: prices.collectedOn, url: prices.url })
        .from(prices)
        .innerJoin(latestAirport, and(eq(latestAirport.sourceId, prices.sourceId), eq(latestAirport.on, prices.collectedOn)))
        .where(atAirport),
    ]);
    if (!jpy || !usd) throw new Error("환율이 없습니다");
    const freeRows = last
      ? await db
          .select({ id: fairPrices.productId, krw: fairPrices.dutyFreeKrw, price: fairPrices.dutyFreePrice, currency: fairPrices.dutyFreeCurrency, sourceName: fairPrices.dutyFreeSourceName, url: fairPrices.dutyFreeUrl })
          .from(fairPrices)
          .where(and(eq(fairPrices.computedOn, last.on), eq(fairPrices.area, "all")))
      : [];
    const markets = buildMarkets(rows);
    const airports = latestAirportRows(airportRows, today);
    const byId = new Map(productRows.map((p) => [p.id, p]));
    const free = new Map(freeRows.map((r) => [r.id, r]));
    return {
      ok: true,
      data: {
        fxJpy: jpy.krw,
        fxUsd: usd.krw,
        fxOn: jpy.on,
        stores: [...new Map(rows.map((r) => [r.storeId, r.storeName]))].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "ko")),
        items: productRows.map((p) => {
          const f = free.get(p.id);
          return {
            id: p.id,
            category: p.category,
            subcategory: p.subcategory,
            nameKo: p.nameKo,
            nameJa: p.nameJa,
            volumeMl: p.volumeMl,
            ...productImage(p, byId.get(imageDonor(p) ?? "")),
            market: markets.get(p.id) ?? null,
            dutyFree: f?.krw != null ? { krw: f.krw, usd: f.currency === "USD" ? f.price : null, sourceName: f.sourceName ?? "면세점", url: f.url } : null,
            airports: airportsIn(airports, p.id, city),
          };
        }),
      },
    };
  } catch (err) {
    // 실패를 값으로 돌려주면 그대로 몇 시간 캐시된다. 던지면 캐시에 남지 않는다
    console.error("getMarket failed", err);
    throw err;
  }
}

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
