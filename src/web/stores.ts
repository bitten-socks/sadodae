// 고른 술 묶음을 어느 매장에서 사면 싼지 (spec §8-⑬, docs/flow-4.8-price-basis.md 3-3). 순수 계산.
// - 매장 2곳 이상에서 확인된 술만 비교한다. 고른 술 중 그런 술이 하나라도 있으면 비교를 연다
// - 합계는 비교하는 술이 모두 확인된 매장끼리만 견준다. 일부만 있으면 "1종만 확인"으로 적는다
// - 가격은 모두 세금 포함으로 맞춘다. 60일 지난 가격은 계산 단계(src/pricing/fair.ts)에서 이미 빠져 있다
import { JP_CONSUMPTION_TAX } from "../pricing/fair";
import type { City } from "./pricing";

export interface CityStorePrice {
  area: City;
  storeKey: string;
  storeName: string;
  productId: string;
  taxFreeYen: number;
  observedOn: string;
}

export interface StoreTotal {
  storeKey: string;
  storeName: string;
  count: number; // 비교하는 술 중 확인된 수
  totalYen: number | null; // 모두 확인된 매장만 (세금 포함)
  oldestOn: string; // 이 매장 가격 중 가장 오래된 확인 날짜
}

export interface StoreComparison {
  compared: string[]; // 비교한 술
  left: string[]; // 두 곳 이상에서 확인되지 않아 뺀 술
  stores: StoreTotal[]; // 합계가 있는 매장부터 싼 순서
  /** 술마다 제일 싼 매장에서 나눠 살 때. 한 매장으로 끝나면 null */
  split: { totalYen: number; savingYen: number | null; buys: { productId: string; storeName: string; yen: number }[] } | null;
}

/** 나눠 사서 이만큼은 아껴야 두 곳을 들를 만하다고 본다 (세금 포함 엔) */
export const SPLIT_MIN_YEN = 1000;

export const withTax = (taxFreeYen: number) => Math.round(taxFreeYen * (1 + JP_CONSUMPTION_TAX));

export function compareStores(chosen: string[], prices: CityStorePrice[], city: City): StoreComparison | null {
  const mine = prices.filter((p) => p.area === city && chosen.includes(p.productId));
  const storesOf = (id: string) => new Set(mine.filter((p) => p.productId === id).map((p) => p.storeKey)).size;
  const compared = chosen.filter((id) => storesOf(id) >= 2);
  if (compared.length === 0) return null;

  // 매장마다 술 하나에 가격 하나 (같은 매장의 가격이 둘이면 싼 쪽)
  const byStore = new Map<string, Map<string, CityStorePrice>>();
  for (const p of mine) {
    if (!compared.includes(p.productId)) continue;
    const m = byStore.get(p.storeKey) ?? new Map<string, CityStorePrice>();
    const old = m.get(p.productId);
    if (!old || p.taxFreeYen < old.taxFreeYen) m.set(p.productId, p);
    byStore.set(p.storeKey, m);
  }
  const stores = [...byStore.entries()]
    .map(([storeKey, m]): StoreTotal => {
      const list = [...m.values()];
      return {
        storeKey,
        storeName: list[0].storeName,
        count: list.length,
        totalYen: list.length === compared.length ? list.reduce((s, p) => s + withTax(p.taxFreeYen), 0) : null,
        oldestOn: list.map((p) => p.observedOn).sort()[0],
      };
    })
    .sort((a, b) => (a.totalYen ?? Infinity) - (b.totalYen ?? Infinity) || b.count - a.count || a.storeName.localeCompare(b.storeName, "ko"));

  const one = stores[0].totalYen;
  const cheapest = compared.map((id) => [...byStore.values()].flatMap((m) => m.get(id) ?? []).reduce((a, b) => (b.taxFreeYen < a.taxFreeYen ? b : a)));
  const totalYen = cheapest.reduce((s, p) => s + withTax(p.taxFreeYen), 0);
  // 값이 같아 한 매장에서 다 살 수 있으면 나눠 살 까닭이 없다
  const needsSplit = new Set(cheapest.map((p) => p.storeKey)).size > 1 && (one == null || one > totalYen);
  return {
    compared,
    left: chosen.filter((id) => !compared.includes(id)),
    stores,
    split: needsSplit
      ? {
          totalYen,
          savingYen: one == null ? null : one - totalYen,
          buys: cheapest.map((p) => ({ productId: p.productId, storeName: p.storeName, yen: withTax(p.taxFreeYen) })),
        }
      : null,
  };
}
