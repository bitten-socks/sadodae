// 간사이공항 면세점(KIX DUTY FREE) 주류 목록. 사이트의 "LOAD MORE"가 쓰는 주소를 같은 크기(24개)로 부른다.
// robots.txt 없음(404), 약관에 자동 수집을 막는 조항 없음 (docs/sources-terms.md). 하루 1회, 5초 간격.
import { extractVolumeMl } from "../catalog/normalize";
import { textOf, yenOf } from "./html";
import type { Collector, RawOffer } from "./types";

const ORIGIN = "https://www.kixdutyfree.jp";
const GRID = `${ORIGIN}/on/demandware.store/Sites-KixDutyFree-Site/en_US/Search-UpdateGrid`;
const PAGE_SIZE = 24;
const MAX_PAGES = 30; // 구조가 바뀌어 끝없이 넘기는 일을 막는다

export const KIX_CATEGORIES = [
  { id: "whisky-foreignmade", name: "수입 위스키", category: "whisky" },
  { id: "whisky-madeinjapan", name: "일본 위스키", category: "whisky" },
  { id: "champagne-wine", name: "와인·샴페인", category: "wine" },
  { id: "japanesesake-brand-by", name: "사케", category: "sake" },
] as const;

export interface KixPage {
  /** 이 쪽에 있는 상품 칸 수 (가격이 없어 뺀 것 포함) */
  tiles: number;
  /** "Showing 24 of 211 items"의 전체 수. 안 적혀 있으면 null */
  total: number | null;
  offers: RawOffer[];
}

export function parseKixPage(html: string, category?: RawOffer["category"]): KixPage {
  const blocks = html.split('<div class="product" data-pid="').slice(1);
  const offers: RawOffer[] = [];
  for (const b of blocks) {
    const sku = b.match(/^(\d+)"/)?.[1];
    const name = textOf(b.match(/<h3>([\s\S]*?)<\/h3>/)?.[1]);
    const href = b.match(/class="link tile-name-link" href="([^"]+)"/)?.[1];
    // 가격이 둘 이상이거나(할인 표시) 글자가 다르면 아는 구조가 아니다
    const values = [...b.matchAll(/class="value" content="[^"]*">([\s\S]*?)<\/span>/g)].map((m) => yenOf(textOf(m[1])));
    if (!sku || !name || values.length === 0) continue;
    if (values.some((v) => v == null)) throw new Error(`간사이 가격 표기가 바뀜: ${sku}`);
    const all = values as number[];
    const price = Math.min(...all);
    const list = Math.max(...all);
    offers.push({
      sku,
      name,
      price,
      listPrice: list > price ? list : null,
      currency: "JPY",
      taxIncluded: false, // 면세가
      url: href ? new URL(href, ORIGIN).href : null,
      category,
      volumeMl: extractVolumeMl(name),
    });
  }
  const total = html.match(/Showing\s+\d+\s+of\s+([\d,]+)\s+items/)?.[1];
  return { tiles: blocks.length, total: total ? Number(total.replace(/,/g, "")) : null, offers };
}

export const kixCollector: Collector = {
  sourceId: "kix_dfs",
  minIntervalMs: 5000,
  async collect(ctx) {
    const all: RawOffer[] = [];
    for (const cat of KIX_CATEGORIES) {
      let seen = 0;
      let total = Infinity;
      for (let page = 0; page < MAX_PAGES && seen < total; page++) {
        const res = await ctx.fetch(`${GRID}?cgid=${cat.id}&start=${seen}&sz=${PAGE_SIZE}`);
        const p = parseKixPage(await res.text(), cat.category);
        if (p.total != null) total = p.total;
        if (p.tiles === 0) break;
        seen += p.tiles;
        all.push(...p.offers);
        ctx.log.info(`간사이 ${cat.name} ${seen}/${total}`);
      }
      if (seen !== total) throw new Error(`간사이 ${cat.name}: 전체 ${total}개 중 ${seen}개만 읽음`);
    }
    return all;
  },
};
