import { cookies } from "next/headers";
import { isPlace, PLACE_COOKIE, RETAIL_MENU_MIN, type Place } from "./pricing";
import { getRetailCount } from "./queries";

/**
 * 어느 가격으로 볼지: 주소의 ?city= → 이 기기에 기억한 값 → 후쿠오카.
 * 국내 판매가가 모자라 메뉴를 숨긴 동안에는 "국내 가격"도 후쿠오카로 연다 (§8-⑫).
 */
export async function resolvePlace(param: string | undefined): Promise<Place> {
  const wanted = isPlace(param) ? param : (await cookies()).get(PLACE_COOKIE)?.value;
  if (!isPlace(wanted)) return "fukuoka";
  if (wanted !== "korea") return wanted;
  const retail = await getRetailCount();
  return retail.ok && retail.data >= RETAIL_MENU_MIN ? "korea" : "fukuoka";
}
