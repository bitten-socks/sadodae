import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { brandLabeler, groupByLetter, letterOf } from "./ganada";

const p = (brand: string, nameKo: string, volumeMl = 700) => ({ brand, nameKo, volumeMl });

describe("가나다 목록", () => {
  it("첫 글자 (된소리는 예사소리와 함께, 한글이 아니면 #)", () => {
    assert.deepEqual(["맥캘란", "꼬뜨", "히비키", "앗케시", "1792", "Balblair", ""].map(letterOf), ["마", "가", "하", "아", "#", "#", "#"]);
  });

  it("영문 브랜드인 술도 한글 브랜드로 묶는다", () => {
    const items = [p("맥캘란", "맥캘란 GTR 12년"), p("The Macallan", "맥캘란 12년 더블 캐스크"), p("Suntory", "히비키 하모니"), p("비네센코리아", "루아르 뮈스까데")];
    assert.deepEqual(items.map(brandLabeler(items)), ["맥캘란", "맥캘란", "히비키", "루아르"]);
  });

  it("글자 → 브랜드 → 이름, 숫자는 크기순, 띄어쓰기가 달라도 한 브랜드", () => {
    const s = groupByLetter([
      p("맥캘란", "맥캘란 18년"),
      p("Suntory", "히비키 하모니"),
      p("맥캘란", "맥캘란 12년", 1000),
      p("The Macallan", "맥캘란 12년"),
      p("마르스", "마르스 이와이"),
      p("시바스 리갈", "시바스 리갈 18년"),
      p("시바스리갈", "시바스리갈 12년"),
      p("1792", "1792 15년"),
    ]);
    assert.deepEqual(s.map((x) => x.letter), ["마", "사", "하", "#"]);
    assert.deepEqual(s[0].brands.map((b) => b.label), ["마르스", "맥캘란"]);
    assert.deepEqual(s[0].brands[1].items.map((i) => [i.nameKo, i.volumeMl]), [["맥캘란 12년", 700], ["맥캘란 12년", 1000], ["맥캘란 18년", 700]]);
    assert.equal(s[1].brands.length, 1);
  });
});
