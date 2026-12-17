// 하루 1회 가격·환율 수집 (GitHub Actions .github/workflows/collect.yml에서 실행).
//   npm run collect                       자동 수집 출처 전부 + 환율
//   npm run collect -- --source shilla_dfs  한 출처만 (여러 번 줄 수 있음, 환율은 --source fx)
//   npm run collect -- --dry-run          DB에 쓰지 않고 매칭 결과만 출력
// 하나라도 실패하면 종료 코드 1 → 예약 워크플로가 실패로 끝나 GitHub가 이메일로 알린다.
import { appendFileSync } from "node:fs";
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import sourcesJson from "../data/sources.json";
import type { CatalogSource } from "../src/catalog/aliases";
import { fetchFxRates } from "../src/collectors/fx";
import { createPoliteFetch } from "../src/collectors/http";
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

config({ path: ".env.local" });

const COLLECTORS: Collector[] = [shillaCollector, rakutenCollector];
const sources = sourcesJson as CatalogSource[];

function parseArgs(argv: string[]) {
  const selected: string[] = [];
  let dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--dry-run") dryRun = true;
    else if (argv[i] === "--source") {
      const v = argv[++i];
      if (!v || v.startsWith("--")) throw new Error("--source 뒤에 출처 id가 필요합니다 (shilla_dfs, rakuten_ichiba, fx)");
      selected.push(v);
    }
    else throw new Error(`모르는 인자: ${argv[i]}`);
  }
  return { selected, dryRun };
}

async function main() {
  const { selected, dryRun } = parseArgs(process.argv.slice(2));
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
    summary.push("", "| 출처 | 상태 | 받은 상품 | 100종 매칭 | 가격 생긴 제품 | 새 가격 행 |", "|---|---|---|---|---|---|");
    const aliasLines: string[] = [];

    for (const collector of collectors) {
      const sourceName = sources.find((s) => s.id === collector.sourceId)?.name ?? collector.sourceId;
      const runId = dryRun ? 0 : await startRun(db, collector.sourceId);
      let result: MatchResult | null = null;
      let inserted = 0;
      let error: string | null = null;
      try {
        const offers = await collector.collect({
          products: catalog.products,
          fetch: createPoliteFetch({ minIntervalMs: collector.minIntervalMs }),
          log,
          env: process.env,
        });
        result = matchOffers(
          collector.sourceId,
          offers,
          catalog.matcher,
          catalog.knownFor(collector.sourceId),
          catalog.withoutImage,
        );
        if (!dryRun) {
          ({ inserted } = await saveResult(db, { sourceId: collector.sourceId, runId, collectedOn, sourceName, result }));
        }
      } catch (err) {
        error = (err as Error).message;
      }

      const stats = result?.stats ?? { fetched: 0, matched: 0, productsCovered: 0 };
      const prev = dryRun ? null : await previousCovered(db, collector.sourceId, runId);
      const verdict = judgeRun(stats, error, prev);
      if (!dryRun) await finishRun(db, runId, verdict.status, stats, verdict.status === "ok" ? null : verdict.reason);
      if (verdict.status !== "ok") failed = true;

      const mark = verdict.status === "ok" ? "✅" : verdict.status === "partial" ? "⚠️ " + verdict.reason : "❌ " + verdict.reason;
      summary.push(`| ${sourceName} | ${mark} | ${stats.fetched} | ${stats.matched} | ${stats.productsCovered} | ${inserted} |`);
      for (const a of result?.newAliases ?? []) {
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
    if (!dryRun) {
      const missing = await productsWithoutPrice(db, collectedOn, [...autoIds]);
      summary.push("", `### 오늘 자동 수집 가격이 없는 제품 ${missing.length}종`, "", missing.join(", "));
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
