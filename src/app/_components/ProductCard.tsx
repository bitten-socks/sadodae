"use client";

import Link, { useLinkStatus } from "next/link";
import { savedVsDutyFree } from "@/market/market";
import type { MarketItem } from "@/market/queries";
import { fmtKrwShort, fmtYen } from "@/web/pricing";
import { rememberListLink } from "./BackLink";
import { MarketLabel, Thumb } from "./ui";

/** 추천 카드: 오사카 시세와 제일 싼 매장. 누르면 술 화면으로 간다. */
export function ProductCard({ item, fxJpy }: { item: MarketItem; fxJpy: number }) {
  const href = `/p/${item.id}`;
  const { market } = item;
  const saved = savedVsDutyFree(market.avgYen, item.dutyFree?.krw ?? null, fxJpy);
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
          <p className="mt-1">
            <b className="text-lg font-extrabold leading-tight">{fmtKrwShort(market.avgYen * fxJpy)}</b>{" "}
            <span className="text-xs text-muted">
              <MarketLabel market={market} /> {fmtYen(market.avgYen)}
            </span>
          </p>
          <p className="text-[13px] text-muted">
            {market.shops.length > 1 ? `제일 싼 곳 ${market.shops[0].storeName} ${fmtYen(market.shops[0].yen)}` : market.shops[0].storeName}
          </p>
          {saved != null &&
            (saved > 0 ? (
              <p className="mt-1.5"><span className="tag-warm">면세점보다 {fmtKrwShort(saved)} 싸요</span></p>
            ) : (
              <p className="text-[13px] text-muted">한국 면세점이 {fmtKrwShort(-saved)} 더 싸요</p>
            ))}
        </div>
      </Link>
    </li>
  );
}

/** 여는 동안에는 도는 표시로 바뀐다 */
function Arrow() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span role="status" aria-label="여는 중" className="mt-0.5 size-4 shrink-0 animate-spin rounded-full border-2 border-outline border-t-ink" />
  ) : (
    <svg viewBox="0 0 24 24" className="mt-0.5 size-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}
