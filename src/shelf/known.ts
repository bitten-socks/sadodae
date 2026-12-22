// 사진에서 읽은 글자를 견줄 술 목록: DB의 모든 술 + 첫 100종의 별칭·제외 단어(data/catalog.json).
import catalogJson from "../../data/catalog.json";
import { buildNameAliases, toMatchProducts, type CatalogEntry } from "../catalog/aliases";
import { createMatcher } from "../catalog/match";
import type { getDb } from "../db/client";
import { products } from "../db/schema";
import { createIdentifier, type KnownProduct } from "./identify";

const catalog = catalogJson as CatalogEntry[];

export async function loadKnown(db: Pick<NonNullable<ReturnType<typeof getDb>>, "select">): Promise<{ known: KnownProduct[]; brands: string[] }> {
  const rows = await db.select().from(products);
  const extra = new Map(catalog.map((c) => [c.id, c]));
  return {
    known: rows.map((p) => ({
      id: p.id,
      category: p.category,
      volumeMl: p.volumeMl,
      ageYears: p.ageYears,
      noAge: p.origin === "catalog" && p.ageYears == null,
      names: [...new Set([p.nameKo, p.nameJa, p.nameEn, ...p.matchNames, ...(extra.get(p.id)?.aliases ?? [])].filter((n): n is string => Boolean(n)))],
      excludes: extra.get(p.id)?.excludes ?? p.matchExcludes,
    })),
    // 한국어 브랜드 표기. AI가 같은 글자로 적게 알려 준다 (순서가 바뀌면 캐시가 깨지므로 정렬)
    brands: [...new Set(rows.map((p) => p.brand).filter((b) => /[가-힣]/.test(b)))].sort(),
  };
}

export function identifierFor(known: KnownProduct[]) {
  const ids = new Set(known.map((p) => p.id));
  const curated = catalog.filter((c) => ids.has(c.id));
  const match = createMatcher(toMatchProducts(curated), buildNameAliases(curated));
  return createIdentifier(known, (name) => match({ sourceId: "shelf_photo", name }));
}
