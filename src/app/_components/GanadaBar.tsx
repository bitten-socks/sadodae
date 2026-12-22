"use client";

// 오른쪽 가나다 조절바: 누르거나 끌면 그 글자로 바로 이동하고 큰 글자 풍선이 뜬다 (spec §3-0).
import { useEffect, useRef, useState } from "react";
import type { Letter } from "@/web/ganada";

export const letterAnchor = (l: Letter) => `letter-${l === "#" ? "etc" : l}`;

let jumpNo = 0;

/**
 * 화면 밖 카드의 높이는 어림값이라(content-visibility) 한 번에 정확히 가지 못한다.
 * 카드가 실제로 그려지며 자리가 밀리면 멈출 때까지 다시 맞춘다. 사용자가 직접 스크롤하면 바로 그만둔다.
 */
export function jumpTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const no = ++jumpNo;
  const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  const stop = () => {
    if (no === jumpNo) jumpNo++;
  };
  window.addEventListener("wheel", stop, { passive: true, once: true });
  window.addEventListener("touchstart", stop, { passive: true, once: true });
  let frames = 0;
  let steady = 0;
  const step = () => {
    const off = Math.abs(el.getBoundingClientRect().top - margin);
    const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
    steady = off < 2 || (frames > 0 && atEnd) ? steady + 1 : 0;
    if (no !== jumpNo || steady > 5 || ++frames > 60) {
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      return;
    }
    if (off >= 2) el.scrollIntoView({ block: "start", behavior: "instant" });
    requestAnimationFrame(step);
  };
  step();
}

export function GanadaBar({ letters }: { letters: Letter[] }) {
  const barRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Letter | null>(null);
  const [dragging, setDragging] = useState<Letter | null>(null);
  const [current, setCurrent] = useState<Letter | null>(letters[0] ?? null);
  const key = letters.join("");

  // 스크롤하면 지금 글자를 표시한다: 머리말 아래를 지나간 마지막 글자
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      if (dragRef.current) return;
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

  const go = (l: Letter) => {
    if (dragRef.current === l) return;
    dragRef.current = l;
    setDragging(l);
    setCurrent(l);
    jumpTo(letterAnchor(l));
  };
  const at = (y: number) => {
    const r = barRef.current!.getBoundingClientRect();
    const i = Math.floor(((y - r.top) / r.height) * letters.length);
    return letters[Math.max(0, Math.min(letters.length - 1, i))];
  };
  const end = () => {
    dragRef.current = null;
    setDragging(null);
  };

  if (letters.length < 2) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-28 top-28 z-10 mx-auto flex w-full max-w-md items-center justify-end">
      {dragging && (
        <div className="absolute right-14 top-1/2 flex size-20 -translate-y-1/2 items-center justify-center rounded-full bg-neutral-900 text-4xl font-bold text-white shadow-lg dark:bg-white dark:text-neutral-900" aria-hidden>
          {dragging}
        </div>
      )}
      <div
        ref={barRef}
        role="group"
        aria-label="가나다로 이동"
        className="pointer-events-auto flex max-h-full w-8 cursor-pointer touch-none select-none flex-col [-webkit-touch-callout:none]"
        style={{ height: letters.length * 28 }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          go(at(e.clientY));
        }}
        onPointerMove={(e) => {
          if (dragRef.current) go(at(e.clientY));
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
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
            className="flex min-h-0 flex-1 items-center justify-center text-xs"
          >
            <span
              className={`flex size-5 items-center justify-center rounded-full ${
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
