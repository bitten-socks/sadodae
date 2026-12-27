"use client";

import Link, { useLinkStatus } from "next/link";
import { memo } from "react";
import { cardPrice, type CardItem, type Place } from "@/web/pricing";
import { rememberListLink } from "./BackLink";
import { Thumb } from "./ui";

/** 목록 카드: 고른 가격 하나와 비교 한 줄. 누르면 설명·가격 입력·담기가 있는 술 화면으로 간다. */
export const ProductCard = memo(function ProductCard({ item, fxJpy, place, anchor }: { item: CardItem; fxJpy: number | null; place: Place; anchor?: string }) {
  const href = `/p/${item.id}?city=${place}`;
  const p = cardPrice(item, place, fxJpy);
  return (
    // 화면 밖 카드는 그리기를 미룬다 (content-visibility). 높이는 한 번 그린 뒤 기억한다
    <li id={anchor} className="scroll-mt-28 rounded-xl border border-line [contain-intrinsic-size:auto_112px] [content-visibility:auto]">
      {/* 목록이 길어 미리 받지 않는다 */}
      <Link href={href} prefetch={false} onClick={() => rememberListLink(href)} className="flex gap-3 p-3">
        <Thumb src={item.imageUrl} alt={item.nameKo} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[15px] font-bold leading-snug">
              {item.nameKo} <span className="text-[13px] font-normal text-muted">{item.volumeMl}ml</span>
            </p>
            <Arrow />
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
              {item.multiBottle && <span className="tag">여러 병 묶음 · 확인된 싼 병 기준</span>}
            </div>
          )}
        </div>
      </Link>
    </li>
  );
});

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
