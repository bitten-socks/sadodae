// 자동 등록한 술의 브랜드·표기를 AI로 채운다 (spec §9-2 4.5단계 A). 한 번에 처음 본 술만.
//   npm run enrich:names -- [--from list.json] [--out .shelf-eval/enriched.json]   AI에 묻고 파일로 저장 (DB는 읽기만)
//   npm run enrich:names -- --apply .shelf-eval/enriched.json [--dry-run]          파일 내용을 DB에 넣는다
// - 한국어 이름은 원래 표기와 비교해 같은 술일 때만 쓴다(src/catalog/enrich.ts). 외국어 이름은 확신이 높은 것만 쓴다
// - 사람이 직접 정한 이름은 data/name-fixes.json에 적는다
// - names_verified는 false로 둔다 (사람이 확인하지 않음)
// - 결과 파일에는 출처의 상품 목록이 들어 있어 저장소에 올리지 않는다 (.shelf-eval/은 git 제외)
import { readFileSync, writeFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";
import { config } from "dotenv";
import { and, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import catalogJson from "../data/catalog.json";
import nameFixes from "../data/name-fixes.json";
import { checkEnriched, type EnrichInput, type EnrichRow } from "../src/catalog/enrich";
import { products } from "../src/db/schema";
import { costUsd } from "../src/shelf/recognize";

config({ path: ".env.local" });

const MODEL = "claude-haiku-5-5" as const;
const BATCH = 30;
const PARALLEL = 8;
const MAX_USD = 0.25; // 승인받은 비용(100~200원)의 두 배쯤. 넘으면 멈춘다

const SUBS = ["japanese_whisky", "scotch", "bourbon", "sake", "champagne", "other"];
const SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          kind: { type: "string", enum: ["whisky", "sake", "wine", "other"] },
          subcategory: { type: "string", enum: SUBS },
          brand_ko: { type: "string" },
          brand_en: { type: "string" },
          name_ko: { type: "string" },
          name_en: { type: "string" },
          name_ja: { type: "string" },
          age_years: { type: ["integer", "null"] },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
        },
        required: ["id", "kind", "subcategory", "brand_ko", "brand_en", "name_ko", "name_en", "name_ja", "age_years", "confidence"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
} as const;

function systemPrompt(): string {
  const catalog = catalogJson as { nameKo: string; nameEn: string; nameJa: string }[];
  return `You clean up liquor product names from a Korean duty-free shop so travellers can find a bottle in a Korean alphabetical list and match it to the label on a Japanese shelf.

For every input line (id | category | shop's brand label | volume | product name) return one item with the same id.

- name_ko: the Korean name, starting with the brand printed largest on the bottle, in the spelling Korean drinkers use most. Keep every detail that tells this bottle from another (age, vintage, cask, batch or cask number, edition, limited release name); never drop or add numbers. Drop the volume, a leading "더"/"The", company names in front of the brand ("산토리 야마자키" → "야마자키"), and words like NEW. Write brands that are in Latin letters in Hangul (Balblair → 발블레어). Independent bottlers (고든앤맥패일, 시그나토리) stay in front as the brand.
- If the product name has no brand, take it from the brand label, unless that label is a distributor or shop (와인나라, 금양 …).
- Spell a brand the same way every time, and the way it is spelled in the reference list when it is there.
- brand_ko is the brand part at the start of name_ko. brand_en is the brand in English.
- name_en is the producer's English name. name_ja is the name as written on Japanese shop price tags (katakana or kanji). Use "" when you do not know it; do not invent a kanji name.
- kind: "other" for anything that is not whisky, sake or wine (umeshu, awamori, liqueur, flavoured spirit, shochu). Port and sparkling wine are wine.
- subcategory: japanese_whisky, scotch, bourbon (US bourbon only), sake, champagne (Champagne only), otherwise other.
- age_years: the age statement, not a vintage. null when there is none.
- confidence: "high" only if you are sure which bottle this is and how its name is written in all three languages.

Reference spellings (Korean | English | Japanese):
${catalog.map((c) => `${c.nameKo} | ${c.nameEn} | ${c.nameJa}`).join("\n")}`;
}

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  if (i < 0) return null;
  const v = process.argv[i + 1];
  if (!v || v.startsWith("--")) throw new Error(`${name} 뒤에 값이 필요합니다`);
  return v;
}

function openDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL이 없습니다");
  const client = postgres(url, { prepare: false, max: 1 });
  return { client, db: drizzle(client) };
}

async function ask(list: EnrichInput[]): Promise<EnrichRow[]> {
  const client = new Anthropic({ maxRetries: 2 });
  const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name, "ko")); // 같은 브랜드가 한 묶음에 들어가게
  const batches = Array.from({ length: Math.ceil(sorted.length / BATCH) }, (_, i) => sorted.slice(i * BATCH, (i + 1) * BATCH));
  const out: EnrichRow[] = [];
  let usd = 0;
  let next = 0;
  const system = [{ type: "text" as const, text: systemPrompt(), cache_control: { type: "ephemeral" as const } }];
  const worker = async () => {
    while (next < batches.length) {
      if (usd > MAX_USD) throw new Error(`비용이 $${usd.toFixed(3)}로 한도($${MAX_USD})를 넘어 멈춤`);
      const batch = batches[next++];
      const lines = batch.map((p) => `${p.id} | ${p.category} | ${p.brandLabel} | ${p.volumeMl}ml | ${p.name}`).join("\n");
      const msg = await client.messages.parse({
        model: MODEL,
        max_tokens: 16000,
        output_config: { effort: "medium", format: jsonSchemaOutputFormat(SCHEMA) },
        system,
        messages: [{ role: "user", content: lines }],
      });
      usd += costUsd(MODEL, msg.usage);
      const items = (msg.parsed_output as { items: EnrichRow[] } | null)?.items;
      if (!items) console.warn(`응답을 읽지 못한 묶음 (${msg.stop_reason}): ${batch[0].name} …`);
      else out.push(...items);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  console.log(`AI 응답 ${out.length}/${list.length}개, $${usd.toFixed(4)} (약 ${Math.round(usd * 1480)}원)`);
  return out;
}

async function main() {
  const applyFile = arg("--apply");
  if (applyFile) {
    const { inputs, rows } = JSON.parse(readFileSync(applyFile, "utf8")) as { inputs: EnrichInput[]; rows: EnrichRow[] };
    const updates = checkEnriched(inputs, rows, nameFixes).updates;
    if (process.argv.includes("--dry-run")) return console.log(`넣을 술 ${updates.length}종 (dry run)`);
    const { client, db } = openDb();
    try {
      const n = await db.transaction(async (tx) => {
        let count = 0;
        for (const { id, ...set } of updates) {
          // 사람이 확인한 이름은 덮어쓰지 않는다
          const done = await tx
            .update(products)
            .set({ ...set, updatedAt: new Date() })
            .where(and(eq(products.id, id), eq(products.origin, "auto"), eq(products.namesVerified, false)))
            .returning({ id: products.id });
          count += done.length;
        }
        return count;
      });
      console.log(`완료: ${n}종의 이름을 채움`);
    } finally {
      await client.end();
    }
    return;
  }

  const from = arg("--from");
  let inputs: EnrichInput[];
  if (from) inputs = JSON.parse(readFileSync(from, "utf8")) as EnrichInput[];
  else {
    const { client, db } = openDb();
    try {
      const rows = await db.select().from(products).where(and(eq(products.origin, "auto"), isNull(products.nameEn)));
      inputs = rows.map((p) => ({ id: p.id, category: p.category, brandLabel: p.brand, name: p.matchNames[0] ?? p.nameKo, volumeMl: p.volumeMl }));
    } finally {
      await client.end();
    }
  }
  if (inputs.length === 0) return console.log("이름을 채울 술이 없습니다");
  const rows = await ask(inputs);
  const out = arg("--out") ?? ".shelf-eval/enriched.json";
  writeFileSync(out, JSON.stringify({ inputs, rows }, null, 1));
  const r = checkEnriched(inputs, rows, nameFixes);
  console.log(`${out}: 채움 ${r.updates.length}종, 원래 표기 그대로 ${r.kept.length}종, 다른 주류 ${r.other.length}종, 응답 없음 ${r.missing.length}종`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
