import assert from "node:assert/strict";
import { test } from "node:test";
import { altPricesFromNote, judgePrice, scoreStore } from "./evaluate";
import { alignTax, costUsd, taxIncludedYen, type ShelfItem } from "./recognize";
import type { FoundItem } from "./evaluate";

const item = (id: string, p: Partial<FoundItem>): FoundItem => ({
  price_tax_included: null,
  price_tax_excluded: null,
  confidence: "high",
  found: { kind: "match", id },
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
    item("a", { price_tax_excluded: 1000 }),
    item("c", { price_tax_included: 500, confidence: "low" }),
    item("", { price_tax_included: 2200, found: { kind: "choose", ids: ["x", "b"] } }),
  ]);
  assert.equal(s.offered, 1); // b는 후보로만
  assert.equal(s.found, 1);
  assert.equal(s.exact, 1);
  assert.equal(s.total, 2);
  assert.deepEqual(s.extras, [{ productId: "c", price: 500, confidence: "low" }]);
});

test("세금 칸이 섞이면 두 숫자를 다 읽은 표가 없을 때만 별도가로 맞춘다", () => {
  const t = (inc: number | null, ex: number | null) => ({ price_tax_included: inc, price_tax_excluded: ex }) as ShelfItem;
  assert.deepEqual(alignTax([t(null, 9000), t(7200, null), t(7920, null)]).map((i) => i.price_tax_excluded), [9000, 7200, null]);
  const both = [t(null, 9000), t(7200, null), t(1100, 1000)];
  assert.equal(alignTax(both), both);
  // 진짜 포함가일 수 있는 값(÷1.1이 100엔 단위)은 그대로 두고, 짐작한 줄은 모두 확인을 받는다
  const mixed = alignTax([t(14300, null), t(25300, null), t(7200, null), t(null, 9000)]);
  assert.deepEqual(mixed.map(taxIncludedYen), [14300, 25300, 7920, 9900]);
  assert.deepEqual(mixed.map((i) => i.tax_unsure ?? false), [true, true, true, false]);
  const incOnly = [t(7200, null), t(5000, null)];
  assert.equal(alignTax(incOnly), incOnly);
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
