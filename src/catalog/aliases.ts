import type { MatchAlias, MatchProduct } from "./match";
import { cleanText, compact } from "./normalize";

export interface CatalogEntry {
  no: number;
  id: string;
  category: "whisky" | "sake" | "wine";
  subcategory: "japanese_whisky" | "scotch" | "bourbon" | "sake" | "champagne";
  brand: string;
  nameKo: string;
  nameJa: string;
  nameEn: string;
  volumeMl: number;
  ageYears: number | null;
  priceBand: "A" | "B" | "C";
  limited: boolean;
  borderline: boolean;
  note: string | null;
  /** 이름 외에 흔히 쓰는 표기. 공백으로 나눈 조각이 모두 들어 있으면 매칭된다. */
  aliases: string[];
  /** 출처 표기에 이 단어가 있으면 이 제품이 아니다. 예) 黒龍 大吟醸 ← "純米"가 있으면 다른 제품 */
  excludes: string[];
}

export interface CatalogSource {
  id: string;
  name: string;
  country: "KR" | "JP";
  currency: string;
  url: string;
  /** auto = 예약 수집, manual = 직접 조사 CSV만, off = 수집 안 함 (docs/sources-terms.md) */
  collect: "auto" | "manual" | "off";
  termsCheckedAt: string | null; // YYYY-MM-DD
  termsNote: string;
}

/** 별칭 조각에서 빼는 단어. 판매처 표기에 자주 빠진다. */
const STOPWORDS = new Set(["the", "and"]);

/** 표기 하나를 별칭 값으로. 공백으로 조각을 나누고 각 조각을 정규화한다. 쓸 수 없으면 null. */
export function toAliasValue(text: string): string | null {
  const tokens = cleanText(text)
    .split(" ")
    .map((t) => compact(t))
    .filter((t) => t && !STOPWORDS.has(t));
  const letters = tokens.join("").replace(/\d/g, "");
  if (letters.length < 2) return null; // 숫자만 있거나 너무 짧으면 오매칭 위험
  return tokens.join(" ");
}

/** 카탈로그 한 제품의 공용 이름 별칭 (한·일·영 이름 + 추가 별칭, 중복 제거). */
export function aliasValuesFor(entry: CatalogEntry): string[] {
  const values = new Set<string>();
  for (const text of [entry.nameKo, entry.nameJa, entry.nameEn, ...entry.aliases]) {
    const v = toAliasValue(text);
    if (v) values.add(v);
  }
  return [...values];
}

export function buildNameAliases(catalog: CatalogEntry[]): MatchAlias[] {
  return catalog.flatMap((entry) =>
    aliasValuesFor(entry).map((value) => ({
      productId: entry.id,
      sourceId: null,
      kind: "name" as const,
      value,
    })),
  );
}

export function toMatchProducts(catalog: CatalogEntry[]): MatchProduct[] {
  return catalog.map((e) => ({
    id: e.id,
    volumeMl: e.volumeMl,
    ageYears: e.ageYears,
    names: [e.nameKo, e.nameJa, e.nameEn, ...e.aliases],
    excludes: e.excludes,
  }));
}
