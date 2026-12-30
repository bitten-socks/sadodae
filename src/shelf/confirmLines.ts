// [가격 보내기]로 온 줄을 검사한다. 순수 함수 (저장은 store.ts).
import { inYenRange } from "./judge";

/** 접수 기록(shelf_submissions.items)에 남기는 한 줄 */
export interface StoredItem {
  productId: string | null; // 하나로 정한 술
  yen: number | null; // 세금 포함
  // 하나로 정하지 못한 줄에만: 보여 준 후보
  choices?: string[];
  read?: ReadLabel; // 읽은 이름. 여행자용 버전은 정한 술에도 남겨 검토할 때 견준다
  // 여행자용 버전(docs/spec-travel.md §4): 매장을 고를 때 함께 온 확인값과, 운영자 검토 상태
  user?: { productId: string | null; yen: number };
  none?: true; // 고객이 "이 술이 아니에요"라고 했다
  warn?: string; // 다시 확인해야 하는 까닭 (글씨가 흐림 등)
  review?: "pending" | "approved" | "rejected" | "candidate"; // candidate = 목록에 없는 술 후보로 보냄
}

export interface ReadLabel {
  label: string; // 라벨에 적힌 그대로
  nameKo: string;
  nameEn: string;
  category: "whisky" | "sake" | "wine";
  volumeMl: number | null;
  ageYears: number | null;
}

export interface ConfirmLine {
  index: number; // StoredItem의 자리
  productId: string | null; // null = 목록에 없는 술
  yen: number; // 세금 포함
  userEdited: boolean;
}

export interface CheckedLines {
  prices: { productId: string; yen: number; userEdited: boolean }[];
  /** 목록에 없는 술: 운영자가 확인한 뒤 올린다 (npm run review:candidates) */
  candidates: { read: ReadLabel; yen: number }[];
}

/**
 * 그 사진에서 읽은 줄만 받는다.
 * - 술: 정해진 줄은 그 술만, 후보가 있던 줄은 보여 준 후보 중 하나이거나 "목록에 없음"
 * - 고치지 않은 가격: 읽은 가격과 정확히 같아야 한다 (읽지 않은 가격을 끼워 넣지 못하게)
 * - 고친 가격: 읽은 가격의 0.5~2배 (가격을 못 읽었으면 상식 범위만)
 * 하나라도 어긋나면 null. 같은 제품이 여러 줄(상자 유무 등)이면 싼 쪽을 남긴다.
 */
export function checkConfirmLines(items: StoredItem[], lines: ConfirmLine[]): CheckedLines | null {
  const prices = new Map<string, CheckedLines["prices"][number]>();
  const candidates: CheckedLines["candidates"] = [];
  const used = new Set<number>();
  for (const l of lines) {
    const item = items[l.index];
    if (!item || used.has(l.index) || !inYenRange(l.yen)) return null;
    used.add(l.index);
    const yenOk = l.userEdited ? item.yen == null || (l.yen >= item.yen * 0.5 && l.yen <= item.yen * 2) : item.yen === l.yen;
    if (!yenOk) return null;
    if (l.productId == null) {
      if (item.productId != null || !item.read) return null;
      candidates.push({ read: item.read, yen: l.yen });
      continue;
    }
    if (item.productId != null ? item.productId !== l.productId : !item.choices?.includes(l.productId)) return null;
    const prev = prices.get(l.productId);
    if (!prev || l.yen < prev.yen) prices.set(l.productId, { productId: l.productId, yen: l.yen, userEdited: l.userEdited });
  }
  return { prices: [...prices.values()], candidates };
}
