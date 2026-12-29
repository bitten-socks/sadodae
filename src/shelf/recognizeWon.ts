// 국내 매장 사진 인식: 원화 가격표용 지시문과 출력 형식. 부르는 방법은 recognize.ts와 같다.
import type Anthropic from "@anthropic-ai/sdk";
import { readPhoto, type PhotoRead, type RecognizeInput } from "./recognize";
import type { WonItem } from "./won";

export interface WonResult {
  items: WonItem[];
  photo_note: string;
}

export function wonPrompt(brands: string[]): string {
  return `You read photos of liquor shelves taken in Korean shops (warehouse clubs, supermarkets, liquor stores). For every price tag that belongs to a whisky, sake or wine (sparkling included), report the drink's name and the price in Korean won. A separate program looks the name up in a database, so write down exactly which bottle it is and never guess a more specific product than what you can read.

Names:
- name_tag: the product name exactly as printed on the price tag, all lines joined by a space. Leave out item numbers, volume, unit price, promotion words and product descriptions. If there is no tag name, use the bottle label.
- name_ko: the bottle's name as Korean drinkers write it, brand first, age as "12년" (글렌고인 CS 배치8 → 글렌고인 캐스크 스트렝스 배치 8, 벤로막 21Y → 벤로막 21년, KIRKLAND SIGNATURE → 커클랜드 시그니처, JOHNNIE WALKER 블랙 → 조니워커 블랙 라벨). Keep everything that tells this bottle from another: brand, expression, age, vintage, cask, batch, edition. Use the brand spelling from the list below when the brand is there.
- name_en: the same bottle's English name as printed on the tag or bottle, or "".
- If the tag gives only a brand and age, and the bottle right above that tag is clearly readable, add the expression from the bottle. If you cannot see which expression it is, leave it out.
- age_years: the age statement only, null when there is none. Never a vintage, anniversary or batch number.
- volume_ml: only when printed on the tag or clearly on that bottle or its box ("1L" = 1000, "1.75L" = 1750), otherwise null.
- category: "other" for gin, vodka, brandy, cognac, liqueur, tequila, rum, soju, beer and so on, and for sets of miniatures. Do not report "other" drinks when photographing a shelf.

Prices (integers in won, no commas):
- price: what one customer pays for one bottle today. It is normally the largest number on the tag.
- Never report a unit price. "단가 / 100ml", "100ml당" and similar small numbers are not the price.
- A promotion tag may show three numbers, for example 69,900 / -10,000 / 59,900: the regular price, the discount, and the price today. Then price = 59900, regular_price = 69900, promo = true. Check that regular price minus discount equals the price. Never report the discount as a price.
- promo: true when the tag shows a sale (할인행사, 행사, SALE, 특가, 주간행사, a crossed-out or regular price), otherwise false. regular_price: only when it is printed, otherwise null.
- promo_end: the last day of the promotion with only the parts that are printed: "2026-12-27", "12-27" or "27" (21일~31일 → "31"). null when it is not printed.
- When a lower price needs a certain card, an app coupon, or buying two or more, report the price without that condition and mention the condition in note.
- Tags sit on the shelf edge. In warehouse clubs the tag often hangs above the stack it belongs to, in small shops it is under the bottle. The name printed on the tag decides which drink it is, not the bottle next to it.
- When one tag names two products at the same price, report one item for each.
- Skip tags that are cut off at the edge of the photo so that the name or the price is incomplete, and empty tags. Skip bottles that have no visible tag.

Confidence: "high" when you can read both the name and the price clearly, "medium" when one of them is partly obscured, "low" when you are guessing.

note: "" unless something about this item needs explaining; then a few words in Korean. photo_note: one short Korean sentence on anything that limits reading this photo (blur, glare, angle, tags out of frame), or "".

Report each product and price only once, even when it appears in two overlapping pieces.

Korean brand spellings:
${brands.join(", ")}`;
}

const int = { type: ["integer", "null"] };
const text = { type: "string" };
const ITEM = {
  name_tag: text,
  name_en: text,
  name_ko: text,
  category: { type: "string", enum: ["whisky", "sake", "wine", "other"] },
  age_years: int,
  volume_ml: int,
  price: int,
  regular_price: int,
  promo: { type: "boolean" },
  promo_end: { type: ["string", "null"] },
  confidence: { type: "string", enum: ["high", "medium", "low"] },
  note: text,
};
export const WON_SCHEMA = {
  type: "object",
  properties: {
    items: { type: "array", items: { type: "object", properties: ITEM, required: Object.keys(ITEM), additionalProperties: false } },
    photo_note: text,
  },
  required: ["items", "photo_note"],
  additionalProperties: false,
};

export const recognizeWon = (client: Anthropic, input: RecognizeInput): Promise<PhotoRead<WonResult>> => readPhoto<WonResult>(client, input, wonPrompt(input.brands), WON_SCHEMA);
