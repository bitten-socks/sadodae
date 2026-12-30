import assert from "node:assert/strict";
import { test } from "node:test";
import type { Domestic, ListItem } from "../web/pricing";
import { createIdentifier, type Identified, type KnownProduct } from "./identify";
import { buildWonLines, checkWonLines, createWonIdentifier, farReason, parseWon, promoUntil, wonRows, wonStatus, type WonItem, type WonStored } from "./won";

const TODAY = "2026-12-29";
const won = (krw: number): Domestic => ({ krw, price: krw, currency: "KRW", sourceName: "", observedOn: TODAY, url: null });
const item = (id: string, retail: number | null, dutyFree: number | null = null): ListItem => ({
  id, no: null, category: "whisky", subcategory: null, brand: "B", nameKo: id, nameJa: null, volumeMl: 700,
  isLimited: false, priceBandEst: null, imageUrl: null, imageSource: null, multiBottle: false,
  domestic: null, dutyFree: dutyFree == null ? null : won(dutyFree), retail: retail == null ? null : won(retail), retailPromo: null, domestic90d: null, japan: null, japanCities: [],
} as ListItem);
const read = (name: string, price: number | null, p: Partial<WonItem> = {}): WonItem => ({ name_tag: name, name_en: "", name_ko: name, category: "whisky", age_years: null, volume_ml: null, price, regular_price: null, promo: false, promo_end: null, confidence: "high", note: "", ...p });
const match = (id: string): Identified => ({ kind: "match", id });
const byId = new Map([["a", item("a", 100_000)], ["b", item("b", 100_000)], ["c", item("c", null, 50_000)]]);

test("행사 마감일: 적힌 만큼만으로 날짜를 정한다", () => {
  assert.equal(promoUntil("2027-01-03", TODAY), "2027-01-03");
  assert.equal(promoUntil("1-3", TODAY), "2027-01-03"); // 해를 넘김
  assert.equal(promoUntil("12/27", TODAY), "2026-12-27"); // 지난 행사도 그대로 (추천에서 빠진다)
  assert.equal(promoUntil("31", TODAY), "2026-12-31");
  assert.equal(promoUntil("27", TODAY), "2026-12-27");
  assert.equal(promoUntil("3", TODAY), "2027-01-03"); // 월말에 찍은 다음 달 초 마감
  assert.equal(promoUntil("2", "2027-04-29"), "2027-05-02");
  assert.equal(promoUntil("31", "2027-04-29"), "2027-05-31"); // 이번 달에 없는 날
  for (const bad of [null, "", "2-30", "2020-01-01", "99"]) assert.equal(promoUntil(bad, TODAY), null);
});

test("국내 판매가와 비교: 면세점가만 있으면 싸다·비싸다를 말하지 않는다", () => {
  assert.equal(wonStatus(80_000, { retailKrw: 100_000 }, false).status, "cheaper");
  assert.equal(wonStatus(100_300, { retailKrw: 100_000 }, false).status, "same");
  assert.equal(wonStatus(120_000, { retailKrw: 100_000 }, false).status, "dearer");
  assert.equal(wonStatus(80_000, { retailKrw: null }, false).status, "no_retail");
  assert.equal(wonStatus(null, { retailKrw: 1 }, false).status, "no_price");
  assert.equal(wonStatus(80_000, null, true).status, "choose");
  assert.equal(wonStatus(80_000, null, false).status, "unlisted");
});

test("줄 만들기: 싼 순서, 다른 주류는 버리고, 겹쳐 읽은 줄은 하나로", () => {
  const r = buildWonLines(
    [
      { item: read("비싼술", 120_000), found: match("b") },
      { item: read("에이", 80_000, { promo: true, regular_price: 99_000, promo_end: "1-3" }), found: match("a") },
      { item: read("에이", 80_000), found: match("a") },
      { item: read("보드카", 10_000, { category: "other" }), found: { kind: "unknown" } },
      { item: read("새 술", 50_000, { volume_ml: 700 }), found: { kind: "unknown" } },
      { item: read("새 술", 50_000), found: { kind: "unknown" } },
      { item: read("애매", 70_000), found: { kind: "choose", ids: ["a", "c", "없는id"] } },
    ],
    byId,
    TODAY,
  );
  assert.deepEqual(r.lines.map((l) => l.product?.productId ?? l.readName), ["a", "b", "애매", "새 술"]);
  assert.deepEqual([r.lines[0]!.regularKrw, r.lines[0]!.promoUntil], [99_000, "2027-01-03"]);
  assert.deepEqual(r.items[2]!.choices, ["a", "c"]);
  assert.deepEqual([r.count, r.pricedCount], [4, 4]);
});

test("단가나 할인액을 읽은 듯하면 묻는다. 정상가가 행사가보다 싸면 버린다", () => {
  const [l] = buildWonLines([{ item: read("에이", 14_000, { regular_price: 9_000 }), found: match("a") }], byId, TODAY).lines;
  assert.match(l!.confirmReason!, /많이 달라요/);
  assert.equal(l!.regularKrw, null);
  assert.match(buildWonLines([{ item: read("에이", 500), found: match("a") }], byId, TODAY).lines[0]!.confirmReason!, /읽지 못했어요/);
});

const stored = (p: Partial<WonStored>): WonStored => ({ productId: "a", krw: 80_000, regularKrw: 99_000, promo: true, promoUntil: "2027-01-03", ...p });
const label = { label: "새 술", nameKo: "새 술", nameEn: "", category: "whisky" as const, volumeMl: 700, ageYears: null };

test("보내기: 사진에서 읽은 줄만 받는다", () => {
  const items = [stored({}), stored({ productId: null, choices: ["b"], read: label })];
  const line = { index: 0, productId: "a" as string | null, krw: 80_000, userEdited: false };
  assert.equal(checkWonLines(items, [line])!.prices[0]!.regularKrw, 99_000);
  assert.equal(checkWonLines(items, [{ ...line, krw: 100_000, userEdited: true }])!.prices[0]!.regularKrw, null); // 고친 값이 정상가보다 비쌈
  assert.equal(checkWonLines(items, [{ index: 1, productId: null, krw: 80_000, userEdited: false }])!.candidates.length, 1);
  assert.equal(checkWonLines(items, [{ index: 1, productId: "b", krw: 80_000, userEdited: false }])!.prices[0]!.productId, "b");
  for (const bad of [{ ...line, krw: 79_000 }, { ...line, productId: "b" }, { ...line, productId: null }, { ...line, index: 9 }, { ...line, krw: 500, userEdited: true }]) assert.equal(checkWonLines(items, [bad]), null);
  assert.equal(checkWonLines(items, [line, line]), null);
  // 100ml 단가를 읽은 것을 고치면 몇 배가 된다
  assert.equal(checkWonLines([stored({ krw: 9_986, regularKrw: null })], [{ ...line, krw: 69_900, userEdited: true }])!.prices[0]!.krw, 69_900);
});

test("아는 가격과 너무 다르면 묻는다 (후보에서 고른 뒤에도)", () => {
  assert.match(farReason(9_986, { retailKrw: 69_900, dutyFreeKrw: null })!, /많이 달라요/);
  assert.match(farReason(9_986, { retailKrw: null, dutyFreeKrw: 69_900 })!, /많이 달라요/);
  assert.equal(farReason(59_900, { retailKrw: 69_900, dutyFreeKrw: null }), null);
  assert.equal(farReason(null, { retailKrw: 69_900, dutyFreeKrw: null }), null);
  assert.equal(farReason(9_986, null), null);
});

test("행사가와 정상가는 각각 한 줄, 마감일은 행사가에만", () => {
  assert.deepEqual(wonRows({ krw: 80, regularKrw: 99, promo: true, promoUntil: "2027-01-03" }), [{ krw: 80, promo: true, promoUntil: "2027-01-03" }, { krw: 99, promo: false, promoUntil: null }]);
  assert.equal(wonRows({ krw: 80, regularKrw: null, promo: false, promoUntil: null }).length, 1);
});

test("원화 입력", () => {
  assert.equal(parseWon("89,000원"), 89_000);
  assert.equal(parseWon("900"), null);
});

const known = (id: string, ko: string, volumeMl = 700, ageYears: number | null = null): KnownProduct => ({ id, category: "whisky", volumeMl, ageYears, curated: false, names: [ko], excludes: [] });
const products = [known("gg12", "글렌고인 12년", 700, 12), known("gg10", "글렌고인 10년", 700, 10), known("octo", "옥토모어 16.1"), known("jm", "제임슨 스탠다드"), known("gm19", "글렌모렌지 19년", 700, 19), known("el", "글렌모렌지 14년 엘레멘타", 1000, 14)];
const find = createWonIdentifier(createIdentifier(products, () => null), products);

test("술 찾기: 뚜렷하면 하나로, 표기·용량이 다르면 후보로만", () => {
  assert.deepEqual(find(read("글렌고인 12년", 79_300, { age_years: 12 })), match("gg12"));
  assert.deepEqual(find(read("옥토모어 16.1 EDITION", 249_990, { name_ko: "옥토모어 16.1 에디션", volume_ml: 750 })), { kind: "choose", ids: ["octo"] });
  assert.deepEqual(find(read("JAMESON 아이리쉬 위스키", 26_490, { name_ko: "제임슨 아이리시 위스키", volume_ml: 700 })), { kind: "choose", ids: ["jm"] });
  assert.deepEqual(find(read("글렌모렌지 19년", 235_200, { name_ko: "글렌모렌지 19년 파이니스트 리저브", age_years: 19 })), { kind: "choose", ids: ["gm19"] });
  assert.deepEqual(find(read("글렌모렌지 14Y 엘리멘탈", 160_200, { name_ko: "글렌모렌지 14년 엘리멘탈", age_years: 14 })), { kind: "choose", ids: ["el"] });
  assert.deepEqual(find(read("글렌고인 15년", 90_000, { age_years: 15 })), { kind: "unknown" }); // 연수가 다르면 후보로도 내지 않는다
});
