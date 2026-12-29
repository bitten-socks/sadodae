import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CartBar } from "../_components/CartBar";
import { loadFailNotice, Tab, Thumb } from "../_components/ui";
import { resolvePlace } from "@/web/place";
import { describe, japanPicks } from "@/web/describe";
import { getListData } from "@/web/queries";
import { CITIES, daysAgo, isCity, domesticLabel, fmtKrwShort, fmtPct, fmtYen, suggestedYen, topDeals, type ListItem } from "@/web/pricing";

// 추천: 일본에서 살 만한 술 (spec §3-0, 2026-12-27 보완).
// ① 일본 매장 가격이 확인됐고 실제로 더 싼 술 ② 아직 매장 가격은 없지만 골라 둔 일본 술과 "이 가격 이하면" 기준
export const metadata: Metadata = { title: "일본에서 살 만한 술 · 사도돼" };

type Query = { city?: string };

export default function DealsPage({ searchParams }: { searchParams: Promise<Query> }) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-32">
      <header className="pt-6">
        <h1 className="text-[22px] font-extrabold leading-tight">일본에서 살 만한 술</h1>
        <p className="mt-1 text-sm text-muted">여행 중에 어떤 술을 얼마에 사면 좋은지 골랐어요.</p>
      </header>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted">불러오는 중…</p>}>
        <Body searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Body({ searchParams }: { searchParams: Promise<Query> }) {
  const place = await resolvePlace((await searchParams).city);
  const city = isCity(place) ? place : "fukuoka"; // 추천은 일본 도시만. 한국 가격을 보던 중이면 후쿠오카
  const res = await getListData(city);
  if (!res.ok) return loadFailNotice(res.reason);
  const { items, fxJpy, fxUsd, computedOn } = res.data;
  const deals = topDeals(items);
  const picks = fxJpy ? japanPicks(items) : [];
  const cityName = CITIES.find((c) => c.id === city)!.label;
  const q = `?city=${city}`;

  return (
    <>
      <nav aria-label="도시 고르기" className="sticky top-0 z-20 -mx-4 mt-2 flex border-b border-line bg-paper px-1">
        {CITIES.map((c) => (
          <Tab key={c.id} href={`/deals?city=${c.id}`} active={c.id === city}>
            {c.label}
          </Tab>
        ))}
      </nav>

      {deals.length > 0 && (
        <section className="mt-5">
          <h2 className="section-title">{cityName}에서 지금 싼 술</h2>
          <p className="text-xs text-muted">최근 30일 안에 매장에서 확인한 가격이에요. 면세점가와 국내 판매가 중 싼 쪽보다 많이 싼 순서예요.</p>
          <ol className="mt-2 flex flex-col gap-2">
            {deals.map((d, i) => (
              <Deal key={d.id} item={d} rank={i + 1} today={computedOn ?? ""} href={`/p/${d.id}${q}`} />
            ))}
          </ol>
        </section>
      )}

      {picks.length > 0 && (
        <section className="mt-5">
          <h2 className="section-title">이 가격 이하면 살 만해요</h2>
          <p className="text-xs text-muted">
            일본에서 만들거나 블렌딩한 술이에요. {cityName} 매장 가격은 아직 확인 전이라, 매대 가격(세금 포함)을 아래 가격과 비교해 보세요. 면세를 받으면 옆에 적힌 면세점가나 국내 판매가보다 20% 이상 싼 가격이에요.
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {picks.map((i) => (
              <Pick key={i.id} item={i} yen={suggestedYen(i.domestic!.krw, fxJpy!).taxIncluded} href={`/p/${i.id}${q}`} />
            ))}
          </ul>
        </section>
      )}

      {deals.length === 0 && picks.length === 0 && (
        <div className="mt-6 rounded-xl bg-card p-5 text-sm">
          <p className="text-base font-bold">{cityName} 가격을 모으는 중이에요</p>
          <p className="mt-1 text-muted">
            매장 가격이 등록되면 한국에서 살 때보다 싼 술부터 보여 드려요. 매장에 계시면 술과 가격표를 찍어 바로 비교해 보세요.
          </p>
          <Link href={`/shelf${q}`} className="btn-primary mt-4">
            사진으로 확인하기
          </Link>
        </div>
      )}
      <p className="mt-4 text-xs text-muted">가격은 바뀔 수 있으니 매장에서 다시 확인하세요.</p>
      {fxJpy && fxUsd && <CartBar fxJpy={fxJpy} fxUsd={fxUsd} />}
    </>
  );
}

function Pick({ item, yen, href }: { item: ListItem; yen: number; href: string }) {
  const d = item.domestic!;
  return (
    <li className="rounded-xl border border-line">
      <Link href={href} prefetch={false} className="flex gap-3 p-3">
        <Thumb src={item.imageUrl} alt={item.nameKo} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold leading-snug">
            {item.nameKo} <span className="text-[13px] font-normal text-muted">{item.volumeMl}ml</span>
          </p>
          <p className="text-[13px] text-muted">{describe(item).line}</p>
          <p className="mt-1">
            <b className="text-lg font-extrabold leading-tight text-accent">{fmtYen(yen)}</b> <span className="text-xs text-muted">이하면 추천 · {domesticLabel(d)} {fmtKrwShort(d.krw)}</span>
          </p>
        </div>
      </Link>
    </li>
  );
}

function Deal({ item, rank, today, href }: { item: ListItem; rank: number; today: string; href: string }) {
  const j = item.japan!;
  const d = item.domestic!;
  return (
    <li className="rounded-xl border border-line">
      <Link href={href} className="flex items-center gap-3 p-3">
        <div className="relative">
          <Thumb src={item.imageUrl} alt={item.nameKo} />
          <span className="absolute left-0 top-0 rounded-br-lg rounded-tl-lg bg-ink px-1.5 py-0.5 text-[11px] font-bold text-paper">{rank}위</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold leading-snug">
            {item.nameKo} <span className="text-[13px] font-normal text-muted">{item.volumeMl}ml</span>
          </p>
          <p className="mt-1 text-sm">
            면세 {fmtYen(j.taxFreeYen)} = <b className="text-base font-extrabold">{fmtKrwShort(j.krw)}</b> <span className="text-muted">· {domesticLabel(d)} {fmtKrwShort(d.krw)}</span>
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {j.storeName} · {daysAgo(j.observedOn, today)} 확인
          </p>
        </div>
        <span className="shrink-0 text-xl font-extrabold text-accent">{fmtPct(j.savingsRate!)}↓</span>
      </Link>
    </li>
  );
}
