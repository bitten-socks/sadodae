import type { Metadata } from "next";
import { Suspense } from "react";
import { currentCity } from "@/market/currentCity";
import { LOCAL_CHECKED_ON, LOCAL_KINDS, localDrinks, localKinds, localSources, localTitle } from "@/market/local";
import { getMarket } from "@/market/queries";
import { CartBar } from "../_components/CartBar";
import { LocalCard } from "../_components/LocalCard";
import { Chip } from "../_components/ui";

export const metadata: Metadata = { title: "지역 술 · 사도돼" };

// 지역 술: 고른 지역과 근처에서 만든 사케·일본소주 (docs/spec-travel.md §3)
type Query = { kind?: string };

export default function LocalPage({ searchParams }: { searchParams: Promise<Query> }) {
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
  const kinds = localKinds(city);
  // 소주가 없는 지역으로 바꾸면 고른 종류를 무시한다
  const kind = kinds.find((k) => k.id === q.kind)?.id ?? null;
  const list = localDrinks(city, kind);
  // 가격을 못 불러와도 목록과 설명은 보여 준다
  const res = await getMarket(city);
  const market = res.ok ? res.data : null;
  const items = new Map(market?.items.map((i) => [i.id, i]));

  return (
    <>
      <h1 className="pt-5 text-[20px] font-extrabold leading-tight">{localTitle(city)}</h1>
      <p className="mt-1 break-keep text-sm text-muted">
        이 지역 양조장의 {kinds.length > 0 ? LOCAL_KINDS.map((k) => k.label).join("와 ") : "사케"}예요. 매장에서 일본어 이름을 라벨과 맞춰 보세요.
      </p>
      {kinds.length > 0 && (
        <div className="mt-3 flex gap-1.5" role="group" aria-label="종류">
          <Chip replace href="/local" active={!kind}>전체</Chip>
          {kinds.map((k) => (
            <Chip replace key={k.id} href={`/local?kind=${k.id}`} active={kind === k.id}>
              {k.label}
            </Chip>
          ))}
        </div>
      )}

      <ul className="mt-3 flex flex-col gap-2">
        {list.map((d) => (
          <LocalCard key={d.nameJa} drink={d} item={(d.productId && items.get(d.productId)) || null} city={city} fxJpy={market?.fxJpy ?? 0} />
        ))}
      </ul>

      <footer className="mt-5 text-xs text-muted">
        <p>매장에 따라 없을 수 있어요. 용량이 적히지 않은 술은 매장에서 확인해 주세요.</p>
        <p className="mt-1">설명은 AI가 자료를 보고 썼어요.</p>
        <details className="mt-2">
          <summary className="cursor-pointer underline">어떤 자료를 봤나요?</summary>
          <ul className="mt-1 space-y-1">
            {localSources(list).map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">
                  {s.name}
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-1">{LOCAL_CHECKED_ON}에 확인했어요.</p>
        </details>
      </footer>
      {market && <CartBar fxJpy={market.fxJpy} fxUsd={market.fxUsd} />}
    </>
  );
}
