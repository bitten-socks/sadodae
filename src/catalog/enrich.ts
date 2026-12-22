// AI가 채운 이름을 믿을 수 있는지 확인한다 (scripts/enrich-names.ts). DB·API를 쓰지 않는 순수 함수.
import { extractAgeYears } from "./normalize";
import { displayName, productKey, similarity } from "./register";

export interface EnrichInput {
  id: string;
  category: "whisky" | "sake" | "wine";
  brandLabel: string;
  name: string; // 출처의 원래 표기
  volumeMl: number;
}

export interface EnrichRow {
  id: string;
  kind: "whisky" | "sake" | "wine" | "other";
  subcategory: string;
  brand_ko: string;
  brand_en: string;
  name_ko: string;
  name_en: string;
  name_ja: string;
  age_years: number | null;
  confidence: "high" | "medium" | "low";
}

type Sub = "japanese_whisky" | "scotch" | "bourbon" | "sake" | "champagne";
const SUB_CATEGORY: Record<Sub, EnrichInput["category"]> = {
  japanese_whisky: "whisky",
  scotch: "whisky",
  bourbon: "whisky",
  sake: "sake",
  champagne: "wine",
};

export interface EnrichUpdate {
  id: string;
  brand: string;
  nameKo: string;
  nameEn: string | null;
  nameJa: string | null;
  subcategory: Sub | null;
  ageYears?: number;
}

const digits = (s: string) => (displayName(s).match(/\d+/g) ?? []).map(Number).sort((a, b) => a - b).join(",");
const latin = (s: string) => s.normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "");
const hangul = (s: string) => s.replace(/[^가-힣]/g, "");

/** 원래 표기의 구별하는 말이 한국어 이름에서 빠지면 안 된다 (실측: "듀어스 15년 (New Edition)" → "듀어스 15년") */
const KEEP_WORDS: [RegExp, RegExp][] = [
  [/edit(?:ion|on)|에디션/i, /에디션|edit/i],
  [/releas|릴리[스즈]/i, /릴리[스즈]|releas/i],
  [/lim(?:i)?ted|리미티드|한정/i, /리미티드|한정|limited/i],
];

/** 출처가 앞에 붙이는 회사 표시("DALMORE LIQU")와 술을 가르지 않는 영문 */
const latinWords = (name: string) =>
  (displayName(name).replace(/^[a-z]+\s+liqu\s+/i, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z]{3,}/g) ?? []).filter(
    (w) => !["the", "years", "year", "old"].includes(w),
  );

/** 원래 표기의 영문 단어가 모두 AI의 영어 이름에 있는가 (오타 한두 글자는 허용). */
function keepsLatinWords(name: string, ...answers: string[]): boolean {
  const all = answers.map(latin).join(" ");
  const words = answers.flatMap(latinWords);
  return latinWords(name).every((w) => all.includes(w) || words.some((x) => similarity(w, x) >= 0.7));
}

/** 원래 표기의 한글 중 새 이름에도 있는 비율 (두 글자 조각). */
function hangulKept(name: string, nameKo: string): number {
  const x = hangul(displayName(name));
  const y = hangul(nameKo);
  if (x.length < 2) return 1;
  let hit = 0;
  for (let i = 0; i < x.length - 1; i++) if (y.includes(x.slice(i, i + 2))) hit++;
  return hit / (x.length - 1);
}

/**
 * AI가 고친 이름이 정말 같은 술인지 원래 표기와 비교한다. AI의 확신도는 쓰지 않는다
 * (실측: "글렌데브론 16년"을 확신 medium으로 "글렌드로낙 16년"이라 답함).
 */
export function isSameDrinkName(p: Pick<EnrichInput, "name" | "brandLabel">, r: Pick<EnrichRow, "name_ko" | "name_en" | "brand_ko" | "brand_en">): boolean {
  const nameKo = r.name_ko.trim();
  if (!/^[가-힣0-9]/.test(nameKo) || !r.brand_ko || !nameKo.startsWith(r.brand_ko)) return false;
  // 숫자(연수·연도·캐스크 번호)가 그대로이고, 연수가 아니던 숫자가 연수로 바뀌지 않아야 한다
  if (digits(nameKo) !== digits(p.name) || extractAgeYears(nameKo) !== extractAgeYears(p.name)) return false;
  // 브랜드가 원래 표기나 출처의 브랜드관에 있어야 한다 (띄어쓰기·한두 글자 차이는 허용)
  const brand = hangul(r.brand_ko);
  const original = hangul(displayName(p.name).replace(/^더\s+/, ""));
  const brandOk =
    (brand.length > 0 && (original.startsWith(brand) || similarity(brand, original.slice(0, brand.length)) >= 0.6 || similarity(brand, hangul(p.brandLabel)) >= 0.6)) ||
    (latin(r.brand_en).length >= 4 && latin(p.name).includes(latin(r.brand_en)));
  if (!brandOk) return false;
  if (KEEP_WORDS.some(([from, to]) => from.test(p.name) && !to.test(nameKo))) return false;
  if (similarity(p.name, nameKo) >= 0.6) return true;
  // 원래 표기에 영문이 섞이면 한글로 옮긴 이름과 글자를 비교할 수 없다 → 영문은 영어 이름과, 한글은 한국어 이름과 비교한다
  return latinWords(p.name).length > 0 && keepsLatinWords(p.name, r.name_en, nameKo) && hangulKept(p.name, nameKo) >= 0.5;
}

/** 같은 브랜드의 한글 표기를 가장 많이 나온 것으로 맞춘다 (가나다 목록에서 흩어지지 않게). */
export function unifyBrands(rows: EnrichRow[]): EnrichRow[] {
  const clean = (b: string) => b.replace(/^샤토(?=\s)/, "샤또").replace(/\s+/g, " ").trim();
  const keyOf = (r: EnrichRow) => latin(r.brand_en).replace(/^the(?=.{4})/, "") || clean(r.brand_ko).replace(/\s/g, "");
  const counts = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const m = counts.get(keyOf(r)) ?? new Map<string, number>();
    m.set(clean(r.brand_ko), (m.get(clean(r.brand_ko)) ?? 0) + 1);
    counts.set(keyOf(r), m);
  }
  return rows.map((r) => {
    const [best] = [...counts.get(keyOf(r))!].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], "ko"))[0];
    // 띄어쓰기나 한두 글자만 다를 때만 맞춘다
    if (best === r.brand_ko || !r.name_ko.startsWith(r.brand_ko) || (best !== clean(r.brand_ko) && similarity(best, r.brand_ko) < 0.6)) return r;
    return { ...r, brand_ko: best, name_ko: best + r.name_ko.slice(r.brand_ko.length) };
  });
}

/** 고친 이름이 DB의 다른 술과 이름·용량이 같으면 중복 등록이다. 이름을 바꾸지 않고 알린다. */
export function splitDuplicates(
  updates: EnrichUpdate[],
  inputs: Pick<EnrichInput, "id" | "volumeMl">[],
  existing: { id: string; nameKo: string; volumeMl: number }[],
) {
  const changing = new Set(updates.map((u) => u.id));
  const volume = new Map(inputs.map((p) => [p.id, p.volumeMl]));
  const byKey = new Map(existing.filter((p) => !changing.has(p.id)).map((p) => [productKey(p.nameKo, p.volumeMl), p]));
  const fresh: EnrichUpdate[] = [];
  const duplicates: { update: EnrichUpdate; same: { id: string; nameKo: string } }[] = [];
  for (const u of updates) {
    const same = byKey.get(productKey(u.nameKo, volume.get(u.id)!));
    if (same) duplicates.push({ update: u, same });
    else fresh.push(u);
  }
  return { fresh, duplicates };
}

/** fixes = 사람이 직접 정한 이름(data/name-fixes.json). AI 결과보다 먼저 쓴다. */
export function checkEnriched(inputs: EnrichInput[], rawRows: EnrichRow[], fixes: Record<string, { brand: string; nameKo: string }> = {}) {
  const byId = new Map(unifyBrands(rawRows).map((r) => [r.id, r]));
  const updates: EnrichUpdate[] = [];
  const kept: EnrichInput[] = [];
  const other: EnrichInput[] = [];
  const missing: EnrichInput[] = [];
  for (const p of inputs) {
    if (fixes[p.id]) {
      updates.push({ id: p.id, ...fixes[p.id], nameEn: null, nameJa: null, subcategory: null });
      continue;
    }
    const r = byId.get(p.id);
    if (!r) {
      missing.push(p);
      continue;
    }
    if (r.kind === "other") other.push(p);
    const nameKo = r.name_ko.replace(/\s+/g, " ").trim();
    if (!isSameDrinkName(p, r)) {
      kept.push(p);
      continue;
    }
    // 외국어 이름·연수는 확신이 높을 때만 쓴다
    const sure = r.confidence === "high";
    const sub = r.confidence !== "low" && r.subcategory in SUB_CATEGORY ? (r.subcategory as Sub) : null;
    updates.push({
      id: p.id,
      brand: r.brand_ko,
      nameKo,
      nameEn: sure && r.name_en.trim() ? r.name_en.trim() : null,
      nameJa: sure && r.name_ja.trim() ? r.name_ja.trim() : null,
      subcategory: sub && SUB_CATEGORY[sub] === p.category ? sub : null,
      ...(sure && r.age_years != null && r.age_years > 0 && r.age_years < 100 ? { ageYears: r.age_years } : {}),
    });
  }
  // 고친 이름이 서로 겹치면 구별하던 말이 빠진 것이다 → 원래 표기를 쓴다
  const volume = new Map(inputs.map((p) => [p.id, p]));
  const seen = new Map<string, number>();
  const keyOf = (u: EnrichUpdate) => productKey(u.nameKo, volume.get(u.id)!.volumeMl);
  for (const u of updates) seen.set(keyOf(u), (seen.get(keyOf(u)) ?? 0) + 1);
  const clash = updates.filter((u) => seen.get(keyOf(u))! > 1);
  for (const u of clash) u.nameKo = displayName(volume.get(u.id)!.name);
  return { updates, kept, other, missing, clash: clash.map((u) => u.id) };
}
