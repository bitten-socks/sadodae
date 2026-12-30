import assert from "node:assert/strict";
import { test } from "node:test";
import data from "../../data/store-places.json";
import { cheapestStore, embedMapUrl, googleDirectionsUrl, googleMapUrl, storePlace, type StorePlace } from "./storePlaces";

test("가장 싼 매장: 면세가 순, 같으면 최근 확인한 곳, 없으면 null", () => {
  const s = (n: string, taxFreeYen: number, observedOn: string) => ({ n, taxFreeYen, observedOn });
  assert.equal(cheapestStore([s("a", 500, "2026-12-20"), s("b", 400, "2026-12-01"), s("c", 400, "2026-12-10")])?.n, "c");
  assert.equal(cheapestStore([]), null);
});

test("위치를 모르는 매장은 null", () => {
  assert.equal(storePlace("osaka", "처음 보는 매장"), null);
  assert.equal(storePlace("fukuoka", "빅카메라 오사카"), null);
});

test("저장한 위치는 그 도시 안에 있고 지도 주소가 만들어진다", () => {
  const center: Record<string, [number, number]> = { osaka: [34.68, 135.5], fukuoka: [33.59, 130.41], tokyo: [35.68, 139.75] };
  for (const [area, list] of Object.entries(data as Record<string, Record<string, StorePlace>>)) {
    for (const [name, p] of Object.entries(list)) {
      const [lat, lng] = center[area];
      assert.ok(Math.abs(p.lat - lat) < 0.2 && Math.abs(p.lng - lng) < 0.2, name);
      assert.ok(p.cid ? /^\d+$/.test(p.cid) : p.address, name);
      assert.ok(new URL(googleMapUrl(p)).hostname === "www.google.com" && googleDirectionsUrl(p).endsWith(`${p.lat},${p.lng}`));
      const [w, s, e, n] = new URL(embedMapUrl(p)).searchParams.get("bbox")!.split(",").map(Number);
      assert.ok(w < p.lng && p.lng < e && s < p.lat && p.lat < n, name);
    }
  }
});
