import { ASK, LOGO, LOGO_MARK, SADODWAE } from "./handwriting";

// 손글씨 로고와 첫 화면. 처음 들어오면 "얼마면 사도돼?"가 한꺼번에 보이고, 잠시 뒤 자음과 물음표(ㅅㄷㄷ?)만 남아 로고 자리로 옮겨 간다.
// 옮겨 가는 것은 위쪽의 진짜 로고 자체다. 움직임은 globals.css의 intro-*, 그림의 크기·위치도 거기서 맞춘다.

export function Logo() {
  return (
    <svg viewBox="0 -286 842 286" className="intro-logo block w-21 overflow-visible" fill="currentColor" aria-hidden>
      {LOGO.map(({ d, from }, i) => (
        <path key={i} d={d} className="intro-jamo" style={{ "--from": from } as React.CSSProperties} />
      ))}
      <path d={LOGO_MARK} />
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
        <svg viewBox="-200 -696 1243 692" className="intro-ask" fill="currentColor">
          <path d={ASK} />
          <path d={SADODWAE} />
        </svg>
      </div>
    </>
  );
}
