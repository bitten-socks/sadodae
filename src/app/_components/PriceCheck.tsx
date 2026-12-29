"use client";

// 매대 가격을 입력하면 국내 판매가보다 몇 % 싼지 바로 보여 주고 담을 수 있게 한다 (관점 ①).
// 한국 매장에서 살 때(korea)는 원으로 적은 가격을 국내 판매가·일본 면세가와 비교한다 (spec §3-0).
// 그때 면세점가는 출국할 때만 살 수 있어 "비쌈"으로 판정하지 않고 참고로만 보여 준다.
// 한국 면세점에서 살 때(dutyfree)는 확인된 달러 가격을 미리 채운다. 쿠폰·적립금으로 달라지면 고쳐 담는다.
import Link from "next/link";
import { useId, useState } from "react";
import { basisOf, checkKrwPrice, checkShelfPrice, fmtKrwShort, fmtPct, fmtUsd, type Domestic, type Place } from "@/web/pricing";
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
  const refKrw = (retail ?? dutyFree)?.krw ?? null; // 첫 줄은 국내 판매가와. 없으면 면세점가와 이름을 밝혀 (§8-⑫)
  const { add, wish, toggleWish } = useCart();
  const wished = wish.some((w) => w.productId === productId);
  const [raw, setRaw] = useState(usd && freeUsd ? String(freeUsd) : "");
  const [taxIncluded, setTaxIncluded] = useState(true);
  const [added, setAdded] = useState(false);
  const amount = Number(raw.replace(usd ? /[^\d.]/g : /[^\d]/g, ""));
  const yen = won || usd ? 0 : amount;
  const valid = amount > 0 && amount < (won ? 100_000_000 : usd ? 100_000 : 10_000_000);
  const krw = usd ? amount * fxUsd : amount;
  const k = valid && (won || usd) ? checkKrwPrice(krw, retail?.krw ?? null, japanKrw) : null;
  const c = valid && !won && !usd ? checkShelfPrice(yen, taxIncluded, refKrw, fxJpy) : null;
  // 강조색은 적정가 기준(면세점가와 국내 판매가 중 싼 쪽, §8-②)을 넘을 때만
  const fair = c != null && checkShelfPrice(yen, taxIncluded, basisOf({ retail, dutyFree })?.krw ?? null, fxJpy).fairTaxFree;

  const onAdd = () => {
    if (!valid) return;
    const common = { productId, nameKo, volumeMl, taxIncluded, taxRefund: true };
    if (usd) add({ ...common, yen: 0, usd: amount, domesticKrw: retail?.krw ?? null, domesticLabel: "국내 판매가", japanKrw });
    else if (won) add({ ...common, yen: 0, won: amount, domesticKrw: retail?.krw ?? null, dutyFreeKrw: dutyFree?.krw ?? null, japanKrw });
    else add({ ...common, yen, domesticKrw: retail?.krw ?? null, domesticLabel: "국내 판매가", dutyFreeKrw: dutyFree?.krw ?? null });
    setAdded(true);
    if (!usd) setRaw("");
  };

  return (
    <div className="mt-3 rounded-xl bg-card p-3">
      <label htmlFor={id} className="text-[13px] font-semibold">
        {usd ? "한국 면세점 가격 (달러) — 쿠폰·할인을 받으면 고쳐 주세요" : won ? "한국 매장 가격 입력 (원)" : "일본 매대 가격 입력 (엔)"}
      </label>
      <div className="mt-2 flex items-center gap-2">
        <div className="flex flex-1 items-center rounded-lg border border-outline bg-paper px-3 focus-within:border-ink">
          <span className="text-muted">{usd ? "$" : won ? "₩" : "¥"}</span>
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
            className="w-full bg-transparent px-1 py-2.5 text-base font-bold outline-none placeholder:font-normal"
          />
        </div>
        {!won && !usd && <div className="flex shrink-0 overflow-hidden rounded-lg border border-outline bg-paper text-xs font-semibold">
          {[
            { v: true, label: "세금 포함" },
            { v: false, label: "세금 별도" },
          ].map((o) => (
            <button
              key={o.label}
              type="button"
              aria-pressed={taxIncluded === o.v}
              onClick={() => setTaxIncluded(o.v)}
              className={`px-2 py-3.5 ${taxIncluded === o.v ? "bg-ink text-paper" : ""}`}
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
            <p className={k.vsRetail >= 0 ? "font-bold text-accent" : "font-semibold"}>
              국내 판매가보다 {resultWord(k.vsRetail)}{" "}
              <span className="text-xs font-normal text-muted">
                ({fmtKrwShort(retail!.krw)}
                {(retail!.stores?.count ?? 0) > 1 && `, 매장 ${retail!.stores!.count}곳의 가운데 값`})
              </span>
            </p>
          ) : (
            <p className="text-muted">국내 판매가는 아직 모으는 중이라 비교는 못 해요</p>
          )}
          {k.vsJapan != null ? (
            <p className={usd ? "font-semibold" : ""}>
              일본 면세가보다 {resultWord(k.vsJapan)} <span className="text-xs text-muted">({fmtKrwShort(japanKrw!)})</span>
            </p>
          ) : (
            <p className="text-xs text-muted">일본 가격은 아직 모으는 중이에요</p>
          )}
          {won && dutyFree && (
            <p className="text-xs text-muted">
              참고: 출국할 때 면세점에서는 {fmtKrwShort(dutyFree.krw)} ({fmtKrwShort(Math.abs(amount - dutyFree.krw))}{" "}
              {amount >= dutyFree.krw ? "더 쌈" : "더 비쌈"})
            </p>
          )}
        </div>
      )}

      {c && (
        <div className="mt-2 text-sm" aria-live="polite">
          {!retail && <p className="text-muted">국내 판매가는 아직 모으는 중이에요</p>}
          {c.savingsTaxFree != null && c.savingsWithTax != null && (
            <p>
              <span className={fair ? "font-bold text-accent" : "font-semibold"}>
                {retail ? "국내 판매가" : "면세점가"}보다 면세 시 {resultWord(c.savingsTaxFree)}
              </span>
              <span className="text-muted"> · 면세 없이 {resultWord(c.savingsWithTax)}</span>
            </p>
          )}
          {dutyFree && dutyFree.krw < c.krwTaxFree && (
            <p className="text-muted">한국 면세점이 {fmtKrwShort(c.krwTaxFree - dutyFree.krw)} 더 싸요</p>
          )}
          <PriceCompare yen={yen} taxIncluded={taxIncluded} retailKrw={retail?.krw ?? null} dutyFreeKrw={dutyFree?.krw ?? null} fxJpy={fxJpy} />
        </div>
      )}

      <button
        type="button"
        // 면세점 모드는 담은 뒤에도 가격이 남는다. 두 번 눌러 두 병이 담기지 않게 끈다
        disabled={!valid || (usd && added)}
        onClick={onAdd}
        className="btn-primary mt-3"
      >
        {added ? "담았어요 ✓" : "이 가격으로 담기"}
      </button>
      {usd && added && (
        <button type="button" onClick={() => setAdded(false)} className="mt-1 w-full py-2 text-sm text-muted underline">
          한 병 더 담기
        </button>
      )}
      {!won && !usd && (
        <>
          <button type="button" aria-pressed={wished} onClick={() => toggleWish({ productId, nameKo, volumeMl })} className="btn-outline mt-2">
            {wished ? "살 술로 골랐어요 ✓" : "가격 없이 살 술로 고르기"}
          </button>
          {wished && (
            <Link href="/cart" className="block py-2 text-center text-sm text-muted underline">
              담기에서 매장별로 비교하기
            </Link>
          )}
        </>
      )}
      {won && amount >= 1000 && valid && <ReportPrice productId={productId} priceKrw={amount} />}
    </div>
  );
}

function resultWord(r: number): string {
  return r >= 0 ? `${fmtPct(r)} 저렴` : `${fmtPct(-r)} 비쌈`;
}
