// 일본 공항 면세점 (spec §6-2, §8-⑭). 시내 가격과 섞지 않는다:
// 적정가 계산(fair.ts)은 이 출처들을 통째로 빼고, 화면은 "일본 공항 면세점"으로 따로 보여 준다.
// 이미 면세 가격이라 소비세를 다시 빼지 않는다 (prices.tax_included = false).
import type { City } from "./fair";

export const AIRPORTS = {
  kix_dfs: { label: "간사이공항", city: "osaka", cityLabel: "오사카" },
  hnd_dfs: { label: "하네다공항", city: "tokyo", cityLabel: "도쿄" },
  nrt_dfs: { label: "나리타공항", city: "tokyo", cityLabel: "도쿄" },
} as const satisfies Record<string, { label: string; city: City; cityLabel: string }>;

export type AirportSource = keyof typeof AIRPORTS;
export const AIRPORT_SOURCES = Object.keys(AIRPORTS) as AirportSource[];
export const isAirportSource = (id: string): id is AirportSource => Object.hasOwn(AIRPORTS, id);
