import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AIRPORT_SOURCES } from "./airport";
import { computeFairPrices, createFxLookup, daysBetween, taxFreeYen, type FxRow, type Offer } from "./fair";

const ASOF = "2026-12-19";
// 계산하기 쉬운 환율: 1엔 = 10원, 1달러 = 1,000원
const fx: FxRow[] = [
  { date: "2026-10-01", quote: "JPY", krwPerUnit: 9 },
  { date: "2026-10-01", quote: "USD", krwPerUnit: 1000 },
  { date: "2026-12-18", quote: "JPY", krwPerUnit: 10 },
  { date: "2026-12-18", quote: "USD", krwPerUnit: 1000 },
];

function offer(p: Partial<Offer>): Offer {
  return {
    productId: "p1",
    sourceId: "manual_survey",
    sourceName: "직접 조사",
    storeId: 1,
    storeName: "빅카메라 텐진",
    city: "fukuoka",
    sku: "p1",
    date: ASOF,
    currency: "JPY",
    price: 11000,
    taxIncluded: true,
    url: null,
    daily: false,
    ...p,
  };
}
// 국내: 신라 $150 = 150,000원
const shilla = (p: Partial<Offer> = {}) =>
  offer({ sourceId: "shilla_dfs", sourceName: "신라면세점", storeId: null, storeName: null, city: null, currency: "USD", price: 150, taxIncluded: null, sku: "S1", daily: true, ...p });

const run = (offers: Offer[], productIds = ["p1"]) => computeFairPrices({ asOf: ASOF, productIds, offers, fx });
const area = (out: ReturnType<typeof run>, a: string, id = "p1") => out.areas.find((r) => r.productId === id && r.area === a)!;

describe("보조 함수", () => {
  it("면세가: 세금 포함·모름이면 ÷1.1, 세금 별도면 그대로", () => {
    assert.equal(taxFreeYen(11000, true), 10000);
    assert.equal(taxFreeYen(11000, null), 10000);
    assert.equal(taxFreeYen(10000, false), 10000);
  });
  it("환율은 그 날짜 이전 가장 최근 값", () => {
    const at = createFxLookup(fx);
    assert.equal(at("JPY", "2026-12-19"), 10);
    assert.equal(at("JPY", "2026-11-30"), 9);
    assert.equal(at("JPY", "2026-09-30"), null);
    assert.equal(at("KRW", "2026-01-01"), 1);
  });
  it("날짜 차이", () => assert.equal(daysBetween("2026-11-19", "2026-12-19"), 30));
  it("환율이 없으면 멈춘다", () => {
    assert.throws(() => computeFairPrices({ asOf: "2026-09-01", productIds: [], offers: [], fx }));
  });
});

describe("적정가 판정", () => {
  it("면세가 원화가 국내 기준가보다 20% 이상 싸면 적정가", () => {
    // ¥11,000(세금 포함) → 면세 ¥10,000 → 100,000원. 국내 150,000원 → 33% 절약
    const out = run([offer({}), shilla()]);
    const r = area(out, "fukuoka");
    assert.equal(r.status, "fair");
    assert.equal(r.savingsRate, 0.3333);
    assert.equal(r.best?.krw, 100000);
    assert.equal(r.domestic?.krw, 150000);
    assert.equal(area(out, "all").status, "fair");
  });

  it("20% 미만이면 적정가 아님, 경계값 20%는 적정가", () => {
    // 면세 ¥13,000 → 130,000원 → 13.3%
    assert.equal(area(run([offer({ price: 14300 }), shilla()]), "fukuoka").status, "not_fair");
    // 면세 ¥12,000 → 120,000원 → 정확히 20%
    assert.equal(area(run([offer({ price: 13200 }), shilla()]), "fukuoka").status, "fair");
  });

  it("국내 가격이 없으면 보류(no_domestic), 일본 가격이 없으면 보류(no_japan), 둘 다 없으면 no_data", () => {
    assert.equal(area(run([offer({})]), "fukuoka").holdReason, "no_domestic");
    assert.equal(area(run([shilla()]), "all").holdReason, "no_japan");
    const empty = run([]);
    assert.equal(empty.areas.length, 1);
    assert.equal(area(empty, "all").holdReason, "no_data");
  });

  it("일본 조사 가격은 60일 지나면 쓰지 않는다 (60일째는 씀)", () => {
    assert.equal(area(run([offer({ date: "2026-10-20" }), shilla()]), "fukuoka").status, "fair");
    const old = run([offer({ date: "2026-10-19" }), shilla()]);
    assert.equal(old.areas.find((r) => r.area === "fukuoka"), undefined);
    assert.equal(area(old, "all").holdReason, "no_japan");
  });

  it("면세점가와 국내 행사가, 매일 수집하는 일본 가격은 그대로 30일까지", () => {
    const krwPromo = (date: string) => offer({ storeId: 9, city: null, currency: "KRW", price: 90000, sku: "p1:promo", promo: true, date });
    for (const [date, used] of [["2026-11-19", true], ["2026-11-18", false]] as const) {
      assert.equal(area(run([shilla({ date })]), "all").dutyFree != null, used);
      assert.equal(area(run([krwPromo(date)]), "all").retailPromo != null, used);
      assert.equal(area(run([offer({ date, daily: true }), shilla()]), "all").best != null, used);
    }
  });

  it("매일 자동 수집 가격은 그 출처의 최근 수집일에 있는 상품만 쓴다 (내려간 상품 제외)", () => {
    // 더 싼 S2는 12-10 뒤로 수집되지 않음(사이트에서 내려감) → 오늘 있는 S1만 국내 기준가
    const out = run([offer({}), shilla({ date: "2026-12-10", sku: "S2", price: 100 }), shilla()]);
    assert.equal(area(out, "fukuoka").domestic?.krw, 150000);
  });

  it("자동 수집이 하루 실패해도 직전 수집일 가격을 쓴다", () => {
    const out = run([offer({}), shilla({ date: "2026-12-18" })]);
    assert.equal(area(out, "fukuoka").domestic?.observedOn, "2026-12-18");
  });

  it("같은 매장·상품은 가장 최근 가격을 쓴다", () => {
    const out = run([offer({ date: "2026-12-01", price: 8800 }), offer({ price: 11000 }), shilla()]);
    assert.equal(area(out, "fukuoka").best?.priceYen, 11000);
  });

  it("국내 기준가는 면세점가와 국내 판매가 중 싼 쪽", () => {
    const krwStore = offer({ storeId: 9, storeName: "국내 마트", city: null, currency: "KRW", price: 140000, sku: "K1" });
    const r = area(run([offer({}), shilla(), krwStore]), "fukuoka");
    assert.equal(r.domestic?.krw, 140000);
    assert.equal(r.domestic?.sourceName, "국내 판매가"); // 조사한 매장 이름은 내지 않는다
    // 둘로 나눈 값도 함께: 면세점가(달러)와 국내 판매가(원)
    assert.equal(r.retail?.krw, 140000);
    assert.equal(r.dutyFree?.sourceName, "신라면세점");
  });
});

describe("국내 판매가 대표가 (§8-⑪)", () => {
  const krw = (storeId: number | null, price: number, p: Partial<Offer> = {}) =>
    offer({ storeId, storeName: storeId ? `매장${storeId}` : null, city: null, currency: "KRW", price, taxIncluded: null, ...p });
  const retail = (offers: Offer[]) => area(run(offers), "all");

  it("매장마다 최근 가격 하나씩의 가운데 값, 매장 수와 범위", () => {
    const r = retail([krw(1, 50_000, { date: "2026-12-01" }), krw(1, 89_000), krw(2, 79_000), krw(3, 98_000)]);
    assert.equal(r.retail?.krw, 89_000);
    assert.deepEqual([r.retail?.storeCount, r.retail?.minKrw, r.retail?.maxKrw], [3, 79_000, 98_000]);
  });
  it("짝수면 가운데 둘의 평균, 매장을 모르는 가격은 합쳐서 한 곳", () => {
    const r = retail([krw(1, 80_000), krw(null, 60_000, { date: "2026-12-10", sku: "a" }), krw(null, 90_000, { sku: "b" })]);
    assert.equal(r.retail?.storeCount, 2);
    assert.equal(r.retail?.krw, 85_000);
  });
  it("행사가도 가격 하나로 세고, 가장 싼 행사가는 따로도 낸다", () => {
    const r = retail([krw(1, 89_000, { date: "2026-12-01" }), krw(1, 59_000, { promo: true, sku: "p1:promo" })]);
    assert.equal(r.multiBottle, false);
    assert.deepEqual([r.retail?.krw, r.retail?.storeCount, r.retail?.minKrw, r.retail?.maxKrw], [74_000, 1, 59_000, 89_000]);
    assert.deepEqual(r.retailPromo, { krw: 59_000, observedOn: ASOF });
    assert.equal(r.domestic90d?.minKrw, 59_000);
    assert.equal(retail([krw(1, 59_000, { promo: true })]).retail?.krw, 59_000);
    // 정상가 146,900·행사가 117,900인 매장과 행사가 93,900인 매장 → 가운데 117,900, 매장은 2곳
    const two = retail([krw(1, 146_900), krw(1, 117_900, { promo: true, sku: "p1:promo" }), krw(2, 93_900, { promo: true, sku: "p1:promo" })]);
    assert.deepEqual([two.retail?.krw, two.retail?.storeCount], [117_900, 2]);
  });
  it("90일까지 쓴다", () => {
    assert.equal(retail([krw(1, 89_000, { date: "2026-09-20" })]).retail?.krw, 89_000);
    assert.equal(retail([krw(1, 89_000, { date: "2026-09-19" })]).retail, null);
  });
});

describe("매장 간 순위", () => {
  it("도시 최저가 +10% 이내만 적정가, 그 밖은 국내보다 싸도 적정가 아님", () => {
    const out = run([
      offer({ storeId: 1, storeName: "A", price: 11000 }), // 100,000원
      offer({ storeId: 2, storeName: "B", price: 12100 }), // 110,000원 = +10%
      offer({ storeId: 3, storeName: "C", price: 12650 }), // 115,000원 = +15%
      shilla(),
    ]);
    const s = (name: string) => out.stores.find((x) => x.storeName === name)!;
    assert.equal(s("A").fair, true);
    assert.equal(s("B").fair, true);
    assert.equal(s("C").withinCity, false);
    assert.equal(s("C").fair, false);
    assert.ok(s("C").savingsRate! > 0.2);
    assert.equal(area(out, "fukuoka").storeCount, 3);
  });

  it("도시마다 따로, 온라인은 도시에 섞지 않고 'all'은 전체 최저", () => {
    const out = run([
      offer({ storeId: 1, city: "fukuoka", price: 11000 }),
      offer({ storeId: 2, city: "tokyo", price: 13200 }),
      offer({ storeId: 3, city: null, storeName: "아마존 재팬", price: 9900 }),
      shilla(),
    ]);
    assert.equal(area(out, "fukuoka").best?.krw, 100000);
    assert.equal(area(out, "tokyo").best?.krw, 120000);
    assert.equal(area(out, "online").best?.storeName, "아마존 재팬");
    assert.equal(area(out, "all").best?.storeName, "아마존 재팬");
    // 도쿄 매장은 후쿠오카 최저가와 비교하지 않는다
    assert.equal(out.stores.find((s) => s.storeId === 2)?.withinCity, true);
  });
});

describe("여러 병 묶음", () => {
  it("한 매장에 같은 제품 상품이 여럿이면 최저가끼리 비교하고 표시한다", () => {
    const out = run([
      offer({ sku: "risshun", price: 33000 }),
      offer({ sku: "shoman", price: 22000 }),
      shilla({ sku: "A1", price: 480 }),
      shilla({ sku: "A2", price: 250 }),
    ]);
    const r = area(out, "fukuoka");
    assert.equal(r.multiBottle, true);
    assert.equal(r.best?.sku, "shoman");
    assert.equal(r.domestic?.krw, 250000);
    assert.equal(out.stores.length, 1);
  });
  it("매장이 달라서 상품이 여럿인 것은 묶음이 아니다", () => {
    const out = run([offer({ storeId: 1 }), offer({ storeId: 2, sku: "other" }), shilla()]);
    assert.equal(area(out, "fukuoka").multiBottle, false);
  });
});

describe("시세: 가게 몫과 환율 몫", () => {
  it("90일 안 첫 가격 대비 변화를 둘로 나누고, 합은 원화 변화와 같다", () => {
    // 10-01: ¥11,000(면세 ¥10,000) × 9원 = 90,000원 → 오늘: ¥12,100(면세 ¥11,000) × 10원 = 110,000원
    const out = run([offer({ date: "2026-10-01" }), offer({ price: 12100 }), shilla()]);
    const t = area(out, "fukuoka").trend!;
    assert.equal(t.fromOn, "2026-10-01");
    assert.equal(t.spanDays, 79);
    assert.equal(t.shopKrw, 9000); // (11,000 - 10,000) × 9
    assert.equal(t.fxKrw, 11000); // 11,000 × (10 - 9)
    assert.equal(t.shopKrw + t.fxKrw, 110000 - 90000);
  });
  it("관측이 하루뿐이면 시세 없음", () => {
    assert.equal(area(run([offer({}), shilla()]), "fukuoka").trend, null);
  });
  it("90일보다 오래된 가격은 시세에도 쓰지 않는다", () => {
    const out = run([offer({ date: "2026-09-01" }), offer({}), shilla()]);
    assert.equal(area(out, "fukuoka").trend, null);
  });
});

describe("국내 가격 범위 (최근 90일)", () => {
  it("날짜별 국내 최저가를 그날 환율로 바꿔 최저·최고를 낸다", () => {
    const out = run([
      offer({}),
      shilla({ date: "2026-10-01", price: 170 }), // 170,000
      shilla({ date: "2026-12-18", price: 150 }),
      shilla({ date: "2026-12-18", price: 160, sku: "S2" }), // 같은 날은 최저만
    ]);
    assert.deepEqual(area(out, "fukuoka").domestic90d, { minKrw: 150000, maxKrw: 170000, days: 2 });
  });
});

describe("일본 공항 면세점 (§8-⑭)", () => {
  it("공항 가격이 아무리 싸도, 병이 여러 개여도 계산 결과가 그대로다", () => {
    const base = [offer({}), offer({ storeId: 2, city: "osaka", price: 12000 }), shilla()];
    const airport = AIRPORT_SOURCES.flatMap((sourceId) =>
      ["A", "B"].map((sku) => offer({ sourceId, sourceName: sourceId, storeId: null, storeName: null, city: null, sku, price: 100, taxIncluded: false, daily: true })),
    );
    assert.deepEqual(run([...airport, ...base]), run(base));
    // 공항 가격만 있는 술은 가격이 없는 술로 남는다
    assert.equal(area(run(airport), "all").holdReason, "no_data");
  });
});
