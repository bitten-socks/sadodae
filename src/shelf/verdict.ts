// 인식 결과 → 화면에 보일 판정 줄 (spec §4-2). 순수 함수.
// 판정은 3단계와 같은 기준: 면세가(세금 포함 ÷ 1.1)가 국내 기준가보다 20% 이상 싸면 적정가 (§8-②).
import { checkShelfPrice, type JapanBest, type ListItem } from "../web/pricing";
import { taxIncludedYen, type ShelfItem } from "./recognize";

export type VerdictStatus = "fair" | "normal" | "expensive" | "no_domestic" | "no_price";

export interface VerdictLine {
  key: string; // 같은 제품의 다른 가격(상자 유무 등)을 구분
  productId: string;
  nameKo: string;
  volumeMl: number;
  imageUrl: string | null;
  yen: number | null; // 세금 포함 엔
  labelText: string;
  note: string;
  confidence: ShelfItem["confidence"];
  /** 사용자에게 "이 가격 맞나요?"를 물어야 함 (확신 낮음·가격 못 읽음) */
  needsConfirm: boolean;
  /** 왜 묻는지 (needsConfirm일 때만) */
  confirmReason: string | null;
  status: VerdictStatus;
  savingsTaxFree: number | null; // 면세 받을 때 국내 대비
  savingsWithTax: number | null;
  krwTaxFree: number | null;
  domesticKrw: number | null;
  japan: JapanBest | null; // 이 도시 최저 매장가(있으면)
}

const ORDER: Record<VerdictStatus, number> = { fair: 0, normal: 1, expensive: 2, no_domestic: 3, no_price: 4 };

export function statusOf(savingsTaxFree: number | null, hasPrice: boolean, fair: boolean): VerdictStatus {
  if (!hasPrice) return "no_price";
  if (savingsTaxFree == null) return "no_domestic";
  if (fair) return "fair";
  return savingsTaxFree >= 0 ? "normal" : "expensive";
}

/** 확인을 묻는 이유. 물을 필요가 없으면 null */
export function confirmReasonOf(it: Pick<ShelfItem, "price_tax_included" | "price_tax_excluded" | "confidence">): string | null {
  const { price_tax_included: inc, price_tax_excluded: ex } = it;
  if (inc == null && ex == null) return "가격을 읽지 못했어요";
  if (inc != null && ex != null && ex > 0) {
    const r = inc / ex;
    if (Math.abs(r - 1.08) < 0.004) return "세금이 8%로 계산된 가격표예요. 2019년 이전의 오래된 가격일 수 있어요";
    if (Math.abs(r - 1.1) > 0.01) return "세금 별도 가격과 포함 가격이 서로 맞지 않아요";
  }
  return it.confidence === "low" ? "글씨가 흐리거나, 어느 병의 가격표인지 확실하지 않아요" : null;
}

/** 매대 모드: 100종 밖 술이 있음을 알리는 문구 (개수만). 알릴 것이 없으면 null */
export function outsideText(tagCount: number, lines: VerdictLine[]): string | null {
  const read = lines.filter((l) => l.yen != null).length;
  if (!Number.isInteger(tagCount) || tagCount <= read) return null;
  return `가격표 약 ${tagCount}개 중 인기 100종은 ${read}개예요. 나머지 술은 아직 판정하지 않아요`;
}

/** 카탈로그 밖(목록에 없는) 제품은 버린다. 같은 제품·같은 가격은 한 줄로 */
export function buildVerdicts(items: ShelfItem[], byId: Map<string, ListItem>, fxJpy: number): VerdictLine[] {
  const seen = new Set<string>();
  const lines: VerdictLine[] = [];
  for (const it of items) {
    const p = byId.get(it.product_id);
    if (!p) continue;
    const yen = taxIncludedYen(it);
    const key = `${it.product_id}:${yen ?? "-"}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const domesticKrw = p.domestic?.krw ?? null;
    const confirmReason = confirmReasonOf(it);
    const c = yen != null ? checkShelfPrice(yen, true, domesticKrw, fxJpy) : null;
    lines.push({
      key,
      productId: p.id,
      nameKo: p.nameKo,
      volumeMl: p.volumeMl,
      imageUrl: p.imageUrl,
      yen,
      labelText: it.label_text,
      note: it.note,
      confidence: it.confidence,
      needsConfirm: confirmReason != null,
      confirmReason,
      status: statusOf(c?.savingsTaxFree ?? null, yen != null, c?.fairTaxFree ?? false),
      savingsTaxFree: c?.savingsTaxFree ?? null,
      savingsWithTax: c?.savingsWithTax ?? null,
      krwTaxFree: c?.krwTaxFree ?? null,
      domesticKrw,
      japan: p.japan,
    });
  }
  return lines.sort(
    (a, b) => ORDER[a.status] - ORDER[b.status] || (b.savingsTaxFree ?? -9) - (a.savingsTaxFree ?? -9) || a.nameKo.localeCompare(b.nameKo, "ko"),
  );
}

/** "이 매대에서 적정가 2병 · 보통 3병 · 비싼 편 1병 · 국내 가격 확인 중 1병" */
export function summarize(lines: VerdictLine[]): string {
  const n = (s: VerdictStatus) => new Set(lines.filter((l) => l.status === s).map((l) => l.productId)).size;
  const parts = [
    ["적정가", n("fair")],
    ["보통", n("normal")],
    ["비싼 편", n("expensive")],
    ["국내 가격 확인 중", n("no_domestic")],
    ["가격 못 읽음", n("no_price")],
  ]
    .filter(([, c]) => (c as number) > 0)
    .map(([t, c]) => `${t} ${c}병`);
  return parts.length ? `이 매대에서 ${parts.join(" · ")}` : "인기 100종을 찾지 못했어요";
}

/** 가격까지 읽힌 제품 수(같은 제품은 한 번). 리워드 최소 인식 수에 쓴다 */
export const pricedCount = (lines: VerdictLine[]) => new Set(lines.filter((l) => l.yen != null).map((l) => l.productId)).size;
