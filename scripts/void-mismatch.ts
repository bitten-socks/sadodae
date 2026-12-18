// 잘못 묶인 출처 상품을 정리한다. 가격 원본은 지우지 않는다(spec §9-4).
//   npm run void:mismatch -- --source shilla_dfs --sku 5563229 --sku 6132999 --reason "면세 전용 한정판" [--dry-run]
// - prices: 그 SKU의 행에 voided_at·void_reason을 기록 (이미 무효면 그대로)
// - product_aliases: 수집기가 자동으로 넣은 그 SKU의 source_sku 별칭을 지운다
// - products: 그 SKU 상품 페이지에서 가져온 제품 이미지를 비운다 (다음 수집 때 맞는 상품에서 다시 채워진다)
// 먼저 catalog.json의 excludes를 고쳐 다음 수집부터 다시 묶이지 않게 한 뒤 실행한다.
import { config } from "dotenv";
import { and, eq, inArray, isNull, like, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { prices, productAliases, products } from "../src/db/schema";

config({ path: ".env.local" });

function parseArgs(argv: string[]) {
  let source = "";
  let reason = "";
  let dryRun = false;
  const skus: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (!v || v.startsWith("--")) throw new Error(`${a} 뒤에 값이 필요합니다`);
      return v;
    };
    if (a === "--source") source = next();
    else if (a === "--sku") skus.push(next());
    else if (a === "--reason") reason = next();
    else if (a === "--dry-run") dryRun = true;
    else throw new Error(`모르는 인자: ${a}`);
  }
  if (!source || skus.length === 0 || !reason) throw new Error("--source, --sku(하나 이상), --reason이 필요합니다");
  return { source, skus, reason, dryRun };
}

async function main() {
  const { source, skus, reason, dryRun } = parseArgs(process.argv.slice(2));
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL이 없습니다");
  const client = postgres(url, { prepare: false, max: 1 });
  const db = drizzle(client);
  try {
    const priceWhere = and(eq(prices.sourceId, source), inArray(prices.sourceSku, skus), isNull(prices.voidedAt));
    const aliasWhere = and(
      eq(productAliases.sourceId, source),
      eq(productAliases.kind, "source_sku"),
      inArray(productAliases.value, skus),
    );
    const targets = await db
      .select({ id: prices.id, productId: prices.productId, sku: prices.sourceSku, name: prices.sourceName, on: prices.collectedOn })
      .from(prices)
      .where(priceWhere);
    const aliases = await db.select().from(productAliases).where(aliasWhere);
    const imageWhere = or(...skus.map((sku) => like(products.imageSource, `%/${sku}`)));
    const images = await db.select({ id: products.id, src: products.imageSource }).from(products).where(imageWhere);
    for (const t of targets) console.log(`가격 무효: #${t.id} ${t.on} ${t.sku} ${t.name} (→ ${t.productId})`);
    for (const a of aliases) console.log(`별칭 삭제: ${a.value} → ${a.productId}`);
    for (const im of images) console.log(`이미지 비움: ${im.id} (${im.src})`);
    if (dryRun) {
      console.log("dry run: 바꾸지 않음");
      return;
    }
    await db.transaction(async (tx) => {
      await tx.update(prices).set({ voidedAt: new Date(), voidReason: reason }).where(priceWhere);
      await tx.delete(productAliases).where(aliasWhere);
      await tx.update(products).set({ imageUrl: null, imageSource: null, updatedAt: new Date() }).where(imageWhere);
    });
    console.log(`완료: 가격 ${targets.length}행 무효, 별칭 ${aliases.length}개 삭제, 이미지 ${images.length}개 비움`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
