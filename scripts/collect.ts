// 하루 1회 가격·환율 수집 (GitHub Actions .github/workflows/collect.yml에서 실행).
//   npm run collect                       자동 수집 출처 전부 + 환율
//   npm run collect -- --source shilla_dfs  한 출처만 (여러 번 줄 수 있음, 환율은 --source fx)
//   npm run collect -- --dry-run          DB에 쓰지 않고 매칭 결과만 출력
//   npm run collect -- --allow-new        새 술이 하루 한도(50종)를 넘어도 등록 (결과를 눈으로 확인한 뒤에만)
// 하나라도 실패하면 종료 코드 1 → 예약 워크플로가 실패로 끝나 GitHub가 이메일로 알린다.
import { appendFileSync } from "node:fs";
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import sourcesJson from "../data/sources.json";
import airportItemsJson from "../data/airport-items.json";
import registrationsJson from "../data/registrations.json";
import type { CatalogSource } from "../src/catalog/aliases";
import { mergeRegistrations, planRegistrations, registrationProblem, splitDecided, withoutNew, type Decisions, type ReviewItem } from "../src/catalog/register";
import { planAirport, type AirportItems, type AirportReview } from "../src/collectors/airportItems";
import { fetchFxRates } from "../src/collectors/fx";
import { createPoliteFetch } from "../src/collectors/http";
import { hanedaCollector, naritaCollector } from "../src/collectors/japanDutyFree";
import { kixCollector } from "../src/collectors/kix";
import { judgeRun, kstDate, matchOffers, type MatchResult } from "../src/collectors/pipeline";
import { rakutenCollector } from "../src/collectors/rakuten";
import {
  finishRun,
  loadCatalog,
  previousCovered,
  productsWithoutPrice,
  saveFx,
  saveResult,
  startRun,
} from "../src/collectors/save";
import { shillaCollector } from "../src/collectors/shilla";
import type { Collector } from "../src/collectors/types";
import { isAirportSource } from "../src/pricing/airport";

config({ path: ".env.local" });

const COLLECTORS: Collector[] = [shillaCollector, rakutenCollector, kixCollector, hanedaCollector, naritaCollector];
const sources = sourcesJson as CatalogSource[];
const airport = airportItemsJson as unknown as AirportItems;
const registrations = registrationsJson as Record<string, Decisions>;
/** 처음 본 술을 자동 등록하는 출처 (품목·용량을 알려 주는 곳만) */
const REGISTER_SOURCES = new Set(["shilla_dfs"]);

function parseArgs(argv: string[]) {
  const selected: string[] = [];
  let dryRun = false;
  let allowNew = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--dry-run") dryRun = true;
    else if (argv[i] === "--allow-new") allowNew = true;
    else if (argv[i] === "--source") {
      const v = argv[++i];
      if (!v || v.startsWith("--")) throw new Error("--source 뒤에 출처 id가 필요합니다 (shilla_dfs, rakuten_ichiba, kix_dfs, hnd_dfs, nrt_dfs, fx)");
      selected.push(v);
    }
    else throw new Error(`모르는 인자: ${argv[i]}`);
  }
  return { selected, dryRun, allowNew };
}

const REVIEW_TEXT: Record<ReviewItem["reason"], string> = {
  no_volume: "용량을 정하지 못함",
  similar: "비슷한 술이 있음",
  changed: "이미 등록한 상품의 용량·이름이 바뀜",
  unknown_product: "registrations.json에 적힌 제품이 없음",
};

const AIRPORT_TEXT: Record<AirportReview["reason"], string> = {
  new: "처음 본 상품",
  renamed: "같은 상품코드의 이름이 바뀜",
  volume: "이어진 술과 용량이 다름",
  unknown_product: "airport-items.json에 적힌 술이 없음",
};

async function main() {
  const { selected, dryRun, allowNew } = parseArgs(process.argv.slice(2));
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL이 없습니다");

  const autoIds = new Set(sources.filter((s) => s.collect === "auto").map((s) => s.id));
  const runFx = selected.length === 0 || selected.includes("fx");
  const collectors = COLLECTORS.filter((c) =>
    selected.length === 0 ? autoIds.has(c.sourceId) : selected.includes(c.sourceId),
  );
  for (const id of selected) {
    if (id !== "fx" && !COLLECTORS.some((c) => c.sourceId === id)) throw new Error(`수집기가 없는 출처: ${id}`);
  }

  const client = postgres(url, { prepare: false, max: 1 });
  const db = drizzle(client);
  const collectedOn = kstDate(new Date());
  const summary: string[] = [`## 가격 수집 ${collectedOn}${dryRun ? " (dry run)" : ""}`, ""];
  const log = { info: (m: string) => console.log(m), warn: (m: string) => console.warn(m) };
  let failed = false;

  try {
    if (runFx) {
      try {
        const rows = await fetchFxRates(createPoliteFetch({ minIntervalMs: 1000 }), collectedOn);
        const n = dryRun ? 0 : await saveFx(db, rows);
        summary.push(`- 환율: ${rows.map((r) => `${r.quote} ${r.krwPerUnit}원 (${r.publishedOn} 공시)`).join(", ")} — 새로 ${n}행`);
      } catch (err) {
        failed = true;
        summary.push(`- ❌ 환율 실패: ${(err as Error).message}`);
      }
    }

    const catalog = await loadCatalog(db);
    summary.push("", "| 출처 | 상태 | 받은 상품 | 묶인 상품 | 가격 생긴 제품 | 새로 등록한 술 | 새 가격 행 |", "|---|---|---|---|---|---|---|");
    const aliasLines: string[] = [];
    const reviewLines: string[] = [];
    const airportLines: string[] = [];

    for (const collector of collectors) {
      const sourceName = sources.find((s) => s.id === collector.sourceId)?.name ?? collector.sourceId;
      let runId = 0; // 0 = 실행 기록 없음 (dry run이거나 기록을 시작하지 못함)
      let result: MatchResult | null = null;
      let inserted = 0;
      let error: string | null = null;
      let problem: string | null = null;
      let prev: number | null = null;
      try {
        // 출처 행이 없는 등 DB 문제도 그 출처만 실패로 처리한다
        if (!dryRun) runId = await startRun(db, collector.sourceId);
        prev = await previousCovered(db, collector.sourceId, runId);
        const offers = await collector.collect({
          products: catalog.products,
          fetch: createPoliteFetch({ minIntervalMs: collector.minIntervalMs }),
          log,
          env: process.env,
        });
        const isAirport = isAirportSource(collector.sourceId);
        const registers = REGISTER_SOURCES.has(collector.sourceId);
        const { decided, rest } = splitDecided(offers, registers ? registrations[collector.sourceId] : {});
        if (isAirport) {
          // 공항 상품은 이름으로 묶지 않고 사람이 확인한 상품코드만 쓴다
          const plan = planAirport(offers, airport.items[collector.sourceId] ?? {}, airport.products, catalog.existing);
          result = plan.result;
          for (const r of plan.review) airportLines.push(`- ${sourceName} ${r.sku} ${r.name} — ${AIRPORT_TEXT[r.reason]}`);
        } else {
          result = matchOffers(
            collector.sourceId,
            rest,
            catalog.matcher,
            catalog.knownFor(collector.sourceId),
            catalog.withoutImage,
          );
          result.stats.fetched = offers.length;
        }
        if (registers) {
          const pending = [...result.unmatched, ...decided.filter((o) => Number.isFinite(o.price) && o.price > 0)];
          let plan = planRegistrations(collector.sourceId, pending, catalog.existing, registrations[collector.sourceId]);
          const newIds = new Set(plan.created.map((c) => c.id));
          const covered = new Set([...result.matched, ...plan.attached].map((m) => m.productId).filter((id) => !newIds.has(id))).size;
          const idPrefix = `${collector.sourceId.split("_")[0]}-`;
          problem = registrationProblem({
            created: plan.created.length,
            firstTime: !catalog.existing.some((p) => p.id.startsWith(idPrefix)),
            covered,
            previous: prev,
          });
          if (allowNew) problem = null;
          if (problem) plan = withoutNew(plan);
          // 이름으로 묶인 상품의 새 별칭만 아래에 적는다 (자동 등록한 술의 SKU는 너무 많다)
          for (const a of result.newAliases) {
            const name = result.matched.find((m) => m.offer.sku === a.value || m.offer.jan === a.value)?.offer.name ?? "";
            aliasLines.push(`- ${sourceName} ${a.kind} \`${a.value}\` → ${a.productId} (${name})`);
          }
          for (const r of plan.review) {
            reviewLines.push(`- ${r.sku} ${r.name.trim()} — ${REVIEW_TEXT[r.reason]}${r.similarTo ? `: ${r.similarTo.name.trim()} (${r.similarTo.id})` : ""}`);
          }
          result = mergeRegistrations(collector.sourceId, result, plan);
        }
        if (!dryRun) {
          ({ inserted } = await saveResult(db, { sourceId: collector.sourceId, runId, collectedOn, sourceName, result }));
        }
      } catch (err) {
        error = (err as Error).message;
      }

      const stats = result?.stats ?? { fetched: 0, matched: 0, productsCovered: 0 };
      const judged = judgeRun(stats, error, prev);
      const verdict = judged.status !== "failed" && problem ? { status: "partial" as const, reason: problem } : judged;
      if (runId) await finishRun(db, runId, verdict.status, stats, verdict.status === "ok" ? null : verdict.reason);
      if (verdict.status !== "ok") failed = true;

      const mark = verdict.status === "ok" ? "✅" : verdict.status === "partial" ? "⚠️ " + verdict.reason : "❌ " + verdict.reason;
      summary.push(`| ${sourceName} | ${mark} | ${stats.fetched} | ${stats.matched} | ${stats.productsCovered} | ${result?.newProducts.length ?? 0} | ${inserted} |`);
      for (const a of REGISTER_SOURCES.has(collector.sourceId) ? [] : (result?.newAliases ?? [])) {
        const name = result?.matched.find((m) => m.offer.sku === a.value || m.offer.jan === a.value)?.offer.name ?? "";
        aliasLines.push(`- ${sourceName} ${a.kind} \`${a.value}\` → ${a.productId} (${name})`);
      }
      if (dryRun && result) {
        for (const m of result.matched) console.log(`${m.productId} <= ${m.offer.name} ${m.offer.price} ${m.offer.currency}`);
      }
    }

    if (aliasLines.length > 0) {
      summary.push("", `### 새 별칭 ${aliasLines.length}개 (이름으로 묶임 — 오매칭이면 product_aliases에서 지운다)`, "", ...aliasLines);
    }
    if (reviewLines.length > 0) {
      summary.push("", `### 등록하지 않고 남긴 상품 ${reviewLines.length}개 (data/registrations.json에 정한다)`, "", ...reviewLines);
    }
    if (airportLines.length > 0) {
      summary.push("", `### 확인할 공항 면세점 상품 ${airportLines.length}개 (저장하지 않음, data/airport-items.json에 정한다)`, "", ...airportLines);
    }
    if (!dryRun) {
      const missing = await productsWithoutPrice(db, collectedOn, [...autoIds].filter((id) => !isAirportSource(id)));
      summary.push("", `### 첫 100종 중 오늘 자동 수집 가격이 없는 제품 ${missing.length}종`, "", missing.join(", "));
    }
  } finally {
    await client.end();
  }

  const text = summary.join("\n");
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + "\n");
  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
