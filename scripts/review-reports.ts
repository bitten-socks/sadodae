// 사용자가 알려준 국내 가격 확인 (spec §8-⑪). 승인한 것만 prices로 옮긴다.
//   npm run review:reports                               대기 중인 목록
//   npm run review:reports -- --approve 3,5 --reject 4   번호로 승인·거절 (목록에 보인 번호만)
// 승인한 뒤 화면에 반영하려면 npm run compute
import { config } from "dotenv";
import { and, asc, eq, isNull, max, min } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { priceReports, prices, products } from "../src/db/schema";
import { applyReview, storeOf } from "../src/korea/review";

config({ path: ".env.local" });

function parseArgs(argv: string[]) {
  const pick = { approve: [] as number[], reject: [] as number[] };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i].replace(/^--/, "");
    if (key !== "approve" && key !== "reject") throw new Error(`모르는 인자: ${argv[i]}`);
    const ids = (argv[i + 1] ?? "").split(",").map(Number);
    if (ids.some((n) => !Number.isInteger(n) || n <= 0)) throw new Error(`번호를 쉼표로 적으세요: ${argv[i]} 3,5`);
    pick[key].push(...ids);
  }
  if (pick.approve.some((n) => pick.reject.includes(n))) throw new Error("같은 번호를 승인과 거절에 함께 적었습니다");
  return pick;
}

async function main() {
  const { approve, reject } = parseArgs(process.argv.slice(2));
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL이 없습니다");
  const client = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
  const db = drizzle(client);
  try {
    if (approve.length + reject.length === 0) {
      const rows = await db
        .select({ r: priceReports, nameKo: products.nameKo, volumeMl: products.volumeMl })
        .from(priceReports)
        .innerJoin(products, eq(products.id, priceReports.productId))
        .where(eq(priceReports.status, "pending"))
        .orderBy(asc(products.nameKo), asc(priceReports.id));
      console.log(`확인 대기 ${rows.length}건`);
      for (const { r, nameKo, volumeMl } of rows) {
        // 이미 아는 원화 가격과 견줘 자릿수 실수나 장난을 찾기 쉽게
        const [k] = await db
          .select({ lo: min(prices.price), hi: max(prices.price) })
          .from(prices)
          .where(and(eq(prices.productId, r.productId), eq(prices.currency, "KRW"), isNull(prices.voidedAt)));
        const s = storeOf(r);
        const known = k?.lo != null ? ` · 지금까지 ${Number(k.lo).toLocaleString()}~${Number(k.hi).toLocaleString()}원` : "";
        console.log(`${r.id}\t${nameKo} ${volumeMl}ml\t${r.priceKrw.toLocaleString()}원${r.promo ? ` 행사${r.promoUntil ? ` ~${r.promoUntil}` : ""}` : ""}${r.submissionId ? " · 사진" : ""}\t${s ? s.name + (s.region ? ` (${s.region})` : "") : "매장 모름"}\t${r.createdOn} · 기기 ${r.deviceId.slice(0, 4)}${known}`);
      }
      return;
    }
    const notes = await db.transaction((tx) => applyReview(tx, { approve, reject }));
    for (const n of notes) console.log(n);
    console.log(`승인 ${approve.length}건, 거절 ${reject.length}건`);
    if (approve.length > 0) console.log("화면에 반영하려면: npm run compute");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
