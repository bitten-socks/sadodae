import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkStore, parseStoreHeader, storeRow, type KoreaStore } from "./stores";

const code = (h: string) => storeRow(parseStoreHeader(h) as KoreaStore).code;

describe("한국 매장", () => {
  it("이름이 겹치는 체인을 구분한다", () => {
    assert.deepEqual(parseStoreHeader("이마트"), { chain: "emart", branch: null });
    assert.deepEqual(parseStoreHeader("이마트24"), { chain: "emart24", branch: null });
    assert.deepEqual(parseStoreHeader("이마트 트레이더스 하남점"), { chain: "traders", branch: "하남점" });
    assert.deepEqual(parseStoreHeader("cu"), { chain: "cu", branch: null });
  });
  it("같은 지점은 표기가 달라도 같은 코드", () => {
    assert.equal(code("이마트 성수점"), code("이마트  성수"));
    assert.notEqual(code("이마트 성수점"), code("이마트"));
    assert.notEqual(code("이마트 성수점"), code("이마트 왕십리점"));
  });
  it("체인 이름에 괄호를 붙이거나 직접 적어도 체인으로 묶는다", () => {
    assert.equal(code("이마트(성수점)"), code("이마트 성수점"));
    assert.equal(code("이마트 성수점(서울)"), code("이마트 성수점"));
    assert.deepEqual(parseStoreHeader("이마트 24"), { chain: "emart24", branch: null });
    assert.deepEqual(checkStore({ chain: null, name: "이마트", region: "성수점" }), { chain: "emart", branch: "성수점" });
    assert.deepEqual(checkStore({ chain: null, name: "GS25 역삼점", region: "서울 강남" }), { chain: "gs25", branch: "역삼점" });
    // 조사 전용 이름은 공개 목록(kr-shop:)에 들어가지 않는다
    assert.ok(!code("데일리샷(서울)").startsWith("kr-shop:"));
    assert.ok(!storeRow(checkStore({ chain: null, name: "데일리샷", region: "서울" })!).code.startsWith("kr-shop:"));
  });
  it("그 밖의 매장은 이름과 지역, 지역이 없으면 오류", () => {
    assert.deepEqual(parseStoreHeader("한강주류(서울 마포)"), { chain: null, name: "한강주류", region: "서울 마포" });
    assert.equal(code("한강주류(서울 마포)"), code("한강 주류 (서울마포)"));
    assert.match(parseStoreHeader("한강주류") as string, /지역/);
    assert.equal(parseStoreHeader("모름"), null);
  });
  it("화면에서 온 값 확인: 없는 체인·조사 전용 체인·짧은 이름은 받지 않는다", () => {
    assert.deepEqual(checkStore({ chain: "emart", branch: " 성수점 " }), { chain: "emart", branch: "성수점" });
    assert.equal(checkStore(null), null);
    assert.equal(checkStore({ chain: "nope" }), undefined);
    assert.equal(checkStore({ chain: "dailyshot" }), undefined);
    assert.equal(checkStore({ chain: null, name: "한", region: "서울" }), undefined);
    assert.equal(checkStore("emart"), undefined);
  });
});
