import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decodeCsv, isKoreaSheet, parseKoreaSheet, parseWonCell } from "./koreaSheet";

const HEAD = "product_id,술 이름,용량,면세점가(참고),이마트,한강주류(서울 마포),모름";
const parse = (body: string, date = "2026-12-20", head = HEAD) => parseKoreaSheet(`\uFEFF조사 날짜,${date},,,,,\r\n${head}\r\n${body}`, new Set(["a", "b"]), "2026-12-22");

describe("국내 판매가 조사 양식", () => {
  it("가격 칸 읽기", () => {
    assert.deepEqual(parseWonCell("79,800"), { won: 79800, promo: false });
    assert.deepEqual(parseWonCell("79800원 행사"), { won: 79800, promo: true });
    assert.deepEqual(parseWonCell("117,900 행사 (정가 146,900원)"), { won: 117900, promo: true, regular: 146900 });
    for (const bad of ["99800 행사 (정가 79800)", "79800 (정가 99800)", "79800 행사 (정가)"]) assert.equal(parseWonCell(bad), null, bad);
    for (const bad of ["7.9만", "79,80", "798", "없음"]) assert.equal(parseWonCell(bad), null);
  });
  it("빈 칸은 건너뛰고 매장마다 한 행", () => {
    const { rows, errors } = parse('a,발베니,700,,"119,000",99800 행사,\r\nb,글렌,700,120000,,,\r\n,,,,,,');
    assert.deepEqual(errors, []);
    assert.deepEqual(rows.map((r) => [r.productId, r.storeCode, r.price, r.promo, r.currency, r.date]), [
      ["a", "kr-emart", 119000, false, "KRW", "2026-12-20"],
      ["a", "kr-shop:서울마포:한강주류", 99800, true, "KRW", "2026-12-20"],
    ]);
  });
  it("새 술과 모르는 매장", () => {
    const { rows } = parse("new|위스키|글렌피딕 12년|700,글렌피딕 12년,700,,,,89000");
    assert.equal(rows[0].newProduct?.nameKo, "글렌피딕 12년");
    assert.equal(rows[0].storeCode, "");
  });
  it("잘못 적은 것은 알려 준다", () => {
    assert.match(parse("a,,,,89000,,", "").errors[0], /조사 날짜/);
    assert.match(parse("a,,,,89000,,", "2026-02-30").errors[0], /조사 날짜/);
    assert.match(parse("a,,,,89000,,", "2026-12-23").errors[0], /뒤/);
    assert.match(parse("x,,,,89000,,").errors[0], /목록에 없는 술/);
    assert.match(parse("a,,,,8만원,,").errors[0], /3행 이마트/);
    assert.match(parse("a,,,,89000,,\r\na,,,,79000,,").errors[0], /두 줄/);
    assert.match(parse("a,,,,89000,,,5000").errors[0], /매장 이름이 없는/);
    assert.match(parse("a,,,,89000,,", undefined, `${HEAD},이마트`).errors[0], /두 칸/);
  });
  it("엑셀이 바꾼 날짜 모양과 한글 윈도 인코딩", () => {
    assert.equal(parse("a,,,,89000,,", "2026.12.5").rows[0].date, "2026-12-05");
    assert.equal(decodeCsv(new Uint8Array([0xb0, 0xa1])), "가");
    assert.equal(isKoreaSheet("\uFEFF조사 날짜,"), true);
    assert.equal(isKoreaSheet("date,product_id"), false);
  });
  it("행사 가격표에 정상가가 있으면 두 줄로 넣는다", () => {
    const text = "조사 날짜,2026-12-26\nproduct_id,술 이름,용량,면세점가(참고),코스트코 세종점\nnew|위스키|시험 12년|700,,,,69990 행사 (정가 94990)";
    const { rows, errors } = parseKoreaSheet(text, new Set(), "2026-12-29");
    assert.deepEqual(errors, []);
    assert.deepEqual(rows.map((r) => [r.price, r.promo, r.newProduct?.nameKo, r.storeName]), [
      [69990, true, "시험 12년", "코스트코 세종점"],
      [94990, false, "시험 12년", "코스트코 세종점"],
    ]);
  });
});
