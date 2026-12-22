"use client";

// 매대 가격을 입력하면 국내 대비 몇 % 싼지 바로 보여 주고 담을 수 있게 한다 (관점 ①).
// 한국에서 살 때(korea)는 원으로 적은 가격을 국내 참고가·일본 면세가와 비교한다. 담기는 일본 면세 한도용이라 숨긴다 (spec §3-0).
import { useId, useState } from "react";
import { checkKrwPrice, checkShelfPrice, fmtKrwShort, fmtPct } from "@/web/pricing";
import { useCart } from "./cart";
import { PriceCompare } from "./PriceCompare";

interface Props {
  productId: string;
  nameKo: string;
  volumeMl: number;
  domesticKrw: number | null;
  japanKrw?: number | null; // 고른 도시의 일본 면세가(원화)
  fxJpy: number;
  korea?: boolean;
}

export function PriceCheck({ productId, nameKo, volumeMl, domesticKrw, japanKrw = null, fxJpy, korea: won = false }: Props) {
  const id = useId();
  const { add } = useCart();
  const [raw, setRaw] = useState("");
  const [taxIncluded, setTaxIncluded] = useState(true);
  const [added, setAdded] = useState(false);
  const amount = Number(raw.replace(/[^\d]/g, ""));
  const yen = won ? 0 : amount;
  const valid = amount > 0 && amount < (won ? 100_000_000 : 10_000_000);
  const k = valid && won ? checkKrwPrice(amount, domesticKrw, japanKrw) : null;
  const c = valid && !won ? checkShelfPrice(yen, taxIncluded, domesticKrw, fxJpy) : null;

  const onAdd = () => {
    if (!valid || won) return;
    add({ productId, nameKo, volumeMl, yen, taxIncluded, taxRefund: true, domesticKrw });
    setAdded(true);
    setRaw("");
  };

  return (
    <div className="mt-3 rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900">
      <label htmlFor={id} className="text-xs text-neutral-600 dark:text-neutral-400">
        {won ? "한국 매장 가격 입력 (원)" : "일본 매대 가격 입력 (엔)"}
      </label>
      <div className="mt-1 flex items-center gap-2">
        <div className="flex flex-1 items-center rounded-md border border-neutral-300 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-950">
          <span className="text-neutral-500">{won ? "₩" : "¥"}</span>
          <input
            id={id}
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            placeholder={won ? "예: 89000" : "예: 5980"}
            value={raw}
            onChange={(e) => {
              setRaw(e.target.value);
              setAdded(false);
            }}
            className="w-full bg-transparent px-1 py-2 text-base outline-none"
          />
        </div>
        {!won && <div className="flex shrink-0 overflow-hidden rounded-md border border-neutral-300 text-xs dark:border-neutral-700">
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
        </div>}
      </div>

      {k && (
        <div className="mt-2 space-y-0.5 text-sm" aria-live="polite">
          {k.vsDomestic != null ? (
            <p className={k.vsDomestic >= 0 ? "font-bold text-emerald-700 dark:text-emerald-400" : "font-semibold"}>
              국내 참고가보다 {resultWord(k.vsDomestic)} <span className="text-xs font-normal text-neutral-500">({fmtKrwShort(domesticKrw!)})</span>
            </p>
          ) : (
            <p className="text-neutral-500">국내 가격이 아직 없어 비교는 못 해요</p>
          )}
          {k.vsJapan != null ? (
            <p>
              일본 면세가보다 {resultWord(k.vsJapan)} <span className="text-xs text-neutral-500">({fmtKrwShort(japanKrw!)})</span>
            </p>
          ) : (
            <p className="text-xs text-neutral-500">일본 가격은 아직 모으는 중이에요</p>
          )}
        </div>
      )}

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
            </>
          ) : (
            <p className="text-neutral-600 dark:text-neutral-400">국내 가격이 아직 없어 비교는 못 해요</p>
          )}
          <PriceCompare yen={yen} taxIncluded={taxIncluded} domesticKrw={domesticKrw} fxJpy={fxJpy} />
        </div>
      )}

      {!won && <button
        type="button"
        disabled={!valid}
        onClick={onAdd}
        className="mt-2 w-full rounded-md bg-neutral-900 py-2 text-sm font-medium text-white disabled:opacity-40 dark:bg-white dark:text-neutral-900"
      >
        {added ? "담았어요 ✓" : "이 가격으로 담기"}
      </button>}
    </div>
  );
}

function resultWord(r: number): string {
  return r >= 0 ? `${fmtPct(r)} 저렴` : `${fmtPct(-r)} 비쌈`;
}
