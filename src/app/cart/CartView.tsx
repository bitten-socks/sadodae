"use client";

import Link from "next/link";
import { LIQUOR_ALLOWANCE, paidYen, summarizeCart } from "@/web/dutyFree";
import { fmtKrw, fmtKrwShort, fmtPct, fmtUsd, fmtYen } from "@/web/pricing";
import { useCart } from "../_components/cart";

export function CartView({ fxJpy, fxUsd, computedOn }: { fxJpy: number; fxUsd: number; computedOn: string }) {
  const { lines, ready, update, remove, clear } = useCart();
  if (!ready) return <p className="py-10 text-center text-sm text-neutral-500">불러오는 중…</p>;
  if (lines.length === 0) {
    return (
      <div className="mt-6 rounded-xl bg-neutral-100 p-5 text-sm dark:bg-neutral-900">
        <p className="font-semibold">아직 담은 술이 없어요</p>
        <p className="mt-1 text-neutral-600 dark:text-neutral-400">리스트에서 카드를 누르고 매대 가격을 넣어 담아 보세요.</p>
        <Link href="/" className="mt-3 inline-block underline">
          리스트로
        </Link>
      </div>
    );
  }
  const s = summarizeCart(lines, fxJpy, fxUsd);
  const volPct = Math.min(100, (s.volumeMl / LIQUOR_ALLOWANCE.volumeMl) * 100);
  const usdPct = Math.min(100, (s.paidUsd / LIQUOR_ALLOWANCE.usd) * 100);

  return (
    <>
      <section className={`mt-4 rounded-xl p-4 ${s.over ? "bg-red-50 dark:bg-red-950" : "bg-neutral-100 dark:bg-neutral-900"}`} aria-live="polite">
        <h2 className="font-semibold">{s.over ? "⚠ 주류 면세 한도를 넘었어요" : "주류 면세 한도 안이에요"}</h2>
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
        <p className="mt-2 text-xs text-neutral-600 dark:text-neutral-400">
          낸 돈 {fmtKrw(s.paidKrw)}. 주류는 합계 2L 이하이면서 $400 이하일 때 면세예요(기본 면세 $800과 별도, 만 {LIQUOR_ALLOWANCE.minAge}세 미만은
          면세 없음). 넘으면 입국 때 자진신고 대상이에요.{" "}
          <a href={LIQUOR_ALLOWANCE.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
            {LIQUOR_ALLOWANCE.sourceName}
          </a>{" "}
          ({LIQUOR_ALLOWANCE.checkedOn} 확인)
        </p>
      </section>

      <section className="mt-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
        <h2 className="font-semibold">국내보다 얼마나 싸게?</h2>
        {s.savings.rate != null ? (
          <p className="mt-1">
            <b className={`text-xl ${s.savings.amount >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-red-600"}`}>
              {s.savings.amount >= 0 ? `${fmtPct(s.savings.rate)} 저렴` : `${fmtPct(-s.savings.rate)} 비쌈`}
            </b>
            <span className="ml-2 text-sm text-neutral-600 dark:text-neutral-400">
              국내 {fmtKrwShort(s.savings.domesticKrw)} → {fmtKrwShort(s.savings.paidKrw)} ({s.savings.amount >= 0 ? "" : "−"}
              {fmtKrwShort(Math.abs(s.savings.amount))} {s.savings.amount >= 0 ? "절약" : "손해"})
            </span>
          </p>
        ) : (
          <p className="mt-1 text-sm text-neutral-500">국내 가격이 있는 술을 담으면 계산돼요.</p>
        )}
        {s.savings.excluded > 0 && <p className="mt-1 text-xs text-neutral-500">국내 가격이 없는 {s.savings.excluded}병은 절약 합계에서 뺐어요.</p>}
      </section>

      <ul className="mt-3 flex flex-col gap-2">
        {lines.map((l) => {
          const paid = paidYen(l);
          return (
            <li key={l.key} className="rounded-xl border border-neutral-200 p-3 dark:border-neutral-800">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium leading-snug">
                  {l.nameKo} <span className="text-sm font-normal text-neutral-500">{l.volumeMl}ml</span>
                </p>
                <button type="button" onClick={() => remove(l.key)} className="shrink-0 text-xs text-neutral-500 underline">
                  빼기
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <label className="flex items-center rounded-md border border-neutral-300 px-2 dark:border-neutral-700">
                  <span className="text-neutral-500">¥</span>
                  <input
                    inputMode="numeric"
                    aria-label={`${l.nameKo} 매대 가격`}
                    defaultValue={l.yen}
                    onBlur={(e) => {
                      const v = Number(e.target.value.replace(/[^\d]/g, ""));
                      if (v > 0 && v !== l.yen) update(l.key, { yen: v });
                      else e.target.value = String(l.yen);
                    }}
                    className="w-20 bg-transparent px-1 py-1.5 outline-none"
                  />
                </label>
                <Toggle on={l.taxIncluded} onChange={(v) => update(l.key, { taxIncluded: v })} labels={["세금 포함", "세금 별도"]} />
                <Toggle on={l.taxRefund} onChange={(v) => update(l.key, { taxRefund: v })} labels={["면세 받음", "면세 못 받음"]} />
              </div>
              <p className="mt-1.5 text-xs text-neutral-500">
                낸 돈 {fmtYen(paid)} = {fmtKrwShort(paid * fxJpy)}
                {l.domesticKrw != null && ` · 국내 ${fmtKrwShort(l.domesticKrw)}`}
              </p>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex items-center justify-between text-xs text-neutral-500">
        <span>
          {computedOn} 환율 · 이 기기에만 저장돼요
        </span>
        <button
          type="button"
          onClick={() => {
            if (window.confirm("담은 술을 모두 뺄까요?")) clear();
          }}
          className="underline"
        >
          모두 빼기
        </button>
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
        <span className={over ? "font-semibold text-red-600" : "text-neutral-500"}>{rest}</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
        <div className={`h-full ${over ? "bg-red-600" : "bg-emerald-600"}`} style={{ width: `${pct}%` }} />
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
      className={`rounded-md border px-2 py-1.5 text-xs ${
        on ? "border-neutral-900 dark:border-white" : "border-neutral-300 text-neutral-500 dark:border-neutral-700"
      }`}
    >
      {on ? labels[0] : labels[1]}
    </button>
  );
}
