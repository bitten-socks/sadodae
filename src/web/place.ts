import { cookies } from "next/headers";
import { isPlace, PLACE_COOKIE, type Place } from "./pricing";

/** 어느 시세로 볼지: 주소의 ?city= → 이 기기에 기억한 값 → 후쿠오카 */
export async function resolvePlace(param: string | undefined): Promise<Place> {
  if (isPlace(param)) return param;
  const saved = (await cookies()).get(PLACE_COOKIE)?.value;
  return isPlace(saved) ? saved : "fukuoka";
}
