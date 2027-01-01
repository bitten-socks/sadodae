// 국내 면세점에 없는 추천 술과 그 국내 구매가 (data/domestic-prices.json, 2027-01-01 사용자가 확인해 준 값).
// 참고로 보여 주기만 하고 대표가·판정·추천 순서에는 쓰지 않는다. 가격이 null이면 아직 모르는 술.
import data from "../../data/domestic-prices.json";

const drinks: Record<string, number | null> = data.drinks;

export const DOMESTIC_CHECKED_ON = data.checkedOn;
/** 면세점에 없다고 확인한 술이면 국내 구매가, 확인하지 않은 술이면 null */
export const notInDutyFree = (id: string): { krw: number | null } | null => (Object.hasOwn(drinks, id) ? { krw: drinks[id] } : null);
