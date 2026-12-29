// 매대 사진 인식 (spec §4-3): 사진 한 장에서 병·가격표의 글자와 가격을 읽는다. 어떤 술인지는 서버가 DB에서 찾는다(identify.ts).
// Claude API 비전 + 구조화 출력. 지시문은 매번 같으므로 system에 두고 캐시한다.
// 실측(scripts/shelf-eval.ts)과 촬영 API가 같이 쓴다.
import type Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";

export type ShelfModel = "claude-opus-5-5" | "claude-sonnet-5-5" | "claude-haiku-5-5";
export type Effort = "low" | "medium" | "high";

/** 가격표 하나에서 읽은 것 */
export interface ShelfItem {
  name_ja: string; // 가격표·라벨에 적힌 그대로
  name_en: string;
  name_ko: string; // 한국에서 부르는 이름
  category: "whisky" | "sake" | "wine" | "other";
  age_years: number | null;
  volume_ml: number | null; // 적혀 있을 때만
  price_tax_included: number | null;
  price_tax_excluded: number | null;
  confidence: "high" | "medium" | "low";
  note: string;
  /** alignTax가 채운다: 읽은 숫자가 세금 별도인지 포함인지 확실하지 않음 */
  tax_unsure?: boolean;
}

export interface ShelfResult {
  items: ShelfItem[];
  /** 사진에 보이는 가격표 수(대략). 화면에는 쓰지 않는다. 실측한 지시문을 그대로 두려고 남겼다 */
  tag_count: number;
  photo_note: string;
}

/** brands: 목록에 있는 한국어 브랜드 표기 (순서가 같아야 캐시가 듣는다) */
export function systemPrompt(brands: string[]): string {
  return `You read photos of liquor shelves taken in Japanese shops. For every price tag that belongs to a whisky, sake or wine (sparkling included), report the drink's name and the price. A separate program looks the name up in a database, so write down exactly which bottle it is and never guess a more specific product than what you can read.

Names:
- name_ja: the product name as printed on the tag (or on the bottle label if the tag has no name), in the script it is printed in. Keep everything that tells this bottle from another: brand, expression, age, vintage, cask, edition, anniversary or limited-release words. Leave out shop phrases (BOX IN, NO BOX, 箱付, 税込, 限定価格, おすすめ), volume and alcohol content.
- name_en: the same bottle's name in English as printed on the bottle, or the producer's usual English name. "" if you do not know it.
- name_ko: the same bottle's name as Korean drinkers write it, brand first, age as "12년" (マッカラン ダブルカスク 12年 → 맥캘란 12년 더블 캐스크). Use the brand spelling from the list below when the brand is there. "" if you do not know it.
- The three names must describe the same bottle with the same details. If the tag gives only a brand and age, and the bottle beside the tag is clearly readable, add the expression from the bottle to all three names. If you cannot see which expression it is, leave it out.
- age_years: the age statement only, null when there is none. Never put a vintage year, anniversary or batch number there.
- volume_ml: only when it is printed on the tag or bottle, otherwise null.
- category: "other" for gin, brandy, liqueur, umeshu, shochu, tequila, beer and so on. Do not report "other" drinks when photographing a shelf.

Price tags:
- Japanese law requires every tag to show the tax-included price, but many shops print the tax-excluded price as the big number and the tax-included price in small print next to or under it. Always look for both numbers and report each one you can read, as printed, as an integer number of yen without commas or symbols. Do not calculate one from the other.
- Labels that mean tax-excluded: 税抜, 税別, 本体価格, 本体, "+Tax", "+税", "tax-free", "Tax Excluded". Labels that mean tax-included: 税込, 税込み, 税込価格, "Tax Included", "tax-in". The label next to a number decides which field it goes in, not its size.
- At Don Quijote and many liquor shops the big number is tax-excluded (often followed by "+Tax" or 税抜) and the small number in brackets is tax-included.
- Check: the tax-included price is the tax-excluded price × 1.1, give or take a few yen. If your two numbers do not fit this, look again before answering.
- When you can read only one number and there is no label, put it in price_tax_excluded if the tag also shows a smaller unreadable number, otherwise in price_tax_included.
- Tags normally sit on the shelf edge under the bottle they belong to. The name printed on the tag decides which drink it is, not the bottle above it. When the tag has no readable name and the pairing with a bottle is uncertain, set confidence to "low".
- When a product has two prices (with and without box, or several editions), report one item per price.
- Sale stickers stuck on or next to the shelf tag (often yellow or red, often with the same barcode) are the current price: report the sticker price.
- Report the price on the shelf tag, not the price on a separate promotional sign (POP), unless the sign is the only price.

Confidence: "high" when you can read both the product name and the price clearly, "medium" when one of them is partly obscured, "low" when you are guessing.

note: "" unless something about this item needs explaining (pairing unclear, sticker over an old price); then a few words in Korean. photo_note: one short Korean sentence on anything that limits reading this photo (blur, glare, angle, tags out of frame), or "".

Report each product and price only once. tag_count is roughly how many different price tags are visible in the photo, of any product. Count a tag once even when it appears in two overlapping pieces.

Korean brand spellings:
${brands.join(", ")}`;
}

export const SHELF_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name_ja: { type: "string" },
          name_en: { type: "string" },
          name_ko: { type: "string" },
          category: { type: "string", enum: ["whisky", "sake", "wine", "other"] },
          age_years: { type: ["integer", "null"] },
          volume_ml: { type: ["integer", "null"] },
          price_tax_included: { type: ["integer", "null"] },
          price_tax_excluded: { type: ["integer", "null"] },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
          note: { type: "string" },
        },
        required: ["name_ja", "name_en", "name_ko", "category", "age_years", "volume_ml", "price_tax_included", "price_tax_excluded", "confidence", "note"],
        additionalProperties: false,
      },
    },
    tag_count: { type: "integer" },
    photo_note: { type: "string" },
  },
  required: ["items", "tag_count", "photo_note"],
  additionalProperties: false,
} as const;

/** 세금 포함가가 없고 별도가만 있으면 ×1.1(원 단위 버림)으로 채운다. 일본 소비세 10%. 0 이하는 못 읽은 가격으로 본다 */
export function taxIncludedYen(item: Pick<ShelfItem, "price_tax_included" | "price_tax_excluded">): number | null {
  const { price_tax_included: inc, price_tax_excluded: ex } = item;
  if (inc != null && inc > 0) return inc;
  if (ex != null && ex > 0) return Math.floor(ex * 1.1);
  return null;
}

/**
 * 한 매장의 가격표는 모양이 같다. 같은 사진에서 어떤 표는 큰 숫자를 "별도"로, 어떤 표는 "포함"으로 적었고
 * 두 숫자를 다 읽은 표가 하나도 없으면, 끝이 00인 "포함" 숫자는 작은 포함가를 놓친 별도가로 본다.
 * 단, 1.1로 나눠 100엔 단위로 떨어지는 값(14,300 = 13,000 × 1.1)은 진짜 포함가일 수 있어 그대로 둔다.
 * 어느 쪽이든 짐작이므로 사용자에게 확인을 받는다(tax_unsure).
 */
export function alignTax(items: ShelfItem[]): ShelfItem[] {
  const both = items.some((i) => i.price_tax_included != null && i.price_tax_excluded != null);
  const exOnly = items.some((i) => i.price_tax_included == null && i.price_tax_excluded != null);
  if (both || !exOnly) return items;
  return items.map((i) => {
    const inc = i.price_tax_included;
    if (i.price_tax_excluded != null || inc == null || inc <= 0 || inc % 100 !== 0) return i;
    if (inc % 110 === 0) return { ...i, tax_unsure: true };
    return { ...i, price_tax_included: null, price_tax_excluded: inc, tax_unsure: true };
  });
}

export interface RecognizeInput {
  model: ShelfModel;
  effort: Effort;
  /** JPEG base64. 여러 장이면 한 사진을 겹쳐 자른 조각들(label: "위 왼쪽" 등) */
  images: { data: string; label?: string }[];
  /** 한국어 브랜드 표기 (known.ts) */
  brands: string[];
  /** single = 병 1개와 그 가격표를 가까이 찍은 사진, shelf = 매대 전체(기본) */
  mode?: ShelfMode;
  /** 시간 제한 등으로 중간에 끊을 때 */
  signal?: AbortSignal;
}

export type ShelfMode = "single" | "shelf";

/** 서비스에서 쓰는 모델·effort (2026-12-22 실측: 단품 장당 약 1원·6초, 매대 약 7원·평균 27초·최대 52초, docs/shelf-eval-2026-12-21.md) */
export const SHELF_MODEL: ShelfModel = "claude-haiku-5-5";
export const SHELF_EFFORT: Effort = "medium";

const SINGLE_ASK =
  "이 사진은 사용자가 궁금한 술 한 병을 가까이 찍은 것입니다. 사진 가운데의 병 하나와 그 병의 가격표만 보고해 주세요(주변 병은 무시). 가격표가 안 보이면 병 라벨의 이름을 적고 가격은 null로 두세요. 위스키·사케·와인이 아니면 category를 other로 적어 주세요.";
const SHELF_ASK = "이 매대 사진에서 위스키·사케·와인의 이름과 가격을 모두 읽어 주세요.";

/** 병이 33개인 사진이 생각까지 13,600~16,000토큰을 넘게 쓴다 (2026-12-22 실측·미리보기) */
const MAX_TOKENS = 32_000;

export interface PhotoRead<T> {
  result: T | null;
  stopReason: string | null;
  servedBy: string;
  usage: Anthropic.Usage;
  ms: number;
}

export function userContent(images: RecognizeInput["images"], mode: ShelfMode = "shelf"): Anthropic.ContentBlockParam[] {
  if (images.length === 1) {
    return [
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: images[0]!.data } },
      { type: "text", text: mode === "single" ? SINGLE_ASK : SHELF_ASK },
    ];
  }
  const blocks: Anthropic.ContentBlockParam[] = [];
  images.forEach((img, i) => {
    blocks.push({ type: "text", text: `조각 ${i + 1}${img.label ? ` (${img.label})` : ""}:` });
    blocks.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: img.data } });
  });
  blocks.push({
    type: "text",
    text: `위 ${images.length}개 조각은 매대 사진 한 장을 서로 조금씩 겹치게 자른 것입니다. 조각 경계에 걸친 병과 가격표는 이웃 조각과 합쳐 보고, 겹치는 부분에 두 번 보이는 제품·가격은 한 번만 보고해 주세요. ${SHELF_ASK}`,
  });
  return blocks;
}

export async function recognizeShelf(client: Anthropic, input: RecognizeInput): Promise<PhotoRead<ShelfResult>> {
  const r = await readPhoto<ShelfResult>(client, input, systemPrompt(input.brands), SHELF_SCHEMA);
  return { ...r, result: r.result && { ...r.result, items: alignTax(r.result.items) } };
}

/** 사진을 보내고 형식에 맞는 답을 받는다. 일본(위)과 국내(recognizeWon.ts)는 지시문과 형식만 다르다 */
export async function readPhoto<T>(client: Anthropic, input: RecognizeInput, system: string, schema: object): Promise<PhotoRead<T>> {
  const started = Date.now();
  const message = await client.messages.create({
    model: input.model,
    max_tokens: MAX_TOKENS,
    output_config: { effort: input.effort, format: { type: "json_schema", schema: jsonSchemaOutputFormat(schema as typeof SHELF_SCHEMA).schema } },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [
      {
        role: "user",
        content: userContent(input.images, input.mode),
      },
    ],
  }, { signal: input.signal, timeout: 120_000 });
  // 답이 중간에 잘렸으면(max_tokens) 읽지 않는다. 비용은 그대로 돌려준다
  const text = message.content.find((b) => b.type === "text")?.text;
  const result = message.stop_reason === "end_turn" && text ? (JSON.parse(text) as T) : null;
  return {
    result,
    stopReason: message.stop_reason,
    servedBy: message.model,
    usage: message.usage,
    ms: Date.now() - started,
  };
}

/** 2026-12-21 기준 단가(USD / 100만 토큰). 캐시 쓰기는 입력의 1.25배(5분). Haiku 5.5 캐시 읽기는 문서 미확인이라 입력의 0.1배로 가정 */
export const PRICES: Record<ShelfModel, { input: number; output: number; cacheRead: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
};

export function costUsd(model: ShelfModel, u: Pick<Anthropic.Usage, "input_tokens" | "output_tokens" | "cache_creation_input_tokens" | "cache_read_input_tokens">): number {
  const p = PRICES[model];
  return (
    (u.input_tokens * p.input +
      (u.cache_creation_input_tokens ?? 0) * p.input * 1.25 +
      (u.cache_read_input_tokens ?? 0) * p.cacheRead +
      u.output_tokens * p.output) /
    1_000_000
  );
}
