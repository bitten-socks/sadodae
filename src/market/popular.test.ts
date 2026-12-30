import assert from "node:assert/strict";
import { test } from "node:test";
import data from "../../data/popular.json";
import { popularIds, popularItems } from "./popular";

test("인기 술마다 근거 자료가 있고, 자료는 모두 쓰인다", () => {
  const known = Object.keys(data.sources);
  const used = Object.values(data.drinks as Record<string, string[]>);
  for (const list of used) {
    assert.ok(list.length > 0 && new Set(list).size === list.length);
    assert.ok(list.every((s) => known.includes(s)));
  }
  assert.deepEqual(known.filter((k) => !used.flat().includes(k)), []);
  for (const s of Object.values(data.sources)) assert.equal(new URL(s.url).protocol, "https:");
});

test("많이 언급된 순, 같으면 싼 순. 목록에 없는 술은 빠진다", () => {
  const at = (id: string, avgYen: number) => ({ id, market: { avgYen } });
  const list = popularItems([at("yamazaki-12-700", 25520), at("없는 술", 100), at("shilla-26127", 3570), at("nikka-from-the-barrel-500", 3520), at("suntory-chita-700", 5990)]);
  assert.deepEqual(list.map((i) => i.id), ["nikka-from-the-barrel-500", "shilla-26127", "yamazaki-12-700", "suntory-chita-700"]);
  assert.equal(popularIds.length, 20);
});
