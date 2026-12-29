import assert from "node:assert/strict";
import { test } from "node:test";
import config from "../../next.config";
import data from "../../data/product-images.json";
import { imageDonor, productImage } from "./images";

const row = (id: string, imageUrl: string | null = null, volumeMl = 700) => ({ id, volumeMl, imageUrl, imageSource: imageUrl && "신라면세점 https://www.shilladfs.com/p/1" });
const [sameId, donorId] = Object.entries(data.sameDrink)[0]!;
const [openId, open] = Object.entries(data.openLicense)[0]!;

test("DB 이미지가 있으면 그대로, 없으면 다른 용량 병, 그다음 공개 사진", () => {
  assert.equal(productImage(row(sameId, "https://a/x.jpg")).imageUrl, "https://a/x.jpg");
  assert.equal(imageDonor(row(sameId, "https://a/x.jpg")), null);
  assert.equal(imageDonor(row(sameId)), donorId);
  assert.deepEqual(productImage(row(sameId), row(donorId, "https://a/y.jpg", 1000)), { imageUrl: "https://a/y.jpg", imageSource: "신라면세점(1000ml 병) https://www.shilladfs.com/p/1" });
  assert.deepEqual(productImage(row(openId)), { imageUrl: open.url, imageSource: `${open.credit} ${open.page}` });
  assert.equal(productImage(row("없는 술")).imageUrl, null);
});

test("공개 사진은 모두 라이선스를 적고, 허용한 주소에서만 온다", () => {
  const hosts = (config.images?.remotePatterns ?? []).map((p) => (p as { hostname: string }).hostname);
  for (const [id, o] of Object.entries(data.openLicense)) {
    assert.match(o.credit, /\S · (CC BY|CC0|Public domain)/, id);
    assert.ok(hosts.includes(new URL(o.url).hostname), o.url);
    assert.ok(!(id in data.sameDrink), id);
  }
});
