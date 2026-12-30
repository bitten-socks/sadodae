import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  basisOf,
  cardPrice,
  chartPoints,
  checkKrwPrice,
  checkShelfPrice,
  daysAgo,
  domesticLabel,
  retailNote,
  filterItems,
  fmtKrwShort,
  isPlace,
  kindQuery,
  parseFilter,
  parseKind,
  PLACES,
  priceBand,
  sortItems,
  suggestedYen,
  savedKrw,
  topDeals,
  trendSentence,
  type ListItem,
} from "./pricing";

const FX = 10; // 1엔 = 10원

function item(p: Partial<ListItem>): ListItem {
  return {
    id: "x",
    no: 1,
    category: "whisky",
    subcategory: "scotch",
    brand: "Brand",
    nameKo: "제품",
    nameJa: "製品",
    volumeMl: 700,
    isLimited: false,
    priceBandEst: "B",
    imageUrl: null,
    imageSource: null,
    multiBottle: false,
    domestic: null,
    dutyFree: null,
    retail: null,
    retailPromo: null,
    domestic90d: null,
    japan: null,
    japanCities: [],
    ...p,
  };
}
const dom = (krw: number) => ({ krw, sourceName: "신라면세점", price: krw / 1000, currency: "USD", observedOn: "2026-12-21", url: null });

describe("제안가", () => {
  it("국내 15만 원 → 면세가 ¥12,000 이하, 세금 포함 ¥13,200 이하면 20% 이득", () => {
    assert.deepEqual(suggestedYen(150_000, FX), { taxFree: 12000, taxIncluded: 13200 });
  });
  it("엔 단위는 내림 (제안가대로 사면 늘 20% 이상)", () => {
    const s = suggestedYen(97_112.61, 8.3285);
    assert.equal(s.taxFree, 9328);
    assert.ok(checkShelfPrice(s.taxIncluded, true, 97_112.61, 8.3285).fairTaxFree);
  });
  it("딱 떨어지는 제안가를 그대로 넣어도 적정가 (부동소수 오차)", () => {
    const s = suggestedYen(110_000, 10);
    assert.equal(s.taxIncluded, 9680);
    assert.ok(checkShelfPrice(s.taxIncluded, true, 110_000, 10).fairTaxFree);
  });
});

describe("매대 가격 확인", () => {
  it("세금 포함 ¥11,000 → 면세 시 33%, 면세 없이 27% (국내 15만 원)", () => {
    const c = checkShelfPrice(11000, true, 150_000, FX);
    assert.equal(Math.round(c.taxFreeYen), 10000);
    assert.equal(Math.round(c.krwTaxFree), 100_000);
    assert.equal(Math.round(c.krwWithTax), 110_000);
    assert.equal(c.savingsTaxFree!.toFixed(4), "0.3333");
    assert.equal(c.savingsWithTax!.toFixed(4), "0.2667");
    assert.equal(c.fairTaxFree, true);
    assert.equal(c.fairWithTax, true);
  });
  it("세금 별도 ¥10,000은 세금 포함 ¥11,000과 같다", () => {
    const a = checkShelfPrice(10000, false, 150_000, FX);
    assert.equal(Math.round(a.taxIncludedYen), 11000);
    assert.equal(a.taxFreeYen, 10000);
  });
  it("경계: 면세가 정확히 20%면 적정가, 면세 없이는 아님", () => {
    const c = checkShelfPrice(13200, true, 150_000, FX);
    assert.equal(c.fairTaxFree, true);
    assert.equal(c.fairWithTax, false);
  });
  it("국내 가격이 없으면 환산만", () => {
    const c = checkShelfPrice(11000, true, null, FX);
    assert.equal(c.savingsTaxFree, null);
    assert.equal(c.fairTaxFree, false);
    assert.equal(Math.round(c.krwWithTax), 110_000);
  });
});

describe("가격대", () => {
  it("원화 기준 경계 99,999 / 100,000 / 199,999 / 200,000", () => {
    assert.equal(priceBand(99_999), 1);
    assert.equal(priceBand(100_000), 2);
    assert.equal(priceBand(199_999), 2);
    assert.equal(priceBand(200_000), 3);
    assert.equal(priceBand(399_999), 3);
    assert.equal(priceBand(400_000), 4);
  });
});

describe("목록·추천", () => {
  const jp = (savingsRate: number | null) => ({ status: "fair" as const, savingsRate, storeName: "A", priceYen: 1, taxFreeYen: 1, krw: 1, observedOn: "2026-12-21" });
  const items = [
    item({ id: "wine", category: "wine", nameKo: "모엣", retail: dom(60_000) }),
    item({ id: "lagavulin", nameKo: "라가불린 16년", retail: dom(130_000) }),
    item({ id: "hibiki", nameKo: "히비키", dutyFree: dom(90_000), japanCities: ["osaka"] }),
    item({ id: "none", nameKo: "아벨라워" }),
    item({ id: "dassai", category: "sake", nameKo: "닷사이 45", retail: dom(500_000) }),
  ];
  const f = { category: null, band: null, sort: "name" as const };
  it("고른 가격이 있는 술만, 전체에서는 와인을 수로만 알린다", () => {
    const all = filterItems(items, f);
    assert.deepEqual([all.shown.map((i) => i.id), all.hiddenWines], [["lagavulin", "dassai"], 1]);
    assert.deepEqual(filterItems(items, f, "dutyfree").shown.map((i) => i.id), ["hibiki"]);
    const wine = filterItems(items, { ...f, category: "wine" });
    assert.deepEqual([wine.shown.map((i) => i.id), wine.hiddenWines], [["wine"], 0]);
    assert.deepEqual(filterItems(items, { ...f, band: 4 }).shown.map((i) => i.id), ["dassai"]);
  });
  it("국내 비싼 순: 국내 가격 없는 것은 뒤", () => {
    assert.deepEqual(sortItems(items, "price").map((i) => i.id), ["dassai", "lagavulin", "wine", "none", "hibiki"]);
  });
  it("일본 싼 순: 국내 판매가(없으면 면세점가)와 비교해, 나머지는 가나다순", () => {
    const j = (krw: number) => ({ ...jp(null), krw });
    const free = dom(100_000);
    const more = [
      ...items,
      item({ id: "면세점보다 10%", dutyFree: free, japan: j(90_000) }),
      item({ id: "국내보다 40%", dutyFree: free, retail: dom(200_000), japan: j(120_000) }),
      item({ id: "비교 없음", japan: j(1) }),
    ];
    assert.deepEqual(sortItems(more, "japan").map((i) => i.id).slice(0, 4), ["국내보다 40%", "면세점보다 10%", "비교 없음", "dassai"]);
  });
  it("비싼 순: 면세점을 고르면 면세점가로", () => {
    const a = item({ id: "a", dutyFree: dom(300_000), retail: dom(100_000), domestic: dom(100_000) });
    const b = item({ id: "b", dutyFree: dom(200_000), domestic: dom(200_000) });
    assert.deepEqual([sortItems([b, a], "price", "dutyfree")[0].id, sortItems([a, b], "price", "retail")[0].id], ["a", "a"]);
  });
  it("사는 곳에 국내 주류매장이 있고, 표시할 가격은 면세점에서 살 때만 면세점가가 기본", () => {
    assert.equal(PLACES.some((p) => p.id === "korea"), true);
    assert.equal(PLACES.some((p) => p.label.includes("가격")), false);
    assert.deepEqual([parseKind(undefined, "fukuoka"), parseKind(undefined, "korea"), parseKind(undefined, "dutyfree"), parseKind("x", "tokyo")], ["retail", "retail", "dutyfree", "retail"]);
    assert.deepEqual([parseKind("dutyfree", "fukuoka"), kindQuery("dutyfree", "fukuoka"), kindQuery("retail", "fukuoka"), kindQuery("retail", "dutyfree")], ["dutyfree", "&price=dutyfree", "", "&price=retail"]);
  });
  it("추천: 국내 판매가와 비교해 아끼는 금액 순, 없으면 면세점가와 비교", () => {
    // rate는 면세점가와 국내 판매가 중 싼 쪽과 비교한 값(fair_prices)
    const deal = (id: string, krw: number, rate: number | null, retail: number | null, dutyFree: number | null) =>
      item({ id, japan: { ...jp(rate), krw }, retail: retail == null ? null : dom(retail), dutyFree: dutyFree == null ? null : dom(dutyFree) });
    const deals = [
      deal("비율만 큼", 20_000, 0.5, 40_000, null),
      deal("면세점가만", 100_000, 0.33, null, 150_000),
      deal("시그넷", 184_000, 0.18, 302_000, 224_000),
      deal("면세점이 더 쌈", 100_000, -0.25, 300_000, 80_000),
      deal("같음", 100_000, 0, 100_000, null),
      deal("비교할 가격 없음", 100_000, null, null, null),
      item({ id: "일본 없음", retail: dom(100_000) }),
    ];
    assert.deepEqual(topDeals(deals).map((i) => i.id), ["시그넷", "면세점가만", "비율만 큼"]);
    assert.equal(topDeals(deals, 1).length, 1);
    assert.equal(savedKrw(deals[2]), 118_000);
  });
  it("원화 가격은 국내 판매가·일본 면세가와 각각 비교", () => {
    assert.deepEqual(checkKrwPrice(80_000, 100_000, 64_000), { vsRetail: 1 - 0.8, vsJapan: -0.25 });
    assert.deepEqual(checkKrwPrice(80_000, null, null), { vsRetail: null, vsJapan: null });
  });
  it("잘못된 쿼리는 기본값", () => {
    assert.deepEqual(parseFilter({ c: "beer", band: "9", sort: "x" }), {
      category: null,
      band: null,
      sort: "name",
    });
    assert.deepEqual(parseFilter({ c: "sake", band: "2", sort: "price" }), {
      category: "sake",
      band: 2,
      sort: "price",
    });
  });
  it("판정 기준은 면세점가와 국내 판매가 중 싼 것, 이름은 통화로 구분", () => {
    const free = dom(100_000);
    const retail = { ...dom(130_000), currency: "KRW" };
    assert.equal(basisOf({ dutyFree: free, retail }), free);
    assert.equal(basisOf({ dutyFree: free, retail: { ...retail, krw: 90_000 } })?.krw, 90_000);
    assert.equal(basisOf({ dutyFree: null, retail }), retail);
    assert.equal(basisOf({ dutyFree: null, retail: null }), null);
    assert.deepEqual([domesticLabel(free), domesticLabel(retail)], ["면세점가", "국내 판매가"]);
  });
  it("국내 판매가 설명: 매장 수와 범위, 한두 곳이면 기준", () => {
    assert.equal(retailNote({ count: 1, min: 89_000, max: 89_000 }), "매장 1곳 기준");
    assert.equal(retailNote({ count: 5, min: 79_000, max: 98_000 }), "매장 5곳 (7.9만 원~9.8만 원)");
  });
  it("장소: 일본 세 도시, 한국 매장, 한국 면세점만", () => {
    assert.deepEqual(["fukuoka", "tokyo", "korea", "dutyfree", "nagoya", "", undefined, null].map(isPlace), [true, true, true, true, false, false, false, false]);
  });
});

describe("표기", () => {
  it("짧은 원화", () => {
    assert.equal(fmtKrwShort(97_112), "9.7만 원");
    assert.equal(fmtKrwShort(150_000), "15만 원");
    assert.equal(fmtKrwShort(1_234_567), "123만 원");
    assert.equal(fmtKrwShort(9_500), "9,500원");
  });
  it("며칠 전", () => {
    assert.equal(daysAgo("2026-12-21", "2026-12-21"), "오늘");
    assert.equal(daysAgo("2026-12-20", "2026-12-21"), "어제");
    assert.equal(daysAgo("2026-12-11", "2026-12-21"), "10일 전");
  });
  it("시세 문장", () => {
    assert.equal(trendSentence({ spanDays: 79, shopKrw: 9000, fxKrw: -11000 }), "79일 전보다 −2,000원 = 가게 가격 +9,000원 + 환율 −11,000원");
  });
  it("그래프 좌표: 날짜 간격대로, 값은 위아래로", () => {
    const pts = chartPoints(
      [
        { date: "2026-12-01", value: 10 },
        { date: "2026-12-11", value: 20 },
      ],
      100,
      50,
      0,
    );
    assert.equal(pts, "0.0,50.0 100.0,0.0");
    assert.equal(chartPoints([{ date: "2026-12-01", value: 5 }], 100, 50), "50.0,25.0");
  });
});

describe("카드 가격", () => {
  const free = { ...dom(100_000), price: 70 };
  const retail = { ...dom(120_000), price: 120_000, currency: "KRW", stores: { count: 3, min: 110_000, max: 130_000 } };
  it("일본: 고른 가격과 오늘 환율로 바꾼 엔화만. 국내 판매가가 없다고 면세점가로 채우지 않는다", () => {
    assert.deepEqual(cardPrice({ retail, dutyFree: free }, "fukuoka", FX), { main: "12만 원", note: "국내 판매가", lines: ["엔화로 약 ¥12,000"] });
    assert.deepEqual(cardPrice({ retail: null, dutyFree: free }, "tokyo", FX).main, null);
    assert.deepEqual(cardPrice({ retail, dutyFree: free }, "tokyo", FX, "dutyfree"), { main: "10만 원", note: "면세점가", lines: ["엔화로 약 ¥10,000"] });
    assert.deepEqual(cardPrice({ retail, dutyFree: free }, "tokyo", null).lines, []);
    assert.deepEqual(cardPrice({ retail: null, dutyFree: null }, "osaka", FX), { main: null, note: null, lines: [] });
  });
  it("면세점·국내: 고른 가격이 크게, 다른 가격은 이름과 함께 참고로", () => {
    assert.deepEqual(cardPrice({ retail, dutyFree: free }, "dutyfree", FX), { main: "10만 원", note: "면세점가 $70", lines: ["국내 판매가 12만 원"] });
    assert.deepEqual(cardPrice({ retail, dutyFree: free }, "korea", FX), { main: "12만 원", note: "국내 판매가", lines: ["매장 3곳 (11만 원~13만 원)", "면세점가 10만 원"] });
    assert.deepEqual(cardPrice({ retail: null, dutyFree: free }, "korea", FX), { main: null, note: null, lines: ["면세점가 10만 원"] });
  });
  it("가격대와 비싼 순은 카드에 보이는 가격대로", () => {
    const a = item({ id: "a", retail, dutyFree: { ...free, krw: 90_000 } });
    const band = (b: 1 | 2, kind: "retail" | "dutyfree") => filterItems([a], { category: null, band: b, sort: "name" }, kind).shown.length;
    assert.deepEqual([band(2, "retail"), band(1, "retail"), band(1, "dutyfree")], [1, 0, 1]);
    const b = item({ id: "b", dutyFree: dom(110_000) });
    assert.deepEqual([sortItems([b, a], "price", "retail")[0].id, sortItems([a, b], "price", "dutyfree")[0].id], ["a", "b"]);
  });
});
