import assert from "node:assert/strict";
import { test } from "node:test";
import data from "../../data/store-places.json";
import { cameraTiles, fitCamera, mapView, markersOn, panBy, screenOf, tilesOf, zoomAround } from "./storeMap";
import type { StorePlace } from "./storePlaces";

/** 한 도시 매장들로 나올 수 있는 모든 경우. 술마다 가격이 있는 매장과 제일 싼 곳이 다르다 */
function cases<T>(list: T[]): { best: T; others: T[] }[] {
  const sets = list.reduce<T[][]>((all, item) => [...all, ...all.map((s) => [...s, item])], [[]]);
  return sets.flatMap((s) => s.map((best) => ({ best, others: s.filter((p) => p !== best) })));
}

const near = (a: number, b: number, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${a} ≠ ${b}`);
const covers = (tiles: { left: number; top: number; size?: number }[], w: number, h: number) =>
  Math.min(...tiles.map((t) => t.left)) <= 0 &&
  Math.min(...tiles.map((t) => t.top)) <= 0 &&
  Math.max(...tiles.map((t) => t.left + (t.size ?? 256))) >= w &&
  Math.max(...tiles.map((t) => t.top + (t.size ?? 256))) >= h;

const cities = Object.values(data as Record<string, Record<string, StorePlace>>).map((c) => Object.values(c));

test("매장이 하나면 가까이 보여 준다", () => {
  assert.equal(mapView(cities[0][0], []).zoom, 16);
});

test("어느 경우든 제일 싼 곳이 한가운데이고, 모든 매장이 보이고, 조각이 그림을 덮는다", () => {
  for (const places of cities) {
    for (const { best, others } of cases(places)) {
      const view = mapView(best, others);
      const m = markersOn(view, best, others);
      const names = [best, ...others].map((p) => p.nameJa).join();
      assert.ok(Math.abs(m.best.x - view.width / 2) <= 1 && Math.abs(m.best.y - view.height / 2) <= 1, names);
      for (const { x, y } of m.others) {
        assert.ok(x >= 20 && x <= view.width - 20 && y >= 20 && y <= view.height - 20, names);
        assert.ok(Math.hypot(x - m.best.x, y - m.best.y) >= 18.5, names); // 빨간 표시에 가려지지 않는다
      }
      m.others.forEach((a, i) => m.others.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 7, names)));
      assert.ok(covers(tilesOf(view), view.width, view.height), names);
    }
  }
});

test("크게 보기: 어느 경우든 제일 싼 곳이 한가운데이고 모든 매장이 들어온다", () => {
  for (const [w, h] of [[375, 560], [768, 500]]) {
    for (const { best, others } of cities.flatMap(cases)) {
      const c = fitCamera(best, others, w, h);
      const b = screenOf(c, best, w, h);
      near(b.x, w / 2);
      near(b.y, h / 2);
      for (const p of others) {
        const { x, y } = screenOf(c, p, w, h);
        assert.ok(x >= 47 && x <= w - 47 && y >= 47 && y <= h - 47, p.nameJa);
      }
      assert.ok(covers(cameraTiles(c, w, h), w, h));
    }
  }
});

test("확대해도 손가락 자리의 땅은 그대로이고, 배율은 끝에서 멈춘다", () => {
  const [a, b] = cities[0];
  const c = fitCamera(a, [b], 375, 560);
  const at = screenOf(c, b, 375, 560);
  const z = screenOf(zoomAround(c, 1.3, { x: at.x - 187.5, y: at.y - 280 }), b, 375, 560);
  near(z.x, at.x);
  near(z.y, at.y);
  const far = zoomAround(c, 99, { x: 50, y: 50 });
  assert.equal(far.zoom, 18);
  assert.deepEqual(zoomAround(far, 1, { x: 50, y: 50 }), far);
  assert.ok(cameraTiles(far, 375, 560).length <= 12);
});

test("끌면 그만큼 움직인다", () => {
  const [a] = cities[0];
  const p = screenOf(panBy(fitCamera(a, [], 375, 560), { x: 30, y: -20 }), a, 375, 560);
  near(p.x, 217.5);
  near(p.y, 260);
});
