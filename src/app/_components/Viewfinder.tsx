// 첫 화면의 찍는 틀. 꺼져 있으면 병과 가격표 그림, 켜져 있으면 카메라 위에 자리 표시, 읽는 동안은 찍은 사진 위로 빛이 지나간다.
// 틀 안에는 버튼을 두지 않는다. 상태는 Camera가 틀 밖에서 글자로 알린다. 빛의 움직임은 globals.css의 view-beam
import type { ReactNode } from "react";
import { BOTTLE, BottleGauge } from "./BottleGauge";

const CORNERS = [
  "left-4 top-4 rounded-tl-[18px] border-l-[3px] border-t-[3px]",
  "right-4 top-4 rounded-tr-[18px] border-r-[3px] border-t-[3px]",
  "bottom-4 left-4 rounded-bl-[18px] border-b-[3px] border-l-[3px]",
  "bottom-4 right-4 rounded-br-[18px] border-b-[3px] border-r-[3px]",
];

export function Viewfinder({ live, photo, busy, children }: { live: boolean; photo: string | null; busy: boolean; children: ReactNode }) {
  const drawn = !live && !photo; // 그림이 보이는 때
  return (
    // 376px: 제목, 셔터, 담기 줄, 탭이 차지하는 높이. 작은 화면에서도 셔터가 담기 줄에 가리지 않게
    <div className={`relative h-[min(46dvh,calc(100dvh-376px))] max-h-[460px] min-h-44 overflow-hidden rounded-[28px] ${drawn ? "bg-card" : "bg-black"}`}>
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
      {!photo && !busy && <Guide live={live} />}
      {CORNERS.map((c) => (
        <span key={c} className={`absolute size-8 ${drawn ? "border-amber" : "border-white"} ${c}`} aria-hidden />
      ))}
      {busy && <span className="view-beam absolute inset-x-0 h-24" aria-hidden />}
    </div>
  );
}

/** 병과 가격표를 둘 자리. 꺼져 있으면 담기와 같은 병 그림, 켜지면 같은 자리에 윤곽만 남는다 */
function Guide({ live }: { live: boolean }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-[5%]" aria-hidden>
      {live ? (
        <svg viewBox="0 0 64 144" className="h-[64%] overflow-visible drop-shadow-[0_0_2px_rgb(0_0_0/0.6)]">
          <path d={BOTTLE} className="fill-white/10 stroke-white" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
      ) : (
        <BottleGauge ratio={0.62} tone="warm" className="h-[64%]" />
      )}
      <span
        className={`flex h-9 w-24 items-center justify-center rounded-[10px] text-[15px] font-bold ${
          live ? "border-2 border-white bg-black/30 text-white drop-shadow-[0_0_2px_rgb(0_0_0/0.6)]" : "bg-paper"
        }`}
      >
        {live ? "가격표" : "¥ ?"}
      </span>
    </div>
  );
}
