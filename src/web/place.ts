import { cookies } from "next/headers";
import { isPlace, PLACE_COOKIE, type Place } from "./pricing";

/** 지금 사는 장소: 주소의 ?city= → 이 기기에 기억한 값 → 후쿠오카. chosen = 사용자가 한 번이라도 골랐는지 */
export async function resolvePlace(param: string | undefined): Promise<{ place: Place; chosen: boolean }> {
  if (isPlace(param)) return { place: param, chosen: true };
  const saved = (await cookies()).get(PLACE_COOKIE)?.value;
  return isPlace(saved) ? { place: saved, chosen: true } : { place: "fukuoka", chosen: false };
}
