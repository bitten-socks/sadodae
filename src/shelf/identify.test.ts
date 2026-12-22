import assert from "node:assert/strict";
import { test } from "node:test";
import { createIdentifier, type KnownProduct, type LabelRead } from "./identify";

const p = (id: string, names: string[], x: Partial<KnownProduct> = {}): KnownProduct => ({ id, category: "whisky", volumeMl: 700, ageYears: null, curated: false, names, excludes: [], ...x });
const known = [
  p("mac12-sherry", ["맥캘란 12년 셰리 오크", "マッカラン12年 シェリーオーク"], { ageYears: 12 }),
  p("mac12-double", ["맥캘란 12년 더블 캐스크", "マッカラン12年 ダブルカスク"], { ageYears: 12 }),
  p("mac12-double-1l", ["맥캘란 12년 더블 캐스크"], { ageYears: 12, volumeMl: 1000 }),
  p("chivas18", ["시바스 리갈 18년", "シーバスリーガル 18年"], { ageYears: 18 }),
  p("yamazaki12", ["산토리 야마자키 12년", "山崎 12年"], { ageYears: 12 }),
  p("rare", ["맥캘란 레어 캐스크 블랙"]),
  p("oak", ["사가모어 더블 오크"]),
  p("ftb", ["닛카 프롬 더 배럴", "ニッカ フロム・ザ・バレル"], { volumeMl: 500, curated: true }),
  p("dom", ["돔 페리뇽 2015"], { category: "wine", volumeMl: 750 }),
];
const identify = createIdentifier(known, (n) => (/山崎\s*12年/.test(n) ? "yamazaki12" : null));
const read = (x: Partial<LabelRead>): LabelRead => ({ name_ja: "", name_en: "", name_ko: "", category: "whisky", age_years: null, volume_ml: null, ...x });

test("뚜렷하면 하나로 정하고, 용량을 못 읽었으면 보통 병으로 본다", () => {
  assert.deepEqual(identify(read({ name_ja: "マッカラン 12年 ダブルカスク", name_ko: "맥캘란 12년 더블 캐스크", age_years: 12 })), { kind: "match", id: "mac12-double" });
  assert.deepEqual(identify(read({ name_ko: "맥캘란 12년 더블 캐스크", age_years: 12, volume_ml: 1000 })), { kind: "match", id: "mac12-double-1l" });
  assert.deepEqual(identify(read({ name_ja: "山崎", name_ko: "산토리 야마자키", age_years: 12 })), { kind: "match", id: "yamazaki12" }); // 별칭 + 따로 읽은 연수
});

test("보통 병이 500ml인 첫 100종은 용량을 못 읽어도 찾는다", () => {
  assert.deepEqual(identify(read({ name_ja: "ニッカ フロム・ザ・バレル", name_ko: "닛카 프롬 더 배럴" })), { kind: "match", id: "ftb" });
  assert.deepEqual(identify(read({ name_ko: "닛카 프롬 더 배럴", volume_ml: 700 })), { kind: "unknown" });
});

test("표현을 모르면 후보로 묻는다", () => {
  const r = identify(read({ name_ja: "マッカラン12年", name_ko: "맥캘란 12년", age_years: 12 }));
  assert.equal(r.kind, "choose");
  assert.deepEqual(r.kind === "choose" && r.ids.slice(0, 2).sort(), ["mac12-double", "mac12-sherry"]);
});

test("다른 술로 정하지 않는다: 기념판, 캐스크 변형, 이름이 더 긴 술, 연수·연도·품목", () => {
  const notMatch = (x: Partial<LabelRead>) => assert.notEqual(identify(read(x)).kind, "match", JSON.stringify(x));
  notMatch({ name_ja: "山崎12年 100周年記念", name_ko: "산토리 야마자키 12년 100주년 기념", age_years: 12 });
  notMatch({ name_ja: "シーバスリーガル 18年 ミズナラ", name_ko: "시바스 리갈 18년 미즈나라", age_years: 18 });
  notMatch({ name_ko: "맥캘란 레어 캐스크" });
  notMatch({ name_ja: "サガモア ダブルオーク シェリー", name_ko: "사가모어 더블 오크 셰리" }); // 일본어 이름이 없는 자동 등록 술
  assert.deepEqual(identify(read({ name_ja: "サガモア ダブルオーク", name_ko: "사가모어 더블 오크" })), { kind: "match", id: "oak" });
  notMatch({ name_ko: "돔 페리뇽 2013", category: "wine" });
  assert.deepEqual(identify(read({ name_ja: "シーバスリーガル 12年", name_ko: "시바스 리갈 12년", age_years: 12 })), { kind: "unknown" });
  assert.deepEqual(identify(read({ name_ko: "맥캘란 12년 더블 캐스크", category: "other" })), { kind: "unknown" });
  assert.deepEqual(identify(read({})), { kind: "unknown" });
});
