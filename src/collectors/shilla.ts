// 신라인터넷면세점 주류 카테고리 목록 (위스키·와인·사케).
// robots.txt: User-agent * 허용, Crawl-delay 5 → 요청 간격 5초. 하루 1회, 카테고리당 160개씩 몇 쪽.
// 사이트 화면이 쓰는 목록 API(/ajaxProducts)를 비회원으로 부른다.
// 가격: 비회원 현금가(guestPrice, USD)를 판매가로, 화면에 크게 보이는 적립금 사용가(mileageDcPrice)는 member_price로.
import type { Collector, RawOffer } from "./types";

const BASE = "https://www.shilladfs.com/estore/kr/ko";
const PAGE_SIZE = 160;
const MAX_PAGES = 20; // 구조가 바뀌어 끝없이 넘기는 일을 막는다

export const SHILLA_CATEGORIES = [
  { code: "1230", name: "위스키", category: "whisky" },
  { code: "1240", name: "와인", category: "wine" },
  { code: "1272", name: "사케", category: "sake" },
] as const;

interface ShillaProduct {
  code?: string;
  skuNo?: string;
  name?: string;
  productNameForDisp?: string;
  brandName?: string;
  setProductYn?: boolean;
  productCapacity?: number | null; // ml
  userPrice?: {
    salePrice?: number | null;
    guestPrice?: number | null;
    discountPrice?: number | null;
    mileageDcPrice?: number | null;
  } | null;
  galleryImages?: Array<Record<string, { url?: string }>>;
}

interface ShillaPage {
  pagination?: { numberOfPages?: number; totalNumberOfResults?: number };
  results?: ShillaProduct[];
}

function requestBody(categoryCode: string, page: number): string {
  const json = {
    category: "",
    sort: "topSelling",
    size: String(PAGE_SIZE),
    page,
    text: "",
    within: "",
    query: `allCategories:${categoryCode}`,
    pagination: "",
    condition: {
      brand: [],
      mlRange: [],
      discountRate: "0",
      giftYnOption: false,
      isExpiringSoon: false,
      isShillaOnlyProduct: false,
      fastShopYnOption: false,
      fiveHourShopYnOption: false,
      parallelImportationOption: false,
      isNewProductOption: false,
      isLimitedQuantity: false,
    },
  };
  return new URLSearchParams({ json: JSON.stringify(json) }).toString();
}

/** 목록 API 응답 한 쪽 → RawOffer. 가격·ID가 없는 상품은 건너뛴다. */
export function parseShillaPage(page: ShillaPage, category?: RawOffer["category"]): RawOffer[] {
  if (!page || !Array.isArray(page.results)) throw new Error("신라 응답 구조가 바뀜: results 없음");
  const offers: RawOffer[] = [];
  for (const p of page.results) {
    const sku = p.code ?? p.skuNo;
    const name = p.productNameForDisp ?? p.name;
    const price = p.userPrice?.guestPrice ?? p.userPrice?.discountPrice ?? null;
    if (!sku || !name || price == null) continue;
    if (p.setProductYn) continue;
    const sale = p.userPrice?.salePrice ?? null;
    const mileage = p.userPrice?.mileageDcPrice ?? null;
    const image = p.galleryImages?.[0]?.["320X"]?.url ?? p.galleryImages?.[0]?.["0X"]?.url ?? null;
    offers.push({
      sku: String(sku),
      name, // 브랜드관 이름(brandName)은 붙이지 않는다. 판매사 묶음이라 다른 브랜드가 섞인다(아벨라워 ← "발렌타인")
      price: Number(price),
      listPrice: sale != null && Number(sale) > Number(price) ? Number(sale) : null,
      // 화면에 크게 보이는 적립금 사용가. 적립금이 있어야 하므로 판매가로 쓰지 않고 따로 남긴다
      memberPrice: mileage != null && Number(mileage) < Number(price) ? Math.round(Number(mileage) * 100) / 100 : null,
      currency: "USD",
      taxIncluded: null, // 면세가
      url: `${BASE}/p/${p.code ?? sku}`,
      imageUrl: image,
      category,
      brandLabel: p.brandName ?? null,
      volumeMl: p.productCapacity && p.productCapacity > 0 ? Number(p.productCapacity) : null,
    });
  }
  return offers;
}

export const shillaCollector: Collector = {
  sourceId: "shilla_dfs",
  minIntervalMs: 5000,
  async collect(ctx) {
    const all: RawOffer[] = [];
    for (const cat of SHILLA_CATEGORIES) {
      let pages = 1;
      for (let page = 0; page < pages && page < MAX_PAGES; page++) {
        const res = await ctx.fetch(`${BASE}/ajaxProducts`, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded; charset=UTF-8", accept: "application/json" },
          body: requestBody(cat.code, page),
        });
        const data = (await res.json()) as ShillaPage;
        const offers = parseShillaPage(data, cat.category);
        all.push(...offers);
        pages = data.pagination?.numberOfPages ?? 1;
        ctx.log.info(`신라 ${cat.name} ${page + 1}/${pages}쪽: ${offers.length}개`);
      }
    }
    return all;
  },
};
