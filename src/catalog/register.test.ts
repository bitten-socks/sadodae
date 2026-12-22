import assert from "node:assert/strict";
import { describe, it } from "node:test";
import registrations from "../../data/registrations.json";
import type { RawOffer } from "../collectors/types";
import { displayName, isPack, mergeRegistrations, planRegistrations, productKey, similarity } from "./register";

const offer = (sku: string, name: string, extra: Partial<RawOffer> = {}): RawOffer => ({
  sku,
  name,
  price: 50,
  currency: "USD",
  category: "whisky",
  volumeMl: null,
  ...extra,
});
const plan = (offers: RawOffer[], existing: Parameters<typeof planRegistrations>[2] = [], d = {}) =>
  planRegistrations("shilla_dfs", offers, existing, d);

describe("새 술 등록", () => {
  it("묶음 상품을 가려낸다", () => {
    for (const n of ["패터캐른 200주년 세트 (700ml*6병)", "포트 에디션 700ml * 3", "듀오팩 (375ml X 2)", "잭다니엘 FOB Set 250ml", "미니어처 세트 50ml*5"])
      assert.equal(isPack(n), true, n);
    for (const n of ["발렌타인 30년 700ml", "글렌피딕 XX 700ml", "잭다니엘 싱글배럴 100프루프 700ml", "시그나토리 #22 700ml"])
      assert.equal(isPack(n), false, n);
  });

  it("화면 이름에서 용량만 뗀다", () => {
    assert.equal(displayName("탈리스커 10년 1L  "), "탈리스커 10년");
    assert.equal(displayName("브룩라디 Sherry Cask_700ml"), "브룩라디 Sherry Cask");
    assert.equal(displayName("NEW 올트모어 12년 (올로로소 쉐리) 500ml"), "올트모어 12년 (올로로소 쉐리)");
    assert.equal(displayName("1792 15년 1000ml"), "1792 15년");
  });

  it("띄어쓰기만 다르면 같은 술, 용량이 다르면 다른 술", () => {
    assert.equal(productKey("시바스 리갈 25년 700ml", 700), productKey("시바스리갈 25년", 700));
    assert.notEqual(productKey("시바스리갈 25년", 700), productKey("시바스리갈 25년", 1000));
  });

  it("새 술을 만들고 같은 이름의 SKU는 한 술로 묶는다", () => {
    const p = plan([offer("2", "듀어스 더블더블 20년 500ml"), offer("1", "듀어스 더블 더블 20년 500ml"), offer("3", "아란 10년 700ml")]);
    assert.deepEqual(p.created.map((c) => c.id), ["shilla-1", "shilla-3"]);
    assert.deepEqual(p.attached.map((a) => [a.offer.sku, a.productId]), [["1", "shilla-1"], ["2", "shilla-1"], ["3", "shilla-3"]]);
    assert.equal(p.created[1].ageYears, 10);
  });

  it("비슷한 이름은 등록하지 않고 사람에게 넘기고, 정하면 따른다", () => {
    const offers = [offer("1", "폴 존 언피티드 올로로소 캐스크 700ml"), offer("2", "폴 존 피티드 올로로소 캐스크 700ml")];
    const p = plan(offers);
    assert.deepEqual(p.review.map((r) => [r.sku, r.similarTo?.id]), [["2", "shilla-1"]]);
    assert.equal(plan(offers, [], { "2": "new" }).created.length, 2);
    assert.equal(plan(offers, [], { "2": "skip" }).skipped[0].reason, "decision");
    assert.equal(plan(offers, [], { "2": "shilla-1" }).attached[1].productId, "shilla-1");
    assert.throws(() => plan(offers, [], { "2": "nope" }), /없는 제품/);
  });

  it("위스키 칸에 섞인 다른 주류는 넣지 않는다", () => {
    const p = plan([offer("1", "산토리 우메슈 리치앰버 750ml"), offer("2", "닷사이 쇼츄 720ml"), offer("3", "잭다니엘 테네시 애플 1000ml"), offer("4", "잭다니엘 싱글배럴 700ml")]);
    assert.deepEqual(p.skipped.map((x) => x.reason), ["other_drink", "other_drink", "other_drink"]);
    assert.equal(p.created.length, 1);
  });

  it("숫자가 다르면 비슷해도 다른 술이다", () => {
    assert.ok(similarity("글렌피딕 15년 셰리", "글렌피딕 18년 셰리") > 0.6);
    assert.equal(plan([offer("1", "시그나토리 링크우드 1995 CS 30년 #3 700ml"), offer("2", "시그나토리 링크우드 1995 CS 30년 #8 700ml")]).created.length, 2);
  });

  it("용량을 모르거나 표기와 출처 값이 다르면 등록하지 않는다", () => {
    assert.equal(plan([offer("1", "이름만")]).review[0].reason, "no_volume");
    assert.equal(plan([offer("1", "듀어스 18년 1000ml", { volumeMl: 500 })]).review[0].reason, "no_volume");
    assert.equal(plan([offer("1", "듀어스 18년", { volumeMl: 1000 })]).created[0].volumeMl, 1000);
  });

  it("두 번 돌려도 술이 늘지 않는다", () => {
    const offers = [offer("1", "아란 10년 700ml"), offer("2", "아란 18년 700ml")];
    const first = plan(offers);
    const again = plan(offers, first.created.map((c) => ({ id: c.id, volumeMl: c.volumeMl, names: [c.nameKo, ...c.matchNames] })));
    assert.equal(again.created.length, 0);
    assert.deepEqual(again.attached.map((a) => a.productId), first.attached.map((a) => a.productId));
  });

  it("수집 결과에 합치면 가격·SKU 별칭·통계가 늘어난다", () => {
    const o = offer("1", "아란 10년 700ml");
    const base = { matched: [], unmatched: [o], newProducts: [], stores: [], newAliases: [], images: [], stats: { fetched: 1, matched: 0, productsCovered: 0 } };
    const r = mergeRegistrations("shilla_dfs", base, plan([o]));
    assert.equal(r.newProducts.length, 1);
    assert.deepEqual(r.newAliases, [{ productId: "shilla-1", sourceId: "shilla_dfs", kind: "source_sku", value: "1" }]);
    assert.deepEqual(r.stats, { fetched: 1, matched: 1, productsCovered: 1 });
  });

  it("registrations.json 형식", () => {
    for (const map of Object.values(registrations))
      for (const [sku, v] of Object.entries(map)) assert.match(`${sku}=${v}`, /^\d+=[a-z0-9-]+$/);
  });
});
