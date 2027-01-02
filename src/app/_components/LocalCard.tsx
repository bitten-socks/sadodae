"use client";

import Link from "next/link";
import type { City } from "@/market/city";
import type { LocalDrink } from "@/market/local";
import type { MarketItem } from "@/market/queries";
import { rememberListLink } from "./BackLink";
import { Arrow } from "./ProductCard";
import { PriceLines } from "./PriceLines";
import { Thumb } from "./ui";

/** 지역 술 카드. 등록된 술(item)만 누를 수 있고, 아는 가격이 있으면 추천 카드와 같은 가격 줄을 보인다 */
export function LocalCard({ drink: d, item, city, fxJpy }: { drink: LocalDrink; item: MarketItem | null; city: City; fxJpy: number }) {
  const href = item ? `/p/${item.id}` : null;
  const priced = item && (item.market || item.dutyFree || item.airports.length > 0);
  const body = (
    <>
      <Thumb src={item?.imageUrl ?? null} alt={d.nameKo} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="text-[15px] font-bold leading-snug">
            {d.nameKo} {d.volumeMl && <span className="text-[13px] font-normal text-muted">{d.volumeMl}ml</span>}
          </p>
          {href && <Arrow />}
        </div>
        <p lang="ja" className="text-sm">
          {d.nameJa}
        </p>
        <p className="mt-0.5 text-xs text-muted">
          <b className="font-semibold text-ink">{d.place}</b> · {d.maker} · {d.kind === "sake" ? "사케" : "일본소주"}
        </p>
        <p className="mt-1.5 break-keep text-[13px] leading-snug">{d.line}</p>
        {priced ? (
          <PriceLines id={item.id} city={city} market={item.market} dutyFreeKrw={item.dutyFree?.krw ?? null} airport={item.airports[0]} fxJpy={fxJpy} />
        ) : (
          <p className="mt-1.5 text-xs text-muted">가격 조사 중</p>
        )}
      </div>
    </>
  );
  return (
    <li className="rounded-xl border border-line">
      {href ? (
        <Link href={href} prefetch={false} onClick={() => rememberListLink(href)} className="flex gap-3 p-3">
          {body}
        </Link>
      ) : (
        <div className="flex gap-3 p-3">{body}</div>
      )}
    </li>
  );
}
