import { ASK_STROKES, LOGO_DOT, LOGO_STROKES } from "./handwriting";

// 손글씨 로고와 첫 화면. 처음 들어오면 "얼마면 ㅅㄷㄷ?"가 한 획씩 써진 뒤 로고만 제자리로 옮겨 간다.
// 옮겨 가는 것은 위쪽의 진짜 로고 자체다. 움직임은 globals.css의 intro-*, 그림의 크기·위치도 거기서 맞춘다.

function Stroke({ d, i, width = 21 }: { d: string; i: number; width?: number }) {
  return <path d={d} pathLength={1} strokeWidth={width} style={{ "--i": i } as React.CSSProperties} />;
}

const PEN = { fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" } as const;

export function Logo() {
  return (
    <svg viewBox="740 695 830 312" className="intro-logo block w-20" {...PEN} aria-hidden>
      {LOGO_STROKES.map((d, i) => (
        <Stroke key={d} d={d} i={i} />
      ))}
      <Stroke d={LOGO_DOT} i={LOGO_STROKES.length} width={27} />
    </svg>
  );
}

// 목록 화면으로 처음 들어왔을 때 한 번만(탭을 닫을 때까지). 움직임 줄이기를 켰으면 건너뛰고, 누르면 바로 끝난다.
// 첫 그림이 그려지기 전에 정해야 해서 React보다 먼저 도는 스크립트로 둔다.
const START = `(function(){try{
var d=document.documentElement;
if(location.pathname!=="/"||sessionStorage.getItem("sadodae:intro")||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
sessionStorage.setItem("sadodae:intro","1");
d.dataset.intro="play";
var end=function(){delete d.dataset.intro;removeEventListener("click",end);removeEventListener("keydown",end)};
addEventListener("click",end);addEventListener("keydown",end);
document.addEventListener("animationend",function(e){if(e.animationName==="intro-clear")end()});
}catch(e){}})()`;

export function Intro() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: START }} />
      <div className="intro" aria-hidden>
        <svg viewBox="468 380 1094 620" className="intro-ask" {...PEN}>
          {ASK_STROKES.map((d, i) => (
            <Stroke key={d} d={d} i={i} />
          ))}
        </svg>
      </div>
    </>
  );
}
