import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dutyFreePicks, monthDay, promoPicks, type RetailRow } from "./picks";
import type { Domestic, ListItem } from "./pricing";

const TODAY = "2026-12-29";
const won = (krw: number): Domestic => ({ krw, sourceName: "", price: krw, currency: "KRW", observedOn: TODAY, url: null });
const item = (id: string, p: Partial<ListItem> = {}) => ({ id, dutyFree: null, retail: null, ...p }) as ListItem;
const row = (productId: string, price: number, p: Partial<RetailRow> = {}): RetailRow => ({ productId, storeId: 1, price, promo: true, promoUntil: null, on: "2026-12-26", ...p });
const pick = (rows: RetailRow[], today = TODAY) => promoPicks([item("a"), item("b"), item("c")], rows, today).map((p) => [p.item.id, p.krw, p.regularKrw]);

describe("국내에서 싸게 나온 술", () => {
  it("같은 매장의 정상가보다 아끼는 금액 순, 정상가를 모르면 뒤에", () => {
    const rows = [row("a", 90), row("a", 100, { promo: false }), row("b", 70), row("b", 100, { promo: false }), row("c", 50), row("c", 80, { promo: false, storeId: 2 })];
    assert.deepEqual(pick(rows), [["b", 70, 100], ["a", 90, 100], ["c", 50, null]]);
  });
  it("마감일 당일까지 보이고, 지나면 뺀다. 마감일을 모르면 30일까지", () => {
    assert.equal(pick([row("a", 90, { promoUntil: TODAY })]).length, 1);
    assert.equal(pick([row("a", 90, { promoUntil: "2026-12-28" })]).length, 0);
    assert.equal(pick([row("a", 90)], "2027-01-25").length, 1);
    assert.equal(pick([row("a", 90)], "2027-01-26").length, 0);
  });
  it("같은 매장에서 뒤에 확인한 가격이 우선", () => {
    assert.deepEqual(pick([row("a", 90), row("a", 100, { promo: false, on: "2026-12-28" })]), []);
    assert.deepEqual(pick([row("a", 60, { on: "2026-12-10" }), row("a", 90)]), [["a", 90, null]]);
  });
  it("여러 매장이면 가장 싼 행사가, 매장을 모르는 정상가와는 견주지 않는다", () => {
    assert.deepEqual(pick([row("a", 90), row("a", 80, { storeId: 2 }), row("a", 100, { promo: false })]), [["a", 80, null]]);
    assert.deepEqual(pick([row("a", 90, { storeId: null }), row("a", 100, { storeId: null, promo: false })]), [["a", 90, null]]);
  });
  it("목록에 없는 술은 건너뛴다", () => assert.deepEqual(pick([row("없음", 90)]), []));
});

describe("면세점이 이득인 술", () => {
  it("두 가격이 모두 있고 면세점이 더 싼 술만, 아끼는 금액 순", () => {
    const items = [
      item("조금", { dutyFree: won(90), retail: won(100) }),
      item("많이", { dutyFree: won(800), retail: won(1000) }),
      item("비율만 큼", { dutyFree: won(50), retail: won(100) }),
      item("비쌈", { dutyFree: won(110), retail: won(100) }),
      item("같음", { dutyFree: won(100), retail: won(100) }),
      item("면세점만", { dutyFree: won(10) }),
    ];
    assert.deepEqual(dutyFreePicks(items).map((p) => p.item.id), ["많이", "비율만 큼", "조금"]);
    assert.equal(dutyFreePicks(items, 1).length, 1);
  });
  it("날짜 표기", () => assert.equal(monthDay("2027-01-03"), "1월 3일"));
});
