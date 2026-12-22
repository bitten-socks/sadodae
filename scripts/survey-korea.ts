// 국내 판매가 조사 양식 CSV를 만든다 (spec §8-⑪).
//   npm run survey:korea -- data/manual-prices/private/2026-12-26-korea.csv
// 술은 data/korea-survey.json, 이름과 면세점가(참고)는 DB에서. 읽는 쪽은 src/collectors/koreaSheet.ts
import { existsSync, writeFileSync } from "node:fs";
import { config } from "dotenv";
import { desc, eq, and, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import picks from "../data/korea-survey.json";
import { KOREA_DATE_LABEL, KOREA_FIXED } from "../src/collectors/koreaSheet";
import { parseNewProduct } from "../src/collectors/manual";
import { fairPrices, products } from "../src/db/schema";

config({ path: ".env.local" });

const STORES = ["이마트", "트레이더스", "코스트코", "홈플러스", "롯데마트", "보틀벙커", "와인앤모어", "GS25", "CU", "데일리샷"];
const cell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v));

async function main() {
  const out = process.argv[2];
  if (!out) throw new Error("저장할 파일 경로가 필요합니다 (예: data/manual-prices/private/2026-12-26-korea.csv)");
  // 저장소가 공개라 국내 조사 파일은 git에 올리지 않는 폴더에만 만든다
  if (!out.replaceAll("\\", "/").includes("data/manual-prices/private/")) throw new Error("data/manual-prices/private/ 안에 저장하세요");
  if (existsSync(out)) throw new Error(`${out}이 이미 있습니다. 덮어쓰지 않습니다`);
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL이 없습니다");
  const client = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
  try {
    const db = drizzle(client);
    const ids = picks.filter((p) => !p.startsWith("new"));
    const rows = await db.select({ id: products.id, nameKo: products.nameKo, volumeMl: products.volumeMl }).from(products).where(inArray(products.id, ids));
    const byId = new Map(rows.map((r) => [r.id, r]));
    const [last] = await db.select({ d: fairPrices.computedOn }).from(fairPrices).orderBy(desc(fairPrices.computedOn)).limit(1);
    const free = last
      ? await db
          .select({ id: fairPrices.productId, krw: fairPrices.domesticKrw, cur: fairPrices.domesticCurrency, dutyFree: fairPrices.dutyFreeKrw })
          .from(fairPrices)
          .where(and(eq(fairPrices.computedOn, last.d), eq(fairPrices.area, "all"), inArray(fairPrices.productId, ids)))
      : [];
    const dutyFree = new Map(free.map((f) => [f.id, f.dutyFree ?? (f.cur === "USD" ? f.krw : null)]));
    const lines = [[KOREA_DATE_LABEL, ""], [...KOREA_FIXED, ...STORES]];
    for (const p of picks) {
      const fresh = parseNewProduct(p);
      const info = fresh && typeof fresh !== "string" ? fresh : byId.get(p);
      if (!info) throw new Error(`data/korea-survey.json: 알 수 없는 술 ${p}`);
      const krw = dutyFree.get(p);
      lines.push([p, info.nameKo, String(info.volumeMl), krw ? String(Math.round(krw / 100) * 100) : "", ...STORES.map(() => "")]);
    }
    const width = lines[1].length;
    const body = lines.map((l) => [...l, ...Array<string>(width - l.length).fill("")].map(cell).join(",")).join("\r\n");
    writeFileSync(out, `\uFEFF${body}\r\n`);
    console.log(`${out}: ${picks.length}종 × 매장 ${STORES.length}곳`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
