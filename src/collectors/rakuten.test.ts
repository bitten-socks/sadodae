import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseRakuten, rakutenCollector, rakutenKeyword, rakutenSearchUrl } from "./rakuten";
import type { CollectContext } from "./types";

// 라쿠텐 공식 문서가 503이라 응답 예시는 2022 버전 필드 이름으로 만든 것이다.
// 키를 받은 뒤 실제 응답으로 바꾼다.
const item = {
  itemName: "【正規品】サントリー 響 JAPANESE HARMONY 43度 700ml 箱付",
  itemPrice: 7980,
  itemCode: "shop-a:10000123",
  itemUrl: "https://item.rakuten.co.jp/shop-a/10000123/",
  shopName: "酒のA",
  shopCode: "shop-a",
  shopUrl: "https://www.rakuten.co.jp/shop-a/",
  availability: 1,
  taxFlag: 0,
};

describe("parseRakuten", () => {
  it("formatVersion 2 (평평한 목록)", () => {
    const [o] = parseRakuten({ Items: [item] });
    assert.deepEqual(
      [o.sku, o.price, o.currency, o.taxIncluded, o.store?.code, o.imageUrl],
      ["shop-a:10000123", 7980, "JPY", true, "shop-a", null],
    );
  });

  it("formatVersion 1 (Items[].Item)과 소문자 items도 받는다", () => {
    assert.equal(parseRakuten({ Items: [{ Item: item }] }).length, 1);
    assert.equal(parseRakuten({ items: [{ item }] }).length, 1);
  });

  it("판매 중이 아니거나 가격이 없으면 건너뛴다", () => {
    const r = parseRakuten({
      Items: [
        { ...item, availability: 0 },
        { ...item, itemCode: "b", itemPrice: "x" },
      ],
    });
    assert.equal(r.length, 0);
  });

  it("오류 응답은 메시지와 함께 실패한다", () => {
    assert.throws(() => parseRakuten({ errors: { errorMessage: "Invalid Access Key" } }), /Invalid Access Key/);
    assert.throws(() => parseRakuten({}), /구조가 바뀜/);
  });
});

describe("검색 요청", () => {
  it("일본어 이름으로 찾고, 키는 쿼리(applicationId)와 헤더(accessKey)로 나눈다", async () => {
    const p = { id: "x", catalogNo: 3, category: "whisky" as const, brand: "Suntory", nameJa: "響 JAPANESE HARMONY", nameEn: "", nameKo: "", volumeMl: 700 };
    assert.equal(rakutenKeyword(p), "響 JAPANESE HARMONY");
    const url = new URL(rakutenSearchUrl({ RAKUTEN_APPLICATION_ID: "app-uuid" }, "響"));
    assert.equal(url.pathname, "/ichibams/api/IchibaItem/Search/20260701");
    assert.equal(url.searchParams.get("applicationId"), "app-uuid");
    assert.equal(url.searchParams.get("accessKey"), null);

    const seen: Array<Record<string, string>> = [];
    const ctx: CollectContext = {
      products: [p],
      env: { RAKUTEN_APPLICATION_ID: "app-uuid", RAKUTEN_ACCESS_KEY: "pk_test", RAKUTEN_REFERER: "https://example.vercel.app/" },
      log: { info() {}, warn() {} },
      fetch: async (_url, init) => {
        seen.push(Object.fromEntries(new Headers(init?.headers).entries()));
        return Response.json({ Items: [item] });
      },
    };
    const offers = await rakutenCollector.collect(ctx);
    assert.equal(offers.length, 1);
    assert.equal(seen[0].accesskey, "pk_test");
    assert.equal(seen[0].referer, "https://example.vercel.app/");
  });

  it("키가 없으면 바로 실패한다", async () => {
    await assert.rejects(
      rakutenCollector.collect({ products: [], env: {}, log: { info() {}, warn() {} }, fetch: async () => new Response() }),
      /RAKUTEN_APPLICATION_ID/,
    );
  });
});
