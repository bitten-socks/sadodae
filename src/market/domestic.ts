// 국내 면세점에 없는 추천 술과 그 국내 구매가 (data/domestic-prices.json, 2027-01-01·02 사용자가 확인해 준 값. 맥캘란은 2026-12-28 이마트 조사).
// 추천에서 빠진 술도 사진·이름으로 찾을 수 있어 남겨 둔다.
// 면세점에서 살 수 없으므로 판정과 추천 순서에서 면세점가 대신 견준다 (같은 날 사용자 결정). 가격이 null이면 아직 모르는 술.
import data from "../../data/domestic-prices.json";

const drinks: Record<string, number | null> = data.drinks;

export const DOMESTIC_CHECKED_ON = data.checkedOn;
/** 면세점에 없다고 확인한 술이면 국내 구매가, 확인하지 않은 술이면 null */
export const notInDutyFree = (id: string): { krw: number | null } | null => (Object.hasOwn(drinks, id) ? { krw: drinks[id] } : null);

/** 일본 가격과 견줄 한국 가격: 면세점가, 면세점에 없는 술은 국내 구매가. 둘 다 모르면 null */
export function koreaPrice(id: string, dutyFreeKrw: number | null | undefined): { krw: number; from: "dutyfree" | "domestic" } | null {
  if (dutyFreeKrw != null) return { krw: dutyFreeKrw, from: "dutyfree" };
  const krw = notInDutyFree(id)?.krw;
  return krw != null ? { krw, from: "domestic" } : null;
}
