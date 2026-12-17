// 라쿠텐 이치바 상품검색 API (Rakuten Web Service, 공식 API) — 일본 측 기준 온라인가 (spec §8-①).
//
// 2026년 이전(移行) 뒤의 호출 방식 (2026-12-18 확인, 공식 문서는 503이라 엔드포인트 응답과 공개 자료로 확인):
// - https://openapi.rakuten.co.jp/ichibams/api/IchibaItem/Search/{버전}
// - applicationId(UUID)는 쿼리, accessKey는 헤더 "accessKey", 등록한 허용 사이트와 같은 Referer
// - 1초에 1회까지
// 응답 필드는 formatVersion=2 기준으로 읽되, 1(Items[].Item)도 받아들인다.
// 제품 이미지는 이용 규약(이미지 사용 조건)을 확인하기 전까지 가져오지 않는다.
import { BlockedError } from "./http";
import type { CatalogProductLite, Collector, RawOffer } from "./types";

const DEFAULT_VERSION = "20260701";
const HITS = 30;
/** 낱병이 아닌 상품을 검색 단계에서 뺀다. 매칭기도 세트를 거르지만 결과 30개를 아끼려고. */
const NG_KEYWORDS = ["セット", "飲み比べ", "ミニチュア", "空瓶", "空き瓶", "グラス付"];

interface RakutenItem {
  itemName?: string;
  itemPrice?: number | string;
  itemCode?: string;
  itemUrl?: string;
  shopName?: string;
  shopCode?: string;
  shopUrl?: string;
  availability?: number;
  taxFlag?: number; // 0 = 세금 포함
}

interface RakutenResponse {
  Items?: Array<RakutenItem | { Item?: RakutenItem; item?: RakutenItem }>;
  items?: Array<RakutenItem | { Item?: RakutenItem; item?: RakutenItem }>;
  errors?: { errorMessage?: string };
  error?: string;
  error_description?: string;
}

function unwrap(x: RakutenItem | { Item?: RakutenItem; item?: RakutenItem }): RakutenItem {
  if ("Item" in x && x.Item) return x.Item;
  if ("item" in x && x.item) return x.item;
  return x as RakutenItem;
}

/** 검색어: 일본어 이름. 용량·연수는 매칭기가 확인하므로 넣지 않는다(표기가 제각각이라 결과가 줄어든다). */
export function rakutenKeyword(p: CatalogProductLite): string {
  return p.nameJa.replace(/[・·]/g, " ").replace(/\s+/g, " ").trim();
}

export function parseRakuten(body: RakutenResponse): RawOffer[] {
  if (body.errors || body.error) {
    throw new Error(`라쿠텐 API 오류: ${body.errors?.errorMessage ?? body.error_description ?? body.error}`);
  }
  const list = body.Items ?? body.items;
  if (!Array.isArray(list)) throw new Error("라쿠텐 응답 구조가 바뀜: Items 없음");
  const offers: RawOffer[] = [];
  for (const raw of list) {
    const it = unwrap(raw);
    const price = Number(it.itemPrice);
    if (!it.itemCode || !it.itemName || !Number.isFinite(price)) continue;
    if (it.availability === 0) continue; // 판매 중이 아님
    offers.push({
      sku: it.itemCode,
      name: it.itemName,
      price,
      currency: "JPY",
      taxIncluded: it.taxFlag === undefined ? null : it.taxFlag === 0,
      url: it.itemUrl ?? null,
      imageUrl: null,
      store: it.shopCode ? { code: it.shopCode, name: it.shopName ?? it.shopCode, url: it.shopUrl ?? null } : null,
    });
  }
  return offers;
}

export function rakutenSearchUrl(env: Record<string, string | undefined>, keyword: string): string {
  const version = env.RAKUTEN_API_VERSION || DEFAULT_VERSION;
  const params = new URLSearchParams({
    applicationId: env.RAKUTEN_APPLICATION_ID ?? "",
    keyword,
    NGKeyword: NG_KEYWORDS.join(" "),
    hits: String(HITS),
    availability: "1",
    format: "json",
    formatVersion: "2",
  });
  return `https://openapi.rakuten.co.jp/ichibams/api/IchibaItem/Search/${version}?${params}`;
}

export const rakutenCollector: Collector = {
  sourceId: "rakuten_ichiba",
  minIntervalMs: 1100, // 1초 1회 제한
  async collect(ctx) {
    const { RAKUTEN_APPLICATION_ID, RAKUTEN_ACCESS_KEY, RAKUTEN_REFERER } = ctx.env;
    if (!RAKUTEN_APPLICATION_ID || !RAKUTEN_ACCESS_KEY) {
      throw new Error("RAKUTEN_APPLICATION_ID·RAKUTEN_ACCESS_KEY가 없습니다 (GitHub Secrets 등록 필요)");
    }
    const headers: Record<string, string> = { accessKey: RAKUTEN_ACCESS_KEY, accept: "application/json" };
    if (RAKUTEN_REFERER) headers.referer = RAKUTEN_REFERER;

    const all: RawOffer[] = [];
    let failures = 0;
    for (const p of ctx.products) {
      const keyword = rakutenKeyword(p);
      try {
        const res = await ctx.fetch(rakutenSearchUrl(ctx.env, keyword), { headers });
        const offers = parseRakuten((await res.json()) as RakutenResponse);
        all.push(...offers);
      } catch (err) {
        if (err instanceof BlockedError && err.status === 403) {
          throw new Error("라쿠텐 API 403: accessKey가 틀렸거나 Referer가 등록한 허용 사이트와 다릅니다");
        }
        if (err instanceof BlockedError) throw err; // 429 등: 그날은 멈춘다
        failures++;
        ctx.log.warn(`라쿠텐 #${p.catalogNo} ${keyword}: ${(err as Error).message}`);
        if (failures > 10) throw new Error(`라쿠텐 검색 실패가 10회를 넘음 (마지막: ${(err as Error).message})`);
      }
    }
    ctx.log.info(`라쿠텐: 검색 ${ctx.products.length}회, 상품 ${all.length}개`);
    return all;
  },
};
