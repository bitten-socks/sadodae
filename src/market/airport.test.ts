import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AirportRow } from "../web/airport";
import { airportGapYen, airportsIn } from "./airport";

const row = (sourceId: string, price: number, productId = "a"): AirportRow => ({ productId, sourceId, price, listPrice: null, on: "2027-01-01", url: null });
const rows = [row("kix_dfs", 24300), row("nrt_dfs", 20655), row("hnd_dfs", 20000), row("kix_dfs", 1, "b")];

describe("공항 면세점 가격", () => {
  it("고른 지역의 공항만, 싼 순서로", () => {
    assert.deepEqual(airportsIn(rows, "a", "osaka").map((p) => [p.label, p.yen]), [["간사이공항", 24300]]);
    assert.deepEqual(airportsIn(rows, "a", "tokyo").map((p) => p.label), ["하네다공항", "나리타공항"]);
    assert.deepEqual(airportsIn(rows, "a", "fukuoka"), []);
  });
  it("시내는 환급받은 대표가로, 공항은 그대로 견준다", () => {
    const [kix] = airportsIn(rows, "a", "osaka");
    assert.equal(airportGapYen(kix, { avgYen: 22000, shops: [] }), 4300); // 환급받으면 20,000엔
    assert.equal(airportGapYen(kix, { avgYen: 33000, shops: [] }), -5700); // 환급받아도 30,000엔이면 공항이 싸다
    assert.equal(airportGapYen(kix, { avgYen: 27500, shops: [] }), 0); // 25,000엔: 5% 이내는 비슷한 것으로
  });
});
