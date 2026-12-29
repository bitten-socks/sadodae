import { checkShelfPrice, fmtKrwShort, fmtYen } from "@/web/pricing";

/** 엔 가격을 원화로 바꿔 국내 판매가·면세점가와 나란히 보여 준다. 모든 줄이 원화라 바로 비교된다. */
export function PriceCompare({ yen, taxIncluded = true, retailKrw, dutyFreeKrw, fxJpy }: { yen: number; taxIncluded?: boolean; retailKrw: number | null; dutyFreeKrw: number | null; fxJpy: number }) {
  const c = checkShelfPrice(yen, taxIncluded, null, fxJpy);
  const rows = [
    { label: "면세 받으면", krw: c.krwTaxFree, sub: fmtYen(c.taxFreeYen), strong: true },
    { label: "세금 포함", krw: c.krwWithTax, sub: fmtYen(c.krwWithTax / fxJpy), strong: false },
  ];
  return (
    <div className="mt-2 rounded-lg border border-line bg-paper px-3 py-2.5 text-sm">
      <dl className="space-y-1">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline gap-2">
            <dt className="flex-1 text-muted">
              {r.label} <span className="text-xs text-muted">{r.sub}</span>
            </dt>
            <dd className={`tabular-nums ${r.strong ? "text-base font-extrabold" : ""}`}>{fmtKrwShort(r.krw)}</dd>
          </div>
        ))}
        <div className="space-y-1 border-t border-line pt-1">
          {[
            { label: "국내 판매가", krw: retailKrw },
            { label: "면세점가", krw: dutyFreeKrw },
          ].map((r) => (
            <div key={r.label} className="flex items-baseline gap-2">
              <dt className="flex-1 text-muted">{r.label}</dt>
              <dd className={`tabular-nums ${r.krw != null ? "text-base font-extrabold" : "text-muted"}`}>{r.krw != null ? fmtKrwShort(r.krw) : "모으는 중"}</dd>
            </div>
          ))}
        </div>
      </dl>
      <p className="mt-1 text-right text-[11px] text-muted">1엔 {fxJpy.toFixed(2)}원 기준</p>
    </div>
  );
}
