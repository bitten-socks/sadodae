import { airportGapYen, type AirportPrice } from "@/market/airport";
import { savedVsKorea, type Market } from "@/market/market";
import { koreaPrice, notInDutyFree } from "@/market/domestic";
import { cityName, type City } from "@/market/city";
import { Money } from "./Money";
import { MarketLabel } from "./ui";

/** 지역 대표가와 국내 면세점가. 면세점에 없는 술은 없다고 적고 국내 구매가와 견준다. 이 지역 공항에서 팔면 제일 싼 공항의 면세가도 적는다. 추천 카드, 술 화면, 가격 확인 결과가 같이 쓴다 */
export function PriceLines({ id, city, market, dutyFreeKrw, airport, fxJpy }: { id: string; city: City; market: Market | null; dutyFreeKrw: number | null; airport: AirportPrice | undefined; fxJpy: number }) {
  const korea = koreaPrice(id, dutyFreeKrw);
  const saved = market && savedVsKorea(market.avgYen, korea?.krw, fxJpy);
  const where = korea?.from === "domestic" ? "국내 구매가" : "면세점";
  const absent = dutyFreeKrw == null ? notInDutyFree(id) : null;
  const gap = airport && market && airportGapYen(airport, market);
  return (
    <div className="mt-1">
      <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-2">
        <dt className="text-xs font-semibold text-muted">{cityName(city)} 대표가</dt>
        {market ? (
          <dd>
            <b className="text-lg font-extrabold leading-tight">
              <Money yen={market.avgYen} fxJpy={fxJpy} />
            </b>{" "}
            <span className="inline-block text-xs text-muted">
              <Money yen={market.avgYen} fxJpy={fxJpy} sub /> · <MarketLabel market={market} />
            </span>
          </dd>
        ) : (
          <dd className="text-sm text-muted">시세를 모으는 중이에요</dd>
        )}
        <dt className="text-xs font-semibold text-muted">국내 면세점가</dt>
        <dd className="text-sm">{dutyFreeKrw != null ? <b className="font-bold"><Money krw={dutyFreeKrw} fxJpy={fxJpy} /></b> : <span className="text-muted">{absent ? "면세점에 없음" : "정보 없음"}</span>}</dd>
        {absent && (
          <>
            <dt className="text-xs font-semibold text-muted">국내 구매가</dt>
            <dd className="text-sm">
              {absent.krw != null ? (
                <b className="font-bold"><Money krw={absent.krw} fxJpy={fxJpy} /></b>
              ) : (
                <span className="text-muted">정보 없음</span>
              )}
            </dd>
          </>
        )}
        {airport && (
          <>
            <dt className="text-xs font-semibold text-muted">{airport.label}</dt>
            <dd className="text-sm">
              <b className="font-bold"><Money yen={airport.yen} fxJpy={fxJpy} /></b>{" "}
              <span className="inline-block text-xs text-muted">
                면세
                {gap != null && (gap === 0 ? " · 환급받은 시내와 같아요" : <> · {gap > 0 ? "환급받은 시내가" : "공항이"} <Money yen={Math.abs(gap)} fxJpy={fxJpy} /> 싸요</>)}
              </span>
            </dd>
          </>
        )}
      </dl>
      {saved != null &&
        (saved > 0 ? (
          <p className="mt-1.5">
            <span className="tag-warm">
              환급받으면 {where}보다 <Money krw={saved} fxJpy={fxJpy} /> 싸요
            </span>
          </p>
        ) : (
          <p className="mt-1 text-[13px] text-muted">
            환급받아도 {korea?.from === "domestic" ? "국내 구매가가" : "한국 면세점이"} <Money krw={-saved} fxJpy={fxJpy} /> 더 싸요
          </p>
        ))}
    </div>
  );
}
