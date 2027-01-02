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

test("많이 아끼는 순 → 한국 가격을 모르는 술(많이 언급된 순, 같으면 싼 순, 직접 고른 술은 그 뒤) → 한국이 더 싼 술. 인기가 아닌 술은 빠진다", () => {
  const at = (id: string, avgYen: number, saved: number | null) => ({ id, market: { avgYen }, saved });
  const list = popularItems(
    [
      at("suntory-ao-700", 6430, -100),
      at("springbank-10-700", 7553, null),
      at("suntory-chita-700", 5990, null),
      at("nikka-from-the-barrel-500", 3520, null),
      at("shilla-26127", 3570, 34_000),
      at("없는 술", 100, 999_999),
      at("johnnie-walker-blue-750", 21780, 125_000),
    ],
    (i) => i.saved,
  );
  assert.deepEqual(list.map((i) => i.id), ["johnnie-walker-blue-750", "shilla-26127", "nikka-from-the-barrel-500", "suntory-chita-700", "springbank-10-700", "suntory-ao-700"]);
  assert.equal(popularIds.length, 20);
  assert.ok(data.picked.every((id) => !Object.hasOwn(data.drinks, id)));
});
