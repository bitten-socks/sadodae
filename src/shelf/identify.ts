// 사진에서 읽은 라벨 글자로 DB의 술을 찾는다 (spec §4-3, 4.5단계 C). 순수 함수.
// AI는 글자·연수·용량만 읽고, 어떤 술인지는 여기서 정한다.
//   1) 첫 100종은 사람이 고른 별칭·제외 단어로 (src/catalog/match.ts, 수집과 같은 규칙)
//   2) 나머지는 이름이 얼마나 같은지로. 하나로 뚜렷하면 정하고, 애매하면 후보 3개, 비슷한 것이 없으면 모르는 술
// 용량·연수·연도가 다르면 다른 술이다. 틀린 술의 가격을 보여 주느니 고르게 한다.
import { hasExcludeWord } from "../catalog/match";
import { cleanText, compact, extractAgeYears, stripAbv } from "../catalog/normalize";
import type { ShelfItem } from "./recognize";

export type LabelRead = Pick<ShelfItem, "name_ja" | "name_en" | "name_ko" | "category" | "age_years" | "volume_ml">;

export interface KnownProduct {
  id: string;
  category: "whisky" | "sake" | "wine";
  volumeMl: number;
  ageYears: number | null;
  /** 사람이 고른 첫 100종. 연수가 비었으면 연수 표기가 없는 술이고(자동 등록한 술은 "모름"), 용량은 그 술의 보통 병이다 */
  curated: boolean;
  names: string[]; // 한국어·일본어·영어 표기와 별칭
  excludes: string[];
}

export type Identified = { kind: "match"; id: string } | { kind: "choose"; ids: string[] } | { kind: "unknown" };

/** 이 점수 이상이고 다음 후보와 벌어져 있으면 하나로 정한다 */
const MATCH_AT = 0.86;
const MATCH_GAP = 0.06;
/** 이 점수 이상이면 후보로 보여 준다 */
const CHOOSE_AT = 0.6;
export const MAX_CHOICES = 3;

/** 있기도 하고 없기도 해서 술을 가르지 못하는 말 */
const FILLER =
  /シングルモルト|ウイスキー|ウィスキー|ザ・|싱글\s*몰트|위스키|스카치|\b(?:single malt|whisk(?:e)?y|scotch|the|years?|old)\b/g;

/** 기념판·한정판 표시. 읽은 글자에 있는데 술 이름에 없으면 하나로 정하지 않는다 */
const SPECIAL = /周年|記念|限定|イヤー・?オブ|year of|アニバーサリー|リミテッド|エディション|anniversary|limited|edition|기념|주년|한정|리미티드|에디션/i;

/** 이름 앞뒤에 붙어도 같은 술인 말 (회사 이름, 판매 문구). 남는 글자를 셀 때 뺀다 */
const HARMLESS =
  /サントリー|ニッカ|キリン|マルス|ジャパニーズ|ワールド|ブレンデッド|並行|正規(?:輸入)?|輸入|箱付|旧ラベル|ギフト(?:セット)?|nv|suntory|nikka|kirin|mars|japanese|산토리|닛카|기린|마르스|재패니즈/g;

type Script = "ko" | "ja" | "en";
const scriptOf = (s: string): Script => (/[가-힣]/.test(s) ? "ko" : /[ぁ-んァ-ヶ一-龠]/.test(s) ? "ja" : "en");

const comparable = (name: string) => compact(cleanText(name).replace(FILLER, " ").replace(/^더\s+/, ""));
/** 이름에 있는 숫자(연수·연도·배치). 도수와 용량은 뺀다 */
const numbersOf = (name: string) => cleanText(stripAbv(name)).match(/\d+(?:\.\d+)?/g) ?? [];

interface Grams {
  n: number;
  m: Map<string, number>;
}
function gramsOf(s: string): Grams {
  const m = new Map<string, number>();
  const t = `^${s}$`; // 앞뒤 글자를 조금 더 무겁게 (한 글자 이름 "響"도 비교된다)
  for (let i = 0; i < t.length - 1; i++) m.set(t.slice(i, i + 2), (m.get(t.slice(i, i + 2)) ?? 0) + 1);
  return { n: t.length - 1, m };
}
function dice(a: Grams, b: Grams): number {
  let hit = 0;
  for (const [g, n] of a.m) hit += Math.min(n, b.m.get(g) ?? 0);
  return (2 * hit) / (a.n + b.n);
}

interface Entry {
  p: KnownProduct;
  age: number | null;
  ko: string;
  numbers: string[];
  names: { script: Script; grams: Grams }[];
}

/** 용량을 못 읽으면 보통 병으로 본다. 면세점용 1000ml를 후보로 내면 가격 비교가 틀어진다 */
const STANDARD: Record<KnownProduct["category"], number[]> = { whisky: [700, 750], sake: [720], wine: [750] };

/** 읽은 이름에서 이 술의 어느 표기에도 없는 글자 수 (숫자 제외). "シーバスリーガル 18年 ミズナラ" → 시바스 18년에는 없는 ミズナラ 4자 */
const leftover = (read: string, p: KnownProduct) => leftoverOf(read, p.names.filter((n) => scriptOf(n) === scriptOf(read)));

function leftoverOf(name: string, names: string[]): number {
  const text = comparable(name).replace(HARMLESS, " ");
  const own = new Set(names.flatMap((n) => [...gramsOf(comparable(n)).m.keys()]));
  if (own.size === 0) return 0; // 같은 글자로 적힌 이름이 없으면 셀 수 없다
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    if (!/\p{L}/u.test(text[i]!)) continue;
    if (!own.has(text.slice(i, i + 2)) && !own.has(text.slice(i - 1, i + 1)) && !own.has(`^${text[i]}`)) count++;
  }
  return count;
}
/** 남는 글자가 이보다 적으면 표기 차이로 본다 */
const LEFTOVER_AT = 3;

/** byAlias: 첫 100종 별칭으로 찾기 (createMatcher). 없으면 null */
export function createIdentifier(products: KnownProduct[], byAlias: (name: string) => string | null) {
  const entries: Entry[] = products.map((p) => {
    const ko = p.names.find((n) => scriptOf(n) === "ko") ?? p.names[0] ?? "";
    const names = [...new Set(p.names.map((n) => `${scriptOf(n)}|${comparable(n)}`))]
      .map((x) => ({ script: x.slice(0, 2) as Script, text: x.slice(3) }))
      .filter((x) => x.text)
      .map((x) => ({ script: x.script, grams: gramsOf(x.text) }));
    return { p, age: p.ageYears ?? extractAgeYears(ko), ko, numbers: numbersOf(ko), names };
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  return function identify(read: LabelRead): Identified {
    const texts = [read.name_ja, read.name_en, read.name_ko].map((t) => t.trim()).filter(Boolean);
    if (texts.length === 0 || read.category === "other") return { kind: "unknown" };
    const age = read.age_years ?? texts.map(extractAgeYears).find((a) => a != null) ?? null;
    const volumeOk = (p: KnownProduct) => (read.volume_ml == null ? p.curated || STANDARD[p.category].includes(p.volumeMl) : p.volumeMl === read.volume_ml);

    const special = texts.some((t) => SPECIAL.test(t));
    // 읽은 이름에 이 술에 없는 말이 더 있으면 다른 판(기념판·캐스크 변형)일 수 있다
    const otherEdition = (p: KnownProduct) =>
      (special && !p.names.some((n) => SPECIAL.test(n))) ||
      leftover(read.name_ja || read.name_en, p) >= LEFTOVER_AT ||
      (read.name_ja.match(/(?<!\d)(?:19\d\d|200\d|201[0-4])(?!\d)/g) ?? []).some((y) => !p.names.some((n) => n.includes(y)));
    const sameBrand = (ko: string) => {
      const a = compact(cleanText(read.name_ko));
      const b = compact(cleanText(ko));
      const head = (t: string) => compact(cleanText(t).split(" ")[0] ?? "");
      return !a || !b || b.includes(head(read.name_ko)) || a.includes(head(ko));
    };

    for (const t of [read.name_ja, read.name_en]) {
      if (!t.trim()) continue;
      // 연수를 따로 읽었으면 이름에 붙여 준다 ("山崎" + 12 → 山崎 12年)
      const id = byAlias(age != null && extractAgeYears(t) == null ? `${t} ${age}年` : t);
      const p = id ? byId.get(id) : undefined;
      if (p && !otherEdition(p) && volumeOk(p) && (age == null || p.ageYears === age)) return { kind: "match", id: p.id };
    }

    const reads = texts.map((t) => ({ script: scriptOf(t), grams: gramsOf(comparable(t)) }));
    const readNumbers = new Set(texts.flatMap(numbersOf));
    if (age != null) readNumbers.add(String(age));

    const scored: { id: string; score: number; sure: boolean }[] = [];
    for (const e of entries) {
      if (e.p.category !== read.category || !volumeOk(e.p)) continue;
      if (age != null && (e.age != null ? e.age !== age : e.p.curated)) continue;
      if (!sameBrand(e.ko)) continue;
      if (e.p.excludes.some((w) => texts.some((t) => hasExcludeWord(t, w)))) continue;
      let score = 0;
      for (const r of reads) for (const n of e.names) if (r.script === n.script) score = Math.max(score, dice(r.grams, n.grams));
      // 가격표에 이름이 덜 적힌 경우("響 2025"): 읽은 말이 모두 들어 있는 술을 후보로
      const short = comparable(read.name_ko).replace(HARMLESS, "").replace(/\d/g, "");
      if (score < CHOOSE_AT && short.length >= 2 && comparable(e.ko).includes(short)) score = CHOOSE_AT;
      if (score < CHOOSE_AT) continue;
      const own = new Set(e.numbers);
      const sure =
        !otherEdition(e.p) &&
        e.age === age &&
        (!read.name_ko || leftoverOf(e.ko, [read.name_ko]) < 2) && // "레어 캐스크"는 "레어 캐스크 블랙"이 아니다
        leftover(read.name_ko, e.p) < 2 && // 거꾸로 "더블 오크 셰리"는 "더블 오크"가 아니다 (자동 등록한 술은 일본어 이름이 없어 한국어로도 본다)
        e.numbers.every((n) => readNumbers.has(n)) &&
        [...readNumbers].every((n) => own.has(n) || Number(n) === e.age);
      scored.push({ id: e.p.id, score, sure });
    }
    scored.sort((a, b) => b.score - a.score || Number(b.sure) - Number(a.sure) || a.id.localeCompare(b.id));
    const [top, second] = scored;
    if (!top) return { kind: "unknown" };
    if (top.sure && top.score >= MATCH_AT && (!second || top.score - second.score >= MATCH_GAP)) return { kind: "match", id: top.id };
    return { kind: "choose", ids: scored.slice(0, MAX_CHOICES).map((s) => s.id) };
  };
}
