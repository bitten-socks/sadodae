"use client";

import Link, { useLinkStatus } from "next/link";
import type { City } from "@/market/city";
import type { MarketItem } from "@/market/queries";
import { rememberListLink } from "./BackLink";
import { PriceLines } from "./PriceLines";
import { Thumb } from "./ui";

/** 추천 카드: 지역 대표가와 국내 면세점가. 누르면 술 화면으로 간다. */
export function ProductCard({ item, city, fxJpy }: { city: City; item: MarketItem; fxJpy: number }) {
  const href = `/p/${item.id}`;
  return (
    <li className="rounded-xl border border-line">
      <Link href={href} prefetch={false} onClick={() => rememberListLink(href)} className="flex gap-3 p-3">
        <Thumb src={item.imageUrl} alt={item.nameKo} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[15px] font-bold leading-snug">
              {item.nameKo} <span className="text-[13px] font-normal text-muted">{item.volumeMl}ml</span>
            </p>
            <Arrow />
          </div>
          <PriceLines id={item.id} city={city} market={item.market} dutyFreeKrw={item.dutyFree?.krw ?? null} airport={item.airports[0]} fxJpy={fxJpy} />
        </div>
      </Link>
    </li>
  );
}

/** 여는 동안에는 도는 표시로 바뀐다 */
export function Arrow() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span role="status" aria-label="여는 중" className="mt-0.5 size-4 shrink-0 animate-spin rounded-full border-2 border-outline border-t-ink" />
  ) : (
    <svg viewBox="0 0 24 24" className="mt-0.5 size-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}
