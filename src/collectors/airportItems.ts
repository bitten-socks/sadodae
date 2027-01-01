// 공항 면세점 상품은 사람이 확인해 data/airport-items.json에 적은 것만 저장한다 (spec §8-⑭).
// 면세점 한정판은 일반판과 이름이 비슷해 이름 매칭기가 자주 틀린다
// (하쿠슈 Japanese Forest → 하쿠슈 NV, 야마자키 텀블러 → 야마자키 NV). DB를 쓰지 않는 순수 함수만 둔다.
import type { NewProduct } from "../catalog/register";
import type { MatchedOffer, MatchResult } from "./pipeline";
import type { RawOffer } from "./types";

/** 공항에서 새로 올리는 술. 사용자가 표로 확인한 것만 적는다 */
export interface AirportProduct {
  id: string;
  category: "whisky" | "sake" | "wine";
  brand: string;
  nameKo: string;
  nameJa: string | null;
  nameEn: string | null;
  volumeMl: number;
  ageYears: number | null;
}

/** 상품코드 → [사이트의 이름, 술 id]. id가 null이면 올리지 않기로 한 상품 */
export type AirportDecisions = Record<string, [name: string, productId: string | null]>;

export interface AirportItems {
  products: AirportProduct[];
  items: Record<string, AirportDecisions>;
}

export interface AirportReview {
  sku: string;
  name: string;
  /** new = 처음 본 상품, renamed = 같은 코드의 이름이 바뀜, volume = 용량이 다름, unknown_product = 적어 둔 술이 없음 */
  reason: "new" | "renamed" | "volume" | "unknown_product";
}

const sameName = (a: string, b: string) => {
  const n = (s: string) => s.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
  return n(a) === n(b);
};

export function planAirport(
  offers: RawOffer[],
  decisions: AirportDecisions,
  products: AirportProduct[],
  existing: { id: string; volumeMl: number }[],
): { result: MatchResult; review: AirportReview[] } {
  const inDb = new Map(existing.map((p) => [p.id, p.volumeMl]));
  const toAdd = new Map(products.filter((p) => !inDb.has(p.id)).map((p) => [p.id, p]));
  const matched: MatchedOffer[] = [];
  const review: AirportReview[] = [];
  const created = new Map<string, NewProduct>();
  const seen = new Set<string>();

  for (const offer of offers) {
    if (seen.has(offer.sku)) continue; // 두 분류에 함께 있는 상품
    seen.add(offer.sku);
    if (!Number.isFinite(offer.price) || offer.price <= 0) continue;
    const base = { sku: offer.sku, name: offer.name };
    const decided = Object.hasOwn(decisions, offer.sku) ? decisions[offer.sku] : null;
    if (!decided) {
      review.push({ ...base, reason: "new" });
      continue;
    }
    const [name, productId] = decided;
    if (!sameName(name, offer.name)) {
      review.push({ ...base, reason: "renamed" });
      continue;
    }
    if (productId == null) continue;
    const add = toAdd.get(productId);
    const volumeMl = inDb.get(productId) ?? add?.volumeMl;
    if (volumeMl == null) {
      review.push({ ...base, reason: "unknown_product" });
      continue;
    }
    if (offer.volumeMl != null && offer.volumeMl !== volumeMl) {
      review.push({ ...base, reason: "volume" });
      continue;
    }
    if (add && !created.has(add.id)) {
      created.set(add.id, { ...add, origin: "reviewed", isLimited: true, matchNames: [offer.name], imageUrl: null, imagePageUrl: null });
    }
    matched.push({ productId, offer });
  }

  return {
    // 이름·상품코드 별칭은 만들지 않는다. 다른 출처와 사진의 매칭에 영향을 주지 않게
    result: {
      matched,
      unmatched: [],
      newProducts: [...created.values()],
      stores: [],
      newAliases: [],
      images: [],
      stats: { fetched: offers.length, matched: matched.length, productsCovered: new Set(matched.map((m) => m.productId)).size },
    },
    review,
  };
}
