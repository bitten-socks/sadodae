"use client";

import Link from "next/link";
import { isDutyFree, isKorean, JAPAN_ENTRY, LIQUOR_ALLOWANCE, paidKrwOf, paidYen, summarizeCart, summarizeKorea, type CartLine } from "@/web/dutyFree";
import { fmtKrw, fmtKrwShort, fmtPct, fmtUsd, fmtYen, type City, type Place } from "@/web/pricing";
import type { CityStorePrice } from "@/web/stores";
import { BottleGauge } from "../_components/BottleGauge";
import { useCart } from "../_components/cart";
import { WishPlan } from "./WishPlan";

const resultWord = (r: number) => (r >= 0 ? `${fmtPct(r)} 저렴` : `${fmtPct(-r)} 비쌈`);

export function CartView({ fxJpy, fxUsd, computedOn, prices, initialCity, place }: { fxJpy: number; fxUsd: number; computedOn: string; prices: CityStorePrice[]; initialCity: City; place: Place }) {
  const { lines, ready, clear, wish } = useCart();
  if (!ready) return <p className="py-10 text-center text-sm text-muted">불러오는 중…</p>;
  if (lines.length === 0 && wish.length === 0) {
    return (
      <div className="mt-6 rounded-xl bg-card p-5 text-sm">
        <p className="text-base font-bold">아직 담은 술이 없어요</p>
        <p className="mt-1 text-muted">목록에서 술을 누르고 매장 가격을 넣어 담거나, 가격 없이 살 술로 골라 보세요.</p>
        <Link href="/" className="btn-primary mt-4">
          목록으로
        </Link>
      </div>
    );
  }
  const trip = lines.filter((l) => !isKorean(l)); // 귀국할 때 들고 들어오는 술: 일본 + 한국 면세점
  const korea = lines.filter(isKorean);
  const titled = [wish, trip, korea].filter((l) => l.length > 0).length > 1; // 묶음이 하나뿐이면 제목을 달지 않는다
  const wishPart = <WishPlan key="wish" prices={prices} initialCity={initialCity} fxJpy={fxJpy} fxUsd={fxUsd} today={computedOn} />;
  const tripPart = trip.length > 0 && (
    <div key="trip">
      {titled && <h2 className="section-title mt-8">여행에서 담은 술</h2>}
      <TripCart lines={trip} fxJpy={fxJpy} fxUsd={fxUsd} dutyFreeFirst={place === "dutyfree"} />
    </div>
  );
  const koreaPart = korea.length > 0 && (
    <div key="korea">
      {titled && <h2 className="section-title mt-8">국내 주류매장에서 담은 술</h2>}
      <KoreaCart lines={korea} />
    </div>
  );
  return (
    <>
      {/* 지금 사는 곳의 술이 맨 위 (docs/flow-4.9-place-ux.md) */}
      {place === "korea" ? [koreaPart, tripPart, wishPart] : place === "dutyfree" ? [tripPart, wishPart, koreaPart] : [wishPart, tripPart, koreaPart]}

      <div className="mt-4 flex items-center justify-between text-xs text-muted">
        <span>
          {computedOn} 환율 · 이 기기에만 저장돼요
        </span>
        {lines.length > 0 && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm("담은 술을 모두 뺄까요?")) clear();
            }}
            className="underline"
          >
            모두 빼기
          </button>
        )}
      </div>
    </>
  );
}

function Meter({ label, value, rest, pct, over }: { label: string; value: string; rest: string; pct: number; over: boolean }) {
  return (
    <div className="mt-3">
      <div className="flex justify-between text-sm">
        <span>
          {label} <b className="tabular-nums">{value}</b>
        </span>
        <span className={over ? "font-bold text-danger" : "font-semibold text-warm-ink"}>{rest}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-warm-line">
        <div className={`h-full ${over ? "bg-danger" : "bg-warm"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Toggle({ on, onChange, labels }: { on: boolean; onChange: (v: boolean) => void; labels: [string, string] }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!on)}
      aria-pressed={on}
      className={`min-h-10 rounded-lg border px-2.5 text-xs font-semibold ${
        on ? "border-ink" : "border-outline text-muted"
      }`}
    >
      {on ? labels[0] : labels[1]}
    </button>
  );
}

function TripCart({ lines, fxJpy, fxUsd, dutyFreeFirst }: { lines: CartLine[]; fxJpy: number; fxUsd: number; dutyFreeFirst: boolean }) {
  const s = summarizeCart(lines, fxJpy, fxUsd);
  const groups = [
    { label: "일본에서", lines: lines.filter((l) => !isDutyFree(l)) },
    { label: "한국 면세점에서", lines: lines.filter(isDutyFree) },
  ].filter((g) => g.lines.length > 0);
  if (dutyFreeFirst) groups.reverse();
  const volPct = Math.min(100, (s.volumeMl / LIQUOR_ALLOWANCE.volumeMl) * 100);
  const usdPct = Math.min(100, (s.paidUsd / LIQUOR_ALLOWANCE.usd) * 100);

  return (
    <>
      <section className={`mt-4 rounded-2xl border p-4 ${s.over ? "border-danger bg-danger-tint" : "border-warm-line bg-warm-tint"}`} aria-live="polite">
        <h2 className="font-bold">{s.over ? "⚠ 주류 면세 한도를 넘었어요" : "주류 면세 한도 안이에요"}</h2>
        <div className="flex items-center gap-4">
          <BottleGauge ratio={s.volumeMl / LIQUOR_ALLOWANCE.volumeMl} tone={s.overVolume ? "danger" : "warm"} className="mt-3 h-36" />
          <div className="min-w-0 flex-1">
            <Meter
              label="용량"
              value={`${(s.volumeMl / 1000).toFixed(2)}L / ${LIQUOR_ALLOWANCE.volumeMl / 1000}L`}
              rest={s.remainingMl >= 0 ? `${s.remainingMl.toLocaleString()}ml 남음` : `${(-s.remainingMl).toLocaleString()}ml 넘음`}
              pct={volPct}
              over={s.overVolume}
            />
            <Meter
              label="금액"
              value={`${fmtUsd(Math.round(s.paidUsd * 100) / 100)} / $${LIQUOR_ALLOWANCE.usd}`}
              rest={s.remainingUsd >= 0 ? `$${Math.floor(s.remainingUsd)} 남음` : `$${Math.ceil(-s.remainingUsd)} 넘음`}
              pct={usdPct}
              over={s.overUsd}
            />
          </div>
        </div>
        <p className="mt-2 text-xs text-muted">
          {s.dutyFreeCount > 0 && s.dutyFreeCount < s.count && (
            <>
              일본 {s.count - s.dutyFreeCount}병 + 한국 면세점 {s.dutyFreeCount}병을 합친 값이에요.{" "}
            </>
          )}
          낸 돈 {fmtKrw(s.paidKrw)}. 일본과 한국 면세점에서 산 주류는 합계 2L 이하이면서 $400 이하일 때 면세예요(기본 면세 $800과 별도, 만 {LIQUOR_ALLOWANCE.minAge}세 미만은
          면세 없음). 넘으면 입국 때 자진신고 대상이에요.{" "}
          <a href={LIQUOR_ALLOWANCE.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
            {LIQUOR_ALLOWANCE.sourceName}
          </a>{" "}
          ({LIQUOR_ALLOWANCE.checkedOn} 확인)
        </p>
        {s.dutyFreeCount > 0 && (
          <p className="mt-2 text-xs text-muted">
            출국할 때 산 술을 일본에 들고 가면 일본 입국 한도({JAPAN_ENTRY.bottleMl}ml {JAPAN_ENTRY.bottles}병, 만 {JAPAN_ENTRY.minAge}세 이상)도 지켜야 해요.{" "}
            <a href={JAPAN_ENTRY.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
              {JAPAN_ENTRY.sourceName}
            </a>{" "}
            ({JAPAN_ENTRY.checkedOn} 확인)
          </p>
        )}
      </section>

      <section className="mt-3 rounded-xl bg-card p-4">
        <h2 className="font-bold">국내 판매가보다</h2>
        {s.savings.rate != null ? (
          <p className="mt-1">
            <b className={`text-xl font-extrabold ${s.savings.amount >= 0 ? "text-accent" : ""}`}>
              {s.savings.amount >= 0 ? `${fmtPct(s.savings.rate)} 저렴` : `${fmtPct(-s.savings.rate)} 비쌈`}
            </b>
            <span className="mt-0.5 block text-sm text-muted">
              국내 {fmtKrwShort(s.savings.domesticKrw)} → {fmtKrwShort(s.savings.paidKrw)} ({s.savings.amount >= 0 ? "" : "−"}
              {fmtKrwShort(Math.abs(s.savings.amount))} {s.savings.amount >= 0 ? "절약" : "손해"})
            </span>
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted">담은 술의 국내 판매가는 아직 모으는 중이에요.</p>
        )}
        {s.savings.rate == null && s.vsDutyFree && (
          <p className="mt-1 text-sm">
            한국 면세점에서 살 때보다 <b>{resultWord(1 - s.vsDutyFree.paidKrw / s.vsDutyFree.baseKrw)}</b>{" "}
            <span className="text-muted">
              ({fmtKrwShort(s.vsDutyFree.baseKrw)} → {fmtKrwShort(s.vsDutyFree.paidKrw)})
            </span>
          </p>
        )}
        {s.savings.rate != null && s.savings.excluded > 0 && <p className="mt-1 text-xs text-muted">국내 판매가가 없는 {s.savings.excluded}병은 절약 합계에서 뺐어요.</p>}
      </section>

      {groups.map((g) => (
        <section key={g.label}>
          <h2 className="section-title mt-6">
            {g.label} {g.lines.length}병
          </h2>
          <ul className="mt-2 flex flex-col gap-2">
            {g.lines.map((l) => (
              <TripLine key={l.key} l={l} fxJpy={fxJpy} fxUsd={fxUsd} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function TripLine({ l, fxJpy, fxUsd }: { l: CartLine; fxJpy: number; fxUsd: number }) {
  const { update, remove } = useCart();
  const free = isDutyFree(l);
  const krw = paidKrwOf(l, fxJpy, fxUsd);
  // 다른 쪽에서 사는 것이 더 싸면 알려 준다
  const other = free ? { name: "일본", krw: l.japanKrw } : { name: "한국 면세점", krw: l.dutyFreeKrw };
  return (
    <li className="rounded-xl border border-line p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[15px] font-bold leading-snug">
          {l.nameKo} <span className="text-sm font-normal text-muted">{l.volumeMl}ml</span>
        </p>
        <button type="button" onClick={() => remove(l.key)} className="shrink-0 text-xs text-muted underline">
          빼기
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center rounded-lg border border-outline px-2.5 focus-within:border-ink">
          <span className="text-muted">{free ? "$" : "¥"}</span>
          <input
            inputMode={free ? "decimal" : "numeric"}
            aria-label={`${l.nameKo} ${free ? "면세점" : "매대"} 가격`}
            defaultValue={free ? l.usd : l.yen}
            onBlur={(e) => {
              const now = free ? l.usd : l.yen;
              const v = Number(e.target.value.replace(free ? /[^\d.]/g : /[^\d]/g, ""));
              if (v > 0 && v !== now) update(l.key, free ? { usd: v } : { yen: v });
              else e.target.value = String(now);
            }}
            className="w-20 bg-transparent px-1 py-2 text-base font-bold outline-none"
          />
        </label>
        {!free && (
          <>
            <Toggle on={l.taxIncluded} onChange={(v) => update(l.key, { taxIncluded: v })} labels={["세금 포함", "세금 별도"]} />
            <Toggle on={l.taxRefund} onChange={(v) => update(l.key, { taxRefund: v })} labels={["면세 받음", "면세 못 받음"]} />
          </>
        )}
      </div>
      <p className="mt-1.5 text-xs text-muted">
        낸 돈 {free ? fmtUsd(l.usd) : fmtYen(paidYen(l))} = {fmtKrwShort(krw)}
        {l.domesticKrw != null && ` · ${l.domesticLabel ?? "담을 때 기준가"} ${fmtKrwShort(l.domesticKrw)}`}
        {l.dutyFreeKrw != null && l.domesticLabel !== "면세점가" && ` · 면세점가 ${fmtKrwShort(l.dutyFreeKrw)}`}
      </p>
      {other.krw != null && other.krw < krw && (
        <p className="mt-0.5 text-xs font-medium">
          {other.name}이 {fmtKrwShort(krw - other.krw)} 더 싸요 ({fmtKrwShort(other.krw)})
        </p>
      )}
    </li>
  );
}

function KoreaCart({ lines }: { lines: CartLine[] }) {
  const { update, remove } = useCart();
  const s = summarizeKorea(lines);
  const diff = (c: { baseKrw: number; paidKrw: number }) => {
    const r = 1 - c.paidKrw / c.baseKrw;
    return `${r >= 0 ? `${fmtPct(r)} 저렴` : `${fmtPct(-r)} 비쌈`} (${fmtKrwShort(c.baseKrw)} → ${fmtKrwShort(c.paidKrw)})`;
  };
  return (
    <>
      <section className="mt-4 rounded-xl bg-card p-4" aria-live="polite">
        <h2 className="text-lg font-extrabold">
          {s.count}병 합계 {fmtKrw(s.paidKrw)}
        </h2>
        <p className="mt-1 text-sm">{s.retail ? `국내 판매가보다 ${diff(s.retail)}` : "국내 판매가는 아직 모으는 중이에요"}</p>
        {s.japan && <p className="text-sm">일본 면세가보다 {diff(s.japan)}</p>}
        <p className="mt-1 text-xs text-muted">한국 매장에서 산 술은 여행자 면세 한도에 들어가지 않아요.</p>
      </section>
      <ul className="mt-3 flex flex-col gap-2">
        {lines.map((l) => (
          <li key={l.key} className="rounded-xl border border-line p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[15px] font-bold leading-snug">
                {l.nameKo} <span className="text-sm font-normal text-muted">{l.volumeMl}ml</span>
              </p>
              <button type="button" onClick={() => remove(l.key)} className="shrink-0 text-xs text-muted underline">
                빼기
              </button>
            </div>
            <label className="mt-2 inline-flex items-center rounded-lg border border-outline px-2.5 text-sm focus-within:border-ink">
              <span className="text-muted">₩</span>
              <input
                inputMode="numeric"
                aria-label={`${l.nameKo} 매장 가격`}
                defaultValue={l.won}
                onBlur={(e) => {
                  const v = Number(e.target.value.replace(/[^\d]/g, ""));
                  if (v > 0 && v !== l.won) update(l.key, { won: v });
                  else e.target.value = String(l.won);
                }}
                className="w-24 bg-transparent px-1 py-2 text-base font-bold outline-none"
              />
            </label>
            <p className="mt-1.5 text-xs text-muted">
              {[
                l.domesticKrw != null && `국내 판매가 ${fmtKrwShort(l.domesticKrw)}`,
                l.japanKrw != null && `일본 면세가 ${fmtKrwShort(l.japanKrw)}`,
                l.dutyFreeKrw != null && `면세점가 ${fmtKrwShort(l.dutyFreeKrw)}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
