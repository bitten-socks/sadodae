// 국내 판매가 조사 양식 (spec §8-⑪). 술이 줄, 매장이 칸인 표. `npm run survey:korea`로 만들고 import:manual이 읽는다.
//
//   조사 날짜,2026-12-26
//   product_id,술 이름,용량,면세점가(참고),이마트,트레이더스,이마트 성수점,한강주류(서울 마포)
//   balvenie-12-doublewood-700,발베니 12년 더블우드,700,,119000,99800 행사,,
//
// 빈 칸은 건너뛴다. 행사가는 숫자 뒤에 "행사"를 붙인다. 가격표에 정상가도 있으면 "117900 행사 (정가 146900)" — 둘 다 넣는다. 행사 마지막 날은 끝에 "~1/3" 또는 "~2027-01-03". 매장 칸은 제목을 고치거나 오른쪽에 더하면 된다.
import { storeRow, parseStoreHeader } from "../korea/stores";
import { parseNewProduct, splitCsvLine, type ManualRow } from "./manual";

export const KOREA_DATE_LABEL = "조사 날짜";
export const KOREA_FIXED = ["product_id", "술 이름", "용량", "면세점가(참고)"];

/** 엑셀에서 "CSV(쉼표로 분리)"로 저장하면 UTF-8이 아니라 한글 윈도 인코딩이 된다. 둘 다 읽는다 */
export function decodeCsv(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("euc-kr").decode(bytes);
  }
}

export const isKoreaSheet = (text: string) => text.replace(/^\uFEFF/, "").trimStart().startsWith(KOREA_DATE_LABEL);

const realDate = (d: string) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);

/** 행사 마지막 날. 연도가 없으면 조사 날짜 뒤에 처음 오는 그 날짜. 없는 날짜이거나 조사 날짜보다 앞이면 null */
function promoEnd(y: string | undefined, m: string, d: string, surveyedOn: string): string | null {
  const at = (year: number) => `${year}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const year = Number(surveyedOn.slice(0, 4));
  const end = y ? at(Number(y)) : at(year) >= surveyedOn ? at(year) : at(year + 1);
  return realDate(end) && end >= surveyedOn ? end : null;
}

/** "79,800", "79800원", "79800 행사", "79800 행사 (정가 99800) ~1/3" → 가격. 읽을 수 없으면 null */
export function parseWonCell(cell: string, surveyedOn: string): { won: number; promo: boolean; regular?: number; until?: string } | null {
  const num = String.raw`(\d{1,3}(?:,\d{3})+|\d+)\s*원?`;
  const m = new RegExp(String.raw`^₩?\s*${num}\s*(?:(행사)\s*(?:\(\s*정가\s*${num}\s*\))?\s*(?:~\s*(?:(\d{4})[-./])?(\d{1,2})[-./](\d{1,2}))?)?$`).exec(cell.normalize("NFKC").trim());
  if (!m) return null;
  const won = Number(m[1].replaceAll(",", ""));
  const regular = m[3] ? Number(m[3].replaceAll(",", "")) : null;
  // 천 원 미만이나 1억 원 이상은 자릿수를 잘못 적은 것으로 본다. 정가는 행사가보다 비싸야 한다
  if (won < 1000 || won >= 100_000_000 || (regular != null && (regular <= won || regular >= 100_000_000))) return null;
  const until = m[5] ? promoEnd(m[4], m[5], m[6], surveyedOn) : undefined;
  if (until === null) return null;
  return { won, promo: Boolean(m[2]), ...(regular != null ? { regular } : {}), ...(until ? { until } : {}) };
}

export function parseKoreaSheet(text: string, productIds: Set<string>, today: string): { rows: ManualRow[]; errors: string[] } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const rows: ManualRow[] = [];
  const errors: string[] = [];
  const first = lines.findIndex((l) => l.trim());
  const dm = /^(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})\.?$/.exec(splitCsvLine(lines[first] ?? "")[1] ?? "");
  const date = dm ? `${dm[1]}-${dm[2].padStart(2, "0")}-${dm[3].padStart(2, "0")}` : "";
  if (!date || !realDate(date)) return { rows, errors: [`첫 줄에 조사 날짜를 적으세요 (예: ${KOREA_DATE_LABEL},2026-12-26)`] };
  if (date > today) return { rows, errors: [`조사 날짜 ${date}가 오늘(${today})보다 뒤입니다`] };

  const headAt = lines.findIndex((l) => splitCsvLine(l)[0] === "product_id");
  const head = splitCsvLine(lines[headAt] ?? "");
  if (KOREA_FIXED.some((h, i) => head[i] !== h)) return { rows, errors: [`앞 네 칸의 제목은 "${KOREA_FIXED.join(",")}" 그대로 두세요`] };
  const columns = head.map((h, i) => ({ h, i })).filter(({ h, i }) => i >= KOREA_FIXED.length && h);
  const storeAt = new Map<number, ReturnType<typeof storeRow> | null>();
  const seen = new Map<string, string>();
  for (const { h, i } of columns) {
    const s = parseStoreHeader(h);
    if (typeof s === "string") {
      errors.push(s);
      continue;
    }
    const row = s && storeRow(s);
    const key = row?.code ?? "모름";
    if (seen.has(key)) errors.push(`같은 매장이 두 칸입니다: ${seen.get(key)}, ${h}`);
    seen.set(key, h);
    storeAt.set(i, row);
  }

  const usedProducts = new Set<string>();
  lines.slice(headAt + 1).forEach((line, idx) => {
    const cells = splitCsvLine(line);
    if (cells.every((c) => !c) || line.startsWith("#")) return;
    const n = headAt + idx + 2;
    const filled = cells.map((c, i) => ({ c, i })).filter(({ c, i }) => i >= KOREA_FIXED.length && c);
    if (filled.length === 0) return; // 조사하지 않은 술
    const productId = cells[0];
    const fresh = parseNewProduct(productId);
    if (typeof fresh === "string") return void errors.push(`${n}행: ${fresh}`);
    if (!fresh && !productIds.has(productId)) return void errors.push(`${n}행: 목록에 없는 술 ${productId || "(빈칸)"}`);
    if (usedProducts.has(productId)) return void errors.push(`${n}행: 같은 술이 두 줄입니다 ${productId}`);
    usedProducts.add(productId);
    for (const { c, i } of filled) {
      const p = parseWonCell(c, date);
      if (!p) errors.push(`${n}행 ${head[i] || `${i + 1}번째 칸`}: 가격 "${c}" (예: 79800, 79800 행사, 79800 행사 (정가 99800) ~1/3)`);
      else if (!head[i]) errors.push(`${n}행 ${i + 1}번째 칸: 매장 이름이 없는 칸에 가격이 있습니다`);
      else if (storeAt.has(i)) {
        const s = storeAt.get(i)!;
        const row = {
          date,
          productId: fresh ? "" : productId,
          ...(fresh ? { newProduct: { ...fresh } } : {}),
          storeCode: s?.code ?? "",
          storeName: s?.name ?? "",
          chain: s?.chain ?? null,
          region: s?.region ?? null,
          city: null,
          currency: "KRW" as const,
          taxIncluded: null,
          url: null,
          note: null,
        };
        rows.push({ ...row, price: p.won, promo: p.promo, ...(p.until ? { promoUntil: p.until } : {}) });
        if (p.regular != null) rows.push({ ...row, ...(fresh ? { newProduct: { ...fresh } } : {}), price: p.regular, promo: false });
      }
    }
  });
  return { rows, errors };
}
