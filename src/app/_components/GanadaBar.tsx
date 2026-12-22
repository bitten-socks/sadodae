"use client";

// 오른쪽 가나다 조절바: 누르거나 끌면 그 글자로 바로 이동하고 큰 글자 풍선이 뜬다 (spec §3-0).
import { useEffect, useRef, useState } from "react";
import type { Letter } from "@/web/ganada";

export const letterAnchor = (l: Letter) => `letter-${l === "#" ? "etc" : l}`;

let jumpNo = 0;
let jumping = false; // 옮기는 중에는 지나가는 글자를 표시하지 않는다

/**
 * 화면 밖 카드의 높이는 어림값이라(content-visibility) 한 번에 정확히 가지 못한다.
 * 카드가 실제로 그려지며 자리가 밀리면 멈출 때까지 다시 맞춘다. 사용자가 직접 스크롤하면 바로 그만둔다.
 */
export function jumpTo(id: string, onDone?: () => void) {
  const el = document.getElementById(id);
  if (!el) return;
  const no = ++jumpNo;
  const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  const stop = () => {
    if (no === jumpNo) cancelJump();
  };
  window.addEventListener("wheel", stop, { passive: true, once: true });
  window.addEventListener("touchstart", stop, { passive: true, once: true });
  jumping = true;
  let frames = 0;
  let steady = 0;
  const step = () => {
    const off = Math.abs(el.getBoundingClientRect().top - margin);
    const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
    steady = off < 2 || (frames > 0 && atEnd) ? steady + 1 : 0;
    if (no !== jumpNo || steady > 5 || ++frames > 60) {
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      if (no === jumpNo) {
        jumping = false;
        onDone?.();
      }
      return;
    }
    if (off >= 2) el.scrollIntoView({ block: "start", behavior: "instant" });
    requestAnimationFrame(step);
  };
  step();
}

/** 진행 중인 자리 맞추기를 그만둔다. */
function cancelJump() {
  jumpNo++;
  jumping = false;
}

/** 브랜드로 옮긴 뒤처럼, 지금 글자를 다시 세게 한다. */
export const refreshLetter = () => window.dispatchEvent(new Event("scroll"));

/** 끄는 동안 손가락이 이만큼 머문 글자로만 목록을 옮긴다. 지나치는 글자마다 목록을 다시 그리면 끊긴다. */
const DWELL_MS = 70;

export function GanadaBar({ letters }: { letters: Letter[] }) {
  const bubbleRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Letter | null>(null);
  const rectRef = useRef({ top: 0, height: 1 }); // 누를 때 한 번만 잰다 (끄는 중에 재면 큰 목록의 배치를 매번 다시 계산한다)
  const timerRef = useRef(0);
  const lastRef = useRef({ client: 0, screen: 0, y: 0 });
  const [dragging, setDragging] = useState<Letter | null>(null);
  const [current, setCurrent] = useState<Letter | null>(letters[0] ?? null);
  const key = letters.join("");

  // 스크롤하면 지금 글자를 표시한다: 머리말 아래를 지나간 마지막 글자
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      if (dragRef.current || jumping) return;
      let now = key[0] as Letter | undefined;
      for (const l of key) {
        const el = document.getElementById(letterAnchor(l as Letter));
        if (!el || el.getBoundingClientRect().top > 130) break;
        now = l as Letter;
      }
      setCurrent(now ?? null);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [key]);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  /**
   * 손가락 높이. 손가락을 댄 채 목록을 옮기면 휴대폰이 clientY를 스크롤한 만큼 어긋나게 알려 줄 때가 있다
   * (아래로 가면 맨 위 글자, 위로 가면 맨 끝 글자가 잠깐 켜진다). 화면 기준 screenY와 견줘 덜 움직인 쪽을 믿고,
   * 화면 밖으로 튄 값은 버린다.
   */
  const fingerY = (e: { clientY: number; screenY: number }): number | null => {
    const last = lastRef.current;
    const dc = e.clientY - last.client;
    const ds = e.screenY - last.screen;
    const y = last.y + (Math.abs(ds) < Math.abs(dc) ? ds : dc);
    lastRef.current = { client: e.clientY, screen: e.screenY, y: last.y };
    if (y < 0 || y > window.innerHeight) return null;
    lastRef.current.y = y;
    return y;
  };

  /** 손가락 표시(풍선·글자)는 바로, 목록은 잠깐 머물 때 옮긴다. */
  const track = (y: number) => {
    const { top, height } = rectRef.current;
    const inBar = Math.max(0, Math.min(height, y - top));
    if (bubbleRef.current) bubbleRef.current.style.transform = `translateY(${inBar - 40}px)`;
    const l = letters[Math.min(letters.length - 1, Math.floor((inBar / height) * letters.length))];
    if (dragRef.current === l) return;
    dragRef.current = l;
    setDragging(l);
    setCurrent(l);
    navigator.vibrate?.(5);
    cancelJump();
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => jumpTo(letterAnchor(l)), DWELL_MS);
  };
  const end = () => {
    const l = dragRef.current;
    if (!l) return;
    window.clearTimeout(timerRef.current);
    dragRef.current = null;
    setDragging(null);
    jumpTo(letterAnchor(l));
  };

  if (letters.length < 2) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-28 z-10 h-[calc(100svh-14rem)] mx-auto flex w-full max-w-md items-center justify-end">
      <div
        role="group"
        aria-label="가나다로 이동"
        className="pointer-events-auto relative flex max-h-full w-10 cursor-pointer touch-none select-none flex-col [-webkit-touch-callout:none]"
        style={{ height: letters.length * 28 }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const r = e.currentTarget.getBoundingClientRect();
          rectRef.current = { top: r.top, height: r.height };
          lastRef.current = { client: e.clientY, screen: e.screenY, y: e.clientY };
          track(e.clientY);
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          const y = fingerY(e);
          if (y != null) track(y);
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        {/* 손가락 높이를 따라다니는 큰 글자. 늘 만들어 두고 투명도만 바꿔 누르는 순간 바로 뜬다 */}
        <div
          ref={bubbleRef}
          aria-hidden
          className={`pointer-events-none absolute right-14 top-0 flex size-20 items-center justify-center rounded-full bg-neutral-900 text-4xl font-bold text-white shadow-lg will-change-transform dark:bg-white dark:text-neutral-900 ${dragging ? "opacity-100" : "opacity-0"}`}
        >
          {dragging}
        </div>
        {letters.map((l) => (
          <button
            key={l}
            type="button"
            aria-label={l === "#" ? "숫자·영문으로 이동" : `${l}로 이동`}
            aria-current={current === l ? "true" : undefined}
            // 손가락·마우스는 위의 pointer 이벤트가 맡고, 여기는 키보드·화면 읽기 프로그램용
            onClick={(e) => {
              if (e.detail !== 0) return;
              setCurrent(l);
              jumpTo(letterAnchor(l));
            }}
            className="flex min-h-0 flex-1 items-center justify-end pr-1.5 text-xs"
          >
            <span
              className={`flex size-5 items-center justify-center rounded-full ${
                dragging === l ? "scale-125 " : ""
              }${
                current === l ? "bg-neutral-900 font-bold text-white dark:bg-white dark:text-neutral-900" : "text-neutral-500"
              }`}
            >
              {l}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
