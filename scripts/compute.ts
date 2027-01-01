// 적정가 계산 (spec §8-②, src/pricing/fair.ts) → fair_prices·fair_store_prices
//   npm run compute [-- --date 2026-12-19] [--dry-run]
// 가격 원본(prices)은 읽기만 한다. 같은 계산일을 다시 돌리면 그날 계산 결과만 바꿔 쓴다.
// 매일 수집 뒤 GitHub Actions에서, 직접 조사 가격을 넣은 뒤 손으로 실행한다.
import { config } from "dotenv";
import { and, eq, gte, isNull, lte, notInArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { kstDate } from "../src/collectors/pipeline";
import { fairPrices, fairStorePrices, fxRates, prices, products, sources, stores } from "../src/db/schema";
import { AIRPORT_SOURCES } from "../src/pricing/airport";
import { computeFairPrices, HISTORY_DAYS, type City, type Currency, type FxRow, type Offer } from "../src/pricing/fair";

config({ path: ".env.local" });

function parseArgs(argv: string[]) {
  let date = kstDate(new Date());
  let dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--date") {
      date = argv[++i] ?? "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("--date는 YYYY-MM-DD");
    } else if (argv[i] === "--dry-run") dryRun = true;
    else throw new Error(`모르는 인자: ${argv[i]}`);
  }
  return { date, dryRun };
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const CURRENCIES = new Set(["JPY", "USD", "KRW"]);
const CHUNK = 500;

async function main() {
  const { date, dryRun } = parseArgs(process.argv.slice(2));
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL이 없습니다");
  const client = postgres(url, { prepare: false, max: 1 });
  const db = drizzle(client);
  try {
    const from = shiftDate(date, -HISTORY_DAYS);
    const productRows = await db.select({ id: products.id, no: products.catalogNo }).from(products).orderBy(products.catalogNo);
    const rows = await db
      .select({
        productId: prices.productId,
        sourceId: prices.sourceId,
        sourceName: sources.name,
        storeId: prices.storeId,
        storeName: stores.name,
        city: stores.city,
        sku: prices.sourceSku,
        date: prices.collectedOn,
        currency: prices.currency,
        price: prices.price,
        taxIncluded: prices.taxIncluded,
        url: prices.url,
        kind: prices.kind,
        promo: prices.promo,
      })
      .from(prices)
      .innerJoin(sources, eq(sources.id, prices.sourceId))
      .leftJoin(stores, eq(stores.id, prices.storeId))
      .where(and(isNull(prices.voidedAt), notInArray(prices.sourceId, AIRPORT_SOURCES), gte(prices.collectedOn, from), lte(prices.collectedOn, date)));
    const offers: Offer[] = [];
    for (const r of rows) {
      if (!CURRENCIES.has(r.currency)) {
        console.warn(`모르는 통화 ${r.currency} (${r.productId}) — 건너뜀`);
        continue;
      }
      const { kind, ...rest } = r;
      // online = 매일 자동 수집(신라·라쿠텐), manual = 직접 조사
      offers.push({ ...rest, currency: r.currency as Currency, city: (r.city as City | null) ?? null, daily: kind === "online" });
    }
    // 시세 분리에 90일 전 환율이 필요하므로 그보다 조금 앞부터 읽는다
    const fx: FxRow[] = (
      await db.select().from(fxRates).where(and(gte(fxRates.rateDate, shiftDate(from, -10)), lte(fxRates.rateDate, date)))
    ).map((r) => ({ date: r.rateDate, quote: r.quote as FxRow["quote"], krwPerUnit: r.krwPerUnit }));

    const out = computeFairPrices({ asOf: date, productIds: productRows.map((p) => p.id), offers, fx });

    // 일본 가격이 국내의 두 배를 넘는 것은 대개 잘못 적힌 가격이다 — 저장은 하되 알린다
    for (const a of out.areas) {
      if (a.area !== "all" && a.savingsRate != null && a.savingsRate < -1) {
        console.warn(`⚠ 이상값 의심: ${a.productId} ${a.area} 절약률 ${(a.savingsRate * 100).toFixed(0)}% — 국내 ${a.domestic?.sourceName} ${a.domestic?.price} ${a.domestic?.currency}(${a.domestic?.observedOn}), 일본 ${a.best?.storeName} ¥${a.best?.priceYen}(${a.best?.observedOn})`);
      }
    }

    // 가격이 하나도 없는 술은 저장하지 않는다. 술이 1,000종 가까이라 매일 빈 행이 쌓이지 않게 (화면은 행이 없으면 가격 없음으로 본다)
    const areaRows = out.areas.filter((a) => a.holdReason !== "no_data").map((a) => ({
      computedOn: date,
      productId: a.productId,
      area: a.area,
      status: a.status,
      holdReason: a.holdReason,
      savingsRate: a.savingsRate,
      multiBottle: a.multiBottle,
      storeCount: a.storeCount,
      fxJpy: out.fxJpy,
      fxUsd: out.fxUsd,
      domesticKrw: a.domestic?.krw ?? null,
      domesticSourceId: a.domestic?.sourceId ?? null,
      domesticSourceName: a.domestic?.sourceName ?? null,
      domesticPrice: a.domestic?.price ?? null,
      domesticCurrency: a.domestic?.currency ?? null,
      domesticOn: a.domestic?.observedOn ?? null,
      domesticUrl: a.domestic?.url ?? null,
      dutyFreeKrw: a.dutyFree?.krw ?? null,
      dutyFreeSourceName: a.dutyFree?.sourceName ?? null,
      dutyFreePrice: a.dutyFree?.price ?? null,
      dutyFreeCurrency: a.dutyFree?.currency ?? null,
      dutyFreeOn: a.dutyFree?.observedOn ?? null,
      dutyFreeUrl: a.dutyFree?.url ?? null,
      retailKrw: a.retail?.krw ?? null,
      retailSourceName: a.retail?.sourceName ?? null,
      retailOn: a.retail?.observedOn ?? null,
      retailUrl: a.retail?.url ?? null,
      retailStoreCount: a.retail?.storeCount ?? null,
      retailMinKrw: a.retail?.minKrw ?? null,
      retailMaxKrw: a.retail?.maxKrw ?? null,
      retailPromoKrw: a.retailPromo?.krw ?? null,
      retailPromoOn: a.retailPromo?.observedOn ?? null,
      bestStoreKey: a.best?.storeKey ?? null,
      bestStoreName: a.best?.storeName ?? null,
      bestSourceId: a.best?.sourceId ?? null,
      bestPriceYen: a.best?.priceYen ?? null,
      bestTaxFreeYen: a.best?.taxFreeYen ?? null,
      bestKrw: a.best?.krw ?? null,
      bestOn: a.best?.observedOn ?? null,
      bestUrl: a.best?.url ?? null,
      trendFromOn: a.trend?.fromOn ?? null,
      trendSpanDays: a.trend?.spanDays ?? null,
      trendShopKrw: a.trend?.shopKrw ?? null,
      trendFxKrw: a.trend?.fxKrw ?? null,
      domesticMin90d: a.domestic90d?.minKrw ?? null,
      domesticMax90d: a.domestic90d?.maxKrw ?? null,
      domesticDays90d: a.domestic90d?.days ?? null,
    }));
    const storeRows = out.stores.map((s) => ({
      computedOn: date,
      productId: s.productId,
      storeKey: s.storeKey,
      area: s.area,
      storeId: s.storeId,
      storeName: s.storeName,
      sourceId: s.sourceId,
      sourceSku: s.sku,
      priceYen: s.priceYen,
      taxFreeYen: s.taxFreeYen,
      krw: s.krw,
      observedOn: s.observedOn,
      url: s.url,
      savingsRate: s.savingsRate,
      withinCity: s.withinCity,
      fair: s.fair,
    }));

    // 요약
    const all = out.areas.filter((a) => a.area === "all");
    const count = (pred: (a: (typeof all)[number]) => boolean) => all.filter(pred).length;
    const lines = [
      `## 적정가 계산 ${date}${dryRun ? " (dry run)" : ""}`,
      "",
      `- 환율: 1엔 ${out.fxJpy}원, 1달러 ${out.fxUsd}원 / 가격 ${offers.length}행(최근 ${HISTORY_DAYS}일)`,
      `- 제품 ${all.length}종: 적정가 ${count((a) => a.status === "fair")} · 적정가 아님 ${count((a) => a.status === "not_fair")} · 보류 ${count((a) => a.status === "hold")}` +
        ` (일본 가격 없음 ${count((a) => a.holdReason === "no_japan")}, 국내 가격 없음 ${count((a) => a.holdReason === "no_domestic")}, 둘 다 없음 ${count((a) => a.holdReason === "no_data")})`,
      `- 지역별 행 ${out.areas.length - all.length}개, 매장별 행 ${storeRows.length}개`,
    ];
    const fair = all.filter((a) => a.status === "fair").sort((a, b) => b.savingsRate! - a.savingsRate!);
    if (fair.length > 0) {
      lines.push("", "| 제품 | 절약률 | 일본 최저(면세) | 국내 기준 |", "|---|---|---|---|");
      for (const a of fair.slice(0, 30)) {
        lines.push(
          `| ${a.productId}${a.multiBottle ? " (여러 병)" : ""} | ${(a.savingsRate! * 100).toFixed(1)}% | ${a.best!.storeName} ¥${a.best!.taxFreeYen.toLocaleString()} (${Math.round(a.best!.krw).toLocaleString()}원) | ${a.domestic!.sourceName} ${Math.round(a.domestic!.krw).toLocaleString()}원 |`,
        );
      }
    }
    const summary = lines.join("\n");
    console.log(summary);
    if (process.env.GITHUB_STEP_SUMMARY) {
      const { appendFileSync } = await import("node:fs");
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");
    }
    if (dryRun) return;

    await db.transaction(async (tx) => {
      await tx.delete(fairStorePrices).where(eq(fairStorePrices.computedOn, date));
      await tx.delete(fairPrices).where(eq(fairPrices.computedOn, date));
      for (let i = 0; i < areaRows.length; i += CHUNK) await tx.insert(fairPrices).values(areaRows.slice(i, i + CHUNK));
      for (let i = 0; i < storeRows.length; i += CHUNK) await tx.insert(fairStorePrices).values(storeRows.slice(i, i + CHUNK));
    });
    console.log(`저장: fair_prices ${areaRows.length}행, fair_store_prices ${storeRows.length}행`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
