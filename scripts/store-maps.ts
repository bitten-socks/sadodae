// 매장 위치 지도의 바탕 조각을 받는다: data/store-places.json → public/map-tiles/<배율>-<x>-<y>.webp
//   npm run store:maps   아직 없는 조각만 받고, 더 쓰지 않는 조각은 지운다
// 바탕은 OpenStreetMap 타일(© OpenStreetMap contributors, ODbL). 매장 둘레의 조각만 한 번 받아 두고 화면에 출처를 적는다.
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import sharp from "sharp";
import data from "../data/store-places.json";
import { cases, mapView, tilesOf } from "../src/web/storeMap";
import type { StorePlace } from "../src/web/storePlaces";

const OUT = "public/map-tiles";

/** 타일 서버가 가끔 연결을 끊어 세 번까지 다시 받는다. 거절 응답이면 바로 멈춘다 */
async function tile(zoom: number, x: number, y: number): Promise<Buffer> {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(`https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`, {
        headers: { "User-Agent": "store-map-builder/1.0" },
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
      if (res.status < 500) i = 3;
      throw new Error(`타일 응답 ${res.status}`);
    } catch (err) {
      if (i >= 3) throw err;
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const cities = Object.values(data as Record<string, Record<string, StorePlace>>).map((c) => Object.values(c));
  const need = new Map(cities.flatMap((places) => cases(places).flatMap((c) => tilesOf(mapView(c.best, c.others)))).map((t) => [`public${t.path}`, t]));
  let added = 0;
  for (const [file, t] of need) {
    if (existsSync(file)) continue;
    await sharp(await tile(t.zoom, t.x, t.y)).webp({ quality: 85 }).toFile(file);
    added++;
  }
  const unused = readdirSync(OUT).filter((f) => f.endsWith(".webp") && !need.has(`${OUT}/${f}`));
  for (const f of unused) rmSync(`${OUT}/${f}`);
  console.log(`조각 ${need.size}장 중 새로 ${added}장, 지움 ${unused.length}장`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
