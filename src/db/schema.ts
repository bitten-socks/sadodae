import type { StoredItem } from "../shelf/confirmLines";
import type { WonStored } from "../shelf/won";
import {
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// 기준 문서 spec-v1 §2, §8-③ — 가격이 확인된 위스키·사케·와인 (2026-12-22 100종 제한 해제)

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

// catalog = 사람이 고른 첫 100종(data/catalog.json), auto = 수집에서 자동 등록, reviewed = 사람이 확인해 등록
export const originEnum = pgEnum("product_origin", ["catalog", "auto", "reviewed"]);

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
    catalogNo: integer("catalog_no").unique(), // docs/catalog-draft.md 번호. 첫 100종만 있음
    origin: originEnum("origin").notNull().default("catalog"),
    category: categoryEnum("category").notNull(),
    subcategory: subcategoryEnum("subcategory"),
    brand: text("brand").notNull(),
    nameKo: text("name_ko").notNull(),
    nameJa: text("name_ja"),
    nameEn: text("name_en"),
    /** false = AI가 채운 브랜드·외국어 이름이라 아직 사람이 확인하지 않음 */
    namesVerified: boolean("names_verified").notNull().default(true),
    /** AI에 이름을 물어 결과를 넣은 때. 비어 있는 술만 묻는다 (scripts/enrich-names.ts) */
    namesFilledAt: timestamp("names_filled_at", { withTimezone: true }),
    volumeMl: integer("volume_ml").notNull(),
    ageYears: integer("age_years"), // 숙성 연수. 없으면 NV
    priceBandEst: priceBandEnum("price_band_est"),
    isLimited: boolean("is_limited").notNull().default(false), // 🔥 한정·인기
    isBorderline: boolean("is_borderline").notNull().default(false), // ⚠ 가격대 경계
    note: text("note"),
    // 출처 표기에 이 단어가 있으면 이 제품이 아니다 (src/catalog/match.ts)
    matchExcludes: text("match_excludes").array().notNull().default(sql`'{}'::text[]`),
    // 출처의 원래 표기. 자동 등록한 술을 다음 수집 때 다시 확인할 때 쓴다 (첫 100종은 catalog.json의 이름·별칭)
    matchNames: text("match_names").array().notNull().default(sql`'{}'::text[]`),
    imageUrl: text("image_url"), // 1단계에서 출처 표시와 함께 채운다
    imageSource: text("image_source"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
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

// ── 1단계: 가격 수집 (spec §6-2, §9-2) ──────────────────────────────

export const cityEnum = pgEnum("city", ["fukuoka", "osaka", "tokyo"]);

// 가격이 붙는 매장. 라쿠텐은 입점 가게(shopCode), 4단계부터는 실제 매장.
// 온라인 몰이 하나뿐인 출처(면세점)는 store 없이 기록한다.
export const stores = pgTable(
  "stores",
  {
    id: serial("id").primaryKey(),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id),
    code: text("code").notNull(), // 출처 안에서의 매장 코드
    name: text("name").notNull(),
    city: cityEnum("city"),
    url: text("url"),
    // 한국 매장 (spec §8-⑪, src/korea/stores.ts). 체인이면 chain, 아니면 이름과 지역만
    chain: text("chain"),
    region: text("region"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("stores_source_code").on(t.sourceId, t.code)],
);

export const runStatusEnum = pgEnum("run_status", ["running", "ok", "partial", "failed"]);

// 수집 실행 기록. 실패 감지와 커버리지 추적에 쓴다.
export const collectRuns = pgTable(
  "collect_runs",
  {
    id: serial("id").primaryKey(),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    status: runStatusEnum("status").notNull().default("running"),
    fetched: integer("fetched").notNull().default(0), // 출처에서 받은 상품 수
    matched: integer("matched").notNull().default(0), // 100종으로 묶인 상품 수
    productsCovered: integer("products_covered").notNull().default(0), // 가격이 생긴 제품 수
    error: text("error"),
  },
  (t) => [index("collect_runs_source_idx").on(t.sourceId, t.startedAt)],
);

export const priceKindEnum = pgEnum("price_kind", [
  "online", // 온라인몰·API 가격
  "manual", // 직접 조사
  "shelf", // 매대 사진 (4단계, 사용자가 확인한 가격)
]);

// 수집한 가격 원본. 지우지 않는다 (spec §9-4). 제품을 지우려 해도 가격이 있으면 막힌다.
export const prices = pgTable(
  "prices",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "restrict" }),
    storeId: integer("store_id").references(() => stores.id, { onDelete: "restrict" }),
    runId: integer("run_id").references(() => collectRuns.id, { onDelete: "restrict" }),
    collectedOn: date("collected_on", { mode: "string" }).notNull(), // KST 날짜
    collectedAt: timestamp("collected_at", { withTimezone: true }).notNull().defaultNow(),
    currency: text("currency").notNull(), // USD, JPY, KRW
    price: numeric("price", { precision: 12, scale: 2, mode: "number" }).notNull(), // 판매가
    listPrice: numeric("list_price", { precision: 12, scale: 2, mode: "number" }), // 할인 전 가격
    // 회원 혜택가 (신라: 적립금 사용 시 가격 mileageDcPrice — 화면에 크게 보이지만 적립금이 있어야 낸다)
    memberPrice: numeric("member_price", { precision: 12, scale: 2, mode: "number" }),
    kind: priceKindEnum("kind").notNull(),
    taxIncluded: boolean("tax_included"),
    promo: boolean("promo").notNull().default(false), // 국내 행사가. 대표가에 정상가와 함께 넣는다 (spec §8-⑪)
    promoUntil: date("promo_until", { mode: "string" }), // 행사 마지막 날. 모르면 비움. 지난 행사는 추천에서 뺀다
    sourceSku: text("source_sku").notNull(),
    sourceName: text("source_name").notNull(), // 출처의 원래 표기
    url: text("url"),
    // 잘못 묶인 가격은 지우지 않고 무효 표시만 한다 (원본 보존). 계산에서는 voided_at이 비어 있는 행만 쓴다.
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: text("void_reason"),
  },
  (t) => [
    unique("prices_daily_key")
      .on(t.sourceId, t.storeId, t.sourceSku, t.collectedOn)
      .nullsNotDistinct(),
    check("price_positive", sql`${t.price} > 0`),
    index("prices_product_date_idx").on(t.productId, t.collectedOn),
  ],
);

// 날짜별 환율. 엔화 가격 변화와 환율 변화를 나눠 보기 위해 저장한다 (spec §1-2, §9-3).
export const fxRates = pgTable(
  "fx_rates",
  {
    rateDate: date("rate_date", { mode: "string" }).notNull(), // 이 값을 쓰는 날짜 (KST)
    quote: text("quote").notNull(), // USD, JPY
    krwPerUnit: numeric("krw_per_unit", { precision: 14, scale: 6, mode: "number" }).notNull(),
    source: text("source").notNull(),
    publishedOn: date("published_on", { mode: "string" }).notNull(), // 출처가 공시한 날짜 (주말이면 직전 영업일)
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.rateDate, t.quote] })],
);

export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;
export type Source = typeof sources.$inferSelect;
export type ProductAlias = typeof productAliases.$inferSelect;

// ── 2단계: 적정가 계산 결과 (spec §8-②, src/pricing/fair.ts) ─────────────
// 가격 원본에서 다시 계산할 수 있는 파생 데이터. 같은 계산일을 다시 돌리면 그날 행을 바꿔 쓴다.
// area: fukuoka / osaka / tokyo / online / all(제품 요약, 늘 한 행)

export const fairPrices = pgTable(
  "fair_prices",
  {
    computedOn: date("computed_on", { mode: "string" }).notNull(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    area: text("area").notNull(),
    status: text("status").notNull(), // fair / not_fair / hold
    holdReason: text("hold_reason"), // no_japan / no_domestic / no_data
    savingsRate: numeric("savings_rate", { precision: 12, scale: 4, mode: "number" }), // 잘못 적힌 가격으로 큰 음수가 나와도 저장이 막히지 않게
    multiBottle: boolean("multi_bottle").notNull(),
    storeCount: integer("store_count").notNull(),
    fxJpy: numeric("fx_jpy", { precision: 14, scale: 6, mode: "number" }).notNull(),
    fxUsd: numeric("fx_usd", { precision: 14, scale: 6, mode: "number" }).notNull(),
    // 국내 기준가 (30일 안 최저, 오늘 환율)
    domesticKrw: numeric("domestic_krw", { precision: 12, scale: 2, mode: "number" }),
    domesticSourceId: text("domestic_source_id"),
    domesticSourceName: text("domestic_source_name"),
    domesticPrice: numeric("domestic_price", { precision: 12, scale: 2, mode: "number" }),
    domesticCurrency: text("domestic_currency"),
    domesticOn: date("domestic_on", { mode: "string" }),
    domesticUrl: text("domestic_url"),
    // 국내 가격을 둘로 나눠 보여 준다: 면세점가(출국할 때만 살 수 있음)와 국내 판매가 (2026-12-22 사용자 요청)
    dutyFreeKrw: numeric("duty_free_krw", { precision: 12, scale: 2, mode: "number" }),
    dutyFreeSourceName: text("duty_free_source_name"),
    dutyFreePrice: numeric("duty_free_price", { precision: 12, scale: 2, mode: "number" }),
    dutyFreeCurrency: text("duty_free_currency"),
    dutyFreeOn: date("duty_free_on", { mode: "string" }),
    dutyFreeUrl: text("duty_free_url"),
    retailKrw: numeric("retail_krw", { precision: 12, scale: 2, mode: "number" }),
    retailSourceName: text("retail_source_name"),
    retailOn: date("retail_on", { mode: "string" }),
    retailUrl: text("retail_url"),
    // 국내 판매가 = 매장별 최근 가격의 가운데 값 (90일). 몇 곳의 어떤 범위인지 함께 (spec §8-⑪)
    retailStoreCount: integer("retail_store_count"),
    retailMinKrw: numeric("retail_min_krw", { precision: 12, scale: 2, mode: "number" }),
    retailMaxKrw: numeric("retail_max_krw", { precision: 12, scale: 2, mode: "number" }),
    retailPromoKrw: numeric("retail_promo_krw", { precision: 12, scale: 2, mode: "number" }), // 30일 안 가장 싼 행사가
    retailPromoOn: date("retail_promo_on", { mode: "string" }),
    // 그 지역 최저가 매장 (면세가 기준)
    bestStoreKey: text("best_store_key"),
    bestStoreName: text("best_store_name"),
    bestSourceId: text("best_source_id"),
    bestPriceYen: numeric("best_price_yen", { precision: 12, scale: 2, mode: "number" }),
    bestTaxFreeYen: numeric("best_tax_free_yen", { precision: 12, scale: 2, mode: "number" }),
    bestKrw: numeric("best_krw", { precision: 12, scale: 2, mode: "number" }),
    bestOn: date("best_on", { mode: "string" }),
    bestUrl: text("best_url"),
    // 시세: 90일 안 첫 가격 대비 원화 변화 = 가게 몫 + 환율 몫
    trendFromOn: date("trend_from_on", { mode: "string" }),
    trendSpanDays: integer("trend_span_days"),
    trendShopKrw: numeric("trend_shop_krw", { precision: 12, scale: 2, mode: "number" }),
    trendFxKrw: numeric("trend_fx_krw", { precision: 12, scale: 2, mode: "number" }),
    // 국내 가격 범위 (최근 90일, 날짜별 최저가를 그날 환율로)
    domesticMin90d: numeric("domestic_min_90d", { precision: 12, scale: 2, mode: "number" }),
    domesticMax90d: numeric("domestic_max_90d", { precision: 12, scale: 2, mode: "number" }),
    domesticDays90d: integer("domestic_days_90d"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.computedOn, t.productId, t.area] }),
    check("fair_status", sql`${t.status} in ('fair', 'not_fair', 'hold')`),
    index("fair_prices_area_idx").on(t.computedOn, t.area),
  ],
);

// 매장별 판정 (3단계 상세 화면의 매장별 가격)
export const fairStorePrices = pgTable(
  "fair_store_prices",
  {
    computedOn: date("computed_on", { mode: "string" }).notNull(),
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    storeKey: text("store_key").notNull(), // store:<id> 또는 source:<id>
    area: text("area").notNull(),
    storeId: integer("store_id").references(() => stores.id, { onDelete: "set null" }),
    storeName: text("store_name").notNull(),
    sourceId: text("source_id").notNull(),
    sourceSku: text("source_sku").notNull(),
    priceYen: numeric("price_yen", { precision: 12, scale: 2, mode: "number" }).notNull(),
    taxFreeYen: numeric("tax_free_yen", { precision: 12, scale: 2, mode: "number" }).notNull(),
    krw: numeric("krw", { precision: 12, scale: 2, mode: "number" }).notNull(),
    observedOn: date("observed_on", { mode: "string" }).notNull(),
    url: text("url"),
    savingsRate: numeric("savings_rate", { precision: 12, scale: 4, mode: "number" }), // 잘못 적힌 가격으로 큰 음수가 나와도 저장이 막히지 않게
    withinCity: boolean("within_city").notNull(),
    fair: boolean("fair").notNull(),
  },
  (t) => [primaryKey({ columns: [t.computedOn, t.productId, t.storeKey] })],
);

// ── 4단계: 매대 사진 (spec §4) ──────────────────────────────

export const shelfModeEnum = pgEnum("shelf_mode", ["single", "shelf"]); // 단품 확인 / 매대 전체(리워드)
export const shelfCaptureEnum = pgEnum("shelf_capture", ["live", "file"]); // 카메라로 바로 찍음 / 파일 선택
export const shelfStatusEnum = pgEnum("shelf_status", ["pending", "ok", "failed", "refused"]);

// 사진 인식 요청 기록. 호출 한도·부정 방지·리워드 자격(지급은 로그인 구현 때)에 쓴다.
// 사진 원본·위치 좌표는 저장하지 않는다: 지문(dHash)과 "도시 안인지"만 남긴다.
export const shelfSubmissions = pgTable(
  "shelf_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdOn: date("created_on", { mode: "string" }).notNull(), // KST 날짜 (하루 한도 기준)
    mode: shelfModeEnum("mode").notNull(),
    deviceId: text("device_id").notNull(), // 기기 브라우저의 무작위 UUID (로그인 전)
    ipHash: text("ip_hash").notNull(),
    city: cityEnum("city"), // 비어 있으면 국내 매장 사진
    storeId: integer("store_id").references(() => stores.id, { onDelete: "restrict" }),
    capture: shelfCaptureEnum("capture").notNull(),
    inCity: boolean("in_city"),
    imageHash: text("image_hash"), // dHash 16진 16자리
    model: text("model").notNull(),
    status: shelfStatusEnum("status").notNull().default("pending"),
    recognizedCount: integer("recognized_count").notNull().default(0), // 읽은 서로 다른 술 수
    pricedCount: integer("priced_count").notNull().default(0), // 가격까지 읽힌 제품 수
    // 읽은 술과 세금 포함가 (사진 없음. 하나로 정하지 못한 술은 읽은 이름과 후보도). 가격 보내기에서 이 줄들만 받는다
    items: jsonb("items").$type<StoredItem[] | WonStored[]>(), // 국내 사진(city 없음)은 WonStored
    usd: numeric("usd", { precision: 10, scale: 6, mode: "number" }),
    rewardEligible: boolean("reward_eligible").notNull().default(false),
    rewardReason: text("reward_reason"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }), // 가격 보내기 (한 번만)
  },
  (t) => [
    index("shelf_submissions_device_idx").on(t.deviceId, t.createdOn),
    index("shelf_submissions_ip_idx").on(t.ipHash, t.createdOn),
    index("shelf_submissions_day_idx").on(t.createdOn),
  ],
);

// ── 4.5단계: 매대 사진에서 나온, 목록에 없는 술. 사람이 확인한 뒤 products로 옮긴다 (npm run review:candidates) ──
export const productCandidates = pgTable(
  "product_candidates",
  {
    id: serial("id").primaryKey(),
    submissionId: uuid("submission_id").references(() => shelfSubmissions.id, { onDelete: "set null" }),
    labelText: text("label_text").notNull(),
    nameKo: text("name_ko"), // AI가 적은 한국어·영어 이름
    nameEn: text("name_en"),
    category: categoryEnum("category"),
    volumeMl: integer("volume_ml"),
    ageYears: integer("age_years"),
    priceYen: integer("price_yen"), // 세금 포함가
    // 국내 매장 사진이면 엔 대신 원. 행사가면 표에 적힌 정상가와 마감일도
    priceKrw: integer("price_krw"),
    regularKrw: integer("regular_krw"),
    promo: boolean("promo").notNull().default(false),
    promoUntil: date("promo_until", { mode: "string" }),
    city: cityEnum("city"),
    storeId: integer("store_id").references(() => stores.id),
    observedOn: date("observed_on", { mode: "string" }).notNull(),
    status: text("status").notNull().default("pending"), // pending / approved / rejected
    productId: text("product_id").references(() => products.id), // 승인한 뒤 이어진 술
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("product_candidates_status_idx").on(t.status)],
);

// ── 4.6단계: 사용자가 알려준 국내 가격. 운영자가 확인한 뒤 prices로 옮긴다 (npm run review:reports) ──
export const priceReports = pgTable(
  "price_reports",
  {
    id: serial("id").primaryKey(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdOn: date("created_on", { mode: "string" }).notNull(), // KST 날짜 = 가격을 본 날
    productId: text("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    priceKrw: integer("price_krw").notNull(),
    promo: boolean("promo").notNull().default(false),
    promoUntil: date("promo_until", { mode: "string" }),
    submissionId: uuid("submission_id").references(() => shelfSubmissions.id, { onDelete: "set null" }), // 사진에서 읽은 가격이면
    // 매장: 셋 다 비어 있으면 "모름"
    chain: text("chain"),
    storeName: text("store_name"), // 체인이면 지점(선택), 아니면 매장 이름
    region: text("region"),
    deviceId: text("device_id").notNull(),
    ipHash: text("ip_hash").notNull(),
    status: text("status").notNull().default("pending"), // pending / approved / rejected
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  },
  (t) => [
    check("price_report_positive", sql`${t.priceKrw} > 0`),
    index("price_reports_status_idx").on(t.status),
    index("price_reports_day_idx").on(t.createdOn),
  ],
);
