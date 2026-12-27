import { useId } from "react";

// 담은 양만큼 차오르는 병. 면세 한도(2L)가 가득 찬 병이다. 글자로도 양을 함께 적어 두므로 그림은 장식이다.
const BOTTLE = "M12 4h8v14c0 6 7 7 7 14v32a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V32c0-7 7-8 7-14z";
// 아래에서부터 몸통·어깨·목의 부피 비율과 높이. 넓은 몸통이 먼저 차므로 높이가 아니라 부피로 맞춘다
const PARTS = [
  { share: 0.71, height: 36 },
  { share: 0.19, height: 14 },
  { share: 0.1, height: 14 },
];

function levelOf(ratio: number): number {
  let left = Math.max(0, Math.min(1, ratio));
  let h = 0;
  for (const p of PARTS) {
    h += Math.min(1, left / p.share) * p.height;
    left = Math.max(0, left - p.share);
  }
  return h;
}

export function BottleGauge({ ratio, over, className = "" }: { ratio: number; over: boolean; className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 32 72" className={`shrink-0 ${className}`} aria-hidden>
      <clipPath id={id}>
        <path d={BOTTLE} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <rect width="32" height="72" className="fill-current opacity-15" />
        <rect
          x="0"
          y="68"
          width="32"
          height="64"
          className={`transition-transform duration-500 motion-reduce:transition-none ${over ? "fill-danger" : "fill-warm"}`}
          style={{ transform: `translateY(${-levelOf(ratio)}px)` }}
        />
      </g>
      <path d={BOTTLE} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M11 4h10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
