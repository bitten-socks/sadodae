"use client";

import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { cameraTiles, fitCamera, panBy, screenOf, zoomAround, type Camera, type Point } from "@/web/storeMap";

export interface MapShop extends Point {
  name: string;
  branch?: string;
  price: ReactNode;
  mapUrl: string;
  directionsUrl: string;
}

/** 작은 지도를 누르면 사이트 안에서 크게 연다. 구글 지도는 아래 버튼을 눌렀을 때만 열린다. shops의 첫 매장이 제일 싼 곳 */
export function MapViewer({ shops, children }: { shops: MapShop[]; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const others = shops.length - 1;
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
        aria-label={`${shops[0].name} 위치 지도${others > 0 ? `. 다른 매장 ${others}곳도 표시돼 있어요` : ""}. 누르면 크게 볼 수 있어요`}
        className="relative block w-full border-y border-line"
      >
        {children}
        <span className="absolute bottom-2 right-2 rounded-lg bg-paper px-2.5 py-1.5 text-xs font-semibold text-ink shadow">크게 보기</span>
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-label="매장 지도"
        className="m-0 h-dvh max-h-none w-full max-w-none flex-col overflow-hidden bg-paper text-ink backdrop:bg-black/50 open:flex sm:m-auto sm:h-[80dvh] sm:max-w-3xl sm:rounded-xl"
      >
        {open && <BigMap shops={shops} onClose={() => dialog.current?.close()} />}
      </dialog>
    </>
  );
}

function BigMap({ shops, onClose }: { shops: MapShop[]; onClose: () => void }) {
  const [best, ...others] = shops;
  const [picked, setPicked] = useState(best);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [moved, setMoved] = useState<Camera | null>(null); // 아직 움직이지 않았으면 모든 매장이 보이는 처음 자리
  const first = fitCamera(best, others, size.w, size.h);
  const cam = moved ?? first;
  const move = (f: (c: Camera) => Camera) => setMoved((c) => f(c ?? first));
  const fingers = useRef(new Map<number, { x: number; y: number }>());

  useEffect(() => {
    const el = box.current!;
    const watch = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // React의 onWheel은 뒤 화면이 함께 움직이는 것을 막지 못한다
  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const by = Math.max(-0.5, Math.min(0.5, -e.deltaY * (e.deltaMode ? 0.05 : 0.002)));
      const at = fromCenter(el, e);
      setMoved((c) => zoomAround(c ?? fitCamera(shops[0], shops.slice(1), el.clientWidth, el.clientHeight), by, at));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [shops]);

  function drag(e: PointerEvent<HTMLDivElement>) {
    const held = fingers.current;
    const old = held.get(e.pointerId);
    if (!old) return;
    if (e.pointerType === "mouse" && e.buttons === 0) return void held.delete(e.pointerId); // 지도 밖에서 뗀 마우스
    const now = fromCenter(e.currentTarget, e);
    const by = { x: now.x - old.x, y: now.y - old.y };
    const other = [...held].find(([id]) => id !== e.pointerId)?.[1];
    if (!other && held.size === 1 && !e.currentTarget.hasPointerCapture(e.pointerId)) {
      if (Math.hypot(by.x, by.y) < 4) return; // 매장을 누르는 손가락의 작은 떨림
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    held.set(e.pointerId, now);
    if (!other) return move((c) => panBy(c, by));
    // 두 손가락: 가운데를 따라 움직이고, 벌어진 만큼 확대한다
    const spread = Math.max(1, Math.hypot(now.x - other.x, now.y - other.y)) / Math.max(1, Math.hypot(old.x - other.x, old.y - other.y));
    const middle = { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 };
    move((c) => zoomAround(panBy(c, { x: by.x / 2, y: by.y / 2 }), Math.log2(spread), middle));
  }
  /** 표시가 겹치면 누른 자리에서 가장 가까운 매장을 고른다. 키보드로 누르면(detail 0) 자리가 없으므로 그 매장 */
  function pick(e: MouseEvent, s: MapShop) {
    if (e.detail === 0) return setPicked(s);
    const at = fromCenter(e.currentTarget, e); // 누른 표시의 가운데에서 잰 자리
    const mark = screenOf(cam, s, size.w, size.h);
    const far = (p: MapShop) => {
      const { x, y } = screenOf(cam, p, size.w, size.h);
      return Math.hypot(x - mark.x - at.x, y - mark.y - at.y);
    };
    setPicked(shops.reduce((a, b) => (far(b) < far(a) ? b : a)));
  }
  const release = (e: PointerEvent) => fingers.current.delete(e.pointerId);

  return (
    <>
      <div className="flex items-center justify-between border-b border-line py-2 pl-4 pr-2">
        <h2 className="text-base font-bold">매장 지도</h2>
        <button type="button" onClick={onClose} className="btn-small">닫기</button>
      </div>
      <div className="relative min-h-0 flex-1">
        <div
          ref={box}
          className="absolute inset-0 cursor-grab touch-none select-none overflow-hidden bg-sand active:cursor-grabbing"
          onPointerDown={(e) => fingers.current.set(e.pointerId, fromCenter(e.currentTarget, e))}
          onPointerMove={drag}
          onPointerUp={release}
          onPointerCancel={release}
          onDoubleClick={(e) => {
            const at = fromCenter(e.currentTarget, e);
            move((c) => zoomAround(c, 1, at));
          }}
        >
          {size.w > 0 &&
            cameraTiles(cam, size.w, size.h).map((t) => (
              // eslint-disable-next-line @next/next/no-img-element -- 지도 조각은 지도 서버에서 그대로 받는다
              <img key={t.url} src={t.url} alt="" draggable={false} className="pointer-events-none absolute max-w-none" style={{ left: t.left, top: t.top, width: t.size + 0.6, height: t.size + 0.6 }} />
            ))}
          {size.w > 0 &&
            [...others, best].map((s) => {
              const { x, y } = screenOf(cam, s, size.w, size.h);
              const on = s.name === picked.name;
              return (
                <button
                  key={s.name}
                  type="button"
                  onClick={(e) => pick(e, s)}
                  aria-pressed={on}
                  aria-label={s === best ? `${s.name}, 제일 싼 곳` : s.name}
                  className={`absolute flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center ${on ? "z-10" : ""}`}
                  style={{ left: x, top: y }}
                >
                  <span className={`rounded-full border-2 border-white shadow ${s === best ? "size-6 bg-(--map-best)" : "size-4 bg-(--map-other)"}`} />
                  {on && <span className="absolute bottom-full whitespace-nowrap rounded bg-paper px-1.5 py-0.5 text-xs font-bold text-ink shadow">{s.name}</span>}
                </button>
              );
            })}
        </div>
        <div className="absolute right-3 top-3 z-20 flex flex-col overflow-hidden rounded-lg bg-paper shadow">
          <button type="button" aria-label="확대" onClick={() => move((c) => zoomAround(c, 1))} className="size-11 text-xl font-semibold">+</button>
          <button type="button" aria-label="축소" onClick={() => move((c) => zoomAround(c, -1))} className="size-11 border-t border-line text-xl font-semibold">−</button>
        </div>
        {moved && (
          <button type="button" onClick={() => setMoved(null)} className="absolute left-3 top-3 z-20 rounded-lg bg-paper px-3 py-2.5 text-xs font-semibold shadow">
            모든 매장 보기
          </button>
        )}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="absolute bottom-0 right-0 z-20 bg-paper px-1.5 py-0.5 text-[11px] text-muted underline">
          © OpenStreetMap
        </a>
      </div>
      <div className="border-t border-line px-4 pb-4 pt-3">
        <div className="flex items-baseline justify-between gap-3">
          <p className="min-w-0 font-bold">
            {picked.name} {picked.branch && <span className="text-sm font-normal text-muted">{picked.branch}</span>}
          </p>
          <p className="shrink-0 text-right font-extrabold tabular-nums">{picked.price}</p>
        </div>
        {shops.length > 1 && <p className="text-xs text-muted">{picked.name === best.name ? "제일 싼 곳이에요. 파란 표시를 누르면 다른 매장 가격이 보여요" : "다른 매장"}</p>}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <a href={picked.mapUrl} target="_blank" rel="noopener noreferrer" className="btn-small">구글 지도로 보기</a>
          <a href={picked.directionsUrl} target="_blank" rel="noopener noreferrer" className="btn-small">길찾기</a>
        </div>
      </div>
    </>
  );
}

/** 지도 가운데에서 잰 손가락 자리 */
function fromCenter(el: Element, e: { clientX: number; clientY: number }) {
  const r = el.getBoundingClientRect();
  return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
}
