import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSections,
  chartPoints,
  checkShelfPrice,
  daysAgo,
  fmtKrwShort,
  parseFilter,
  priceBand,
  sortItems,
  suggestedYen,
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
  it("국내 원화 기준 경계 99,999 / 100,000 / 199,999 / 200,000", () => {
    assert.equal(priceBand(item({ domestic: dom(99_999) })), 1);
    assert.equal(priceBand(item({ domestic: dom(100_000) })), 2);
    assert.equal(priceBand(item({ domestic: dom(199_999) })), 2);
    assert.equal(priceBand(item({ domestic: dom(200_000) })), 3);
  });
  it("국내 가격이 없으면 카탈로그 추정 가격대", () => {
    assert.equal(priceBand(item({ priceBandEst: "A" })), 1);
    assert.equal(priceBand(item({ priceBandEst: "C" })), 3);
    // 국내 가격이 있으면 추정보다 우선
    assert.equal(priceBand(item({ priceBandEst: "C", domestic: dom(50_000) })), 1);
  });
});

describe("정렬·섹션", () => {
  const items = [
    item({ id: "wine", no: 91, category: "wine", subcategory: "champagne", brand: "Moet", domestic: dom(60_000) }),
    item({ id: "scotch-b", no: 44, subcategory: "scotch", brand: "Lagavulin", domestic: dom(130_000) }),
    item({ id: "jp", no: 1, subcategory: "japanese_whisky", brand: "Suntory", domestic: dom(97_000) }),
    item({ id: "scotch-a", no: 41, subcategory: "scotch", brand: "Aberlour" }),
    item({ id: "sake", no: 63, category: "sake", subcategory: "sake", brand: "Dassai", priceBandEst: "A" }),
  ];
  it("기본: 품목 → 소분류(일본→스카치→버번) → 브랜드", () => {
    assert.deepEqual(
      sortItems(items, "brand").map((i) => i.id),
      ["jp", "scotch-a", "scotch-b", "sake", "wine"],
    );
  });
  it("국내 가격순: 비싼 순, 국내 가격 없는 것은 뒤", () => {
    assert.deepEqual(sortItems(items, "price").map((i) => i.id).slice(0, 3), ["scotch-b", "jp", "wine"]);
  });
  it("일본 가격 있는 순: 절약률 높은 순, 나머지는 품목 순", () => {
    const withJapan = [
      ...items,
      item({ id: "j1", no: 2, brand: "Zz", japan: { status: "fair", savingsRate: 0.3, storeName: "A", priceYen: 1, taxFreeYen: 1, krw: 1, observedOn: "2026-12-21" } }),
      item({ id: "j2", no: 3, brand: "Zz", japan: { status: "not_fair", savingsRate: 0.1, storeName: "A", priceYen: 1, taxFreeYen: 1, krw: 1, observedOn: "2026-12-21" } }),
    ];
    assert.deepEqual(sortItems(withJapan, "japan").map((i) => i.id).slice(0, 3), ["j1", "j2", "jp"]);
  });
  it("국내 가격 없는 제품은 '확인 중'으로, 필터는 둘 다에 적용", () => {
    const s = buildSections(items, { category: "whisky", band: null, sort: "brand" });
    assert.deepEqual(s.priced.map((i) => i.id), ["jp", "scotch-b"]);
    assert.deepEqual(s.pending.map((i) => i.id), ["scotch-a"]);
    const b1 = buildSections(items, { category: null, band: 1, sort: "brand" });
    assert.deepEqual(b1.priced.map((i) => i.id), ["jp", "wine"]);
    assert.deepEqual(b1.pending.map((i) => i.id), ["sake"]);
  });
  it("잘못된 쿼리는 기본값", () => {
    assert.deepEqual(parseFilter({ c: "beer", band: "9", sort: "x", city: "nagoya" }), {
      category: null,
      band: null,
      sort: "brand",
      city: "fukuoka",
    });
    assert.deepEqual(parseFilter({ c: "sake", band: "2", sort: "price", city: "tokyo" }), {
      category: "sake",
      band: 2,
      sort: "price",
      city: "tokyo",
    });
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
