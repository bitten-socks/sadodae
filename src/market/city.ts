// 지역. 고른 지역은 쿠키에 두어 서버가 그 지역의 시세로 화면을 만든다. 가격이 없는 지역도 고를 수 있다:
// 찍은 가격이 쌓여야 그 지역의 대표가를 만들 수 있다 (docs/spec-travel.md §3).
import type { City } from "../shelf/reward";

export type { City };
export const CITIES: { id: City; name: string }[] = [
  { id: "osaka", name: "오사카" },
  { id: "fukuoka", name: "후쿠오카" },
  { id: "tokyo", name: "도쿄" },
];
export const DEFAULT_CITY: City = "osaka";
export const CITY_COOKIE = "sadodae-city";

export const isCity = (v: unknown): v is City => CITIES.some((c) => c.id === v);
export const cityName = (id: City) => CITIES.find((c) => c.id === id)!.name;
