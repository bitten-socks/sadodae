// 첫 화면의 찍는 틀. 꺼져 있으면 병과 가격표 그림, 켜져 있으면 카메라 위에 옅은 자리 표시, 읽는 동안은 찍은 사진 위로 선이 지나간다.
// 그림은 장식이고, 상태는 Camera가 글자로 알린다. 선의 움직임은 globals.css의 scan-line
import type { ReactNode } from "react";

export function Viewfinder({ live, photo, busy, children }: { live: boolean; photo: string | null; busy: boolean; children: ReactNode }) {
  const drawn = !live && !photo; // 그림이 보이는 때
  return (
    <div className={`relative h-[50dvh] max-h-[460px] min-h-72 overflow-hidden rounded-3xl ${drawn ? "bg-warm-tint" : "bg-black"}`}>
      {children}
      {/* eslint-disable-next-line @next/next/no-img-element -- 이 기기에서 만든 blob 주소 (서버에 없음) */}
      {photo && <img src={photo} alt="찍은 사진" className="absolute inset-0 size-full object-contain" />}
      {!photo && (
        <svg viewBox="0 0 200 260" className="absolute inset-x-0 top-[7%] mx-auto h-[74%]" aria-hidden>
          {/* 병: 외곽선 없이 면으로만 (담기의 병과 같은 모양새) */}
          <path d="M86 14h28v42c0 16 22 22 22 46v78a14 14 0 0 1-14 14H78a14 14 0 0 1-14-14v-78c0-24 22-30 22-46z" className={live ? "fill-white opacity-20" : "fill-warm"} />
          {drawn && (
            <>
              <rect x="86" y="14" width="28" height="14" rx="3" className="fill-on-amber" />
              <rect x="64" y="116" width="72" height="42" className="fill-white" />
              <rect x="76" y="128" width="48" height="6" rx="3" className="fill-warm opacity-40" />
              <rect x="84" y="141" width="32" height="6" rx="3" className="fill-warm opacity-40" />
            </>
          )}
          <rect x="54" y="208" width="92" height="36" rx="8" className={live ? "fill-black/35 stroke-white" : "fill-white"} strokeWidth={live ? 1.5 : 0} strokeDasharray="6 5" />
          <text x="100" y="232" textAnchor="middle" fontSize="17" fontWeight="700" className={live ? "fill-white" : "fill-[#c2410c]"}>
            {live ? "가격표" : "¥ ?"}
          </text>
        </svg>
      )}
      {(["left-4 top-4 border-l-4 border-t-4 rounded-tl-2xl", "right-4 top-4 border-r-4 border-t-4 rounded-tr-2xl", "left-4 bottom-4 border-l-4 border-b-4 rounded-bl-2xl", "right-4 bottom-4 border-r-4 border-b-4 rounded-br-2xl"] as const).map((c) => (
        <span key={c} className={`absolute size-9 border-amber ${c}`} aria-hidden />
      ))}
      {(drawn || busy) && <span className="scan-line absolute inset-x-8 h-1 rounded-full bg-amber" aria-hidden />}
    </div>
  );
}
