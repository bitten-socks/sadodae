// 첫 화면의 찍는 틀. 꺼져 있으면 병과 가격표 그림, 켜져 있으면 카메라 화면만, 읽는 동안은 찍은 사진 위로 빛이 지나간다.
// 틀 안에는 글자와 버튼을 두지 않는다. 상태는 Camera가 틀 밖에서 글자로 알린다. 움직임은 globals.css의 view-*
import { useId, type ReactNode } from "react";
import { LOGO, LOGO_MARK } from "./handwriting";

const CORNERS = [
  "left-4 top-4 rounded-tl-[18px] border-l-[3px] border-t-[3px]",
  "right-4 top-4 rounded-tr-[18px] border-r-[3px] border-t-[3px]",
  "bottom-4 left-4 rounded-bl-[18px] border-b-[3px] border-l-[3px]",
  "bottom-4 right-4 rounded-br-[18px] border-b-[3px] border-r-[3px]",
];

export function Viewfinder({ live, photo, busy, children }: { live: boolean; photo: string | null; busy: boolean; children: ReactNode }) {
  const drawn = !live && !photo; // 그림이 보이는 때
  return (
    <div className={`relative h-[46dvh] max-h-[460px] min-h-64 overflow-hidden rounded-[28px] ${drawn ? "bg-warm-tint" : "bg-black"}`}>
      {children}
      {photo && (
        <>
          {/* 사진과 틀의 비율이 다르면 남는 자리를 흐린 같은 사진으로 채운다 */}
          {/* eslint-disable-next-line @next/next/no-img-element -- 이 기기에서 만든 blob 주소 (서버에 없음) */}
          <img src={photo} alt="" className="absolute inset-0 size-full scale-110 object-cover opacity-60 blur-xl" />
          {/* eslint-disable-next-line @next/next/no-img-element -- 이 기기에서 만든 blob 주소 (서버에 없음) */}
          <img src={photo} alt="찍은 사진" className="absolute inset-0 size-full object-contain" />
        </>
      )}
      {drawn && <Bottle />}
      {CORNERS.map((c) => (
        <span key={c} className={`absolute size-8 ${drawn ? "border-amber" : "border-white"} ${c}`} aria-hidden />
      ))}
      {busy && <span className="view-beam absolute inset-x-0 h-24" aria-hidden />}
    </div>
  );
}

const GLASS = "M108 46h24v20c0 9 6 13 14 15 15 4 24 13 24 29v92a18 18 0 0 1-18 18H88a18 18 0 0 1-18-18v-92c0-16 9-25 24-29 8-2 14-6 14-15z";
const STAR = "M0-10C1-3 3-1 10 0 3 1 1 3 0 10-1 3-3 1-10 0-3-1-1-3 0-10z";

/** 빛을 받은 위스키 병과 가격표. 라벨은 우리 로고다 (실제 상표를 그리지 않는다) */
function Bottle() {
  const id = useId();
  const url = (name: string) => `url(#${id}${name})`;
  return (
    <svg viewBox="0 0 240 270" className="view-art absolute inset-0 m-auto h-[88%]" aria-hidden>
      <defs>
        <radialGradient id={`${id}halo`}>
          <stop offset="0" stopColor="var(--art-glow)" stopOpacity="0.55" />
          <stop offset="0.6" stopColor="var(--art-glow)" stopOpacity="0.2" />
          <stop offset="1" stopColor="var(--art-glow)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}liquid`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--art-liquid-light)" />
          <stop offset="0.5" stopColor="var(--art-liquid)" />
          <stop offset="1" stopColor="var(--art-liquid-deep)" />
        </linearGradient>
        <linearGradient id={`${id}cap`} x1="0" x2="1">
          <stop offset="0" stopColor="var(--art-cap)" />
          <stop offset="0.35" stopColor="var(--art-cap-light)" />
          <stop offset="1" stopColor="var(--art-cap-deep)" />
        </linearGradient>
        <linearGradient id={`${id}shine`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.85" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.1" />
        </linearGradient>
        {/* 술이 찬 곳에만 그늘이 지게 위쪽은 비운다 */}
        <linearGradient id={`${id}shade`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.25" stopColor="var(--art-glass-shade)" stopOpacity="0" />
          <stop offset="0.5" stopColor="var(--art-glass-shade)" stopOpacity="0.18" />
        </linearGradient>
        <clipPath id={`${id}glass`}>
          <path d={GLASS} />
        </clipPath>
      </defs>
      <circle cx="120" cy="134" r="118" fill={url("halo")} className="view-glow" />
      <ellipse cx="120" cy="226" rx="66" ry="8" fill="var(--art-shadow)" opacity="0.18" />

      <g clipPath={url("glass")}>
        <rect x="60" y="40" width="120" height="190" fill="#fff" opacity="0.75" />
        <path className="view-wave" d="M40 98q20-7 40 0t40 0 40 0 40 0 40 0 40 0V240H40z" fill={url("liquid")} />
        {/* 각진 유리의 면 */}
        <path d="M70 60h22v164H70z" fill="#fff" opacity="0.14" />
        <path d="M148 60h22v164h-22z" fill={url("shade")} />
        <path d="M70 206h100v16H70z" fill="var(--art-glass-shade)" opacity="0.14" />
      </g>
      <rect x="77" y="104" width="6" height="92" rx="3" fill={url("shine")} />
      <rect x="112" y="48" width="4" height="22" rx="2" fill="#fff" opacity="0.7" />
      <rect x="102" y="18" width="36" height="24" rx="6" fill={url("cap")} />
      <rect x="105" y="42" width="30" height="5" rx="2" fill="var(--art-glow)" />

      <rect x="90" y="128" width="60" height="54" rx="5" fill="var(--art-label)" />
      <rect x="94" y="132" width="52" height="46" rx="3" fill="none" stroke="var(--art-label-line)" strokeWidth="0.8" />
      <g transform="translate(101 160) scale(0.045)" fill="var(--art-ink)">
        {LOGO.map(({ d }, i) => (
          <path key={i} d={d} />
        ))}
        <path d={LOGO_MARK} />
      </g>
      <path d="M108 168h24" stroke="var(--art-label-line)" strokeWidth="1.2" strokeLinecap="round" />

      <g transform="rotate(7 176 206)">
        <rect x="141" y="188" width="74" height="42" rx="9" fill="var(--art-shadow)" opacity="0.14" />
        <rect x="140" y="184" width="74" height="42" rx="9" fill="#fff" />
        <path d="M140 193a9 9 0 0 1 9-9h6v42h-6a9 9 0 0 1-9-9z" fill="var(--art-tag)" />
        <text x="185" y="213" textAnchor="middle" fontSize="21" fontWeight="800" fill="var(--art-ink)">
          ¥ ?
        </text>
      </g>

      <path d={STAR} transform="translate(52 72) scale(1.1)" fill="var(--art-glow)" className="view-star" />
      <path d={STAR} transform="translate(196 104) scale(0.8)" fill="var(--art-spark)" className="view-star" style={{ animationDelay: "-1.1s" }} />
      <path d={STAR} transform="translate(40 168) scale(0.6)" fill="var(--art-spark)" className="view-star" style={{ animationDelay: "-0.5s" }} />
    </svg>
  );
}
