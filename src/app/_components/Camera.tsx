"use client";

// 술 한 병과 가격표를 찍어 서버에 보낸다. 원본은 기기 밖으로 나가지 않고, 줄인 사진도 저장하지 않는다.
import { useCallback, useEffect, useRef, useState } from "react";
import type { PhotoResponse } from "@/app/api/shelf/route";
import type { City } from "@/market/city";
import { captureFrame, deviceId, preparePhoto, toBitmap } from "@/shelf/browserImage";

type Stage = "setup" | "camera" | "working";

export function Camera({ city, onResult }: { city: City; onResult: (r: PhotoResponse, previewUrl: string) => void }) {
  const [stage, setStage] = useState<Stage>("setup");
  const [error, setError] = useState<string | null>(null);
  const [camError, setCamError] = useState(false);
  const [shooting, setShooting] = useState(false);
  const shootingRef = useRef(false); // 화면이 다시 그려지기 전의 연타도 막는다
  const camSeq = useRef(0); // 카메라를 열거나 닫을 때마다 +1. 늦게 온 영상·사진이 지금 것인지 가린다
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const stopCamera = useCallback(() => {
    camSeq.current++;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);
  // 다른 탭에 갔다 오면 화면은 그대로인데 영상은 꺼져 있다. 처음 화면으로 돌려놓는다
  useEffect(
    () => () => {
      stopCamera();
      setStage((s) => (s === "camera" ? "setup" : s));
    },
    [stopCamera],
  );

  const openCamera = async () => {
    setError(null);
    setCamError(false);
    setStage("camera");
    const seq = ++camSeq.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 4096 }, height: { ideal: 3072 } },
        audio: false,
      });
      // 권한 창이 떠 있는 동안 취소했거나 화면을 나갔으면 바로 끈다
      if (seq !== camSeq.current) return stream.getTracks().forEach((t) => t.stop());
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch {
      if (seq === camSeq.current) setCamError(true);
    }
  };

  const send = async (src: ImageBitmap | HTMLCanvasElement, capture: "live" | "file") => {
    stopCamera();
    setStage("working");
    setError(null);
    let previewUrl: string | null = null;
    try {
      const p = await preparePhoto(src, "single");
      previewUrl = p.previewUrl;
      const fd = new FormData();
      fd.set("deviceId", deviceId());
      fd.set("capture", capture);
      fd.set("city", city);
      fd.set("hash", p.hash);
      fd.set("image", p.images[0], "photo.jpg");
      const res = await fetch("/api/shelf", { method: "POST", body: fd });
      const j = await res.json().catch(() => ({ error: "응답을 읽지 못했어요" }));
      if (!res.ok) throw new Error(j.error ?? "사진을 읽지 못했어요");
      onResult(j as PhotoResponse, p.previewUrl);
    } catch (e) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setError(e instanceof Error ? e.message : "사진을 읽지 못했어요");
      setStage("setup");
    }
  };

  const shoot = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth || shootingRef.current) return;
    shootingRef.current = true;
    setShooting(true);
    const seq = camSeq.current;
    try {
      const shot = await captureFrame(v, streamRef.current?.getVideoTracks()[0] ?? null);
      if (seq !== camSeq.current) return; // 찍는 사이에 취소함
      await send(shot, "live");
    } catch {
      if (seq !== camSeq.current) return;
      stopCamera();
      setError("사진을 찍지 못했어요. 다시 시도해 주세요");
      setStage("setup");
    } finally {
      shootingRef.current = false;
      setShooting(false);
    }
  };

  /** 입력값을 비워야 같은 사진을 다시 골라도 change가 생긴다 */
  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      await send(await toBitmap(f), "file");
    } catch {
      setError("이 사진은 열 수 없어요");
      setStage("setup");
    }
  };

  if (stage === "working") {
    return (
      <p className="mt-4 rounded-xl bg-card px-4 py-10 text-center text-sm text-muted" aria-live="polite">
        술과 가격표를 읽는 중… (10초쯤)
      </p>
    );
  }
  if (stage === "camera") {
    return camError ? (
      <div className="mt-4 rounded-xl bg-card p-4 text-sm">
        <p>카메라를 열 수 없어요. 브라우저 설정에서 카메라를 허용하거나, 기본 카메라로 찍어 올려 주세요.</p>
        <label className="btn-primary mt-3 cursor-pointer">
          기본 카메라로 찍기
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={onPick} />
        </label>
        <button type="button" onClick={() => setStage("setup")} className="mt-2 w-full py-2 text-sm text-muted underline">
          돌아가기
        </button>
      </div>
    ) : (
      <div className="mt-4">
        <div className="relative overflow-hidden rounded-xl bg-black">
          <video ref={videoRef} playsInline muted className="aspect-[3/4] w-full object-cover" />
          <div className="pointer-events-none absolute inset-x-[25%] inset-y-[10%] rounded-lg border-2 border-white/70" aria-hidden />
        </div>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => (stopCamera(), setStage("setup"))} className="btn-outline w-auto shrink-0">
            취소
          </button>
          <button type="button" onClick={shoot} disabled={shooting} className="btn-primary">
            {shooting ? "찍는 중…" : "찍기"}
          </button>
        </div>
      </div>
    );
  }
  return (
    <section className="mt-4">
      <button type="button" onClick={openCamera} className="flex w-full flex-col items-center gap-2 rounded-2xl bg-ink px-4 py-9 text-paper">
        <svg viewBox="0 0 24 24" className="size-12" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z" />
        </svg>
        <span className="text-xl font-extrabold">술 찍기</span>
        <span className="text-sm opacity-80">한 병과 가격표가 함께 나오게</span>
      </button>
      <button type="button" onClick={() => fileRef.current?.click()} className="btn-outline mt-2">
        앨범에서 고르기
      </button>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/heic,image/webp" className="hidden" onChange={onPick} />
      {error && <p className="mt-3 rounded-lg bg-danger-tint p-3 text-sm text-danger" role="alert">{error}</p>}
      <ul className="mt-3 space-y-1 text-xs text-muted">
        <li>📵 촬영 금지 매장에서는 찍지 말아 주세요. 사람이 나오지 않게 찍어 주세요.</li>
        <li>사진은 저장하지 않아요. 읽은 술 이름과 가격은 시세를 만드는 데 써요.</li>
      </ul>
    </section>
  );
}
