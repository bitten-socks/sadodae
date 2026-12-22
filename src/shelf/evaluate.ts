// 매대 인식 실측 채점: 직접 읽어 둔 정답(data/manual-prices/2026-12-19-fukuoka.csv)과 비교한다.
// 정답은 사진별이 아니라 매장별이라, 한 매장 사진들의 인식 결과를 합쳐서 본다.
import type { Identified } from "./identify";
import { taxIncludedYen, type ShelfItem } from "./recognize";

/** 채점할 한 줄: 읽은 가격과 DB에서 찾은 결과 */
export type FoundItem = Pick<ShelfItem, "price_tax_included" | "price_tax_excluded" | "confidence"> & { found: Identified };

export interface TruthRow {
  productId: string;
  price: number; // 세금 포함 엔
  altPrices: number[]; // note에 적힌 다른 값(무박스, 다른 연도판 등)
}

export type PriceVerdict = "exact" | "alt" | "tax_mixup" | "wrong" | "missing";

export interface TruthCheck {
  productId: string;
  truth: number;
  found: boolean; // 하나로 정한 술이 정답
  offered: boolean; // 정하지는 못했지만 후보 3개 안에 정답이 있음
  verdict: PriceVerdict;
  readPrices: number[];
}

export interface StoreScore {
  checks: TruthCheck[];
  extras: { productId: string; price: number | null; confidence: ShelfItem["confidence"] }[];
  found: number;
  offered: number;
  exact: number;
  total: number;
}

/** note 안의 "¥13,750" 같은 값을 모두 뽑는다 */
export function altPricesFromNote(note: string | null): number[] {
  if (!note) return [];
  return [...note.matchAll(/¥([\d,]+)/g)].map((m) => Number(m[1]!.replace(/,/g, "")));
}

export function judgePrice(truth: TruthRow, read: number[]): PriceVerdict {
  if (read.length === 0) return "missing";
  if (read.includes(truth.price)) return "exact";
  if (read.some((p) => truth.altPrices.includes(p))) return "alt";
  // 세금 별도가를 포함가로 읽었거나(÷1.1) 그 반대
  if (read.some((p) => Math.abs(p * 1.1 - truth.price) <= 2 || Math.abs(p - truth.price * 1.1) <= 2)) return "tax_mixup";
  return "wrong";
}

export function scoreStore(truth: TruthRow[], items: FoundItem[]): StoreScore {
  const truthIds = new Set(truth.map((t) => t.productId));
  const checks: TruthCheck[] = truth.map((t) => {
    const mine = items.filter((i) => i.found.kind === "match" && i.found.id === t.productId);
    const readPrices = [...new Set(mine.map(taxIncludedYen).filter((p): p is number => p != null))];
    return {
      productId: t.productId,
      truth: t.price,
      found: mine.length > 0,
      offered: mine.length === 0 && items.some((i) => i.found.kind === "choose" && i.found.ids.includes(t.productId)),
      verdict: mine.length > 0 ? judgePrice(t, readPrices) : "missing",
      readPrices,
    };
  });
  const extras = items
    .flatMap((i) => (i.found.kind === "match" && !truthIds.has(i.found.id) ? [{ productId: i.found.id, price: taxIncludedYen(i), confidence: i.confidence }] : []));
  return {
    checks,
    extras,
    found: checks.filter((c) => c.found).length,
    offered: checks.filter((c) => c.offered).length,
    exact: checks.filter((c) => c.verdict === "exact").length,
    total: checks.length,
  };
}
