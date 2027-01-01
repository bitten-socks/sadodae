// 매장 위치 지도의 보이는 범위와 조각(타일): 작은 지도(StoreMap)와 크게 보는 지도(MapViewer).
// 조각은 보는 사람의 브라우저가 OpenStreetMap에서 바로 받는다. 미리 받아 두거나 우리 서버에 모아 두는 것은 그쪽 이용 규칙이 금지한다
// (https://operations.osmfoundation.org/policies/tiles/). 지도에는 출처를 늘 보여 준다.
// 제일 싼 매장을 한가운데에 두고, 그 술의 가격이 있는 매장이 모두 들어오는 가장 가까운 배율을 고른다. 작은 지도의 좌표는 폭 500인 그림 기준이다.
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

const TILE = 256;
const tileUrl = (zoom: number, x: number, y: number) => `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`;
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

/** 그림을 덮는 조각들 */
export function tilesOf(view: MapView) {
  const tiles = [];
  for (let y = Math.floor(view.top / TILE); y * TILE < view.top + view.height; y++) {
    for (let x = Math.floor(view.left / TILE); x * TILE < view.left + view.width; x++) {
      tiles.push({ left: x * TILE - view.left, top: y * TILE - view.top, url: tileUrl(view.zoom, x, y) });
    }
  }
  return tiles;
}

/** 크게 보는 지도의 자리: 가운데(세계 전체를 1로 본 좌표)와 배율. 배율은 소수일 수 있다 */
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}
type Offset = { x: number; y: number }; // 화면 가운데에서 잰 픽셀

const CLOSEST = 18;
const limit = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const world = (p: Point) => {
  const { x, y } = project(p, 0);
  return { x: x / TILE, y: y / TILE };
};
const scaleOf = (zoom: number) => TILE * 2 ** zoom; // 세계 전체의 픽셀 폭

/** 제일 싼 매장을 가운데에 두고 모든 매장이 들어오는 자리 */
export function fitCamera(best: Point, others: Point[], width: number, height: number): Camera {
  const c = world(best);
  const room = { x: Math.max(1, width / 2 - 48), y: Math.max(1, height / 2 - 48) };
  const zooms = others.map(world).flatMap((p) => [Math.log2(room.x / TILE / Math.abs(p.x - c.x)), Math.log2(room.y / TILE / Math.abs(p.y - c.y))]);
  return { ...c, zoom: limit(Math.min(MAX_ZOOM, ...zooms), MIN_ZOOM, CLOSEST) };
}

export function panBy(c: Camera, by: Offset): Camera {
  const s = scaleOf(c.zoom);
  return { ...c, x: limit(c.x - by.x / s, 0, 1), y: limit(c.y - by.y / s, 0, 1) };
}

/** at(손가락 자리)이 가리키는 곳을 그대로 두고 확대·축소한다 */
export function zoomAround(c: Camera, by: number, at: Offset = { x: 0, y: 0 }): Camera {
  const zoom = limit(c.zoom + by, MIN_ZOOM, CLOSEST);
  const shift = 1 / scaleOf(c.zoom) - 1 / scaleOf(zoom);
  return { x: limit(c.x + at.x * shift, 0, 1), y: limit(c.y + at.y * shift, 0, 1), zoom };
}

export function screenOf(c: Camera, p: Point, width: number, height: number) {
  const w = world(p);
  const s = scaleOf(c.zoom);
  return { x: width / 2 + (w.x - c.x) * s, y: height / 2 + (w.y - c.y) * s };
}

/** 지금 화면에 보이는 조각만 */
export function cameraTiles(c: Camera, width: number, height: number) {
  const level = limit(Math.round(c.zoom), MIN_ZOOM, CLOSEST);
  const size = scaleOf(c.zoom) / 2 ** level;
  const left = c.x * scaleOf(c.zoom) - width / 2;
  const top = c.y * scaleOf(c.zoom) - height / 2;
  const last = 2 ** level - 1;
  const tiles = [];
  for (let y = Math.max(0, Math.floor(top / size)); y <= last && y * size < top + height; y++) {
    for (let x = Math.max(0, Math.floor(left / size)); x <= last && x * size < left + width; x++) {
      tiles.push({ url: tileUrl(level, x, y), left: x * size - left, top: y * size - top, size });
    }
  }
  return tiles;
}
