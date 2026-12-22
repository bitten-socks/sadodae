"use client";

// 매대 가격을 입력하면 국내 대비 몇 % 싼지 바로 보여 주고 담을 수 있게 한다 (관점 ①).
// 한국 매장에서 살 때(korea)는 원으로 적은 가격을 국내 판매가·일본 면세가와 비교한다 (spec §3-0).
// 그때 면세점가는 출국할 때만 살 수 있어 "비쌈"으로 판정하지 않고 참고로만 보여 준다.
// 한국 면세점에서 살 때(dutyfree)는 확인된 달러 가격을 미리 채운다. 쿠폰·적립금으로 달라지면 고쳐 담는다.
import { useId, useState } from "react";
import { basisOf, checkKrwPrice, checkShelfPrice, domesticLabel, fmtKrwShort, fmtPct, fmtUsd, type Domestic, type Place } from "@/web/pricing";
import { useCart } from "./cart";
import { PriceCompare } from "./PriceCompare";
import { ReportPrice } from "./ReportPrice";

interface Props {
  productId: string;
  nameKo: string;
  volumeMl: number;
  retail: Domestic | null; // 국내 판매가
  dutyFree: Domestic | null; // 면세점가
  japanKrw?: number | null; // 고른 도시의 일본 면세가(원화)
  fxJpy: number;
  fxUsd: number;
  place: Place; // 바뀌면 입력을 비우도록 key로도 넘긴다
}

export function PriceCheck({ productId, nameKo, volumeMl, retail, dutyFree, japanKrw = null, fxJpy, fxUsd, place }: Props) {
  const id = useId();
  const won = place === "korea";
  const usd = place === "dutyfree";
  const freeUsd = dutyFree?.currency === "USD" ? dutyFree.price : null;
  const basis = basisOf({ retail, dutyFree });
  const domesticKrw = basis?.krw ?? null;
  const { add } = useCart();
  const [raw, setRaw] = useState(usd && freeUsd ? String(freeUsd) : "");
  const [taxIncluded, setTaxIncluded] = useState(true);
  const [added, setAdded] = useState(false);
  const amount = Number(raw.replace(usd ? /[^\d.]/g : /[^\d]/g, ""));
  const yen = won || usd ? 0 : amount;
  const valid = amount > 0 && amount < (won ? 100_000_000 : usd ? 100_000 : 10_000_000);
  const krw = usd ? amount * fxUsd : amount;
  const k = valid && (won || usd) ? checkKrwPrice(krw, retail?.krw ?? null, japanKrw) : null;
  const c = valid && !won && !usd ? checkShelfPrice(yen, taxIncluded, domesticKrw, fxJpy) : null;

  const onAdd = () => {
    if (!valid) return;
    const common = { productId, nameKo, volumeMl, taxIncluded, taxRefund: true };
    if (usd) add({ ...common, yen: 0, usd: amount, domesticKrw: retail?.krw ?? null, domesticLabel: "국내 판매가", japanKrw });
    else if (won) add({ ...common, yen: 0, won: amount, domesticKrw: retail?.krw ?? null, dutyFreeKrw: dutyFree?.krw ?? null, japanKrw });
    else add({ ...common, yen, domesticKrw, domesticLabel: domesticLabel(basis), dutyFreeKrw: dutyFree?.krw ?? null });
    setAdded(true);
    if (!usd) setRaw("");
  };

  return (
    <div className="mt-3 rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900">
      <label htmlFor={id} className="text-xs text-neutral-600 dark:text-neutral-400">
        {usd ? "한국 면세점 가격 (달러) — 쿠폰·할인을 받으면 고쳐 주세요" : won ? "한국 매장 가격 입력 (원)" : "일본 매대 가격 입력 (엔)"}
      </label>
      <div className="mt-1 flex items-center gap-2">
        <div className="flex flex-1 items-center rounded-md border border-neutral-300 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-950">
          <span className="text-neutral-500">{usd ? "$" : won ? "₩" : "¥"}</span>
          <input
            id={id}
            inputMode={usd ? "decimal" : "numeric"}
            autoComplete="off"
            placeholder={usd ? "예: 83" : won ? "예: 89000" : "예: 5980"}
            value={raw}
            onChange={(e) => {
              setRaw(e.target.value);
              setAdded(false);
            }}
            className="w-full bg-transparent px-1 py-2 text-base outline-none"
          />
        </div>
        {!won && !usd && <div className="flex shrink-0 overflow-hidden rounded-md border border-neutral-300 text-xs dark:border-neutral-700">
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
          {usd && (
            <p className="font-semibold">
              {fmtUsd(amount)} = {fmtKrwShort(krw)}
            </p>
          )}
          {k.vsRetail != null ? (
            <p className={k.vsRetail >= 0 ? "font-bold text-emerald-700 dark:text-emerald-400" : "font-semibold"}>
              국내 판매가보다 {resultWord(k.vsRetail)} <span className="text-xs font-normal text-neutral-500">({fmtKrwShort(retail!.krw)})</span>
            </p>
          ) : (
            <p className="text-neutral-500">국내 판매가는 아직 모으는 중이라 비교는 못 해요</p>
          )}
          {k.vsJapan != null ? (
            <p className={usd ? "font-semibold" : ""}>
              일본 면세가보다 {resultWord(k.vsJapan)} <span className="text-xs text-neutral-500">({fmtKrwShort(japanKrw!)})</span>
            </p>
          ) : (
            <p className="text-xs text-neutral-500">일본 가격은 아직 모으는 중이에요</p>
          )}
          {won && dutyFree && (
            <p className="text-xs text-neutral-500">
              참고: 출국할 때 면세점에서는 {fmtKrwShort(dutyFree.krw)} ({fmtKrwShort(Math.abs(amount - dutyFree.krw))}{" "}
              {amount >= dutyFree.krw ? "더 쌈" : "더 비쌈"})
            </p>
          )}
        </div>
      )}

      {c && (
        <div className="mt-2 text-sm" aria-live="polite">
          {c.savingsTaxFree != null && c.savingsWithTax != null ? (
            <>
              <p>
                <span className={c.fairTaxFree ? "font-bold text-emerald-700 dark:text-emerald-400" : "font-semibold"}>
                  {domesticLabel(basis)}보다 면세 시 {resultWord(c.savingsTaxFree)}
                </span>
                <span className="text-neutral-500"> · 면세 없이 {resultWord(c.savingsWithTax)}</span>
              </p>
            </>
          ) : (
            <p className="text-neutral-600 dark:text-neutral-400">국내 가격이 아직 없어 비교는 못 해요</p>
          )}
          {dutyFree && dutyFree.krw < c.krwTaxFree && (
            <p className="text-neutral-600 dark:text-neutral-400">한국 면세점이 {fmtKrwShort(c.krwTaxFree - dutyFree.krw)} 더 싸요</p>
          )}
          <PriceCompare yen={yen} taxIncluded={taxIncluded} domesticKrw={domesticKrw} domesticLabel={domesticLabel(basis)} fxJpy={fxJpy} />
        </div>
      )}

      <button
        type="button"
        // 면세점 모드는 담은 뒤에도 가격이 남는다. 두 번 눌러 두 병이 담기지 않게 끈다
        disabled={!valid || (usd && added)}
        onClick={onAdd}
        className="mt-2 w-full rounded-md bg-neutral-900 py-2 text-sm font-medium text-white disabled:opacity-40 dark:bg-white dark:text-neutral-900"
      >
        {added ? "담았어요 ✓" : "이 가격으로 담기"}
      </button>
      {usd && added && (
        <button type="button" onClick={() => setAdded(false)} className="mt-1 w-full py-2 text-sm text-neutral-600 underline dark:text-neutral-400">
          한 병 더 담기
        </button>
      )}
      {won && amount >= 1000 && valid && <ReportPrice productId={productId} priceKrw={amount} />}
    </div>
  );
}

function resultWord(r: number): string {
  return r >= 0 ? `${fmtPct(r)} 저렴` : `${fmtPct(-r)} 비쌈`;
}
