// 2단계 적정가 계산 (spec §1-2, §8-②, §9-2). DB 없이 동작하는 순수 함수.
//
// §8-② 결정 (2026-12-19):
//   ⓐ 일본 가격이 국내 기준가보다 20% 이상 싸면 적정가
//   ⓑ 일본 가격은 관광객 면세가(세금 포함가 ÷ 1.1) 기준
//   ⓒ 같은 도시 최저가 +10% 이내 매장 가격만 적정가
//   ⓓ 일본에서 직접 조사한 가격·매대 사진 가격은 60일 지난 것까지 사용 (2027-01-01 데이터가 부족해 30일에서 늘림).
//      매일 자동 수집하는 가격(daily)은 그 출처의 가장 최근 수집일 가격만 쓴다 — 사이트에서 내려간 상품을 계속 쓰지 않게
//   ⓔ 병이 여러 개인 제품은 국내·일본 각각 최저가끼리 비교, "여러 병 묶음" 표시
//   ⓕ 국내 가격이 없으면 판정 보류
//
// §8-⑪ 결정 (2026-12-22): 국내 판매가(원)는 90일 안 매장별 최근 가격의 가운데 값.
//   행사가도 시세라 넣는다 (2026-12-29 바꿈). 같은 매장의 정상가와 행사가는 각각 가격 하나로 센다.
//   국내 기준가는 면세점가(달러, 최저)와 국내 판매가(가운데 값) 중 싼 쪽
//
// 일본 공항 면세점 가격은 시내 가격이 아니라서 계산에 넣지 않는다 (§8-⑭, airport.ts).
//
// 원화 환산은 오늘(asOf) 환율을 쓴다 — 여행자가 지금 사면 내는 돈.
// 시세 분리는 같은 매장·같은 상품의 90일 안 첫 가격과 지금 가격을 비교한다.

import { isAirportSource } from "./airport";

export const FAIR_SAVINGS_RATE = 0.2;
export const CITY_TOLERANCE = 0.1;
export const FRESH_DAYS = 30; // 면세점가, 국내 행사가, 매일 자동 수집하는 가격
export const JP_FRESH_DAYS = 60; // 일본 직접 조사·매대 사진 가격 (§8-②ⓓ)
export const HISTORY_DAYS = 90;
export const JP_CONSUMPTION_TAX = 0.1; // 주류는 표준세율 10% (경감세율 대상 아님)

export type City = "fukuoka" | "osaka" | "tokyo";
export type Area = City | "online" | "all";
export type Currency = "JPY" | "USD" | "KRW";

export interface Offer {
  productId: string;
  sourceId: string;
  sourceName: string;
  storeId: number | null;
  storeName: string | null;
  city: City | null;
  sku: string;
  date: string; // YYYY-MM-DD (KST)
  currency: Currency;
  price: number; // 출처에 적힌 판매가
  taxIncluded: boolean | null;
  url: string | null;
  daily: boolean; // 매일 자동 수집하는 가격 (prices.kind = online)
  promo?: boolean; // 행사가
}

/** 날짜 → 1단위당 원화. 그 날짜에 값이 없으면 직전 날짜 값을 쓴다. */
export interface FxRow {
  date: string;
  quote: "USD" | "JPY";
  krwPerUnit: number;
}

export type HoldReason = "no_japan" | "no_domestic" | "no_data";

export interface StoreResult {
  productId: string;
  area: Exclude<Area, "all">;
  storeKey: string;
  storeId: number | null;
  storeName: string;
  sourceId: string;
  sku: string;
  priceYen: number;
  taxFreeYen: number;
  krw: number;
  observedOn: string;
  url: string | null;
  savingsRate: number | null; // 국내 기준가가 없으면 null
  withinCity: boolean; // 그 지역 최저가 +10% 이내
  fair: boolean;
}

export interface DomesticPrice {
  krw: number;
  sourceId: string;
  sourceName: string;
  price: number;
  currency: Currency;
  observedOn: string;
  url: string | null;
}

export interface RetailPrice extends DomesticPrice {
  storeCount: number;
  minKrw: number;
  maxKrw: number;
}

export interface AreaResult {
  productId: string;
  area: Area;
  status: "fair" | "not_fair" | "hold";
  holdReason: HoldReason | null;
  domestic: DomesticPrice | null; // 판정 기준: 아래 둘 중 싼 것 (§8-②)
  dutyFree: DomesticPrice | null; // 면세점가 (달러)
  retail: RetailPrice | null; // 국내 판매가 (원, 매장별 최근 가격의 가운데 값)
  retailPromo: { krw: number; observedOn: string } | null; // 30일 안 가장 싼 행사가
  best: StoreResult | null; // 그 지역 최저가 매장
  savingsRate: number | null;
  multiBottle: boolean;
  storeCount: number;
  trend: { spanDays: number; shopKrw: number; fxKrw: number; fromOn: string } | null;
  domestic90d: { minKrw: number; maxKrw: number; days: number } | null;
}

export interface FairInput {
  asOf: string;
  productIds: string[];
  offers: Offer[];
  fx: FxRow[];
}

export interface FairOutput {
  fxJpy: number;
  fxUsd: number;
  areas: AreaResult[];
  stores: StoreResult[];
}

const DAY_MS = 86_400_000;
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

export function createFxLookup(rows: FxRow[]) {
  const byQuote = new Map<string, FxRow[]>();
  for (const r of rows) {
    const list = byQuote.get(r.quote) ?? [];
    list.push(r);
    byQuote.set(r.quote, list);
  }
  for (const list of byQuote.values()) list.sort((a, b) => a.date.localeCompare(b.date));
  /** 그 날짜 이전(포함) 가장 최근 환율. KRW는 1. 없으면 null. */
  return (currency: Currency, date: string): number | null => {
    if (currency === "KRW") return 1;
    const list = byQuote.get(currency) ?? [];
    let found: number | null = null;
    for (const r of list) {
      if (r.date > date) break;
      found = r.krwPerUnit;
    }
    return found;
  };
}

/** 일본 가격을 관광객 면세가(엔)로. 세금 포함 여부를 모르면 포함으로 본다(일본은 총액 표시 의무). */
export function taxFreeYen(price: number, taxIncluded: boolean | null): number {
  return taxIncluded === false ? price : price / (1 + JP_CONSUMPTION_TAX);
}

const storeKeyOf = (o: Offer) => (o.storeId != null ? `store:${o.storeId}` : `source:${o.sourceId}`);
const offerKeyOf = (o: Offer) => `${storeKeyOf(o)}|${o.sku}`;
const isJapan = (o: Offer) => o.currency === "JPY";
const freshDaysOf = (o: Offer) => (isJapan(o) && !o.daily ? JP_FRESH_DAYS : FRESH_DAYS);
const round2 = (n: number) => Math.round(n * 100) / 100;
const round4 = (n: number) => Math.round(n * 10000) / 10000;

/** 매일 자동 수집하는 출처마다 가장 최근 수집일 (asOf 이전, 30일 안). */
function latestDailyDates(offers: Offer[], asOf: string): Map<string, string> {
  const latest = new Map<string, string>();
  for (const o of offers) {
    if (!o.daily) continue;
    const age = daysBetween(o.date, asOf);
    if (age < 0 || age > FRESH_DAYS) continue;
    const prev = latest.get(o.sourceId);
    if (!prev || o.date > prev) latest.set(o.sourceId, o.date);
  }
  return latest;
}

/** 가운데 값. 짝수면 가운데 둘의 평균 */
export function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/** 국내 판매가 대표가 (§8-⑪). 매장마다 90일 안 가장 최근 정상가와 행사가 하나씩, 매장을 모르는 가격은 모두 한 곳으로 센다. */
function retailOf(history: Offer[]): RetailPrice | null {
  const perStore = new Map<string, Offer>();
  for (const o of history) {
    if (o.currency !== "KRW") continue;
    const key = `${o.storeId ?? "unknown"}:${o.promo ? "promo" : "regular"}`;
    const prev = perStore.get(key);
    // 같은 날 두 가격이면 싼 것
    if (!prev || o.date > prev.date || (o.date === prev.date && o.price < prev.price)) perStore.set(key, o);
  }
  const used = [...perStore.values()];
  if (used.length === 0) return null;
  const won = used.map((o) => o.price);
  const krw = round2(median(won));
  return {
    krw,
    sourceId: used[0].sourceId,
    sourceName: "국내 판매가", // 조사처 이름은 화면에 내지 않는다 (§8-⑧)
    price: krw,
    currency: "KRW",
    observedOn: used.reduce((d, o) => (o.date > d ? o.date : d), used[0].date),
    url: null,
    storeCount: new Set(used.map((o) => o.storeId)).size,
    minKrw: Math.min(...won),
    maxKrw: Math.max(...won),
  };
}

/**
 * 같은 매장·상품은 가장 최근 것만. 쓸 수 있는 기간(일본 조사 60일, 나머지 30일)이 지났거나 asOf 이후면 버린다.
 * 매일 자동 수집하는 가격은 그 출처의 가장 최근 수집일에 있는 것만 남긴다.
 */
function latestFresh(offers: Offer[], asOf: string, dailyLatest: Map<string, string>): Offer[] {
  const latest = new Map<string, Offer>();
  for (const o of offers) {
    const age = daysBetween(o.date, asOf);
    if (age < 0 || age > freshDaysOf(o)) continue;
    if (o.daily && o.date !== dailyLatest.get(o.sourceId)) continue;
    const k = offerKeyOf(o);
    const prev = latest.get(k);
    if (!prev || o.date > prev.date) latest.set(k, o);
  }
  return [...latest.values()];
}

/** 한 매장 안에서 같은 제품의 상품(SKU)이 둘 이상이면 여러 병 묶음. */
function hasMultiBottle(offers: Offer[]): boolean {
  const skus = new Map<string, Set<string>>();
  for (const o of offers) {
    const k = storeKeyOf(o);
    const set = skus.get(k) ?? new Set<string>();
    set.add(o.sku);
    skus.set(k, set);
  }
  return [...skus.values()].some((s) => s.size > 1);
}

export function computeFairPrices(input: FairInput): FairOutput {
  const { asOf } = input;
  const cityOffers = input.offers.filter((o) => !isAirportSource(o.sourceId));
  const fxAt = createFxLookup(input.fx);
  const fxJpy = fxAt("JPY", asOf);
  const fxUsd = fxAt("USD", asOf);
  if (fxJpy == null || fxUsd == null) throw new Error(`${asOf} 이전 환율이 없습니다`);
  const toKrwToday = (currency: Currency, amount: number) => amount * fxAt(currency, asOf)!;

  const byProduct = new Map<string, Offer[]>();
  for (const o of cityOffers) {
    if (daysBetween(o.date, asOf) < 0 || daysBetween(o.date, asOf) > HISTORY_DAYS) continue;
    const list = byProduct.get(o.productId) ?? [];
    list.push(o);
    byProduct.set(o.productId, list);
  }

  const areas: AreaResult[] = [];
  const stores: StoreResult[] = [];
  const dailyLatest = latestDailyDates(cityOffers, asOf);

  for (const productId of input.productIds) {
    const history = byProduct.get(productId) ?? [];
    const fresh = latestFresh(history, asOf, dailyLatest);
    const domesticFresh = fresh.filter((o) => !isJapan(o));
    const japanFresh = fresh.filter(isJapan);
    const multiBottle = hasMultiBottle(fresh.filter((o) => !o.promo)); // 같은 병의 행사가는 다른 병이 아니다

    // 면세점가: 30일 안 최저가 (오늘 환율)
    const cheapest = (list: Offer[]): DomesticPrice | null => {
      let min: DomesticPrice | null = null;
      for (const o of list) {
        const krw = toKrwToday(o.currency, o.price);
        if (min && krw >= min.krw) continue;
        min = {
          krw: round2(krw),
          sourceId: o.sourceId,
          sourceName: o.storeName ?? o.sourceName,
          price: o.price,
          currency: o.currency,
          observedOn: o.date,
          url: o.url,
        };
      }
      return min;
    };
    // 국내 면세점은 달러로 판다. 원으로 적힌 국내 가격은 일반 판매가
    const dutyFree = cheapest(domesticFresh.filter((o) => o.currency === "USD"));
    const retail = retailOf(history);
    const domestic: DomesticPrice | null = !retail || (dutyFree && dutyFree.krw <= retail.krw) ? dutyFree : retail;
    const promo = domesticFresh.filter((o) => o.currency === "KRW" && o.promo).reduce<Offer | null>((m, o) => (!m || o.price < m.price ? o : m), null);
    const retailPromo = promo && { krw: promo.price, observedOn: promo.date };

    // 국내 가격 범위(최근 90일): 날짜별 국내 최저가를 그날 환율로
    const dailyMin = new Map<string, number>();
    for (const o of history) {
      if (isJapan(o)) continue;
      const rate = fxAt(o.currency, o.date);
      if (rate == null) continue;
      const krw = o.price * rate;
      const prev = dailyMin.get(o.date);
      if (prev == null || krw < prev) dailyMin.set(o.date, krw);
    }
    const domestic90d =
      dailyMin.size > 0
        ? {
            minKrw: round2(Math.min(...dailyMin.values())),
            maxKrw: round2(Math.max(...dailyMin.values())),
            days: dailyMin.size,
          }
        : null;

    // 매장별: 한 매장 안에서 병이 여러 개면 가장 싼 것
    const perStore = new Map<string, StoreResult>();
    for (const o of japanFresh) {
      const tf = taxFreeYen(o.price, o.taxIncluded);
      const krw = toKrwToday("JPY", tf);
      const key = storeKeyOf(o);
      const prev = perStore.get(key);
      if (prev && prev.krw <= krw) continue;
      perStore.set(key, {
        productId,
        area: o.city ?? "online",
        storeKey: key,
        storeId: o.storeId,
        storeName: o.storeName ?? o.sourceName,
        sourceId: o.sourceId,
        sku: o.sku,
        priceYen: o.price,
        taxFreeYen: round2(tf),
        krw: round2(krw),
        observedOn: o.date,
        url: o.url,
        savingsRate: null,
        withinCity: false,
        fair: false,
      });
    }

    const savingsOf = (krw: number) => (domestic ? round4(1 - krw / domestic.krw) : null);

    // 시세 분리: 같은 매장·같은 상품의 90일 안 첫 관측과 지금 가격
    const trendOf = (s: StoreResult): AreaResult["trend"] => {
      const series = history
        .filter((o) => isJapan(o) && storeKeyOf(o) === s.storeKey && o.sku === s.sku)
        .sort((a, b) => a.date.localeCompare(b.date));
      const first = series[0];
      if (!first || first.date === s.observedOn) return null;
      const fxThen = fxAt("JPY", first.date);
      if (fxThen == null) return null;
      const yenThen = taxFreeYen(first.price, first.taxIncluded);
      return {
        fromOn: first.date,
        spanDays: daysBetween(first.date, asOf),
        shopKrw: round2((s.taxFreeYen - yenThen) * fxThen),
        fxKrw: round2(s.taxFreeYen * (fxJpy - fxThen)),
      };
    };

    const areaRow = (area: Area, list: StoreResult[]): AreaResult => {
      const best = list.reduce<StoreResult | null>((m, s) => (!m || s.krw < m.krw ? s : m), null);
      const savingsRate = best ? savingsOf(best.krw) : null;
      const holdReason: HoldReason | null = !best && !domestic ? "no_data" : !best ? "no_japan" : !domestic ? "no_domestic" : null;
      return {
        productId,
        area,
        status: holdReason ? "hold" : savingsRate! >= FAIR_SAVINGS_RATE ? "fair" : "not_fair",
        holdReason,
        domestic,
        dutyFree,
        retail,
        retailPromo,
        best,
        savingsRate,
        multiBottle,
        storeCount: list.length,
        trend: best ? trendOf(best) : null,
        domestic90d,
      };
    };

    const byArea = new Map<Exclude<Area, "all">, StoreResult[]>();
    for (const s of perStore.values()) {
      const list = byArea.get(s.area) ?? [];
      list.push(s);
      byArea.set(s.area, list);
    }
    for (const [area, list] of byArea) {
      const min = Math.min(...list.map((s) => s.krw));
      for (const s of list) {
        s.savingsRate = savingsOf(s.krw);
        s.withinCity = s.krw <= min * (1 + CITY_TOLERANCE) + 1e-9;
        s.fair = s.savingsRate != null && s.savingsRate >= FAIR_SAVINGS_RATE && s.withinCity;
        stores.push(s);
      }
      areas.push(areaRow(area, list));
    }
    // 제품 요약: 모든 지역(온라인 포함) 중 최저가. 일본 가격이 없어도 보류 사유와 함께 늘 한 행.
    areas.push(areaRow("all", [...perStore.values()]));
  }

  return { fxJpy, fxUsd, areas, stores };
}
