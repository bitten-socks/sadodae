// 4단계 매대 인식 실측: jp_data/ 사진 19장을 Claude API로 읽고, 직접 읽어 둔 정답과 비교해 정확도·비용을 낸다.
//   npm run shelf:eval -- --dry-run                       (API 호출 없이 사진 준비·예상 토큰만)
//   npm run shelf:eval -- --models haiku,sonnet,opus --size hi
//   npm run shelf:eval -- --rescore .shelf-eval/<시각>     (API 호출 없이 지난 응답을 지금 정답으로 다시 채점)
//   옵션: --size hi|lo|t4|both(hi,lo)  --effort low|medium|high  --limit N  --concurrency N
//   크기: hi = 한 장 최대 해상도, lo = 약 1/3, t4 = 2×2 겹친 조각 4장(작은 글씨용)
//         slo·shi = 단품 사진(data/shelf-eval/single-crops.json 의 병 1개+가격표 잘라 낸 것)을 lo·hi 크기로
// 결과: .shelf-eval/<시각>/ 에 사진별 응답(JSON)과 요약(summary.md). 사진 원본·결과는 git에 올리지 않는다.
// API 키: .env.local 의 ANTHROPIC_API_KEY
import Anthropic from "@anthropic-ai/sdk";
import { config } from "dotenv";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CatalogEntry } from "../src/catalog/aliases";
import { parseManualCsv } from "../src/collectors/manual";
import { altPricesFromNote, judgePrice, scoreStore, type FoundItem, type TruthRow } from "../src/shelf/evaluate";
import { alignTax, costUsd, recognizeShelf, taxIncludedYen, type Effort, type ShelfItem, type ShelfModel } from "../src/shelf/recognize";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { identifierFor, loadKnown } from "../src/shelf/known";
import { prepareCrop, prepareJpeg, prepareTiles, SIZES } from "./shelf-image";

config({ path: ".env.local" });

const PHOTO_DIR = "jp_data";
const TRUTH_CSV = "data/manual-prices/2026-12-19-fukuoka.csv";
const KRW_PER_USD = 1450; // 요약 표기용 근사값

const MODEL_ALIAS: Record<string, ShelfModel> = {
  opus: "claude-opus-5-5",
  sonnet: "claude-sonnet-5-5",
  haiku: "claude-haiku-5-5",
};

type Size = "hi" | "lo" | "t4" | "slo" | "shi";
const SIZE_NAMES: Size[] = ["hi", "lo", "t4", "slo", "shi"];
const CROPS_JSON = "data/shelf-eval/single-crops.json";
interface Crop { file: string; store: string; product: string; box: [number, number, number, number]; hard?: string }

/** 사진 → 매장 (CSV 주석 기준: 매장 A = 12-18 묶음, TENJIN = 104154949·_01~_03, 돈키호테 = _04~_12) */
function storeOf(file: string): string {
  if (file.includes("20261218_123528145")) return "fukuoka-store-a";
  const m = file.match(/20261221_104154949(?:_(\d+))?\.jpg$/);
  if (m) return Number(m[1] ?? 0) <= 3 ? "tenjin-whisky" : "donki-fukuoka";
  throw new Error(`매장을 모르는 사진: ${file}`);
}

function parseArgs(argv: string[]) {
  const o = {
    models: ["claude-haiku-5-5"] as ShelfModel[],
    sizes: ["hi"] as Size[],
    effort: "medium" as Effort,
    limit: Infinity,
    concurrency: 3,
    dryRun: false,
    rescore: null as string | null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const v = () => argv[++i] ?? "";
    if (a === "--models") o.models = v().split(",").map((m) => { const id = MODEL_ALIAS[m]; if (!id) throw new Error(`모델: ${m}`); return id; });
    else if (a === "--size") {
      const s = v();
      o.sizes = s === "both" ? ["hi", "lo"] : (s.split(",") as Size[]);
      if (!o.sizes.every((x) => SIZE_NAMES.includes(x))) throw new Error("--size hi|lo|t4|slo|shi|both");
      if (o.sizes.some((x) => x.startsWith("s")) && !o.sizes.every((x) => x.startsWith("s"))) throw new Error("단품(slo·shi)은 매대 크기와 따로 실행");
    } else if (a === "--effort") {
      o.effort = v() as Effort;
      if (!["low", "medium", "high"].includes(o.effort)) throw new Error("--effort low|medium|high");
    } else if (a === "--limit") o.limit = Number(v());
    else if (a === "--concurrency") o.concurrency = Number(v());
    else if (a === "--dry-run") o.dryRun = true;
    else if (a === "--rescore") o.rescore = v();
    else throw new Error(`모르는 인자: ${a}`);
  }
  return o;
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]!);
      }
    }),
  );
  return out;
}

function loadTruth(): { truth: Map<string, TruthRow[]>; count: number } {
  const catalog = JSON.parse(readFileSync("data/catalog.json", "utf8")) as CatalogEntry[];
  const { rows, errors } = parseManualCsv(readFileSync(TRUTH_CSV, "utf8"), new Set(catalog.map((p) => p.id)));
  if (errors.length) throw new Error(`정답 CSV 오류: ${errors.join("; ")}`);
  const truth = new Map<string, TruthRow[]>();
  for (const r of rows) {
    const list = truth.get(r.storeCode) ?? [];
    list.push({ productId: r.productId, price: r.price, altPrices: altPricesFromNote(r.note) });
    truth.set(r.storeCode, list);
  }
  return { truth, count: rows.length };
}

/** 견줄 술 목록은 DB에서 (읽기만). main에서 한 번 채운다 */
let identify: ReturnType<typeof identifierFor>;
let brands: string[] = [];
async function loadProducts() {
  if (!process.env.DATABASE_URL) throw new Error(".env.local 에 DATABASE_URL 이 없습니다");
  const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
  try {
    const k = await loadKnown(drizzle(sql) as never);
    identify = identifierFor(k.known);
    brands = k.brands;
    console.log(`견줄 술 ${k.known.length}종, 브랜드 ${brands.length}개`);
  } finally {
    await sql.end();
  }
}
const withFound = (items: ShelfItem[]): (ShelfItem & FoundItem)[] => items.map((i) => ({ ...i, found: identify(i) }));

/** 읽은 줄마다 무엇으로 찾았는지 (정답이 없는 술도 눈으로 확인하게) */
function foundLines(f: string, items: ShelfItem[]): string[] {
  return withFound(items).map((i) => {
    const r = i.found;
    return `- ${f.slice(-9, -4)} ${i.name_ja} / ${i.name_ko} [${i.category} ${i.age_years ?? "-"} ${i.volume_ml ?? "-"}] ¥${taxIncludedYen(i) ?? "-"} ${i.confidence} → ${r.kind === "match" ? r.id : r.kind === "choose" ? `후보 ${r.ids.join(", ")}` : "모름"}`;
  });
}

interface PhotoResult {
  f: string;
  items: ShelfItem[];
  usd: number;
  ms: number;
  ok: boolean;
}

/** 한 모델·크기 묶음을 채점해 표 한 줄과 상세 줄들을 돌려준다 */
function score(model: string, size: string, results: PhotoResult[], truth: Map<string, TruthRow[]>) {
  const byStore = new Map<string, FoundItem[]>();
  for (const r of results) byStore.set(storeOf(r.f), [...(byStore.get(storeOf(r.f)) ?? []), ...withFound(r.items)]);
  let found = 0, offered = 0, exact = 0, total = 0, extras = 0;
  const lines = [`## ${model} / ${size}`, ""];
  for (const [store, t] of truth) {
    const s = scoreStore(t, byStore.get(store) ?? []);
    found += s.found;
    offered += s.offered;
    exact += s.exact;
    total += s.total;
    extras += new Set(s.extras.map((x) => x.productId)).size;
    lines.push(`### ${store}: 찾음 ${s.found}/${s.total}, 가격 정확 ${s.exact}/${s.total}`, "");
    for (const c of s.checks) if (c.verdict !== "exact") lines.push(`- ${c.productId}: 정답 ¥${c.truth}, 읽음 ${c.readPrices.map((p) => `¥${p}`).join(", ") || "-"} (${c.found ? c.verdict : c.offered ? "후보에 있음" : "못 찾음"})`);
    if (s.extras.length) lines.push(`- 정답 밖: ${s.extras.map((x) => `${x.productId} ${x.price != null ? `¥${x.price}` : "-"}(${x.confidence})`).join(", ")}`);
    lines.push("");
  }
  lines.push("### 읽은 줄", "", ...results.flatMap((r) => foundLines(r.f, r.items)), "");
  const ok = results.filter((r) => r.ok);
  const avgUsd = ok.reduce((a, r) => a + r.usd, 0) / (ok.length || 1);
  const avgMs = ok.reduce((a, r) => a + r.ms, 0) / (ok.length || 1);
  const row = `| ${model} | ${size} | ${found}/${total} | ${offered} | ${exact}/${total} | ${extras}종 | $${avgUsd.toFixed(4)} (약 ${Math.round(avgUsd * KRW_PER_USD)}원) | ${avgMs ? `${(avgMs / 1000).toFixed(1)}s` : "-"} | ${results.length - ok.length} |`;
  return { row, lines };
}

const TABLE_HEAD = ["| 모델 | 크기 | 찾음 | 후보에만 있음 | 가격 정확 | 정답 밖 항목 | 장당 비용 | 장당 시간 | 실패 |", "|---|---|---|---|---|---|---|---|---|"];

function rescore(dir: string) {
  const { truth, count } = loadTruth();
  const singles = readdirSync(dir).filter((x) => /_s(?:lo|hi)_c\d+\.jpg\.json$/.test(x));
  if (singles.length > 0) {
    const res = singles.map((f) => {
      const j = JSON.parse(readFileSync(join(dir, f), "utf8"));
      return judgeSingle(j.crop, truthOf(truth, j.crop), j.result?.items ?? null, j.usd ?? 0, j.ms ?? 0);
    });
    const { row, lines } = scoreSingle("다시 채점", singles[0].split("_")[1], res);
    writeFileSync(join(dir, "rescore.md"), [...SINGLE_HEAD, row, "", ...lines].join("\n"));
    return console.log([...SINGLE_HEAD, row, "", ...lines].join("\n"));
  }
  const groups = new Map<string, PhotoResult[]>();
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".jpg.json"))) {
    const j = JSON.parse(readFileSync(join(dir, f), "utf8"));
    const key = f.split("_").slice(0, 2).join(" / "); // <model>_<size>_<file>
    const list = groups.get(key) ?? [];
    list.push({ f: j.file, items: alignTax(j.result?.items ?? []), usd: j.usd ?? 0, ms: j.ms ?? 0, ok: j.result != null });
    groups.set(key, list);
  }
  const table = [...TABLE_HEAD];
  const lines: string[] = [];
  for (const [key, results] of groups) {
    const [model, size] = key.split(" / ");
    const s = score(model!, size!, results, truth);
    table.push(s.row);
    lines.push(...s.lines);
  }
  const out = [`# 다시 채점: ${dir} (정답 ${count}건, ${new Date().toISOString().slice(0, 10)})`, "", ...table, "", ...lines].join("\n");
  writeFileSync(join(dir, "rescore.md"), out);
  console.log(table.join("\n"));
}

const SINGLE_HEAD = ["| 모델 | 크기 | 제품 맞힘 | 후보에만 있음 | 가격 정확 | 다른 제품으로 정함 | 장당 비용 | 장당 시간 | 실패 |", "|---|---|---|---|---|---|---|---|---|"];
function truthOf(truth: Map<string, TruthRow[]>, c: Crop): TruthRow {
  const t = truth.get(c.store)?.find((x) => x.productId === c.product);
  if (!t) throw new Error(`정답 없음: ${c.store} ${c.product}`);
  return t;
}
/** 단품 한 장 채점. items가 null이면 실패 */
function judgeSingle(c: Crop, t: TruthRow, items: ShelfItem[] | null, usd: number, ms: number) {
  const all = withFound(items ?? []);
  const mine = all.filter((x) => x.found.kind === "match" && x.found.id === c.product);
  const read = mine.map(taxIncludedYen).filter((p): p is number => p != null);
  const offered = mine.length === 0 && all.some((x) => x.found.kind === "choose" && x.found.ids.includes(c.product));
  const verdict = items == null ? "오류" : mine.length ? judgePrice(t, read) : offered ? "후보에 있음" : "못 찾음";
  const wrong = all.some((x) => x.found.kind === "match" && x.found.id !== c.product);
  return { c, ok: items != null, found: mine.length > 0, offered, exact: verdict === "exact", verdict, read, wrong, items: items ?? [], usd, ms, truth: t.price };
}
function scoreSingle(model: string, size: string, res: ReturnType<typeof judgeSingle>[]) {
  const ok = res.filter((r) => r.ok);
  const avg = (k: "usd" | "ms") => ok.reduce((a, r) => a + r[k], 0) / (ok.length || 1);
  const n = res.length;
  const count = (f: (r: (typeof res)[number]) => boolean) => res.filter(f).length;
  const row = `| ${model} | ${size} | ${count((r) => r.found)}/${n} | ${count((r) => r.offered)} | ${count((r) => r.exact)}/${n} | ${count((r) => r.wrong)}장 | $${avg("usd").toFixed(4)} (약 ${(avg("usd") * KRW_PER_USD).toFixed(1)}원) | ${(avg("ms") / 1000).toFixed(1)}s | ${n - ok.length} |`;
  const lines = res.flatMap((r) => [`- ${r.exact ? "✓" : "✗"} ${r.c.product} (${r.c.store}${r.c.hard ? `, ${r.c.hard}` : ""}): 정답 ¥${r.truth}, 읽음 ${r.read.map((p) => `¥${p}`).join(", ") || "-"} (${r.verdict})`, ...foundLines(r.c.file, r.items).map((l) => `  ${l}`)]);
  return { row, lines };
}

/** 단품 실측: 잘라 낸 병마다 한 번씩 부르고, 그 병을 맞혔는지·가격이 맞는지 본다 */
async function runSingle(opt: ReturnType<typeof parseArgs>) {
  const { truth, count } = loadTruth();
  const crops = (JSON.parse(readFileSync(CROPS_JSON, "utf8")).crops as Crop[]).slice(0, opt.limit);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outDir = join(".shelf-eval", stamp);
  mkdirSync(outDir, { recursive: true });
  const name = (i: number) => `c${String(i).padStart(2, "0")}.jpg`;
  const prepared = new Map<string, { data: string; tokens: number }>();
  for (const size of opt.sizes) {
    const dir = join(".shelf-eval", "images", size);
    mkdirSync(dir, { recursive: true });
    for (const [i, c] of crops.entries()) {
      const file = join(dir, name(i));
      const meta = file + ".json";
      const key = JSON.stringify([c.file, c.box]);
      let tokens: number;
      if (existsSync(meta) && JSON.parse(readFileSync(meta, "utf8")).key === key) tokens = JSON.parse(readFileSync(meta, "utf8")).tokens;
      else {
        const p = prepareCrop(readFileSync(join(PHOTO_DIR, c.file)), c.box, size === "slo" ? SIZES.lo : SIZES.hi);
        writeFileSync(file, p.jpeg);
        writeFileSync(meta, JSON.stringify({ key, w: p.w, h: p.h, tokens: p.tokens }));
        tokens = p.tokens;
      }
      prepared.set(`${size}/${i}`, { data: readFileSync(file).toString("base64"), tokens });
      console.log(`준비 ${size} ${name(i)} ${c.product} → 약 ${tokens} 토큰`);
    }
  }
  if (opt.dryRun) {
    console.log(`\n(dry-run) API 호출 없음. 단품 ${crops.length}장 × 크기 ${opt.sizes.length} × 모델 ${opt.models.length}`);
    return;
  }
  if (!process.env.ANTHROPIC_API_KEY) throw new Error(".env.local 에 ANTHROPIC_API_KEY 가 없습니다");
  const client = new Anthropic();
  const table = [...SINGLE_HEAD];
  const lines: string[] = [];
  for (const model of opt.models) {
    for (const size of opt.sizes) {
      const run = async (i: number) => {
        const c = crops[i]!;
        const t = truthOf(truth, c);
        try {
          const r = await recognizeShelf(client, { model, effort: opt.effort, images: [{ data: prepared.get(`${size}/${i}`)!.data }], brands, mode: "single" });
          const usd = costUsd(model, r.usage);
          writeFileSync(join(outDir, `${model}_${size}_${name(i)}.json`), JSON.stringify({ crop: c, ...r, usd }, null, 2));
          const j = judgeSingle(c, t, r.result?.items ?? null, usd, r.ms);
          console.log(`${model} ${size} ${name(i)} ${c.product}: ${j.verdict} ${j.read.join(",")} ${usd.toFixed(4)} ${(r.ms / 1000).toFixed(1)}s`);
          return j;
        } catch (e) {
          console.error(`${model} ${size} ${name(i)}: 오류 ${e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : String(e)}`);
          return judgeSingle(c, t, null, 0, 0);
        }
      };
      const idx = crops.map((_, i) => i);
      const first = idx.length ? [await run(0)] : [];
      const res = [...first, ...(await pool(idx.slice(1), opt.concurrency, run))];
      const s = scoreSingle(model, size, res);
      table.push(s.row);
      lines.push(`## ${model} / ${size}`, "", ...s.lines, "");
    }
  }
  const summary = [`# 단품 실측 ${stamp}`, "", `단품 ${crops.length}장(${CROPS_JSON}), effort ${opt.effort}, 정답 ${count}건 중`, "", ...table, "", ...lines].join("\n");
  writeFileSync(join(outDir, "summary.md"), summary);
  console.log(`\n${table.join("\n")}\n\n요약: ${join(outDir, "summary.md")}`);
}

async function main() {
  const opt = parseArgs(process.argv.slice(2));
  await loadProducts();
  if (opt.rescore) return rescore(opt.rescore);
  if (opt.sizes[0]?.startsWith("s")) return runSingle(opt);
  const { truth, count } = loadTruth();

  const files = readdirSync(PHOTO_DIR).filter((f) => f.endsWith(".jpg")).sort().slice(0, opt.limit);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outDir = join(".shelf-eval", stamp);
  mkdirSync(outDir, { recursive: true });

  // 사진 준비(크기별 캐시)
  const prepared = new Map<string, { images: { data: string; label?: string }[]; tokens: number }>();
  for (const size of opt.sizes) {
    const dir = join(".shelf-eval", "images", size);
    mkdirSync(dir, { recursive: true });
    for (const f of files) {
      const meta = join(dir, f + ".json");
      let parts: { file: string; label?: string; tokens: number }[];
      if (existsSync(meta)) {
        const m = JSON.parse(readFileSync(meta, "utf8"));
        parts = m.parts ?? [{ file: f, tokens: m.tokens }]; // 예전 형식: 한 장 {w,h,tokens}
      } else {
        const src = readFileSync(join(PHOTO_DIR, f));
        const made = size === "t4" ? prepareTiles(src, 2, 2, SIZES.hi) : [{ ...prepareJpeg(src, SIZES[size as "hi" | "lo"]), label: undefined }];
        parts = made.map((p, i) => {
          const file = made.length === 1 ? f : f.replace(/\.jpg$/, `_t${i + 1}.jpg`);
          writeFileSync(join(dir, file), p.jpeg);
          return { file, label: p.label, tokens: p.tokens };
        });
        writeFileSync(meta, JSON.stringify({ parts }));
      }
      const tokens = parts.reduce((a, p) => a + p.tokens, 0);
      prepared.set(`${size}/${f}`, { images: parts.map((p) => ({ data: readFileSync(join(dir, p.file)).toString("base64"), label: p.label })), tokens });
      console.log(`준비 ${size} ${f} → ${parts.length}장, 약 ${tokens} 토큰`);
    }
  }

  if (opt.dryRun) {
    console.log(`\n(dry-run) API 호출 없음. 사진 ${files.length}장 × 크기 ${opt.sizes.length} × 모델 ${opt.models.length} = ${files.length * opt.sizes.length * opt.models.length}회 예정`);
    return;
  }
  if (!process.env.ANTHROPIC_API_KEY) throw new Error(".env.local 에 ANTHROPIC_API_KEY 가 없습니다");
  const client = new Anthropic();

  const table = [...TABLE_HEAD];
  const lines: string[] = [];
  for (const model of opt.models) {
    for (const size of opt.sizes) {
      const run = async (f: string): Promise<PhotoResult> => {
        const img = prepared.get(`${size}/${f}`)!;
        try {
          const r = await recognizeShelf(client, { model, effort: opt.effort, images: img.images, brands });
          const usd = costUsd(model, r.usage);
          writeFileSync(join(outDir, `${model}_${size}_${f}.json`), JSON.stringify({ file: f, store: storeOf(f), ...r, usd }, null, 2));
          console.log(`${model} ${size} ${f}: ${r.result?.items.length ?? "실패"}개, $${usd.toFixed(4)}, ${(r.ms / 1000).toFixed(1)}s, stop=${r.stopReason}`);
          return { f, items: r.result?.items ?? [], usd, ms: r.ms, ok: r.result != null };
        } catch (e) {
          console.error(`${model} ${size} ${f}: 오류 ${e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : String(e)}`);
          return { f, items: [], usd: 0, ms: 0, ok: false };
        }
      };
      // 첫 장으로 캐시를 만든 뒤 나머지를 병렬로 (동시에 보내면 캐시가 아직 없음)
      const first = files.length ? [await run(files[0]!)] : [];
      const rest = await pool(files.slice(1), opt.concurrency, run);
      const s = score(model, size, [...first, ...rest], truth);
      table.push(s.row);
      lines.push(...s.lines);
    }
  }
  const summary = [`# 매대 인식 실측 ${stamp}`, "", `사진 ${files.length}장, effort ${opt.effort}, 정답 ${count}건(${TRUTH_CSV})`, "", ...table, "", ...lines].join("\n");
  writeFileSync(join(outDir, "summary.md"), summary);
  console.log(`\n${table.join("\n")}\n\n요약: ${join(outDir, "summary.md")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
