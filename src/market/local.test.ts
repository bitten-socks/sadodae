import assert from "node:assert/strict";
import { test } from "node:test";
import data from "../../data/local-drinks.json";
import { CITIES } from "./city";
import { allLocalDrinks, localDrinks, localKinds, localSources } from "./local";

test("지역 술마다 일본어 이름·만든 곳·설명·자료가 있고, 자료는 모두 쓰인다", () => {
  for (const d of allLocalDrinks) {
    assert.match(d.nameJa, /[぀-ヿ一-鿿]/, d.nameKo);
    assert.ok(d.place && d.maker && d.line, d.nameKo);
    assert.ok(d.sources.length > 0 && d.sources.every((s) => Object.hasOwn(data.sources, s)), d.nameKo);
    assert.ok(d.volumeMl === null || d.volumeMl > 0);
    assert.ok(CITIES.some((c) => c.id === d.city) && ["sake", "shochu"].includes(d.kind));
    assert.ok(d.productId === null || /^[a-z0-9-]+$/.test(d.productId));
  }
  const used = new Set(allLocalDrinks.flatMap((d) => d.sources));
  assert.deepEqual(Object.keys(data.sources).filter((k) => !used.has(k)), []);
  assert.equal(new Set(allLocalDrinks.map((d) => `${d.city} ${d.nameJa}`)).size, allLocalDrinks.length);
});

test("도시 안에서 만든 술이 근처 산지보다 먼저 나오고, 다른 지역 술은 섞이지 않는다", () => {
  for (const { id } of CITIES) {
    const list = localDrinks(id);
    assert.ok(list.length > 0 && list.every((d) => d.city === id));
    const firstNear = list.findIndex((d) => d.near);
    assert.ok(firstNear > 0 && list.slice(firstNear).every((d) => d.near));
  }
});

test("고베·교토·사가처럼 도시 밖에서 만든 술은 근처 산지로 표시한다", () => {
  const own = { osaka: "오사카", fukuoka: "후쿠오카", tokyo: "도쿄" };
  for (const d of allLocalDrinks) assert.equal(!d.near, d.place.startsWith(own[d.city]) && !d.place.endsWith("섬"), d.nameKo);
});

test("종류로 거르고, 종류가 하나뿐인 지역은 버튼이 없다", () => {
  assert.ok(localDrinks("tokyo", "shochu").every((d) => d.kind === "shochu"));
  assert.equal(localDrinks("tokyo", "shochu").length + localDrinks("tokyo", "sake").length, localDrinks("tokyo").length);
  assert.deepEqual(localKinds("osaka"), []);
  assert.deepEqual(localKinds("fukuoka").map((k) => k.id), ["sake", "shochu"]);
});

test("자료는 겹치지 않게 한 번씩만", () => {
  const list = localSources(localDrinks("osaka"));
  assert.equal(new Set(list.map((s) => s.url)).size, list.length);
});
