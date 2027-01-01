"use client";

// 가격 확인 결과 한 병: 답 → 지역 대표가 → 국내 면세점가 → 제일 싼 매장 → 설명
import Link from "next/link";
import type { City } from "@/market/city";
import type { DrinkInfo } from "@/market/queries";
import { rememberListLink } from "./BackLink";
import { CheapestStore } from "./CheapestStore";
import { PriceCheck } from "./PriceCheck";
import { PriceLines } from "./PriceLines";
import { Thumb } from "./ui";

export function DrinkResult({ drink, city, fxJpy, initialYen = null, unlisted = false, volumeKnown = true, onYen }: { drink: DrinkInfo; city: City; fxJpy: number; initialYen?: number | null; unlisted?: boolean; volumeKnown?: boolean; onYen?: (yen: number | null) => void }) {
  return (
    <article>
      <div className="flex gap-3">
        <Thumb src={drink.imageUrl} alt={drink.nameKo} />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-extrabold leading-snug">
            {drink.nameKo} {volumeKnown && <span className="text-sm font-normal text-muted">{drink.volumeMl}ml</span>}
          </h2>
          {unlisted ? <p className="mt-1 text-sm text-muted">아직 우리 목록에 없는 술이라 시세를 알려 드리지 못해요.</p> : <PriceLines id={drink.id} city={city} market={drink.market} dutyFreeKrw={drink.dutyFreeKrw} airport={drink.airports[0]} fxJpy={fxJpy} />}
        </div>
      </div>
      <PriceCheck item={drink} city={city} fxJpy={fxJpy} initialYen={initialYen} onYen={onYen} canAdd={volumeKnown} />
      {drink.market && <CheapestStore city={city} market={drink.market} fxJpy={fxJpy} />}
      {drink.about && (
        <p className="mt-3 text-sm">
          {drink.about} <span className="text-xs text-muted">(AI가 만든 설명)</span>
        </p>
      )}
      {!unlisted && (
        <Link href={`/p/${drink.id}`} prefetch={false} onClick={() => rememberListLink(`/p/${drink.id}`)} className="mt-2 inline-block py-2 text-sm font-semibold underline">
          이 술 자세히 보기
        </Link>
      )}
    </article>
  );
}
