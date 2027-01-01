import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import catalogJson from "../../../../data/catalog.json";
import { BackLink } from "../../_components/BackLink";
import { CartBar } from "../../_components/CartBar";
import { CheapestStore } from "../../_components/CheapestStore";
import { PriceCheck } from "../../_components/PriceCheck";
import { Chip, LineChart, loadFailNotice, parseImageSource, PriceLines, Thumb } from "../../_components/ui";
import { airportPrices, type AirportPrice } from "@/web/airport";
import { describe } from "@/web/describe";
import { resolvePlace } from "@/web/place";
import { getAirportRows, getProductDetail, type AreaSummary, type HistoryPoint, type StorePrice } from "@/web/queries";
import { googleMapUrl, storePlace } from "@/web/storePlaces";
import { withTax } from "@/web/stores";
import {
  cardPrice,
  kindQuery,
  listPrice,
  parseKind,
  CATEGORIES,
  CITIES,
  cityLabel,
  daysAgo,
  domesticLabel,
  fmtKrw,
  fmtKrwShort,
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

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ city?: string; price?: string }> };

export default function DetailPage(props: Props) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-32">
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted">불러오는 중…</p>}>
        <DetailBody {...props} />
      </Suspense>
    </main>
  );
}

async function DetailBody({ params, searchParams }: Props) {
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const place = await resolvePlace(q.city);
  const japan = isCity(place);
  const [res, airportRes] = await Promise.all([getProductDetail(id, place), getAirportRows()]);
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
  const kind = parseKind(q.price, place);
  const other = kind === "retail" ? "dutyfree" : "retail";
  // 추천이나 사진에서 바로 온 술은 고른 가격이 없을 수 있다. 그때는 다른 가격을 이름과 함께 보여 준다
  const p = cardPrice(item, place, fxJpy, listPrice(item, kind) || !listPrice(item, other) ? kind : other);
  const about = describe(item);
  const typeLabel = item.subcategory ? SUBCATEGORY_LABEL[item.subcategory] : CATEGORIES.find((c) => c.id === item.category)!.label;
  const online = areas.find((a) => a.area === "online");
  const onlineStores = stores.filter((s) => s.area === "online");
  // 공항 가격을 못 읽어도 나머지 화면은 그대로 보여 준다
  const airports = airportRes.ok ? airportPrices(airportRes.data, item.id, stores) : [];

  return (
    <>
      <header className="pt-3">
        <BackLink href={`/?city=${place}${kindQuery(kind, place)}`} />
        <div className="mt-1 flex gap-4 rounded-xl bg-card p-4">
          <div>
            <Thumb src={item.imageUrl} alt={item.nameKo} width={96} height={120} onCard />
            {img && (
              <p className="mt-1 w-24 text-[10px] leading-tight text-muted">
                이미지: {img.url ? <a href={img.url} target="_blank" rel="noopener noreferrer" className="underline">{img.name}</a> : img.name}
              </p>
            )}
          </div>
          <div className="min-w-0">
            <p className="tag inline-block">{typeLabel}</p>
            <h1 className="mt-1.5 text-xl font-extrabold leading-snug">
              {item.nameKo} <span className="text-sm font-normal text-muted">{item.volumeMl}ml</span>
            </h1>
            <p className="text-sm text-muted" lang="ja">
              {item.nameJa}
            </p>
            <p className="mt-2">
              {p.main ? (
                <>
                  <b className="text-2xl font-extrabold leading-tight">{p.main}</b> {p.note && <span className="text-xs text-muted">{p.note}</span>}
                </>
              ) : airports.length > 0 ? (
                <>
                  <b className="text-2xl font-extrabold leading-tight">{fmtYen(airports[0].yen)}</b> <span className="text-xs text-muted">{airports[0].label} 면세점</span>
                </>
              ) : (
                <span className="text-sm text-muted">가격 모으는 중</span>
              )}
            </p>
            <PriceLines lines={p.lines} />
            {item.multiBottle && <p className="mt-1 text-xs text-muted">같은 이름의 병이 여러 개라 가장 싼 병 기준이에요.</p>}
          </div>
        </div>
      </header>

      {japan && <CheapestStore city={cityLabel(place)} stores={cityStores} domestic={d} today={today} />}

      <section className="mt-6">
        <h2 className="section-title">{about.general ? `${typeLabel}, 이런 술이에요` : "어떤 술인가요?"}</h2>
        {about.line && <p className="mt-1 font-bold">{about.line}</p>}
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-sm">
          <dt className="text-muted">맛과 향</dt>
          <dd>{about.taste}</dd>
          <dt className="text-muted">마시는 법</dt>
          <dd>{about.how}</dd>
          <dt className="text-muted">일본에서</dt>
          <dd><Foods names={about.japan} /></dd>
          <dt className="text-muted">집에서</dt>
          <dd><Foods names={about.home} /></dd>
          {about.label && (
            <>
              <dt className="text-muted">라벨 읽기</dt>
              <dd>{about.label}</dd>
            </>
          )}
        </dl>
        <p className="mt-2 text-xs text-muted">
          {about.general ? "이 술만의 설명은 아직 없어 종류 설명을 보여 드려요. " : ""}AI가 만든 설명이라 실제와 다를 수 있어요.
        </p>
      </section>

      <section className="band">
        <h2 className="section-title">가격 확인하고 담기</h2>
        {fxJpy && fxUsd ? (
          <PriceCheck productId={item.id} nameKo={item.nameKo} volumeMl={item.volumeMl} retail={item.retail} dutyFree={item.dutyFree} japanKrw={item.japan?.krw ?? null} fxJpy={fxJpy} fxUsd={fxUsd} place={place} key={place} />
        ) : (
          <p className="mt-1 text-sm text-muted">환율을 아직 불러오지 못했어요.</p>
        )}
      </section>

      {/* 관점 ①: 어디서 보든 국내·면세점·일본 순서로 나란히 (docs/flow-4.8-price-basis.md 3-2) */}
      <section className="band">
        <h2 className="section-title">어디서 사면 얼마예요?</h2>
        <dl className="mt-2 divide-y divide-line rounded-xl border border-line">
          <PriceRow label="국내 판매가" krw={item.retail?.krw}>
            {item.retail && `${item.retail.stores ? `${retailNote(item.retail.stores)} · ` : ""}${daysAgo(item.retail.observedOn, today)} 확인`}
          </PriceRow>
          <PriceRow label="면세점가" krw={item.dutyFree?.krw}>
            {item.dutyFree && (
              <>
                {item.dutyFree.url ? (
                  <a href={item.dutyFree.url} target="_blank" rel="noopener noreferrer" className="underline">
                    {item.dutyFree.sourceName}
                  </a>
                ) : (
                  item.dutyFree.sourceName
                )}{" "}
                {fmtSourcePrice(item.dutyFree.price, item.dutyFree.currency)} · {daysAgo(item.dutyFree.observedOn, today)} 확인
              </>
            )}
          </PriceRow>
          <PriceRow label={`일본 면세가${item.japan ? ` (${cityLabel(item.japan.area ?? place)})` : ""}`} krw={item.japan?.krw}>
            {item.japan && `${item.japan.storeName} ${fmtYen(item.japan.taxFreeYen)} · 세금 포함 ${fmtYen(withTax(item.japan.taxFreeYen))} · ${daysAgo(item.japan.observedOn, today)} 확인`}
          </PriceRow>
        </dl>
        {item.retailPromo && (
          <p className="mt-2 text-xs text-muted">
            국내 판매가는 행사가까지 넣은 가운데 값이에요. 가장 싼 행사가 {fmtKrw(item.retailPromo.krw)} · {daysAgo(item.retailPromo.observedOn, today)} 확인
          </p>
        )}
        <p className="mt-2 text-xs text-muted">면세점가는 출국할 때만 살 수 있는 가격이에요.</p>
        {suggest && (
          <p className="mt-2 rounded-lg bg-warm-tint px-3 py-2.5 text-sm">
            매대 <b className="text-base font-extrabold text-accent">{fmtYen(suggest.taxIncluded)}</b>(세금 포함) 이하면 {domesticLabel(d)}보다 20% 이상 싸요{" "}
            <span className="text-xs text-muted">· 면세 시 {fmtYen(suggest.taxFree)}</span>
          </p>
        )}
      </section>

      {/* 관점 ②: 일본 매장별 가격 */}
      <section className="band">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="section-title">일본 매장 가격</h2>
          {japan && <div className="flex gap-1">
            {CITIES.map((c) => (
              <Chip key={c.id} replace href={`/p/${item.id}?city=${c.id}${kindQuery(kind, c.id)}`} active={c.id === place}>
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
          <p className="mt-2 text-sm text-muted">{cityLabel(place)} 매장 가격은 아직 등록되지 않았어요.</p>
        )}
        {cityArea && <Trend area={cityArea} history={history.filter((h) => h.area === place)} />}
        {otherCities.length > 0 && (
          <p className="mt-3 text-xs text-muted">
            다른 도시 확인된 가격:{" "}
            {otherCities.map((a) => `${cityLabel(a.area)} ${fmtYen(a.best!.priceYen)}(${a.best!.storeName})`).join(" · ")}
          </p>
        )}
        {online?.best && (
          <div className="mt-4">
            <h3 className="text-sm font-bold">일본 온라인 참고가</h3>
            <StoreList stores={onlineStores} today={today} />
          </div>
        )}
        <p className="mt-3 text-xs text-muted">
          적정가 ✓ = 일본 면세가가 {domesticLabel(d)}보다 20% 이상 싸고, 같은 도시에서 확인된 가장 싼 가격의 +10% 안인 가격이에요.
        </p>
      </section>

      {airports.length > 0 && <AirportStores prices={airports} fxJpy={fxJpy} today={today} />}

      {/* 한국 가격 추이 */}
      <DomesticHistory history={history.filter((h) => h.area === "all" && h.domesticKrw != null)} />

      <footer className="mt-10 text-xs text-muted">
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

function PriceRow({ label, krw, children }: { label: string; krw: number | undefined; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
      <dt className="min-w-0 text-sm">
        {label}
        {children && <span className="block text-xs text-muted">{children}</span>}
      </dt>
      <dd className={`shrink-0 tabular-nums ${krw != null ? "text-lg font-extrabold" : "text-sm text-muted"}`}>{krw != null ? fmtKrwShort(krw) : "모으는 중"}</dd>
    </div>
  );
}

function Foods({ names }: { names: string[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {names.map((n) => (
        <li key={n} className="rounded-full bg-card px-2.5 py-0.5 text-[13px]">
          {n}
        </li>
      ))}
    </ul>
  );
}

/** 한국에서 볼 때: 도시를 고르지 않고 가격이 확인된 도시를 모두 보여 준다 */
function KoreaJapanStores({ stores, today }: { stores: StorePrice[]; today: string }) {
  const groups = CITIES.map((c) => ({ ...c, stores: stores.filter((s) => s.area === c.id) })).filter((g) => g.stores.length > 0);
  if (groups.length === 0) return <p className="mt-2 text-sm text-muted">일본 매장 가격은 아직 등록되지 않았어요.</p>;
  return groups.map((g) => (
    <div key={g.id} className="mt-3">
      <h3 className="text-sm font-bold">{g.label}</h3>
      <StoreList stores={g.stores} today={today} />
    </div>
  ));
}

/** 싼 순서. 두 번째부터는 제일 싼 곳과의 차이를 적는다 (세금 포함) */
function StoreList({ stores, today }: { stores: StorePrice[]; today: string }) {
  const list = [...stores].sort((a, b) => a.taxFreeYen - b.taxFreeYen);
  const gap = (s: StorePrice) => withTax(s.taxFreeYen) - withTax(list[0].taxFreeYen);
  const mapUrl = (s: StorePrice) => {
    const p = storePlace(s.area, s.storeName);
    return p && googleMapUrl(p);
  };
  return (
    <>
      <ul className="mt-2 divide-y divide-line rounded-xl border border-line text-sm">
        {list.map((s, i) => (
          <li key={`${s.storeName}-${s.sourceId}`} className="flex items-start justify-between gap-2 p-3">
            <div className="min-w-0">
              <p className="font-bold">
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">
                    {s.storeName}
                  </a>
                ) : (
                  s.storeName
                )}
              </p>
              <p className="text-xs text-muted">
                {daysAgo(s.observedOn, today)} · 면세 {fmtYen(s.taxFreeYen)} = {fmtKrwShort(s.krw)}
                {mapUrl(s) && (
                  <>
                    {" · "}
                    <a href={mapUrl(s)!} target="_blank" rel="noopener noreferrer" className="underline">지도</a>
                  </>
                )}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-base font-extrabold tabular-nums">{fmtYen(s.priceYen)}</p>
              <p className="text-xs">
                {s.fair ? (
                  <span className="badge-fair">적정가 ✓</span>
                ) : null}
              </p>
              {list.length > 1 && (
                <p className="text-xs text-muted">{gap(s) > 0 ? `제일 싼 곳보다 +${fmtYen(gap(s))}` : i === 0 ? `확인된 ${list.length}곳 중 제일 싸요` : "제일 싼 곳과 같아요"}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs text-muted">매장에 없거나 값이 바뀌었을 수 있고, 상자가 있는지에 따라서도 가격이 달라요.</p>
    </>
  );
}

/** 시내 매장 가격과 섞지 않고 따로 보여 준다 (spec §8-⑭) */
function AirportStores({ prices, fxJpy, today }: { prices: AirportPrice[]; fxJpy: number | null; today: string }) {
  return (
    <section className="band">
      <h2 className="section-title">일본 공항 면세점</h2>
      <ul className="mt-2 divide-y divide-line rounded-xl border border-line text-sm">
        {prices.map((p) => (
          <li key={p.sourceId} className="flex items-start justify-between gap-2 p-3">
            <div className="min-w-0">
              <p className="font-bold">
                {p.url ? (
                  <a href={p.url} target="_blank" rel="noopener noreferrer" className="underline">
                    {p.label} 면세점
                  </a>
                ) : (
                  `${p.label} 면세점`
                )}
              </p>
              <p className="text-xs text-muted">{daysAgo(p.on, today)} 확인{p.regularYen != null && ` · 행사가, 정가 ${fmtYen(p.regularYen)}`}</p>
              {p.city && <p className="mt-0.5 text-xs">{cityGapText(p.city)}</p>}
            </div>
            <div className="shrink-0 text-right">
              <p className="text-base font-extrabold tabular-nums">{fmtYen(p.yen)}</p>
              {fxJpy && <p className="text-xs text-muted">{fmtKrwShort(p.yen * fxJpy)}</p>}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs text-muted">출국할 때 공항에서 사는 면세 가격이에요. 시내는 면세를 받았을 때의 가격으로 견줬어요.</p>
    </section>
  );
}

function cityGapText({ label, gapYen }: { label: string; gapYen: number }) {
  if (gapYen === 0) return `${label} 시내와 같아요`;
  return gapYen > 0 ? <>{label} 시내가 <b>{fmtYen(gapYen)}</b> 싸요</> : <>{label} 시내보다 <b>{fmtYen(-gapYen)}</b> 싸요</>;
}

function Trend({ area, history }: { area: AreaSummary; history: HistoryPoint[] }) {
  const pts = history.filter((h) => h.bestKrw != null && h.bestTaxFreeYen != null);
  if (pts.length < TREND_MIN_DAYS) {
    return <p className="mt-3 text-xs text-muted">시세는 2주 이상 쌓이면 보여요 (지금 {pts.length}일).</p>;
  }
  return (
    <div className="mt-4">
      <h3 className="text-sm font-bold">시세 (확인된 매장 중 싼 곳)</h3>
      <LineChart
        series={[
          { label: "엔화(면세)", points: pts.map((h) => ({ date: h.date, value: h.bestTaxFreeYen! })), className: "stroke-muted", format: fmtYen },
          { label: "원화", points: pts.map((h) => ({ date: h.date, value: h.bestKrw! })), className: "stroke-accent", format: fmtKrwShort },
        ]}
      />
      {area.trend && <p className="mt-1 text-xs text-muted">{trendSentence(area.trend)}</p>}
    </div>
  );
}

function DomesticHistory({ history }: { history: HistoryPoint[] }) {
  if (history.length === 0) return null;
  return (
    <section className="band">
      <h2 className="section-title">한국 가격 추이</h2>
      {history.length < TREND_MIN_DAYS ? (
        <p className="mt-1 text-xs text-muted">추이는 2주 이상 쌓이면 보여요 (지금 {history.length}일).</p>
      ) : (
        <LineChart
          series={[{ label: "면세점가·국내 판매가 중 싼 쪽", points: history.map((h) => ({ date: h.date, value: h.domesticKrw! })), className: "stroke-warm", format: fmtKrwShort }]}
        />
      )}
    </section>
  );
}

