import assert from "node:assert/strict";
import { test } from "node:test";
import { budgetOf, buildMarkets, judgeTag, refundedYen, savedVsDutyFree, type MarketRow } from "./market";

const row = (storeName: string, price: number, p: Partial<MarketRow> = {}): MarketRow => ({ productId: "a", storeName, date: "2026-12-18", price, taxIncluded: true, ...p });

test("매장 평균: 세금 별도는 포함으로 바꾸고 싼 매장부터", () => {
  const m = buildMarkets([row("가", 6000), row("나", 5000, { taxIncluded: false }), row("다", 5800, { taxIncluded: null })]).get("a")!;
  assert.deepEqual(m.shops, [{ storeName: "나", yen: 5500 }, { storeName: "다", yen: 5800 }, { storeName: "가", yen: 6000 }]);
  assert.equal(m.avgYen, 5767);
});

test("매장마다 마지막 가격만 쓴다. 오래된 가격도 빼지 않는다", () => {
  const m = buildMarkets([row("가", 7000, { date: "2027-06-01" }), row("가", 5000), row("나", 6000, { date: "2024-01-01" })]).get("a")!;
  assert.deepEqual(m.shops.map((s) => s.yen), [6000, 7000]);
  assert.equal(m.avgYen, 6500);
});

test("같은 매장·같은 날 가격이 둘이면 싼 쪽", () => {
  assert.deepEqual(buildMarkets([row("가", 6000), row("가", 5500), row("가", 5800)]).get("a")!.shops, [{ storeName: "가", yen: 5500 }]);
});

test("판정 경계: 평균 이하, +10%까지, 그보다 비쌈", () => {
  const m = { avgYen: 10000, shops: [{ storeName: "가", yen: 10000 }] };
  assert.equal(judgeTag(10000, m), "buy");
  assert.equal(judgeTag(10001, m), "near");
  assert.equal(judgeTag(11000, m), "near");
  assert.equal(judgeTag(11001, m), "elsewhere");
});

test("면세점과 비교: 환급받은 가격으로, 면세점가를 모르면 null", () => {
  assert.equal(Math.round(refundedYen(11000)), 10000);
  assert.equal(Math.round(savedVsDutyFree(11000, 100_000, 8)!), 20_000);
  assert.ok(savedVsDutyFree(11000, 70_000, 8)! < 0);
  assert.equal(savedVsDutyFree(11000, null, 8), null);
});

test("예산 경계", () => {
  assert.deepEqual([50_000, 50_001, 100_000, 100_001].map(budgetOf), ["low", "mid", "mid", "high"]);
});
