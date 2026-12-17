import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BlockedError, createPoliteFetch, HttpError, USER_AGENT } from "./http";

function fakeClock() {
  let t = 0;
  const sleeps: number[] = [];
  return {
    now: () => t,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      t += ms;
    },
    sleeps,
  };
}

function fakeFetch(statuses: number[]) {
  const calls: Array<{ url: string; ua: string | null }> = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, ua: new Headers(init.headers).get("user-agent") });
    const status = statuses.shift() ?? 200;
    return new Response("ok", { status });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe("createPoliteFetch", () => {
  it("요청 사이 최소 간격을 지키고 고정 User-Agent를 보낸다", async () => {
    const clock = fakeClock();
    const f = fakeFetch([200, 200]);
    const get = createPoliteFetch({ minIntervalMs: 5000, fetchImpl: f.impl, sleep: clock.sleep, now: clock.now });
    await get("https://a/1");
    await get("https://a/2");
    assert.deepEqual(clock.sleeps, [5000]);
    assert.equal(f.calls[0].ua, USER_AGENT);
  });

  it("차단 응답(403·406·429)은 다시 시도하지 않는다", async () => {
    for (const status of [403, 406, 429]) {
      const clock = fakeClock();
      const f = fakeFetch([status, 200]);
      const get = createPoliteFetch({ minIntervalMs: 0, fetchImpl: f.impl, sleep: clock.sleep, now: clock.now });
      await assert.rejects(get("https://a"), BlockedError);
      assert.equal(f.calls.length, 1);
    }
  });

  it("5xx는 두 번까지 다시 시도한다", async () => {
    const clock = fakeClock();
    const f = fakeFetch([503, 502, 200]);
    const get = createPoliteFetch({ minIntervalMs: 1000, fetchImpl: f.impl, sleep: clock.sleep, now: clock.now });
    const res = await get("https://a");
    assert.equal(res.status, 200);
    assert.equal(f.calls.length, 3);
  });

  it("404는 바로 실패한다", async () => {
    const clock = fakeClock();
    const f = fakeFetch([404]);
    const get = createPoliteFetch({ minIntervalMs: 0, fetchImpl: f.impl, sleep: clock.sleep, now: clock.now });
    await assert.rejects(get("https://a"), HttpError);
  });
});
