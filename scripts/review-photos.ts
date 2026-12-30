// 고객이 찍은 사진에서 읽은 가격 확인 (docs/spec-travel.md §4). 승인한 가격만 지역 대표가에 들어간다.
//   npm run review:photos                                              대기 중인 목록과 매장 번호
//   npm run review:photos -- --approve 1a2b3c4d-0 --reject 5e6f7a8b-0  번호로 승인·거절 (쉼표로 여러 개)
//   npm run review:photos -- --new 1a2b3c4d-0                          목록에 없는 술이면 새 술 후보로 (다음은 review:candidates)
//   고쳐서 승인: --store 번호=매장번호  --price 번호=세금포함엔  --drink 번호=제품id
// 중고 매장(2차 유통)에서 찍은 가격은 거절한다. 목록에 없는 술은 npm run review:candidates
// 승인하면 1시간 안에 대표가에 반영된다. 1차 사이트에는 다음 계산(npm run compute) 때 보인다
import { config } from "dotenv";
import { and, asc, eq, isNotNull, isNull, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { prices, products, stores } from "../src/db/schema";
import { CITIES, cityName } from "../src/market/city";
import { buildMarkets } from "../src/market/market";
import { applyPhotoReview, loadPhotoRows } from "../src/market/photoStore";
import { parseReview, REVIEWED_NAME } from "../src/market/review";

config({ path: ".env.local" });

async function main() {
  const decisions = parseReview(process.argv.slice(2));
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL이 없습니다");
  const client = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
  const db = drizzle(client);
  try {
    if (decisions.size > 0) {
      const plan = await db.transaction((tx) => applyPhotoReview(tx, decisions));
      console.log(`승인 ${plan.prices.length}건, 새 술 후보 ${plan.candidates.length}건, 거절 ${plan.marks.length - plan.prices.length - plan.candidates.length}건`);
      return;
    }
    const rows = await loadPhotoRows(db);
    const names = new Map((await db.select({ id: products.id, nameKo: products.nameKo, volumeMl: products.volumeMl }).from(products)).map((p) => [p.id, `${p.nameKo} ${p.volumeMl}ml`]));
    const shops = await db.select({ id: stores.id, name: stores.name, city: stores.city }).from(stores).where(isNotNull(stores.city)).orderBy(asc(stores.id));
    const known = await db
      .select({ city: stores.city, productId: prices.productId, storeName: stores.name, date: prices.collectedOn, price: prices.price, taxIncluded: prices.taxIncluded })
      .from(prices)
      .innerJoin(stores, eq(prices.storeId, stores.id))
      .where(and(eq(prices.currency, "JPY"), isNull(prices.voidedAt), or(eq(prices.kind, "manual"), eq(prices.sourceName, REVIEWED_NAME))));
    const markets = new Map(CITIES.map((c) => [c.id, buildMarkets(known.filter((k) => k.city === c.id))]));
    console.log(`확인 대기 ${rows.length}건`);
    for (const r of rows) {
      const now = r.productId ? markets.get(r.city)!.get(r.productId) : undefined;
      const drink = r.productId ? (names.get(r.productId) ?? r.productId) : r.item.none ? "술 모름" : `골라야 함 (후보: ${r.item.choices?.map((c) => `${names.get(c)} = ${c}`).join(", ")})`;
      const read = r.item.read;
      const notes = [
        read ? `읽은 라벨: ${[read.label, read.nameKo, read.volumeMl && `${read.volumeMl}ml`].filter(Boolean).join(" / ")}` : "읽은 라벨 없음",
        r.item.none && `⚠ 고객이 아니라고 함${r.item.productId ? ` (AI: ${names.get(r.item.productId)})` : ""}`,
        r.item.warn && `⚠ ${r.item.warn}`,
      ].filter(Boolean);
      console.log(
        [
          r.key,
          drink,
          `¥${r.yen?.toLocaleString()}${r.item.user && r.item.user.yen !== r.item.yen ? ` (읽은 가격 ¥${r.item.yen?.toLocaleString()})` : ""}`,
          now ? `지금 대표가 ¥${now.avgYen.toLocaleString()} (${now.shops.length}곳, ${Math.round((r.yen! / now.avgYen - 1) * 100)}%)` : "지금 대표가 없음",
          `${cityName(r.city)} ${shops.find((s) => s.id === r.storeId)?.name ?? "매장 모름"} · ${r.observedOn}`,
        ].join("\t") + `\n\t${notes.join(" · ")}`,
      );
    }
    console.log("\n매장 번호");
    for (const s of shops) console.log(`${s.id}\t${s.city}\t${s.name}`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  if (err instanceof Error && err.cause) console.error("원인:", err.cause);
  process.exit(1);
});
