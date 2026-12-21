import Link from "next/link";
import { Suspense } from "react";
import { CartBar } from "./_components/CartBar";
import { ProductCard } from "./_components/ProductCard";
import { Chip, loadFailNotice, Notice } from "./_components/ui";
import { getListData } from "@/web/queries";
import { BANDS, buildSections, CATEGORIES, CITIES, parseFilter, SORTS, type ListFilter, type City } from "@/web/pricing";

// 메인: 매대 앞에서 스크롤하며 보는 국내 가격표 (spec §3, 2026-12-21 사용자 결정)
type Query = { c?: string; band?: string; sort?: string; city?: string };

export default function Home({ searchParams }: { searchParams: Promise<Query> }) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-24">
      <header className="pt-6 pb-2">
        <p className="text-xs text-neutral-500">사도돼 (가제)</p>
        <h1 className="mt-1 text-xl font-bold leading-snug">국내에서 사면 얼마?</h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
          매대 가격과 비교해 보세요. 카드를 누르면 가격을 넣어 몇 % 싼지 바로 볼 수 있어요.
        </p>
      </header>
      <Suspense fallback={<p className="py-10 text-center text-sm text-neutral-500">불러오는 중…</p>}>
        <ListBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function hrefWith(f: ListFilter & { city: City }, patch: Partial<Record<"c" | "band" | "sort" | "city", string | null>>): string {
  const q: Record<string, string | null> = {
    c: f.category,
    band: f.band ? String(f.band) : null,
    sort: f.sort === "brand" ? null : f.sort,
    city: f.city === "fukuoka" ? null : f.city,
    ...patch,
  };
  const s = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1])).toString();
  return s ? `/?${s}` : "/";
}

async function ListBody({ searchParams }: { searchParams: Promise<Query> }) {
  const f = parseFilter(await searchParams);
  const res = await getListData(f.city);
  if (!res.ok) return loadFailNotice(res.reason);
  const { items, fxJpy, fxUsd, computedOn } = res.data;
  const { priced, pending } = buildSections(items, f);
  const today = computedOn ?? "";

  return (
    <>
      <Link
        href={f.city === "fukuoka" ? "/shelf" : `/shelf?city=${f.city}`}
        className="mb-2 flex items-center justify-between rounded-xl bg-neutral-900 px-4 py-3 text-white dark:bg-white dark:text-neutral-900"
      >
        <span>
          <span className="block font-semibold">📷 이 술 확인</span>
          <span className="block text-xs opacity-80">병과 가격표를 찍으면 바로 판정해요</span>
        </span>
        <span aria-hidden>›</span>
      </Link>
      <nav className="sticky top-0 z-10 -mx-4 space-y-2 bg-background/95 px-4 py-2 backdrop-blur">
        <div className="flex gap-1.5 overflow-x-auto">
          <Chip href={hrefWith(f, { c: null })} active={!f.category}>
            전체
          </Chip>
          {CATEGORIES.map((c) => (
            <Chip key={c.id} href={hrefWith(f, { c: c.id })} active={f.category === c.id}>
              {c.label}
            </Chip>
          ))}
          <span className="mx-1 w-px shrink-0 bg-neutral-200 dark:bg-neutral-800" aria-hidden />
          {BANDS.map((b) => (
            <Chip key={b.id} href={hrefWith(f, { band: f.band === b.id ? null : String(b.id) })} active={f.band === b.id}>
              {b.label}
            </Chip>
          ))}
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto text-sm">
          {SORTS.map((s) => (
            <Chip key={s.id} href={hrefWith(f, { sort: s.id === "brand" ? null : s.id })} active={f.sort === s.id}>
              {s.label}
            </Chip>
          ))}
        </div>
        <div className="flex items-center gap-1.5 text-xs text-neutral-500">
          <span className="shrink-0">일본 가격 도시</span>
          <CitySelect f={f} />
        </div>
      </nav>

      {!computedOn && <Notice title="아직 계산된 가격이 없어요" body="매일 새벽 3시에 가격을 모아 계산해요." />}

      {priced.length > 0 && (
        <section className="mt-2">
          <h2 className="sr-only">국내 가격이 있는 술</h2>
          <ul className="flex flex-col gap-2">
            {priced.map((i) => (
              <ProductCard key={i.id} item={i} fxJpy={fxJpy} today={today} city={f.city} />
            ))}
          </ul>
        </section>
      )}

      {pending.length > 0 && (
        <section className="mt-8">
          <h2 className="font-semibold">국내 가격 확인 중 {pending.length}종</h2>
          <p className="mt-0.5 text-xs text-neutral-500">아직 국내 가격을 모으지 못한 술이에요. 매대 가격을 넣으면 원화로 바꿔 보여 줘요.</p>
          <ul className="mt-2 flex flex-col gap-2">
            {pending.map((i) => (
              <ProductCard key={i.id} item={i} fxJpy={fxJpy} today={today} city={f.city} />
            ))}
          </ul>
        </section>
      )}

      {priced.length === 0 && pending.length === 0 && <Notice title="조건에 맞는 술이 없어요" body="필터를 바꿔 보세요." />}

      <footer className="mt-10 space-y-1 text-xs text-neutral-500">
        {computedOn && fxJpy && fxUsd && (
          <p>
            {computedOn} 기준 · 1엔 {fxJpy.toFixed(2)}원 · 1달러 {Math.round(fxUsd).toLocaleString("ko-KR")}원
          </p>
        )}
        <p>국내 가격: 신라면세점 온라인몰(비회원가)·직접 조사 / 일본 가격: 직접 조사 / 환율: 유럽중앙은행(Frankfurter)</p>
        <p>
          제안가는 국내 최저가보다 20% 싼 가격이에요(일본 면세가 기준, 매대 표시는 세금 포함으로 환산). 가격은 바뀔 수 있으니 매장에서 다시 확인하세요.
        </p>
      </footer>

      {fxJpy && fxUsd && <CartBar fxJpy={fxJpy} fxUsd={fxUsd} />}
    </>
  );
}

/** 도시 고르기: JS 없이 링크로. */
function CitySelect({ f }: { f: ListFilter & { city: City } }) {
  return (
    <span className="flex gap-1">
      {CITIES.map((c) => (
        <Chip key={c.id} href={hrefWith(f, { city: c.id === "fukuoka" ? null : c.id })} active={f.city === c.id}>
          {c.label}
        </Chip>
      ))}
    </span>
  );
}
