// 하네다·나리타공항 면세점(JAPAN DUTY FREE 사전 주문) 주류 목록. 두 공항이 같은 사이트 구조를 쓴다.
// robots.txt는 /staff/만 막고, 회원 규약에 자동 수집 조항 없음 (docs/sources-terms.md). 하루 1회, 5초 간격.
import { extractVolumeMl } from "../catalog/normalize";
import { textOf, yenOf } from "./html";
import type { Collector, RawOffer } from "./types";

const ORIGIN = "https://duty-free-japan.jp";
const LIQUOR = "041";
const PAGE_SIZE = 100;
const MAX_PAGES = 10;

export interface JdfPage {
  tiles: number;
  total: number | null;
  offers: RawOffer[];
}

export function parseJdfPage(html: string): JdfPage {
  const total = html.match(/全([\d,]+)件/)?.[1];
  const list = html.split('id="js_listProduct"')[1] ?? "";
  const blocks = list.split('class="productItem_link"').slice(1);
  const offers: RawOffer[] = [];
  for (const b of blocks) {
    const field = (c: string) => textOf(b.match(new RegExp(`<p class="${c}"[^>]*>([\\s\\S]*?)</p>`))?.[1]);
    const sku = field("goods_id");
    const name = field("goods_name").normalize("NFKC");
    const priceText = field("goods_price");
    if (!sku || !name || !priceText) continue;
    const price = yenOf(priceText);
    if (price == null) throw new Error(`하네다·나리타 가격 표기가 바뀜: ${sku} "${priceText}"`);
    const detail = field("goods_detail").normalize("NFKC");
    // "通常免税価格¥87,450 ⇒ キャンペーン価格¥43,725": 정가와 행사가
    const regular = detail.match(/通常免税価格\s*[¥￥]\s*([\d,]+)/)?.[1];
    const listPrice = regular ? Number(regular.replace(/,/g, "")) : null;
    const href = b.match(/href="([^"]+goodsDetail\.aspx[^"]*)"/)?.[1];
    offers.push({
      sku,
      name,
      price,
      listPrice: listPrice != null && listPrice > price ? listPrice : null,
      currency: "JPY",
      taxIncluded: false, // 면세가
      url: href ? new URL(href, ORIGIN).href : null,
      volumeMl: extractVolumeMl(name) ?? extractVolumeMl(detail),
    });
  }
  return { tiles: blocks.length, total: total ? Number(total.replace(/,/g, "")) : null, offers };
}

function jdfCollector(sourceId: string, airport: "haneda" | "narita", label: string): Collector {
  return {
    sourceId,
    minIntervalMs: 5000,
    async collect(ctx) {
      const all: RawOffer[] = [];
      let seen = 0;
      let total = Infinity;
      for (let page = 1; page <= MAX_PAGES && seen < total; page++) {
        const res = await ctx.fetch(`${ORIGIN}/${airport}/jp/goodsList.aspx?catCd=${LIQUOR}&itemCD=${page > 1 ? `&page=${page}` : ""}`);
        const p = parseJdfPage(await res.text());
        if (p.total != null) total = p.total;
        if (p.tiles === 0) break;
        seen += p.tiles;
        all.push(...p.offers);
        ctx.log.info(`${label} 주류 ${seen}/${total} (${PAGE_SIZE}개씩)`);
      }
      if (seen !== total) throw new Error(`${label}: 전체 ${total}개 중 ${seen}개만 읽음`);
      return all;
    },
  };
}

export const hanedaCollector = jdfCollector("hnd_dfs", "haneda", "하네다");
export const naritaCollector = jdfCollector("nrt_dfs", "narita", "나리타");
