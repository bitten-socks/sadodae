import assert from "node:assert/strict";
import { test } from "node:test";
import data from "../../data/domestic-prices.json";
import { notInDutyFree } from "./domestic";
import { popularIds } from "./popular";

test("면세점에 없는 술은 추천 20종 안에 있고, 가격은 원 단위이거나 모름", () => {
  for (const [id, krw] of Object.entries(data.drinks)) {
    assert.ok(popularIds.includes(id), id);
    assert.ok(krw === null || (Number.isInteger(krw) && krw >= 10_000 && krw < 1_000_000), id);
  }
});

test("확인한 술, 가격을 모르는 술, 확인하지 않은 술을 구분한다", () => {
  assert.deepEqual(notInDutyFree("nikka-from-the-barrel-500"), { krw: 55_000 });
  assert.deepEqual(notInDutyFree("kanosuke-single-malt-700"), { krw: null });
  assert.equal(notInDutyFree("johnnie-walker-blue-750"), null);
});
