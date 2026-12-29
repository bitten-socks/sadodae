import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { compareStores, type CityStorePrice } from "./stores";

const at = (storeName: string, productId: string, yen: number, area: CityStorePrice["area"] = "fukuoka"): CityStorePrice => ({
  area,
  storeKey: storeName,
  storeName,
  productId,
  taxFreeYen: Math.round((yen / 1.1) * 100) / 100, // DB와 같이 소수 둘째 자리까지
  observedOn: "2026-12-19",
});
// 2026-12-19 후쿠오카 조사 파일의 값
const FUKUOKA = [
  at("매장 A", "salute", 15400),
  at("돈키호테", "salute", 14949),
  at("TENJIN", "salute", 15180),
  at("돈키호테", "harmony", 15389),
  at("TENJIN", "harmony", 14300),
  at("돈키호테", "chita", 6479),
];

describe("매장 비교", () => {
  it("모두 확인된 매장끼리 합계를 견주고, 일부만 있으면 합계가 없다", () => {
    const c = compareStores(["harmony", "salute"], FUKUOKA, "fukuoka")!;
    assert.deepEqual(c.stores.map((s) => [s.storeName, s.count, s.totalYen]), [
      ["TENJIN", 2, 29480],
      ["돈키호테", 2, 30338],
      ["매장 A", 1, null],
    ]);
    assert.deepEqual([c.split?.totalYen, c.split?.savingYen], [29249, 231]);
  });
  it("한 곳에서만 확인된 술은 비교에서 빼고 알려 준다", () => {
    const c = compareStores(["chita", "salute"], FUKUOKA, "fukuoka")!;
    assert.deepEqual([c.compared, c.left], [["salute"], ["chita"]]);
    assert.equal(c.split, null); // 한 종이면 제일 싼 매장 하나로 끝난다
  });
  it("두 곳에서 확인된 술이 없거나 다른 도시면 비교를 열지 않는다", () => {
    assert.equal(compareStores(["chita"], FUKUOKA, "fukuoka"), null);
    assert.equal(compareStores(["salute"], FUKUOKA, "osaka"), null);
    assert.equal(compareStores([], FUKUOKA, "fukuoka"), null);
  });
  it("모두 파는 매장이 없으면 나눠 살 때의 합계만 있다", () => {
    const p = [at("가", "x", 1100), at("나", "x", 1210), at("나", "y", 2200), at("다", "y", 2090), at("가", "z", 3300), at("다", "z", 3410)];
    const c = compareStores(["x", "y", "z"], p, "fukuoka")!;
    assert.equal(c.stores.every((s) => s.totalYen === null), true);
    assert.deepEqual([c.split?.totalYen, c.split?.savingYen], [1100 + 2090 + 3300, null]);
  });
  it("값이 같으면 나눠 사라고 하지 않는다", () => {
    const p = [at("가", "x", 1100), at("나", "x", 1100), at("가", "y", 2200), at("나", "y", 2200)];
    assert.equal(compareStores(["x", "y"], p, "fukuoka")!.split, null);
    const q = [at("나", "x", 1100), at("가", "x", 1100), at("가", "y", 2200), at("나", "y", 2300)];
    assert.equal(compareStores(["x", "y"], q, "fukuoka")!.split, null);
  });
});
