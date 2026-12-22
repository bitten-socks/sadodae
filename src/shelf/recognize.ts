// 매대 사진 인식 (spec §4-3): 사진 한 장에서 인기 100종의 병과 가격표를 읽는다.
// Claude API 비전 + 구조화 출력. 카탈로그 목록은 매번 같으므로 system에 두고 캐시한다.
// 4단계 실측(scripts/shelf-eval.ts)과 나중의 촬영 API가 같이 쓴다.
import type Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";
import type { CatalogEntry } from "../catalog/aliases";

export type ShelfModel = "claude-opus-5-5" | "claude-sonnet-5-5" | "claude-haiku-5-5";
export type Effort = "low" | "medium" | "high";

export interface ShelfItem {
  product_id: string;
  label_text: string;
  price_tax_included: number | null;
  price_tax_excluded: number | null;
  box: "with_box" | "no_box" | "unknown";
  confidence: "high" | "medium" | "low";
  note: string;
}

export interface ShelfResult {
  items: ShelfItem[];
  /** 사진에 보이는 가격표 수(카탈로그 밖 포함, 대략). 이름·가격은 받지 않는다 */
  tag_count: number;
  photo_note: string;
}

/** 카탈로그를 한 줄씩: id | 일본어 | 영어 | 별칭 | 용량. 순서가 바뀌면 캐시가 깨지므로 번호 순 고정 */
export function catalogLines(catalog: CatalogEntry[]): string {
  return [...catalog]
    .sort((a, b) => a.no - b.no)
    .map((p) => {
      const aliases = p.aliases.filter((a) => !/[가-힣]/.test(a)); // 한국어 별칭은 매대에 없다
      const parts = [p.id, p.nameJa, p.nameEn, aliases.join(" / "), `${p.volumeMl}ml`];
      if (p.excludes.length) parts.push(`(다른 제품: ${p.excludes.join(", ")})`);
      return parts.join(" | ");
    })
    .join("\n");
}

export function systemPrompt(catalog: CatalogEntry[]): string {
  return `You read photos of liquor shelves taken in Japanese shops and report which of the products in the catalog below are on the shelf and what their price tags say.

Only report products from this catalog. Ignore every other bottle. A product matches only when the name, age statement and volume match; limited editions, cask finishes, gift sets and different volumes of the same brand are different products unless the catalog line covers them. If you cannot tell the volume, assume the standard bottle on a Japanese shelf (700ml whisky, 720ml sake, 750ml wine) and say so in note.

Price tags:
- Japanese law requires every tag to show the tax-included price, but many shops print the tax-excluded price as the big number and the tax-included price in small print next to or under it. Always look for both numbers and report each one you can read, as printed, as an integer number of yen without commas or symbols. Do not calculate one from the other.
- Labels that mean tax-excluded: 税抜, 税別, 本体価格, 本体, "+Tax", "+税", "tax-free", "Tax Excluded". Labels that mean tax-included: 税込, 税込み, 税込価格, "Tax Included", "tax-in". The label next to a number decides which field it goes in, not its size.
- At Don Quijote and many liquor shops the big number is tax-excluded (often followed by "+Tax" or 税抜) and the small number in brackets is tax-included.
- Check: the tax-included price is the tax-excluded price × 1.1, give or take a few yen. If your two numbers do not fit this, look again before answering and explain in note.
- When you can read only one number and there is no label, put it in price_tax_excluded if the tag also shows a smaller unreadable number, otherwise in price_tax_included, and say so in note.
- Tags normally sit on the shelf edge under the bottle they belong to. When the pairing between a bottle and a tag is uncertain (tag far away, several bottles above one tag), set confidence to "low".
- When a product has two prices (with and without box, or several editions), report one item per price and explain in note.
- Sale stickers stuck on or next to the shelf tag (often yellow or red, often with the same barcode) are the current price: report the sticker price and mention the original tag price in note.
- Report the price on the shelf tag. If a separate promotional sign (POP) shows a different price for the same product, mention the POP price in note.

Confidence: "high" when you can read both the product name and the price clearly, "medium" when one of them is partly obscured, "low" when you are guessing.

Write note and photo_note in Korean, briefly. photo_note describes anything that limits reading this photo (blur, glare, angle, tags out of frame). Report each product and price only once.

tag_count is roughly how many different price tags are visible in the photo, including tags of products that are not in the catalog. Count a tag once even when it appears in two overlapping pieces. Give only the number; do not describe products outside the catalog.

Catalog (id | Japanese name | English name | aliases | volume):
${catalogLines(catalog)}`;
}

export function shelfSchema(productIds: string[]) {
  return {
    type: "object",
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            product_id: { type: "string", enum: productIds },
            label_text: { type: "string", description: "tag or label text as read" },
            price_tax_included: { type: ["integer", "null"] },
            price_tax_excluded: { type: ["integer", "null"] },
            box: { type: "string", enum: ["with_box", "no_box", "unknown"] },
            confidence: { type: "string", enum: ["high", "medium", "low"] },
            note: { type: "string" },
          },
          required: ["product_id", "label_text", "price_tax_included", "price_tax_excluded", "box", "confidence", "note"],
          additionalProperties: false,
        },
      },
      tag_count: { type: "integer" },
      photo_note: { type: "string" },
    },
    required: ["items", "tag_count", "photo_note"],
    additionalProperties: false,
  } as const;
}

/** 세금 포함가가 없고 별도가만 있으면 ×1.1(원 단위 버림)으로 채운다. 일본 소비세 10%. 0 이하는 못 읽은 가격으로 본다 */
export function taxIncludedYen(item: Pick<ShelfItem, "price_tax_included" | "price_tax_excluded">): number | null {
  const { price_tax_included: inc, price_tax_excluded: ex } = item;
  if (inc != null && inc > 0) return inc;
  if (ex != null && ex > 0) return Math.floor(ex * 1.1);
  return null;
}

export interface RecognizeInput {
  model: ShelfModel;
  effort: Effort;
  /** JPEG base64. 여러 장이면 한 사진을 겹쳐 자른 조각들(label: "위 왼쪽" 등) */
  images: { data: string; label?: string }[];
  catalog: CatalogEntry[];
  /** single = 병 1개와 그 가격표를 가까이 찍은 사진, shelf = 매대 전체(기본) */
  mode?: ShelfMode;
  /** 시간 제한 등으로 중간에 끊을 때 */
  signal?: AbortSignal;
}

export type ShelfMode = "single" | "shelf";

/** 서비스에서 쓰는 모델·effort (2026-12-21 실측: 단품 장당 약 1원·5초, 매대 분할 약 4원·15초, docs/shelf-eval-2026-12-21.md) */
export const SHELF_MODEL: ShelfModel = "claude-haiku-5-5";
export const SHELF_EFFORT: Effort = "medium";

const SINGLE_ASK =
  "이 사진은 사용자가 궁금한 술 한 병을 가까이 찍은 것입니다. 사진 가운데의 병 하나와 그 병의 가격표만 보고해 주세요(주변 병은 무시). 가격표가 안 보이면 가격은 null로, 카탈로그에 없는 술이면 items를 비워 주세요.";

export interface RecognizeOutput {
  result: ShelfResult | null;
  stopReason: string | null;
  servedBy: string;
  usage: Anthropic.Usage;
  ms: number;
}

export function userContent(images: RecognizeInput["images"], mode: ShelfMode = "shelf"): Anthropic.ContentBlockParam[] {
  if (images.length === 1) {
    return [
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: images[0]!.data } },
      { type: "text", text: mode === "single" ? SINGLE_ASK : "이 매대 사진에서 카탈로그 제품과 가격을 읽어 주세요." },
    ];
  }
  const blocks: Anthropic.ContentBlockParam[] = [];
  images.forEach((img, i) => {
    blocks.push({ type: "text", text: `조각 ${i + 1}${img.label ? ` (${img.label})` : ""}:` });
    blocks.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: img.data } });
  });
  blocks.push({
    type: "text",
    text: `위 ${images.length}개 조각은 매대 사진 한 장을 서로 조금씩 겹치게 자른 것입니다. 조각 경계에 걸친 병과 가격표는 이웃 조각과 합쳐 보고, 겹치는 부분에 두 번 보이는 제품·가격은 한 번만 보고해 주세요. 이 매대 사진에서 카탈로그 제품과 가격을 읽어 주세요.`,
  });
  return blocks;
}

export async function recognizeShelf(client: Anthropic, input: RecognizeInput): Promise<RecognizeOutput> {
  const started = Date.now();
  const ids = [...input.catalog].sort((a, b) => a.no - b.no).map((p) => p.id);
  const message = await client.messages.parse({
    model: input.model,
    max_tokens: 16000,
    output_config: { effort: input.effort, format: jsonSchemaOutputFormat(shelfSchema(ids)) },
    system: [{ type: "text", text: systemPrompt(input.catalog), cache_control: { type: "ephemeral" } }],
    messages: [
      {
        role: "user",
        content: userContent(input.images, input.mode),
      },
    ],
  }, { signal: input.signal });
  return {
    result: message.stop_reason === "refusal" ? null : ((message.parsed_output as ShelfResult | null) ?? null),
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
