import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractAgeYears, extractVolumeMl, hasBundleWord, normalizeName } from "./normalize";

describe("normalizeName", () => {
  it("전각·대소문자·기호·괄호 문구·용량·도수·군더더기를 지운다", () => {
    assert.equal(
      normalizeName("【正規品】サントリー 響 ＪＡＰＡＮＥＳＥ ＨＡＲＭＯＮＹ 43度 700ml 箱付"),
      "サントリー響japaneseharmony",
    );
  });

  it("숙성 연수는 숫자만 남긴다", () => {
    assert.equal(normalizeName("山崎 12年"), "山崎12");
    assert.equal(normalizeName("The Macallan 12 Years Old Double Cask"), "themacallan12doublecask");
    assert.equal(normalizeName("글렌피딕 15년 700ml"), "글렌피딕15");
  });

  it("악센트를 지우고 일본어 탁점·한글은 유지한다", () => {
    assert.equal(normalizeName("Moët & Chandon Rosé"), "moetchandonrose");
    assert.equal(normalizeName("ヴーヴ・クリコ"), "ヴーヴクリコ");
    assert.equal(normalizeName("모엣 샹동"), "모엣샹동");
  });

  it("사케 정미율 %는 남기고 도수는 지운다", () => {
    assert.equal(normalizeName("獺祭 磨き45% 16度"), "獺祭磨き45");
  });
});

describe("extractVolumeMl", () => {
  const cases: Array<[string, number | null]> = [
    ["Hibiki 700ml", 700],
    ["Hibiki 700 ML", 700],
    ["Hibiki 0.7L", 700],
    ["Hibiki 70cl", 700],
    ["獺祭 1.8L", 1800],
    ["獺祭 一升瓶", 1800],
    ["獺祭 四合瓶", 720],
    ["닷사이 720㎖", 720],
    ["발렌타인 30년", null],
  ];
  for (const [input, expected] of cases) {
    it(`${input} → ${expected}`, () => assert.equal(extractVolumeMl(input), expected));
  }
});

describe("extractAgeYears", () => {
  const cases: Array<[string, number | null]> = [
    ["山崎 12年", 12],
    ["Glenfiddich 18 Year Old", 18],
    ["Laphroaig 10yo", 10],
    ["발렌타인 21년", 21],
    ["響 BLOSSOM HARMONY 2024年", null],
    ["Hibiki Japanese Harmony", null],
  ];
  for (const [input, expected] of cases) {
    it(`${input} → ${expected}`, () => assert.equal(extractAgeYears(input), expected));
  }
});

describe("hasBundleWord", () => {
  it("세트·미니어처는 낱병이 아니다", () => {
    assert.equal(hasBundleWord("山崎 白州 飲み比べセット"), true);
    assert.equal(hasBundleWord("Glenfiddich miniature 50ml"), true);
    assert.equal(hasBundleWord("山崎 700ml"), false);
  });
});
