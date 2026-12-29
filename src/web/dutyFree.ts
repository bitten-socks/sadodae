// 여행자 주류 면세 한도 계산 (spec §6-1). 담기 화면에서 쓴다.
//
// 관세청 '여행자 휴대품 통관' 면세범위 (2026-12-21 확인):
//   "주류(전체 용량이 2L이하이고 총 가격이 미화 400달러 이하)" — 기본 면세 800달러와 별도
//   만 19세 미만(출생년도 기준)은 주류 면세 없음. 병 수 제한은 안내에 없다.
//   외국이나 출국장·시내면세점에서 산 술은 모두 같은 별도 면세에 들어간다 → 일본과 한국 면세점에서 산 술을 합친다
//   (관세청 '입국장 면세점' 안내, 2026-12-22 확인: https://www.customs.go.kr/kcs/cm/cntnts/cntntsView.do?cntntsId=830&mi=2794)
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

/** 한국 면세점 술을 일본에 들고 들어갈 때의 일본 쪽 면세 범위 (일본 세관 3105, 2026-12-22 확인) */
export const JAPAN_ENTRY = {
  bottles: 3,
  bottleMl: 760,
  minAge: 20,
  checkedOn: "2026-12-22",
  sourceUrl: "https://www.customs.go.jp/english/c-answer_e/kojin/3105_e.htm",
  sourceName: "일본 세관",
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
  domesticLabel?: string; // 기준가의 이름. 2026-12-29부터는 늘 국내 판매가이고, 전에 담은 술에는 면세점가도 있다
  // 한국에서 담은 술: 낸 돈(원). 있으면 yen은 0이고 면세 한도 계산에 넣지 않는다
  won?: number;
  // 한국 면세점에서 담은 술: 낸 돈(달러). 있으면 yen은 0이고, 일본에서 산 술과 한 한도로 합친다
  usd?: number;
  dutyFreeKrw?: number | null;
  japanKrw?: number | null;
}

/** 한국에서 담은 줄인가 */
export const isKorean = (l: Pick<CartLine, "won">): l is { won: number } => (l.won ?? 0) > 0;

/** 한국 면세점에서 담은 줄인가 */
export const isDutyFree = (l: Pick<CartLine, "usd">): l is { usd: number } => (l.usd ?? 0) > 0;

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

/** 이 병에 낸 돈(원). 일본이면 엔, 면세점이면 달러를 오늘 환율로 */
export function paidKrwOf(l: CartLine, fxJpy: number, fxUsd: number): number {
  return isKorean(l) ? l.won : isDutyFree(l) ? l.usd * fxUsd : paidYen(l) * fxJpy;
}

export interface CartSummary {
  count: number;
  dutyFreeCount: number; // 그중 한국 면세점에서 담은 병 수
  volumeMl: number;
  paidKrw: number;
  paidUsd: number;
  remainingMl: number; // 음수면 넘음
  remainingUsd: number;
  overVolume: boolean;
  overUsd: boolean;
  over: boolean; // 둘 중 하나라도 넘으면 면세 범위 밖
  savings: {
    domesticKrw: number; // 국내 판매가가 있는 병만의 국내 판매가 합계
    paidKrw: number; // 같은 병들의 낸 돈
    amount: number;
    rate: number | null;
    excluded: number; // 국내 판매가가 없어 절약 합계에서 뺀 병 수
  };
  /** 일본에서 산 술을 면세점가와 견준 합계 (면세점가를 아는 병만). 국내 판매가가 없을 때 보여 준다 */
  vsDutyFree: { baseKrw: number; paidKrw: number; count: number } | null;
}

/** 저장된 기준가가 국내 판매가인 것만. 전에 면세점가를 기준으로 담은 술은 절약 합계에서 뺀다 (§8-⑫) */
export const retailOf = (l: CartLine): number | null => (l.domesticLabel === "국내 판매가" ? l.domesticKrw : null);
/** 담을 때의 면세점가 */
export const dutyFreeOf = (l: CartLine): number | null => l.dutyFreeKrw ?? (l.domesticLabel === "면세점가" ? l.domesticKrw : null);

/** 한국에 들고 들어오는 술(일본 + 한국 면세점)을 합쳐 센다. 한국 매장에서 산 술은 면세 한도와 상관없다. */
export function summarizeCart(all: CartLine[], fxJpy: number, fxUsd: number): CartSummary {
  const lines = all.filter((l) => !isKorean(l));
  let volumeMl = 0;
  let paidKrw = 0;
  let domesticKrw = 0;
  let comparablePaid = 0;
  let excluded = 0;
  const vs = { baseKrw: 0, paidKrw: 0, count: 0 };
  for (const l of lines) {
    const krw = paidKrwOf(l, fxJpy, fxUsd);
    volumeMl += l.volumeMl;
    paidKrw += krw;
    const retail = retailOf(l);
    const free = isDutyFree(l) ? null : dutyFreeOf(l);
    if (free) {
      vs.baseKrw += free;
      vs.paidKrw += krw;
      vs.count++;
    }
    if (retail) {
      domesticKrw += retail;
      comparablePaid += krw;
    } else excluded++;
  }
  const paidUsd = paidKrw / fxUsd;
  const overVolume = volumeMl > LIQUOR_ALLOWANCE.volumeMl;
  const overUsd = paidUsd > LIQUOR_ALLOWANCE.usd;
  return {
    count: lines.length,
    dutyFreeCount: lines.filter(isDutyFree).length,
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
    vsDutyFree: vs.count > 0 ? vs : null,
  };
}
