"use client";

// "이 가격이면 사도 돼?" 매대 가격을 넣으면 지역 대표가와 견줘 바로 답하고, 담을 수 있게 한다.
// 술 화면, 가격 확인의 이름 고르기와 사진 결과가 같이 쓴다.
import { useEffect, useId, useState } from "react";
import { cityName, type City } from "@/market/city";
import { koreaPrice } from "@/market/domestic";
import { judgeTag, refundedYen, savedVsKorea, withTaxYen, type Market, type Verdict } from "@/market/market";
import { parseYen } from "@/shelf/judge";
import { fmtYen } from "@/web/pricing";
import { useCart } from "./cart";
import { Money } from "./Money";

export interface PriceTarget {
  id: string;
  nameKo: string;
  volumeMl: number;
  market: Market | null; // 이 지역 가격을 모르는 술
  dutyFreeKrw: number | null;
}

const ANSWER: Record<Verdict, { mark: string; text: string; cls: string }> = {
  buy: { mark: "✓", text: "사도 돼요", cls: "bg-warm text-on-warm" },
  near: { mark: "–", text: "평균 수준이에요", cls: "bg-sand" },
  elsewhere: { mark: "!", text: "다른 매장이 더 싸요", cls: "bg-charcoal text-white" },
};

export function PriceCheck({ item, city, fxJpy, initialYen = null, planned = false, canAdd = true, onYen }: { item: PriceTarget; city: City; fxJpy: number; initialYen?: number | null; planned?: boolean; canAdd?: boolean; onYen?: (yen: number | null) => void }) {
  const id = useId();
  const { add } = useCart();
  const [raw, setRaw] = useState(initialYen ? String(initialYen) : "");
  const [taxIncluded, setTaxIncluded] = useState(true);
  const [added, setAdded] = useState(false);
  const typed = parseYen(raw);
  const yen = typed == null ? null : withTaxYen(typed, taxIncluded);
  useEffect(() => onYen?.(yen), [onYen, yen]);
  // 술 화면에서는 가격을 넣지 않아도 시세로 담아 계획할 수 있다
  const cartYen = yen ?? (planned && !raw.trim() ? (item.market?.avgYen ?? null) : null);

  return (
    <div className="mt-3 rounded-xl bg-card p-3">
      <label htmlFor={id} className="text-[13px] font-semibold">
        매대 가격 (엔)
      </label>
      <div className="mt-2 flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center rounded-lg border border-outline bg-paper px-3 focus-within:border-ink">
          <span className="text-muted">¥</span>
          <input
            id={id}
            inputMode="numeric"
            autoComplete="off"
            placeholder="예: 5980"
            value={raw}
            onChange={(e) => {
              setRaw(e.target.value);
              setAdded(false);
            }}
            className="w-full bg-transparent px-1 py-2.5 text-base font-bold outline-none placeholder:font-normal"
          />
        </div>
        <div className="flex shrink-0 overflow-hidden rounded-lg border border-outline bg-paper text-xs font-semibold">
          {[
            { v: true, label: "세금 포함" },
            { v: false, label: "세금 별도" },
          ].map((o) => (
            <button
              key={o.label}
              type="button"
              aria-pressed={taxIncluded === o.v}
              onClick={() => {
                setTaxIncluded(o.v);
                setAdded(false);
              }}
              className={`px-2 py-3.5 ${taxIncluded === o.v ? "bg-ink text-paper" : ""}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div aria-live="polite">{yen != null && <Answer yen={yen} item={item} city={city} fxJpy={fxJpy} />}</div>

      {canAdd && <button
        type="button"
        disabled={cartYen == null || added}
        onClick={() => {
          if (cartYen == null) return;
          // 매장에서는 세금 포함 가격을 낸다. 환급은 나중 일이라 담기 합계에 미리 빼지 않는다
          add({ productId: item.id, nameKo: item.nameKo, volumeMl: item.volumeMl, yen: cartYen, taxIncluded: true, taxRefund: false, domesticKrw: null, dutyFreeKrw: item.dutyFreeKrw });
          setAdded(true);
        }}
        className="btn-primary mt-3"
      >
        {added ? "담았어요 ✓" : yen == null && cartYen != null ? `대표가 ${fmtYen(cartYen)}로 담기` : "이 가격으로 담기"}
      </button>}
      {added && (
        <button type="button" onClick={() => setAdded(false)} className="mt-1 w-full py-2 text-sm text-muted underline">
          한 병 더 담기
        </button>
      )}
    </div>
  );
}

function Answer({ yen, item, city, fxJpy }: { yen: number; item: PriceTarget; city: City; fxJpy: number }) {
  const m = item.market;
  const korea = koreaPrice(item.id, item.dutyFreeKrw);
  const saved = savedVsKorea(yen, korea?.krw, fxJpy);
  const domestic = korea?.from === "domestic"; // 면세점에서 살 수 없는 술
  const amounts = (
    <p className="text-muted">
      <Money yen={yen} fxJpy={fxJpy} /> (<Money yen={yen} fxJpy={fxJpy} sub />) · 환급받으면 <Money yen={refundedYen(yen)} fxJpy={fxJpy} />
    </p>
  );
  const vsKorea = saved != null && (
    <p className="mt-1 font-semibold">
      {saved >= 0 ? `환급받으면 ${domestic ? "국내 구매가" : "한국 면세점"}보다 ` : `환급받아도 ${domestic ? "국내 구매가가" : "한국 면세점이"} `}
      <Money krw={Math.abs(saved)} fxJpy={fxJpy} /> {saved >= 0 ? "싸요" : "더 싸요"}
    </p>
  );
  if (!m) {
    return (
      <div className="mt-3 text-sm">
        {vsKorea}
        {amounts}
        <p className="mt-0.5 text-muted">아직 이 술의 {cityName(city)} 시세를 모으는 중이라, 다른 매장보다 싼지는 알려 드리지 못해요.</p>
      </div>
    );
  }
  const verdict = judgeTag(yen, m);
  const a = ANSWER[verdict];
  const best = m.shops[0];
  const one = m.shops.length === 1;
  const base = one ? best.storeName : `${cityName(city)} 평균`;
  const gap = yen - m.avgYen;
  return (
    <div className="mt-3 text-sm">
      <p>
        <span className={`rounded-full px-2.5 py-1 text-[15px] font-extrabold ${a.cls}`}>
          {a.mark} {verdict === "near" && one ? "비슷한 가격이에요" : a.text}
        </span>
      </p>
      <p className="mt-2 font-semibold">
        {gap === 0 ? (
          `${base} 가격과 같아요`
        ) : (
          <>
            {base}보다 <Money yen={Math.abs(gap)} fxJpy={fxJpy} /> {gap < 0 ? "싸요" : "비싸요"}
          </>
        )}
      </p>
      {!one && yen > best.yen && (
        <p>
          제일 싼 곳은 {best.storeName}, <Money yen={yen - best.yen} fxJpy={fxJpy} /> 차이예요
        </p>
      )}
      {vsKorea}
      {amounts}
    </div>
  );
}
