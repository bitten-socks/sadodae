import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import data from "../../data/store-places.json";
import { mapView, placeOn, subsets, tilesOf } from "./storeMap";
import type { StorePlace } from "./storePlaces";

const cities = Object.values(data as Record<string, Record<string, StorePlace>>).map((c) => Object.values(c));

test("매장이 하나면 가까이, 한가운데에 둔다", () => {
  const p = cities[0][0];
  const view = mapView([p]);
  assert.equal(view.zoom, 16);
  const { x, y } = placeOn(view, p);
  assert.ok(Math.abs(x - 250) <= 1 && Math.abs(y - 128) <= 1);
});

test("어느 매장 조합이든 모두 지도 안에 있고 필요한 조각이 있다", () => {
  for (const places of cities) {
    for (const set of subsets(places)) {
      const view = mapView(set);
      for (const p of set) {
        const { x, y } = placeOn(view, p);
        assert.ok(x >= 20 && x <= view.width - 20 && y >= 20 && y <= view.height - 20, p.nameJa);
      }
      // 표시(StoreMap의 반지름 12와 7)가 가까운 매장을 완전히 가리지 않는다
      const at = set.map((p) => placeOn(view, p));
      at.forEach((a, i) => at.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 14, set.map((p) => p.nameJa).join())));
      for (const t of tilesOf(view)) assert.ok(existsSync(`public${t.path}`), `${t.path}: npm run store:maps`);
    }
  }
});

test("모든 조합", () => assert.deepEqual(subsets([1, 2]), [[1], [2], [1, 2]]));
