// 직접 조사 가격 CSV (data/manual-prices/*.csv) 읽기.
// 일본 체인(빅카메라·요도바시·야마야)은 해외에서 접속이 막혀 자동 수집하지 않는다 → 매장·온라인몰에서 본 가격을 손으로 적는다.
//
// 열: date,product_id,store_code,store_name,city,price,currency,tax_included,url,note
//   date          확인한 날짜 (YYYY-MM-DD)
//   product_id    제품 id. 목록에 없는 술은 "new|품목|이름|용량" (예: new|위스키|아란 10년|700)
//                 비슷한 술이 있다고 멈췄는데 정말 다른 술이면 new 대신 "new!"로 적는다
//   store_code    매장 코드 (예: biccamera-tenjin). 같은 매장은 늘 같은 코드
//   city          fukuoka / osaka / tokyo / 빈칸(온라인)
//   tax_included  true / false / 빈칸
//   price가 빈 줄은 아직 조사하지 않은 줄로 보고 건너뛴다 (체크리스트를 그대로 넣을 수 있게)

export interface ManualRow {
  date: string;
  productId: string; // 새 술이면 "" (newProduct를 보고 import-manual이 정한다)
  newProduct?: { category: "whisky" | "sake" | "wine"; nameKo: string; volumeMl: number; force?: true };
  storeCode: string;
  storeName: string;
  city: "fukuoka" | "osaka" | "tokyo" | null;
  price: number;
  currency: "JPY" | "KRW" | "USD";
  taxIncluded: boolean | null;
  url: string | null;
  note: string | null;
  // 국내 조사 양식(koreaSheet.ts)에서만 채운다. storeCode가 ""이면 매장 모름
  chain?: string | null;
  region?: string | null;
  promo?: boolean;
  promoUntil?: string | null; // 행사 마지막 날
}

export const MANUAL_HEADER = "date,product_id,store_code,store_name,city,price,currency,tax_included,url,note";

/** 따옴표("…")로 감싼 칸의 쉼표·따옴표("")를 처리하는 작은 CSV 줄 분리기. */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

const CATEGORY_WORDS: Record<string, "whisky" | "sake" | "wine"> = {
  위스키: "whisky",
  whisky: "whisky",
  사케: "sake",
  sake: "sake",
  와인: "wine",
  wine: "wine",
};

/** "new|위스키|아란 10년|700" → 새 술. new로 시작하지 않으면 null, 형식이 틀리면 오류 문구. */
export function parseNewProduct(value: string): ManualRow["newProduct"] | string | null {
  const parts = value.split("|").map((s) => s.trim());
  const head = parts[0]?.toLowerCase();
  if (head !== "new" && head !== "new!") return null;
  const [, cat, nameKo, vol] = parts;
  const category = CATEGORY_WORDS[cat ?? ""];
  const volumeMl = Number((vol ?? "").replace(/\s*ml$/i, ""));
  if (parts.length !== 4 || !category || !nameKo || !Number.isInteger(volumeMl) || volumeMl <= 0) {
    return `새 술 형식 ${value} (예: new|위스키|아란 10년|700)`;
  }
  return { category, nameKo, volumeMl, ...(head === "new!" ? { force: true as const } : {}) };
}

export function parseManualCsv(text: string, productIds: Set<string>): { rows: ManualRow[]; errors: string[] } {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const rows: ManualRow[] = [];
  const errors: string[] = [];
  // 엑셀 조사표는 10열 뒤에 참고 열(한국어명 등)을 붙여 둔다. 앞 10열만 맞으면 받는다
  if (splitCsvLine(lines[0] ?? "").slice(0, 10).join(",") !== MANUAL_HEADER) {
    return { rows, errors: [`첫 줄이 "${MANUAL_HEADER}"가 아닙니다`] };
  }
  lines.slice(1).forEach((line, idx) => {
    if (!line.trim() || line.startsWith("#")) return;
    const n = idx + 2;
    const [date, productId, storeCode, storeName, city, price, currency, tax, url, note] = splitCsvLine(line);
    if (!price) return; // 아직 조사하지 않은 줄
    const err = (msg: string) => errors.push(`${n}행: ${msg}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) return err(`날짜 형식 ${date}`);
    const fresh = parseNewProduct(productId ?? "");
    if (typeof fresh === "string") return err(fresh);
    if (!fresh && !productIds.has(productId)) return err(`카탈로그에 없는 제품 ${productId}`);
    if (!storeCode || !storeName) return err("매장 코드·이름이 비었음");
    if (city && !["fukuoka", "osaka", "tokyo"].includes(city)) return err(`도시 ${city}`);
    const p = Number(price);
    if (!(p > 0)) return err(`가격 ${price}`);
    if (!["JPY", "KRW", "USD"].includes(currency)) return err(`통화 ${currency}`);
    if (tax && !["true", "false"].includes(tax)) return err(`tax_included ${tax}`);
    rows.push({
      date,
      productId: fresh ? "" : productId,
      ...(fresh ? { newProduct: fresh } : {}),
      storeCode,
      storeName,
      city: (city || null) as ManualRow["city"],
      price: p,
      currency: currency as ManualRow["currency"],
      taxIncluded: tax ? tax === "true" : null,
      url: url || null,
      note: note || null,
    });
  });
  return { rows, errors };
}
