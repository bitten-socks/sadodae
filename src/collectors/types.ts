// 수집기 공통 타입. 출처별 수집기(rakuten.ts, shilla.ts …)는 RawOffer 목록만 돌려주고,
// 제품 매칭과 저장은 pipeline.ts·save.ts가 맡는다.

export type Currency = "USD" | "JPY" | "KRW";

export interface RawStore {
  code: string; // 출처 안에서의 매장 코드 (라쿠텐 shopCode)
  name: string;
  url?: string | null;
}

/** 출처에서 받은 상품 하나. 아직 제품에 묶이지 않은 상태. */
export interface RawOffer {
  sku: string; // 출처의 상품 ID
  jan?: string | null;
  name: string; // 출처의 원래 표기
  price: number; // 판매가
  listPrice?: number | null; // 할인 전 가격
  memberPrice?: number | null; // 회원 혜택가 (적립금 등 조건부)
  currency: Currency;
  taxIncluded?: boolean | null;
  url?: string | null;
  imageUrl?: string | null;
  store?: RawStore | null; // 없으면 출처 몰 자체
  /** 출처가 알려 준 품목·용량. 목록에 없는 술을 새로 등록할 때 쓴다 (없으면 등록하지 않음) */
  category?: "whisky" | "sake" | "wine";
  volumeMl?: number | null;
  /** 출처의 브랜드관 이름. 판매사 묶음일 수 있어 매칭에는 쓰지 않는다 */
  brandLabel?: string | null;
}

export interface CollectLogger {
  info(msg: string): void;
  warn(msg: string): void;
}

/** 수집기가 검색어를 만들 때 쓰는 제품 정보 (DB products에서 읽는다). */
export interface CatalogProductLite {
  id: string;
  catalogNo: number;
  category: "whisky" | "sake" | "wine";
  brand: string;
  nameJa: string;
  nameEn: string;
  nameKo: string;
  volumeMl: number;
}

export interface CollectContext {
  products: CatalogProductLite[];
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  log: CollectLogger;
  env: Record<string, string | undefined>;
}

export interface Collector {
  sourceId: string;
  /** 요청 사이 최소 간격(ms). robots.txt Crawl-delay나 API 제한을 따른다. */
  minIntervalMs: number;
  collect(ctx: CollectContext): Promise<RawOffer[]>;
}
