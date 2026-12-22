// 가나다 목록 (spec §3-0): 글자 → 브랜드 → 이름 순서로 묶는다. 서버·클라이언트 어디서나 쓰는 순수 함수.

const CHO = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
const LETTER: Record<string, string> = {
  ㄱ: "가", ㄲ: "가", ㄴ: "나", ㄷ: "다", ㄸ: "다", ㄹ: "라", ㅁ: "마", ㅂ: "바", ㅃ: "바", ㅅ: "사", ㅆ: "사",
  ㅇ: "아", ㅈ: "자", ㅉ: "자", ㅊ: "차", ㅋ: "카", ㅌ: "타", ㅍ: "파", ㅎ: "하",
};
/** 조절바 순서. 한글로 시작하지 않는 이름(1792 …)은 맨 뒤 #에 모은다. */
export const LETTERS = ["가", "나", "다", "라", "마", "바", "사", "아", "자", "차", "카", "타", "파", "하", "#"] as const;
export type Letter = (typeof LETTERS)[number];

export function letterOf(name: string): Letter {
  const code = name.trim().charCodeAt(0) - 0xac00;
  if (!(code >= 0 && code <= 11171)) return "#";
  return LETTER[CHO[Math.floor(code / 588)]] as Letter;
}

const collator = new Intl.Collator("ko", { numeric: true });
const compact = (s: string) => s.replace(/\s+/g, "");

export interface Named {
  brand: string;
  nameKo: string;
}

/**
 * 화면에 쓸 한글 브랜드. 첫 100종은 brand가 영문("The Macallan")이라 이름 앞부분에서 찾는다.
 * 이름이 다른 술의 한글 브랜드로 시작하면 그 브랜드(가장 긴 것), 없으면 이름의 첫 단어.
 */
export function brandLabeler(items: Named[]): (item: Named) => string {
  const known = [...new Set(items.filter((i) => compact(i.nameKo).startsWith(compact(i.brand))).map((i) => i.brand))].sort(
    (a, b) => compact(b).length - compact(a).length,
  );
  return (item) => {
    const name = compact(item.nameKo);
    return known.find((b) => name.startsWith(compact(b))) ?? item.nameKo.trim().split(/\s+/)[0];
  };
}

export interface BrandGroup<T> {
  label: string;
  items: T[];
}
export interface LetterSection<T> {
  letter: Letter;
  brands: BrandGroup<T>[];
}

/** 글자 → 브랜드 → 이름(숫자는 크기순) → 용량. 브랜드는 띄어쓰기를 무시하고 묶어 흩어지지 않게 한다. */
export function groupByLetter<T extends Named & { volumeMl: number }>(items: T[], labelOf = brandLabeler(items)): LetterSection<T>[] {
  const brands = new Map<string, BrandGroup<T>>();
  for (const item of items) {
    const label = labelOf(item);
    const key = compact(label);
    const g = brands.get(key);
    if (g) g.items.push(item);
    else brands.set(key, { label, items: [item] });
  }
  const sorted = [...brands].sort(([a], [b]) => collator.compare(a, b)).map(([, g]) => g);
  for (const g of sorted) g.items.sort((a, b) => collator.compare(a.nameKo, b.nameKo) || a.volumeMl - b.volumeMl);
  return LETTERS.map((letter) => ({ letter, brands: sorted.filter((g) => letterOf(g.label) === letter) })).filter((s) => s.brands.length > 0);
}
