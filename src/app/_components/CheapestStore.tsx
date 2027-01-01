import type { City } from "@/market/city";
import type { Market } from "@/market/market";
import { googleDirectionsUrl, googleMapUrl, storePlace } from "@/web/storePlaces";
import { MapViewer } from "./MapViewer";
import { Money } from "./Money";
import { StoreMap } from "./StoreMap";

/** 이 지역에서 이 술이 가장 싼 매장과, 가격을 확인한 매장이 모두 보이는 지도. 지도를 누르면 사이트 안에서 크게 열리고, 아래 버튼은 가장 싼 매장의 구글 지도로 이어진다 */
export function CheapestStore({ city, market, fxJpy }: { city: City; market: Market; fxJpy: number }) {
  const s = market.shops[0];
  const place = storePlace(city, s.storeName);
  const shops = market.shops.flatMap((o) => {
    const p = storePlace(city, o.storeName);
    return p ? [{ name: o.storeName, branch: p.branch, lat: p.lat, lng: p.lng, price: <Money yen={o.yen} fxJpy={fxJpy} />, mapUrl: googleMapUrl(p), directionsUrl: googleDirectionsUrl(p) }] : [];
  });
  const others = shops.slice(1); // 지도는 제일 싼 곳의 위치를 알 때만 보이므로 첫 매장이 제일 싼 곳이다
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
          <MapViewer shops={shops}>
            <StoreMap best={place} others={others} />
          </MapViewer>
          {others.length > 0 && (
            <p className="flex flex-wrap gap-x-3 px-4 pt-2 text-xs font-semibold">
              <span className="flex items-center gap-1.5">
                <span className="size-3 rounded-full bg-(--map-best)" aria-hidden />
                제일 싼 곳
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-(--map-other)" aria-hidden />
                다른 매장 {others.length}곳
              </span>
            </p>
          )}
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
