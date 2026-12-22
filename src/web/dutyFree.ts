// 여행자 주류 면세 한도 계산 (spec §6-1). 담기 화면에서 쓴다.
//
// 관세청 '여행자 휴대품 통관' 면세범위 (2026-12-21 확인):
//   "주류(전체 용량이 2L이하이고 총 가격이 미화 400달러 이하)" — 기본 면세 800달러와 별도
//   만 19세 미만(출생년도 기준)은 주류 면세 없음. 병 수 제한은 안내에 없다.
//   넘는 물품은 자진신고 대상(자진신고 시 관세 30% 경감, 미신고 시 가산세).
import { JP_CONSUMPTION_TAX } from "../pricing/fair";

export const LIQUOR_ALLOWANCE = {
  volumeMl: 2000,
  usd: 400,
  minAge: 19,
  checkedOn: "2026-12-21",
  sourceUrl: "https://www.customs.go.kr/kcs/cm/cntnts/cntntsView.do?mi=2837&cntntsId=829",
  sourceName: "관세청 여행자 휴대품 통관",
} as const;

export interface CartLine {
  key: string; // 같은 제품을 다른 가격으로 두 번 담을 수 있게
  productId: string;
  nameKo: string;
  volumeMl: number;
  yen: number; // 매대에 적힌 가격
  taxIncluded: boolean; // 매대 가격이 세금 포함인가
  taxRefund: boolean; // 일본 면세(소비세 환급)를 받는가
  domesticKrw: number | null; // 담을 때의 국내 기준가 (한국에서 담으면 국내 판매가)
  domesticLabel?: string; // 기준가의 이름 (면세점가 / 국내 판매가)
  // 한국에서 담은 술: 낸 돈(원). 있으면 yen은 0이고 면세 한도 계산에 넣지 않는다
  won?: number;
  dutyFreeKrw?: number | null;
  japanKrw?: number | null;
}

/** 한국에서 담은 줄인가 */
export const isKorean = (l: Pick<CartLine, "won">): l is { won: number } => (l.won ?? 0) > 0;

export interface KoreaSummary {
  count: number;
  paidKrw: number;
  retail: { baseKrw: number; paidKrw: number } | null; // 국내 판매가를 아는 병만
  japan: { baseKrw: number; paidKrw: number } | null; // 일본 면세가를 아는 병만
}

export function summarizeKorea(all: CartLine[]): KoreaSummary {
  const lines = all.filter(isKorean) as (CartLine & { won: number })[];
  const against = (base: (l: CartLine) => number | null | undefined) => {
    const known = lines.filter((l) => (base(l) ?? 0) > 0);
    if (known.length === 0) return null;
    return { baseKrw: known.reduce((s, l) => s + base(l)!, 0), paidKrw: known.reduce((s, l) => s + l.won, 0) };
  };
  return {
    count: lines.length,
    paidKrw: lines.reduce((s, l) => s + l.won, 0),
    retail: against((l) => l.domesticKrw),
    japan: against((l) => l.japanKrw),
  };
}

/** 실제로 내는 엔화: 면세를 받으면 세금 뺀 값, 아니면 세금 포함 값. */
export function paidYen(line: Pick<CartLine, "yen" | "taxIncluded" | "taxRefund">): number {
  const taxFree = line.taxIncluded ? line.yen / (1 + JP_CONSUMPTION_TAX) : line.yen;
  return line.taxRefund ? taxFree : taxFree * (1 + JP_CONSUMPTION_TAX);
}

export interface CartSummary {
  count: number;
  volumeMl: number;
  paidKrw: number;
  paidUsd: number;
  remainingMl: number; // 음수면 넘음
  remainingUsd: number;
  overVolume: boolean;
  overUsd: boolean;
  over: boolean; // 둘 중 하나라도 넘으면 면세 범위 밖
  savings: {
    domesticKrw: number; // 국내 가격이 있는 병만의 국내 기준가 합계
    paidKrw: number; // 같은 병들의 낸 돈
    amount: number;
    rate: number | null;
    excluded: number; // 국내 가격이 없어 절약 합계에서 뺀 병 수
  };
}

/** 일본에서 담은 술만 센다. 한국에서 산 술은 면세 한도와 상관없다. */
export function summarizeCart(all: CartLine[], fxJpy: number, fxUsd: number): CartSummary {
  const lines = all.filter((l) => !isKorean(l));
  let volumeMl = 0;
  let paidKrw = 0;
  let domesticKrw = 0;
  let comparablePaid = 0;
  let excluded = 0;
  for (const l of lines) {
    const krw = paidYen(l) * fxJpy;
    volumeMl += l.volumeMl;
    paidKrw += krw;
    if (l.domesticKrw != null && l.domesticKrw > 0) {
      domesticKrw += l.domesticKrw;
      comparablePaid += krw;
    } else excluded++;
  }
  const paidUsd = paidKrw / fxUsd;
  const overVolume = volumeMl > LIQUOR_ALLOWANCE.volumeMl;
  const overUsd = paidUsd > LIQUOR_ALLOWANCE.usd;
  return {
    count: lines.length,
    volumeMl,
    paidKrw,
    paidUsd,
    remainingMl: LIQUOR_ALLOWANCE.volumeMl - volumeMl,
    remainingUsd: LIQUOR_ALLOWANCE.usd - paidUsd,
    overVolume,
    overUsd,
    over: overVolume || overUsd,
    savings: {
      domesticKrw,
      paidKrw: comparablePaid,
      amount: domesticKrw - comparablePaid,
      rate: domesticKrw > 0 ? 1 - comparablePaid / domesticKrw : null,
      excluded,
    },
  };
}
