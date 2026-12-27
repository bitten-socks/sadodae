"use client";

import Link from "next/link";
import { memo, useState } from "react";
import {
  basisOf,
  cityLabel,
  daysAgo,
  domesticLabel,
  fmtKrwShort,
  fmtPct,
  fmtSourcePrice,
  fmtYen,
  isCity,
  retailNote,
  suggestedYen,
  type CardItem,
  type Place,
} from "@/web/pricing";
import { rememberListLink } from "./BackLink";
import { PriceCheck } from "./PriceCheck";
import { Thumb } from "./ui";

/** 국내 가격표 카드. 누르면 펼쳐져 가격 입력·담기가 나온다. 목록이 길어 펼치기 전에는 입력칸을 만들지 않는다. */
export const ProductCard = memo(function ProductCard({ item, fxJpy, fxUsd, today, place, anchor }: { item: CardItem; fxJpy: number | null; fxUsd: number | null; today: string; place: Place; anchor?: string }) {
  const [opened, setOpened] = useState(false);
  const korea = place === "korea";
  const japan = isCity(place);
  const href = `/p/${item.id}?city=${place}`;
  const d = basisOf(item);
  // 지금 사는 곳의 가격을 먼저
  const prices = (place === "dutyfree" ? [item.dutyFree, item.retail] : [item.retail, item.dutyFree]).filter((x) => x != null);
  const suggest = japan && d && fxJpy ? suggestedYen(d.krw, fxJpy) : null;
  const j = item.japan;
  const otherCities = !japan ? [] : item.japanCities.filter((c) => c !== place);
  return (
    // 화면 밖 카드는 그리기를 미룬다 (content-visibility). 높이는 한 번 그린 뒤 기억한다
    <li
      id={anchor}
      className="scroll-mt-28 rounded-xl border border-line [contain-intrinsic-size:auto_146px] [content-visibility:auto]"
    >
      <details className="group" onToggle={(e) => e.currentTarget.open && setOpened(true)}>
        <summary className="flex cursor-pointer list-none gap-3 p-3 [&::-webkit-details-marker]:hidden">
          <Thumb src={item.imageUrl} alt={item.nameKo} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[15px] font-bold leading-snug">
                {item.nameKo} <span className="text-[13px] font-normal text-muted">{item.volumeMl}ml</span>
              </p>
              <svg viewBox="0 0 24 24" className="mt-0.5 size-4 shrink-0 text-muted transition group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M6 9l6 6 6-6" />
              </svg>
            </div>
            {item.nameJa && (
              <p className="truncate text-xs text-muted" lang="ja">
                {item.nameJa}
              </p>
            )}

            {prices.length > 0 ? (
              <div className="mt-1.5 text-sm">
                {prices.map((x) => (
                  <p key={x.currency}>
                    <span className="text-xs text-muted">{domesticLabel(x)}</span> <b className="text-base font-extrabold">{fmtKrwShort(x.krw)}</b>{" "}
                    {x.stores && <span className="text-xs text-muted">{retailNote(x.stores)}</span>}
                    {x.currency !== "KRW" && (
                      <span className="text-xs text-muted">
                        {x.sourceName} {fmtSourcePrice(x.price, x.currency)}
                      </span>
                    )}
                  </p>
                ))}
                {korea && !item.retail && <p className="text-xs text-muted">국내 판매가는 모으는 중</p>}
              </div>
            ) : (
              <p className="mt-1.5 text-sm text-muted">국내 가격 확인 중</p>
            )}

            {suggest && (
              <p className="mt-0.5 text-[13px]">
                매대 <b className="text-accent">{fmtYen(suggest.taxIncluded)}</b> 이하면 {domesticLabel(d)}보다 <b className="text-accent">20%↓</b>{" "}
                <span className="text-xs text-muted">(면세 시 {fmtYen(suggest.taxFree)})</span>
              </p>
            )}

            {!japan && j && (
              <p className="mt-0.5 text-sm">
                <span className="text-xs text-muted">일본 면세가</span> <b className="font-extrabold">{fmtKrwShort(j.krw)}</b>{" "}
                <span className="text-xs text-muted">
                  {fmtYen(j.taxFreeYen)} · {cityLabel(j.area ?? "")} · {daysAgo(j.observedOn, today)}
                </span>
              </p>
            )}
            {japan && j && (
              <p className="mt-0.5 text-xs text-muted">
                {cityLabel(place)} 최근 {fmtYen(j.priceYen)} · {j.storeName} · {daysAgo(j.observedOn, today)}
                {j.status === "fair" && <span className="badge-fair ml-1">적정가 ✓</span>}
                {j.status === "not_fair" && j.savingsRate != null && (
                  <span className="ml-1">{domesticLabel(d)}보다 {j.savingsRate >= 0 ? `${fmtPct(j.savingsRate)}↓` : `${fmtPct(-j.savingsRate)}↑`}</span>
                )}
              </p>
            )}
            {!j && otherCities.length > 0 && (
              <p className="mt-0.5 text-xs text-muted">일본 가격: {otherCities.map(cityLabel).join("·")}에 있음</p>
            )}

            {(item.isLimited || item.multiBottle) && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {item.isLimited && <span className="tag-warm">한정·인기</span>}
                {item.multiBottle && (
                  <span className="tag">여러 병 묶음 · 확인된 싼 병 기준</span>
                )}
              </div>
            )}
          </div>
        </summary>
        {opened && <div className="px-3 pb-3">
          {fxJpy && fxUsd ? (
            <PriceCheck productId={item.id} nameKo={item.nameKo} volumeMl={item.volumeMl} retail={item.retail} dutyFree={item.dutyFree} japanKrw={j?.krw ?? null} fxJpy={fxJpy} fxUsd={fxUsd} place={place} key={place} />
          ) : (
            <p className="text-xs text-muted">환율을 아직 불러오지 못했어요.</p>
          )}
          <Link href={href} onClick={() => rememberListLink(href)} className="mt-1 block py-2 text-center text-sm font-semibold text-muted underline underline-offset-4">
            상세 보기 (매장별 가격·시세)
          </Link>
        </div>}
      </details>
    </li>
  );
});
