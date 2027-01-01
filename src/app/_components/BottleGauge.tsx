import { useId } from "react";

// 담은 양만큼 차오르는 병. 면세 한도(2L)가 가득 찬 병이다. 글자로도 양을 함께 적어 두므로 그림은 장식이다.
// 외곽선 없이 색 면으로만 그리고, 두 겹 물결이 늘 찰랑이다가 양이 바뀌면 크게 출렁인다 (움직임은 globals.css의 bottle-*)
export const BOTTLE = "M25 6h14v24c0 10 17 16 17 34v58a14 14 0 0 1-14 14H22a14 14 0 0 1-14-14V64c0-18 17-24 17-34z";
const BOTTOM = 136;
// 아래에서부터 몸통·어깨·목의 부피 비율과 높이. 넓은 몸통이 먼저 차므로 높이가 아니라 부피로 맞춘다
const PARTS = [
  { share: 0.8, height: 72 },
  { share: 0.17, height: 34 },
  { share: 0.03, height: 24 },
];
// 폭 64마다 되풀이되는 물결. 64만큼 옆으로 흘려도, 기울여도 병 밖까지 이어지게 넉넉히 그린다
const WAVE = `M-96 ${BOTTOM}q16 -8 32 0${"t32 0".repeat(9)}V320H-96z`;

const TONES = { warm: "fill-warm", danger: "fill-danger", light: "fill-current" };

function levelOf(ratio: number): number {
  if (ratio <= 0) return -8; // 빈 병에서는 물결 끝도 보이지 않게
  let left = Math.min(1, ratio);
  let h = 0;
  for (const p of PARTS) {
    h += Math.min(1, left / p.share) * p.height;
    left = Math.max(0, left - p.share);
  }
  return h;
}

/** tone: 보통 warm, 한도를 넘으면 danger. 빨간 바탕 위에서는 light */
export function BottleGauge({ ratio, tone, className = "" }: { ratio: number; tone: keyof typeof TONES; className?: string }) {
  const id = useId();
  const level = levelOf(ratio);
  return (
    <svg viewBox="0 0 64 144" className={`shrink-0 ${className}`} aria-hidden>
      <clipPath id={id}>
        <path d={BOTTLE} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <rect width="64" height="144" className="fill-current opacity-15" />
        <g className="transition-transform duration-700 ease-out motion-reduce:transition-none" style={{ transform: `translateY(${-level}px)` }}>
          {/* 양이 바뀌면 key가 달라져 출렁임이 처음부터 다시 돈다 */}
          <g key={level} className="bottle-slosh">
            <g className="bottle-sway">
              <path d={WAVE} className={`bottle-wave-back opacity-55 ${TONES[tone]}`} />
              <path d={WAVE} className={`bottle-wave ${TONES[tone]}`} />
            </g>
          </g>
        </g>
        <path d="M16 72v34" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.45" />
      </g>
    </svg>
  );
}
