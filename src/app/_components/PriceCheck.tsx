"use client";

// 매대 가격을 입력하면 국내 대비 몇 % 싼지 바로 보여 주고 담을 수 있게 한다 (관점 ①).
import { useId, useState } from "react";
import { checkShelfPrice, fmtKrwShort, fmtPct, fmtYen } from "@/web/pricing";
import { useCart } from "./cart";

interface Props {
  productId: string;
  nameKo: string;
  volumeMl: number;
  domesticKrw: number | null;
  fxJpy: number;
}

export function PriceCheck({ productId, nameKo, volumeMl, domesticKrw, fxJpy }: Props) {
  const id = useId();
  const { add } = useCart();
  const [raw, setRaw] = useState("");
  const [taxIncluded, setTaxIncluded] = useState(true);
  const [added, setAdded] = useState(false);
  const yen = Number(raw.replace(/[^\d]/g, ""));
  const valid = yen > 0 && yen < 10_000_000;
  const c = valid ? checkShelfPrice(yen, taxIncluded, domesticKrw, fxJpy) : null;

  const onAdd = () => {
    if (!valid) return;
    add({ productId, nameKo, volumeMl, yen, taxIncluded, taxRefund: true, domesticKrw });
    setAdded(true);
    setRaw("");
  };

  return (
    <div className="mt-3 rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900">
      <label htmlFor={id} className="text-xs text-neutral-600 dark:text-neutral-400">
        매대 가격 입력
      </label>
      <div className="mt-1 flex items-center gap-2">
        <div className="flex flex-1 items-center rounded-md border border-neutral-300 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-950">
          <span className="text-neutral-500">¥</span>
          <input
            id={id}
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            placeholder="예: 5980"
            value={raw}
            onChange={(e) => {
              setRaw(e.target.value);
              setAdded(false);
            }}
            className="w-full bg-transparent px-1 py-2 text-base outline-none"
          />
        </div>
        <div className="flex shrink-0 overflow-hidden rounded-md border border-neutral-300 text-xs dark:border-neutral-700">
          {[
            { v: true, label: "세금 포함" },
            { v: false, label: "세금 별도" },
          ].map((o) => (
            <button
              key={o.label}
              type="button"
              aria-pressed={taxIncluded === o.v}
              onClick={() => setTaxIncluded(o.v)}
              className={`px-2 py-2 ${taxIncluded === o.v ? "bg-neutral-900 text-white dark:bg-white dark:text-neutral-900" : ""}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {c && (
        <div className="mt-2 text-sm" aria-live="polite">
          {c.savingsTaxFree != null && c.savingsWithTax != null ? (
            <>
              <p>
                <span className={c.fairTaxFree ? "font-bold text-emerald-700 dark:text-emerald-400" : "font-semibold"}>
                  면세 시 {resultWord(c.savingsTaxFree)}
                </span>
                <span className="text-neutral-500"> · 면세 없이 {resultWord(c.savingsWithTax)}</span>
              </p>
              <p className="mt-0.5 text-xs text-neutral-500">
                국내 {fmtKrwShort(domesticKrw!)} → 면세 {fmtKrwShort(c.krwTaxFree)} ({fmtYen(c.taxFreeYen)}) · 세금 포함{" "}
                {fmtKrwShort(c.krwWithTax)}
              </p>
            </>
          ) : (
            <p className="text-neutral-600 dark:text-neutral-400">
              면세 {fmtKrwShort(c.krwTaxFree)} · 세금 포함 {fmtKrwShort(c.krwWithTax)} (국내 가격이 아직 없어 비교는 못 해요)
            </p>
          )}
        </div>
      )}

      <button
        type="button"
        disabled={!valid}
        onClick={onAdd}
        className="mt-2 w-full rounded-md bg-neutral-900 py-2 text-sm font-medium text-white disabled:opacity-40 dark:bg-white dark:text-neutral-900"
      >
        {added ? "담았어요 ✓" : "이 가격으로 담기"}
      </button>
    </div>
  );
}

function resultWord(r: number): string {
  return r >= 0 ? `${fmtPct(r)} 저렴` : `${fmtPct(-r)} 비쌈`;
}
