// 카탈로그 100종과 수집 출처를 DB에 넣는다. 여러 번 실행해도 결과가 같다.
// 실행: npm run db:seed  (.env.local의 DATABASE_URL 사용)
//
// - products, sources: id 기준 upsert
// - 첫 100종(origin=catalog) 중 catalog.json에서 빠진 제품은 지운다. 자동 등록한 술은 그대로 둔다. catalog_no 유일 검사는 커밋 때 하므로(0002 마이그레이션) 번호를 다시 매겨도 된다.
//   1단계에서 가격 테이블이 생기면 가격이 있는 제품은 FK 때문에 지워지지 않고 시드가 멈춘다 (가격 원본 보존, spec §9-4).
// - product_aliases: 공용 이름 별칭(source_id 없음, kind=name)만 다시 만든다.
//   1단계 수집기가 넣는 출처별 SKU·JAN·이름 별칭은 건드리지 않는다.
import { config } from "dotenv";
import { and, eq, isNull, notInArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import catalogJson from "../data/catalog.json";
import sourcesJson from "../data/sources.json";
import { buildNameAliases, type CatalogEntry, type CatalogSource } from "../src/catalog/aliases";
import { productAliases, products, sources } from "../src/db/schema";

config({ path: ".env.local" });

const catalog = catalogJson as CatalogEntry[];
const sourceList = sourcesJson as CatalogSource[];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL이 없습니다. .env.example을 .env.local로 복사하고 값을 채우세요.");
    process.exit(1);
  }

  const client = postgres(url, { prepare: false, max: 1 });
  const db = drizzle(client);

  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(sources)
        .values(
          sourceList.map((s) => ({
            id: s.id,
            name: s.name,
            country: s.country,
            currency: s.currency,
            url: s.url,
            termsCheckedAt: s.termsCheckedAt ? new Date(`${s.termsCheckedAt}T00:00:00+09:00`) : null,
            termsNote: s.termsNote,
          })),
        )
        .onConflictDoUpdate({
          target: sources.id,
          set: {
            name: sql`excluded.name`,
            country: sql`excluded.country`,
            currency: sql`excluded.currency`,
            url: sql`excluded.url`,
            termsCheckedAt: sql`excluded.terms_checked_at`,
            termsNote: sql`excluded.terms_note`,
          },
        });

      const removed = await tx
        .delete(products)
        // 수집·확인으로 등록한 술은 catalog.json에 없는 것이 정상이라 건드리지 않는다
        .where(and(eq(products.origin, "catalog"), notInArray(products.id, catalog.map((e) => e.id))))
        .returning({ id: products.id });
      if (removed.length > 0) console.log(`카탈로그에서 빠진 제품 삭제: ${removed.map((r) => r.id).join(", ")}`);

      await tx
        .insert(products)
        .values(
          catalog.map((e) => ({
            id: e.id,
            catalogNo: e.no,
            category: e.category,
            subcategory: e.subcategory,
            brand: e.brand,
            nameKo: e.nameKo,
            nameJa: e.nameJa,
            nameEn: e.nameEn,
            volumeMl: e.volumeMl,
            ageYears: e.ageYears,
            priceBandEst: e.priceBand,
            isLimited: e.limited,
            isBorderline: e.borderline,
            note: e.note,
            matchExcludes: e.excludes,
          })),
        )
        .onConflictDoUpdate({
          target: products.id,
          set: {
            catalogNo: sql`excluded.catalog_no`,
            category: sql`excluded.category`,
            subcategory: sql`excluded.subcategory`,
            brand: sql`excluded.brand`,
            nameKo: sql`excluded.name_ko`,
            nameJa: sql`excluded.name_ja`,
            nameEn: sql`excluded.name_en`,
            volumeMl: sql`excluded.volume_ml`,
            ageYears: sql`excluded.age_years`,
            priceBandEst: sql`excluded.price_band_est`,
            isLimited: sql`excluded.is_limited`,
            isBorderline: sql`excluded.is_borderline`,
            note: sql`excluded.note`,
            matchExcludes: sql`excluded.match_excludes`,
            updatedAt: sql`now()`,
          },
        });

      await tx
        .delete(productAliases)
        .where(and(isNull(productAliases.sourceId), eq(productAliases.kind, "name")));
      await tx.insert(productAliases).values(buildNameAliases(catalog));
    });

    const [p] = await db.select({ n: sql<number>`count(*)::int` }).from(products);
    const [s] = await db.select({ n: sql<number>`count(*)::int` }).from(sources);
    const [a] = await db.select({ n: sql<number>`count(*)::int` }).from(productAliases);
    console.log(`완료: products ${p.n}행, sources ${s.n}행, product_aliases ${a.n}행`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
