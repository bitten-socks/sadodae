// 브랜드 단위 사케 14종의 라쿠텐 가격 분포 보고서 (spec §9-3: 편차가 크면 대표 제품으로 좁힌다).
//   npm run report:sake            (RAKUTEN_* 환경변수 필요, .env.local 또는 셸)
// 브랜드마다 1회 검색(1초 간격, 14회). DB에 쓰지 않는다.
// 최고가/최저가가 1.5배를 넘는 브랜드는 대표 제품 후보를 사용자에게 묻고 catalog.json을 좁힌다(#74 본 골드처럼).
import { config } from "dotenv";
import catalogJson from "../data/catalog.json";
import { buildNameAliases, toMatchProducts, type CatalogEntry } from "../src/catalog/aliases";
import { createMatcher } from "../src/catalog/match";
import { createPoliteFetch } from "../src/collectors/http";
import { rakutenCollector } from "../src/collectors/rakuten";

config({ path: ".env.local" });

const SPREAD_LIMIT = 1.5;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

async function main() {
  const catalog = catalogJson as CatalogEntry[];
  const brandUnits = catalog.filter((e) => e.category === "sake" && (e.note ?? "").includes("브랜드 단위"));
  const matcher = createMatcher(toMatchProducts(catalog), buildNameAliases(catalog));

  const offers = await rakutenCollector.collect({
    products: brandUnits.map((e) => ({
      id: e.id,
      catalogNo: e.no,
      category: e.category,
      brand: e.brand,
      nameJa: e.nameJa,
      nameEn: e.nameEn,
      nameKo: e.nameKo,
      volumeMl: e.volumeMl,
    })),
    fetch: createPoliteFetch({ minIntervalMs: rakutenCollector.minIntervalMs }),
    log: { info: console.log, warn: console.warn },
    env: process.env,
  });

  const lines = ["| # | 브랜드 | 상품 수 | 최저 | 중앙 | 최고 | 최고/최저 | 판단 |", "|---|---|---|---|---|---|---|---|"];
  const details: string[] = [];
  for (const e of brandUnits) {
    const mine = offers.filter((o) => matcher({ sourceId: "rakuten_ichiba", sku: null, name: o.name }) === e.id);
    if (mine.length === 0) {
      lines.push(`| ${e.no} | ${e.nameJa} | 0 | | | | | 결과 없음 |`);
      continue;
    }
    const ps = mine.map((o) => o.price);
    const lo = Math.min(...ps);
    const hi = Math.max(...ps);
    const spread = hi / lo;
    lines.push(
      `| ${e.no} | ${e.nameJa} | ${mine.length} | ¥${lo} | ¥${median(ps)} | ¥${hi} | ${spread.toFixed(2)} | ${spread > SPREAD_LIMIT ? "⚠ 대표 제품 필요" : "브랜드 단위 유지"} |`,
    );
    details.push(`\n### #${e.no} ${e.nameJa}`, ...mine.sort((a, b) => a.price - b.price).map((o) => `- ¥${o.price} ${o.name}`));
  }
  console.log([...lines, ...details].join("\n"));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
