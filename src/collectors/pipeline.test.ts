import assert from "node:assert/strict";
import { describe, it } from "node:test";
import catalogJson from "../../data/catalog.json";
import { buildNameAliases, toMatchProducts, type CatalogEntry } from "../catalog/aliases";
import { createMatcher } from "../catalog/match";
import { judgeRun, kstDate, matchOffers, normalizeJan } from "./pipeline";
import type { RawOffer } from "./types";

const catalog = catalogJson as CatalogEntry[];
const matcher = createMatcher(toMatchProducts(catalog), buildNameAliases(catalog));
const none = { skus: new Set<string>(), jans: new Set<string>() };

function offer(partial: Partial<RawOffer> & Pick<RawOffer, "sku" | "name">): RawOffer {
  return { price: 1000, currency: "JPY", ...partial };
}

describe("matchOffers", () => {
  it("100종에 묶이는 상품만 남기고 나머지는 버린다", () => {
    const r = matchOffers(
      "rakuten_ichiba",
      [
        offer({ sku: "a:1", name: "サントリー 響 JAPANESE HARMONY 43度 700ml 箱付" }),
        offer({ sku: "a:2", name: "サントリー 角瓶 700ml" }), // 100종 밖
        offer({ sku: "a:3", name: "響 JAPANESE HARMONY 700ml 3本セット" }), // 세트
      ],
      matcher,
      none,
      new Set(),
    );
    assert.deepEqual(
      r.matched.map((m) => [m.productId, m.offer.sku]),
      [["hibiki-japanese-harmony-700", "a:1"]],
    );
    assert.deepEqual(r.stats, { fetched: 3, matched: 1, productsCovered: 1 });
  });

  it("같은 매장·SKU가 겹치면 처음 것만 쓰고, 매장이 다르면 따로 남긴다", () => {
    const name = "サントリー 山崎12年 700ml";
    const r = matchOffers(
      "rakuten_ichiba",
      [
        offer({ sku: "x", name, price: 30000, store: { code: "s1", name: "가게1" } }),
        offer({ sku: "x", name, price: 31000, store: { code: "s1", name: "가게1" } }),
        offer({ sku: "x", name, price: 32000, store: { code: "s2", name: "가게2" } }),
      ],
      matcher,
      none,
      new Set(),
    );
    assert.deepEqual(
      r.matched.map((m) => m.offer.price),
      [30000, 32000],
    );
    assert.equal(r.stores.length, 2);
    assert.equal(r.stats.productsCovered, 1);
  });

  it("가격이 0 이하이거나 숫자가 아니면 버린다", () => {
    const name = "サントリー 山崎12年 700ml";
    const r = matchOffers(
      "shilla_dfs",
      [offer({ sku: "1", name, price: 0 }), offer({ sku: "2", name, price: NaN })],
      matcher,
      none,
      new Set(),
    );
    assert.equal(r.matched.length, 0);
  });

  it("새 SKU·JAN은 출처 전용 별칭 후보가 되고, 이미 있는 것은 건너뛴다", () => {
    const name = "サントリー 山崎12年 700ml";
    const r = matchOffers(
      "rakuten_ichiba",
      [
        offer({ sku: "new", name, jan: "4901777-123456" }), // 하이픈 섞인 JAN도 숫자만
        offer({ sku: "old", name, jan: "4901777000000", store: { code: "s9", name: "가게" } }),
      ],
      matcher,
      { skus: new Set(["old"]), jans: new Set(["4901777000000"]) },
      new Set(),
    );
    assert.deepEqual(r.newAliases, [
      { productId: "yamazaki-12-700", sourceId: "rakuten_ichiba", kind: "source_sku", value: "new" },
      { productId: "yamazaki-12-700", sourceId: "rakuten_ichiba", kind: "jan", value: "4901777123456" },
    ]);
  });

  it("이미지가 없는 제품만, 제품마다 처음 이미지를 후보로 고른다", () => {
    const name = "サントリー 山崎12年 700ml";
    const r = matchOffers(
      "rakuten_ichiba",
      [
        offer({ sku: "1", name, imageUrl: "https://img/1.jpg", url: "https://item/1" }),
        offer({ sku: "2", name, imageUrl: "https://img/2.jpg" }),
        offer({ sku: "3", name: "サントリー 響 JAPANESE HARMONY 700ml", imageUrl: "https://img/3.jpg" }),
      ],
      matcher,
      none,
      new Set(["yamazaki-12-700"]),
    );
    assert.deepEqual(r.images, [{ productId: "yamazaki-12-700", imageUrl: "https://img/1.jpg", pageUrl: "https://item/1" }]);
  });
});

describe("normalizeJan", () => {
  it("13자리·8자리 숫자만 JAN으로 본다", () => {
    assert.equal(normalizeJan("4901777317123"), "4901777317123");
    assert.equal(normalizeJan("12345678"), "12345678");
    assert.equal(normalizeJan("12345"), null);
    assert.equal(normalizeJan(null), null);
  });
});

describe("kstDate", () => {
  it("03:00 KST 실행(18:00 UTC)은 다음 날 KST 날짜가 된다", () => {
    assert.equal(kstDate(new Date("2026-12-17T18:00:00Z")), "2026-12-18");
    assert.equal(kstDate(new Date("2026-12-17T14:59:59Z")), "2026-12-17");
  });
});

describe("judgeRun", () => {
  it("오류·0개면 failed", () => {
    assert.equal(judgeRun({ fetched: 10, productsCovered: 5 }, "boom", null).status, "failed");
    assert.equal(judgeRun({ fetched: 0, productsCovered: 0 }, null, null).status, "failed");
    assert.equal(judgeRun({ fetched: 10, productsCovered: 0 }, null, null).status, "failed");
  });

  it("직전 성공 실행의 절반 미만이면 partial, 아니면 ok", () => {
    assert.equal(judgeRun({ fetched: 100, productsCovered: 20 }, null, 50).status, "partial");
    assert.equal(judgeRun({ fetched: 100, productsCovered: 25 }, null, 50).status, "ok");
    assert.equal(judgeRun({ fetched: 100, productsCovered: 3 }, null, null).status, "ok");
  });
});
