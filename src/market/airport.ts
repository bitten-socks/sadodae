// 고른 지역의 공항 면세점 가격 (수집은 main 브랜치, spec-v1 §8-⑭). 대표가 평균에는 넣지 않고 따로 보여 준다.
import { AIRPORTS } from "../pricing/airport";
import { airportPrices, type AirportPrice, type AirportRow } from "../web/airport";
import type { City } from "./city";
import { refundedYen, type Market } from "./market";

export type { AirportPrice };

/** 그 지역의 공항에서 파는 가격, 싼 순서. 없으면 빈 배열 */
export const airportsIn = (rows: AirportRow[], productId: string, city: City): AirportPrice[] =>
  airportPrices(rows, productId, []).filter((p) => AIRPORTS[p.sourceId].city === city);

/** 공항 가격이 시내에서 환급받은 대표가보다 얼마나 비싼가 (엔). 이미 면세가라 세금을 다시 빼지 않는다. 음수면 공항이 싸다 */
export const airportGapYen = (airport: AirportPrice, market: Market): number => Math.round(airport.yen) - Math.round(refundedYen(market.avgYen));
