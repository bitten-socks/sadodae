"use client";

// 살 술: 가격 없이 골라 둔 술을 고른 도시의 어느 매장에서 사면 싼지 견준다 (spec §8-⑬, docs/flow-4.8-price-basis.md 3-3).
import Link from "next/link";
import { useState } from "react";
import { isKorean, LIQUOR_ALLOWANCE, summarizeCart } from "@/web/dutyFree";
import { CITIES, cityLabel, daysAgo, fmtKrwShort, fmtUsd, fmtYen, type City } from "@/web/pricing";
import { compareStores, SPLIT_MIN_YEN, type CityStorePrice, type StoreComparison } from "@/web/stores";
import { useCart } from "../_components/cart";

export function WishPlan({ prices, initialCity, fxJpy, fxUsd, today }: { prices: CityStorePrice[]; initialCity: City; fxJpy: number; fxUsd: number; today: string }) {
  const { wish, toggleWish, lines } = useCart();
  const [city, setCity] = useState(initialCity);
  if (wish.length === 0) return null;
  const nameOf = (id: string) => wish.find((w) => w.productId === id)?.nameKo ?? id;
  const c = compareStores(wish.map((w) => w.productId), prices, city);

  return (
    <section className="mt-5">
      <h2 className="section-title">살 술 {wish.length}종</h2>
      <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
        {wish.map((w) => (
          <li key={w.productId} className="flex items-center justify-between gap-3 px-3 py-1.5">
            <Link href={`/p/${w.productId}?city=${city}`} className="min-w-0 py-1.5 text-[15px] font-bold leading-snug">
              {w.nameKo} <span className="text-sm font-normal text-muted">{w.volumeMl}ml</span>
            </Link>
            <button type="button" onClick={() => toggleWish(w)} className="shrink-0 py-2 text-xs text-muted underline">
              빼기
            </button>
          </li>
        ))}
      </ul>

      <WishLimit prices={prices} city={city} fxJpy={fxJpy} fxUsd={fxUsd} carried={summarizeCart(lines, fxJpy, fxUsd)} hasCarried={lines.some((l) => !isKorean(l))} />

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">어느 매장이 쌀까요?</h3>
        <div className="flex gap-1.5" role="group" aria-label="도시 고르기">
          {CITIES.map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={city === x.id}
              onClick={() => setCity(x.id)}
              className={`rounded-full border px-3 py-1.5 text-[13px] font-semibold ${city === x.id ? "border-ink bg-ink text-paper" : "border-outline"}`}
            >
              {x.label}
            </button>
          ))}
        </div>
      </div>
      <div aria-live="polite">
        {c ? (
          <Result c={c} nameOf={nameOf} today={today} />
        ) : (
          <p className="mt-2 rounded-xl bg-card p-4 text-sm text-muted">
            고른 술 중 {cityLabel(city)} 매장 두 곳 이상에서 가격이 확인된 술이 아직 없어요. 가격이 모이면 매장별 합계를 비교해 드려요.
          </p>
        )}
      </div>
    </section>
  );
}

function Result({ c, nameOf, today }: { c: StoreComparison; nameOf: (id: string) => string; today: string }) {
  const worth = c.split && (c.split.savingYen == null || c.split.savingYen >= SPLIT_MIN_YEN);
  const best = c.stores[0].totalYen;
  return (
    <>
      <ul className="mt-2 divide-y divide-line rounded-xl border border-line text-sm">
        {c.stores.map((s) => (
          <li key={s.storeKey} className="flex items-start justify-between gap-3 p-3">
            <div className="min-w-0">
              <p className="font-bold">{s.storeName}</p>
              <p className="text-xs text-muted">
                {s.totalYen != null ? `${s.count}종 모두 확인` : `${s.count}종만 확인`} · {daysAgo(s.oldestOn, today)}
              </p>
            </div>
            <div className="shrink-0 text-right">
              {s.totalYen != null ? (
                <>
                  <p className="text-base font-extrabold tabular-nums">{fmtYen(s.totalYen)}</p>
                  {best != null && <p className={`text-xs ${s.totalYen === best ? "font-semibold text-accent" : "text-muted"}`}>{s.totalYen === best ? "확인된 매장 중 제일 싸요" : `+${fmtYen(s.totalYen - best)}`}</p>}
                </>
              ) : (
                <p className="text-xs text-muted">합계 비교 불가</p>
              )}
            </div>
          </li>
        ))}
      </ul>
      {c.compared.length > 1 &&
        (worth ? (
          <div className="mt-2 rounded-xl bg-warm-tint p-3 text-sm">
            <p className="font-bold">
              {c.split!.savingYen != null ? `나눠 사면 ${fmtYen(c.split!.savingYen)} 더 아껴요` : "모두 확인된 매장이 없어 나눠 사야 해요"} (합계 {fmtYen(c.split!.totalYen)})
            </p>
            <ul className="mt-1 text-xs">
              {c.split!.buys.map((b) => (
                <li key={b.productId}>
                  {nameOf(b.productId)}: {b.storeName} {fmtYen(b.yen)}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="mt-2 text-sm font-semibold">
            한 곳에서 다 사도 돼요{c.split ? ` (나눠 사도 ${fmtYen(c.split.savingYen!)} 차이)` : ""}
          </p>
        ))}
      {c.left.length > 0 && <p className="mt-2 text-xs text-muted">두 곳 이상에서 확인되지 않아 뺀 술: {c.left.map(nameOf).join(", ")}</p>}
      <p className="mt-2 text-xs text-muted">세금 포함 가격이에요. 매장에 없거나 값이 바뀌었을 수 있고, 상자가 있는지에 따라서도 가격이 달라요.</p>
    </>
  );
}

/** 살 술이 면세 한도(2L·$400)를 넘는지 미리 알려 준다. 담은 술이 있으면 합쳐서도 본다. */
function WishLimit({ prices, city, fxJpy, fxUsd, carried, hasCarried }: { prices: CityStorePrice[]; city: City; fxJpy: number; fxUsd: number; carried: { volumeMl: number; paidUsd: number }; hasCarried: boolean }) {
  const { wish } = useCart();
  const ml = wish.reduce((s, w) => s + w.volumeMl, 0);
  const known = wish.map((w) => prices.filter((p) => p.area === city && p.productId === w.productId).map((p) => p.taxFreeYen)).filter((l) => l.length > 0);
  const usd = (known.reduce((s, l) => s + Math.min(...l), 0) * fxJpy) / fxUsd;
  const totalMl = ml + carried.volumeMl;
  const totalUsd = usd + carried.paidUsd;
  const over = [totalMl > LIQUOR_ALLOWANCE.volumeMl && `${LIQUOR_ALLOWANCE.volumeMl / 1000}L`, totalUsd > LIQUOR_ALLOWANCE.usd && `$${LIQUOR_ALLOWANCE.usd}`].filter(Boolean);
  return (
    <p className={`mt-2 text-sm ${over.length > 0 ? "font-semibold text-danger" : "text-muted"}`}>
      모두 사면 {(ml / 1000).toFixed(2)}L
      {known.length > 0 && ` · 약 ${fmtUsd(Math.round(usd))} (${known.length === wish.length ? "" : `${known.length}종만, `}${fmtKrwShort(usd * fxUsd)})`}
      {hasCarried && `, 담은 술까지 ${(totalMl / 1000).toFixed(2)}L`}
      {over.length > 0 ? ` — 주류 면세 한도 ${over.join("·")}를 넘어요` : ""}
    </p>
  );
}
