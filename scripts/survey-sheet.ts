// 직접 조사용 100종 체크리스트 CSV를 만든다.
//   npm run survey:sheet -- data/manual-prices/2026-12-20-fukuoka.csv
// - 제품마다 "# 번호 한국어명 / 일본어명 용량" 안내 줄 + 입력 줄 하나 (product_id·통화 JPY는 미리 채움)
// - 날짜·매장·가격을 채운 줄만 들어가고, 가격이 빈 줄은 import:manual이 건너뛴다
// - 엑셀에서 일본어가 깨지지 않게 UTF-8 BOM을 붙인다
// - 신라면세점 가격이 있는 제품(국내 비교가 되는 제품)에 ★ 표시
import { existsSync, writeFileSync } from "node:fs";
import catalogJson from "../data/catalog.json";
import { MANUAL_HEADER } from "../src/collectors/manual";

interface Item {
  no: number;
  id: string;
  nameKo: string;
  nameJa: string;
  volumeMl: number;
}

// 2026-12-18 신라 유효 가격이 있는 23종(카탈로그 번호). 수집이 쌓이면 바뀌므로 안내용으로만 쓴다.
const SHILLA_COVERED = new Set([1, 2, 8, 25, 26, 29, 40, 41, 44, 48, 52, 53, 54, 55, 56, 58, 59, 63, 92, 94, 95, 99, 100]);

function main() {
  const out = process.argv[2];
  if (!out) throw new Error("저장할 파일 경로가 필요합니다 (예: data/manual-prices/2026-12-20-fukuoka.csv)");
  if (existsSync(out)) throw new Error(`${out}이 이미 있습니다. 덮어쓰지 않습니다`);
  const items = catalogJson as Item[];
  const lines = [
    MANUAL_HEADER,
    "# 날짜(YYYY-MM-DD)·매장 코드·매장 이름·도시·가격을 채운다. 가격이 빈 줄은 넣지 않는다. ★ = 신라면세점 가격이 있어 바로 비교되는 제품",
  ];
  for (const i of items) {
    const star = SHILLA_COVERED.has(i.no) ? "★ " : "";
    lines.push(`# ${star}${i.no} ${i.nameKo} / ${i.nameJa} ${i.volumeMl}ml`.replaceAll(",", " "));
    lines.push(`,${i.id},,,,,JPY,,,`);
  }
  writeFileSync(out, "\uFEFF" + lines.join("\r\n") + "\r\n");
  console.log(`${out}: ${items.length}종`);
}

main();
