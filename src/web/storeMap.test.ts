import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import data from "../../data/store-places.json";
import { cases, mapView, markersOn, tilesOf } from "./storeMap";
import type { StorePlace } from "./storePlaces";

const cities = Object.values(data as Record<string, Record<string, StorePlace>>).map((c) => Object.values(c));

test("매장이 하나면 가까이 보여 준다", () => {
  assert.equal(mapView(cities[0][0], []).zoom, 16);
});

test("어느 경우든 제일 싼 곳이 한가운데이고, 모든 매장이 보이고, 필요한 조각이 있다", () => {
  const tiles = new Set<string>();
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
      for (const t of tilesOf(view)) tiles.add(t.path);
    }
  }
  for (const path of tiles) assert.ok(existsSync(`public${path}`), `${path}: npm run store:maps`);
});

test("모든 경우", () => {
  assert.deepEqual(cases([1, 2]), [
    { best: 1, others: [] },
    { best: 2, others: [] },
    { best: 1, others: [2] },
    { best: 2, others: [1] },
  ]);
});
