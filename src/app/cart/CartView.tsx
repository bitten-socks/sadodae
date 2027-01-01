"use client";

import Link from "next/link";
import { koreaPrice } from "@/market/domestic";
import { refundedYen, savedVsKorea, type ShopPrice } from "@/market/market";
import { inYenRange } from "@/shelf/judge";
import { LIQUOR_ALLOWANCE, summarizeCart, type CartLine } from "@/web/dutyFree";
import { fmtKrwShort, fmtUsd } from "@/web/pricing";
import { BottleGauge } from "../_components/BottleGauge";
import { useCart } from "../_components/cart";
import { Money } from "../_components/Money";

/** best: 술마다 고른 지역에서 제일 싼 매장 */
export function CartView({ fxJpy, fxUsd, fxOn, best }: { fxJpy: number; fxUsd: number; fxOn: string; best: Record<string, ShopPrice> }) {
  const { lines, ready, clear } = useCart();
  if (!ready) return <p className="py-10 text-center text-sm text-muted">불러오는 중…</p>;
  if (lines.length === 0) {
    return (
      <div className="mt-6 rounded-xl bg-card p-5 text-sm">
        <p className="text-base font-bold">아직 담은 술이 없어요</p>
        <p className="mt-1 text-muted">가격을 확인한 술이나 추천 술을 담으면 합계와 면세 한도를 알려 드려요.</p>
        <Link href="/picks" className="btn-primary mt-4">
          추천 보기
        </Link>
      </div>
    );
  }
  const s = summarizeCart(lines, fxJpy, fxUsd);
  const totalYen = lines.reduce((sum, l) => sum + l.yen, 0);
  // 한국 가격을 아는 술만 견준다. 면세점에 없는 술은 국내 구매가로
  const known = lines.flatMap((l) => {
    const korea = koreaPrice(l.productId, l.dutyFreeKrw);
    return korea ? [{ from: korea.from, saved: savedVsKorea(l.yen, korea.krw, fxJpy)! }] : [];
  });
  const saved = known.reduce((sum, k) => sum + k.saved, 0);
  const dutyFreeOnly = known.every((k) => k.from === "dutyfree");

  return (
    <>
      <section className="mt-4 rounded-xl bg-card p-4" aria-live="polite">
        <h2 className="text-lg font-extrabold">
          {s.count}병 합계 <Money yen={totalYen} fxJpy={fxJpy} />
        </h2>
        <p className="mt-0.5 text-sm">
          <Money yen={totalYen} fxJpy={fxJpy} sub /> <span className="text-muted">· 환급받으면 <Money yen={refundedYen(totalYen)} fxJpy={fxJpy} /></span>
        </p>
        {known.length > 0 && (
          <p className="mt-1 text-sm font-semibold">
            {known.length < lines.length && `한국 가격을 아는 ${known.length}병은 `}
            {saved >= 0 ? `환급받으면 한국${dutyFreeOnly ? " 면세점" : "에서 살 때"}보다 ` : `환급받아도 한국${dutyFreeOnly ? " 면세점이" : "에서 사는 게"} `}
            <Money krw={Math.abs(saved)} fxJpy={fxJpy} /> {saved >= 0 ? "싸요" : "더 싸요"}
          </p>
        )}
      </section>

      <section className={`mt-3 rounded-2xl border p-4 ${s.over ? "border-danger bg-danger-tint" : "border-warm-line bg-warm-tint"}`} aria-live="polite">
        <h2 className="font-bold">{s.over ? "⚠ 주류 면세 한도를 넘었어요" : "주류 면세 한도 안이에요"}</h2>
        <div className="flex items-center gap-4">
          <BottleGauge ratio={s.volumeMl / LIQUOR_ALLOWANCE.volumeMl} tone={s.overVolume ? "danger" : "warm"} className="mt-3 h-36" />
          <div className="min-w-0 flex-1">
            <Meter
              label="용량"
              value={`${(s.volumeMl / 1000).toFixed(2)}L / ${LIQUOR_ALLOWANCE.volumeMl / 1000}L`}
              rest={s.remainingMl >= 0 ? `${s.remainingMl.toLocaleString()}ml 남음` : `${(-s.remainingMl).toLocaleString()}ml 넘음`}
              ratio={s.volumeMl / LIQUOR_ALLOWANCE.volumeMl}
              over={s.overVolume}
            />
            <Meter
              label="금액"
              value={`${fmtUsd(Math.round(s.paidUsd))} / $${LIQUOR_ALLOWANCE.usd}`}
              rest={s.remainingUsd >= 0 ? `$${Math.floor(s.remainingUsd)} 남음` : `$${Math.ceil(-s.remainingUsd)} 넘음`}
              ratio={s.paidUsd / LIQUOR_ALLOWANCE.usd}
              over={s.overUsd}
            />
          </div>
        </div>
        <p className="mt-2 text-xs text-muted">
          한국에 들어올 때 술은 합계 2L 이하이면서 $400 이하면 면세예요(만 {LIQUOR_ALLOWANCE.minAge}세 이상). 넘으면 자진신고 대상이에요. 금액은 매장에서 내는 세금 포함 가격으로 계산했어요.{" "}
          <a href={LIQUOR_ALLOWANCE.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
            {LIQUOR_ALLOWANCE.sourceName}
          </a>{" "}
          ({LIQUOR_ALLOWANCE.checkedOn} 확인)
        </p>
      </section>

      <ul className="mt-4 flex flex-col gap-2">
        {lines.map((l) => (
          <Line key={l.key} l={l} fxJpy={fxJpy} best={best[l.productId]} />
        ))}
      </ul>

      <div className="mt-4 flex items-center justify-between text-xs text-muted">
        <span>{fxOn} 환율 · 이 기기에만 저장돼요</span>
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

function Meter({ label, value, rest, ratio, over }: { label: string; value: string; rest: string; ratio: number; over: boolean }) {
  return (
    <div className="mt-3">
      <div className="flex justify-between text-sm">
        <span>
          {label} <b className="tabular-nums">{value}</b>
        </span>
        <span className={over ? "font-bold text-danger" : "font-semibold text-warm-ink"}>{rest}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-warm-line">
        <div className={`h-full ${over ? "bg-danger" : "bg-warm"}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
      </div>
    </div>
  );
}

function Line({ l, fxJpy, best }: { l: CartLine; fxJpy: number; best: ShopPrice | undefined }) {
  const { update, remove } = useCart();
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
      <div className="mt-2 flex items-center gap-2 text-sm">
        <label className="flex items-center rounded-lg border border-outline px-2.5 focus-within:border-ink">
          <span className="text-muted">¥</span>
          <input
            inputMode="numeric"
            aria-label={`${l.nameKo} 가격 (세금 포함 엔)`}
            defaultValue={l.yen}
            onBlur={(e) => {
              const v = Number(e.target.value.replace(/[^\d]/g, ""));
              if (inYenRange(v)) update(l.key, { yen: v });
              else e.target.value = String(l.yen);
            }}
            className="w-20 bg-transparent px-1 py-2 text-base font-bold outline-none"
          />
        </label>
        <span className="text-muted">세금 포함 · {fmtKrwShort(l.yen * fxJpy)}</span>
      </div>
      {best && (
        <p className="mt-1.5 text-xs text-muted">
          제일 싼 곳 <b className="text-ink">{best.storeName}</b> <Money yen={best.yen} fxJpy={fxJpy} />
        </p>
      )}
    </li>
  );
}
