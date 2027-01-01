// 수집에서 처음 본 술을 자동으로 등록한다 (2026-12-22 100종 제한 해제, spec §8-③).
// 기준: 가격이 있는 낱병이면 등록. 같은 이름(정리한 표기) + 같은 용량이면 한 제품으로 묶는다.
// 이미 있는 술과 이름이 아주 비슷한 것은 등록하지 않고 review로 돌려준다 → data/registrations.json에 사람이 정한다.
// DB를 쓰지 않는 순수 함수만 둔다.
import type { RawOffer } from "../collectors/types";
import type { MatchResult } from "../collectors/pipeline";
import { baseNormalize, extractAbv, extractAgeYears, extractVolumeMl, hasBundleWord, normalizeName, stripAbv } from "./normalize";

export type Category = "whisky" | "sake" | "wine";

export interface NewProduct {
  id: string;
  category: Category;
  brand: string;
  nameKo: string;
  volumeMl: number;
  ageYears: number | null;
  matchNames: string[];
  imageUrl: string | null;
  imagePageUrl: string | null;
  /** 사람이 확인해 올리는 술 (공항 면세점, src/collectors/airportItems.ts). 없으면 자동 등록 */
  origin?: "reviewed";
  isLimited?: boolean;
  nameJa?: string | null;
  nameEn?: string | null;
}

export interface ExistingProduct {
  id: string;
  volumeMl: number;
  /** 비교할 표기들 (한국어 이름, 출처 원래 표기) */
  names: string[];
}

export interface ReviewItem {
  sku: string;
  name: string;
  /** changed = 이미 등록한 SKU인데 용량·이름이 달라짐, unknown_product = registrations.json에 적힌 제품이 없음 */
  reason: "no_volume" | "similar" | "changed" | "unknown_product";
  similarTo?: { id: string; name: string };
}

/** 출처 SKU별로 사람이 정한 것: "skip" = 올리지 않음, "new" = 비슷해도 새 술, 그 밖 = 그 id의 제품 */
export type Decisions = Record<string, string>;

export interface RegistrationPlan {
  created: NewProduct[];
  attached: { productId: string; offer: RawOffer }[];
  review: ReviewItem[];
  skipped: { sku: string; name: string; reason: "bundle" | "decision" | "no_category" | "other_drink" }[];
}

/**
 * 여러 병 묶음 표기: "700ml*6병", "(375ml X 2)", "2x700ml", "2병", "1+1", "트윈팩", "750ml & … 750ml", "FOB Set".
 * "슬림팩·기프트팩·체커팩"은 낱병 포장이고 "600병 한정"은 생산 수량이라 묶음이 아니다.
 */
const PACK_RE = new RegExp(
  [
    String.raw`(?:ml|㎖|cl|l)\s*(?:\)|병)?\s*[*x×]\s*\d+`,
    String.raw`(?<![\d.])(?:[2-9]|1\d|2[0-4])\s*[*x×]\s*\d+(?:\.\d+)?\s*(?:ml|㎖|cl|l)(?![a-z])`,
    String.raw`\d+\s*병\s*(?:세트|입)`,
    String.raw`(?<![\d.,])(?:[2-9]|1[0-2])\s*병(?!\s*한정)`,
    String.raw`(?<![\d.])[1-9]\s*\+\s*[1-9](?!\d)`,
    String.raw`(?:ml|㎖|cl|l)\s*[&+].*\d\s*(?:ml|㎖|cl|l)(?![a-z])`,
    String.raw`(?:듀오|트리오|트윈)\s*팩|\b(?:twin|duo|trio)\s*pack\b|\bset\b`,
  ].join("|"),
  "i",
);

/** 승인받은 품목(위스키·사케·와인)이 아닌데 그 칸에 섞여 나오는 술 */
const OTHER_DRINK_RE = /우메슈|매실주|아와모리|쇼츄|소주|리큐르|리큐어|서던\s*컴포트|테네시\s*(?:애플|허니|파이어)/;

export const isOtherDrink = (name: string): boolean => OTHER_DRINK_RE.test(name.normalize("NFKC"));

export function isPack(name: string): boolean {
  return PACK_RE.test(baseNormalize(name)) || hasBundleWord(name);
}

/** 화면에 쓸 이름: 용량·앞뒤 기호를 뗀 출처 표기. 괄호 안(연도·캐스크)은 다른 술을 가르므로 남긴다. */
export function displayName(name: string): string {
  return name
    .normalize("NFKC")
    .replace(/[\s_]*\d+(?:\.\d+)?\s*(?:ml|cl|l)\b\.?/gi, " ")
    .replace(/^(?:new)\s+/i, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–_,]+|[\s\-–_,]+$/g, "")
    .trim();
}

/** normalizeName은 대괄호 안을 지운다. 변형 표시("[피티드]")가 사라지지 않게 괄호만 벗긴다. */
const comparable = (name: string) => normalizeName(displayName(name).replace(/[[\]【】〔〕]/g, " "));

/** 정리한 이름 + 도수(적혀 있을 때) + 용량. 이 값이 같으면 같은 술이다. */
export function productKey(name: string, volumeMl: number): string {
  const abv = extractAbv(displayName(name));
  return `${comparable(name)}${abv == null ? "" : `@${abv}`}|${volumeMl}`;
}

/** 술을 가르는 숫자(연수·연도·캐스크 번호). 도수는 적기도 하고 안 적기도 해서 뺀다 → 도수만 다르면 "비슷함"으로 남는다. */
const numbersOf = (name: string) => (stripAbv(displayName(name)).match(/\d+(?:\.\d+)?/g) ?? []).join(",");

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) ?? 0) + 1);
  return m;
}

/** 두 이름이 얼마나 같은가 (0~1, 두 글자 조각 겹침). */
export function similarity(a: string, b: string): number {
  const x = comparable(a);
  const y = comparable(b);
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const bx = bigrams(x);
  let hit = 0;
  for (const [g, n] of bigrams(y)) hit += Math.min(n, bx.get(g) ?? 0);
  return (2 * hit) / (x.length + y.length - 2);
}

export const SIMILAR_AT = 0.85;

/** 같은 용량의 술 중 이름이 아주 비슷한 것. 어순만 다른 것("더블우드 12년" / "12년 더블우드")도 찾는다 (조사 CSV용). */
export function findSimilar(name: string, volumeMl: number, existing: ExistingProduct[]): { id: string; name: string } | null {
  const sorted = (s: string) => displayName(s).split(" ").sort().join(" ");
  const numbers = (s: string) => numbersOf(s).split(",").sort().join(",");
  let best: { id: string; name: string; score: number } | null = null;
  for (const p of existing) {
    if (p.volumeMl !== volumeMl) continue;
    for (const n of p.names) {
      if (numbers(n) !== numbers(name)) continue;
      const score = Math.max(similarity(n, name), similarity(sorted(n), sorted(name)));
      if (score >= SIMILAR_AT && (!best || score > best.score)) best = { id: p.id, name: n, score };
    }
  }
  return best && { id: best.id, name: best.name };
}

/** 사람이 정한 상품(registrations.json)은 매칭기에 넣지 않고 바로 planRegistrations로 보낸다. 이미 등록된 SKU에도 결정이 듣게. */
export function splitDecided(offers: RawOffer[], decisions: Decisions = {}): { decided: RawOffer[]; rest: RawOffer[] } {
  return { decided: offers.filter((o) => decisions[o.sku]), rest: offers.filter((o) => !decisions[o.sku]) };
}

/** 첫 등록 뒤 하루에 새로 등록할 수 있는 술 수. 넘으면 출처의 이름·SKU 체계가 바뀐 것으로 본다. */
export const MAX_NEW_PER_DAY = 50;

/**
 * 새 술을 등록해도 되는지. 문제가 있으면 이유를 돌려준다.
 * covered = 이미 있던 술 중 이번에 가격이 생긴 수, previous = 직전 성공 실행에서 가격이 생긴 수
 */
export function registrationProblem(a: { created: number; firstTime: boolean; covered: number; previous: number | null }): string | null {
  if (a.created === 0 || a.firstTime) return null;
  if (a.created > MAX_NEW_PER_DAY) return `새 술이 하루에 ${a.created}종 — ${MAX_NEW_PER_DAY}종을 넘어 등록하지 않음 (맞으면 --allow-new로 다시 실행)`;
  if (a.previous != null && a.covered < a.previous / 2) return `이미 있던 술의 가격이 ${a.covered}종뿐(직전 ${a.previous}종)이라 새 술 ${a.created}종을 등록하지 않음`;
  return null;
}

/** 계획에서 새 술만 뺀다. 이미 있던 술에 붙는 가격은 남긴다. */
export function withoutNew(plan: RegistrationPlan): RegistrationPlan {
  const ids = new Set(plan.created.map((c) => c.id));
  return { ...plan, created: [], attached: plan.attached.filter((a) => !ids.has(a.productId)) };
}

/** 매칭 안 된 상품들로 무엇을 새로 등록할지 정한다. 순서가 같으면 결과도 같다. */
export function planRegistrations(
  sourceId: string,
  offers: RawOffer[],
  existing: ExistingProduct[],
  decisions: Decisions = {},
): RegistrationPlan {
  const plan: RegistrationPlan = { created: [], attached: [], review: [], skipped: [] };
  const prefix = sourceId.split("_")[0];
  const byKey = new Map<string, string>();
  const known = new Map(existing.map((p) => [p.id, p]));
  const pool: { id: string; volumeMl: number; name: string; numbers: string }[] = [];
  const addKnown = (p: ExistingProduct) => {
    known.set(p.id, p);
    for (const name of p.names) {
      const key = productKey(name, p.volumeMl);
      if (!byKey.has(key)) byKey.set(key, p.id);
      pool.push({ id: p.id, volumeMl: p.volumeMl, name, numbers: numbersOf(name) });
    }
  };
  existing.forEach(addKnown);

  // 다른 제품에 붙이는 결정은 맨 뒤에. 그 제품이 이번에 새로 등록되는 것일 수 있다
  const redirect = (o: RawOffer) => (/^(?:new|skip)?$/.test(decisions[o.sku] ?? "") ? 0 : 1);
  for (const offer of [...offers].sort((a, b) => redirect(a) - redirect(b) || a.sku.localeCompare(b.sku, "en", { numeric: true }))) {
    const base = { sku: offer.sku, name: offer.name };
    const decision = decisions[offer.sku];
    if (decision === "skip") {
      plan.skipped.push({ ...base, reason: "decision" });
      continue;
    }
    if (decision && decision !== "new") {
      if (!known.has(decision)) {
        plan.review.push({ ...base, reason: "unknown_product", similarTo: { id: decision, name: "registrations.json" } });
        continue;
      }
      plan.attached.push({ productId: decision, offer });
      continue;
    }
    if (!offer.category) {
      plan.skipped.push({ ...base, reason: "no_category" });
      continue;
    }
    if (isOtherDrink(offer.name)) {
      plan.skipped.push({ ...base, reason: "other_drink" });
      continue;
    }
    if (isPack(offer.name)) {
      plan.skipped.push({ ...base, reason: "bundle" });
      continue;
    }
    const written = extractVolumeMl(offer.name);
    // 표기와 출처 값이 다르면 어느 쪽이 맞는지 알 수 없다
    const volumeMl = written != null && offer.volumeMl != null && written !== offer.volumeMl ? null : (written ?? offer.volumeMl ?? null);
    if (!volumeMl || !displayName(offer.name)) {
      plan.review.push({ ...base, reason: "no_volume" });
      continue;
    }
    const id = `${prefix}-${offer.sku.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    const own = known.get(id);
    if (own?.volumeMl === volumeMl && own.names.some((n) => productKey(n, volumeMl) === productKey(offer.name, volumeMl))) {
      plan.attached.push({ productId: id, offer });
      continue;
    }
    if (decision !== "new") {
      const same = byKey.get(productKey(offer.name, volumeMl));
      if (same) {
        plan.attached.push({ productId: same, offer });
        continue;
      }
      const numbers = numbersOf(offer.name);
      let near: { id: string; name: string; score: number } | null = null;
      for (const p of pool) {
        if (p.volumeMl !== volumeMl || p.numbers !== numbers) continue;
        const score = similarity(p.name, offer.name);
        if (score >= SIMILAR_AT && (!near || score > near.score)) near = { id: p.id, name: p.name, score };
      }
      if (near) {
        plan.review.push({ ...base, reason: "similar", similarTo: { id: near.id, name: near.name } });
        continue;
      }
    }
    // 같은 SKU로 이미 등록한 술인데 용량이나 이름이 달라졌다. 새 병의 가격을 옛 술에 붙이지 않는다
    if (own) {
      plan.review.push({ ...base, reason: "changed", similarTo: { id, name: own.names[0] } });
      continue;
    }
    const created: NewProduct = {
      id,
      category: offer.category,
      brand: offer.brandLabel?.trim() || displayName(offer.name).split(" ")[0], // 이름 채우기(scripts/enrich-names.ts) 전까지의 임시 값
      nameKo: displayName(offer.name),
      volumeMl,
      ageYears: extractAgeYears(offer.name),
      matchNames: [offer.name],
      imageUrl: offer.imageUrl ?? null,
      imagePageUrl: offer.url ?? null,
    };
    plan.created.push(created);
    plan.attached.push({ productId: created.id, offer });
    addKnown({ id: created.id, volumeMl, names: created.matchNames });
  }
  return plan;
}

/** 등록 계획을 수집 결과에 합친다. 저장(saveResult)은 새 술 → 가격 → 별칭 순서로 넣는다. */
export function mergeRegistrations(sourceId: string, result: MatchResult, plan: RegistrationPlan): MatchResult {
  const matched = [...result.matched, ...plan.attached];
  return {
    ...result,
    matched,
    unmatched: [],
    newProducts: plan.created,
    newAliases: [
      ...result.newAliases,
      ...plan.attached.map(({ productId, offer }) => ({ productId, sourceId, kind: "source_sku" as const, value: offer.sku })),
    ],
    stats: {
      ...result.stats,
      matched: matched.length,
      productsCovered: new Set(matched.map((m) => m.productId)).size,
    },
  };
}
