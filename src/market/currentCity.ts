import { cookies } from "next/headers";
import { CITY_COOKIE, DEFAULT_CITY, isCity, type City } from "./city";

/** 고른 지역. 요청마다 다르므로 <Suspense> 안에서만 부른다 */
export async function currentCity(): Promise<City> {
  const v = (await cookies()).get(CITY_COOKIE)?.value;
  return isCity(v) ? v : DEFAULT_CITY;
}
