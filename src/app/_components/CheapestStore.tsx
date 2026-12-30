import { daysAgo, domesticLabel, fmtKrwShort, fmtYen, type Domestic } from "@/web/pricing";
import type { StorePrice } from "@/web/queries";
import { cheapestStore, embedMapUrl, googleDirectionsUrl, googleMapUrl, storePlace } from "@/web/storePlaces";

/** 일본에서 볼 때: 고른 도시에서 이 술이 가장 싼 매장 한 곳과 그 위치 */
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
          {/* 지도 위에서도 화면이 스크롤되게 만질 수 없게 두고, 자세한 지도는 Google 지도로 연다 */}
          <iframe src={embedMapUrl(place)} title={`${s.storeName} 위치`} loading="lazy" tabIndex={-1} className="pointer-events-none block h-44 w-full border-y border-line" />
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
