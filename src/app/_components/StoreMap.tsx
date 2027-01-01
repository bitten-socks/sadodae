import { mapView, placeOn, tilesOf, type Point } from "@/web/storeMap";

/** 가격을 확인한 매장을 모두 표시한 지도. 제일 싼 곳은 큰 빨간 표시, 나머지는 작은 파란 표시 */
export function StoreMap({ best, others, label }: { best: Point; others: Point[]; label: string }) {
  const view = mapView([best, ...others]);
  const b = placeOn(view, best);
  return (
    <svg viewBox={`0 0 ${view.width} ${view.height}`} role="img" aria-label={label} className="block h-auto w-full bg-sand">
      {/* 줄여 그릴 때 조각 사이에 실금이 보이지 않게 조금 겹친다 */}
      {tilesOf(view).map((t) => (
        <image key={t.path} href={t.path} x={t.left} y={t.top} width={256.6} height={256.6} />
      ))}
      <g stroke="#fff">
        {others.map((p) => {
          const { x, y } = placeOn(view, p);
          return <circle key={`${p.lat},${p.lng}`} cx={x} cy={y} r="9" fill="var(--map-other)" strokeWidth="3" />;
        })}
        {/* 핀 모양은 북쪽의 가까운 매장을 가려서 동그라미로 둔다 */}
        <circle cx={b.x} cy={b.y} r="15" fill="var(--map-best)" strokeWidth="4" />
      </g>
      <circle cx={b.x} cy={b.y} r="5" fill="#fff" />
    </svg>
  );
}
