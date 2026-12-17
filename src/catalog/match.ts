import {
  baseNormalize,
  extractAgeYears,
  extractVolumeMl,
  hasBundleWord,
  normalizeName,
} from "./normalize";

export type AliasKind = "name" | "source_sku" | "jan";

export interface MatchAlias {
  productId: string;
  sourceId: string | null; // null = 모든 출처 공용
  kind: AliasKind;
  value: string; // name은 normalizeName() 결과
}

export interface MatchProduct {
  id: string;
  volumeMl: number;
  ageYears: number | null;
  /** 변형 표시(로제, 캐스크 스트렝스 등)를 확인할 때 쓰는 제품 표기들 */
  names: string[];
  /** 출처 표기에 이 단어가 있으면 이 제품이 아니다 */
  excludes: string[];
}

export interface MatchInput {
  sourceId: string;
  sku?: string | null;
  jan?: string | null;
  name?: string | null;
}

/**
 * 같은 브랜드의 다른 제품을 가르는 표시. 출처 표기에 있는데 매칭된 제품 이름에 없으면
 * 다른 제품으로 본다. 예) "Laphroaig 10 Cask Strength"는 "라프로익 10년"이 아니다.
 */
const VARIANT_MARKERS: string[][] = [
  ["rose", "ロゼ", "로제"],
  ["cask strength", "caskstrength", "カスクストレングス", "캐스크스트렝스", "캐스크 스트렝스"],
  ["blanc de noirs", "ブランドノワール", "블랑드누아"],
  ["extra brut", "エクストラブリュット"],
  ["demi sec", "demi-sec", "ドゥミセック", "드미섹"],
  ["distillers edition", "ディスティラーズエディション", "디스틸러스에디션", "디스틸러스 에디션"],
];

/**
 * 한정판·마감 변형 표시. 출처 표기에 있는데 제품 이름 어디에도 없으면 다른 제품으로 본다.
 * 면세점은 같은 이름에 에디션·캐스크 피니시·피티드 변형을 많이 판다
 * (1단계 신라 수집에서 확인: "로얄살루트 21년 피티드 블렌드", "글렌피딕 15년 셰리 캐스크 피니쉬").
 * 영문은 단어 단위로 찾는다(hasExcludeWord).
 */
const EDITION_MARKERS = [
  "edition",
  "에디션",
  "エディション",
  "limited",
  "리미티드",
  "リミテッド",
  "限定",
  "finish",
  "피니쉬",
  "피니시",
  "フィニッシュ",
  "peated",
  "피티드",
  "ピーテッド",
  "special release",
  "cs",
  "원심분리",
  "遠心分離",
];

/**
 * 판매처가 붙이는 구매 제한·기간 문구. "限定"이 들어 있지만 한정판 표시가 아니다.
 * 예) 【数量限定】, お一人様1本限定, 期間限定セール
 */
const SALES_LIMIT_RE =
  /数量限定|本数限定|期間限定|(?:お一人様|おひとり様|先着)[^\s】\]]{0,8}限定|\d+\s*本\s*限定/g;

export function stripSalesPhrases(text: string): string {
  return text.normalize("NFKC").replace(SALES_LIMIT_RE, " ");
}

function containsMarker(text: string, group: string[]): boolean {
  const s = baseNormalize(text).replace(/\s+/g, " ");
  const compact = s.replace(/[^\p{L}\p{N}]/gu, "");
  return group.some((m) => s.includes(m) || compact.includes(m.replace(/[^\p{L}\p{N}]/gu, "")));
}

/**
 * 제외 단어 검사. 영문·숫자만으로 된 단어는 단어 경계로 찾고("ice"가 "price"에 걸리지 않게),
 * 일본어·한글이 섞인 단어는 공백·기호를 지운 문자열에서 찾는다.
 */
export function hasExcludeWord(rawName: string, word: string): boolean {
  const w = baseNormalize(word).trim();
  if (/^[a-z0-9' .&-]+$/.test(w)) {
    const text = baseNormalize(rawName).replace(/[^a-z0-9]+/g, " ");
    const phrase = w.replace(/[^a-z0-9]+/g, " ").trim();
    return ` ${text} `.includes(` ${phrase} `);
  }
  return normalizeName(rawName).includes(normalizeName(word));
}

export function createMatcher(products: MatchProduct[], aliases: MatchAlias[]) {
  const productById = new Map(products.map((p) => [p.id, p]));

  const exact = new Map<string, string>(); // `${kind}|${sourceId ?? "*"}|${value}` → productId
  const nameAliases: MatchAlias[] = [];
  for (const a of aliases) {
    if (a.kind === "name") nameAliases.push(a);
    else exact.set(`${a.kind}|${a.sourceId ?? "*"}|${a.value}`, a.productId);
  }

  function lookupExact(kind: AliasKind, sourceId: string, value: string): string | null {
    return exact.get(`${kind}|${sourceId}|${value}`) ?? exact.get(`${kind}|*|${value}`) ?? null;
  }

  function isCompatible(product: MatchProduct, rawName: string): boolean {
    const volume = extractVolumeMl(rawName);
    if (volume !== null && volume !== product.volumeMl) return false;
    const age = extractAgeYears(rawName);
    if (age !== null && age !== product.ageYears) return false;
    if (product.excludes.some((w) => hasExcludeWord(rawName, w))) return false;
    const markerName = stripSalesPhrases(rawName);
    for (const m of EDITION_MARKERS) {
      if (hasExcludeWord(markerName, m) && !product.names.some((n) => hasExcludeWord(n, m))) return false;
    }
    for (const group of VARIANT_MARKERS) {
      if (containsMarker(rawName, group) && !product.names.some((n) => containsMarker(n, group))) {
        return false;
      }
    }
    return true;
  }

  /**
   * 이름 별칭은 공백으로 나눈 조각들이다(예: "マッカラン ダブルカスク 12").
   * 출처 표기에 모든 조각이 들어 있으면(순서 무관) 후보가 되고, 조각 길이 합이 가장 큰 별칭의 제품을 고른다.
   * 같은 점수로 다른 제품이 겹치면 판단하지 않는다.
   */
  function matchByName(sourceId: string, rawName: string): string | null {
    if (hasBundleWord(rawName)) return null;
    const normalized = normalizeName(rawName);
    if (!normalized) return null;

    for (const scope of [sourceId, null] as const) {
      let best: { score: number; ids: Set<string> } | null = null;
      for (const a of nameAliases) {
        if (a.sourceId !== scope) continue;
        const tokens = a.value.split(" ");
        if (!tokens.every((t) => normalized.includes(t))) continue;
        const product = productById.get(a.productId);
        if (!product || !isCompatible(product, rawName)) continue;
        const score = tokens.reduce((n, t) => n + t.length, 0);
        if (!best || score > best.score) best = { score, ids: new Set([a.productId]) };
        else if (score === best.score) best.ids.add(a.productId);
      }
      if (best) return best.ids.size === 1 ? [...best.ids][0] : null;
    }
    return null;
  }

  /** 출처 SKU → JAN → 출처 전용 이름 → 공용 이름 순서로 찾는다. 100종 밖이면 null. */
  /**
   * SKU·JAN으로 찾은 제품도 표기가 주어지면 용량·연수·변형 규칙을 다시 확인한다.
   * 수집기가 이름 매칭으로 자동 추가한 별칭이 틀렸다면, 매칭 규칙을 고치는 즉시 바로잡히게 하려는 것.
   */
  function acceptExact(hit: string | null, rawName: string | null | undefined): string | null {
    if (!hit || !rawName) return hit;
    const product = productById.get(hit);
    return product && isCompatible(product, rawName) ? hit : null;
  }

  return function matchProduct(input: MatchInput): string | null {
    if (input.sku) {
      const hit = acceptExact(lookupExact("source_sku", input.sourceId, input.sku.trim()), input.name);
      if (hit) return hit;
    }
    if (input.jan) {
      const hit = acceptExact(lookupExact("jan", input.sourceId, input.jan.replace(/\D/g, "")), input.name);
      if (hit) return hit;
    }
    if (input.name) return matchByName(input.sourceId, input.name);
    return null;
  };
}
