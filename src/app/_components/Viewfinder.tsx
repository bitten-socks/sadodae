// 첫 화면의 찍는 틀. 꺼져 있으면 병과 가격표 그림, 켜져 있으면 카메라 위에 자리 표시, 읽는 동안은 찍은 사진 위로 빛이 지나간다.
// 틀 안에는 버튼을 두지 않는다. 상태는 Camera가 틀 밖에서 글자로 알린다. 색과 움직임은 globals.css의 view-*
import { useId, type ReactNode } from "react";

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

// 사용자가 만든 그림 (2027-01-01). 켜기 전은 색 면으로 된 병, 켠 뒤는 병 윤곽과 라벨을 맞출 꺾쇠
const BODY = "M141 14H179Q183 14 183 18V81C183 108 226 114 226 160V311Q226 338 200 338H120Q94 338 94 311V160C94 114 137 108 137 81V18Q137 14 141 14Z";
const OUTLINE =
  "M132 22Q132 14 140 14H180Q188 14 188 22V45Q188 48 185 49V86C185 105 201 111 220 121Q236 130 236 153V307Q236 337 209 338H111Q84 337 84 307V153Q84 130 100 121C119 111 135 105 135 86V49Q132 48 132 45Z";
const LABEL = "M83 173H69Q61 173 61 181V197M237 173H251Q259 173 259 181V197M83 275H69Q61 275 61 267V251M237 275H251Q259 275 259 267V251";
const FADE = "transition-opacity duration-300 motion-reduce:transition-none";

/** 병과 가격표를 둘 자리. 카메라가 켜지면 그림이 윤곽으로 부드럽게 바뀐다 */
function Guide({ live }: { live: boolean }) {
  const id = useId();
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-[2%]" aria-hidden>
      <svg viewBox="0 0 320 360" className="view-art h-[70%]">
        <clipPath id={id}>
          <path d={BODY} />
        </clipPath>
        <g clipPath={`url(#${id})`} className={`${FADE} ${live ? "opacity-0" : ""}`}>
          <path d={BODY} fill="var(--art-glass)" />
          <path d="M60 151q40-16 80 0t80 0 80 0 80 0 80 0V346H60z" fill="var(--art-liquid)" className="view-wave" />
          <rect x="108" y="188" width="104" height="72" rx="11" fill="var(--art-label)" />
          <path d="M138 224H182" stroke="var(--art-ink)" strokeWidth="6.5" strokeLinecap="round" />
        </g>
        {/* 밝은 매대에서도 보이게 흰 선 바깥에 어두운 선을 먼저 그린다 */}
        <g fill="none" strokeLinecap="round" strokeLinejoin="round" className={`${FADE} ${live ? "" : "opacity-0"}`}>
          <path d={OUTLINE} stroke="var(--art-edge)" strokeOpacity="0.36" strokeWidth="5.6" />
          <path d={OUTLINE} stroke="#fff" strokeOpacity="0.91" strokeWidth="3.3" />
          <path d={LABEL} stroke="var(--art-edge)" strokeOpacity="0.4" strokeWidth="8" />
          <path d={LABEL} stroke="var(--art-bracket)" strokeWidth="5.6" />
        </g>
      </svg>
      <span className={`flex h-9 w-24 shrink-0 items-center justify-center rounded-[10px] text-[15px] font-bold ${live ? "border-2 border-white bg-black/35 text-white" : "bg-paper"}`}>
        {live ? "가격표" : "¥ ?"}
      </span>
    </div>
  );
}
