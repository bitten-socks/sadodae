// [가격 보내기]로 온 줄을 검사한다. 순수 함수 (저장은 store.ts).
import { inYenRange } from "./judge";

export interface ConfirmLine {
  productId: string;
  yen: number; // 세금 포함
  userEdited: boolean;
}

/**
 * 그 사진에서 읽은 제품만 받는다.
 * - 고치지 않은 줄: 그 제품에서 읽은 가격 중 하나와 정확히 같아야 한다 (읽지 않은 가격을 끼워 넣지 못하게)
 * - 고친 줄: 읽은 가격 중 하나의 0.5~2배 (가격을 못 읽었으면 상식 범위만)
 * 하나라도 어긋나면 null. 같은 제품이 여러 줄(상자 유무 등)이면 싼 쪽을 남긴다.
 */
export function checkConfirmLines(items: { productId: string; yen: number | null }[], lines: ConfirmLine[]): ConfirmLine[] | null {
  const read = new Map<string, number[]>();
  for (const i of items) {
    const list = read.get(i.productId) ?? [];
    if (i.yen != null) list.push(i.yen);
    read.set(i.productId, list);
  }
  const byProduct = new Map<string, ConfirmLine>();
  for (const l of lines) {
    const prices = read.get(l.productId);
    if (!prices || !inYenRange(l.yen)) return null;
    const ok = l.userEdited ? prices.length === 0 || prices.some((p) => l.yen >= p * 0.5 && l.yen <= p * 2) : prices.includes(l.yen);
    if (!ok) return null;
    const prev = byProduct.get(l.productId);
    if (!prev || l.yen < prev.yen) byProduct.set(l.productId, l);
  }
  return [...byProduct.values()];
}
