// 수집에서 처음 본 술을 자동으로 등록한다 (2026-12-22 100종 제한 해제, spec §8-③).
// 기준: 가격이 있는 낱병이면 등록. 같은 이름(정리한 표기) + 같은 용량이면 한 제품으로 묶는다.
// 이미 있는 술과 이름이 아주 비슷한 것은 등록하지 않고 review로 돌려준다 → data/registrations.json에 사람이 정한다.
// DB를 쓰지 않는 순수 함수만 둔다.
import type { RawOffer } from "../collectors/types";
import type { MatchResult } from "../collectors/pipeline";
import { baseNormalize, extractAgeYears, extractVolumeMl, hasBundleWord, normalizeName } from "./normalize";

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
  reason: "no_volume" | "similar";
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

/** 여러 병 묶음 표기: "700ml*6병", "(375ml X 2)", "듀오팩", "FOB Set" */
const PACK_RE = /(?:ml|㎖|cl|l)\s*(?:\)|병)?\s*[*x×]\s*\d+|\d+\s*병\s*(?:세트|입)|듀오\s*팩|트리오\s*팩|\bset\b/i;

/** 승인받은 품목(위스키·사케·와인)이 아닌데 그 칸에 섞여 나오는 술 */
const OTHER_DRINK_RE = /우메슈|매실주|아와모리|쇼츄|소주|리큐르|리큐어|서던\s*컴포트|테네시\s*(?:애플|허니|파이어)/;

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

/** 정리한 이름 + 용량. 이 값이 같으면 같은 술이다. */
export function productKey(name: string, volumeMl: number): string {
  // normalizeName은 대괄호 안을 지우므로 먼저 화면용 이름으로 바꾼다
  return `${normalizeName(displayName(name))}|${volumeMl}`;
}

const numbersOf = (name: string) => (displayName(name).match(/\d+(?:\.\d+)?/g) ?? []).join(",");

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) ?? 0) + 1);
  return m;
}

/** 두 이름이 얼마나 같은가 (0~1, 두 글자 조각 겹침). */
export function similarity(a: string, b: string): number {
  const x = normalizeName(displayName(a));
  const y = normalizeName(displayName(b));
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const bx = bigrams(x);
  let hit = 0;
  for (const [g, n] of bigrams(y)) hit += Math.min(n, bx.get(g) ?? 0);
  return (2 * hit) / (x.length + y.length - 2);
}

export const SIMILAR_AT = 0.85;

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

  for (const offer of [...offers].sort((a, b) => a.sku.localeCompare(b.sku, "en", { numeric: true }))) {
    const base = { sku: offer.sku, name: offer.name };
    const decision = decisions[offer.sku];
    if (decision === "skip") {
      plan.skipped.push({ ...base, reason: "decision" });
      continue;
    }
    if (decision && decision !== "new") {
      if (!known.has(decision)) throw new Error(`registrations.json ${sourceId} ${offer.sku}: 없는 제품 ${decision}`);
      plan.attached.push({ productId: decision, offer });
      continue;
    }
    if (!offer.category) {
      plan.skipped.push({ ...base, reason: "no_category" });
      continue;
    }
    if (OTHER_DRINK_RE.test(offer.name.normalize("NFKC"))) {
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
    const created: NewProduct = {
      id: `${prefix}-${offer.sku.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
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
