import assert from "node:assert/strict";
import { test } from "node:test";
import type { KnownProduct } from "../shelf/identify";
import type { ShelfItem } from "../shelf/recognize";
import { buildPhotoLines } from "./photo";

const known = [
  { id: "chita", category: "whisky", volumeMl: 700, ageYears: null, curated: true, names: ["산토리 치타", "知多"], excludes: [] },
  { id: "ao", category: "whisky", volumeMl: 700, ageYears: null, curated: true, names: ["산토리 아오"], excludes: [] },
] satisfies KnownProduct[];
const read = (p: Partial<ShelfItem> = {}): ShelfItem => ({ name_ja: "知多", name_en: "", name_ko: "산토리 치타", category: "whisky", age_years: null, volume_ml: 700, price_tax_included: 5990, price_tax_excluded: null, confidence: "high", note: "", ...p });

test("정한 술과 세금 포함 가격. 같은 줄은 하나로, 가격이 다르면 따로", () => {
  const found = { kind: "match", id: "chita" } as const;
  const { lines, items } = buildPhotoLines([{ item: read(), found }, { item: read(), found }, { item: read({ price_tax_included: null, price_tax_excluded: 5000 }), found }], known);
  assert.deepEqual(lines.map((l) => [l.drink?.nameKo, l.yen, l.warn]), [["산토리 치타", 5990, null], ["산토리 치타", 5500, null]]);
  assert.deepEqual(items[0], { productId: "chita", yen: 5990 });
});

test("애매하면 후보를, 모르는 술이면 읽은 이름을 남긴다", () => {
  const { lines, items } = buildPhotoLines([{ item: read(), found: { kind: "choose", ids: ["chita", "ao"] } }, { item: read({ name_ko: "처음 보는 술" }), found: { kind: "unknown" } }], known);
  assert.deepEqual(lines[0].choices.map((c) => c.id), ["chita", "ao"]);
  assert.deepEqual([lines[1].drink, lines[1].choices, lines[1].readName], [null, [], "처음 보는 술"]);
  assert.deepEqual(items[0].choices, ["chita", "ao"]);
  assert.equal(items[1].read?.label, "知多");
});

test("다른 종류의 술과 이름 없는 줄은 버리고, 가격을 못 읽으면 까닭을 적는다", () => {
  const unknown = { kind: "unknown" } as const;
  const { lines } = buildPhotoLines([{ item: read({ category: "other" }), found: unknown }, { item: read({ name_ja: "", name_ko: "" }), found: unknown }, { item: read({ price_tax_included: null }), found: { kind: "match", id: "chita" } }], known);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].yen, null);
  assert.ok(lines[0].warn);
});
