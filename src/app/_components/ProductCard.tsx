import Link from "next/link";
import {
  CITIES,
  daysAgo,
  fmtKrwShort,
  fmtPct,
  fmtSourcePrice,
  fmtYen,
  suggestedYen,
  type City,
  type ListItem,
} from "@/web/pricing";
import { PriceCheck } from "./PriceCheck";
import { Thumb } from "./ui";

const cityLabel = (c: City) => CITIES.find((x) => x.id === c)?.label ?? c;

/** 국내 가격표 카드. 누르면 펼쳐져 매대 가격 입력·담기가 나온다(<details>, JS 없이 펼침). */
export function ProductCard({ item, fxJpy, today, city }: { item: ListItem; fxJpy: number | null; today: string; city: City }) {
  const d = item.domestic;
  const suggest = d && fxJpy ? suggestedYen(d.krw, fxJpy) : null;
  const j = item.japan;
  const otherCities = item.japanCities.filter((c) => c !== city);
  return (
    <li className="rounded-xl border border-neutral-200 dark:border-neutral-800">
      <details className="group">
        <summary className="flex cursor-pointer list-none gap-3 p-3 [&::-webkit-details-marker]:hidden">
          <Thumb src={item.imageUrl} alt={item.nameKo} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold leading-snug">
                {item.nameKo} <span className="text-sm font-normal text-neutral-500">{item.volumeMl}ml</span>
              </p>
              <span className="mt-0.5 shrink-0 text-xs text-neutral-400 transition group-open:rotate-180" aria-hidden>
                ▾
              </span>
            </div>
            <p className="truncate text-xs text-neutral-500" lang="ja">
              {item.nameJa}
            </p>

            {d ? (
              <p className="mt-1.5 text-sm">
                국내 최저 <b className="text-base">{fmtKrwShort(d.krw)}</b>{" "}
                <span className="text-xs text-neutral-500">
                  {d.sourceName} {fmtSourcePrice(d.price, d.currency)}
                </span>
              </p>
            ) : (
              <p className="mt-1.5 text-sm text-neutral-500">국내 가격 확인 중</p>
            )}

            {suggest && (
              <p className="mt-0.5 text-sm text-emerald-700 dark:text-emerald-400">
                매대 <b>{fmtYen(suggest.taxIncluded)}</b> 이하면 20%↓{" "}
                <span className="text-xs text-neutral-500">(면세 시 {fmtYen(suggest.taxFree)})</span>
              </p>
            )}

            {j && (
              <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
                {cityLabel(city)} 최근 {fmtYen(j.priceYen)} · {j.storeName} · {daysAgo(j.observedOn, today)}
                {j.status === "fair" && <span className="ml-1 font-semibold text-emerald-700 dark:text-emerald-400">적정가 ✓</span>}
                {j.status === "not_fair" && j.savingsRate != null && (
                  <span className="ml-1">국내 대비 {j.savingsRate >= 0 ? `${fmtPct(j.savingsRate)}↓` : `${fmtPct(-j.savingsRate)}↑`}</span>
                )}
              </p>
            )}
            {!j && otherCities.length > 0 && (
              <p className="mt-0.5 text-xs text-neutral-500">일본 가격: {otherCities.map(cityLabel).join("·")}에 있음</p>
            )}

            {(item.isLimited || item.multiBottle) && (
              <div className="mt-1.5 flex flex-wrap gap-1 text-[11px]">
                {item.isLimited && <span className="rounded bg-orange-50 px-1.5 py-0.5 text-orange-700 dark:bg-orange-950 dark:text-orange-300">🔥 한정·인기</span>}
                {item.multiBottle && (
                  <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">여러 병 묶음 · 최저가 기준</span>
                )}
              </div>
            )}
          </div>
        </summary>
        <div className="px-3 pb-3">
          {fxJpy ? (
            <PriceCheck productId={item.id} nameKo={item.nameKo} volumeMl={item.volumeMl} domesticKrw={d?.krw ?? null} fxJpy={fxJpy} />
          ) : (
            <p className="text-xs text-neutral-500">환율을 아직 불러오지 못했어요.</p>
          )}
          <Link href={`/p/${item.id}?city=${city}`} className="mt-2 block text-center text-sm text-neutral-600 underline dark:text-neutral-400">
            상세 보기 (매장별 가격·시세)
          </Link>
        </div>
      </details>
    </li>
  );
}
