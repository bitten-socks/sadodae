// 인기 술 (data/popular.json). 공식 판매 순위가 아니라, 여러 추천 글과 판매 순위 기사에 이름이 나온 술이다.
// 거기에 국내에서 유명해 직접 고른 술(picked)을 더해 20종이다 (2027-01-02 사용자 결정). 직접 고른 술은 근거 자료가 없다.
// 순서는 한국에서 살 때보다 많이 아끼는 순: 면세점가, 면세점에 없는 술은 국내 구매가와 견준다 (2026-12-30, 2027-01-01 사용자 결정).
import data from "../../data/popular.json";

export interface PopularSource {
  name: string;
  url: string;
}

const sources: Record<string, PopularSource> = data.sources;
const drinks: Record<string, string[]> = { ...data.drinks, ...Object.fromEntries(data.picked.map((id) => [id, []])) };

export const POPULAR_CHECKED_ON = data.checkedOn;
export const POPULAR_SOURCES = Object.values(sources);
export const popularIds = Object.keys(drinks);
export const popularCount = (id: string) => drinks[id]?.length ?? 0;

/** saved: 환급받은 대표가가 한국 가격보다 얼마나 싼가(원). 모르면 null */
export function popularItems<T extends { id: string; market: { avgYen: number } }>(items: T[], saved: (i: T) => number | null): T[] {
  // 아끼는 술(많이 아끼는 순) → 한국 가격을 모르는 술 → 한국이 더 싼 술
  const group = (v: number | null) => (v == null ? 1 : v > 0 ? 0 : 2);
  return items
    .filter((i) => Object.hasOwn(drinks, i.id))
    .map((i) => ({ i, v: saved(i) }))
    .sort((a, b) => group(a.v) - group(b.v) || (b.v ?? 0) - (a.v ?? 0) || popularCount(b.i.id) - popularCount(a.i.id) || a.i.market.avgYen - b.i.market.avgYen)
    .map(({ i }) => i);
}
