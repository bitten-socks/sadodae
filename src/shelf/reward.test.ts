import assert from "node:assert/strict";
import { test } from "node:test";
import { DAILY_LIMIT, inCity, limitHit, MIN_PRICED_FOR_REWARD, rewardDecision, type RewardInput } from "./reward";

const ok: RewardInput = { mode: "shelf", capture: "live", inCity: true, pricedCount: MIN_PRICED_FOR_REWARD, hash: "00000000000000ff", earlierHashes: [] };

test("조건을 모두 채우면 자격", () => {
  assert.deepEqual(rewardDecision(ok), { eligible: true, reason: "ok" });
});

test("각 규칙", () => {
  assert.equal(rewardDecision({ ...ok, mode: "single" }).reason, "single_mode");
  assert.equal(rewardDecision({ ...ok, capture: "file" }).reason, "not_live");
  assert.equal(rewardDecision({ ...ok, inCity: null }).reason, "no_location");
  assert.equal(rewardDecision({ ...ok, inCity: false }).reason, "outside_city");
  assert.equal(rewardDecision({ ...ok, pricedCount: MIN_PRICED_FOR_REWARD - 1 }).reason, "too_few");
  assert.equal(rewardDecision({ ...ok, hash: null }).reason, "no_hash"); // 지문을 빼면 반복 검사를 못 한다
  // 10비트 차이 = 비슷함, 11비트 = 다름
  assert.equal(rewardDecision({ ...ok, earlierHashes: ["00000000000003ff"] }).reason, "similar_photo");
  assert.equal(rewardDecision({ ...ok, hash: "0000000000000000", earlierHashes: ["00000000000007ff"] }).reason, "ok");
});

test("도시 반경", () => {
  assert.equal(inCity("fukuoka", { lat: 33.5897, lng: 130.4207 }), true); // 하카타역
  assert.equal(inCity("fukuoka", { lat: 34.6937, lng: 135.5023 }), false); // 오사카
  assert.equal(inCity("tokyo", null), null);
});

test("호출 한도", () => {
  assert.equal(limitHit("single", { device: 0, ip: 0, total: 0 }), null);
  assert.equal(limitHit("single", { device: DAILY_LIMIT.device.single, ip: 0, total: 0 }), "device");
  assert.equal(limitHit("shelf", { device: DAILY_LIMIT.device.shelf - 1, ip: 0, total: 0 }), null);
  assert.equal(limitHit("shelf", { device: 0, ip: DAILY_LIMIT.ip, total: 0 }), "ip");
  assert.equal(limitHit("shelf", { device: 0, ip: 0, total: DAILY_LIMIT.total }), "total");
});
