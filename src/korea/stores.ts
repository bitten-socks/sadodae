// 한국 매장 (spec §8-⑪). 체인은 목록에서 고르고, 그 밖은 이름과 지역만 받는다. 순수 함수(화면·서버·스크립트 공용).

export interface Chain {
  id: string;
  label: string;
  aliases?: string[];
  surveyOnly?: true; // 조사 양식에만 쓰고 화면에는 이름을 내지 않는다 (§8-⑧)
}

export const CHAINS: Chain[] = [
  { id: "emart", label: "이마트" },
  { id: "traders", label: "트레이더스", aliases: ["이마트 트레이더스"] },
  { id: "costco", label: "코스트코" },
  { id: "homeplus", label: "홈플러스" },
  { id: "lottemart", label: "롯데마트" },
  { id: "bottlebunker", label: "보틀벙커" },
  { id: "wineandmore", label: "와인앤모어" },
  { id: "gs25", label: "GS25" },
  { id: "cu", label: "CU" },
  { id: "seveneleven", label: "세븐일레븐" },
  { id: "emart24", label: "이마트24" },
  { id: "dailyshot", label: "데일리샷", surveyOnly: true },
];
export const PUBLIC_CHAINS = CHAINS.filter((c) => !c.surveyOnly);
const chainOf = (id: string) => CHAINS.find((c) => c.id === id);

/** 매장 고르기 결과. null = 모름 */
export type KoreaStore =
  | { chain: string; branch: string | null }
  | { chain: null; name: string; region: string };

const clean = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ");
/** 띄어쓰기·대소문자만 다른 이름을 같은 매장으로 */
const codePart = (s: string) => clean(s).replace(/[\s:]/g, "").toLowerCase();

/** 같은 매장이면 늘 같은 코드. 조사한 가격과 사용자가 알려준 가격이 한 매장으로 모인다 */
export function storeRow(s: KoreaStore): { code: string; name: string; chain: string | null; region: string | null } {
  if (s.chain === null) {
    const name = clean(s.name);
    const region = clean(s.region);
    return { code: `kr-shop:${codePart(region)}:${codePart(name)}`, name, chain: null, region };
  }
  const label = chainOf(s.chain)?.label ?? s.chain;
  const branch = s.branch ? clean(s.branch) : "";
  // "성수"와 "성수점"은 같은 지점
  const key = codePart(branch).replace(/점$/, "");
  if (!key) return { code: `kr-${s.chain}`, name: label, chain: s.chain, region: null };
  return { code: `kr-${s.chain}:${key}`, name: `${label} ${branch}`, chain: s.chain, region: null };
}

/** 이름이 체인이면 체인과 지점으로. "이마트", "이마트 24", "이마트 성수점". 아니면 null */
function matchChain(name: string): { chain: string; branch: string | null } | null {
  const h = clean(name);
  const names = CHAINS.flatMap((c) => [c.label, ...(c.aliases ?? [])].map((n) => ({ id: c.id, n }))).sort((a, b) => b.n.length - a.n.length);
  const whole = names.find(({ n }) => codePart(n) === codePart(h));
  if (whole) return { chain: whole.id, branch: null };
  const hit = names.find(({ n }) => h.toLowerCase().startsWith(`${n.toLowerCase()} `));
  return hit ? { chain: hit.id, branch: h.slice(hit.n.length).trim() } : null;
}

/** 화면·API에서 온 매장을 확인한다. 형식이 틀리면 undefined */
export function checkStore(v: unknown): KoreaStore | null | undefined {
  if (v === null) return null;
  if (typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const text = (x: unknown, max: number) => (typeof x === "string" ? clean(x).slice(0, max) : "");
  if (typeof o.chain === "string") {
    return PUBLIC_CHAINS.some((c) => c.id === o.chain) ? { chain: o.chain, branch: text(o.branch, 30) || null } : undefined;
  }
  const name = text(o.name, 40);
  const region = text(o.region, 30);
  if (o.chain !== null || name.length < 2 || region.length < 2) return undefined;
  // 직접 적은 이름이 체인이면 체인으로 묶는다. 한 매장이 둘로 세어지거나 조사 전용 이름이 목록에 나오지 않게
  const hit = matchChain(name);
  return hit ? { chain: hit.chain, branch: hit.branch ?? region } : { chain: null, name, region };
}

/** 조사 양식의 칸 제목 → 매장. "이마트", "이마트 성수점", "이마트(성수점)", "OO주류(서울 마포)", "모름". 틀리면 오류 문구 */
export function parseStoreHeader(header: string): KoreaStore | null | string {
  const h = clean(header);
  if (h === "모름") return null;
  const m = /^(.+?)\s*\((.+)\)$/.exec(h);
  const hit = matchChain(m ? m[1] : h);
  if (hit) return { chain: hit.chain, branch: hit.branch ?? (m?.[2].trim() || null) };
  if (m && m[1].length >= 2 && m[2].trim().length >= 2) return { chain: null, name: m[1], region: m[2].trim() };
  return `매장 이름 "${h}" — 체인이 아니면 지역을 괄호로 적으세요 (예: 한강주류(서울 마포))`;
}
