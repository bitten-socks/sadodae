import assert from "node:assert/strict";
import { test } from "node:test";
import type { ListItem } from "../web/pricing";
import type { ShelfItem } from "./recognize";
import { buildVerdicts, confirmReasonOf, outsideText, pricedCount, summarize } from "./verdict";

function item(id: string, domesticKrw: number | null): ListItem {
  return {
    id, no: 1, category: "whisky", subcategory: "japanese_whisky", brand: "B", nameKo: id, nameJa: id, volumeMl: 700,
    isLimited: false, priceBandEst: "B", imageUrl: null, imageSource: null, multiBottle: false,
    domestic: domesticKrw == null ? null : { krw: domesticKrw, sourceName: "신라면세점", price: 0, currency: "USD", observedOn: "2026-12-21", url: null },
    dutyFree: null, retail: null, retailPromo: null, domestic90d: null, japan: null, japanCities: [],
  };
}
const read = (product_id: string, inc: number | null, confidence: ShelfItem["confidence"] = "high"): ShelfItem => ({
  product_id, label_text: "", price_tax_included: inc, price_tax_excluded: null, box: "unknown", confidence, note: "",
});

// 1엔 = 10원. 국내 110,000원 → 면세 ¥8,800 (세금 포함 ¥9,680) 이하면 20%↓
const FX = 10;
const byId = new Map([
  ["cheap", item("cheap", 110_000)],
  ["mid", item("mid", 110_000)],
  ["dear", item("dear", 110_000)],
  ["nodom", item("nodom", null)],
]);

test("적정가 → 보통 → 비싼 편 → 국내 가격 없음 → 가격 못 읽음 순", () => {
  const lines = buildVerdicts(
    [read("noprice-is-out", 1000), read("nodom", 5000), read("dear", 13_200), read("mid", 11_000), read("cheap", 9_680), read("mid", null, "low")],
    byId,
    FX,
  );
  assert.deepEqual(lines.map((l) => `${l.productId}:${l.status}`), ["cheap:fair", "mid:normal", "dear:expensive", "nodom:no_domestic", "mid:no_price"]);
  assert.ok(Math.abs(lines[0]!.savingsTaxFree! - 0.2) < 1e-9); // 경계 20%(제안가 ¥9,680 그대로) = 적정가
  assert.equal(lines.find((l) => l.status === "no_price")!.needsConfirm, true);
  assert.equal(lines[0]!.needsConfirm, false);
});

test("세금 별도만 읽었으면 ×1.1, 같은 제품·같은 가격은 한 줄", () => {
  const lines = buildVerdicts([{ ...read("cheap", null), price_tax_excluded: 8000 }, read("cheap", 8800)], byId, FX);
  assert.equal(lines.length, 1);
  assert.equal(lines[0]!.yen, 8800);
});

test("요약 문구와 가격 읽힌 제품 수", () => {
  const lines = buildVerdicts([read("cheap", 9000), read("cheap", 9500), read("dear", 20000), read("nodom", null, "low")], byId, FX);
  assert.equal(summarize(lines), "이 매대에서 적정가 1병 · 비싼 편 1병 · 가격 못 읽음 1병");
  assert.equal(pricedCount(lines), 2);
  assert.equal(summarize([]), "인기 100종을 찾지 못했어요");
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
});

test("100종 밖 안내: 가격표가 더 많을 때만, 개수만", () => {
  const lines = buildVerdicts([read("cheap", 9000), read("cheap", 9500), read("mid", null)], byId, FX);
  assert.equal(outsideText(23, lines), "가격표 약 23개 중 인기 100종은 2개예요. 나머지 술은 아직 판정하지 않아요");
  assert.equal(outsideText(2, lines), null);
  assert.match(outsideText(5, [])!, /인기 100종은 0개/);
});

test("0 이하로 읽은 가격은 못 읽은 것으로 본다", () => {
  const lines = buildVerdicts([read("cheap", 0), { ...read("mid", 0), price_tax_excluded: 8000 }, read("dear", -5)], byId, FX);
  const by = new Map(lines.map((l) => [l.productId, l]));
  assert.equal(by.get("cheap")!.status, "no_price");
  assert.equal(by.get("cheap")!.needsConfirm, true);
  assert.equal(by.get("mid")!.yen, 8800);
  assert.equal(by.get("dear")!.yen, null);
  assert.equal(pricedCount(lines), 1);
});
