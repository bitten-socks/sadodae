// 4단계 매대 인식 실측: jp_data/ 사진 19장을 Claude API로 읽고, 직접 읽어 둔 정답과 비교해 정확도·비용을 낸다.
//   npm run shelf:eval -- --dry-run                       (API 호출 없이 사진 준비·예상 토큰만)
//   npm run shelf:eval -- --models haiku,sonnet,opus --size hi
//   옵션: --size hi|lo|both  --effort low|medium|high  --limit N  --concurrency N
// 결과: .shelf-eval/<시각>/ 에 사진별 응답(JSON)과 요약(summary.md). 사진 원본·결과는 git에 올리지 않는다.
// API 키: .env.local 의 ANTHROPIC_API_KEY
import Anthropic from "@anthropic-ai/sdk";
import { config } from "dotenv";
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { CatalogEntry } from "../src/catalog/aliases";
import { parseManualCsv } from "../src/collectors/manual";
import { altPricesFromNote, scoreStore, type TruthRow } from "../src/shelf/evaluate";
import { costUsd, recognizeShelf, type Effort, type ShelfItem, type ShelfModel } from "../src/shelf/recognize";
import { prepareJpeg, SIZES } from "./shelf-image";

config({ path: ".env.local" });

const PHOTO_DIR = "jp_data";
const TRUTH_CSV = "data/manual-prices/2026-12-19-fukuoka.csv";
const KRW_PER_USD = 1450; // 요약 표기용 근사값

const MODEL_ALIAS: Record<string, ShelfModel> = {
  opus: "claude-opus-5-5",
  sonnet: "claude-sonnet-5-5",
  haiku: "claude-haiku-5-5",
};

/** 사진 → 매장 (CSV 주석 기준: 매장 A = 12-18 묶음, TENJIN = 104154949·_01~_03, 돈키호테 = _04~_12) */
function storeOf(file: string): string {
  if (file.includes("20261218_123528145")) return "fukuoka-store-a";
  const m = file.match(/20261221_104154949(?:_(\d+))?\.jpg$/);
  if (m) return Number(m[1] ?? 0) <= 3 ? "tenjin-whisky" : "donki-fukuoka";
  throw new Error(`매장을 모르는 사진: ${file}`);
}

function parseArgs(argv: string[]) {
  const o = { models: ["claude-haiku-5-5"] as ShelfModel[], sizes: ["hi"] as ("hi" | "lo")[], effort: "medium" as Effort, limit: Infinity, concurrency: 3, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = () => argv[++i] ?? "";
    if (a === "--models") o.models = v().split(",").map((m) => MODEL_ALIAS[m] ?? (() => { throw new Error(`모델: ${m}`); })());
    else if (a === "--size") { const s = v(); o.sizes = s === "both" ? ["hi", "lo"] : [s as "hi" | "lo"]; if (!o.sizes.every((x) => x in SIZES)) throw new Error("--size hi|lo|both"); }
    else if (a === "--effort") { o.effort = v() as Effort; if (!["low", "medium", "high"].includes(o.effort)) throw new Error("--effort low|medium|high"); }
    else if (a === "--limit") o.limit = Number(v());
    else if (a === "--concurrency") o.concurrency = Number(v());
    else if (a === "--dry-run") o.dryRun = true;
    else throw new Error(`모르는 인자: ${a}`);
  }
  return o;
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]!); }
  }));
  return out;
}

async function main() {
  const opt = parseArgs(process.argv.slice(2));
  const catalog = JSON.parse(readFileSync("data/catalog.json", "utf8")) as CatalogEntry[];
  const ids = new Set(catalog.map((p) => p.id));
  const { rows, errors } = parseManualCsv(readFileSync(TRUTH_CSV, "utf8"), ids);
  if (errors.length) throw new Error(`정답 CSV 오류: ${errors.join("; ")}`);
  const truth = new Map<string, TruthRow[]>();
  for (const r of rows) {
    const list = truth.get(r.storeCode) ?? [];
    list.push({ productId: r.productId, price: r.price, altPrices: altPricesFromNote(r.note) });
    truth.set(r.storeCode, list);
  }

  const files = readdirSync(PHOTO_DIR).filter((f) => f.endsWith(".jpg")).sort().slice(0, opt.limit);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outDir = join(".shelf-eval", stamp);
  mkdirSync(outDir, { recursive: true });

  // 사진 준비(크기별 캐시)
  const prepared = new Map<string, { b64: string; tokens: number; w: number; h: number }>();
  for (const size of opt.sizes) {
    const dir = join(".shelf-eval", "images", size);
    mkdirSync(dir, { recursive: true });
    for (const f of files) {
      const cached = join(dir, f);
      let buf: Buffer, w: number, h: number, tokens: number;
      const meta = cached + ".json";
      if (existsSync(cached) && existsSync(meta)) {
        buf = readFileSync(cached);
        ({ w, h, tokens } = JSON.parse(readFileSync(meta, "utf8")));
      } else {
        const p = prepareJpeg(readFileSync(join(PHOTO_DIR, f)), SIZES[size]);
        ({ w, h, tokens } = p);
        buf = p.jpeg;
        writeFileSync(cached, buf);
        writeFileSync(meta, JSON.stringify({ w, h, tokens }));
      }
      prepared.set(`${size}/${f}`, { b64: buf.toString("base64"), tokens, w, h });
      console.log(`준비 ${size} ${f} → ${w}x${h}, 약 ${tokens} 토큰, ${(buf.length / 1e6).toFixed(2)}MB`);
    }
  }

  if (opt.dryRun) {
    console.log(`\n(dry-run) API 호출 없음. 사진 ${files.length}장 × 크기 ${opt.sizes.length} × 모델 ${opt.models.length} = ${files.length * opt.sizes.length * opt.models.length}회 예정`);
    return;
  }
  if (!process.env.ANTHROPIC_API_KEY) throw new Error(".env.local 에 ANTHROPIC_API_KEY 가 없습니다");
  const client = new Anthropic();

  const lines: string[] = [`# 매대 인식 실측 ${stamp}`, "", `사진 ${files.length}장, effort ${opt.effort}, 정답 ${rows.length}건(${TRUTH_CSV})`, ""];
  const table: string[] = ["| 모델 | 크기 | 찾음 | 가격 정확 | 정답 밖 항목 | 장당 비용 | 장당 시간 | 실패 |", "|---|---|---|---|---|---|---|---|"];

  for (const model of opt.models) {
    for (const size of opt.sizes) {
      // 첫 장으로 캐시를 만든 뒤 나머지를 병렬로 (동시에 보내면 캐시가 아직 없음)
      const run = async (f: string) => {
        const img = prepared.get(`${size}/${f}`)!;
        try {
          const r = await recognizeShelf(client, { model, effort: opt.effort, imageBase64: img.b64, mediaType: "image/jpeg", catalog });
          const usd = costUsd(model, r.usage);
          writeFileSync(join(outDir, `${model}_${size}_${f}.json`), JSON.stringify({ file: f, store: storeOf(f), ...r, usd }, null, 2));
          console.log(`${model} ${size} ${f}: ${r.result?.items.length ?? "실패"}개, $${usd.toFixed(4)}, ${(r.ms / 1000).toFixed(1)}s, stop=${r.stopReason}`);
          return { f, items: r.result?.items ?? [], usd, ms: r.ms, ok: r.result != null };
        } catch (e) {
          console.error(`${model} ${size} ${f}: 오류 ${e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : String(e)}`);
          return { f, items: [] as ShelfItem[], usd: 0, ms: 0, ok: false };
        }
      };
      const first = files.length ? [await run(files[0]!)] : [];
      const rest = await pool(files.slice(1), opt.concurrency, run);
      const results = [...first, ...rest];

      const byStore = new Map<string, ShelfItem[]>();
      for (const r of results) byStore.set(storeOf(r.f), [...(byStore.get(storeOf(r.f)) ?? []), ...r.items]);
      let found = 0, exact = 0, total = 0, extras = 0;
      lines.push(`## ${model} / ${size}`, "");
      for (const [store, t] of truth) {
        const s = scoreStore(t, byStore.get(store) ?? []);
        found += s.found; exact += s.exact; total += s.total; extras += new Set(s.extras.map((x) => x.productId)).size;
        lines.push(`### ${store}: 찾음 ${s.found}/${s.total}, 가격 정확 ${s.exact}/${s.total}`, "");
        for (const c of s.checks) if (c.verdict !== "exact") lines.push(`- ${c.productId}: 정답 ¥${c.truth}, 읽음 ${c.readPrices.map((p) => `¥${p}`).join(", ") || "-"} (${c.verdict})`);
        if (s.extras.length) lines.push(`- 정답 밖: ${s.extras.map((x) => `${x.productId} ${x.price != null ? `¥${x.price}` : "-"}(${x.confidence})`).join(", ")}`);
        lines.push("");
      }
      const ok = results.filter((r) => r.ok);
      const avgUsd = ok.reduce((a, r) => a + r.usd, 0) / (ok.length || 1);
      const avgMs = ok.reduce((a, r) => a + r.ms, 0) / (ok.length || 1);
      table.push(`| ${model} | ${size} | ${found}/${total} | ${exact}/${total} | ${extras}종 | $${avgUsd.toFixed(4)} (약 ${Math.round(avgUsd * KRW_PER_USD)}원) | ${(avgMs / 1000).toFixed(1)}s | ${results.length - ok.length} |`);
    }
  }
  const summary = [...lines.slice(0, 4), ...table, "", ...lines.slice(4)].join("\n");
  writeFileSync(join(outDir, "summary.md"), summary);
  console.log(`\n${table.join("\n")}\n\n요약: ${join(outDir, "summary.md")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
