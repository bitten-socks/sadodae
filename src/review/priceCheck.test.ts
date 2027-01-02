import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPriceCheck, type CheckOffer } from "./priceCheck";

const ASOF = "2027-01-02";
let id = 0;
const offer = (o: Partial<CheckOffer>): CheckOffer => ({
  id: ++id, productId: "a", sourceId: "manual_survey", sourceName: "직접 조사", storeId: 1, storeName: "가게", city: "osaka", sku: "s", date: ASOF,
  currency: "JPY", price: 10000, taxIncluded: false, url: null, daily: false, rawName: "A", listPrice: null, ...o,
});
const kix = (price: number, o: Partial<CheckOffer> = {}) => offer({ sourceId: "kix_dfs", sourceName: "간사이", storeId: null, storeName: null, city: null, sku: "k", price, daily: true, ...o });
const shilla = (price: number, o: Partial<CheckOffer> = {}) => offer({ sourceId: "shilla_dfs", sourceName: "신라면세점", storeId: null, storeName: null, city: null, sku: "z", currency: "USD", price, daily: true, ...o });
const run = (offers: CheckOffer[]) =>
  buildPriceCheck({
    asOf: ASOF,
    products: [{ id: "a", name: "가", nameJa: null, category: "whisky", volumeMl: 700 }],
    offers,
    fx: [{ date: "2026-12-01", quote: "JPY", krwPerUnit: 8 }, { date: "2026-12-01", quote: "USD", krwPerUnit: 1300 }],
  }).rows[0];
const kinds = (offers: CheckOffer[]) => run(offers).flags.map((f) => f.kind);

describe("가격 확인표", () => {
  it("파는 곳마다 원화로 나란히, 세금 포함가는 면세가로 바꾼다", () => {
    const r = run([offer({ price: 11000, taxIncluded: true }), kix(12000), shilla(60)]);
    assert.deepEqual(r.cells, { osaka: 80000, kix_dfs: 96000, dutyfree: 78000 });
    assert.deepEqual(r.flags, []);
    assert.equal(r.prices.find((p) => p.column === "osaka")?.taxFree, 10000);
  });
  it("공항이 시내보다 많이 비싸거나 눈에 띄게 싸면 표시", () => {
    const r = run([offer({}), kix(17000)]);
    assert.equal(r.flags[0].text, "간사이공항이 오사카 시내의 1.7배");
    assert.equal(r.flags[0].keys.length, 2);
    assert.deepEqual(kinds([offer({}), kix(15900)]), []);
    assert.deepEqual(kinds([offer({}), kix(8900)]), ["airport"]);
    assert.deepEqual(kinds([offer({ city: "tokyo" }), kix(17000)]), []); // 가까운 도시 가격이 없으면 견주지 않는다
  });
  it("같은 도시 매장끼리, 한국과 일본의 큰 차이", () => {
    assert.deepEqual(kinds([offer({}), offer({ storeId: 2, price: 18000 })]), ["city"]);
    assert.deepEqual(kinds([offer({}), shilla(200)]), ["korea"]);
    assert.deepEqual(kinds([offer({}), shilla(20)]), ["korea"]);
  });
  it("값이 크게 바뀐 것: 매일 수집은 일주일 안에 바뀐 것만", () => {
    const old = { date: "2026-12-20" };
    assert.deepEqual(kinds([shilla(100, old), shilla(60)]), ["jump"]);
    assert.deepEqual(kinds([shilla(100, old), shilla(60, { date: "2026-12-22" }), shilla(60)]), []);
    assert.deepEqual(kinds([shilla(100, old), shilla(80)]), []);
    assert.deepEqual(run([shilla(100, old), shilla(60)]).prices[0].prev, { price: 100, date: "2026-12-20" });
  });
  it("값이 그대로면 확인 열쇠도 그대로, 바뀌면 달라진다", () => {
    const key = (price: number, date: string) => run([kix(price, { date })]).prices[0].key;
    assert.equal(key(100, "2027-01-01"), key(100, ASOF));
    assert.notEqual(key(100, ASOF), key(101, ASOF));
  });
  it("기간이 지난 조사 가격은 남겨 두되 쓰지 않음, 사이트에서 내려간 상품은 뺀다", () => {
    const r = run([offer({ date: "2026-10-20" }), kix(1, { sku: "gone", date: "2027-01-01" }), kix(2)]);
    assert.deepEqual(r.prices.map((p) => [p.price, p.used]), [[2, true], [10000, false]]);
    assert.equal(r.cells.osaka, undefined);
    assert.deepEqual(kinds([offer({ date: "2026-11-20" })]), ["old"]);
  });
});
