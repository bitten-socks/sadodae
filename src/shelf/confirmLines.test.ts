import assert from "node:assert/strict";
import { test } from "node:test";
import { checkConfirmLines, type ConfirmLine } from "./confirmLines";

const items = [
  { productId: "blue", yen: 21450 },
  { productId: "blue", yen: 44000 },
  { productId: "ao", yen: 6358 },
  { productId: "unread", yen: null },
];
const line = (productId: string, yen: number, userEdited = false): ConfirmLine => ({ productId, yen, userEdited });

test("고치지 않은 줄은 읽은 가격과 정확히 같아야 한다", () => {
  assert.deepEqual(checkConfirmLines(items, [line("ao", 6358)]), [line("ao", 6358)]);
  assert.equal(checkConfirmLines(items, [line("ao", 300)]), null);
  assert.equal(checkConfirmLines(items, [line("unread", 5000)]), null); // 못 읽은 가격은 고친 줄로만
  assert.equal(checkConfirmLines(items, [line("yamazaki", 300)]), null); // 사진에 없던 제품
});

test("가격이 여러 개인 제품은 그중 하나와 비교한다", () => {
  assert.deepEqual(checkConfirmLines(items, [line("blue", 21000, true), line("blue", 44000), line("ao", 6358)]), [line("blue", 21000, true), line("ao", 6358)]);
  assert.equal(checkConfirmLines(items, [line("blue", 5000, true)]), null);
});

test("고친 줄: 읽은 값의 0.5~2배, 못 읽었으면 상식 범위", () => {
  assert.ok(checkConfirmLines(items, [line("ao", 12716, true)]));
  assert.equal(checkConfirmLines(items, [line("ao", 12717, true)]), null);
  assert.ok(checkConfirmLines(items, [line("unread", 5000, true)]));
  assert.equal(checkConfirmLines(items, [line("unread", 299, true)]), null);
  assert.equal(checkConfirmLines(items, [line("unread", 5000.5, true)]), null);
});
