import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { planAirport, type AirportDecisions, type AirportProduct } from "./airportItems";
import { hanedaCollector, parseJdfPage } from "./japanDutyFree";
import { kixCollector, parseKixPage } from "./kix";
import type { CollectContext, RawOffer } from "./types";

// 2027-01-01 사이트 화면의 상품 칸에서 필요한 부분만 남긴 것
const kixTile = (sku: string, name: string, prices: number[]) => `
<div class="product" data-pid="${sku}" data-stock="202">
  <div class="brand-name">SUNTORY WHISKY</div>
  <a class="link tile-name-link" href="/en/item-${sku}.html"><h3>
     ${name}
  </h3></a>
  <div class="price"><div class="price-label d-none">Duty Free Price:</div>
  ${prices.map((p) => `<span class="price-value "><span class="value" content="${p}">\n &yen; ${p.toLocaleString("en-US")}\n</span></span>`).join("")}
  </div>
</div>`;
const kixPage = (tiles: string[], total: number) => `${tiles.join("")}<div>Showing 24 of ${total} items</div>`;

const jdfTile = (sku: string, name: string, detail: string, price: string) => `<li>
  <a id="x" class="productItem_link" href="/haneda/jp/goodsDetail.aspx?sCD=${sku}">
  <p class="goods_brand" wovn-ignore>SUNTORY</p>
  <p class="goods_name" wovn-ignore>
     ${name}
  </p>
  <p class="goods_detail" wovn-ignore>${detail}</p>
  <p class="goods_price" wovn-ignore>&yen;${price}</p>
  <p class="goods_id">${sku}</p></a></li>`;
const jdfPage = (tiles: string[], total: number) => `<p>1件～100件（全${total}件）</p><ul class="productItem_port" id="js_listProduct">${tiles.join("")}</ul>`;

const ctx = (bodies: string[], urls: string[] = []): CollectContext => ({
  products: [],
  env: {},
  log: { info() {}, warn() {} },
  fetch: async (url) => {
    urls.push(url);
    return new Response(bodies[urls.length - 1] ?? "");
  },
});

describe("간사이 목록", () => {
  it("이름·용량·면세 가격·상품 주소를 읽는다", () => {
    const p = parseKixPage(kixPage([kixTile("2215100116", "HAKUSHU Japanese Forest 700ml", [19000])], 79), "whisky");
    assert.equal(p.total, 79);
    assert.deepEqual(p.offers, [
      {
        sku: "2215100116",
        name: "HAKUSHU Japanese Forest 700ml",
        price: 19000,
        listPrice: null,
        currency: "JPY",
        taxIncluded: false,
        url: "https://www.kixdutyfree.jp/en/item-2215100116.html",
        category: "whisky",
        volumeMl: 700,
      },
    ]);
  });
  it("가격이 둘이면 낮은 쪽이 행사가, 높은 쪽이 정가", () => {
    const [o] = parseKixPage(kixPage([kixTile("1", "M&amp;C 750ml", [9000, 7500])], 1)).offers;
    assert.equal(o.name, "M&C 750ml");
    assert.equal(o.price, 7500);
    assert.equal(o.listPrice, 9000);
  });
  it("전체 수만큼 쪽을 넘기고, 모자라면 오류를 낸다", async () => {
    const t = (n: string) => kixTile(n, `A${n} 700ml`, [1000]);
    const urls: string[] = [];
    const one = [kixPage([t("11")], 1), kixPage([t("12")], 1), kixPage([t("13")], 1)];
    const offers = await kixCollector.collect(ctx([kixPage([t("1"), t("2")], 3), kixPage([t("3")], 3), ...one], urls));
    assert.equal(offers.length, 6);
    assert.match(urls[1], /start=2&sz=24$/);
    await assert.rejects(kixCollector.collect(ctx([kixPage([t("1")], 3), ""])), /3개 중 1개/);
  });
});

describe("하네다·나리타 목록", () => {
  it("용량은 이름이나 설명에서, 전각 글자는 반각으로", () => {
    const [a, b] = parseJdfPage(
      jdfPage([jdfTile("5201230195", "サントリーウイスキー　知多", "700ml", "5,700"), jdfTile("5201260905", "獺祭 未来へ 農家と共に 720ｍｌ", "", "19,900")], 257),
    ).offers;
    assert.equal(a.name, "サントリーウイスキー 知多");
    assert.equal(a.volumeMl, 700);
    assert.equal(a.price, 5700);
    assert.equal(a.taxIncluded, false);
    assert.equal(a.url, "https://duty-free-japan.jp/haneda/jp/goodsDetail.aspx?sCD=5201230195");
    assert.equal(b.volumeMl, 720);
  });
  it("행사 중이면 통상 면세 가격을 정가로 남긴다", () => {
    const [o] = parseJdfPage(jdfPage([jdfTile("1", "X", "375ml 通常免税価格￥87,450 ⇒ キャンペーン価格￥43,725", "43,725")], 1)).offers;
    assert.equal(o.price, 43725);
    assert.equal(o.listPrice, 87450);
  });
  it("가격 글자가 바뀌면 오류, 구조가 바뀌어 하나도 못 읽어도 오류", async () => {
    assert.throws(() => parseJdfPage(jdfPage([jdfTile("1", "X", "", "1,000(税込)")], 1)), /표기가 바뀜/);
    await assert.rejects(hanedaCollector.collect(ctx(["<html></html>"])), /0개만 읽음/);
  });
});

describe("확인한 공항 상품만 저장", () => {
  const o = (sku: string, name: string, volumeMl: number | null = 700): RawOffer => ({ sku, name, price: 1000, currency: "JPY", taxIncluded: false, volumeMl });
  const forest: AirportProduct = { id: "airport-forest-700", category: "whisky", brand: "하쿠슈", nameKo: "하쿠슈 재패니즈 포레스트", nameJa: null, nameEn: null, volumeMl: 700, ageYears: null };
  const decisions: AirportDecisions = {
    "1": ["CHITA 700ml", "suntory-chita-700"],
    "2": ["Tumbler", null],
    "3": ["FOREST", "airport-forest-700"],
    "4": ["GONE", "no-such"],
  };
  const db = [{ id: "suntory-chita-700", volumeMl: 700 }];
  const plan = (offers: RawOffer[], existing = db) => planAirport(offers, decisions, [forest], existing);

  it("연결한 상품은 저장하고 별칭은 만들지 않는다", () => {
    const { result, review } = plan([o("1", "chita  700ml"), o("2", "Tumbler"), o("1", "CHITA 700ml")]);
    assert.deepEqual(result.matched.map((m) => m.productId), ["suntory-chita-700"]);
    assert.deepEqual(result.newAliases, []);
    assert.deepEqual(review, []);
  });
  it("처음 본 상품, 이름·용량이 바뀐 상품, 없는 술은 저장하지 않고 알린다", () => {
    const { result, review } = plan([o("9", "NEW"), o("1", "CHITA Sherry"), o("3", "FOREST", 500), o("4", "GONE")]);
    assert.equal(result.matched.length, 0);
    assert.equal(result.newProducts.length, 0);
    assert.deepEqual(review.map((r) => r.reason), ["new", "renamed", "volume", "unknown_product"]);
  });
  it("확인한 한정판은 DB에 없을 때만 새로 올린다", () => {
    const first = plan([o("3", "FOREST")]).result;
    assert.deepEqual(first.newProducts.map((p) => [p.id, p.origin, p.isLimited]), [["airport-forest-700", "reviewed", true]]);
    assert.equal(plan([o("3", "FOREST")], [...db, { id: forest.id, volumeMl: 700 }]).result.newProducts.length, 0);
  });
});
