import assert from "node:assert/strict";
import { test } from "node:test";
import { judge, parseYen, summarize } from "./judge";

test("적은 글자 → 엔: 쉼표·전각 숫자는 받고, 적다 만 값·빈칸은 null", () => {
  assert.equal(parseYen("32,180"), 32180);
  assert.equal(parseYen("３２１８０"), 32180);
  assert.equal(parseYen(""), null);
  assert.equal(parseYen("29"), null);
  assert.equal(parseYen("99999999"), null);
});

test("고친 가격으로 판정이 바뀐다 (¥3,218 → ¥32,180)", () => {
  // 1엔 = 10원, 국내 110,000원
  assert.equal(judge(3218, 110_000, 10).status, "fair");
  const fixed = judge(32180, 110_000, 10);
  assert.equal(fixed.status, "expensive");
  assert.ok(fixed.savingsTaxFree! < 0);
  assert.equal(judge(null, 110_000, 10).status, "no_price");
  assert.equal(judge(5000, null, 10).status, "no_domestic");
});

test("요약은 지금 판정으로 센다", () => {
  assert.equal(summarize([{ drink: "a", status: "expensive" }, { drink: "b", status: "fair" }, { drink: "?c", status: "unlisted" }]), "이 매대에서 적정가 1병 · 비싼 편 1병 · 목록에 없는 술 1병");
});
