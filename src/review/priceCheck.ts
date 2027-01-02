// 운영자용 가격 확인표의 데이터와 "이상한 가격" 규칙. DB 없이 동작하는 순수 함수 (scripts/price-check.ts가 쓴다).
// 시내·한국 가격은 사이트와 같은 계산(computeFairPrices)을 그대로 쓴다. 표와 사이트의 값이 달라지지 않게.
import { AIRPORTS, AIRPORT_SOURCES, isAirportSource } from "../pricing/airport";
import { computeFairPrices, createFxLookup, daysBetween, FRESH_DAYS, HISTORY_DAYS, JP_FRESH_DAYS, taxFreeYen, type City, type FxRow, type Offer } from "../pricing/fair";

/** 이 배수 이상 벌어지면 확인할 가격으로 올린다 */
export const AIRPORT_HIGH = 1.6; // 공항 ÷ 가까운 도시 최저가
export const AIRPORT_LOW = 0.9; // 공항이 시내보다 10% 넘게 싸면 드문 일이다
export const CITY_SPREAD = 1.8; // 같은 도시 매장끼리 최고 ÷ 최저
export const KOREA_SPREAD = 2.5; // 한국 기준가와 일본 시내 최저가의 차이 (어느 쪽이 비싸든)
export const JUMP = 0.3; // 같은 상품의 값이 바뀐 폭
export const JUMP_DAYS = 7; // 매일 수집하는 가격은 최근 일주일 안에 바뀐 것만
export const OLD_DAYS = 30; // 직접 조사한 가격이 이보다 오래됨

export type CheckOffer = Offer & { id: number; rawName: string; listPrice: number | null };
export interface CheckProduct {
  id: string;
  name: string;
  nameJa: string | null;
  category: string;
  volumeMl: number;
}

export const COLUMNS = [
  { id: "fukuoka", label: "후쿠오카 시내" },
  { id: "osaka", label: "오사카 시내" },
  { id: "tokyo", label: "도쿄 시내" },
  { id: "dutyfree", label: "한국 면세점" },
  { id: "retail", label: "국내 판매가" },
  ...AIRPORT_SOURCES.map((id) => ({ id, label: AIRPORTS[id].label })),
  { id: "online", label: "일본 온라인" },
] as const;
export type ColumnId = (typeof COLUMNS)[number]["id"];

export interface CheckPrice {
  id: number; // prices.id. 틀린 가격을 알려 줄 때 쓴다
  /** 확인 기록의 열쇠. 값이 바뀌면 열쇠도 바뀌어 다시 확인 대상이 된다 */
  key: string;
  column: ColumnId;
  place: string;
  rawName: string;
  sku: string;
  price: number;
  currency: string;
  listPrice: number | null;
  /** 일본 가격을 면세가로 바꾼 값. 이미 면세가면 그대로 */
  taxFree: number | null;
  krw: number;
  date: string;
  promo: boolean;
  url: string | null;
  prev: { price: number; date: string } | null;
  used: boolean; // false = 기간이 지나 사이트에 쓰지 않음
}
export type FlagKind = "airport" | "city" | "korea" | "jump" | "old";
export interface Flag {
  kind: FlagKind;
  text: string;
  keys: string[]; // 이 가격들을 모두 확인하면 표시가 사라진다
  score: number; // 클수록 위
}
export interface CheckRow extends CheckProduct {
  cells: Partial<Record<ColumnId, number>>; // 원화
  prices: CheckPrice[];
  flags: Flag[];
}

const times = (n: number) => `${n.toFixed(1)}배`;
const CITY_LABEL: Record<City, string> = { fukuoka: "후쿠오카", osaka: "오사카", tokyo: "도쿄" };

function columnOf(o: Offer): ColumnId {
  if (isAirportSource(o.sourceId)) return o.sourceId;
  if (o.currency === "USD") return "dutyfree";
  if (o.currency === "KRW") return "retail";
  return o.city ?? "online";
}

export function buildPriceCheck(input: { asOf: string; products: CheckProduct[]; offers: CheckOffer[]; fx: FxRow[] }) {
  const { asOf, products } = input;
  const offers = input.offers.filter((o) => o.date <= asOf);
  const fair = computeFairPrices({ asOf, productIds: products.map((p) => p.id), offers, fx: input.fx });
  const fxAt = createFxLookup(input.fx);

  // 매일 수집하는 출처는 가장 최근 수집일에 있는 상품만 (사이트와 같은 규칙)
  const latestDaily = new Map<string, string>();
  for (const o of offers) if (o.daily && o.date > (latestDaily.get(o.sourceId) ?? "")) latestDaily.set(o.sourceId, o.date);

  const histories = new Map<string, Map<string, CheckOffer[]>>();
  for (const o of offers) {
    const byKey = histories.get(o.productId) ?? new Map<string, CheckOffer[]>();
    histories.set(o.productId, byKey);
    const k = `${o.sourceId}|${o.storeId ?? ""}|${o.sku}|${o.promo ? "행사" : ""}`;
    const list = byKey.get(k) ?? [];
    byKey.set(k, list);
    list.push(o);
  }
  const areasOf = new Map<string, typeof fair.areas>();
  for (const a of fair.areas) {
    const list = areasOf.get(a.productId) ?? [];
    list.push(a);
    areasOf.set(a.productId, list);
  }

  const rows: CheckRow[] = products.map((p) => {
    const flags: Flag[] = [];
    const prices: CheckPrice[] = [];
    for (const [k, list] of histories.get(p.id) ?? []) {
      list.sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
      const o = list[list.length - 1];
      if (o.daily && o.date !== latestDaily.get(o.sourceId)) continue; // 사이트에서 내려간 상품
      const age = daysBetween(o.date, asOf);
      const limit = o.daily ? FRESH_DAYS : o.currency === "JPY" ? JP_FRESH_DAYS : HISTORY_DAYS;
      // 지금 값으로 바뀌기 바로 전의 값과, 지금 값이 처음 보인 날
      let i = list.length - 1;
      while (i > 0 && list[i - 1].price === o.price) i--;
      const before = i > 0 ? list[i - 1] : null;
      const taxFree = o.currency === "JPY" ? taxFreeYen(o.price, o.taxIncluded) : null;
      const price: CheckPrice = {
        id: o.id,
        key: `${k}|${o.price}`,
        column: columnOf(o),
        place: isAirportSource(o.sourceId) ? `${AIRPORTS[o.sourceId].label} 면세점` : (o.storeName ?? o.sourceName),
        rawName: o.rawName,
        sku: o.sku,
        price: o.price,
        currency: o.currency,
        listPrice: o.listPrice,
        taxFree: taxFree == null ? null : Math.round(taxFree),
        krw: Math.round((taxFree ?? o.price) * fxAt(o.currency, asOf)!),
        date: o.date,
        promo: o.promo ?? false,
        url: o.url,
        prev: before && { price: before.price, date: before.date },
        used: age <= limit,
      };
      prices.push(price);
      if (!price.used) continue;
      if (before && (!o.daily || daysBetween(list[i].date, asOf) <= JUMP_DAYS)) {
        const change = o.price / before.price - 1;
        if (Math.abs(change) >= JUMP) {
          flags.push({ kind: "jump", text: `${price.place} 값이 ${Math.round(Math.abs(change) * 100)}% ${change > 0 ? "오름" : "내림"}`, keys: [price.key], score: 2 + Math.abs(change) });
        }
      }
      if (!o.daily && age > OLD_DAYS) flags.push({ kind: "old", text: `${price.place} ${age}일 전 확인`, keys: [price.key], score: age / 1000 });
    }
    prices.sort((a, b) => Number(b.used) - Number(a.used) || a.krw - b.krw);

    const used = prices.filter((x) => x.used);
    const inColumn = (c: ColumnId) => used.filter((x) => x.column === c); // 싼 순
    const areas = areasOf.get(p.id) ?? [];
    const cells: CheckRow["cells"] = {};
    for (const a of areas) if (a.area !== "all" && a.best) cells[a.area] = Math.round(a.best.krw);
    const all = areas.find((a) => a.area === "all");
    if (all?.dutyFree) cells.dutyfree = Math.round(all.dutyFree.krw);
    if (all?.retail) cells.retail = Math.round(all.retail.krw);
    for (const id of AIRPORT_SOURCES) {
      const cheapest = inColumn(id)[0];
      if (!cheapest) continue;
      cells[id] = cheapest.krw;
      const city = cells[AIRPORTS[id].city];
      if (!city) continue;
      const r = cheapest.krw / city;
      if (r >= AIRPORT_HIGH || r <= AIRPORT_LOW) {
        flags.push({
          kind: "airport",
          text: r > 1 ? `${AIRPORTS[id].label}이 ${AIRPORTS[id].cityLabel} 시내의 ${times(r)}` : `${AIRPORTS[id].label}이 ${AIRPORTS[id].cityLabel} 시내보다 ${Math.round((1 - r) * 100)}% 쌈`,
          keys: [cheapest.key, inColumn(AIRPORTS[id].city)[0].key],
          score: Math.max(r, 1 / r),
        });
      }
    }
    for (const city of Object.keys(CITY_LABEL) as City[]) {
      const list = inColumn(city);
      if (list.length < 2) continue;
      const low = list[0];
      const high = list[list.length - 1];
      const r = high.krw / low.krw;
      if (r >= CITY_SPREAD) flags.push({ kind: "city", text: `${CITY_LABEL[city]} 매장끼리 ${times(r)} 차이`, keys: [low.key, high.key], score: r + 1 });
    }
    const korea = all?.domestic;
    const japan = used.filter((x) => x.column in CITY_LABEL)[0];
    if (korea && japan) {
      const r = korea.krw / japan.krw;
      if (r >= KOREA_SPREAD || r <= 1 / KOREA_SPREAD) {
        const base = inColumn(korea.currency === "USD" ? "dutyfree" : "retail");
        flags.push({
          kind: "korea",
          text: r > 1 ? `한국이 일본 시내의 ${times(r)}` : `일본 시내가 한국의 ${times(1 / r)}`,
          keys: [japan.key, ...base.map((x) => x.key)],
          score: Math.max(r, 1 / r),
        });
      }
    }
    flags.sort((a, b) => b.score - a.score);
    return { ...p, cells, prices, flags };
  });

  return { asOf, fxJpy: fair.fxJpy, fxUsd: fair.fxUsd, columns: COLUMNS.filter((c) => rows.some((r) => r.cells[c.id] != null)), rows };
}
export type PriceCheck = ReturnType<typeof buildPriceCheck>;
