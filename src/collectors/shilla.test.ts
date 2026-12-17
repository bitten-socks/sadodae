import assert from "node:assert/strict";
import { describe, it } from "node:test";
import page from "./__fixtures__/shilla-page.json";
import { parseShillaPage } from "./shilla";

// 2026-12-18 신라 /ajaxProducts 위스키 1쪽 응답에서 몇 개만 남긴 것
describe("parseShillaPage", () => {
  const offers = parseShillaPage(page);

  it("세트 상품과 가격 없는 상품은 건너뛴다", () => {
    assert.equal(offers.length, 3);
    assert.ok(offers.every((o) => o.sku !== "9999999" && o.sku !== "8888888"));
  });

  it("비회원 표시가(USD)를 판매가로, 더 높은 판매 정가를 할인 전 가격으로", () => {
    const b30 = offers.find((o) => o.name === "발렌타인 30년 700ml");
    assert.ok(b30);
    assert.equal(b30.currency, "USD");
    assert.equal(b30.price, 295.02);
    assert.equal(b30.listPrice, 447);
    assert.equal(b30.url, `https://www.shilladfs.com/estore/kr/ko/p/${b30.sku}`);
    assert.match(b30.imageUrl ?? "", /^https:\/\/image\d\.shilladfs\.com\//);
  });

  it("응답 구조가 바뀌면 오류를 낸다", () => {
    assert.throws(() => parseShillaPage({} as never), /구조가 바뀜/);
  });
});
