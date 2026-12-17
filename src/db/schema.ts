import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// 기준 문서 spec-v1 §2, §8-③ — 인기 100종 (위스키 60 / 사케 30 / 와인 10)

export const categoryEnum = pgEnum("category", ["whisky", "sake", "wine"]);

export const subcategoryEnum = pgEnum("subcategory", [
  "japanese_whisky",
  "scotch",
  "bourbon",
  "sake",
  "champagne",
]);

// 국내 가격 기준 추정 가격대. A = 5~10만 원, B = 10~20만 원, C = 20~40만 원.
// 2단계에서 수집 가격으로 다시 계산한다.
export const priceBandEnum = pgEnum("price_band", ["A", "B", "C"]);

export const countryEnum = pgEnum("country", ["KR", "JP"]);

export const aliasKindEnum = pgEnum("alias_kind", [
  "name", // 표기명 (정규화된 값)
  "source_sku", // 출처의 상품 ID
  "jan", // 일본 바코드 (JAN/EAN-13)
]);

export const products = pgTable(
  "products",
  {
    id: text("id").primaryKey(), // 예: hibiki-japanese-harmony-700
    catalogNo: integer("catalog_no").notNull().unique(), // docs/catalog-draft.md 번호 1~100
    category: categoryEnum("category").notNull(),
    subcategory: subcategoryEnum("subcategory").notNull(),
    brand: text("brand").notNull(),
    nameKo: text("name_ko").notNull(),
    nameJa: text("name_ja").notNull(),
    nameEn: text("name_en").notNull(),
    volumeMl: integer("volume_ml").notNull(),
    ageYears: integer("age_years"), // 숙성 연수. 없으면 NV
    priceBandEst: priceBandEnum("price_band_est").notNull(),
    isLimited: boolean("is_limited").notNull().default(false), // 🔥 한정·인기
    isBorderline: boolean("is_borderline").notNull().default(false), // ⚠ 가격대 경계
    note: text("note"),
    // 출처 표기에 이 단어가 있으면 이 제품이 아니다 (src/catalog/match.ts)
    matchExcludes: text("match_excludes").array().notNull().default(sql`'{}'::text[]`),
    imageUrl: text("image_url"), // 1단계에서 출처 표시와 함께 채운다
    imageSource: text("image_source"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("catalog_no_range", sql`${t.catalogNo} between 1 and 100`),
    check("volume_positive", sql`${t.volumeMl} > 0`),
    index("products_category_idx").on(t.category),
  ],
);

// 가격 수집 출처 (spec-v1 §6-2). 약관 확인 결과는 1단계에서 채운다 (§8-⑤).
export const sources = pgTable("sources", {
  id: text("id").primaryKey(), // 예: lotte_dfs, dailyshot, biccamera
  name: text("name").notNull(),
  country: countryEnum("country").notNull(),
  currency: text("currency").notNull(), // USD, KRW, JPY
  url: text("url").notNull(),
  termsCheckedAt: timestamp("terms_checked_at", { withTimezone: true }),
  termsNote: text("terms_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// 출처마다 다른 표기를 카탈로그의 한 제품으로 묶는 매칭 키.
// source_id가 비어 있으면 모든 출처에 공통으로 쓰는 키다.
export const productAliases = pgTable(
  "product_aliases",
  {
    id: serial("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    sourceId: text("source_id").references(() => sources.id, { onDelete: "cascade" }),
    kind: aliasKindEnum("kind").notNull(),
    value: text("value").notNull(), // name은 normalizeName() 결과를 저장한다
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("product_aliases_key").on(t.sourceId, t.kind, t.value).nullsNotDistinct(),
    index("product_aliases_product_idx").on(t.productId),
  ],
);

export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;
export type Source = typeof sources.$inferSelect;
export type ProductAlias = typeof productAliases.$inferSelect;
