"use client";

import Link from "next/link";
import { memo, useState } from "react";
import {
  basisOf,
  cardPrice,
  cityLabel,
  daysAgo,
  domesticLabel,
  fmtKrwShort,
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
  const japan = isCity(place);
  const href = `/p/${item.id}?city=${place}`;
  const d = basisOf(item);
  const p = cardPrice(item, place, fxJpy);
  const suggest = japan && d && fxJpy ? suggestedYen(d.krw, fxJpy) : null;
  const j = item.japan;
  const otherCities = !japan ? [] : item.japanCities.filter((c) => c !== place);
  return (
    // 화면 밖 카드는 그리기를 미룬다 (content-visibility). 높이는 한 번 그린 뒤 기억한다
    <li
      id={anchor}
      className="scroll-mt-28 rounded-xl border border-line [contain-intrinsic-size:auto_112px] [content-visibility:auto]"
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

            <p className="mt-1.5">
              {p.main ? (
                <>
                  <b className="text-lg font-extrabold leading-tight">{p.main}</b> {p.note && <span className="text-xs text-muted">{p.note}</span>}
                  {p.fair && <span className="badge-fair ml-1.5 align-[2px]">적정가 ✓</span>}
                </>
              ) : (
                <span className="text-sm text-muted">가격 모으는 중</span>
              )}
            </p>
            {p.line && <p className={`text-[13px] ${p.good ? "font-semibold text-accent" : "text-muted"}`}>{p.line}</p>}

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
          {/* 가격의 출처·확인한 날·세금 */}
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-line pt-3 text-[13px]">
            {[item.dutyFree, item.retail].map(
              (x) =>
                x && (
                  <Row key={x.currency} label={domesticLabel(x)} value={fmtKrwShort(x.krw)}>
                    {x.stores ? `${retailNote(x.stores)} · ` : x.currency !== "KRW" && `${fmtSourcePrice(x.price, x.currency)} · ${x.sourceName} · `}
                    {daysAgo(x.observedOn, today)}
                  </Row>
                ),
            )}
            {j && (
              <Row label={`${cityLabel(j.area ?? place)} 매장`} value={fmtYen(j.priceYen)}>
                면세 {fmtYen(j.taxFreeYen)} ({fmtKrwShort(j.krw)}) · {j.storeName} · {daysAgo(j.observedOn, today)}
              </Row>
            )}
            {suggest && (
              <Row label="추천 가격" value={`${fmtYen(suggest.taxIncluded)} 이하`}>
                세금 포함 · 면세 시 {fmtYen(suggest.taxFree)} · {domesticLabel(d)}보다 20% 저렴
              </Row>
            )}
            {!j && otherCities.length > 0 && (
              <Row label="일본 가격" value={otherCities.map(cityLabel).join("·")}>
                에서 확인됨
              </Row>
            )}
          </dl>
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

function Row({ label, value, children }: { label: string; value: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd>
        <b>{value}</b> <span className="text-xs text-muted">{children}</span>
      </dd>
    </>
  );
}
