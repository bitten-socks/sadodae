// 국내 매장 사진 인식 실측: 저장소 루트의 KakaoTalk_*.jpg(git 제외)를 읽고, 직접 읽어 둔 조사 CSV와 비교한다.
//   npx tsx scripts/shelf-eval-korea.ts                      사진 6장 (2×2 조각, 서비스와 같은 방식)
//   npx tsx scripts/shelf-eval-korea.ts --single             병 하나와 가격표만 자른 단품 10장
//   npx tsx scripts/shelf-eval-korea.ts --rescore <폴더>     API 호출 없이 지난 응답을 다시 채점
// 결과: .shelf-eval/korea-<시각>/ (git 제외). API 키: .env.local 의 ANTHROPIC_API_KEY
import Anthropic from "@anthropic-ai/sdk";
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import { parseWonCell } from "../src/collectors/koreaSheet";
import { identifierFor, loadKnown } from "../src/shelf/known";
import { costUsd, SHELF_EFFORT, SHELF_MODEL } from "../src/shelf/recognize";
import { recognizeWon, type WonResult } from "../src/shelf/recognizeWon";
import { createWonIdentifier, promoUntil, type WonItem } from "../src/shelf/won";
import { prepareCrop, prepareTiles, SIZES } from "./shelf-image";

config({ path: ".env.local" });
const TRUTH = "data/manual-prices/private/2026-12-26-sejong-cheongju.csv";
const SHOT_ON = "2026-12-26";
/** 단품 흉내: 사진 번호, 자를 범위(비율), 정답 가격, 정답 술 이름 */
const SINGLES: [number, [number, number, number, number], number, string][] = [
  [2, [0.08, 0.38, 0.36, 0.66], 26490, "제임슨 스탠다드"],
  [2, [0.45, 0.06, 0.97, 0.4], 66990, "조니워커 그린 라벨 15년"],
  [3, [0.1, 0, 0.52, 0.34], 117900, "발렌타인 17년"],
  [3, [0.05, 0.34, 0.5, 0.66], 69990, "글렌피딕 12년 셰리 캐스크 피니쉬"],
  [5, [0.62, 0.35, 0.86, 0.61], 93900, "발렌타인 17년"],
  [5, [0.53, 0.37, 0.67, 0.61], 77900, "발렌타인 17년"],
  [5, [0.52, 0, 0.81, 0.25], 79300, "글렌고인 12년"],
  [5, [0.13, 0.32, 0.27, 0.61], 302400, "글렌모렌지 시그넷"],
  [1, [0.16, 0.08, 0.54, 0.4], 249990, "옥토모어 16.1"],
  [1, [0.53, 0.11, 0.84, 0.4], 179990, "로얄 브라클라 18년"],
];

async function main() {
  const at = process.argv.indexOf("--rescore");
  const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1 });
  const { known, brands } = await loadKnown(drizzle(sql) as never).finally(() => sql.end());
  const identify = createWonIdentifier(identifierFor(known), known);
  const nameOf = new Map(known.map((k) => [k.id, k.names[0]]));
  const show = (it: WonItem) => {
    const f = identify(it);
    return `${it.name_tag} / ${it.name_ko} [${it.age_years ?? "-"} ${it.volume_ml ?? "-"}] ${it.price} → ${f.kind === "match" ? nameOf.get(f.id) : f.kind === "choose" ? `후보 ${f.ids.map((id) => nameOf.get(id)).join(" | ")}` : "모름"}`;
  };
  const files = readdirSync(".").filter((f) => /^KakaoTalk_.*\.jpg$/.test(f)).sort();
  const dir = at > 0 ? process.argv[at + 1]! : join(".shelf-eval", `korea-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}`);
  if (process.argv.includes("--single")) {
    const out = await Promise.all(
      SINGLES.map(async ([n, box, price, name]) => {
        const image = prepareCrop(readFileSync(files[n]!), box, SIZES.hi).jpeg.toString("base64");
        const r = await recognizeWon(new Anthropic(), { model: SHELF_MODEL, effort: SHELF_EFFORT, images: [{ data: image }], brands, mode: "single" });
        const items = r.result?.items ?? [];
        return `${items.length === 1 && items[0]!.price === price ? "✓" : "✗"} ${name} ${price} · ${(r.ms / 1000).toFixed(1)}초 · 약 ${(costUsd(SHELF_MODEL, r.usage) * 1450).toFixed(1)}원\n${items.map((i) => `    ${show(i)}`).join("\n")}`;
      }),
    );
    return console.log(out.join("\n"));
  }
  const read = async (f: string) => {
    const out = join(dir, `${f}.json`);
    if (existsSync(out)) return JSON.parse(readFileSync(out, "utf8")) as { result: WonResult | null; usd: number; ms: number; stopReason: string };
    const images = prepareTiles(readFileSync(f), 2, 2, SIZES.hi).map((t) => ({ data: t.jpeg.toString("base64"), label: t.label }));
    const r = await recognizeWon(new Anthropic(), { model: SHELF_MODEL, effort: SHELF_EFFORT, images, brands, mode: "shelf" });
    const j = { ...r, usd: costUsd(SHELF_MODEL, r.usage) };
    writeFileSync(out, JSON.stringify(j, null, 2));
    return j;
  };
  mkdirSync(dir, { recursive: true });
  const res = await Promise.all(files.map(read));

  const lines: string[] = [];
  const got = res.flatMap((r, i) => {
    lines.push(`# ${files[i]} · ${r.result?.items.length ?? r.stopReason}개 · ${(r.ms / 1000).toFixed(1)}초 · 약 ${(r.usd * 1450).toFixed(1)}원 ${r.result?.photo_note ?? ""}`);
    return (r.result?.items ?? []).map((it) => {
      const found = identify(it);
      const until = promoUntil(it.promo_end, SHOT_ON);
      lines.push(`- ${show(it)}${it.promo ? ` · 행사(${it.regular_price ?? "-"}) ~${until}` : ""} · ${it.confidence} ${it.note}`);
      return { it, found, until, store: i < 5 ? 0 : 1 };
    });
  });

  const n = { total: 0, read: 0, match: 0, offered: 0, regular: [0, 0], until: [0, 0] };
  for (const row of readFileSync(TRUTH, "utf8").split(/\r?\n/).slice(2).filter(Boolean)) {
    const [id, name, ml, , ...cells] = row.split(",");
    const product = known.find((k) => k.id === id) ?? known.find((k) => k.names[0] === name && k.volumeMl === Number(ml));
    cells.forEach((cell, store) => {
      if (!cell?.trim()) return;
      const now = parseWonCell(cell, SHOT_ON);
      if (!now) throw new Error(`정답을 읽을 수 없음: ${cell}`);
      const { regular } = now;
      n.total++;
      const same = got.filter((g) => g.store === store && g.it.price === now.won);
      const byId = same.find((g) => g.found.kind === "match" && g.found.id === product?.id);
      const offered = same.find((g) => g.found.kind === "choose" && g.found.ids.includes(product?.id ?? ""));
      if (same.length) n.read++;
      if (byId) n.match++;
      else if (offered) n.offered++;
      const g = byId ?? offered ?? same[0];
      if (regular) { n.regular[1]!++; if (g?.it.regular_price === regular) n.regular[0]!++; }
      if (now.until) { n.until[1]!++; if (g?.until === now.until) n.until[0]!++; }
      if (!byId) lines.push(`✗ ${name} ${ml}ml ${now.won}: ${offered ? "후보에 있음" : same.length ? "가격은 읽음, 술을 못 찾음" : "가격 못 읽음"}`);
    });
  }
  const truthPrices = new Set(readFileSync(TRUTH, "utf8").match(/\d{4,}/g));
  const extra = got.filter((g) => g.it.category !== "other" && !truthPrices.has(String(g.it.price)));
  lines.push(`정답에 없는 가격: ${extra.map((g) => `${g.it.name_ko} ${g.it.price}(${g.it.confidence})`).join(", ") || "없음"}`);
  lines.push(`\n가격 읽음 ${n.read}/${n.total} · 술까지 하나로 ${n.match} · 후보에 있음 ${n.offered} · 정상가 ${n.regular.join("/")} · 마감일 ${n.until.join("/")}`);
  writeFileSync(join(dir, "summary.md"), lines.join("\n"));
  console.log(`${lines.join("\n")}\n${dir}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
