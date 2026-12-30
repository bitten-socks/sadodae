import assert from "node:assert/strict";
import { test } from "node:test";
import type { StoredItem } from "../shelf/confirmLines";
import { parseReview, pendingRows, planReview, withNone, withUserLines } from "./review";

const item = (p: Partial<StoredItem> = {}): StoredItem => ({ productId: "chita", yen: 5990, review: "pending", ...p });
const sub = (items: StoredItem[], p = {}) => ({ id: "1a2b3c4d-0000-0000-0000-000000000000", city: "osaka", storeId: 36, observedOn: "2026-12-30", items, ...p });
const stores = new Map([[36, "osaka"], [90, "fukuoka"]]);
const products = new Set(["chita", "ao"]);
const plan = (subs: Parameters<typeof pendingRows>[0], args: string) => planReview(pendingRows(subs), parseReview(args.split(" ")), stores, products);

test("고객이 고친 가격과 고른 후보를 적고, 읽은 것과 크게 다르면 읽은 값을 둔다", () => {
  const items = [item(), item({ productId: null, choices: ["chita", "ao"] })];
  const out = withUserLines(items, [{ index: 0, productId: "chita", yen: 6000 }, { index: 1, productId: "ao", yen: 5990 }]);
  assert.deepEqual(out.map((i) => i.user), [{ productId: "chita", yen: 6000 }, { productId: "ao", yen: 5990 }]);
  assert.deepEqual(withUserLines(items, [{ index: 0, productId: "chita", yen: 99000 }, { index: 1, productId: "없는 술", yen: 5990 }, { index: 9, productId: "ao", yen: 5990 }]), items);
});

test("검토 대기 줄만 나오고, 고객이 고친 값을 먼저 쓴다", () => {
  const rows = pendingRows([sub([item({ review: undefined }), item({ user: { productId: "ao", yen: 6100 } }), item({ review: "approved" })])]);
  assert.deepEqual(rows.map((r) => [r.key, r.productId, r.yen]), [["1a2b3c4d-1", "ao", 6100]]);
});

test("승인하면 가격이 되고 거절하면 표시만 남는다", () => {
  const p = plan([sub([item(), item({ productId: "ao" })])], "--approve 1a2b3c4d-0 --reject 1a2b3c4d-1 --price 1a2b3c4d-0=6200");
  assert.deepEqual(p.prices, [{ productId: "chita", storeId: 36, yen: 6200, observedOn: "2026-12-30" }]);
  assert.deepEqual(p.marks.map((m) => m.review), ["approved", "rejected"]);
});

test("매장을 모르거나 다른 지역 매장이거나 이미 검토한 줄은 승인할 수 없다", () => {
  assert.throws(() => plan([sub([item()], { storeId: null })], "--approve 1a2b3c4d-0"), /매장을 적어/);
  assert.equal(plan([sub([item()], { storeId: null })], "--approve 1a2b3c4d-0 --store 1a2b3c4d-0=36").prices.length, 1);
  assert.throws(() => plan([sub([item()])], "--approve 1a2b3c4d-0 --store 1a2b3c4d-0=90"), /지역/);
  assert.throws(() => plan([sub([item({ review: "approved" })])], "--approve 1a2b3c4d-0"), /확인 대기가 아닙니다/);
  assert.throws(() => plan([sub([item({ productId: null, choices: ["ao"] })])], "--approve 1a2b3c4d-0"), /술을 정해/);
  assert.throws(() => parseReview(["--price", "1a2b3c4d-0=5000"]), /--approve에도/);
});

const read = { label: "山崎", nameKo: "야마자키", nameEn: "", category: "whisky" as const, volumeMl: 700, ageYears: null };

test("이 술이 아니에요: 정한 술을 지우고, 술을 적거나 새 술로 보내야만 처리된다", () => {
  const wrong = withUserLines([item({ read })], [{ index: 0, productId: null, yen: 5990 }]);
  assert.equal(wrong[0]!.none, true);
  assert.equal(pendingRows([sub(wrong)])[0]!.productId, null);
  assert.throws(() => plan([sub(wrong)], "--approve 1a2b3c4d-0"), /술을 정해/);
  const p = plan([sub(wrong)], "--new 1a2b3c4d-0");
  assert.deepEqual([p.prices.length, p.candidates[0]!.read.label, p.candidates[0]!.yen, p.candidates[0]!.storeId, p.marks[0]!.review], [0, "山崎", 5990, 36, "candidate"]);
  assert.throws(() => plan([sub(wrong)], "--new 1a2b3c4d-0 --store 1a2b3c4d-0=90"), /지역/);
  assert.throws(() => parseReview(["--new", "1a2b3c4d-0", "--drink", "1a2b3c4d-0=ao"]), /--approve에도/);
  // 되돌리거나, 뒤에 다시 고르면 표시가 없어진다
  assert.equal(withNone(wrong, 0, false)[0]!.none, undefined);
  assert.equal(withUserLines(wrong, [{ index: 0, productId: "chita", yen: 5990 }])[0]!.none, undefined);
  assert.equal(withNone([item({ review: "approved" })], 0, true)[0]!.none, undefined);
});

test("AI가 못 읽은 가격을 고객이 채우면 검토 대기가 된다", () => {
  const out = withUserLines([item({ yen: null, review: undefined })], [{ index: 0, productId: "chita", yen: 6100 }]);
  assert.deepEqual(pendingRows([sub(out)]).map((r) => [r.productId, r.yen]), [["chita", 6100]]);
});
