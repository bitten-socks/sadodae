// 사진에서 읽은 가격의 검토 (docs/spec-travel.md §4). 순수 함수. DB 작업은 photoStore.ts.
// 승인한 가격만 지역 대표가에 들어간다.
import { checkConfirmLines, type StoredItem } from "../shelf/confirmLines";
import { inYenRange } from "../shelf/judge";
import { isCity, type City } from "./city";

/** 확인한 사진 가격의 표시 (review:candidates로 올린 것과 같다). 이것으로 확인하지 않은 사진 가격과 구분한다 */
export const REVIEWED_NAME = "매대 사진(확인 후 등록)";

export interface UserLine {
  index: number;
  productId: string | null;
  yen: number;
}

/** 고객이 매장을 고를 때 함께 온 확인값을 줄에 적는다. 읽은 것과 크게 다른 줄은 받지 않고 읽은 값 그대로 둔다 */
export function withUserLines(items: StoredItem[], lines: UserLine[]): StoredItem[] {
  const out = [...items];
  for (const { index, productId, yen } of lines) {
    const item = items[index];
    if (!item || !checkConfirmLines(items, [{ index, productId, yen, userEdited: item.yen !== yen }])) continue;
    out[index] = { ...item, user: { productId, yen } };
  }
  return out;
}

export interface Submission {
  id: string;
  city: string | null;
  storeId: number | null;
  observedOn: string;
  items: StoredItem[];
}

export interface PendingRow {
  key: string; // "접수 번호 앞 8자리-줄 번호"
  submissionId: string;
  index: number;
  city: City;
  storeId: number | null;
  observedOn: string;
  item: StoredItem;
  productId: string | null;
  yen: number | null;
}

export function pendingRows(subs: Submission[]): PendingRow[] {
  return subs.flatMap((s) =>
    s.items.flatMap((item, index) =>
      item.review === "pending" && isCity(s.city)
        ? { key: `${s.id.slice(0, 8)}-${index}`, submissionId: s.id, index, city: s.city, storeId: s.storeId, observedOn: s.observedOn, item, productId: item.user?.productId ?? item.productId, yen: item.user?.yen ?? item.yen }
        : [],
    ),
  );
}

export interface Decision {
  approve: boolean;
  productId?: string;
  yen?: number;
  storeId?: number;
}

/** --approve 1a2b3c4d-0,… --reject 1a2b3c4d-1 --drink 1a2b3c4d-0=yamazaki-12-700 --price 1a2b3c4d-0=15180 --store 1a2b3c4d-0=36 */
export function parseReview(argv: string[]): Map<string, Decision> {
  const out = new Map<string, Decision>();
  const fixes: [string, Partial<Decision>][] = [];
  for (let i = 0; i < argv.length; i += 2) {
    const arg = argv[i]!;
    const parts = (argv[i + 1] ?? "").split(",").filter(Boolean);
    if (!parts.length) throw new Error(`${arg} 뒤가 비었습니다`);
    for (const part of parts) {
      if (arg === "--approve" || arg === "--reject") {
        if (out.has(part)) throw new Error(`${part}을 두 번 적었습니다`);
        out.set(part, { approve: arg === "--approve" });
        continue;
      }
      const [key, value] = part.split("=");
      if (!key || !value) throw new Error(`${arg} 번호=값으로 적으세요: ${part}`);
      const n = Number(value);
      if (arg === "--drink") fixes.push([key, { productId: value }]);
      else if (arg === "--price" && inYenRange(n)) fixes.push([key, { yen: n }]);
      else if (arg === "--store" && Number.isInteger(n) && n > 0) fixes.push([key, { storeId: n }]);
      else throw new Error(`알 수 없는 값: ${arg} ${part}`);
    }
  }
  for (const [key, fix] of fixes) {
    const d = out.get(key);
    if (!d?.approve) throw new Error(`${key}은 --approve에도 적어 주세요`);
    Object.assign(d, fix);
  }
  return out;
}

export interface ReviewPlan {
  prices: { productId: string; storeId: number; yen: number; observedOn: string }[];
  marks: { submissionId: string; index: number; review: "approved" | "rejected" }[];
}

/** 하나라도 문제가 있으면 모두 모아 오류로 던진다. stores: 매장 id → 지역 */
export function planReview(rows: PendingRow[], decisions: Map<string, Decision>, stores: Map<number, string | null>, products: Set<string>): ReviewPlan {
  const plan: ReviewPlan = { prices: [], marks: [] };
  const errors: string[] = [];
  for (const [key, d] of decisions) {
    const found = rows.filter((r) => r.key === key);
    if (found.length !== 1) {
      errors.push(`${key}: 확인 대기가 아닙니다`);
      continue;
    }
    const r = found[0]!;
    if (d.approve) {
      const productId = d.productId ?? r.productId;
      const yen = d.yen ?? r.yen;
      const storeId = d.storeId ?? r.storeId;
      if (!productId || !products.has(productId)) errors.push(`${key}: 술을 정해 주세요 (--drink ${key}=제품id)`);
      else if (yen == null) errors.push(`${key}: 가격을 적어 주세요 (--price ${key}=가격)`);
      else if (storeId == null) errors.push(`${key}: 매장을 적어 주세요 (--store ${key}=매장번호)`);
      else if (stores.get(storeId) !== r.city) errors.push(`${key}: 매장 ${storeId}은 이 사진의 지역(${r.city}) 매장이 아닙니다`);
      else plan.prices.push({ productId, storeId, yen, observedOn: r.observedOn });
    }
    plan.marks.push({ submissionId: r.submissionId, index: r.index, review: d.approve ? "approved" : "rejected" });
  }
  if (errors.length) throw new Error(`${errors.join("\n")}\n아무것도 바꾸지 않았습니다`);
  return plan;
}
