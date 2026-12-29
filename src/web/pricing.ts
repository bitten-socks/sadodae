// 3단계 화면용 순수 계산 (spec §3, §8-②). 서버·클라이언트 어디서나 쓴다(DB·브라우저 API 없음).
//
// 관점 ① 국내에서 사면 얼마이고, 매대 가격은 그보다 얼마나 싼가 — 초기 중심 (2026-12-21 사용자 결정)
// 관점 ② 일본 다른 매장보다 싼가 — 일본 가격이 등록된 제품만 (fair_prices)
import { FAIR_SAVINGS_RATE, JP_CONSUMPTION_TAX } from "../pricing/fair";

export type Category = "whisky" | "sake" | "wine";
export type Subcategory = "japanese_whisky" | "scotch" | "bourbon" | "sake" | "champagne";
export type PriceBandEst = "A" | "B" | "C";
export type City = "fukuoka" | "osaka" | "tokyo";
export type SortKey = "name" | "price" | "japan";
export type Band = 1 | 2 | 3 | 4;

export const CITIES: { id: City; label: string }[] = [
  { id: "fukuoka", label: "후쿠오카" },
  { id: "osaka", label: "오사카" },
  { id: "tokyo", label: "도쿄" },
];
/** 지금 사는 곳. 일본이면 도시, 한국 매장이면 korea, 한국 면세점이면 dutyfree */
export type Place = City | "korea" | "dutyfree";
export const isCity = (v: string | null | undefined): v is City => CITIES.some((c) => c.id === v);
/** 시세 드롭다운에 나오는 순서 */
export const PLACES: { id: Place; label: string; group: string }[] = [
  ...CITIES.map((c) => ({ id: c.id, label: `${c.label} 가격`, group: "일본 매장 (¥)" })),
  { id: "dutyfree", label: "면세점 가격", group: "한국 ($·₩)" },
  { id: "korea", label: "국내 가격", group: "한국 ($·₩)" },
];
/** 국내 판매가가 이만큼 모이기 전에는 "국내 가격" 메뉴를 숨긴다 (§8-⑫, 2026-12-29 사용자 결정) */
export const RETAIL_MENU_MIN = 50;
export const placesFor = (retailCount: number) => PLACES.filter((p) => p.id !== "korea" || retailCount >= RETAIL_MENU_MIN);
export const PLACE_COOKIE = "sadodae_place";
export const isPlace = (v: string | null | undefined): v is Place => v === "korea" || v === "dutyfree" || isCity(v);
export const cityLabel = (area: string) => CITIES.find((c) => c.id === area)?.label ?? (area === "online" ? "일본 온라인" : area);

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: "whisky", label: "위스키" },
  { id: "sake", label: "사케" },
  { id: "wine", label: "와인" },
];
export const BANDS: { id: Band; label: string }[] = [
  { id: 1, label: "10만 원 미만" },
  { id: 2, label: "10~20만 원" },
  { id: 3, label: "20~40만 원" },
  { id: 4, label: "40만 원 이상" },
];
export const SORTS: { id: SortKey; label: string }[] = [
  { id: "name", label: "가나다순" },
  { id: "price", label: "비싼 순" },
  { id: "japan", label: "일본 싼 순" },
];
export const SUBCATEGORY_LABEL: Record<Subcategory, string> = {
  japanese_whisky: "일본 위스키",
  scotch: "스카치",
  bourbon: "버번",
  sake: "사케",
  champagne: "샴페인",
};

export interface Domestic {
  krw: number; // 오늘 환율로 바꾼 국내 기준가 (30일 안 최저)
  sourceName: string;
  price: number;
  currency: string;
  observedOn: string;
  url: string | null;
  stores?: { count: number; min: number; max: number }; // 국내 판매가: 가운데 값을 낸 매장 수와 범위 (§8-⑪)
}

/** "매장 5곳 (7.9만 원~9.8만 원)". 한두 곳뿐이면 대표하기 어렵다는 뜻으로 "기준"을 붙인다 */
export function retailNote(s: NonNullable<Domestic["stores"]>): string {
  const range = s.min < s.max ? ` (${fmtKrwShort(s.min)}~${fmtKrwShort(s.max)})` : "";
  return `매장 ${s.count}곳${s.count <= 2 ? " 기준" : ""}${range}`;
}

/** 국내 가격의 이름. 면세점은 달러로, 일반 판매가는 원으로 적혀 있다 */
export const domesticLabel = (d: Pick<Domestic, "currency"> | null) => (d?.currency === "KRW" ? "국내 판매가" : "면세점가");

/** 판정 기준: 면세점가와 국내 판매가 중 싼 것 (§8-②) */
export function basisOf(i: { dutyFree: Domestic | null; retail: Domestic | null }): Domestic | null {
  if (!i.dutyFree || !i.retail) return i.dutyFree ?? i.retail;
  return i.retail.krw < i.dutyFree.krw ? i.retail : i.dutyFree;
}

export interface JapanBest {
  area?: string; // 어느 도시 가격인지
  status: "fair" | "not_fair" | "hold";
  savingsRate: number | null;
  storeName: string;
  priceYen: number;
  taxFreeYen: number;
  krw: number;
  observedOn: string;
  storeCount?: number; // 이 도시에서 가격이 확인된 매장 수
}

export interface ListItem {
  id: string;
  no: number | null; // 첫 100종의 번호
  category: Category;
  subcategory: Subcategory | null;
  brand: string;
  nameKo: string;
  nameJa: string | null;
  volumeMl: number;
  isLimited: boolean;
  priceBandEst: PriceBandEst | null;
  imageUrl: string | null;
  imageSource: string | null;
  multiBottle: boolean;
  domestic: Domestic | null; // 판정 기준 (아래 둘 중 싼 것)
  dutyFree: Domestic | null; // 면세점가
  retail: Domestic | null; // 국내 판매가
  retailPromo: { krw: number; observedOn: string } | null; // 최근 30일 행사가 (대표가에는 넣지 않음)
  domestic90d: { minKrw: number; maxKrw: number; days: number } | null;
  japan: JapanBest | null; // 고른 도시의 최저가 매장
  japanCities: City[]; // 일본 매장 가격이 있는 도시
}

// ── 관점 ①: 제안가와 매대 가격 확인 ─────────────────────────────

/** 국내 대비 20% 이상 싼 매대 가격 상한. 면세가 기준(§8-② ⓑ)이고, 매대는 보통 세금 포함이라 그 값도 함께. */
export function suggestedYen(domesticKrw: number, fxJpy: number): { taxFree: number; taxIncluded: number } {
  const taxFree = Math.floor((domesticKrw * (1 - FAIR_SAVINGS_RATE)) / fxJpy);
  return { taxFree, taxIncluded: Math.floor(taxFree * (1 + JP_CONSUMPTION_TAX)) };
}

export interface ShelfCheck {
  taxIncludedYen: number;
  taxFreeYen: number;
  krwTaxFree: number; // 면세 받을 때 원화
  krwWithTax: number; // 면세 못 받을 때 원화
  savingsTaxFree: number | null; // 국내 대비 (국내 가격 없으면 null)
  savingsWithTax: number | null;
  fairTaxFree: boolean; // 면세 받을 때 20% 이상
  fairWithTax: boolean;
}

/** 매대 가격(엔)을 국내 기준가와 비교. 세금 별도 가격이면 taxIncluded=false. */
export function checkShelfPrice(
  yen: number,
  taxIncluded: boolean,
  domesticKrw: number | null,
  fxJpy: number,
): ShelfCheck {
  const taxIncludedYen = taxIncluded ? yen : yen * (1 + JP_CONSUMPTION_TAX);
  const taxFreeYen = taxIncluded ? yen / (1 + JP_CONSUMPTION_TAX) : yen;
  const krwTaxFree = taxFreeYen * fxJpy;
  const krwWithTax = taxIncludedYen * fxJpy;
  const savings = (krw: number) => (domesticKrw && domesticKrw > 0 ? 1 - krw / domesticKrw : null);
  const savingsTaxFree = savings(krwTaxFree);
  const savingsWithTax = savings(krwWithTax);
  return {
    taxIncludedYen,
    taxFreeYen,
    krwTaxFree,
    krwWithTax,
    savingsTaxFree,
    savingsWithTax,
    // 제안가(suggestedYen)를 그대로 넣었을 때 부동소수 오차로 19.999…%가 되지 않게 작은 여유를 둔다
    fairTaxFree: savingsTaxFree != null && savingsTaxFree >= FAIR_SAVINGS_RATE - 1e-9,
    fairWithTax: savingsWithTax != null && savingsWithTax >= FAIR_SAVINGS_RATE - 1e-9,
  };
}

export interface KrwCheck {
  vsRetail: number | null; // 국내 판매가보다 얼마나 싼가 (비율, 비싸면 음수). 면세점가와는 비율로 비교하지 않는다
  vsJapan: number | null; // 일본 면세가보다 얼마나 싼가
}

/** 한국 매장이나 면세점에서 낼 돈(원)을 국내 판매가·일본 면세가와 비교 (spec §3-0). */
export function checkKrwPrice(krw: number, retailKrw: number | null, japanKrw: number | null): KrwCheck {
  const vs = (base: number | null) => (base && base > 0 ? 1 - krw / base : null);
  return { vsRetail: vs(retailKrw), vsJapan: vs(japanKrw) };
}

// ── 리스트: 가격대·정렬 ─────────────────────────────────

/** 국내 기준가(원화)로, 없으면 카탈로그 추정 가격대(A=10만 미만, B=10~20만, C=20~40만)로. 둘 다 없으면 null. */
export function priceBand(item: Pick<ListItem, "domestic" | "priceBandEst">): Band | null {
  const krw = item.domestic?.krw;
  if (krw != null) return krw < 100_000 ? 1 : krw < 200_000 ? 2 : krw < 400_000 ? 3 : 4;
  if (!item.priceBandEst) return null;
  return item.priceBandEst === "A" ? 1 : item.priceBandEst === "B" ? 2 : 3;
}

/** 가나다순 (가격순·일본 가격순에서 값이 같을 때). */
const byName = (a: ListItem, b: ListItem) => a.nameKo.localeCompare(b.nameKo, "ko", { numeric: true }) || a.volumeMl - b.volumeMl;

/** 국내나 일본 가격이 하나라도 있는 술. 가격이 없는 술은 목록에서 뺀다 (spec §3-0). */
export const hasPrice = (i: Pick<ListItem, "domestic" | "japanCities">) => i.domestic != null || i.japanCities.length > 0;

/** 일본에서 사면 국내보다 얼마나 싼가. 국내 판매가가 없으면 면세점가와 비교한다. 카드의 첫 비교 줄과 같은 값 (§8-⑫) */
export function japanSaving(i: Pick<ListItem, "japan" | "retail" | "dutyFree">): number | null {
  const base = i.retail ?? i.dutyFree;
  return i.japan && base ? 1 - i.japan.krw / base.krw : null;
}

/** 가격순·일본 싼 순. 카드에 보이는 가격·비교와 같은 값으로 줄 세운다. 가나다순은 src/web/ganada.ts의 groupByLetter가 맡는다. */
export function sortItems(items: ListItem[], sort: Exclude<SortKey, "name">, place: Place = "fukuoka"): ListItem[] {
  const shown = (i: ListItem) =>
    (place === "dutyfree" ? i.dutyFree?.krw : place === "korea" ? i.retail?.krw : (i.japan?.krw ?? (i.domestic && i.domestic.krw * (1 - FAIR_SAVINGS_RATE)))) ?? i.domestic?.krw ?? -1;
  // 일본 가격 있는 것 먼저(절약률 높은 순)
  const score = sort === "price" ? shown : (i: ListItem) => (i.japan ? (japanSaving(i) ?? -9) : -99);
  return [...items].sort((a, b) => score(b) - score(a) || byName(a, b));
}

export interface ListFilter {
  category: Category | null;
  band: Band | null;
  sort: SortKey;
}

/**
 * 목록에 보일 술. "전체"에는 와인을 넣지 않고 수만 알려 준다 — 와인은 브랜드가 많고 흩어져 있어
 * 위스키를 찾는 데 방해가 된다 (4.5단계 설계).
 */
export function filterItems(items: ListItem[], f: ListFilter): { shown: ListItem[]; hiddenWines: number } {
  const ok = items.filter((i) => hasPrice(i) && (!f.band || priceBand(i) === f.band));
  if (f.category) return { shown: ok.filter((i) => i.category === f.category), hiddenWines: 0 };
  const shown = ok.filter((i) => i.category !== "wine");
  return { shown, hiddenWines: ok.length - shown.length };
}

/** 추천: 국내·일본 가격이 모두 있고 그 도시에서 실제로 더 싼 술, 싼 비율 순. */
export function topDeals(items: ListItem[], n = 10): ListItem[] {
  return items
    .filter((i) => i.domestic && i.japan?.savingsRate != null && i.japan.savingsRate > 0)
    .sort((a, b) => b.japan!.savingsRate! - a.japan!.savingsRate! || byName(a, b))
    .slice(0, n);
}

/** 카드에 필요한 값만 (목록이 약 1,000종이라 브라우저로 보내는 양을 줄인다). */
export type CardItem = Pick<
  ListItem,
  "id" | "nameKo" | "nameJa" | "volumeMl" | "isLimited" | "imageUrl" | "multiBottle" | "dutyFree" | "retail" | "japan" | "japanCities"
>;
export function toCard(i: ListItem): CardItem {
  const { id, nameKo, nameJa, volumeMl, isLimited, imageUrl, multiBottle, japan, japanCities } = i;
  const slim = (d: Domestic | null) => d && { ...d, url: null };
  return { id, nameKo, nameJa, volumeMl, isLimited, imageUrl, multiBottle, dutyFree: slim(i.dutyFree), retail: slim(i.retail), japan, japanCities };
}

/** 카드에 크게 보일 가격 하나와 비교 줄(최대 두 줄). 출처·날짜·세금은 술 화면에서 보여 준다. */
export interface CardPrice {
  main: string | null; // 없으면 "모으는 중"
  note: string | null; // 가격 옆 작은 글씨
  lines: { text: string; good: boolean }[]; // good = 강조색
  fair: boolean; // 적정가 표시
}

const MIN_GAP_KRW = 1000; // 이보다 작은 차이는 "더 싸요"라고 하지 않는다

/** "보다 12% 저렴" / "과 비슷" */
const savingWord = (name: string, r: number) =>
  Math.round(r * 100) === 0 ? `${name}${josa(name)} 비슷` : r > 0 ? `${name}보다 ${fmtPct(r)} 저렴` : `${name}보다 ${fmtPct(-r)} 비쌈`;

/**
 * 고른 장소(일본 도시·면세점·국내)는 큰 가격만 바꾸고, 첫 비교 줄은 늘 국내 판매가와 견준다 (§8-⑫).
 * 국내 판매가가 없으면 할인율을 추정하지 않고, 다른 장소의 가격과 그 이름을 밝혀 견준다.
 */
export function cardPrice(i: Pick<CardItem, "dutyFree" | "retail" | "japan" | "japanCities">, place: Place, fxJpy: number | null): CardPrice {
  const j = i.japan;
  const wait = { text: "국내 판매가 모으는 중", good: false };
  const none: CardPrice = { main: null, note: null, lines: [], fair: false };

  if (isCity(place)) {
    if (j) {
      const saving = japanSaving(i);
      const lines = saving == null ? [wait] : [{ text: `면세 받으면 ${savingWord(i.retail ? "국내" : "면세점", saving)}`, good: saving > 0 }];
      if (i.retail && i.dutyFree && j.krw - i.dutyFree.krw >= MIN_GAP_KRW) lines.push({ text: `면세점이 ${fmtKrwShort(j.krw - i.dutyFree.krw)} 더 싸요`, good: false });
      const many = (j.storeCount ?? 0) >= 2;
      return { main: fmtYen(j.priceYen), note: many ? `확인된 ${j.storeCount}곳 중 제일 싼 ${j.storeName}` : `${cityLabel(place)} 최근가`, lines, fair: j.status === "fair" };
    }
    const basis = basisOf(i);
    if (basis && fxJpy) {
      return { ...none, main: fmtYen(suggestedYen(basis.krw, fxJpy).taxIncluded), note: "이하면 추천", lines: [{ text: `${domesticLabel(basis)} ${fmtKrwShort(basis.krw)}`, good: false }] };
    }
    const others = i.japanCities.filter((c) => c !== place);
    return { ...none, lines: others.length > 0 ? [{ text: `${others.map(cityLabel).join("·")}에는 가격이 있어요`, good: false }] : [] };
  }

  if (place === "dutyfree") {
    const own = i.dutyFree;
    if (!own) return { ...none, lines: i.retail ? [{ text: `참고: 국내 판매가 ${fmtKrwShort(i.retail.krw)}`, good: false }] : [] };
    const base = i.retail ? { name: "국내", krw: i.retail.krw } : j ? { name: "일본", krw: j.krw } : null;
    const saving = base && 1 - own.krw / base.krw;
    const lines = base && saving != null ? [{ text: savingWord(base.name, saving), good: saving > 0 }] : [wait];
    if (i.retail && j && own.krw - j.krw >= MIN_GAP_KRW) lines.push({ text: `일본이 ${fmtKrwShort(own.krw - j.krw)} 더 싸요`, good: false });
    return { ...none, main: fmtKrwShort(own.krw), note: own.currency === "KRW" ? null : fmtSourcePrice(own.price, own.currency), lines };
  }

  if (!i.retail) return { ...none, lines: i.dutyFree ? [{ text: `참고: 면세점가 ${fmtKrwShort(i.dutyFree.krw)}`, good: false }] : [] };
  const own = i.retail;
  const cheaper = [i.dutyFree && { name: "면세점", krw: i.dutyFree.krw }, j && { name: "일본", krw: j.krw }]
    .filter((x) => x != null)
    .filter((x) => own.krw - x.krw >= MIN_GAP_KRW)
    .sort((a, b) => a.krw - b.krw)[0];
  return {
    ...none,
    main: fmtKrwShort(own.krw),
    lines: [
      ...(own.stores ? [{ text: retailNote(own.stores), good: false }] : []),
      ...(cheaper ? [{ text: `${cheaper.name}에서는 ${fmtKrwShort(cheaper.krw)}`, good: false }] : []),
    ],
  };
}
/** 받침이 있으면 "과", 없으면 "와" */
const josa = (name: string) => ((name.charCodeAt(name.length - 1) - 0xac00) % 28 === 0 ? "와" : "과");

export function parseFilter(q: { c?: string; band?: string; sort?: string }): ListFilter {
  const category = CATEGORIES.some((c) => c.id === q.c) ? (q.c as Category) : null;
  const band = BANDS.find((b) => String(b.id) === q.band)?.id ?? null;
  const sort = SORTS.some((s) => s.id === q.sort) ? (q.sort as SortKey) : "name";
  return { category, band, sort };
}

// ── 표기 ──────────────────────────────────────────────────

export const fmtKrw = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;
/** 9.7만 원처럼 짧게 (1만 원 미만은 그대로). */
export function fmtKrwShort(n: number): string {
  if (n < 10_000) return fmtKrw(n);
  const man = n / 10_000;
  return `${man >= 100 ? Math.round(man).toLocaleString("ko-KR") : man.toFixed(1).replace(/\.0$/, "")}만 원`;
}
export const fmtYen = (n: number) => `¥${Math.round(n).toLocaleString("ja-JP")}`;
export const fmtUsd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const fmtPct = (r: number) => `${Math.round(r * 100)}%`;

export function daysAgo(date: string, today: string): string {
  const d = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000);
  return d <= 0 ? "오늘" : d === 1 ? "어제" : `${d}일 전`;
}

/** 국내 기준가의 원래 표기: "$72.2" 또는 "150,000원". */
export function fmtSourcePrice(price: number, currency: string): string {
  return currency === "USD" ? fmtUsd(price) : currency === "JPY" ? fmtYen(price) : fmtKrw(price);
}

/** 원화 변화를 가게 몫과 환율 몫으로 나눈 문장. */
export function trendSentence(t: { spanDays: number; shopKrw: number; fxKrw: number }): string {
  const sign = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(Math.round(n)).toLocaleString("ko-KR")}원`;
  return `${t.spanDays}일 전보다 ${sign(t.shopKrw + t.fxKrw)} = 가게 가격 ${sign(t.shopKrw)} + 환율 ${sign(t.fxKrw)}`;
}

// ── 그래프 ────────────────────────────────────────────────

export interface Point {
  date: string;
  value: number;
}

/** SVG polyline 좌표. 날짜는 실제 간격대로, 값은 min~max를 높이에 맞춘다. */
export function chartPoints(points: Point[], width: number, height: number, pad = 4): string {
  if (points.length === 0) return "";
  const t = points.map((p) => Date.parse(`${p.date}T00:00:00Z`));
  const t0 = Math.min(...t);
  const t1 = Math.max(...t);
  const v0 = Math.min(...points.map((p) => p.value));
  const v1 = Math.max(...points.map((p) => p.value));
  return points
    .map((p, i) => {
      const x = t1 === t0 ? width / 2 : pad + ((t[i] - t0) / (t1 - t0)) * (width - pad * 2);
      const y = v1 === v0 ? height / 2 : pad + (1 - (p.value - v0) / (v1 - v0)) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}
