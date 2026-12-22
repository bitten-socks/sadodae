import assert from "node:assert/strict";
import { test } from "node:test";
import { checkConfirmLines, type ConfirmLine, type StoredItem } from "./confirmLines";

const label = { label: "アラン10年", nameKo: "아란 10년", nameEn: "", category: "whisky" as const, volumeMl: 700, ageYears: 10 };
const items: StoredItem[] = [
  { productId: "blue", yen: 21450 },
  { productId: "blue", yen: 44000 },
  { productId: "ao", yen: 6358 },
  { productId: "unread", yen: null },
  { productId: null, yen: 14300, choices: ["mac-sherry", "mac-double"], read: label },
  { productId: null, yen: 5000, choices: [], read: label },
];
const line = (index: number, productId: string | null, yen: number, userEdited = false): ConfirmLine => ({ index, productId, yen, userEdited });

test("고치지 않은 줄은 읽은 가격과 정확히 같아야 한다", () => {
  assert.deepEqual(checkConfirmLines(items, [line(2, "ao", 6358)]), { prices: [{ productId: "ao", yen: 6358, userEdited: false }], candidates: [] });
  assert.equal(checkConfirmLines(items, [line(2, "ao", 300)]), null);
  assert.equal(checkConfirmLines(items, [line(3, "unread", 5000)]), null); // 못 읽은 가격은 고친 줄로만
  assert.equal(checkConfirmLines(items, [line(2, "yamazaki", 6358)]), null); // 그 줄의 술이 아님
  assert.equal(checkConfirmLines(items, [line(9, "ao", 6358)]), null);
  assert.equal(checkConfirmLines(items, [line(2, "ao", 6358), line(2, "ao", 6358)]), null); // 같은 줄 두 번
});

test("같은 술이 여러 줄이면 싼 쪽을 남긴다", () => {
  assert.deepEqual(checkConfirmLines(items, [line(1, "blue", 44000), line(0, "blue", 21000, true)])?.prices, [{ productId: "blue", yen: 21000, userEdited: true }]);
});

test("고친 줄: 읽은 값의 0.5~2배, 못 읽었으면 상식 범위", () => {
  assert.ok(checkConfirmLines(items, [line(2, "ao", 12716, true)]));
  assert.equal(checkConfirmLines(items, [line(2, "ao", 12717, true)]), null);
  assert.ok(checkConfirmLines(items, [line(3, "unread", 5000, true)]));
  assert.equal(checkConfirmLines(items, [line(3, "unread", 299, true)]), null);
  assert.equal(checkConfirmLines(items, [line(3, "unread", 5000.5, true)]), null);
});

test("후보 중에서 고른 술만 받고, 목록에 없는 술은 확인 대기로 보낸다", () => {
  assert.equal(checkConfirmLines(items, [line(4, "mac-double", 14300)])?.prices[0]?.productId, "mac-double");
  assert.equal(checkConfirmLines(items, [line(4, "yamazaki", 14300)]), null); // 보여 주지 않은 후보
  assert.equal(checkConfirmLines(items, [line(5, "ao", 5000)]), null);
  assert.deepEqual(checkConfirmLines(items, [line(4, null, 14300), line(5, null, 5000)]), { prices: [], candidates: [{ read: label, yen: 14300 }, { read: label, yen: 5000 }] });
  assert.equal(checkConfirmLines(items, [line(2, null, 6358)]), null); // 이미 정해진 술
});
