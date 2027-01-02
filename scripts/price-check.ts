// 운영자용 가격 확인표를 PC에서 여는 HTML 파일 하나로 만든다. DB는 읽기만 한다.
//   npm run check:prices              price-check.html을 만들고 브라우저로 연다
//   npm run check:prices -- --no-open  만들기만
// 공개하지 않는 국내 조사 가격이 들어 있어 파일은 커밋하지 않는다 (.gitignore).
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { asc, desc, eq, gte, isNull, and } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { kstDate } from "../src/collectors/pipeline";
import { collectRuns, fxRates, prices, products, sources, stores } from "../src/db/schema";
import type { City, Currency, FxRow } from "../src/pricing/fair";
import { buildPriceCheck, type CheckOffer } from "../src/review/priceCheck";

const root = fileURLToPath(new URL("..", import.meta.url));
// 작업용 폴더(worktree)에는 .env.local이 없어 원래 폴더의 것을 쓴다
config({ path: [`${root}.env.local`, `${root}../../../.env.local`], quiet: true });

const HISTORY = 200; // 기간이 지난 조사 가격도 "안 씀"으로 보이게 넉넉히 읽는다
const CURRENCIES = new Set(["JPY", "USD", "KRW"]);

async function main() {
  const args = process.argv.slice(2);
  const unknown = args.find((a) => a !== "--no-open");
  if (unknown) throw new Error(`모르는 인자: ${unknown}`);
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL이 없습니다");
  const asOf = kstDate(new Date());
  const from = new Date(Date.parse(`${asOf}T00:00:00Z`) - HISTORY * 86_400_000).toISOString().slice(0, 10);

  const client = postgres(url, { prepare: false, max: 1, max_pipeline: 1 });
  const data = await drizzle(client)
    .transaction(
      async (db) => {
        const productRows = await db.select().from(products).orderBy(asc(products.nameKo));
        const rows = await db
          .select({ p: prices, sourceName: sources.name, storeName: stores.name, region: stores.region, city: stores.city })
          .from(prices)
          .innerJoin(sources, eq(sources.id, prices.sourceId))
          .leftJoin(stores, eq(stores.id, prices.storeId))
          .where(and(isNull(prices.voidedAt), gte(prices.collectedOn, from)));
        const fx = (await db.select().from(fxRates).where(gte(fxRates.rateDate, from))).map(
          (r): FxRow => ({ date: r.rateDate, quote: r.quote as FxRow["quote"], krwPerUnit: r.krwPerUnit }),
        );
        const runs = await db
          .selectDistinctOn([collectRuns.sourceId], { name: sources.name, status: collectRuns.status, at: collectRuns.startedAt })
          .from(collectRuns)
          .innerJoin(sources, eq(sources.id, collectRuns.sourceId))
          .orderBy(collectRuns.sourceId, desc(collectRuns.startedAt));
        const offers = rows
          .filter((r) => CURRENCIES.has(r.p.currency))
          .map(({ p, sourceName, storeName, region, city }): CheckOffer => ({
            id: p.id,
            productId: p.productId,
            sourceId: p.sourceId,
            sourceName,
            storeId: p.storeId,
            storeName: storeName && region && !storeName.includes(region) ? `${storeName} (${region})` : storeName,
            city: city as City | null,
            sku: p.sourceSku,
            date: p.collectedOn,
            currency: p.currency as Currency,
            price: p.price,
            taxIncluded: p.taxIncluded,
            url: p.url,
            daily: p.kind === "online",
            promo: p.promo,
            rawName: p.sourceName,
            listPrice: p.listPrice,
          }));
        const check = buildPriceCheck({
          asOf,
          products: productRows.map((p) => ({ id: p.id, name: p.nameKo, nameJa: p.nameJa, category: p.category, volumeMl: p.volumeMl })),
          offers,
          fx,
        });
        return { ...check, madeAt: new Date().toISOString(), runs: runs.map((r) => ({ ...r, at: r.at.toISOString() })) };
      },
      { accessMode: "read only" },
    )
    .finally(() => client.end());

  const template = readFileSync(`${root}scripts/price-check.html`, "utf8");
  const json = JSON.stringify(data).replace(/</g, "\\u003c"); // 상품명에 </script>가 있어도 화면이 깨지지 않게
  const out = `${root}price-check.html`;
  writeFileSync(out, template.replace("__DATA__", () => json));
  const flagged = data.rows.filter((r) => r.flags.some((f) => f.kind !== "old")).length;
  console.log(`술 ${data.rows.length}종, 가격 ${data.rows.reduce((n, r) => n + r.prices.length, 0)}건, 확인할 술 ${flagged}종`);
  console.log(out);
  if (!args.includes("--no-open") && process.platform === "win32") spawn("explorer.exe", [out], { detached: true, stdio: "ignore" }).unref();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
