// 일본 매장의 위치 (data/store-places.json). 조사 영상 설명의 지도 링크나 공개된 주소로 확인한 매장만 넣는다.
// 매장이 늘면 이 파일에 도시와 DB의 매장 이름으로 한 줄 더한다. 위치를 모르는 매장은 지도 없이 이름만 보여 준다.
import data from "../../data/store-places.json";

export interface StorePlace {
  branch?: string; // 정확한 지점이나 층
  nameJa: string; // 간판·지도에 나오는 이름
  address?: string;
  lat: number;
  lng: number;
  cid?: string; // Google 지도의 장소 번호
}

const places = data as Record<string, Record<string, StorePlace>>;

export const storePlace = (area: string, storeName: string): StorePlace | null => places[area]?.[storeName] ?? null;

export const googleMapUrl = (p: StorePlace) =>
  p.cid
    ? `https://www.google.com/maps?cid=${p.cid}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([p.nameJa, p.address].filter(Boolean).join(" "))}`;

export const googleDirectionsUrl = (p: StorePlace) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;

/** OpenStreetMap 공식 퍼가기 주소. 키와 요금이 없다 */
export function embedMapUrl(p: StorePlace): string {
  const [dx, dy] = [0.0045, 0.0018];
  const box = [p.lng - dx, p.lat - dy, p.lng + dx, p.lat + dy].map((n) => n.toFixed(6)).join(",");
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(box)}&layer=mapnik&marker=${p.lat}%2C${p.lng}`;
}

/** 면세가가 가장 싼 매장. 값이 같으면 최근에 확인한 곳 */
export function cheapestStore<T extends { taxFreeYen: number; observedOn: string }>(stores: T[]): T | null {
  return [...stores].sort((a, b) => a.taxFreeYen - b.taxFreeYen || b.observedOn.localeCompare(a.observedOn))[0] ?? null;
}
