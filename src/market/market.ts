// 여행자용 버전의 시세 (docs/spec-travel.md §2). DB 없이 도는 순수 함수라 서버와 화면이 같이 쓴다.
// 대표가 = 그 도시 매장들의 평균. 매장마다 마지막으로 조사한 가격을 쓰고, 오래됐다고 빼지 않는다 (2026-12-30 사용자 결정).
// 모두 세금 포함 엔: 2026-11-01부터 매장에서는 세금 포함 가격을 내고, 출국할 때 소비세를 환급받는다.
import { JP_CONSUMPTION_TAX, taxFreeYen } from "../pricing/fair";

/** 평균보다 이만큼까지 비싸면 "평균 수준"으로 본다 */
export const NEAR_AVERAGE = 0.1;
/** 환급 조건: 한 매장에서 하루에 산 금액(세금 별도). 일본 관광청 안내, 2026-12-30 확인 */
export const REFUND_MIN_YEN = 5000;

export interface MarketRow {
  productId: string;
  storeName: string;
  date: string; // YYYY-MM-DD
  price: number;
  taxIncluded: boolean | null; // 모르면 포함으로 본다 (일본은 세금 포함 표시가 의무)
}

export interface ShopPrice {
  storeName: string;
  yen: number;
}

export interface Market {
  avgYen: number;
  shops: ShopPrice[]; // 싼 순서. 한 곳 이상
}

export const withTaxYen = (price: number, taxIncluded: boolean | null) => Math.round(taxIncluded === false ? price * (1 + JP_CONSUMPTION_TAX) : price);
/** 소비세를 모두 환급받았을 때 */
export const refundedYen = (yen: number) => taxFreeYen(yen, true);

export function buildMarkets(rows: MarketRow[]): Map<string, Market> {
  const byProduct = new Map<string, Map<string, { date: string; yen: number }>>();
  for (const r of rows) {
    const shops = byProduct.get(r.productId) ?? new Map<string, { date: string; yen: number }>();
    byProduct.set(r.productId, shops);
    const yen = withTaxYen(r.price, r.taxIncluded);
    const old = shops.get(r.storeName);
    // 같은 날 상자 유무 등으로 가격이 둘이면 싼 쪽
    if (!old || r.date > old.date || (r.date === old.date && yen < old.yen)) shops.set(r.storeName, { date: r.date, yen });
  }
  return new Map(
    [...byProduct].map(([id, m]) => {
      const shops = [...m].map(([storeName, { yen }]) => ({ storeName, yen })).sort((a, b) => a.yen - b.yen || a.storeName.localeCompare(b.storeName, "ko"));
      return [id, { avgYen: Math.round(shops.reduce((s, x) => s + x.yen, 0) / shops.length), shops }];
    }),
  );
}

export type Verdict = "buy" | "near" | "elsewhere";

/** 매대 가격(세금 포함 엔)을 평균 시세와 견준다 */
export function judgeTag(yen: number, m: Market): Verdict {
  if (yen <= m.avgYen) return "buy";
  return yen <= Math.round(m.avgYen * (1 + NEAR_AVERAGE)) ? "near" : "elsewhere";
}

/** 환급받은 가격이 한국 가격(koreaPrice)보다 얼마나 싼가 (원). 비싸면 음수, 한국 가격을 모르면 null */
export const savedVsKorea = (yen: number, koreaKrw: number | null | undefined, fxJpy: number): number | null =>
  koreaKrw == null ? null : koreaKrw - refundedYen(yen) * fxJpy;

export type Budget = "low" | "mid" | "high";
export const BUDGETS: { id: Budget; label: string }[] = [
  { id: "low", label: "5만 원 이하" },
  { id: "mid", label: "5~10만 원" },
  { id: "high", label: "10만 원 초과" },
];
export const budgetOf = (krw: number): Budget => (krw <= 50_000 ? "low" : krw <= 100_000 ? "mid" : "high");
