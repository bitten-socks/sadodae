import assert from "node:assert/strict";
import { test } from "node:test";
import { dHashFromRgba, hamming, isHash } from "./hash";

const img = (f: (x: number, y: number) => number) => {
  const a: number[] = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 9; x++) { const v = f(x, y); a.push(v, v, v, 255); }
  return a;
};

test("지문은 16자리 16진이고 같은 그림은 같다", () => {
  const h = dHashFromRgba(img((x, y) => (x * 31 + y * 17) % 256));
  assert.ok(isHash(h));
  assert.equal(hamming(h, dHashFromRgba(img((x, y) => (x * 31 + y * 17) % 256))), 0);
});

test("살짝 밝기만 다른 사진은 가깝고, 다른 그림은 멀다", () => {
  const base = (x: number, y: number) => ((x * 53 + y * 97) * 7) % 200;
  const a = dHashFromRgba(img(base));
  const brighter = dHashFromRgba(img((x, y) => base(x, y) + 30));
  const other = dHashFromRgba(img((x, y) => ((x * 13 + y * 41) * 11) % 200));
  assert.equal(hamming(a, brighter), 0);
  assert.ok(hamming(a, other) > 10);
});

test("크기가 틀리면 거부", () => {
  assert.throws(() => dHashFromRgba([1, 2, 3, 4]));
});
