import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import catalogJson from "../../../../data/catalog.json";
import { BackLink } from "../../_components/BackLink";
import { CartBar } from "../../_components/CartBar";
import { PriceCheck } from "../../_components/PriceCheck";
import { Chip, LineChart, loadFailNotice, parseImageSource, Thumb } from "../../_components/ui";
import { resolvePlace } from "@/web/place";
import { getProductDetail, type AreaSummary, type HistoryPoint, type StorePrice } from "@/web/queries";
import {
  CATEGORIES,
  CITIES,
  cityLabel,
  daysAgo,
  domesticLabel,
  fmtKrw,
  fmtKrwShort,
  fmtPct,
  fmtSourcePrice,
  fmtYen,
  isCity,
  retailNote,
  suggestedYen,
  SUBCATEGORY_LABEL,
  trendSentence,
} from "@/web/pricing";

// 상세: 국내 비교(관점 ①) + 일본 매장별 가격·시세(관점 ②)
const TREND_MIN_DAYS = 14;

// 첫 100종만 미리 만들고, 나머지는 처음 열 때 만든다
export function generateStaticParams() {
  return (catalogJson as { id: string }[]).map((p) => ({ id: p.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  let p = (catalogJson as { id: string; nameKo: string; volumeMl: number }[]).find((x) => x.id === id);
  if (!p) {
    // 자동 등록한 술은 DB에만 있다
    const res = await getProductDetail(id, "fukuoka");
    p = res.ok ? res.data?.item : undefined;
  }
  return { title: p ? `${p.nameKo} ${p.volumeMl}ml · 사도돼` : "사도돼" };
}

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ city?: string }> };

export default function DetailPage(props: Props) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-32">
      <Suspense fallback={<p className="py-10 text-center text-sm text-neutral-500">불러오는 중…</p>}>
        <DetailBody {...props} />
      </Suspense>
    </main>
  );
}

async function DetailBody({ params, searchParams }: Props) {
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const { place } = await resolvePlace(q.city);
  const japan = isCity(place);
  const res = await getProductDetail(id, place);
  if (!res.ok) return loadFailNotice(res.reason);
  if (!res.data) notFound();
  const { item, areas, stores, history, fxJpy, fxUsd, computedOn } = res.data;
  const today = computedOn ?? "";
  const d = item.domestic;
  const suggest = japan && d && fxJpy ? suggestedYen(d.krw, fxJpy) : null;
  const img = parseImageSource(item.imageSource);
  const cityArea = areas.find((a) => a.area === place);
  const cityStores = stores.filter((s) => s.area === place);
  const otherCities = !japan ? [] : areas.filter((a) => a.area !== place && a.area !== "all" && a.area !== "online" && a.best);
  const online = areas.find((a) => a.area === "online");
  const onlineStores = stores.filter((s) => s.area === "online");

  return (
    <>
      <header className="pt-6">
        <BackLink href={`/?city=${place}`} />
        <div className="mt-3 flex gap-3">
          <div>
            <Thumb src={item.imageUrl} alt={item.nameKo} size={96} />
            {img && (
              <p className="mt-1 w-24 text-[10px] leading-tight text-neutral-400">
                이미지: {img.url ? <a href={img.url} target="_blank" rel="noopener noreferrer" className="underline">{img.name}</a> : img.name}
              </p>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs text-neutral-500">{item.subcategory ? SUBCATEGORY_LABEL[item.subcategory] : CATEGORIES.find((c) => c.id === item.category)?.label}</p>
            <h1 className="text-lg font-bold leading-snug">
              {item.nameKo} <span className="text-sm font-normal text-neutral-500">{item.volumeMl}ml</span>
            </h1>
            <p className="text-sm text-neutral-500" lang="ja">
              {item.nameJa}
            </p>
            {item.multiBottle && <p className="mt-1 text-xs text-neutral-500">같은 이름의 병이 여러 개라 가장 싼 병 기준이에요.</p>}
          </div>
        </div>
      </header>

      {/* 관점 ①: 국내 비교 */}
      <section className="mt-5">
        <h2 className="font-semibold">국내에서 사면</h2>
        {d ? (
          <div className="mt-1 text-sm">
            {[item.retail, item.dutyFree].map(
              (x) =>
                x && (
                  <p key={x.currency}>
                    {domesticLabel(x)} <b className="text-lg">{fmtKrw(x.krw)}</b>{" "}
                    <span className="text-neutral-500">
                      {x.stores ? (
                        retailNote(x.stores)
                      ) : x.url ? (
                        <a href={x.url} target="_blank" rel="noopener noreferrer" className="underline">
                          {x.sourceName}
                        </a>
                      ) : (
                        x.sourceName
                      )}{" "}
                      {x.currency !== "KRW" && `${fmtSourcePrice(x.price, x.currency)} `}· {daysAgo(x.observedOn, today)} 확인
                    </span>
                  </p>
                ),
            )}
            {item.retailPromo && (
              <p className="text-xs text-neutral-500">
                행사가 {fmtKrw(item.retailPromo.krw)}도 있었어요 · {daysAgo(item.retailPromo.observedOn, today)} 확인
              </p>
            )}
            {!item.retail && <p className="text-xs text-neutral-500">마트·주류점 판매가는 모으는 중이에요. 면세점가는 출국할 때만 살 수 있는 가격이에요.</p>}
            {item.domestic90d && item.domestic90d.days > 1 && (
              <p className="mt-0.5 text-xs text-neutral-500">
                최근 90일 중 {item.domestic90d.days}일 확인 · {fmtKrwShort(item.domestic90d.minKrw)}~{fmtKrwShort(item.domestic90d.maxKrw)}
              </p>
            )}
            {suggest && (
              <p className="mt-1 text-emerald-700 dark:text-emerald-400">
                매대 <b>{fmtYen(suggest.taxIncluded)}</b>(세금 포함) 이하면 {domesticLabel(d)}보다 20% 이상 싸요{" "}
                <span className="text-xs text-neutral-500">· 면세 시 {fmtYen(suggest.taxFree)}</span>
              </p>
            )}
          </div>
        ) : (
          <p className="mt-1 text-sm text-neutral-500">국내 가격을 아직 모으지 못했어요.</p>
        )}
        {fxJpy && fxUsd && <PriceCheck productId={item.id} nameKo={item.nameKo} volumeMl={item.volumeMl} retail={item.retail} dutyFree={item.dutyFree} japanKrw={item.japan?.krw ?? null} fxJpy={fxJpy} fxUsd={fxUsd} place={place} key={place} />}
      </section>

      {/* 관점 ②: 일본 매장별 가격 */}
      <section className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">일본 매장 가격</h2>
          {japan && <div className="flex gap-1">
            {CITIES.map((c) => (
              <Chip key={c.id} replace href={`/p/${item.id}?city=${c.id}`} active={c.id === place}>
                {c.label}
              </Chip>
            ))}
          </div>}
        </div>
        {!japan ? (
          <KoreaJapanStores stores={stores} today={today} />
        ) : cityStores.length > 0 ? (
          <StoreList stores={cityStores} today={today} />
        ) : (
          <p className="mt-2 text-sm text-neutral-500">{cityLabel(place)} 매장 가격은 아직 등록되지 않았어요.</p>
        )}
        {cityArea && <Trend area={cityArea} history={history.filter((h) => h.area === place)} />}
        {otherCities.length > 0 && (
          <p className="mt-3 text-xs text-neutral-600 dark:text-neutral-400">
            다른 도시 확인된 가격:{" "}
            {otherCities.map((a) => `${cityLabel(a.area)} ${fmtYen(a.best!.priceYen)}(${a.best!.storeName})`).join(" · ")}
          </p>
        )}
        {online?.best && (
          <div className="mt-4">
            <h3 className="text-sm font-medium">일본 온라인 참고가</h3>
            <StoreList stores={onlineStores} today={today} />
          </div>
        )}
        <p className="mt-3 text-xs text-neutral-500">
          적정가 ✓ = 일본 면세가가 {domesticLabel(d)}보다 20% 이상 싸고, 같은 도시에서 확인된 가장 싼 가격의 +10% 안인 가격이에요.
        </p>
      </section>

      {/* 국내 가격 추이 */}
      <DomesticHistory history={history.filter((h) => h.area === "all" && h.domesticKrw != null)} />

      <footer className="mt-10 text-xs text-neutral-500">
        {computedOn && fxJpy && fxUsd && (
          <p>
            {computedOn} 기준 · 1엔 {fxJpy.toFixed(2)}원 · 1달러 {Math.round(fxUsd).toLocaleString("ko-KR")}원 · 가격은 바뀔 수 있어요
          </p>
        )}
      </footer>
      {fxJpy && fxUsd && <CartBar fxJpy={fxJpy} fxUsd={fxUsd} korea={place === "korea"} />}
    </>
  );
}

/** 한국에서 볼 때: 도시를 고르지 않고 가격이 확인된 도시를 모두 보여 준다 */
function KoreaJapanStores({ stores, today }: { stores: StorePrice[]; today: string }) {
  const groups = CITIES.map((c) => ({ ...c, stores: stores.filter((s) => s.area === c.id) })).filter((g) => g.stores.length > 0);
  if (groups.length === 0) return <p className="mt-2 text-sm text-neutral-500">일본 매장 가격은 아직 등록되지 않았어요.</p>;
  return groups.map((g) => (
    <div key={g.id} className="mt-3">
      <h3 className="text-sm font-medium">{g.label}</h3>
      <StoreList stores={g.stores} today={today} />
    </div>
  ));
}

function StoreList({ stores, today }: { stores: StorePrice[]; today: string }) {
  return (
    <ul className="mt-2 divide-y divide-neutral-200 rounded-xl border border-neutral-200 text-sm dark:divide-neutral-800 dark:border-neutral-800">
      {stores.map((s) => (
        <li key={`${s.storeName}-${s.sourceId}`} className="flex items-start justify-between gap-2 p-3">
          <div className="min-w-0">
            <p className="font-medium">
              {s.url ? (
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">
                  {s.storeName}
                </a>
              ) : (
                s.storeName
              )}
            </p>
            <p className="text-xs text-neutral-500">
              {daysAgo(s.observedOn, today)} · 면세 {fmtYen(s.taxFreeYen)} = {fmtKrwShort(s.krw)}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="font-semibold tabular-nums">{fmtYen(s.priceYen)}</p>
            <p className="text-xs">
              {s.fair ? (
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">적정가 ✓</span>
              ) : !s.withinCity ? (
                <span className="text-neutral-500">확인된 싼 가격보다 10%↑</span>
              ) : s.savingsRate != null ? (
                <span className="text-neutral-500">국내 대비 {s.savingsRate >= 0 ? `${fmtPct(s.savingsRate)}↓` : `${fmtPct(-s.savingsRate)}↑`}</span>
              ) : null}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Trend({ area, history }: { area: AreaSummary; history: HistoryPoint[] }) {
  const pts = history.filter((h) => h.bestKrw != null && h.bestTaxFreeYen != null);
  if (pts.length < TREND_MIN_DAYS) {
    return <p className="mt-3 text-xs text-neutral-500">시세는 2주 이상 쌓이면 보여요 (지금 {pts.length}일).</p>;
  }
  return (
    <div className="mt-4">
      <h3 className="text-sm font-medium">시세 (확인된 매장 중 싼 곳)</h3>
      <LineChart
        series={[
          { label: "엔화(면세)", points: pts.map((h) => ({ date: h.date, value: h.bestTaxFreeYen! })), className: "stroke-neutral-400", format: fmtYen },
          { label: "원화", points: pts.map((h) => ({ date: h.date, value: h.bestKrw! })), className: "stroke-emerald-600", format: fmtKrwShort },
        ]}
      />
      {area.trend && <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">{trendSentence(area.trend)}</p>}
    </div>
  );
}

function DomesticHistory({ history }: { history: HistoryPoint[] }) {
  if (history.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="font-semibold">국내 가격 추이</h2>
      {history.length < TREND_MIN_DAYS ? (
        <p className="mt-1 text-xs text-neutral-500">추이는 2주 이상 쌓이면 보여요 (지금 {history.length}일).</p>
      ) : (
        <LineChart
          series={[{ label: "국내 가격(면세점 포함)", points: history.map((h) => ({ date: h.date, value: h.domesticKrw! })), className: "stroke-sky-600", format: fmtKrwShort }]}
        />
      )}
    </section>
  );
}

