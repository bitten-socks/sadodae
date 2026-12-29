// 직접 조사 가격 CSV를 prices에 넣는다 (kind = manual, source = manual_survey).
//   npm run import:manual -- data/manual-prices/2026-12-20-fukuoka.csv [--dry-run]
// 형식은 src/collectors/manual.ts, 국내 판매가 조사 양식은 src/collectors/koreaSheet.ts 참고(첫 줄로 구분). 같은 날짜·매장·제품은 한 번만 들어간다(다시 실행해도 안전).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { extractAgeYears } from "../src/catalog/normalize";
import { findSimilar, isOtherDrink, isPack, productKey } from "../src/catalog/register";
import { decodeCsv, isKoreaSheet, parseKoreaSheet } from "../src/collectors/koreaSheet";
import { parseManualCsv } from "../src/collectors/manual";
import { kstDate } from "../src/collectors/pipeline";
import { loadCatalog } from "../src/collectors/save";
import { prices, products, stores } from "../src/db/schema";

config({ path: ".env.local" });

const SOURCE_ID = "manual_survey";

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const files = args.filter((a) => a !== "--dry-run");
  if (files.length === 0) throw new Error("CSV 파일 경로를 주세요");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL이 없습니다");

  const client = postgres(url, { prepare: false, max: 1 });
  const db = drizzle(client);
  try {
    const { existing, matcher } = await loadCatalog(db);
    let total = 0;
    for (const file of files) {
      // 파일마다 새로 만든다: 오류로 넣지 못한 파일의 새 술이 다음 파일에 남지 않게
      const ids = new Set(existing.map((r) => r.id));
      const pool = [...existing];
      const byKey = new Map(existing.flatMap((p) => p.names.map((n) => [productKey(n, p.volumeMl), p.id] as const)));
      const { rows, errors } = ((text) => (isKoreaSheet(text) ? parseKoreaSheet(text, ids, kstDate(new Date())) : parseManualCsv(text, ids)))(decodeCsv(readFileSync(file)));
      if (errors.length > 0) {
        console.error(`${file}\n${errors.join("\n")}`);
        process.exitCode = 1;
        continue;
      }
      // 목록에 없는 술: 이름·용량이 이미 있는 술과 같으면 그 술로, 아니면 새로 등록한다 (같은 이름은 늘 같은 id)
      const created = new Map<string, typeof products.$inferInsert>();
      for (const r of rows) {
        if (!r.newProduct) continue;
        const { category, nameKo, volumeMl, force } = r.newProduct;
        const key = productKey(nameKo, volumeMl);
        r.productId = byKey.get(key) ?? `survey-${createHash("sha1").update(key).digest("hex").slice(0, 10)}`;
        if (byKey.has(key)) continue;
        if (isPack(nameKo) || isOtherDrink(nameKo)) {
          errors.push(`${nameKo} ${volumeMl}ml: 묶음이거나 위스키·사케·와인이 아닌 술`);
          continue;
        }
        const aliasHit = matcher({ sourceId: SOURCE_ID, name: `${nameKo} ${volumeMl}ml` });
        const near = aliasHit ? pool.find((p) => p.id === aliasHit)! : findSimilar(nameKo, volumeMl, pool);
        if (near && !force) {
          const nearName = "names" in near ? near.names[0] : near.name;
          errors.push(`${nameKo} ${volumeMl}ml: 비슷한 술이 이미 있음 — ${nearName} (${near.id}). 같은 술이면 product_id에 그 id를, 다른 술이면 new!|… 로 적으세요`);
          continue;
        }
        byKey.set(key, r.productId);
        pool.push({ id: r.productId, volumeMl, names: [nameKo] });
        created.set(r.productId, {
          id: r.productId,
          origin: "reviewed",
          category,
          brand: nameKo.split(" ")[0],
          nameKo,
          volumeMl,
          ageYears: extractAgeYears(nameKo),
          matchNames: [nameKo],
        });
      }
      if (errors.length > 0) {
        console.error(`${file}\n${errors.join("\n")}`);
        process.exitCode = 1;
        continue;
      }
      for (const p of created.values()) console.log(`새 술: ${p.nameKo} ${p.volumeMl}ml (${p.id})`);
      if (dryRun) {
        console.log(`${file}: ${rows.length}행 (dry run)`);
        continue;
      }
      if (rows.length === 0) {
        console.log(`${file}: 채운 가격이 없습니다`);
        continue;
      }
      const inserted = await db.transaction(async (tx) => {
        if (created.size > 0) await tx.insert(products).values([...created.values()]).onConflictDoNothing({ target: products.id });
        const known = rows.filter((r) => r.storeCode);
        const storeRows = known.length === 0 ? [] : await tx
          .insert(stores)
          .values(
            [...new Map(known.map((r) => [r.storeCode, r])).values()].map((r) => ({
              sourceId: SOURCE_ID,
              code: r.storeCode,
              name: r.storeName,
              // 같은 파일 안에서 도시가 적힌 줄이 하나라도 있으면 그 도시
              city: rows.find((x) => x.storeCode === r.storeCode && x.city)?.city ?? null,
              chain: r.chain ?? null,
              region: r.region ?? null,
            })),
          )
          .onConflictDoUpdate({
            target: [stores.sourceId, stores.code],
            // 도시를 빈칸으로 적은 줄이 이미 정한 도시를 지우지 않게 한다 (적정가 계산이 매장의 지금 도시를 쓰므로 지난 가격까지 옮겨 간다)
            set: { name: sql`excluded.name`, city: sql`coalesce(excluded.city, ${stores.city})` },
          })
          .returning({ id: stores.id, code: stores.code });
        const storeId = new Map(storeRows.map((s) => [s.code, s.id]));
        const res = await tx
          .insert(prices)
          .values(
            rows.map((r) => ({
              productId: r.productId,
              sourceId: SOURCE_ID,
              storeId: storeId.get(r.storeCode) ?? null,
              collectedOn: r.date,
              currency: r.currency,
              price: r.price,
              kind: "manual" as const,
              taxIncluded: r.taxIncluded,
              promo: r.promo ?? false,
              promoUntil: r.promoUntil ?? null,
              // 행사가와 정상가를 같은 날 함께 남긴다 (src/korea/review.ts와 같은 표기)
              sourceSku: r.promo ? `${r.productId}:promo` : r.productId,
              sourceName: r.note ? `직접 조사: ${r.note}` : "직접 조사",
              url: r.url,
            })),
          )
          .onConflictDoNothing()
          .returning({ id: prices.id });
        return res.length;
      });
      for (const p of created.values()) existing.push({ id: p.id, volumeMl: p.volumeMl, names: [p.nameKo] });
      console.log(`${file}: ${rows.length}행 중 새로 ${inserted}행`);
      total += inserted;
    }
    console.log(`완료: 새 가격 ${total}행`);
    if (total > 0) console.log("적정가를 다시 계산하려면: npm run compute");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
