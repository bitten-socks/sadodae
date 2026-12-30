import { Suspense } from "react";
import { BUDGETS, budgetOf, savedVsDutyFree, type Budget } from "@/market/market";
import { POPULAR_CHECKED_ON, POPULAR_SOURCES, popularItems } from "@/market/popular";
import { getMarket } from "@/market/queries";
import { CartBar } from "./_components/CartBar";
import { ProductCard } from "./_components/ProductCard";
import { Chip, loadFailNotice, Tab } from "./_components/ui";

// 첫 화면 = 추천 (docs/spec-travel.md §3). 무슨 술을 살지 여기서 정한다.
type Sort = "popular" | "saving";
type Query = { sort?: string; budget?: string };

const HEAD: Record<Sort, string> = {
  popular: "여행 추천 글과 판매 순위 기사에 나온 술이에요. 많이 언급된 순서예요.",
  saving: "한국 면세점보다 많이 아끼는 순서예요. 출국할 때 세금을 환급받은 가격으로 비교했어요.",
};

export default function Home({ searchParams }: { searchParams: Promise<Query> }) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-32">
      <h1 className="pt-4 text-[20px] font-extrabold leading-tight">오사카에서 살 만한 위스키</h1>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted">불러오는 중…</p>}>
        <Body searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Body({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams;
  const sort: Sort = q.sort === "saving" ? "saving" : "popular";
  const budget = BUDGETS.find((b) => b.id === q.budget)?.id ?? null;
  const res = await getMarket();
  if (!res.ok) return loadFailNotice(res.reason);
  const { items, fxJpy, fxUsd, fxOn } = res.data;
  const saved = (i: (typeof items)[number]) => savedVsDutyFree(i.market.avgYen, i.dutyFree?.krw ?? null, fxJpy) ?? 0;
  const list = sort === "popular" ? popularItems(items) : items.filter((i) => saved(i) > 0).sort((a, b) => saved(b) - saved(a));
  const shown = list.filter((i) => !budget || budgetOf(i.market.avgYen * fxJpy) === budget);
  const href = (s: Sort, b: Budget | null) => {
    const p = new URLSearchParams({ ...(s === "saving" ? { sort: s } : {}), ...(b ? { budget: b } : {}) }).toString();
    return p ? `/?${p}` : "/";
  };

  return (
    <>
      <nav aria-label="추천 종류" className="-mx-4 mt-2 flex border-b border-line px-4">
        <Tab href={href("popular", budget)} active={sort === "popular"}>인기</Tab>
        <Tab href={href("saving", budget)} active={sort === "saving"}>면세점보다 싼 술</Tab>
      </nav>
      <p className="mt-3 text-sm text-muted">{HEAD[sort]}</p>
      <div className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4" role="group" aria-label="예산">
        <Chip replace href={href(sort, null)} active={!budget}>전체</Chip>
        {BUDGETS.map((b) => (
          <Chip replace key={b.id} href={href(sort, b.id)} active={budget === b.id}>
            {b.label}
          </Chip>
        ))}
      </div>

      {shown.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-2">
          {shown.map((i) => (
            <ProductCard key={i.id} item={i} fxJpy={fxJpy} />
          ))}
        </ul>
      ) : (
        <p className="py-10 text-center text-sm text-muted">이 예산에 맞는 술이 없어요.</p>
      )}

      <footer className="mt-5 text-xs text-muted">
        <p>큰 숫자는 매장에서 내는 세금 포함 가격이에요. 가격은 바뀔 수 있어요.</p>
        <p className="mt-1">
          {fxOn} 환율 · 1엔 {fxJpy.toFixed(2)}원
        </p>
        {sort === "popular" && (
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
            <p className="mt-1">{POPULAR_CHECKED_ON}에 확인했어요. 공식 판매 순위는 아니에요.</p>
          </details>
        )}
      </footer>
      <CartBar fxJpy={fxJpy} fxUsd={fxUsd} />
    </>
  );
}
