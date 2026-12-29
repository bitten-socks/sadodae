import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LIQUOR_ALLOWANCE, paidYen, summarizeCart, summarizeKorea, type CartLine } from "./dutyFree";

// 1엔 = 10원, 1달러 = 1,000원 → ¥100 = $1
const FX_JPY = 10;
const FX_USD = 1000;

function line(p: Partial<CartLine>): CartLine {
  return {
    key: Math.random().toString(36),
    productId: "p",
    nameKo: "제품",
    volumeMl: 700,
    yen: 11000,
    taxIncluded: true,
    taxRefund: true,
    domesticKrw: 150_000,
    domesticLabel: "국내 판매가",
    ...p,
  };
}

describe("면세 한도", () => {
  it("관세청 기준값", () => {
    assert.equal(LIQUOR_ALLOWANCE.volumeMl, 2000);
    assert.equal(LIQUOR_ALLOWANCE.usd, 400);
  });

  it("낸 돈: 면세 받으면 세금 뺀 값, 아니면 세금 포함", () => {
    assert.equal(Math.round(paidYen({ yen: 11000, taxIncluded: true, taxRefund: true })), 10000);
    assert.equal(Math.round(paidYen({ yen: 11000, taxIncluded: true, taxRefund: false })), 11000);
    assert.equal(Math.round(paidYen({ yen: 10000, taxIncluded: false, taxRefund: false })), 11000);
  });

  it("경계: 2,000ml·$400 정확히는 면세 범위 안", () => {
    // 면세 받은 ¥10,000 × 4 = ¥40,000 = $400, 500ml × 4 = 2L
    const s = summarizeCart([1, 2, 3, 4].map(() => line({ volumeMl: 500 })), FX_JPY, FX_USD);
    assert.equal(s.volumeMl, 2000);
    assert.equal(Math.round(s.paidUsd * 100) / 100, 400);
    assert.equal(s.over, false);
    assert.equal(s.remainingMl, 0);
  });

  it("용량만 넘어도 범위 밖", () => {
    const s = summarizeCart([line({ volumeMl: 1000 }), line({ volumeMl: 1001, yen: 1100 })], FX_JPY, FX_USD);
    assert.equal(s.overVolume, true);
    assert.equal(s.overUsd, false);
    assert.equal(s.over, true);
    assert.equal(s.remainingMl, -1);
  });

  it("금액만 넘어도 범위 밖 (면세 못 받으면 세금 포함 금액으로)", () => {
    // 세금 포함 ¥44,000 → 면세 받으면 ¥40,000 = $400 (안), 못 받으면 $440 (밖)
    assert.equal(summarizeCart([line({ yen: 44000 })], FX_JPY, FX_USD).over, false);
    const s = summarizeCart([line({ yen: 44000, taxRefund: false })], FX_JPY, FX_USD);
    assert.equal(s.overUsd, true);
    assert.equal(s.overVolume, false);
  });

  it("절약 합계: 국내 가격 없는 병은 빼고 따로 센다", () => {
    const s = summarizeCart(
      [line({}), line({ domesticKrw: 250_000, yen: 22000 }), line({ domesticKrw: null, yen: 5500 })],
      FX_JPY,
      FX_USD,
    );
    // 비교 가능: 국내 40만 원, 낸 돈 10만 + 20만 = 30만 원 → 25%
    assert.equal(s.savings.domesticKrw, 400_000);
    assert.equal(Math.round(s.savings.paidKrw), 300_000);
    assert.equal(Math.round(s.savings.amount), 100_000);
    assert.equal(s.savings.rate!.toFixed(2), "0.25");
    assert.equal(s.savings.excluded, 1);
    // 한도 계산에는 국내 가격 없는 병도 들어간다
    assert.equal(s.volumeMl, 2100);
    assert.equal(Math.round(s.paidKrw), 350_000);
  });

  it("절약 기준은 국내 판매가만: 면세점가로 담았던 술은 빼고 면세점가와 따로 견준다", () => {
    const s = summarizeCart([line({ dutyFreeKrw: 125_000 }), line({ domesticKrw: 200_000, domesticLabel: "면세점가" }), line({ domesticLabel: undefined })], FX_JPY, FX_USD);
    assert.deepEqual([s.savings.domesticKrw, s.savings.excluded], [150_000, 2]);
    assert.deepEqual([s.vsDutyFree?.baseKrw, Math.round(s.vsDutyFree!.paidKrw), s.vsDutyFree?.count], [325_000, 200_000, 2]);
  });

  it("한국에서 담은 술은 면세 한도에 넣지 않고 따로 합계를 낸다", () => {
    const base = { productId: "p", nameKo: "술", volumeMl: 700, taxIncluded: true, taxRefund: true };
    const lines = [
      { ...base, key: "jp", yen: 11_000, domesticKrw: 200_000 },
      { ...base, key: "k1", yen: 0, won: 80_000, domesticKrw: 100_000, japanKrw: null },
      { ...base, key: "k2", yen: 0, won: 50_000, domesticKrw: null, japanKrw: 40_000 },
    ];
    const jp = summarizeCart(lines, FX_JPY, FX_USD);
    assert.deepEqual([jp.count, jp.volumeMl], [1, 700]);
    assert.deepEqual(summarizeKorea(lines), {
      count: 2,
      paidKrw: 130_000,
      retail: { baseKrw: 100_000, paidKrw: 80_000 },
      japan: { baseKrw: 40_000, paidKrw: 50_000 },
    });
  });

  it("일본 1병 + 한국 면세점 1병은 한 한도로 합친다", () => {
    const base = { productId: "p", nameKo: "술", taxIncluded: true, taxRefund: true };
    const lines = [
      { ...base, key: "jp", volumeMl: 700, yen: 11_000, domesticKrw: null },
      { ...base, key: "df", volumeMl: 1000, yen: 0, usd: 100, domesticKrw: 200_000, domesticLabel: "국내 판매가" },
    ];
    const s = summarizeCart(lines, FX_JPY, FX_USD);
    assert.deepEqual([s.count, s.dutyFreeCount, s.volumeMl, s.over], [2, 1, 1700, false]);
    assert.equal(Math.round(s.paidKrw), Math.round(10_000 * FX_JPY + 100 * FX_USD));
    assert.equal(Math.round(s.savings.paidKrw), 100 * FX_USD);
    assert.equal(s.savings.excluded, 1);
    // 각각은 한도 안이어도 합치면 넘는다
    const over = summarizeCart([lines[0], lines[1], { ...lines[1], key: "df2", volumeMl: 500 }], FX_JPY, FX_USD);
    assert.deepEqual([over.volumeMl, over.overVolume], [2200, true]);
    assert.equal(summarizeKorea(lines).count, 0);
  });

  it("빈 담기", () => {
    const s = summarizeCart([], FX_JPY, FX_USD);
    assert.equal(s.count, 0);
    assert.equal(s.over, false);
    assert.equal(s.savings.rate, null);
  });
});
