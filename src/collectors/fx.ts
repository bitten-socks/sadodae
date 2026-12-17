// 날짜별 환율 (spec §1-2: 엔화 가격 변화와 환율 변화를 나눠 본다).
// Frankfurter API — 유럽중앙은행(ECB) 기준환율, 키 불필요. 하루 1회 2번 요청.
// 주말·휴일에는 직전 영업일 값이 오므로 published_on에 실제 공시일을 함께 남긴다.

export const FX_SOURCE = "frankfurter (ECB)";
const API = "https://api.frankfurter.dev/v1/latest";

export interface FxRow {
  rateDate: string;
  quote: "USD" | "JPY";
  krwPerUnit: number;
  source: string;
  publishedOn: string;
}

interface FrankfurterResponse {
  base?: string;
  date?: string;
  rates?: Record<string, number>;
}

export function parseFrankfurter(quote: "USD" | "JPY", body: FrankfurterResponse, rateDate: string): FxRow {
  const krw = body.rates?.KRW;
  if (body.base !== quote || typeof krw !== "number" || !(krw > 0) || !body.date) {
    throw new Error(`환율 응답 구조가 바뀜: ${JSON.stringify(body).slice(0, 200)}`);
  }
  return { rateDate, quote, krwPerUnit: krw, source: FX_SOURCE, publishedOn: body.date };
}

export async function fetchFxRates(
  fetchFn: (url: string) => Promise<Response>,
  rateDate: string,
): Promise<FxRow[]> {
  const rows: FxRow[] = [];
  for (const quote of ["USD", "JPY"] as const) {
    const res = await fetchFn(`${API}?base=${quote}&symbols=KRW`);
    rows.push(parseFrankfurter(quote, (await res.json()) as FrankfurterResponse, rateDate));
  }
  return rows;
}
