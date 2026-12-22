// 엔 가격 → 판정과 요약. 서버(verdict.ts)와 결과 화면(가격을 고쳤을 때)이 같이 쓴다.
// 브라우저에도 실리므로 인식 코드(recognize.ts, Anthropic SDK)를 부르지 않는다. 순수 함수.
import { checkShelfPrice } from "../web/pricing";

export type VerdictStatus = "fair" | "normal" | "expensive" | "no_domestic" | "no_price";

/** 엔 가격 상식 범위 (오타·잘못 읽은 값 방지) */
export const YEN_MIN = 300;
export const YEN_MAX = 3_000_000;
export const inYenRange = (yen: number) => Number.isInteger(yen) && yen >= YEN_MIN && yen <= YEN_MAX;

/** 사용자가 적은 글자 → 엔. 상식 범위 밖이거나 비었으면 null */
export function parseYen(raw: string): number | null {
  const yen = Number(raw.normalize("NFKC").replace(/[^\d]/g, ""));
  return inYenRange(yen) ? yen : null;
}

export function statusOf(savingsTaxFree: number | null, hasPrice: boolean, fair: boolean): VerdictStatus {
  if (!hasPrice) return "no_price";
  if (savingsTaxFree == null) return "no_domestic";
  if (fair) return "fair";
  return savingsTaxFree >= 0 ? "normal" : "expensive";
}

export interface Judgement {
  status: VerdictStatus;
  savingsTaxFree: number | null; // 면세 받을 때 국내 대비
  savingsWithTax: number | null;
  krwTaxFree: number | null;
}

/** 세금 포함 엔 가격 하나를 국내 기준가와 비교 */
export function judge(yen: number | null, domesticKrw: number | null, fxJpy: number): Judgement {
  const c = yen != null ? checkShelfPrice(yen, true, domesticKrw, fxJpy) : null;
  return {
    status: statusOf(c?.savingsTaxFree ?? null, yen != null, c?.fairTaxFree ?? false),
    savingsTaxFree: c?.savingsTaxFree ?? null,
    savingsWithTax: c?.savingsWithTax ?? null,
    krwTaxFree: c?.krwTaxFree ?? null,
  };
}

/** choose = 후보 중에서 골라야 함, unlisted = 목록에 없는 술 (이름·가격·원화만) */
export type LineStatus = VerdictStatus | "choose" | "unlisted";

/** 사진의 한 줄. 어떤 술인지 정해졌으면 국내 기준가와 비교하고, 아니면 원화로만 바꾼다 */
export function judgeLine(yen: number | null, product: { domesticKrw: number | null } | null, hasChoices: boolean, fxJpy: number): Omit<Judgement, "status"> & { status: LineStatus } {
  const j = judge(yen, product?.domesticKrw ?? null, fxJpy);
  return product ? j : { ...j, status: hasChoices ? "choose" : "unlisted" };
}

/** "이 매대에서 적정가 2병 · 보통 3병 · 비싼 편 1병 · 국내 가격 확인 중 1병". drink = 같은 술이면 같은 값 */
export function summarize(lines: { drink: string; status: LineStatus }[]): string {
  const n = (s: LineStatus) => new Set(lines.filter((l) => l.status === s).map((l) => l.drink)).size;
  const parts = [
    ["적정가", n("fair")],
    ["보통", n("normal")],
    ["비싼 편", n("expensive")],
    ["골라 주세요", n("choose")],
    ["국내 가격 확인 중", n("no_domestic")],
    ["가격 못 읽음", n("no_price")],
    ["목록에 없는 술", n("unlisted")],
  ]
    .filter(([, c]) => (c as number) > 0)
    .map(([t, c]) => `${t} ${c}병`);
  return parts.length ? `이 매대에서 ${parts.join(" · ")}` : "위스키·사케·와인을 찾지 못했어요";
}
