import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "../../_components/BackLink";
import { CartBar } from "../../_components/CartBar";
import { CheapestStore } from "../../_components/CheapestStore";
import { PriceCheck } from "../../_components/PriceCheck";
import { Money } from "../../_components/Money";
import { PriceLines } from "../../_components/PriceLines";
import { loadFailNotice, parseImageSource, Thumb } from "../../_components/ui";
import { cityName, DEFAULT_CITY, type City } from "@/market/city";
import { currentCity } from "@/market/currentCity";
import { REFUND_MIN_YEN, refundedYen, withTaxYen, type Market } from "@/market/market";
import { DOMESTIC_CHECKED_ON, notInDutyFree } from "@/market/domestic";
import { popularIds } from "@/market/popular";
import { getMarket } from "@/market/queries";
import { describe } from "@/web/describe";
import { fmtUsd, fmtYen, SUBCATEGORY_LABEL } from "@/web/pricing";
import { googleMapUrl, storePlace } from "@/web/storePlaces";

// 술 화면: 지역 대표가 → 어느 매장이 싼지 → 이 가격이면 사도 되는지 (docs/spec-travel.md §3)
const REFUND_GUIDE = "https://www.mlit.go.jp/kankocho/tax-free/page01_000001_00021.html";
const REFUND_FROM = withTaxYen(REFUND_MIN_YEN, false); // 세금 포함으로 환급받을 수 있는 가장 적은 금액

// 인기 술만 미리 만들고, 나머지는 처음 열 때 만든다
export function generateStaticParams() {
  return popularIds.map((id) => ({ id }));
}

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const res = await getMarket(DEFAULT_CITY); // 이름만 쓴다
  const p = res.ok ? res.data.items.find((i) => i.id === id) : undefined;
  return { title: p ? `${p.nameKo} ${p.volumeMl}ml · 사도돼` : "사도돼" };
}

export default function DetailPage(props: Props) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-32">
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted">불러오는 중…</p>}>
        <DetailBody {...props} />
      </Suspense>
    </main>
  );
}

async function DetailBody({ params }: Props) {
  const [{ id }, city] = await Promise.all([params, currentCity()]);
  const res = await getMarket(city);
  if (!res.ok) return loadFailNotice(res.reason);
  const { items, fxJpy, fxUsd, fxOn } = res.data;
  const item = items.find((i) => i.id === id);
  if (!item) notFound();
  const { market, dutyFree, airports } = item;
  const img = parseImageSource(item.imageSource);
  const about = describe(item);

  return (
    <>
      <header className="pt-3">
        <BackLink href="/picks" />
        <div className="mt-1 flex gap-4 rounded-xl bg-card p-4">
          <div>
            <Thumb src={item.imageUrl} alt={item.nameKo} width={96} height={120} onCard />
            {img && (
              <p className="mt-1 w-24 text-[10px] leading-tight text-muted">
                이미지: {img.url ? <a href={img.url} target="_blank" rel="noopener noreferrer" className="underline">{img.name}</a> : img.name}
              </p>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="tag inline-block">{item.subcategory ? SUBCATEGORY_LABEL[item.subcategory] : { whisky: "위스키", sake: "사케", wine: "와인" }[item.category]}</p>
            <h1 className="mt-1.5 text-xl font-extrabold leading-snug">
              {item.nameKo} <span className="text-sm font-normal text-muted">{item.volumeMl}ml</span>
            </h1>
            {item.nameJa && (
              <p className="text-sm text-muted" lang="ja">
                {item.nameJa}
              </p>
            )}
            <PriceLines id={item.id} city={city} market={market} dutyFreeKrw={dutyFree?.krw ?? null} airport={airports[0]} fxJpy={fxJpy} />
            {market && (
              <p className="mt-1 text-[13px] text-muted">
                환급받으면 <Money yen={refundedYen(market.avgYen)} fxJpy={fxJpy} />
                {market.avgYen < REFUND_FROM && <span className="block text-xs">이 술만 한 병 사면 환급이 안 돼요. 한 매장에서 {fmtYen(REFUND_FROM)}부터예요</span>}
              </p>
            )}
          </div>
        </div>
        {market && <RangeBar market={market} fxJpy={fxJpy} />}
      </header>

      {market ? (
        <>
          <CheapestStore city={city} market={market} fxJpy={fxJpy} />
          {market.shops.length > 1 && <OtherShops city={city} market={market} fxJpy={fxJpy} />}
        </>
      ) : (
        <p className="mt-3 rounded-xl bg-card px-4 py-3 text-sm text-muted">아직 이 술의 {cityName(city)} 매장 가격을 모르고 있어요.</p>
      )}

      {dutyFree && (
        <p className="mt-2 text-xs text-muted">
          국내 면세점가:{" "}
          {dutyFree.url ? (
            <a href={dutyFree.url} target="_blank" rel="noopener noreferrer" className="underline">
              {dutyFree.sourceName}
            </a>
          ) : (
            dutyFree.sourceName
          )}
          {dutyFree.usd != null && ` ${fmtUsd(dutyFree.usd)}`} · 온라인몰 가격이에요
        </p>
      )}

      {!dutyFree && notInDutyFree(item.id)?.krw != null && <p className="mt-2 text-xs text-muted">국내 구매가는 {DOMESTIC_CHECKED_ON}에 확인한 가격이에요. 매장마다 다를 수 있어요.</p>}

      {airports.length > 0 && (
        <p className="mt-2 text-xs text-muted">
          공항 면세점가:{" "}
          {airports.map((a, n) => (
            <span key={a.sourceId}>
              {n > 0 && ", "}
              {a.url ? (
                <a href={a.url} target="_blank" rel="noopener noreferrer" className="underline">
                  {a.label}
                </a>
              ) : (
                a.label
              )}{" "}
              {fmtYen(a.yen)}
              {a.regularYen != null && ` (행사가, 정가 ${fmtYen(a.regularYen)})`}
            </span>
          ))}{" "}
          · {airports[0].on} 확인. 출국할 때 공항에서 사는 가격이에요
        </p>
      )}

      <section className="band">
        <h2 className="section-title">이 가격이면 사도 돼?</h2>
        <p className="mt-0.5 text-sm text-muted">매장에서 본 가격을 넣어 보세요.</p>
        <PriceCheck item={{ id: item.id, nameKo: item.nameKo, volumeMl: item.volumeMl, market, dutyFreeKrw: dutyFree?.krw ?? null }} city={city} fxJpy={fxJpy} planned />
      </section>

      {!about.general && (
        <section className="band">
          <h2 className="section-title">어떤 술인가요?</h2>
          {about.line && <p className="mt-1 font-bold">{about.line}</p>}
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted">맛과 향</dt>
            <dd>{about.taste}</dd>
            <dt className="text-muted">마시는 법</dt>
            <dd>{about.how}</dd>
          </dl>
          <p className="mt-2 text-xs text-muted">AI가 만든 설명이라 실제와 다를 수 있어요.</p>
        </section>
      )}

      <section className="band text-sm">
        <h2 className="section-title">세금은 출국할 때 돌려받아요</h2>
        <p className="mt-1">
          매장에서는 세금 포함 가격을 내고, 공항 세관에서 확인을 받은 뒤 소비세를 환급받아요. 한 매장에서 하루에 {fmtYen(REFUND_FROM)}(세금 별도 {fmtYen(REFUND_MIN_YEN)}) 이상 사야 해요.
        </p>
        <p className="mt-1 text-xs text-muted">
          돌려받는 방법과 수수료는 매장마다 다를 수 있으니 살 때 확인하세요.{" "}
          <a href={REFUND_GUIDE} target="_blank" rel="noopener noreferrer" className="underline">
            일본 관광청 안내
          </a>
        </p>
      </section>

      <footer className="mt-8 text-xs text-muted">
        가격은 바뀔 수 있고 매장에 없을 수도 있어요. {fxOn} 환율 · 1엔 {fxJpy.toFixed(2)}원
      </footer>
      <CartBar fxJpy={fxJpy} fxUsd={fxUsd} />
    </>
  );
}

/** 제일 싼 곳부터 비싼 곳까지에서 평균이 어디쯤인지 */
function RangeBar({ market, fxJpy }: { market: Market; fxJpy: number }) {
  const min = market.shops[0].yen;
  const max = market.shops[market.shops.length - 1].yen;
  if (min === max) return null;
  return (
    <div className="mt-4 px-1 text-xs tabular-nums">
      <div className="relative h-2 rounded-full bg-sand">
        <span className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-paper bg-warm" style={{ left: `${((market.avgYen - min) / (max - min)) * 100}%` }} aria-hidden />
      </div>
      <div className="mt-1.5 flex justify-between text-muted">
        <span>최저 <Money yen={min} fxJpy={fxJpy} /></span>
        <span className="font-semibold text-ink">평균 <Money yen={market.avgYen} fxJpy={fxJpy} /></span>
        <span>최고 <Money yen={max} fxJpy={fxJpy} /></span>
      </div>
    </div>
  );
}

function OtherShops({ city, market, fxJpy }: { city: City; market: Market; fxJpy: number }) {
  const [best, ...rest] = market.shops;
  return (
    <ul className="mt-2 divide-y divide-line rounded-xl border border-line text-sm">
      {rest.map((s) => {
        const place = storePlace(city, s.storeName);
        return (
          <li key={s.storeName} className="flex items-center justify-between gap-2 px-4 py-3">
            <span>
              <b>{s.storeName}</b>{" "}
              {place && (
                <a href={googleMapUrl(place)} target="_blank" rel="noopener noreferrer" className="text-xs text-muted underline">
                  지도
                </a>
              )}
            </span>
            <span className="shrink-0 text-right tabular-nums">
              <b className="text-base"><Money yen={s.yen} fxJpy={fxJpy} /></b>
              <span className="block text-xs text-muted">{s.yen > best.yen ? <>+<Money yen={s.yen - best.yen} fxJpy={fxJpy} /></> : "제일 싼 곳과 같아요"}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
