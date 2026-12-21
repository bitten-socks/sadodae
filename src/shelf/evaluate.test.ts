import assert from "node:assert/strict";
import { test } from "node:test";
import { altPricesFromNote, judgePrice, scoreStore } from "./evaluate";
import { costUsd, taxIncludedYen, type ShelfItem } from "./recognize";

const item = (p: Partial<ShelfItem> & { product_id: string }): ShelfItem => ({
  label_text: "",
  price_tax_included: null,
  price_tax_excluded: null,
  box: "unknown",
  confidence: "high",
  note: "",
  ...p,
});

test("note에서 다른 가격들을 뽑는다", () => {
  assert.deepEqual(altPricesFromNote("2025년판(최저), 2023·2024 ¥26,400, 2026 ¥27,500"), [26400, 27500]);
  assert.deepEqual(altPricesFromNote(null), []);
});

test("세금 포함가가 없으면 별도가 ×1.1 버림", () => {
  assert.equal(taxIncludedYen({ price_tax_included: null, price_tax_excluded: 8599 }), 9458);
  assert.equal(taxIncludedYen({ price_tax_included: 9459, price_tax_excluded: 8599 }), 9459);
  assert.equal(taxIncludedYen({ price_tax_included: null, price_tax_excluded: null }), null);
});

test("가격 판정: 정답·다른 판·세금 혼동·틀림", () => {
  const t = { productId: "x", price: 14850, altPrices: [13750] };
  assert.equal(judgePrice(t, [14850]), "exact");
  assert.equal(judgePrice(t, [13750]), "alt");
  assert.equal(judgePrice(t, [13500]), "tax_mixup"); // 14850 ÷ 1.1
  assert.equal(judgePrice(t, [9900]), "wrong");
  assert.equal(judgePrice(t, []), "missing");
});

test("매장 채점: 찾음·정확·정답 밖 항목", () => {
  const truth = [
    { productId: "a", price: 1100, altPrices: [] },
    { productId: "b", price: 2200, altPrices: [] },
  ];
  const s = scoreStore(truth, [
    item({ product_id: "a", price_tax_excluded: 1000 }),
    item({ product_id: "c", price_tax_included: 500, confidence: "low" }),
  ]);
  assert.equal(s.found, 1);
  assert.equal(s.exact, 1);
  assert.equal(s.total, 2);
  assert.deepEqual(s.extras, [{ productId: "c", price: 500, confidence: "low" }]);
});

test("비용 계산 (Opus 5.5: 입력 $4, 출력 $20, 캐시 읽기 $0.2 / 100만)", () => {
  const usd = costUsd("claude-opus-5-5", {
    input_tokens: 5000,
    output_tokens: 1000,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 6000,
  });
  assert.ok(Math.abs(usd - (0.02 + 0.02 + 0.0012)) < 1e-9);
});
