// 매대 사진에서 나온, 목록에 없는 술 확인 (spec §4-3). 승인하면 술과 그 가격이 함께 올라간다.
//   npm run review:candidates                                  대기 중인 목록
//   npm run review:candidates -- --approve 3,5 --reject 6      번호로 승인·거절
//   npm run review:candidates -- --approve 3 --name "3=아란 10년" --volume 3=700   이름·용량을 고쳐 승인
//   npm run review:candidates -- --link 4=yamazaki-12-700      이미 있는 술이면 가격만 붙이기
//   npm run review:candidates -- --approve 3 --store 3=36       매장을 모르는 엔 가격에 매장 적기 (가격 없이 술만: --no-price 3)
//   npm run review:candidates -- --force 7                     비슷한 술이 있어도 새 술로
// 승인한 뒤 화면에 반영하려면 npm run compute
import { config } from "dotenv";
import { asc, eq, isNotNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { findSimilar } from "../src/catalog/register";
import { stores } from "../src/db/schema";
import { applyCandidates, loadExisting, loadPending, parseDecisions, pricedOf } from "../src/shelf/candidates";

config({ path: ".env.local" });

async function main() {
  const decisions = parseDecisions(process.argv.slice(2));
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL이 없습니다");
  const client = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
  const db = drizzle(client);
  try {
    if (decisions.size === 0) {
      const rows = await loadPending(db);
      const existing = await loadExisting(db);
      const storeNames = new Map((await db.select({ id: stores.id, name: stores.name }).from(stores).where(eq(stores.sourceId, "shelf_photo"))).map((s) => [s.id, s.name]));
      for (const s of await db.select({ id: stores.id, name: stores.name }).from(stores).where(eq(stores.sourceId, "manual_survey"))) storeNames.set(s.id, s.name);
      console.log(`확인 대기 ${rows.length}건`);
      for (const c of rows) {
        const near = c.nameKo && c.volumeMl ? findSimilar(c.nameKo, c.volumeMl, existing) : null;
        console.log(
          [
            c.id,
            `${c.nameKo ?? "(한국어 이름 없음)"} / ${c.labelText}${c.nameEn ? ` / ${c.nameEn}` : ""}`,
            `${c.category ?? "품목 모름"} ${c.volumeMl ? `${c.volumeMl}ml` : "용량 모름"}`,
            c.priceKrw != null ? `${c.priceKrw.toLocaleString()}원${c.promo ? ` 행사${c.regularKrw ? ` (정상가 ${c.regularKrw.toLocaleString()}원)` : ""}${c.promoUntil ? ` ~${c.promoUntil}` : ""}` : ""}` : c.priceYen != null ? `¥${c.priceYen.toLocaleString()}` : "가격 없음",
            `${(c.storeId && storeNames.get(c.storeId)) || "매장 모름"} · ${c.observedOn}`,
          ].join("\t") + (near ? `\n\t↳ 비슷한 술: ${near.name} (${near.id})` : ""),
        );
      }
      console.log("\n일본 매장 번호");
      for (const s of await db.select({ id: stores.id, city: stores.city, name: stores.name }).from(stores).where(isNotNull(stores.city)).orderBy(asc(stores.id))) console.log(`${s.id}\t${s.city}\t${s.name}`);
      return;
    }
    const plan = await db.transaction((tx) => applyCandidates(tx, decisions));
    for (const p of plan.created) console.log(`새 술: ${p.nameKo} ${p.volumeMl}ml (${p.id})`);
    const rejected = [...decisions.values()].filter((d) => d.kind === "reject").length;
    console.log(`새 술 ${plan.created.length}종, 가격 ${pricedOf(plan).length}건, 거절 ${rejected}건`);
    if (pricedOf(plan).length > 0) console.log("화면에 반영하려면: npm run compute");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
