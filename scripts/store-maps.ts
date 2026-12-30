// 매장 위치 지도 그림을 만든다: data/store-places.json → public/store-maps/<map>.webp
//   npm run store:maps            아직 그림이 없는 매장만
//   npm run store:maps -- --force 모두 다시
// 바탕은 OpenStreetMap 타일(© OpenStreetMap contributors, ODbL). 매장당 타일 몇 장만 한 번 받고 화면에 출처를 적는다.
import { existsSync, mkdirSync } from "node:fs";
import sharp from "sharp";
import data from "../data/store-places.json";
import type { StorePlace } from "../src/web/storePlaces";

const [W, H, ZOOM, TILE] = [500, 256, 16, 256];
const OUT = "public/store-maps";
const PIN = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="56" viewBox="0 0 44 56"><path d="M22 54C22 54 41 33 41 20.500A19 19 0 0 0 3 20.500C3 33 22 54 22 54Z" fill="#c2410c" stroke="#fff" stroke-width="3"/><circle cx="22" cy="21" r="7" fill="#fff"/></svg>`,
);

/** 타일 서버가 가끔 연결을 끊어 세 번까지 다시 받는다. 거절 응답이면 바로 멈춘다 */
async function tile(x: number, y: number): Promise<Buffer> {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(`https://tile.openstreetmap.org/${ZOOM}/${x}/${y}.png`, {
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

async function draw(p: StorePlace) {
  const n = 2 ** ZOOM;
  const rad = (p.lat * Math.PI) / 180;
  const left = Math.round(((p.lng + 180) / 360) * n * TILE - W / 2);
  const top = Math.round(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n * TILE - H / 2);
  const [x0, y0] = [Math.floor(left / TILE), Math.floor(top / TILE)];
  const [cols, rows] = [Math.floor((left + W - 1) / TILE) - x0 + 1, Math.floor((top + H - 1) / TILE) - y0 + 1];
  const tiles = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      tiles.push({ input: await tile(x0 + x, y0 + y), left: x * TILE, top: y * TILE });
    }
  }
  const board = await sharp({ create: { width: cols * TILE, height: rows * TILE, channels: 3, background: "#eee" } }).composite(tiles).png().toBuffer();
  const crop = await sharp(board).extract({ left: left - x0 * TILE, top: top - y0 * TILE, width: W, height: H }).png().toBuffer();
  await sharp(crop)
    .composite([{ input: PIN, left: W / 2 - 22, top: H / 2 - 54 }]) // 핀 끝이 매장 위치
    .webp({ quality: 88 })
    .toFile(`${OUT}/${p.map}.webp`);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  for (const [name, p] of Object.values(data as Record<string, Record<string, StorePlace>>).flatMap((c) => Object.entries(c))) {
    if (existsSync(`${OUT}/${p.map}.webp`) && !process.argv.includes("--force")) continue;
    await draw(p);
    console.log(`${name} → ${OUT}/${p.map}.webp`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
