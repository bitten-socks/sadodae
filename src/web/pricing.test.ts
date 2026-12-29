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
  parseFilter,
  placesFor,
  priceBand,
  sortItems,
  suggestedYen,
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
  it("국내 원화 기준 경계 99,999 / 100,000 / 199,999 / 200,000", () => {
    assert.equal(priceBand(item({ domestic: dom(99_999) })), 1);
    assert.equal(priceBand(item({ domestic: dom(100_000) })), 2);
    assert.equal(priceBand(item({ domestic: dom(199_999) })), 2);
    assert.equal(priceBand(item({ domestic: dom(200_000) })), 3);
    assert.equal(priceBand(item({ domestic: dom(399_999) })), 3);
    assert.equal(priceBand(item({ domestic: dom(400_000) })), 4);
  });
  it("국내 가격이 없으면 카탈로그 추정 가격대", () => {
    assert.equal(priceBand(item({ priceBandEst: "A" })), 1);
    assert.equal(priceBand(item({ priceBandEst: "C" })), 3);
    // 국내 가격이 있으면 추정보다 우선
    assert.equal(priceBand(item({ priceBandEst: "C", domestic: dom(50_000) })), 1);
  });
});

describe("목록·추천", () => {
  const jp = (savingsRate: number | null) => ({ status: "fair" as const, savingsRate, storeName: "A", priceYen: 1, taxFreeYen: 1, krw: 1, observedOn: "2026-12-21" });
  const items = [
    item({ id: "wine", category: "wine", nameKo: "모엣", domestic: dom(60_000) }),
    item({ id: "lagavulin", nameKo: "라가불린 16년", domestic: dom(130_000) }),
    item({ id: "hibiki", nameKo: "히비키", japanCities: ["osaka"] }),
    item({ id: "none", nameKo: "아벨라워" }),
    item({ id: "dassai", category: "sake", nameKo: "닷사이 45", domestic: dom(500_000) }),
  ];
  const f = { category: null, band: null, sort: "name" as const };
  it("가격이 없는 술은 빼고, 전체에서는 와인을 수로만 알린다", () => {
    const all = filterItems(items, f);
    assert.deepEqual([all.shown.map((i) => i.id), all.hiddenWines], [["lagavulin", "hibiki", "dassai"], 1]);
    const wine = filterItems(items, { ...f, category: "wine" });
    assert.deepEqual([wine.shown.map((i) => i.id), wine.hiddenWines], [["wine"], 0]);
    assert.deepEqual(filterItems(items, { ...f, band: 4 }).shown.map((i) => i.id), ["dassai"]);
  });
  it("국내 비싼 순: 국내 가격 없는 것은 뒤", () => {
    assert.deepEqual(sortItems(items, "price").map((i) => i.id), ["dassai", "lagavulin", "wine", "none", "hibiki"]);
  });
  it("일본 싼 순: 카드에 적히는 비교(국내 판매가, 없으면 면세점가)대로, 나머지는 가나다순", () => {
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
    assert.deepEqual([sortItems([b, a], "price", "dutyfree")[0].id, sortItems([b, a], "price", "korea")[0].id], ["a", "b"]);
  });
  it("국내 가격 메뉴는 국내 판매가 50종부터", () => {
    assert.equal(placesFor(49).some((p) => p.id === "korea"), false);
    assert.equal(placesFor(50).some((p) => p.id === "korea"), true);
  });
  it("추천: 국내·일본 가격이 모두 있고 더 싼 술만, 싼 비율 순", () => {
    const d = dom(100_000);
    const deals = [
      item({ id: "a", domestic: d, japan: jp(0.1) }),
      item({ id: "b", domestic: d, japan: jp(0.4) }),
      item({ id: "비쌈", domestic: d, japan: jp(-0.1) }),
      item({ id: "같음", domestic: d, japan: jp(0) }),
      item({ id: "국내 없음", japan: jp(null) }),
      item({ id: "일본 없음", domestic: d }),
    ];
    assert.deepEqual(topDeals(deals).map((i) => i.id), ["b", "a"]);
    assert.equal(topDeals(deals, 1).length, 1);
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

describe("카드 가격 하나 (시세 고르기)", () => {
  const free = { krw: 100_000, sourceName: "신라면세점", price: 70, currency: "USD", observedOn: "2026-12-27", url: null };
  const retail = { ...free, krw: 120_000, sourceName: "국내 판매가", price: 120_000, currency: "KRW" };
  const japan = { status: "fair" as const, savingsRate: 0.3, storeName: "매장", priceYen: 7_700, taxFreeYen: 7_000, krw: 70_000, observedOn: "2026-12-27" };
  const base = { dutyFree: free, retail: null, japan: null, japanCities: [] };

  const text = (p: ReturnType<typeof cardPrice>) => p.lines.map((l) => l.text);

  it("장소를 바꿔도 첫 줄은 국내 판매가와 비교한다", () => {
    const all = { ...base, retail, japan };
    const jp = cardPrice(all, "fukuoka", FX);
    assert.deepEqual([jp.main, text(jp), jp.lines[0].good, jp.fair], ["¥7,700", ["면세 받으면 국내보다 42% 저렴"], true, true]);
    const df = cardPrice(all, "dutyfree", FX);
    assert.deepEqual([df.main, df.note, text(df)], ["10만 원", "$70", ["국내보다 17% 저렴", "일본이 3만 원 더 싸요"]]);
    const kr = cardPrice({ ...all, retail: { ...retail, stores: { count: 3, min: 110_000, max: 130_000 } } }, "korea", FX);
    assert.deepEqual([kr.main, text(kr)], ["12만 원", ["매장 3곳 (11만 원~13만 원)", "일본에서는 7만 원"]]);
  });
  it("국내 판매가가 없으면 비교한 곳의 이름을 밝히고, 그것도 없으면 모으는 중", () => {
    assert.deepEqual(text(cardPrice({ ...base, japan }, "fukuoka", FX)), ["면세 받으면 면세점보다 30% 저렴"]);
    assert.deepEqual(text(cardPrice({ ...base, japan: { ...japan, krw: 80_000 } }, "dutyfree", FX)), ["일본보다 25% 비쌈"]);
    assert.deepEqual(text(cardPrice(base, "dutyfree", FX)), ["국내 판매가 모으는 중"]);
    assert.deepEqual(text(cardPrice({ ...base, dutyFree: null, japan }, "fukuoka", FX)), ["국내 판매가 모으는 중"]);
    assert.deepEqual([cardPrice(base, "korea", FX).main, text(cardPrice(base, "korea", FX))], [null, ["참고: 면세점가 10만 원"]]);
  });
  it("일본: 면세점이 더 싸면 둘째 줄, 매장이 두 곳 이상이면 제일 싼 곳", () => {
    const p = cardPrice({ ...base, retail: { ...retail, krw: 150_000 }, japan: { ...japan, krw: 120_000, storeCount: 2, status: "not_fair" } }, "osaka", FX);
    assert.deepEqual([p.note, text(p), p.fair], ["확인된 2곳 중 제일 싼 매장", ["면세 받으면 국내보다 20% 저렴", "면세점이 2만 원 더 싸요"], false]);
    assert.deepEqual(text(cardPrice({ ...base, japan: { ...japan, krw: 100_100 } }, "osaka", FX)), ["면세 받으면 면세점과 비슷"]);
  });
  it("일본: 매장 가격이 없으면 추천 가격(둘 중 싼 쪽 기준), 그것도 안 되면 다른 도시", () => {
    const no = cardPrice({ ...base, retail: { ...retail, krw: 90_000 } }, "fukuoka", FX);
    assert.deepEqual([no.main, no.note, text(no)], ["¥7,920", "이하면 추천", ["국내 판매가 9만 원"]]);
    assert.deepEqual(text(cardPrice({ ...base, dutyFree: null, japanCities: ["tokyo"] }, "fukuoka", FX)), ["도쿄에는 가격이 있어요"]);
    assert.equal(cardPrice(base, "fukuoka", null).main, null);
  });
});
