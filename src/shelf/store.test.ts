import assert from "node:assert/strict";
import { test } from "node:test";
import { hashIp, kstToday, normalizeStoreName, userStoreCode } from "./store";

test("같은 매장 이름은 띄어쓰기·전각·대소문자와 상관없이 같은 코드", () => {
  assert.equal(normalizeStoreName("  Don Quijote　天神 "), "don quijote 天神");
  assert.equal(userStoreCode("fukuoka", "ドン・キホーテ 天神"), userStoreCode("fukuoka", "ドン・キホーテ　天神"));
  assert.notEqual(userStoreCode("fukuoka", "A"), userStoreCode("osaka", "A"));
  assert.match(userStoreCode("tokyo", "x"), /^u-tokyo-[0-9a-f]{12}$/);
});

test("IP 해시는 날이 바뀌면 달라지고 IP를 그대로 담지 않는다", () => {
  const a = hashIp("203.0.113.5", "2026-12-21");
  assert.equal(a, hashIp("203.0.113.5", "2026-12-21"));
  assert.notEqual(a, hashIp("203.0.113.5", "2026-12-22"));
  assert.ok(!a.includes("203"));
});

test("KST 날짜", () => {
  assert.equal(kstToday(new Date("2026-12-21T15:30:00Z")), "2026-12-22");
  assert.equal(kstToday(new Date("2026-12-21T14:59:00Z")), "2026-12-21");
});
