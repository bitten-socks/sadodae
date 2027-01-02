import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { cityName } from "@/market/city";
import { currentCity } from "@/market/currentCity";
import { DOMESTIC_CHECKED_ON, koreaPrice } from "@/market/domestic";
import { BUDGETS, budgetOf, savedVsKorea, type Budget } from "@/market/market";
import { POPULAR_CHECKED_ON, POPULAR_SOURCES, popularItems } from "@/market/popular";
import { getMarket } from "@/market/queries";
import { CartBar } from "../_components/CartBar";
import { ProductCard } from "../_components/ProductCard";
import { Chip, loadFailNotice } from "../_components/ui";

export const metadata: Metadata = { title: "추천 · 사도돼" };

// 추천: 인기 술 20종의 지역 대표가 (docs/spec-travel.md §3)
type Query = { budget?: string };

export default function PicksPage({ searchParams }: { searchParams: Promise<Query> }) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-32">
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted">불러오는 중…</p>}>
        <Body searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Body({ searchParams }: { searchParams: Promise<Query> }) {
  const [q, city] = await Promise.all([searchParams, currentCity()]);
  const budget = BUDGETS.find((b) => b.id === q.budget)?.id ?? null;
  const res = await getMarket(city);
  if (!res.ok) return loadFailNotice(res.reason);
  const { items, fxJpy, fxUsd, fxOn } = res.data;
  const list = popularItems(items.flatMap((i) => (i.market ? { ...i, market: i.market } : [])), (i) => savedVsKorea(i.market.avgYen, koreaPrice(i.id, i.dutyFree?.krw)?.krw, fxJpy));
  if (list.length === 0) {
    return (
      <div className="mt-6 rounded-xl bg-card p-5 text-sm">
        <p className="text-base font-bold">{cityName(city)} 추천은 준비 중이에요</p>
        <p className="mt-1 text-muted">매장 가격을 모으고 있어요. 술을 찍으면 국내 면세점가와 비교해 드려요.</p>
        <Link href="/" className="btn-primary mt-4">
          술 찍으러 가기
        </Link>
      </div>
    );
  }
  const shown = list.filter((i) => !budget || budgetOf(i.market.avgYen * fxJpy) === budget);
  const href = (b: Budget | null) => (b ? `/picks?budget=${b}` : "/picks");

  return (
    <>
      <h1 className="pt-5 text-[20px] font-extrabold leading-tight">{cityName(city)}에서 살 만한 인기 위스키</h1>
      <p className="mt-1 text-sm text-muted">여행 추천 글·판매 순위 기사에 나온 술과 국내에서 유명한 술 {list.length}종이에요. 국내 면세점보다 많이 아끼는 순서이고, 면세점에 없는 술은 국내 구매가와 비교했어요.</p>
      <div className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4" role="group" aria-label="예산">
        <Chip replace href={href(null)} active={!budget}>전체</Chip>
        {BUDGETS.map((b) => (
          <Chip replace key={b.id} href={href(b.id)} active={budget === b.id}>
            {b.label}
          </Chip>
        ))}
      </div>

      {shown.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-2">
          {shown.map((i) => (
            <ProductCard key={i.id} item={i} city={city} fxJpy={fxJpy} />
          ))}
        </ul>
      ) : (
        <p className="py-10 text-center text-sm text-muted">이 예산에 맞는 술이 없어요.</p>
      )}

      <footer className="mt-5 text-xs text-muted">
        <p>대표가는 매장마다 마지막으로 확인한 세금 포함 가격의 평균이에요. 가격은 바뀔 수 있어요.</p>
        <p className="mt-1">국내 구매가는 국내 면세점에 없는 술만 {DOMESTIC_CHECKED_ON}까지 확인한 가격이에요.</p>
        {shown.some((i) => i.airports.length > 0) && <p className="mt-1">공항 가격은 출국할 때 공항 면세점에서 사는 가격이에요. 시내 가격은 환급받은 금액으로 비교했어요.</p>}
        <p className="mt-1">
          {fxOn} 환율 · 1엔 {fxJpy.toFixed(2)}원
        </p>
        <details className="mt-2">
            <summary className="cursor-pointer underline">어떤 자료를 봤나요?</summary>
            <ul className="mt-1 space-y-1">
              {POPULAR_SOURCES.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">
                    {s.name}
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-1">{POPULAR_CHECKED_ON}에 확인했어요. 국내에서 유명한 술 몇 종은 직접 골랐고, 공식 판매 순위는 아니에요.</p>
        </details>
      </footer>
      <CartBar fxJpy={fxJpy} fxUsd={fxUsd} />
    </>
  );
}
