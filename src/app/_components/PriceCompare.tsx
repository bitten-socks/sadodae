import { checkShelfPrice, fmtKrwShort, fmtYen } from "@/web/pricing";

/** 엔 가격을 원화로 바꿔 면세점가(또는 국내 판매가)와 나란히 보여 준다. 모든 줄이 원화라 바로 비교된다. */
export function PriceCompare({ yen, taxIncluded = true, domesticKrw, domesticLabel, fxJpy }: { yen: number; taxIncluded?: boolean; domesticKrw: number | null; domesticLabel: string; fxJpy: number }) {
  const c = checkShelfPrice(yen, taxIncluded, domesticKrw, fxJpy);
  const rows = [
    { label: "면세 받으면", krw: c.krwTaxFree, sub: fmtYen(c.taxFreeYen), strong: true },
    { label: "세금 포함", krw: c.krwWithTax, sub: fmtYen(c.krwWithTax / fxJpy), strong: false },
  ];
  return (
    <div className="mt-2 rounded-lg border border-neutral-200 px-3 py-2 text-sm dark:border-neutral-800">
      <dl className="space-y-1">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline gap-2">
            <dt className="flex-1 text-neutral-600 dark:text-neutral-400">
              {r.label} <span className="text-xs text-neutral-500">{r.sub}</span>
            </dt>
            <dd className={`tabular-nums ${r.strong ? "text-base font-bold" : ""}`}>{fmtKrwShort(r.krw)}</dd>
          </div>
        ))}
        <div className="flex items-baseline gap-2 border-t border-neutral-200 pt-1 dark:border-neutral-800">
          <dt className="flex-1 text-neutral-600 dark:text-neutral-400">{domesticLabel}</dt>
          <dd className={`tabular-nums ${domesticKrw != null ? "text-base font-bold" : "text-neutral-500"}`}>{domesticKrw != null ? fmtKrwShort(domesticKrw) : "확인 중"}</dd>
        </div>
      </dl>
      <p className="mt-1 text-right text-[11px] text-neutral-500">1엔 {fxJpy.toFixed(2)}원 기준</p>
    </div>
  );
}
