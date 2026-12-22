import assert from "node:assert/strict";
import { test } from "node:test";
import type { ListItem } from "../web/pricing";
import type { ShelfItem } from "./recognize";
import { buildVerdicts, confirmReasonOf, type FoundLabel } from "./verdict";
import type { Identified } from "./identify";

function item(id: string, domesticKrw: number | null): ListItem {
  return {
    id, no: 1, category: "whisky", subcategory: "japanese_whisky", brand: "B", nameKo: id, nameJa: id, volumeMl: 700,
    isLimited: false, priceBandEst: "B", imageUrl: null, imageSource: null, multiBottle: false,
    domestic: domesticKrw == null ? null : { krw: domesticKrw, sourceName: "신라면세점", price: 0, currency: "USD", observedOn: "2026-12-21", url: null },
    dutyFree: null, retail: null, retailPromo: null, domestic90d: null, japan: null, japanCities: [],
  };
}
const label = (found: Identified, name: string, p: Partial<ShelfItem> = {}): FoundLabel => ({
  found,
  item: { name_ja: name, name_en: "", name_ko: name, category: "whisky", age_years: null, volume_ml: null, price_tax_included: null, price_tax_excluded: null, confidence: "high", note: "", ...p },
});
const read = (id: string, inc: number | null, confidence: ShelfItem["confidence"] = "high", ex: number | null = null) =>
  label({ kind: "match", id }, id, { price_tax_included: inc, price_tax_excluded: ex, confidence });
const unknown = (name: string, inc: number | null, p: Partial<ShelfItem> = {}) => label({ kind: "unknown" }, name, { price_tax_included: inc, ...p });

// 1엔 = 10원. 국내 110,000원 → 면세 ¥8,800 (세금 포함 ¥9,680) 이하면 20%↓
const FX = 10;
const byId = new Map([
  ["cheap", item("cheap", 110_000)],
  ["mid", item("mid", 110_000)],
  ["dear", item("dear", 110_000)],
  ["nodom", item("nodom", null)],
]);

test("적정가 → 보통 → 비싼 편 → 국내 가격 없음 → 가격 못 읽음 순", () => {
  const { lines } = buildVerdicts(
    [read("nodom", 5000), read("dear", 13_200), read("mid", 11_000), read("cheap", 9_680), read("mid", null, "low")],
    byId,
    FX,
  );
  assert.deepEqual(lines.map((l) => `${l.product?.productId}:${l.status}`), ["cheap:fair", "mid:normal", "dear:expensive", "nodom:no_domestic", "mid:no_price"]);
  assert.ok(Math.abs(lines[0]!.savingsTaxFree! - 0.2) < 1e-9); // 경계 20%(제안가 ¥9,680 그대로) = 적정가
  assert.equal(lines.find((l) => l.status === "no_price")!.needsConfirm, true);
  assert.equal(lines[0]!.needsConfirm, false);
});

test("세금 별도만 읽었으면 ×1.1, 같은 제품·같은 가격은 한 줄", () => {
  const { lines } = buildVerdicts([read("cheap", null, "high", 8000), read("cheap", 8800)], byId, FX);
  assert.equal(lines.length, 1);
  assert.equal(lines[0]!.yen, 8800);
});

test("후보가 있으면 고르게, 없으면 목록에 없는 술로. 접수 기록은 화면 순서와 같다", () => {
  const { lines, items } = buildVerdicts(
    [unknown("아란 10년", 5000, { volume_ml: 700, name_ja: "アラン10年" }), label({ kind: "choose", ids: ["mid", "gone", "dear"] }, "애매", { price_tax_included: 11_000 }), read("cheap", 9000)],
    byId,
    FX,
  );
  assert.deepEqual(lines.map((l) => [l.index, l.status]), [[0, "fair"], [1, "choose"], [2, "unlisted"]]);
  assert.deepEqual(lines[1]!.choices.map((c) => c.productId), ["mid", "dear"]); // 목록에서 사라진 후보는 뺀다
  assert.equal(lines[2]!.krwTaxFree != null, true);
  assert.deepEqual(items, [
    { productId: "cheap", yen: 9000 },
    { productId: null, yen: 11_000, choices: ["mid", "dear"], read: { label: "애매", nameKo: "애매", nameEn: "", category: "whisky", volumeMl: null, ageYears: null } },
    { productId: null, yen: 5000, choices: [], read: { label: "アラン10年", nameKo: "아란 10년", nameEn: "", category: "whisky", volumeMl: 700, ageYears: null } },
  ]);
});

test("리워드용 수: 목록에 없는 술도 세고, 같은 술은 한 번, 다른 주류와 가격 없는 줄은 빼고", () => {
  const r = buildVerdicts(
    [read("cheap", 9000), read("cheap", 9500), unknown("아란 10년", 5000), unknown("아란  10년", 5000), unknown("아란 18년", 9000), unknown("봄베이", 2000, { category: "other" }), read("nodom", null), unknown("", 3000)],
    byId,
    FX,
  );
  assert.equal(r.pricedCount, 3);
  assert.equal(r.count, 4);
  assert.equal(r.lines.length, 5);
});

test("용량 없이 한 번 더 읽은 같은 병은 합치고, 가격이나 용량이 다르면 남긴다", () => {
  const price = 5000;
  const r = buildVerdicts([unknown("아란 10년", price), unknown("아란 10년", price, { volume_ml: 700 }), unknown("아란 10년", 9000, { volume_ml: 1000 })], byId, FX);
  assert.equal(r.pricedCount, 2);
  assert.deepEqual(r.lines.map((l) => l.readVolumeMl).sort(), [1000, 700]);
  assert.equal(buildVerdicts([unknown("아란 10년", price), unknown("아란 10년", 6000, { volume_ml: 700 })], byId, FX).lines.length, 2);
});

test("확인을 묻는 이유: 8% 세금, 계산 불일치, 가격 없음, 낮은 확신", () => {
  const r = (inc: number | null, ex: number | null, confidence: ShelfItem["confidence"] = "high") =>
    confirmReasonOf({ price_tax_included: inc, price_tax_excluded: ex, confidence });
  assert.match(r(3218, 2980)!, /8%/); // 2019년 이전 가격표
  assert.equal(r(26400, 24000), null);
  assert.equal(r(6358, 5780), null);
  assert.match(r(20000, 10000)!, /맞지 않아요/);
  assert.match(r(null, null)!, /읽지 못/);
  assert.match(r(26400, 24000, "low")!, /확실하지 않아요/);
  assert.match(confirmReasonOf({ price_tax_included: 14300, price_tax_excluded: null, confidence: "high", tax_unsure: true })!, /세금이 포함된/);
});

test("0 이하로 읽은 가격은 못 읽은 것으로 본다", () => {
  const { lines, pricedCount } = buildVerdicts([read("cheap", 0), read("mid", 0, "high", 8000), read("dear", -5)], byId, FX);
  const by = new Map(lines.map((l) => [l.product!.productId, l]));
  assert.equal(by.get("cheap")!.status, "no_price");
  assert.equal(by.get("cheap")!.needsConfirm, true);
  assert.equal(by.get("mid")!.yen, 8800);
  assert.equal(by.get("dear")!.yen, null);
  assert.equal(pricedCount, 1);
});
