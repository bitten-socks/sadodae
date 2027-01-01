"use client";

// 첫 화면의 뷰파인더: 틀 안에 실제 카메라가 보이고, 그 자리에서 찍는다.
// 처음 온 사람에게는 그림을 보여 주고, 누르면 허용 창이 뜬다. 이미 허용했으면 열자마자 켠다.
// 비추는 영상은 어디에도 보내지 않는다. 찍은 한 장만 줄여서 보내고, 그 사진도 저장하지 않는다.
import { useCallback, useEffect, useRef, useState } from "react";
import type { PhotoResponse } from "@/app/api/shelf/route";
import { cityName, type City } from "@/market/city";
import { captureFrame, cropToView, deviceId, preparePhoto, toBitmap } from "@/shelf/browserImage";
import { Viewfinder } from "./Viewfinder";

type Cam = "off" | "opening" | "on" | "blocked";

/** 찍지 않고 이만큼 지나면 배터리를 아끼려고 끈다 */
const REST_MS = 90_000;
/** 보통 6초쯤 걸린다. 이만큼 지나면 더 걸린다고 알리고, 끝내 답이 없으면 멈춘다 */
const SLOW_MS = 12_000;
const GIVE_UP_MS = 30_000;

const sendError = (e: unknown) =>
  new Error(e instanceof DOMException && e.name === "TimeoutError" ? "시간이 너무 오래 걸려 멈췄어요. 다시 찍어 주세요" : "인터넷 연결을 확인하고 다시 찍어 주세요");
/** 직접 끈 사람에게는 다시 켤 때까지 저절로 켜지 않는다 (촬영 금지 매장) */
const OFF_KEY = "sadodae:camera-off:v1";
let allowedNow = false; // 이 화면을 연 뒤 한 번 허용했다. 아이폰은 허용 여부를 미리 알려 주지 않을 수 있다

const readOff = () => {
  try {
    return localStorage.getItem(OFF_KEY) === "1";
  } catch {
    return false;
  }
};
const writeOff = (off: boolean) => {
  try {
    if (off) localStorage.setItem(OFF_KEY, "1");
    else localStorage.removeItem(OFF_KEY);
  } catch {}
};
async function alreadyAllowed(): Promise<boolean> {
  if (allowedNow) return true;
  try {
    return (await navigator.permissions.query({ name: "camera" as PermissionName })).state === "granted";
  } catch {
    return false; // 물어볼 수 없는 브라우저: 누를 때까지 기다린다
  }
}

export function Camera({ city, onResult, onName }: { city: City; onResult: (r: PhotoResponse, previewUrl: string) => void; onName: () => void }) {
  const [cam, setCam] = useState<Cam>("off");
  const [rested, setRested] = useState(false);
  const [busy, setBusy] = useState(false); // 찍기부터 답이 올 때까지
  const [slow, setSlow] = useState(false);
  const [frozen, setFrozen] = useState<string | null>(null); // 읽는 동안 보여 줄 찍은 사진
  const [error, setError] = useState<string | null>(null);
  const shownRef = useRef(false); // 이 화면이 보이는 동안만 참. 떠난 뒤에 끝난 일이 카메라를 켜지 않게
  const busyRef = useRef(false); // 화면이 다시 그려지기 전의 연타도 막는다
  const camSeq = useRef(0); // 카메라를 열거나 닫을 때마다 +1. 늦게 온 영상이 지금 것인지 가린다
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const stop = useCallback(() => {
    camSeq.current++;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCam((c) => (c === "blocked" ? c : "off"));
  }, []);

  const start = useCallback(async () => {
    if (busyRef.current) return;
    stop();
    const seq = camSeq.current;
    setRested(false);
    setCam("opening");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 4096 }, height: { ideal: 3072 } },
        audio: false,
      });
      allowedNow = true;
      // 허용 창이 떠 있는 동안 화면을 나갔거나 사진을 골랐으면 바로 끈다
      if (seq !== camSeq.current) return stream.getTracks().forEach((t) => t.stop());
      streamRef.current = stream;
      // 다른 앱이 카메라를 가져가면 멈춘 영상이 남지 않게
      stream.getVideoTracks()[0]?.addEventListener("ended", () => {
        if (streamRef.current === stream) stop();
      });
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        await v.play().catch(() => {});
      }
      if (seq === camSeq.current) setCam("on");
    } catch {
      if (seq === camSeq.current) setCam("blocked");
    }
  }, [stop]);

  const resume = useCallback(async () => {
    const seq = camSeq.current;
    if (!shownRef.current || readOff() || busyRef.current || document.hidden || !(await alreadyAllowed())) return;
    if (seq === camSeq.current) await start();
  }, [start]);

  // 이 화면이 보이는 동안만 켠다. 다른 탭·앱으로 가면 끄고, 돌아오면 다시 켠다
  useEffect(() => {
    const onVisible = () => {
      if (document.hidden) stop();
      else void resume();
    };
    shownRef.current = true;
    void resume();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      shownRef.current = false;
      document.removeEventListener("visibilitychange", onVisible);
      stop();
    };
  }, [resume, stop]);

  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [busy]);

  useEffect(() => {
    if (cam !== "on" || busy) return;
    const t = setTimeout(() => {
      stop();
      setRested(true);
    }, REST_MS);
    return () => clearTimeout(t);
  }, [cam, busy, stop]);

  /** 사진 한 장을 준비해 보낸다. 준비가 끝나면 카메라를 끄고 찍은 사진을 틀 안에 멈춰 둔다 */
  const read = async (take: () => Promise<ImageBitmap | HTMLCanvasElement>, capture: "live" | "file", failText: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    let previewUrl: string | null = null;
    try {
      const p = await take()
        .then((src) => preparePhoto(src, "single"))
        .catch(() => Promise.reject(new Error(failText)));
      previewUrl = p.previewUrl;
      setFrozen(previewUrl);
      stop();
      const fd = new FormData();
      fd.set("deviceId", deviceId());
      fd.set("capture", capture);
      fd.set("city", city);
      fd.set("hash", p.hash);
      fd.set("image", p.images[0], "photo.jpg");
      const res = await fetch("/api/shelf", { method: "POST", body: fd, signal: AbortSignal.timeout(GIVE_UP_MS) }).catch((e) => Promise.reject(sendError(e)));
      // 답을 받는 중에 끊기거나 시간이 다 되면 200이어도 쓸 수 없다
      const j = await res.json().catch((e) => (res.ok ? Promise.reject(sendError(e)) : null));
      if (!res.ok) throw new Error(j?.error ?? "사진을 읽지 못했어요. 다시 찍어 주세요");
      onResult(j as PhotoResponse, previewUrl);
    } catch (e) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setFrozen(null);
      busyRef.current = false;
      setBusy(false);
      setError(e instanceof Error ? e.message : "사진을 읽지 못했어요");
      void resume();
    }
  };

  const shoot = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    v.pause(); // 찍은 순간에 멈춘다
    void read(() => captureFrame(v, streamRef.current?.getVideoTracks()[0] ?? null).then((shot) => cropToView(shot, v)), "live", "사진을 찍지 못했어요. 다시 찍어 주세요");
  };
  const turnOn = () => {
    writeOff(false);
    setError(null);
    void start();
  };
  const turnOff = () => {
    writeOff(true);
    setRested(false);
    stop();
  };
  /** 입력값을 비워야 같은 사진을 다시 골라도 change가 생긴다 */
  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) void read(() => toBitmap(f), "file", "이 사진은 열 수 없어요");
  };

  const live = cam === "on";
  const shutter = live ? "찍기" : cam === "opening" ? "켜는 중…" : rested ? "다시 켜기" : "카메라 켜기";
  return (
    <section className="pt-5">
      <header>
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-[22px] font-extrabold leading-tight">이 가격이면 사도 돼?</h1>
          {/* 틀 안은 비워 두고 카메라 스위치는 제목 옆에 둔다 */}
          <button type="button" role="switch" aria-checked={live} onClick={live ? turnOff : turnOn} disabled={busy || cam === "opening"} className="-my-2 flex min-h-11 shrink-0 items-center gap-1.5 text-xs font-semibold text-muted disabled:opacity-40">
            카메라
            <span className={`flex h-6 w-10 items-center rounded-full p-0.5 transition-colors motion-reduce:transition-none ${live ? "bg-amber" : "bg-outline"}`} aria-hidden>
              <span className={`size-5 rounded-full bg-white transition-transform motion-reduce:transition-none ${live ? "translate-x-4" : ""}`} />
            </span>
          </button>
        </div>
        <p className="mb-4 mt-1 text-sm text-muted">병과 가격표를 담으면 {cityName(city)} 시세를 알려 드려요.</p>
      </header>
      <Viewfinder live={live} photo={frozen} busy={busy}>
        <video ref={videoRef} playsInline muted aria-label="카메라 화면" className={`absolute inset-0 size-full object-cover ${live ? "" : "invisible"}`} />
        {/* 그림 어디를 눌러도 켜진다. 아래 버튼과 같은 일이라 화면 읽기에는 알리지 않는다 */}
        {!live && !busy && <button type="button" tabIndex={-1} aria-hidden onClick={turnOn} disabled={cam === "opening"} className="absolute inset-0 z-10" />}
      </Viewfinder>
      {cam === "blocked" && !busy && (
        <div className="mt-3 rounded-xl bg-card p-4 text-sm" role="alert">
          <p>카메라를 켤 수 없어요. 브라우저 설정에서 카메라를 허용하거나, 휴대폰 기본 카메라로 찍어 주세요.</p>
          <label className="btn-primary mt-3 cursor-pointer focus-within:outline-2">
            기본 카메라로 찍기
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={onPick} />
          </label>
        </div>
      )}
      {error && (
        <p className="mt-3 rounded-lg bg-danger-tint p-3 text-sm text-danger" role="alert">
          {error}
        </p>
      )}

      {busy ? (
        <p className="mt-3 flex h-26 items-center justify-center gap-2.5 font-bold" role="status">
          <span className="size-2.5 rounded-full bg-amber motion-safe:animate-ping" aria-hidden />
          {slow ? "조금 더 걸리고 있어요…" : "술과 가격표를 읽는 중…"}
        </p>
      ) : (
        <div className="mt-3 grid h-26 grid-cols-3 items-center">
          <Side label="앨범" icon="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01" onClick={() => fileRef.current?.click()} />
          <button type="button" onClick={live ? shoot : turnOn} disabled={cam === "opening"} className="group mx-auto flex flex-col items-center gap-1 text-[13px] font-bold disabled:opacity-50">
            <span className="flex size-19 items-center justify-center rounded-full border-[3px] border-amber transition-transform group-active:scale-95 motion-reduce:transition-none">
              <span className="flex size-15 items-center justify-center rounded-full bg-amber text-on-amber">
                <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z" />
                </svg>
              </span>
            </span>
            {shutter}
          </button>
          <Side label="이름으로 찾기" icon="M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.5 15.5L20 20" onClick={onName} />
        </div>
      )}
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/heic,image/webp" className="hidden" onChange={onPick} />
      <ul className="mt-3 space-y-1 text-xs text-muted">
        <li>📵 촬영 금지 매장에서는 찍지 말아 주세요.</li>
        <li>사람이 나오지 않게 찍어 주세요.</li>
        <li>비추는 화면은 보내지 않고, 찍은 사진도 저장하지 않아요. 읽은 술 이름과 가격은 시세를 만드는 데 써요.</li>
      </ul>
    </section>
  );
}

function Side({ label, icon, onClick }: { label: string; icon: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="mx-auto flex min-h-14 flex-col items-center justify-center gap-1 px-2 text-[13px] font-semibold">
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={icon} />
      </svg>
      {label}
    </button>
  );
}
