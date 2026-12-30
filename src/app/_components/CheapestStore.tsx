import Image from "next/image";
import type { City } from "@/market/city";
import type { Market } from "@/market/market";
import { googleDirectionsUrl, googleMapUrl, storePlace } from "@/web/storePlaces";
import { Money } from "./Money";

/** 이 지역에서 이 술이 가장 싼 매장 한 곳과 그 위치 */
export function CheapestStore({ city, market, fxJpy }: { city: City; market: Market; fxJpy: number }) {
  const s = market.shops[0];
  const place = storePlace(city, s.storeName);
  return (
    <section className="mt-3 overflow-hidden rounded-xl border border-line">
      <div className="flex items-start justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-xs font-bold text-accent">
            {market.shops.length > 1 ? "제일 싼 곳" : "가격을 확인한 곳"}
            {market.shops.length > 1 && <span className="font-normal text-muted"> · 확인된 {market.shops.length}곳 중</span>}
          </h2>
          <p className="mt-0.5 text-lg font-extrabold leading-snug">
            {s.storeName} {place?.branch && <span className="text-sm font-normal text-muted">{place.branch}</span>}
          </p>
        </div>
        <div className="shrink-0 text-right tabular-nums">
          <p className="text-xl font-extrabold leading-tight"><Money yen={s.yen} fxJpy={fxJpy} /></p>
          <p className="text-xs text-muted"><Money yen={s.yen} fxJpy={fxJpy} sub /></p>
        </div>
      </div>
      {place && (
        <>
          <a href={googleMapUrl(place)} target="_blank" rel="noopener noreferrer" className="block border-y border-line">
            <Image src={`/store-maps/${place.map}.webp`} alt={`${s.storeName} 위치 지도. 누르면 구글 지도가 열려요`} width={500} height={256} unoptimized className="block h-auto w-full" />
          </a>
          <p className="px-4 pt-2 text-xs text-muted">
            <span lang="ja">{place.nameJa}{place.address && ` · ${place.address}`}</span> · 지도{" "}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline">© OpenStreetMap</a>
          </p>
          <div className="grid grid-cols-2 gap-2 px-4 pb-4 pt-2">
            <a href={googleMapUrl(place)} target="_blank" rel="noopener noreferrer" className="btn-small">구글 지도로 보기</a>
            <a href={googleDirectionsUrl(place)} target="_blank" rel="noopener noreferrer" className="btn-small">길찾기</a>
          </div>
        </>
      )}
    </section>
  );
}
