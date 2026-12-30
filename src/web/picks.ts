// 추천 탭의 국내 주류매장·한국 면세점 화면 (docs/flow-4.9-place-ux.md 3장). DB 없이 동작하는 순수 함수.
import type { ListItem } from "./pricing";

const DAY = 86_400_000;
const daysBetween = (a: string, b: string) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY;
/** 행사가는 이만큼 지나면 추천에서 뺀다 */
export const PROMO_DAYS = 30;

/** 국내 매장에서 확인한 가격 하나 */
export interface RetailRow {
  productId: string;
  storeId: number | null;
  price: number;
  promo: boolean;
  promoUntil: string | null; // 행사 마지막 날. 모르면 null
  on: string; // 확인한 날
}

export interface PromoPick {
  item: ListItem;
  krw: number;
  regularKrw: number | null; // 같은 매장의 정상가. 모르면 할인율을 내지 않는다
  savedKrw: number | null; // 정상가보다 싼 금액
  rate: number | null;
  until: string | null;
  on: string;
}

/**
 * 국내에서 싸게 나온 술: 매장마다 가장 최근 행사가만 보고, 술마다 가장 싼 것 하나.
 * 마감일이 지났거나, 그 매장에서 뒤에 정상가가 확인됐으면(행사가 끝난 것) 뺀다.
 */
export function promoPicks(items: ListItem[], rows: RetailRow[], today: string): PromoPick[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const latest = new Map<string, RetailRow>(); // 술·매장·정상가/행사가마다 가장 최근
  const key = (r: RetailRow, promo: boolean) => `${r.productId}|${r.storeId ?? "모름"}|${promo}`;
  for (const r of rows) {
    const old = latest.get(key(r, r.promo));
    if (!old || r.on > old.on || (r.on === old.on && r.price < old.price)) latest.set(key(r, r.promo), r);
  }
  const best = new Map<string, PromoPick>();
  for (const r of latest.values()) {
    const item = byId.get(r.productId);
    if (!r.promo || !item || daysBetween(r.on, today) > PROMO_DAYS || (r.promoUntil && r.promoUntil < today)) continue;
    // 매장을 모르는 가격끼리는 같은 매장인지 알 수 없어 정상가로 쓰지 않는다
    const regular = r.storeId == null ? undefined : latest.get(key(r, false));
    if (regular && regular.on > r.on) continue;
    const regularKrw = regular && regular.price > r.price ? regular.price : null;
    const old = best.get(r.productId);
    if (old && old.krw <= r.price) continue;
    best.set(r.productId, { item, krw: r.price, regularKrw, savedKrw: regularKrw ? regularKrw - r.price : null, rate: regularKrw ? 1 - r.price / regularKrw : null, until: r.promoUntil, on: r.on });
  }
  return [...best.values()].sort((a, b) => (b.savedKrw ?? -1) - (a.savedKrw ?? -1) || a.krw - b.krw);
}

/** 면세점이 이득인 술: 면세점가가 국내 판매가보다 싼 술, 아끼는 금액 순. */
export function dutyFreePicks(items: ListItem[], n = 20): { item: ListItem; savedKrw: number; rate: number }[] {
  return items
    .flatMap((item) => (item.dutyFree && item.retail && item.dutyFree.krw < item.retail.krw ? [{ item, savedKrw: item.retail.krw - item.dutyFree.krw, rate: 1 - item.dutyFree.krw / item.retail.krw }] : []))
    .sort((a, b) => b.savedKrw - a.savedKrw)
    .slice(0, n);
}

/** "2027-01-03" → "1월 3일" */
export const monthDay = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
