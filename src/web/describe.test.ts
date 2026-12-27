import assert from "node:assert/strict";
import { describe as suite, it } from "node:test";
import data from "../../data/descriptions.json";
import { describe, japanPicks } from "./describe";
import type { ListItem } from "./pricing";

suite("술 설명과 추천", () => {
  it("설명이 없는 술은 세부 품목, 없으면 품목 설명", () => {
    assert.equal(describe({ id: "dassai-23-720", category: "sake", subcategory: "sake" }).general, false);
    assert.equal(describe({ id: "x", category: "whisky", subcategory: "bourbon" }).taste, data.types.bourbon.taste);
    assert.equal(describe({ id: "x", category: "whisky", subcategory: null }).taste, data.types.whisky.taste);
    assert.equal(describe({ id: "x", category: "wine", subcategory: null }).general, true);
  });
  it("모든 설명에 맛·마시는 법·음식이 있고, 추천 술에는 한 줄 소개가 있다", () => {
    for (const [id, d] of [...Object.entries(data.types), ...Object.entries(data.products)] as [string, { taste: string; how: string; japan: string[]; home: string[]; line?: string; pick?: boolean }][]) {
      assert.ok(d.taste && d.how && d.japan.length && d.home.length, id);
      if (d.pick) assert.ok(d.line, id);
    }
  });
  it("추천은 국내 가격이 있고 그 도시 가격이 아직 없는 술만, 싼 것부터", () => {
    const at = (id: string, krw: number | null, japan = false) => ({ id, domestic: krw && { krw }, japan: japan ? {} : null }) as unknown as ListItem;
    const items = [at("dassai-23-720", 100), at("suntory-chita-700", 50), at("suntory-ao-700", null), at("hakushu-nv-700", 10, true), at("shilla-5804866", 5), at("x", 1)];
    assert.deepEqual(japanPicks(items).map((i) => i.id), ["suntory-chita-700", "dassai-23-720"]);
  });
});
