import { daysAgo, domesticLabel, fmtKrwShort, fmtYen, type Domestic } from "@/web/pricing";
import type { StorePrice } from "@/web/queries";
import { cheapestStore, googleDirectionsUrl, googleMapUrl, storePlace, type StorePlace } from "@/web/storePlaces";
import { MapViewer, type MapShop } from "./MapViewer";
import { StoreMap } from "./StoreMap";

/** 일본에서 볼 때: 고른 도시에서 이 술이 가장 싼 매장과, 가격을 확인한 매장이 모두 보이는 지도. 지도를 누르면 사이트 안에서 크게 열리고, 아래 버튼은 가장 싼 매장의 구글 지도로 이어진다 */
export function CheapestStore({ city, stores, domestic, today }: { city: string; stores: StorePrice[]; domestic: Domestic | null; today: string }) {
  const s = cheapestStore(stores);
  if (!s) {
    return (
      <section className="mt-3 rounded-xl border border-line px-4 py-3">
        <h2 className="text-sm font-bold">{city}에서 제일 싼 곳</h2>
        <p className="mt-0.5 text-sm text-muted">아직 이 술의 {city} 매장 가격을 확인하지 못했어요.</p>
      </section>
    );
  }
  const place = storePlace(s.area, s.storeName);
  // 사진으로 등록된 매장이 조사한 매장과 이름이 같을 수 있어 같은 위치는 가장 싼 가격으로 한 번만 표시한다
  const shops = new Map<StorePlace, MapShop>();
  for (const o of [s, ...[...stores].sort((a, b) => a.taxFreeYen - b.taxFreeYen)]) {
    const p = storePlace(o.area, o.storeName);
    if (!p || shops.has(p)) continue;
    const price = (
      <>
        {fmtYen(o.taxFreeYen)} <span className="block text-xs font-normal text-muted">면세 · 약 {fmtKrwShort(o.krw)}</span>
      </>
    );
    shops.set(p, { name: o.storeName, branch: p.branch, lat: p.lat, lng: p.lng, price, mapUrl: googleMapUrl(p), directionsUrl: googleDirectionsUrl(p) });
  }
  const others = [...shops.keys()].filter((p) => p !== place);
  return (
    <section className="mt-3 overflow-hidden rounded-xl border border-line">
      <div className="flex items-start justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-xs font-bold text-accent">
            {city}에서 제일 싼 곳{stores.length > 1 && <span className="font-normal text-muted"> · 확인된 {stores.length}곳 중</span>}
          </h2>
          <p className="mt-0.5 text-lg font-extrabold leading-snug">
            {s.storeName} {place?.branch && <span className="text-sm font-normal text-muted">{place.branch}</span>}
          </p>
          <p className="text-xs text-muted">{daysAgo(s.observedOn, today)} 확인 · 매장에 없거나 값이 바뀌었을 수 있어요</p>
        </div>
        <div className="shrink-0 text-right tabular-nums">
          <p className="text-xl font-extrabold leading-tight">{fmtYen(s.taxFreeYen)}</p>
          <p className="text-xs text-muted">면세 · 약 {fmtKrwShort(s.krw)}</p>
          {domestic && <p className="text-xs text-muted">{domesticLabel(domestic)} {fmtKrwShort(domestic.krw)}</p>}
        </div>
      </div>
      {place && (
        <>
          <MapViewer shops={[...shops.values()]}>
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
