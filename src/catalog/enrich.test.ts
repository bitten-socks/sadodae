import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkEnriched, isSameDrinkName, splitDuplicates, unifyBrands, type EnrichInput, type EnrichRow } from "./enrich";

const input = (id: string, name: string, brandLabel = ""): EnrichInput => ({ id, category: "whisky", brandLabel, name, volumeMl: 700 });
const row = (id: string, brand_ko: string, name_ko: string, extra: Partial<EnrichRow> = {}): EnrichRow => ({
  id, kind: "whisky", subcategory: "scotch", brand_ko, brand_en: "", name_ko, name_en: "E", name_ja: "J", age_years: null, confidence: "medium", ...extra,
});
const same = (name: string, brand: string, ko: string, brandEn = "", label = "", en = "") =>
  isSameDrinkName({ name, brandLabel: label }, { name_ko: ko, name_en: en, brand_ko: brand, brand_en: brandEn });

describe("AI가 채운 이름 확인", () => {
  it("표기만 다듬은 이름은 받는다", () => {
    assert.ok(same("시바스리갈 25년 700ml", "시바스 리갈", "시바스 리갈 25년"));
    assert.ok(same("NEW 올트모어 12년 500ml", "올트모어", "올트모어 12년"));
    assert.ok(same("Balblair 12 Years Old 1000ml", "발블레어", "발블레어 12년", "Balblair", "", "Balblair 12 Year Old"));
    assert.ok(same("Jerez Sherry Cask 1000ml", "스페이번", "스페이번 제레즈 셰리 캐스크", "Speyburn", "스페이번", "Speyburn Jerez Sherry Cask"));
    assert.ok(same("아마하간 World Malt Editon No.5 700ml", "아마하간", "아마하간 월드 몰트 에디션 No.5", "Amahagan", "", "Amahagan World Malt Edition No.5"));
  });

  it("영문이 섞여도 다른 술이거나 구별하는 말이 빠지면 버린다", () => {
    assert.ok(same("브룩라디 Port Charlotte 10년 700ml", "브룩라디", "브룩라디 포트 샬럿 10년", "Bruichladdich", "", "Bruichladdich Port Charlotte 10"));
    assert.equal(same("브룩라디 Port Charlotte 10년 700ml", "브룩라디", "브룩라디 옥토모어 10년", "Bruichladdich", "", "Bruichladdich Octomore 10"), false);
    assert.equal(same("듀어스 15년 (New Edition) 750ml", "듀어스", "듀어스 15년", "Dewar's", "", "Dewar's 15 Year Old"), false);
  });

  it("이미 있는 술과 이름·용량이 같아지면 갈라낸다", () => {
    const u = { id: "shilla-1", brand: "마르스", nameKo: "마르스 이와이 트래디션", nameEn: null, nameJa: null, subcategory: null };
    const db = [{ id: "mars", nameKo: "마르스 이와이 트래디션", volumeMl: 750 }, { id: "shilla-1", nameKo: "마르스 이와이 트레디션", volumeMl: 750 }];
    assert.deepEqual(splitDuplicates([u], [{ id: "shilla-1", volumeMl: 750 }], db).duplicates.map((d) => d.same.id), ["mars"]);
    assert.equal(splitDuplicates([u], [{ id: "shilla-1", volumeMl: 700 }], db).fresh.length, 1);
  });

  it("다른 술로 바뀐 이름은 버린다 (2026-12-22 실제 응답)", () => {
    assert.equal(same("글렌데브론 16년 1000ml", "글렌드로낙", "글렌드로낙 16년", "GlenDronach", "글렌데브론"), false);
    assert.equal(same("글렌카담 25년 700ml", "글렌파클라스", "글렌파클라스 25년", "Glenfarclas", "글렌카담"), false);
    assert.equal(same("더 디콘 1000ml", "발렌타인", "발렌타인 더 디콘", "Ballantine's", "더 디콘"), false);
  });

  it("숫자나 연수가 달라지면 버린다", () => {
    assert.equal(same("보모어 15년 700ml", "보모어", "보모어 18년"), false);
    assert.equal(same("펄킨위스키 49 TULLIBARDINE OA 700ml", "툴리바딘", "툴리바딘 49년 OA", "Tullibardine"), false);
  });

  it("같은 브랜드 표기를 하나로 맞춘다", () => {
    const rows = unifyBrands([
      row("1", "글렌스코시아", "글렌스코시아 10년", { brand_en: "Glen Scotia" }),
      row("2", "글렌스코시아", "글렌스코시아 12년", { brand_en: "Glen Scotia" }),
      row("3", "글렌 스코시아", "글렌 스코시아 15년", { brand_en: "Glen Scotia" }),
      row("4", "샤토 지스꾸르", "샤토 지스꾸르 2019", { brand_en: "Château Giscours" }),
    ]);
    assert.equal(rows[2].name_ko, "글렌스코시아 15년");
    assert.equal(rows[3].name_ko, "샤또 지스꾸르 2019");
  });

  it("외국어 이름은 확신이 높을 때만 쓰고, 겹치는 이름은 원래 표기로 되돌린다", () => {
    const r = checkEnriched(
      [input("a", "글렌드로낙 10년 700ml"), input("b", "글렌드로낙 10년 New 700ml"), input("c", "보모어 15년 700ml"), input("d", "없는 술 700ml")],
      [row("a", "글렌드로낙", "글렌드로낙 10년"), row("b", "글렌드로낙", "글렌드로낙 10년"), row("c", "보모어", "보모어 15년", { confidence: "high" })],
    );
    assert.deepEqual(r.updates.map((u) => [u.nameKo, u.nameJa]), [["글렌드로낙 10년", null], ["글렌드로낙 10년 New", null], ["보모어 15년", "J"]]);
    assert.deepEqual(r.missing.map((m) => m.id), ["d"]);
  });
});
