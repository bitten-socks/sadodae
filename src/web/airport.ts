// 일본 공항 면세점 가격을 화면에 보여 줄 모양으로 (spec §8-⑭). DB 없이 동작하는 순수 함수.
import { AIRPORTS, AIRPORT_SOURCES, isAirportSource, type AirportSource } from "@/pricing/airport";
import type { City, ListItem } from "./pricing";

const DAY = 86_400_000;
/** 수집이 이만큼 끊기면 공항 가격을 보여 주지 않는다 */
export const AIRPORT_FRESH_DAYS = 30;

/** prices의 한 행 */
export interface AirportRow {
  productId: string;
  sourceId: string;
  price: number;
  listPrice: number | null;
  on: string;
  url: string | null;
}

export interface AirportPrice {
  sourceId: AirportSource;
  label: string; // "간사이공항"
  yen: number; // 면세가. 세금을 다시 빼지 않는다
  regularYen: number | null; // 행사 중일 때의 정가
  on: string;
  url: string | null;
  /** 가까운 도시의 가장 싼 면세가와의 차이. 양수면 시내가 싸다. 시내 가격이 없으면 null */
  city: { label: string; gapYen: number } | null;
}

const daysBetween = (a: string, b: string) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY;

/** 공항마다 가장 최근에 수집한 날의 가격만 남긴다. 그날 없는 상품은 지금 팔지 않는 것으로 본다. */
export function latestAirportRows(rows: AirportRow[], today: string): AirportRow[] {
  const latest = new Map<string, string>();
  for (const r of rows) {
    if (isAirportSource(r.sourceId) && r.on > (latest.get(r.sourceId) ?? "")) latest.set(r.sourceId, r.on);
  }
  return rows.filter((r) => r.on === latest.get(r.sourceId) && daysBetween(r.on, today) <= AIRPORT_FRESH_DAYS);
}

/** 술 하나의 공항별 가격, 싼 순서. 같은 공항에 상품이 둘이면 싼 쪽 */
export function airportPrices(rows: AirportRow[], productId: string, stores: { area: string; taxFreeYen: number }[]): AirportPrice[] {
  return AIRPORT_SOURCES.flatMap((sourceId) => {
    const [r] = rows.filter((x) => x.productId === productId && x.sourceId === sourceId).sort((a, b) => a.price - b.price);
    if (!r) return [];
    const { label, city, cityLabel } = AIRPORTS[sourceId];
    const inCity = stores.filter((s) => s.area === city).map((s) => s.taxFreeYen);
    return [{
      sourceId,
      label,
      yen: r.price,
      regularYen: r.listPrice != null && r.listPrice > r.price ? r.listPrice : null,
      on: r.on,
      url: r.url,
      city: inCity.length > 0 ? { label: cityLabel, gapYen: Math.round(r.price) - Math.round(Math.min(...inCity)) } : null,
    }];
  }).sort((a, b) => a.yen - b.yen);
}

/**
 * 공항 면세점에서만 파는 술: 공항 한정으로 확인해 올린 술(airport-items.json의 products) 중
 * 고른 도시의 공항에 있고, 시내나 한국에서 확인된 가격이 없는 것.
 */
export function airportOnly(items: ListItem[], rows: AirportRow[], city: City, limitedIds: ReadonlySet<string>): { item: ListItem; prices: AirportPrice[] }[] {
  return items
    .filter((i) => limitedIds.has(i.id) && i.japanCities.length === 0 && !i.dutyFree && !i.retail)
    .map((item) => ({ item, prices: airportPrices(rows, item.id, []).filter((p) => AIRPORTS[p.sourceId].city === city) }))
    .filter((x) => x.prices.length > 0)
    .sort((a, b) => a.prices[0].yen - b.prices[0].yen);
}
