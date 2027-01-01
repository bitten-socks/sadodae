import assert from "node:assert/strict";
import { test } from "node:test";
import { coverRect, fitSize, shelfLabel, shelfPlan, SIZES, tileRects, visualTokens } from "./tiles";

test("2×2 조각은 사진 안에 있고 서로 10% 겹친다", () => {
  for (const [w, h] of [[4000, 3000], [2160, 2880], [3024, 4032]] as const) {
    const rects = tileRects(w, h, 2, 2);
    assert.equal(rects.length, 4);
    for (const r of rects) {
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h, `${w}x${h} ${JSON.stringify(r)}`);
    }
    const [a, b, c] = rects;
    assert.equal(b!.x + b!.w, w); // 오른쪽 끝까지
    assert.equal(c!.y + c!.h, h); // 아래 끝까지
    const overlapX = a!.x + a!.w - b!.x;
    assert.ok(Math.abs(overlapX - a!.w * 0.1) <= 2, `겹침 ${overlapX}`);
    assert.deepEqual(rects.map((r) => r.label), ["위 왼쪽", "위 오른쪽", "아래 왼쪽", "아래 오른쪽"]);
  }
});

test("작은 사진은 나누지 않는다", () => {
  assert.equal(shelfPlan(1920, 1080).length, 1);
  assert.equal(shelfPlan(2799, 2000).length, 1);
  assert.equal(shelfPlan(2800, 2000).length, 4);
});

test("fitSize는 토큰·긴 변 한도를 지키고 키우지 않는다", () => {
  const hi = fitSize(4000, 3000, SIZES.hi);
  assert.ok(visualTokens(hi.w, hi.h) <= SIZES.hi.maxTokens);
  assert.ok(Math.max(hi.w, hi.h) <= SIZES.hi.maxLongEdge);
  assert.deepEqual(fitSize(500, 400, SIZES.lo), { w: 500, h: 400 });
});

test("조각 이름은 우리가 만드는 것만 받는다", () => {
  for (const r of tileRects(4000, 3000, 2, 2)) assert.equal(shelfLabel(r.label), r.label);
  assert.equal(shelfLabel("위 왼쪽".repeat(1000)), undefined);
  assert.equal(shelfLabel(""), undefined);
  assert.equal(shelfLabel(undefined), undefined);
});

test("coverRect: 틀에 보이는 가운데 부분만", () => {
  assert.deepEqual(coverRect(3000, 4000, 1.2), { x: 0, y: 750, w: 3000, h: 2500 }); // 세로 사진은 위아래를 자른다
  assert.deepEqual(coverRect(4000, 3000, 1), { x: 500, y: 0, w: 3000, h: 3000 }); // 가로 사진은 양옆을 자른다
  assert.deepEqual(coverRect(1200, 1000, 1.2), { x: 0, y: 0, w: 1200, h: 1000 }); // 비율이 같으면 그대로
});
