import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { airportOnly, airportPrices, latestAirportRows, type AirportRow } from "./airport";
import type { ListItem } from "./pricing";

const TODAY = "2027-01-10";
const row = (productId: string, sourceId: string, price: number, p: Partial<AirportRow> = {}): AirportRow => ({ productId, sourceId, price, listPrice: null, on: TODAY, url: null, ...p });

describe("공항 면세점 가격 (§8-⑭)", () => {
  it("공항마다 가장 최근 수집일만 쓰고, 그날 없는 상품과 30일 지난 공항은 뺀다", () => {
    const rows = [
      row("a", "kix_dfs", 100),
      row("b", "kix_dfs", 100, { on: "2027-01-09" }),
      row("a", "hnd_dfs", 100, { on: "2026-12-11" }),
      row("a", "nrt_dfs", 100, { on: "2026-12-10" }),
      row("a", "shilla_dfs", 100),
    ];
    assert.deepEqual(latestAirportRows(rows, TODAY).map((r) => [r.productId, r.sourceId]), [["a", "kix_dfs"], ["a", "hnd_dfs"]]);
  });
  it("싼 순서로, 가까운 도시의 가장 싼 면세가와 견준다", () => {
    const stores = [{ area: "osaka", taxFreeYen: 7000 }, { area: "osaka", taxFreeYen: 6350.4 }, { area: "fukuoka", taxFreeYen: 100 }];
    const got = airportPrices([row("a", "kix_dfs", 13000, { listPrice: 15000 }), row("a", "hnd_dfs", 12000), row("b", "nrt_dfs", 1)], "a", stores);
    assert.deepEqual(got.map((p) => [p.label, p.yen, p.regularYen, p.city]), [
      ["하네다공항", 12000, null, null], // 도쿄 가격이 없으면 견주지 않는다
      ["간사이공항", 13000, 15000, { label: "오사카", gapYen: 6650 }],
    ]);
  });
  it("공항이 더 싸면 차이가 음수, 같은 공항의 상품이 둘이면 싼 쪽", () => {
    const [p] = airportPrices([row("a", "nrt_dfs", 900), row("a", "nrt_dfs", 800)], "a", [{ area: "tokyo", taxFreeYen: 1000 }]);
    assert.deepEqual([p.yen, p.city], [800, { label: "도쿄", gapYen: -200 }]);
  });
  it("공항에서만 파는 술: 확인한 한정판이고 다른 곳의 가격이 없고 그 도시의 공항에 있는 것", () => {
    const item = (id: string, p: Partial<ListItem> = {}) => ({ id, japanCities: [], dutyFree: null, retail: null, ...p }) as unknown as ListItem;
    const items = [item("a"), item("b"), item("city", { japanCities: ["osaka"] }), item("normal"), item("tokyo")];
    const rows = [row("a", "kix_dfs", 300), row("b", "kix_dfs", 200), row("b", "hnd_dfs", 100), row("city", "kix_dfs", 1), row("normal", "kix_dfs", 1), row("tokyo", "hnd_dfs", 1)];
    const ids = new Set(["a", "b", "city", "tokyo"]);
    assert.deepEqual(airportOnly(items, rows, "osaka", ids).map((x) => [x.item.id, x.prices.map((p) => p.label)]), [["b", ["간사이공항"]], ["a", ["간사이공항"]]]);
    assert.deepEqual(airportOnly(items, rows, "fukuoka", ids), []);
  });
});
