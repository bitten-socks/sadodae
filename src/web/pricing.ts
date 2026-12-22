// 3단계 화면용 순수 계산 (spec §3, §8-②). 서버·클라이언트 어디서나 쓴다(DB·브라우저 API 없음).
//
// 관점 ① 국내에서 사면 얼마이고, 매대 가격은 그보다 얼마나 싼가 — 초기 중심 (2026-12-21 사용자 결정)
// 관점 ② 일본 다른 매장보다 싼가 — 일본 가격이 등록된 제품만 (fair_prices)
import { FAIR_SAVINGS_RATE, JP_CONSUMPTION_TAX } from "../pricing/fair";

export type Category = "whisky" | "sake" | "wine";
export type Subcategory = "japanese_whisky" | "scotch" | "bourbon" | "sake" | "champagne";
export type PriceBandEst = "A" | "B" | "C";
export type City = "fukuoka" | "osaka" | "tokyo";
export type SortKey = "brand" | "price" | "japan";
export type Band = 1 | 2 | 3;

export const CITIES: { id: City; label: string }[] = [
  { id: "fukuoka", label: "후쿠오카" },
  { id: "osaka", label: "오사카" },
  { id: "tokyo", label: "도쿄" },
];
export const CATEGORIES: { id: Category; label: string }[] = [
  { id: "whisky", label: "위스키" },
  { id: "sake", label: "사케" },
  { id: "wine", label: "와인" },
];
export const BANDS: { id: Band; label: string }[] = [
  { id: 1, label: "10만↓" },
  { id: 2, label: "10~20만" },
  { id: 3, label: "20~40만" },
];
export const SORTS: { id: SortKey; label: string }[] = [
  { id: "brand", label: "품목·브랜드" },
  { id: "price", label: "국내 가격순" },
  { id: "japan", label: "일본 가격 있는 순" },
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
}

export interface JapanBest {
  status: "fair" | "not_fair" | "hold";
  savingsRate: number | null;
  storeName: string;
  priceYen: number;
  taxFreeYen: number;
  krw: number;
  observedOn: string;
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
  domestic: Domestic | null;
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

// ── 리스트: 가격대·정렬·섹션 ─────────────────────────────────

/** 국내 기준가(원화)로, 없으면 카탈로그 추정 가격대(A=10만 미만, B=10~20만, C=20~40만)로. 둘 다 없으면 null. */
export function priceBand(item: Pick<ListItem, "domestic" | "priceBandEst">): Band | null {
  const krw = item.domestic?.krw;
  if (krw != null) return krw < 100_000 ? 1 : krw < 200_000 ? 2 : 3;
  if (!item.priceBandEst) return null;
  return item.priceBandEst === "A" ? 1 : item.priceBandEst === "B" ? 2 : 3;
}

const CATEGORY_ORDER: Category[] = ["whisky", "sake", "wine"];
const SUBCATEGORY_ORDER: Subcategory[] = ["japanese_whisky", "scotch", "bourbon", "sake", "champagne"];

const subOrder = (i: ListItem) => (i.subcategory ? SUBCATEGORY_ORDER.indexOf(i.subcategory) : SUBCATEGORY_ORDER.length);

function byBrand(a: ListItem, b: ListItem): number {
  return (
    CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) ||
    subOrder(a) - subOrder(b) ||
    a.brand.localeCompare(b.brand, "en") ||
    (a.no ?? Infinity) - (b.no ?? Infinity) ||
    a.nameKo.localeCompare(b.nameKo, "ko", { numeric: true })
  );
}

export function sortItems(items: ListItem[], sort: SortKey): ListItem[] {
  const list = [...items];
  if (sort === "price") {
    list.sort((a, b) => (b.domestic?.krw ?? -1) - (a.domestic?.krw ?? -1) || byBrand(a, b));
  } else if (sort === "japan") {
    // 일본 가격 있는 것 먼저(절약률 높은 순), 나머지는 품목·브랜드 순
    const score = (i: ListItem) => (i.japan ? (i.japan.savingsRate ?? -9) : -99);
    list.sort((a, b) => score(b) - score(a) || byBrand(a, b));
  } else {
    list.sort(byBrand);
  }
  return list;
}

export interface ListFilter {
  category: Category | null;
  band: Band | null;
  sort: SortKey;
}

/** 필터를 적용하고, 국내 가격이 있는 제품과 "국내 가격 확인 중"으로 나눈다. */
export function buildSections(items: ListItem[], f: ListFilter): { priced: ListItem[]; pending: ListItem[] } {
  const filtered = items.filter(
    (i) => (!f.category || i.category === f.category) && (!f.band || priceBand(i) === f.band),
  );
  const sorted = sortItems(filtered, f.sort);
  return { priced: sorted.filter((i) => i.domestic), pending: sorted.filter((i) => !i.domestic) };
}

export function parseFilter(q: { c?: string; band?: string; sort?: string; city?: string }): ListFilter & { city: City } {
  const category = CATEGORIES.some((c) => c.id === q.c) ? (q.c as Category) : null;
  const bandNum = Number(q.band);
  const band = bandNum === 1 || bandNum === 2 || bandNum === 3 ? (bandNum as Band) : null;
  const sort = SORTS.some((s) => s.id === q.sort) ? (q.sort as SortKey) : "brand";
  const city = CITIES.some((c) => c.id === q.city) ? (q.city as City) : "fukuoka";
  return { category, band, sort, city };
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
