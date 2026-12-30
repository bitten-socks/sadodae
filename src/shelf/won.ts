// 국내 매장 사진 (4.6단계 2번): 원화 가격표에서 읽을 것과 판정·보내기 규칙. 순수 함수라 화면·서버·실측이 같이 쓴다.
// 일본 사진과 다른 점: 가격은 늘 세금 포함, 정상가와 행사가가 한 표에 함께 있고, 행사 마감일이 적혀 있다.
import { cleanText, compact } from "../catalog/normalize";
import { checkKrwPrice, type ListItem } from "../web/pricing";
import type { ReadLabel } from "./confirmLines";
import { MAX_CHOICES, type Identified, type KnownProduct, type LabelRead } from "./identify";

/** 가격표 하나에서 읽은 것 */
export interface WonItem {
  name_tag: string; // 가격표에 적힌 그대로
  name_en: string;
  name_ko: string; // 한국에서 부르는 이름
  category: "whisky" | "sake" | "wine" | "other";
  age_years: number | null;
  volume_ml: number | null;
  price: number | null; // 지금 한 병을 살 때 내는 값
  regular_price: number | null; // 행사 중일 때 적힌 정상가
  promo: boolean;
  promo_end: string | null; // 적힌 만큼만: 2026-12-27, 12-27, 27
  confidence: "high" | "medium" | "low";
  note: string;
}

export const WON_MIN = 1000;
export const WON_MAX = 100_000_000;
export const inWonRange = (n: number) => Number.isInteger(n) && n >= WON_MIN && n < WON_MAX;
export function parseWon(raw: string): number | null {
  const n = Number(raw.normalize("NFKC").replace(/[^\d]/g, ""));
  return inWonRange(n) ? n : null;
}

const DAY = 86_400_000;
const iso = (y: number, m: number, d: number): string | null => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
};
/** 표에 적힌 마감일 → 날짜. 연도가 없으면 오늘과 가장 가까운 해, 일만 있으면 이번 달과 다음 달 중 가까운 날(월말에 찍은 "3일까지"는 다음 달). 오늘과 너무 멀면 잘못 읽은 것으로 본다 */
export function promoUntil(text: string | null, today: string): string | null {
  const p = (text ?? "").match(/\d+/g)?.map(Number) ?? [];
  const now = Date.parse(today);
  const [y, m] = today.split("-").map(Number) as [number, number];
  const far = (d: string) => Math.abs(Date.parse(d) - now);
  let out: string | null = null;
  if (p.length === 3) out = iso(p[0]! < 100 ? 2000 + p[0]! : p[0]!, p[1]!, p[2]!);
  else if (p.length === 2) out = [y - 1, y, y + 1].flatMap((year) => iso(year, p[0]!, p[1]!) ?? []).sort((a, b) => far(a) - far(b))[0] ?? null;
  else if (p.length === 1) out = [iso(y, m, p[0]!), m === 12 ? iso(y + 1, 1, p[0]!) : iso(y, m + 1, p[0]!)].flatMap((d) => d ?? []).sort((a, b) => far(a) - far(b))[0] ?? null;
  return out && far(out) <= 180 * DAY ? out : null;
}

const spell = (s: string) => s.replace(/아이리쉬/g, "아이리시").replace(/[세쎄]리(?=\s*캐스크)/g, "셰리").replace(/피니쉬/g, "피니시");
const bigrams = (s: string) => new Set([...s].slice(0, -1).map((c, i) => c + s[i + 1]));
function overlap(a: string, b: string): number {
  const [x, y] = [bigrams(a), bigrams(b)];
  return (2 * [...x].filter((g) => y.has(g)).length) / (x.size + y.size || 1);
}
/** "제임슨 아이리시 위스키"처럼 종류만 적힌 이름은 그 말을 빼고도 견준다 */
const plain = (s: string) => s.replace(/아이리시|위스키|싱글몰트|블렌디드|스카치|버번/g, "");
/** 표의 용량이 700을 750으로 잘못 적힌 경우가 있다. 후보로만 낸다 */
const near = (a: number, b: number) => a === b || (Math.min(a, b) === 700 && Math.max(a, b) === 750);

/**
 * 국내 가격표에서 술 찾기. 하나로 정하는 것은 일본과 같은 규칙(identify.ts)에 맡기고,
 * 못 정하면 표에 적힌 글자만으로 찾은 술과 같은 브랜드·연수의 비슷한 술을 후보로 낸다. 작은 가게의 표에는 용량이 없고 이름도 줄여 적는다.
 */
export function createWonIdentifier(identify: (read: LabelRead) => Identified, known: KnownProduct[]) {
  const names = known.map((p) => {
    const ko = spell(cleanText(p.names[0] ?? ""));
    return { p, head: compact(ko.split(" ")[0] ?? ""), text: compact(ko) };
  });
  return (i: WonItem): Identified => {
    if (i.category === "other") return { kind: "unknown" };
    const base = { name_ja: "", name_en: i.name_en, category: i.category, age_years: i.age_years, volume_ml: i.volume_ml };
    const full = identify({ ...base, name_ko: spell(i.name_ko || i.name_tag) });
    if (full.kind === "match") return full;
    const tag = /[가-힣]/.test(i.name_tag) ? identify({ ...base, name_en: "", name_ko: spell(i.name_tag) }) : null;
    const text = compact(spell(cleanText(i.name_ko || i.name_tag)));
    const similar = names
      .filter(({ p, head }) => p.category === i.category && head.length >= 2 && text.startsWith(head) && (p.ageYears ?? null) === i.age_years && (i.volume_ml == null ? p.volumeMl >= 500 : near(p.volumeMl, i.volume_ml)))
      .map(({ p, text: t }) => ({ id: p.id, score: Math.max(overlap(text, t), overlap(plain(text), plain(t))) }))
      .filter((x) => x.score >= 0.35)
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    const ids = [...(tag?.kind === "match" ? [tag.id] : []), ...(full.kind === "choose" ? full.ids : []), ...(tag?.kind === "choose" ? tag.ids : []), ...similar.map((x) => x.id)];
    return ids.length ? { kind: "choose", ids: [...new Set(ids)].slice(0, MAX_CHOICES) } : { kind: "unknown" };
  };
}

/** 접수 기록(shelf_submissions.items)에 남기는 한 줄 */
export interface WonStored {
  productId: string | null;
  krw: number | null;
  regularKrw: number | null;
  promo: boolean;
  promoUntil: string | null;
  choices?: string[];
  read?: ReadLabel;
}

export interface WonProduct {
  productId: string;
  nameKo: string;
  volumeMl: number;
  retailKrw: number | null;
  retailStores: number;
  dutyFreeKrw: number | null;
  japanKrw: number | null;
}

export interface WonLine {
  index: number;
  product: WonProduct | null;
  choices: WonProduct[];
  readName: string;
  labelText: string;
  readVolumeMl: number | null;
  krw: number | null;
  regularKrw: number | null;
  promo: boolean;
  promoUntil: string | null;
  confirmReason: string | null; // 사용자에게 한 번 물어야 할 이유
}

export type WonStatus = "cheaper" | "same" | "dearer" | "no_retail" | "no_price" | "choose" | "unlisted";
export function wonStatus(krw: number | null, product: Pick<WonProduct, "retailKrw"> | null, choosing: boolean): { status: WonStatus; vsRetail: number | null } {
  if (!product) return { status: choosing ? "choose" : "unlisted", vsRetail: null };
  if (krw == null) return { status: "no_price", vsRetail: null };
  const { vsRetail } = checkKrwPrice(krw, product.retailKrw, null);
  if (vsRetail == null) return { status: "no_retail", vsRetail };
  const pct = Math.round(vsRetail * 100);
  return { status: pct > 0 ? "cheaper" : pct < 0 ? "dearer" : "same", vsRetail };
}

const toProduct = (p: ListItem): WonProduct => ({
  productId: p.id,
  nameKo: p.nameKo,
  volumeMl: p.volumeMl,
  retailKrw: p.retail?.krw ?? null,
  retailStores: p.retail?.stores?.count ?? 0,
  dutyFreeKrw: p.dutyFree?.krw ?? null,
  japanKrw: p.japan?.krw ?? null,
});

/** 아는 가격과 너무 다르면 물어볼 말. 100ml당 단가나 할인액을 가격으로 읽으면 여기서 걸린다. 후보에서 술을 고른 뒤에도 화면이 다시 본다 */
export function farReason(krw: number | null, product: Pick<WonProduct, "retailKrw" | "dutyFreeKrw"> | null): string | null {
  const known = product?.retailKrw ?? product?.dutyFreeKrw;
  return krw != null && known && (krw < known * 0.4 || krw > known * 2.5) ? "지금까지 확인된 가격과 많이 달라요. 가격표를 확인해 주세요" : null;
}

function reasonOf(it: WonItem, krw: number | null, product: WonProduct | null): string | null {
  if (krw == null) return "가격을 읽지 못했어요";
  const far = farReason(krw, product);
  if (far) return far;
  return it.confidence === "low" ? "글씨가 흐리거나, 어느 병의 가격표인지 확실하지 않아요" : null;
}

const ORDER: Record<WonStatus, number> = { cheaper: 0, same: 1, dearer: 2, choose: 3, no_retail: 4, no_price: 5, unlisted: 6 };

/** 인식 결과 → 화면 줄과 기록할 줄(같은 순서). 위스키·사케·와인이 아닌 줄은 버리고, 같은 술·같은 가격은 한 줄로 */
export function buildWonLines(labels: { item: WonItem; found: Identified }[], byId: Map<string, ListItem>, today: string): { lines: WonLine[]; items: WonStored[]; count: number; pricedCount: number } {
  const rows = new Map<string, { line: Omit<WonLine, "index">; stored: WonStored; drink: string; rank: number; vs: number }>();
  const ordered = [...labels].sort((a, b) => Number(a.item.volume_ml == null) - Number(b.item.volume_ml == null));
  const seen = new Set<string>(); // 용량 없이 한 번 더 읽은 같은 이름·가격
  for (const { item: it, found } of ordered) {
    const labelText = (it.name_tag || it.name_ko || it.name_en).trim();
    if (it.category === "other" || !labelText) continue;
    const hit = found.kind === "match" ? byId.get(found.id) : undefined;
    const product = hit ? toProduct(hit) : null;
    const choices = found.kind === "choose" ? found.ids.flatMap((id) => byId.get(id) ?? []).map(toProduct) : [];
    const krw = it.price != null && inWonRange(it.price) ? it.price : null;
    const regularKrw = krw != null && it.regular_price != null && inWonRange(it.regular_price) && it.regular_price > krw ? it.regular_price : null;
    const promo = it.promo || regularKrw != null;
    const until = promo ? promoUntil(it.promo_end, today) : null;
    const name = compact(cleanText(it.name_ko || labelText));
    const drink = product?.productId ?? `?${name}|${it.volume_ml ?? ""}`;
    const key = `${drink}:${krw ?? "-"}`;
    const loose = `${name}:${krw ?? "-"}`;
    if (rows.has(key) || (!product && it.volume_ml == null && seen.has(loose))) continue;
    seen.add(loose);
    const s = wonStatus(krw, product, choices.length > 0);
    rows.set(key, {
      drink,
      rank: ORDER[s.status],
      vs: s.vsRetail ?? 0,
      line: { product, choices, readName: it.name_ko.trim() || labelText, labelText, readVolumeMl: it.volume_ml, krw, regularKrw, promo, promoUntil: until, confirmReason: reasonOf(it, krw, product) },
      stored: {
        productId: product?.productId ?? null,
        krw,
        regularKrw,
        promo,
        promoUntil: until,
        ...(product
          ? {}
          : {
              choices: choices.map((c) => c.productId),
              read: { label: labelText, nameKo: it.name_ko.trim(), nameEn: it.name_en.trim(), category: it.category, volumeMl: it.volume_ml, ageYears: it.age_years },
            }),
      },
    });
  }
  const sorted = [...rows.values()].sort((a, b) => a.rank - b.rank || b.vs - a.vs || a.line.readName.localeCompare(b.line.readName, "ko"));
  return {
    lines: sorted.map((r, index) => ({ ...r.line, index })),
    items: sorted.map((r) => r.stored),
    count: new Set(sorted.map((r) => r.drink)).size,
    pricedCount: new Set(sorted.filter((r) => r.line.krw != null).map((r) => r.drink)).size,
  };
}

export interface WonConfirm {
  index: number;
  productId: string | null; // null = 목록에 없는 술
  krw: number;
  userEdited: boolean;
}
interface WonPrice {
  krw: number;
  regularKrw: number | null;
  promo: boolean;
  promoUntil: string | null;
}
export interface CheckedWon {
  prices: (WonPrice & { productId: string })[];
  candidates: (WonPrice & { read: ReadLabel })[];
}

/** 그 사진에서 읽은 줄만 받는다 (일본의 checkConfirmLines와 비슷한 규칙). 하나라도 어긋나면 null.
 * 고친 가격은 원래 읽은 값과 크게 달라도 받는다: 단가를 읽은 것을 고치면 몇 배가 되고, 운영자가 확인한 뒤에야 반영된다 */
export function checkWonLines(items: WonStored[], lines: WonConfirm[]): CheckedWon | null {
  const prices = new Map<string, CheckedWon["prices"][number]>();
  const candidates: CheckedWon["candidates"] = [];
  const used = new Set<number>();
  for (const l of lines) {
    const item = items[l.index];
    if (!item || used.has(l.index) || !inWonRange(l.krw)) return null;
    used.add(l.index);
    if (!l.userEdited && item.krw !== l.krw) return null;
    const price: WonPrice = { krw: l.krw, regularKrw: item.regularKrw != null && item.regularKrw > l.krw ? item.regularKrw : null, promo: item.promo, promoUntil: item.promoUntil };
    if (l.productId == null) {
      if (item.productId != null || !item.read) return null;
      candidates.push({ ...price, read: item.read });
      continue;
    }
    if (item.productId != null ? item.productId !== l.productId : !item.choices?.includes(l.productId)) return null;
    const prev = prices.get(l.productId);
    if (!prev || l.krw < prev.krw) prices.set(l.productId, { ...price, productId: l.productId });
  }
  return { prices: [...prices.values()], candidates };
}

/** 가격표 하나 → 저장할 가격. 행사가와 정상가는 각각 하나의 시세다 (spec §8-⑪, 2026-12-29) */
export const wonRows = (p: WonPrice): { krw: number; promo: boolean; promoUntil: string | null }[] => [
  { krw: p.krw, promo: p.promo, promoUntil: p.promoUntil },
  ...(p.regularKrw != null ? [{ krw: p.regularKrw, promo: false, promoUntil: null }] : []),
];
