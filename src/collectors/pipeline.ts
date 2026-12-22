// 수집 결과를 제품에 묶는다. DB를 쓰지 않는 순수 함수만 둔다 (테스트하기 쉽게).
import type { MatchInput } from "../catalog/match";
import type { NewProduct } from "../catalog/register";
import type { RawOffer, RawStore } from "./types";

export type Matcher = (input: MatchInput) => string | null;

export interface MatchedOffer {
  productId: string;
  offer: RawOffer;
}

export interface NewAlias {
  productId: string;
  sourceId: string;
  kind: "source_sku" | "jan";
  value: string;
}

export interface ImageCandidate {
  productId: string;
  imageUrl: string;
  pageUrl: string | null;
}

export interface MatchResult {
  matched: MatchedOffer[];
  /** 어느 제품에도 안 묶인 상품 (새 술 등록 후보, src/catalog/register.ts) */
  unmatched: RawOffer[];
  /** 이번에 새로 등록할 술 (mergeRegistrations가 채움) */
  newProducts: NewProduct[];
  stores: RawStore[];
  newAliases: NewAlias[];
  images: ImageCandidate[];
  stats: { fetched: number; matched: number; productsCovered: number };
}

export interface KnownAliases {
  /** 이 출처에 이미 있는 source_sku 값 */
  skus: Set<string>;
  /** 이 출처나 공용으로 이미 있는 jan 값 */
  jans: Set<string>;
}

export function normalizeJan(jan: string | null | undefined): string | null {
  const digits = (jan ?? "").replace(/\D/g, "");
  return digits.length === 13 || digits.length === 8 ? digits : null;
}

function offerKey(o: RawOffer): string {
  return `${o.store?.code ?? ""}|${o.sku}`;
}

/**
 * 받은 상품을 매칭기에 넣어 이미 있는 제품에 묶는다. 안 묶인 것은 unmatched로 돌려준다.
 * - 같은 (매장, SKU)가 여러 번 오면 처음 것만 쓴다 (라쿠텐은 검색어가 달라도 같은 상품이 겹친다)
 * - 가격이 0 이하이거나 숫자가 아니면 버린다
 * - 이름으로 묶인 상품의 SKU·JAN은 출처 전용 별칭 후보가 된다 (다음 날부터 SKU로 바로 묶인다)
 * - 이미지가 비어 있는 제품을 채울 후보를 고른다 (제품마다 처음 것)
 */
export function matchOffers(
  sourceId: string,
  offers: RawOffer[],
  matcher: Matcher,
  known: KnownAliases,
  productsWithoutImage: Set<string>,
): MatchResult {
  const seen = new Set<string>();
  const matched: MatchedOffer[] = [];
  const unmatched: RawOffer[] = [];
  const stores = new Map<string, RawStore>();
  const aliasKeys = new Set<string>();
  const newAliases: NewAlias[] = [];
  const images = new Map<string, ImageCandidate>();

  for (const offer of offers) {
    const key = offerKey(offer);
    if (seen.has(key)) continue;
    seen.add(key);
    if (!Number.isFinite(offer.price) || offer.price <= 0) continue;

    const jan = normalizeJan(offer.jan);
    const productId = matcher({ sourceId, sku: offer.sku, jan, name: offer.name });
    if (!productId) {
      unmatched.push(offer);
      continue;
    }

    matched.push({ productId, offer });
    if (offer.store) stores.set(offer.store.code, offer.store);

    const candidates: NewAlias[] = [];
    if (!known.skus.has(offer.sku)) candidates.push({ productId, sourceId, kind: "source_sku", value: offer.sku });
    if (jan && !known.jans.has(jan)) candidates.push({ productId, sourceId, kind: "jan", value: jan });
    for (const a of candidates) {
      const k = `${a.kind}|${a.value}`;
      if (aliasKeys.has(k)) continue;
      aliasKeys.add(k);
      newAliases.push(a);
    }

    if (offer.imageUrl && productsWithoutImage.has(productId) && !images.has(productId)) {
      images.set(productId, { productId, imageUrl: offer.imageUrl, pageUrl: offer.url ?? null });
    }
  }

  return {
    matched,
    unmatched,
    newProducts: [],
    stores: [...stores.values()],
    newAliases,
    images: [...images.values()],
    stats: {
      fetched: offers.length,
      matched: matched.length,
      productsCovered: new Set(matched.map((m) => m.productId)).size,
    },
  };
}

/** KST 기준 날짜 (YYYY-MM-DD). 예약 실행은 03:00 KST라 UTC 날짜와 다르다. */
export function kstDate(at: Date): string {
  return new Date(at.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

export type RunVerdict = { status: "ok" } | { status: "partial" | "failed"; reason: string };

/**
 * 실행 결과 판정. 실패면 워크플로가 종료 코드 1로 끝나 GitHub가 이메일로 알린다.
 * - 오류가 났거나 받은 상품이 0개면 failed
 * - 가격이 생긴 제품 수가 직전 성공 실행의 절반 아래면 partial (사이트 구조가 바뀌었을 가능성)
 */
export function judgeRun(
  stats: { fetched: number; productsCovered: number },
  error: string | null,
  previousCovered: number | null,
): RunVerdict {
  if (error) return { status: "failed", reason: error };
  if (stats.fetched === 0) return { status: "failed", reason: "받은 상품이 0개" };
  if (stats.productsCovered === 0) return { status: "failed", reason: "제품에 묶인 상품이 0개" };
  if (previousCovered !== null && stats.productsCovered < previousCovered / 2) {
    return {
      status: "partial",
      reason: `가격이 생긴 제품 ${stats.productsCovered}종 — 직전 성공 실행 ${previousCovered}종의 절반 미만`,
    };
  }
  return { status: "ok" };
}
