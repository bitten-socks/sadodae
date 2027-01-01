// 매장 위치 지도의 보이는 범위와 조각(타일). 화면(StoreMap)과 조각을 받는 스크립트(scripts/store-maps.ts)가 같은 계산을 쓴다.
// 제일 싼 매장을 한가운데에 두고, 그 술의 가격이 있는 매장이 모두 들어오는 가장 가까운 배율을 고른다. 좌표는 폭 500인 그림 기준이다.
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

export function mapView(best: Point, others: Point[]): MapView {
  for (let zoom = MAX_ZOOM; ; zoom--) {
    const c = project(best, zoom);
    const away = others.map((p) => project(p, zoom));
    const dx = Math.max(0, ...away.map((p) => Math.abs(p.x - c.x)));
    const dy = Math.max(0, ...away.map((p) => Math.abs(p.y - c.y)));
    // 멀리 떨어진 매장은 그림을 높여 길 이름이 보이는 배율을 지킨다
    const height = zoom >= 14 ? 256 : 360;
    if (zoom > MIN_ZOOM && (dx > WIDTH / 2 - MARGIN || dy > height / 2 - MARGIN)) continue;
    return { zoom, width: WIDTH, height, left: Math.round(c.x - WIDTH / 2), top: Math.round(c.y - height / 2) };
  }
}

const APART = 19; // 빨간 표시와 파란 표시가 나란히 보이는 거리

/** 그림 안에서 표시할 자리. 제일 싼 매장에 바짝 붙은 매장은 가려지지 않게 같은 방향으로 조금 밀어 그린다 */
export function markersOn(view: MapView, best: Point, others: Point[]) {
  const on = (p: Point) => {
    const { x, y } = project(p, view.zoom);
    return { x: x - view.left, y: y - view.top };
  };
  const round = (p: { x: number; y: number }) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 });
  const b = on(best);
  return {
    best: round(b),
    others: others.map((p) => {
      const o = on(p);
      const d = Math.hypot(o.x - b.x, o.y - b.y);
      if (d >= APART || d === 0) return round(o);
      return round({ x: b.x + ((o.x - b.x) * APART) / d, y: b.y + ((o.y - b.y) * APART) / d });
    }),
  };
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

/** 한 도시 매장들로 나올 수 있는 모든 경우. 술마다 가격이 있는 매장과 제일 싼 곳이 다르므로 어느 경우든 조각이 있어야 한다 */
export function cases<T>(list: T[]): { best: T; others: T[] }[] {
  const sets = list.reduce<T[][]>((all, item) => [...all, ...all.map((s) => [...s, item])], [[]]);
  return sets.flatMap((s) => s.map((best) => ({ best, others: s.filter((p) => p !== best) })));
}
