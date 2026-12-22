import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MANUAL_HEADER, parseManualCsv, splitCsvLine } from "./manual";

const ids = new Set(["yamazaki-12-700"]);

describe("직접 조사 CSV", () => {
  it("올바른 줄을 읽는다", () => {
    const { rows, errors } = parseManualCsv(
      `${MANUAL_HEADER}\n2026-12-20,yamazaki-12-700,biccamera-tenjin,빅카메라 텐진,fukuoka,16500,JPY,true,,"매대, 1병 남음"\n`,
      ids,
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(rows[0], {
      date: "2026-12-20",
      productId: "yamazaki-12-700",
      storeCode: "biccamera-tenjin",
      storeName: "빅카메라 텐진",
      city: "fukuoka",
      price: 16500,
      currency: "JPY",
      taxIncluded: true,
      url: null,
      note: "매대, 1병 남음",
    });
  });

  it("목록에 없는 술은 new|품목|이름|용량으로 받는다", () => {
    const { rows, errors } = parseManualCsv(
      [MANUAL_HEADER, "2026-12-22,new|위스키|아란 10년|700,kr-market,국내 판매가,,89000,KRW,true,,", "2026-12-22,new|맥주|아사히|350,kr-market,국내 판매가,,3000,KRW,true,,"].join("\n"),
      ids,
    );
    assert.deepEqual(rows.map((r) => [r.productId, r.newProduct]), [["", { category: "whisky", nameKo: "아란 10년", volumeMl: 700 }]]);
    assert.equal(errors.length, 1);
  });

  it("new!는 비슷한 술이 있어도 새 술로 정한 것이다", () => {
    const { rows } = parseManualCsv([MANUAL_HEADER, "2026-12-22,new!|위스키|아란 10년|700,kr-market,국내 판매가,,89000,KRW,true,,"].join("\n"), ids);
    assert.equal(rows[0].newProduct?.force, true);
  });

  it("잘못된 줄은 행 번호와 함께 알리고 건너뛴다", () => {
    const { rows, errors } = parseManualCsv(
      [
        MANUAL_HEADER,
        "2026/12/20,yamazaki-12-700,a,A,,1,JPY,,,",
        "2026-12-20,unknown,a,A,,1,JPY,,,",
        "2026-12-20,yamazaki-12-700,a,A,sapporo,1,JPY,,,",
        "2026-12-20,yamazaki-12-700,a,A,,0,JPY,,,",
        "# 주석",
      ].join("\n"),
      ids,
    );
    assert.equal(rows.length, 0);
    assert.equal(errors.length, 4);
    assert.match(errors[0], /^2행/);
  });

  it("가격이 빈 줄(아직 조사 안 함)은 오류 없이 건너뛴다", () => {
    const text = [MANUAL_HEADER, "# 1 산토리 아오", ",suntory-ao-700,,,,,JPY,,,", "2026-12-20,suntory-ao-700,yamaya-hakata,야마야 하카타,fukuoka,4980,JPY,true,,"].join("\n");
    const { rows, errors } = parseManualCsv(text, new Set(["suntory-ao-700"]));
    assert.deepEqual(errors, []);
    assert.equal(rows.length, 1);
  });

  it("엑셀 조사표처럼 10열 뒤에 참고 열이 붙어 있어도 읽는다 (BOM 포함)", () => {
    const text = [
      `\uFEFF${MANUAL_HEADER},번호,한국어명,용량`,
      "2026-12-22,suntory-ao-700,emart-seongsu,이마트 성수,,89000,KRW,true,,,1,산토리 아오,700",
    ].join("\r\n");
    const { rows, errors } = parseManualCsv(text, new Set(["suntory-ao-700"]));
    assert.deepEqual(errors, []);
    assert.equal(rows[0].price, 89000);
    assert.equal(rows[0].currency, "KRW");
    assert.equal(rows[0].city, null);
  });

  it("머리글이 다르면 읽지 않는다", () => {
    assert.equal(parseManualCsv("a,b\n", ids).errors.length, 1);
  });

  it("따옴표 안의 쉼표와 따옴표", () => {
    assert.deepEqual(splitCsvLine('a,"b, ""c""",d'), ["a", 'b, "c"', "d"]);
  });
});
