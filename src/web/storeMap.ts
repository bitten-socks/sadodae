// 매장 위치 지도의 보이는 범위와 조각(타일). 화면(StoreMap)과 조각을 받는 스크립트(scripts/store-maps.ts)가 같은 계산을 쓴다.
// 그 술의 가격이 있는 매장이 모두 들어오는 가장 가까운 배율을 고른다. 좌표는 폭 500인 그림 기준이다.
export interface Point {
  lat: number;
  lng: number;
}

export interface MapView {
  zoom: number;
  width: number;
  height: number;
  left: number; // 그림 왼쪽 위의 세계 좌표 (픽셀)
  top: number;
}

export const TILE = 256;
const WIDTH = 500;
const MARGIN = 36; // 가장자리 매장의 표시가 잘리지 않게
const MAX_ZOOM = 16;
const MIN_ZOOM = 10;

/** 웹 메르카토르 세계 좌표 (픽셀) */
function project(p: Point, zoom: number) {
  const size = TILE * 2 ** zoom;
  const rad = (p.lat * Math.PI) / 180;
  return { x: ((p.lng + 180) / 360) * size, y: ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * size };
}

export function mapView(points: Point[]): MapView {
  for (let zoom = MAX_ZOOM; ; zoom--) {
    const at = points.map((p) => project(p, zoom));
    const [xs, ys] = [at.map((p) => p.x), at.map((p) => p.y)];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // 멀리 떨어진 매장은 그림을 높여 길 이름이 보이는 배율을 지킨다
    const height = zoom >= 14 ? 256 : 360;
    if (zoom > MIN_ZOOM && (x1 - x0 > WIDTH - MARGIN * 2 || y1 - y0 > height - MARGIN * 2)) continue;
    return { zoom, width: WIDTH, height, left: Math.round((x0 + x1 - WIDTH) / 2), top: Math.round((y0 + y1 - height) / 2) };
  }
}

/** 그림 안에서의 자리 */
export function placeOn(view: MapView, p: Point) {
  const { x, y } = project(p, view.zoom);
  return { x: Math.round((x - view.left) * 10) / 10, y: Math.round((y - view.top) * 10) / 10 };
}

/** 그림을 덮는 조각들. path는 public 아래 주소 */
export function tilesOf(view: MapView) {
  const tiles = [];
  for (let y = Math.floor(view.top / TILE); y * TILE < view.top + view.height; y++) {
    for (let x = Math.floor(view.left / TILE); x * TILE < view.left + view.width; x++) {
      tiles.push({ zoom: view.zoom, x, y, left: x * TILE - view.left, top: y * TILE - view.top, path: `/map-tiles/${view.zoom}-${x}-${y}.webp` });
    }
  }
  return tiles;
}

/** 한 도시 매장들의 모든 조합. 술마다 가격이 있는 매장이 다르므로 어느 조합이든 조각이 있어야 한다 */
export function subsets<T>(list: T[]): T[][] {
  return list.reduce<T[][]>((all, item) => [...all, ...all.map((s) => [...s, item])], [[]]).filter((s) => s.length > 0);
}
