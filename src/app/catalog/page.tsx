import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { and, asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { products, type Product } from "@/db/schema";

// 0단계 확인용 화면: DB에 들어간 카탈로그 100종을 품목별로 보여준다.
export const metadata: Metadata = {
  title: "첫 카탈로그 100종 · 사도돼",
  robots: { index: false, follow: false },
};

const CATEGORIES = [
  { id: "whisky", label: "위스키" },
  { id: "sake", label: "사케" },
  { id: "wine", label: "와인" },
] as const;
type CategoryId = (typeof CATEGORIES)[number]["id"];

const SUBCATEGORY_LABEL: Record<NonNullable<Product["subcategory"]>, string> = {
  japanese_whisky: "일본 위스키",
  scotch: "스카치",
  bourbon: "버번",
  sake: "사케",
  champagne: "샴페인",
};

const PRICE_BAND_LABEL: Record<NonNullable<Product["priceBandEst"]>, string> = {
  A: "5~10만 원",
  B: "10~20만 원",
  C: "20~40만 원",
};

export default function CatalogPage({ searchParams }: { searchParams: Promise<{ c?: string | string[] }> }) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-16">
      <header className="pt-8 pb-4">
        <Link href="/" className="text-sm text-neutral-500">
          ← 사도돼
        </Link>
        <h1 className="mt-2 text-xl font-bold">첫 카탈로그 100종</h1>
        <p className="mt-1 text-sm text-neutral-500">가격대는 국내 가격 기준 추정치예요. 가격 수집 후 다시 분류해요.</p>
      </header>
      <Suspense fallback={<p className="py-10 text-center text-sm text-neutral-500">불러오는 중…</p>}>
        <CatalogList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function CatalogList({ searchParams }: { searchParams: Promise<{ c?: string | string[] }> }) {
  const { c } = await searchParams;
  const category: CategoryId = CATEGORIES.some((x) => x.id === c) ? (c as CategoryId) : "whisky";

  const db = getDb();
  if (!db) {
    return <Notice title="DB가 연결되지 않았어요" body="DATABASE_URL 환경변수를 설정하면 카탈로그가 보여요." />;
  }

  let rows: Product[];
  let counts: Record<string, number>;
  try {
    const [list, grouped] = await Promise.all([
      db.select().from(products).where(and(eq(products.category, category), eq(products.origin, "catalog"))).orderBy(asc(products.catalogNo)),
      db
        .select({ category: products.category, n: sql<number>`count(*)::int` })
        .from(products)
        .where(eq(products.origin, "catalog"))
        .groupBy(products.category),
    ]);
    rows = list;
    counts = Object.fromEntries(grouped.map((g) => [g.category, g.n]));
  } catch (err) {
    console.error("catalog query failed", err);
    return <Notice title="카탈로그를 불러오지 못했어요" body="DB 연결 정보나 마이그레이션 상태를 확인해 주세요." />;
  }

  return (
    <>
      <nav className="sticky top-0 z-10 -mx-4 flex gap-2 bg-background/95 px-4 py-3 backdrop-blur">
        {CATEGORIES.map((cat) => {
          const active = cat.id === category;
          return (
            <Link
              key={cat.id}
              href={`/catalog?c=${cat.id}`}
              aria-current={active ? "page" : undefined}
              className={`rounded-full px-4 py-2 text-sm font-medium ${
                active
                  ? "bg-neutral-900 text-white dark:bg-white dark:text-neutral-900"
                  : "bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
              }`}
            >
              {cat.label} {counts[cat.id] ?? 0}
            </Link>
          );
        })}
      </nav>

      {rows.length === 0 ? (
        <Notice title="아직 데이터가 없어요" body="npm run db:seed로 카탈로그를 넣어 주세요." />
      ) : (
        <ul className="mt-2 flex flex-col gap-3">
          {rows.map((p) => (
            <li key={p.id} className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-neutral-500">
                    {p.catalogNo}. {p.subcategory && SUBCATEGORY_LABEL[p.subcategory]}
                  </p>
                  <p className="mt-0.5 font-semibold leading-snug">{p.nameKo}</p>
                  <p className="mt-0.5 text-sm text-neutral-500" lang="ja">
                    {p.nameJa}
                  </p>
                </div>
                <span className="shrink-0 text-sm text-neutral-600 dark:text-neutral-400">{p.volumeMl}ml</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                <span className="rounded bg-neutral-100 px-2 py-1 dark:bg-neutral-800">
                  {p.priceBandEst && PRICE_BAND_LABEL[p.priceBandEst]}
                </span>
                {p.isLimited && (
                  <span className="rounded bg-orange-50 px-2 py-1 text-orange-700 dark:bg-orange-950 dark:text-orange-300">
                    🔥 한정·인기
                  </span>
                )}
                {p.isBorderline && (
                  <span className="rounded bg-amber-50 px-2 py-1 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                    ⚠ 가격대 경계
                  </span>
                )}
              </div>
              {p.note && <p className="mt-2 text-xs text-neutral-500">{p.note}</p>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <div className="mt-6 rounded-xl bg-neutral-100 p-5 text-sm dark:bg-neutral-900">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-neutral-600 dark:text-neutral-400">{body}</p>
    </div>
  );
}
