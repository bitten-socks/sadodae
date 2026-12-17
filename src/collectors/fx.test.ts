import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fetchFxRates, parseFrankfurter } from "./fx";

// 2026-12-18 실제 응답
const USD = { amount: 1.0, base: "USD", date: "2026-12-17", rates: { KRW: 1344.58 } };
const JPY = { amount: 1.0, base: "JPY", date: "2026-12-17", rates: { KRW: 8.3416 } };

describe("환율", () => {
  it("1단위당 원화와 실제 공시일을 남긴다", async () => {
    const urls: string[] = [];
    const rows = await fetchFxRates(async (url) => {
      urls.push(url);
      return Response.json(url.includes("base=USD") ? USD : JPY);
    }, "2026-12-18");
    assert.deepEqual(
      rows.map((r) => [r.quote, r.krwPerUnit, r.rateDate, r.publishedOn]),
      [
        ["USD", 1344.58, "2026-12-18", "2026-12-17"],
        ["JPY", 8.3416, "2026-12-18", "2026-12-17"],
      ],
    );
    assert.equal(urls.length, 2);
  });

  it("기준 통화가 다르거나 값이 없으면 오류", () => {
    assert.throws(() => parseFrankfurter("USD", JPY, "2026-12-18"), /구조가 바뀜/);
    assert.throws(() => parseFrankfurter("USD", { base: "USD", date: "2026-12-17", rates: {} }, "2026-12-18"));
  });
});
