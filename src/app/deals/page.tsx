import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CartBar } from "../_components/CartBar";
import { NavSelect } from "../_components/NavSelect";
import { loadFailNotice, Notice, Thumb } from "../_components/ui";
import airportItems from "../../../data/airport-items.json";
import { airportOnly } from "@/web/airport";
import { resolvePlace } from "@/web/place";
import { describe, japanPicks } from "@/web/describe";
import { dutyFreePicks, monthDay, promoPicks, type PromoPick } from "@/web/picks";
import { getAirportRows, getListData, getRetailRows } from "@/web/queries";
import { CITIES, compareBase, daysAgo, isCity, domesticLabel, fmtKrwShort, fmtPct, fmtSourcePrice, fmtYen, japanSaving, PLACES, savedKrw, suggestedYen, topDeals, type City, type ListItem, type Place } from "@/web/pricing";

// 추천: 사는 곳에 맞춘다 (docs/flow-4.9-place-ux.md). 국내 주류매장은 싸게 나온 술, 면세점은 면세점이 이득인 술.
// 일본 도시는 일본에서 살 만한 술 (spec §3-0, 2026-12-27 보완).
// ① 일본 매장 가격이 확인됐고 실제로 더 싼 술 ② 아직 매장 가격은 없지만 골라 둔 일본 술과 "이 가격 이하면" 기준
export const metadata: Metadata = { title: "추천 · 사도돼" };

type Query = { city?: string };

const AIRPORT_LIMITED = new Set((airportItems.products as { id: string }[]).map((p) => p.id));

export default function DealsPage({ searchParams }: { searchParams: Promise<Query> }) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-32">
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted">불러오는 중…</p>}>
        <Body searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Body({ searchParams }: { searchParams: Promise<Query> }) {
  const place = await resolvePlace((await searchParams).city);
  return (
    <>
      <Head place={place} />
      {isCity(place) ? <JapanPicks city={place} /> : place === "korea" ? <KoreaPromos /> : <DutyFreePicks />}
    </>
  );
}

const HEAD: Record<"japan" | "korea" | "dutyfree", { title: string; body: string }> = {
  japan: { title: "일본에서 살 만한 술", body: "여행 중에 어떤 술을 얼마에 사면 좋은지 골랐어요." },
  korea: { title: "국내에서 싸게 나온 술", body: "최근 30일 안에 국내 매장에서 확인한 행사가예요." },
  dutyfree: { title: "면세점이 이득인 술", body: "국내 판매가보다 많이 아끼는 순서예요. 출국할 때만 살 수 있고 2L·$400까지 면세예요." },
};

function Head({ place }: { place: Place }) {
  const h = HEAD[isCity(place) ? "japan" : place];
  return (
    <header className="pt-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-[20px] font-extrabold leading-tight">{h.title}</h1>
        <NavSelect label="어디서 사는지" pin value={place} options={PLACES.map((p) => ({ ...p, value: p.id, href: `/deals?city=${p.id}` }))} />
      </div>
      <p className="mt-1 text-sm text-muted">{h.body}</p>
    </header>
  );
}

const FOOT = <p className="mt-4 text-xs text-muted">가격은 바뀔 수 있으니 매장에서 다시 확인하세요.</p>;

async function KoreaPromos() {
  const [res, retail] = await Promise.all([getListData("korea"), getRetailRows()]);
  if (!res.ok) return loadFailNotice(res.reason);
  if (!retail.ok) return loadFailNotice(retail.reason);
  const { items, fxJpy, fxUsd, computedOn } = res.data;
  const picks = computedOn ? promoPicks(items, retail.data, computedOn) : [];
  return (
    <>
      {picks.length === 0 && <Notice title="행사가를 모으는 중이에요" body="매장에서 본 행사가를 사진 탭에서 알려 주시면 확인한 뒤 여기에 보여 드려요." />}
      <ul className="mt-4 flex flex-col gap-2">
        {picks.map((p) => (
          <Promo key={p.item.id} p={p} today={computedOn!} />
        ))}
      </ul>
      {FOOT}
      {fxJpy && fxUsd && <CartBar fxJpy={fxJpy} fxUsd={fxUsd} korea />}
    </>
  );
}

function Promo({ p, today }: { p: PromoPick; today: string }) {
  const base = p.regularKrw ? `정상가 ${fmtKrwShort(p.regularKrw)}` : p.item.retail ? `국내 판매가 ${fmtKrwShort(p.item.retail.krw)}` : null;
  return (
    <Row item={p.item} href={`/p/${p.item.id}?city=korea`} saved={p.savedKrw} rate={p.rate}>
      <p className="mt-1">
        <b className="text-lg font-extrabold leading-tight">{fmtKrwShort(p.krw)}</b> <span className="text-xs text-muted">행사가</span>
      </p>
      {base && <p className="mt-0.5 text-xs text-muted">{base}</p>}
      <p className="mt-0.5 text-xs text-muted">
        {daysAgo(p.on, today)} 확인 · {p.until ? `${monthDay(p.until)}까지` : "마감일은 몰라요"}
      </p>
    </Row>
  );
}

async function DutyFreePicks() {
  const res = await getListData("dutyfree");
  if (!res.ok) return loadFailNotice(res.reason);
  const { items, fxJpy, fxUsd } = res.data;
  const picks = dutyFreePicks(items);
  return (
    <>
      {picks.length === 0 && <Notice title="비교할 가격을 모으는 중이에요" body="국내 판매가가 더 모이면 면세점이 이득인 술을 보여 드려요." />}
      <ul className="mt-4 flex flex-col gap-2">
        {picks.map(({ item, savedKrw: saved, rate }) => (
          <Row key={item.id} item={item} href={`/p/${item.id}?city=dutyfree`} saved={saved} rate={rate}>
            <p className="mt-1">
              <b className="text-lg font-extrabold leading-tight">{fmtKrwShort(item.dutyFree!.krw)}</b>{" "}
              <span className="text-xs text-muted">면세점가</span>
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {fmtSourcePrice(item.dutyFree!.price, item.dutyFree!.currency)} · 국내 판매가 {fmtKrwShort(item.retail!.krw)}
            </p>
          </Row>
        ))}
      </ul>
      {FOOT}
      {fxJpy && fxUsd && <CartBar fxJpy={fxJpy} fxUsd={fxUsd} />}
    </>
  );
}

/** 아끼는 금액을 크게, 비율은 작게 */
function Saved({ krw, rate }: { krw: number; rate: number }) {
  return (
    <p className="shrink-0 text-right">
      <b className="block whitespace-nowrap text-lg font-extrabold leading-tight text-accent">{fmtKrwShort(krw)}↓</b>
      <span className="text-xs text-muted">{fmtPct(rate)} 저렴</span>
    </p>
  );
}

function Row({ item, href, saved, rate, children }: { item: ListItem; href: string; saved: number | null; rate: number | null; children: React.ReactNode }) {
  return (
    <li className="rounded-xl border border-line">
      <Link href={href} prefetch={false} className="flex items-center gap-3 p-3">
        <Thumb src={item.imageUrl} alt={item.nameKo} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold leading-snug">
            {item.nameKo} <span className="text-[13px] font-normal text-muted">{item.volumeMl}ml</span>
          </p>
          {children}
        </div>
        {saved != null && rate != null && <Saved krw={saved} rate={rate} />}
      </Link>
    </li>
  );
}

async function JapanPicks({ city }: { city: City }) {
  const [res, airportRes] = await Promise.all([getListData(city), getAirportRows()]);
  if (!res.ok) return loadFailNotice(res.reason);
  const { items, fxJpy, fxUsd, computedOn } = res.data;
  const deals = topDeals(items);
  const picks = fxJpy ? japanPicks(items) : [];
  const limited = airportRes.ok ? airportOnly(items, airportRes.data, city, AIRPORT_LIMITED) : [];
  const cityName = CITIES.find((c) => c.id === city)!.label;
  const q = `?city=${city}`;

  return (
    <>
      {deals.length > 0 && (
        <section className="mt-5">
          <h2 className="section-title">{cityName}에서 지금 싼 술</h2>
          <p className="text-xs text-muted">최근 60일 안에 매장에서 확인한 가격이에요. 국내 판매가보다 많이 아끼는 순서예요. 국내 판매가를 모르면 면세점가와 비교해요.</p>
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

      {limited.length > 0 && (
        <section className="mt-5">
          <h2 className="section-title">공항 면세점에서만 파는 술</h2>
          <p className="text-xs text-muted">시내에서 확인된 가격이 없는 면세점 한정판이에요. 출국할 때 공항에서 살 수 있어요.</p>
          <ul className="mt-2 flex flex-col gap-2">
            {limited.map(({ item, prices }) => (
              <Row key={item.id} item={item} href={`/p/${item.id}${q}`} saved={null} rate={null}>
                {prices.map((p) => (
                  <p key={p.sourceId} className="mt-0.5">
                    <b className="text-lg font-extrabold leading-tight">{fmtYen(p.yen)}</b>{" "}
                    <span className="text-xs text-muted">
                      {fxJpy && `${fmtKrwShort(p.yen * fxJpy)} · `}{p.label} · {daysAgo(p.on, computedOn ?? p.on)} 확인
                    </span>
                  </p>
                ))}
              </Row>
            ))}
          </ul>
        </section>
      )}
      {FOOT}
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
  const base = compareBase(item)!;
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
          <div className="mt-1 flex justify-between gap-2">
            <p className="whitespace-nowrap">
              <b className="block text-lg font-extrabold leading-tight">{fmtKrwShort(j.krw)}</b>
              <span className="text-xs text-muted">면세 {fmtYen(j.taxFreeYen)}</span>
            </p>
            <Saved krw={savedKrw(item)!} rate={japanSaving(item)!} />
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {domesticLabel(base)} {fmtKrwShort(base.krw)}
            {item.retail && item.dutyFree && <span className="whitespace-nowrap"> · 면세점가 {fmtKrwShort(item.dutyFree.krw)}</span>}
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {j.storeName} · {daysAgo(j.observedOn, today)} 확인
          </p>
        </div>
      </Link>
    </li>
  );
}
