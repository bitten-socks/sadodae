// 인기 술 (data/popular.json). 공식 판매 순위가 아니라, 여러 추천 글과 판매 순위 기사에 이름이 나온 술이다.
// 두 자료 이상에 나온 술에, 여행자가 많이 찾는 일본 위스키와 스카치를 더해 20종으로 골랐다 (2026-12-30 승인).
// 순서는 언급한 자료가 많은 순, 같으면 싼 순.
import data from "../../data/popular.json";

export interface PopularSource {
  name: string;
  url: string;
}

const sources: Record<string, PopularSource> = data.sources;
const drinks: Record<string, string[]> = data.drinks;

export const POPULAR_CHECKED_ON = data.checkedOn;
export const POPULAR_SOURCES = Object.values(sources);
export const popularIds = Object.keys(drinks);
export const popularCount = (id: string) => drinks[id]?.length ?? 0;

export function popularItems<T extends { id: string; market: { avgYen: number } }>(items: T[]): T[] {
  return items.filter((i) => popularCount(i.id) > 0).sort((a, b) => popularCount(b.id) - popularCount(a.id) || a.market.avgYen - b.market.avgYen);
}
