"use client";

// 4단계 촬영·결과 화면. 두 모드 (2026-12-21 사용자 결정):
//  - 이 술 확인(single): 병 하나+가격표. 무료, 리워드 없음
//  - 매대 찍고 이용권 받기(shelf): 매대 전체, 매장 필수, 리워드 자격만 기록(지급은 로그인 구현 때)
import { useCallback, useEffect, useRef, useState } from "react";
import type { ShelfResponse, WonResponse } from "@/app/api/shelf/route";
import { captureFrame, deviceId, preparePhoto, toBitmap, type PreparedPhoto } from "@/shelf/browserImage";
import type { ShelfMode } from "@/shelf/recognize";
import { inCity, type City } from "@/shelf/reward";
import { CITIES } from "@/web/pricing";
import { KoreaResult } from "./KoreaResult";
import { ShelfResult } from "./ShelfResult";

type Stage = "setup" | "camera" | "working" | "result";
type StorePick = { id: number } | { name: string } | null;

const STORE_KEY = (city: City) => `sadodae:store:${city}`;

function loadStore(city: City): StorePick {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY(city)) ?? "null");
    if (v && (typeof v.id === "number" || typeof v.name === "string")) return v;
  } catch {}
  return null;
}

/** korea = 국내 매장. 원화로 읽고, 매장은 결과에서 가격을 보낼 때 고른다. children은 찍기 전 화면의 아래에 붙는다 */
export function ShelfApp({ initialCity, initialMode, korea = false, children }: { initialCity: City; initialMode: ShelfMode; korea?: boolean; children?: React.ReactNode }) {
  const [mode, setMode] = useState<ShelfMode>(initialMode);
  const [city, setCity] = useState<City>(initialCity);
  const [stores, setStores] = useState<{ id: number; name: string }[]>([]);
  const [store, setStore] = useState<StorePick>(null);
  const [stage, setStage] = useState<Stage>("setup");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ShelfResponse | WonResponse | null>(null);
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [camError, setCamError] = useState(false);
  const [shooting, setShooting] = useState(false);
  const shootingRef = useRef(false); // 화면이 다시 그려지기 전의 연타도 막는다
  const camSeq = useRef(0); // 카메라를 열거나 닫을 때마다 +1. 늦게 온 영상·사진이 지금 것인지 가린다
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const posRef = useRef<{ lat: number; lng: number } | null | undefined>(undefined);
  const fileRef = useRef<HTMLInputElement>(null);

  // 도시가 바뀌면 그 도시 매장 목록과 기억해 둔 매장
  useEffect(() => {
    if (korea) return;
    let alive = true;
    fetch(`/api/shelf/stores?city=${city}`)
      .then((r) => r.json())
      .catch(() => ({}))
      .then((j: { stores?: { id: number; name: string }[] }) => {
        if (!alive) return;
        const list = j.stores ?? [];
        const saved = loadStore(city);
        setStores(list);
        // 목록에서 사라진 매장은 되살리지 않는다
        setStore(saved && "id" in saved && !list.some((s) => s.id === saved.id) ? null : saved);
      });
    return () => {
      alive = false;
    };
  }, [city, korea]);

  /** 새 도시의 목록이 올 때까지 이전 도시 매장이 남아 있지 않게 비운다 */
  const changeCity = (c: City) => {
    if (c === city) return;
    setCity(c);
    setStores([]);
    setStore(null);
  };

  const pickStore = (s: StorePick) => {
    setStore(s);
    try {
      localStorage.setItem(STORE_KEY(city), JSON.stringify(s));
    } catch {}
  };

  const stopCamera = useCallback(() => {
    camSeq.current++;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);
  useEffect(() => stopCamera, [stopCamera]);

  /** 위치는 일본 매대 사진의 적립 자격에만 쓴다 */
  const needPlace = mode === "shelf" && !korea;
  const askLocation = () => {
    posRef.current = undefined;
    if (!("geolocation" in navigator)) return void (posRef.current = null);
    navigator.geolocation.getCurrentPosition(
      (p) => (posRef.current = { lat: p.coords.latitude, lng: p.coords.longitude }),
      () => (posRef.current = null),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  };

  const openCamera = async () => {
    setError(null);
    setCamError(false);
    if (needPlace) askLocation();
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
    try {
      const p = await preparePhoto(src, mode);
      setPhoto((old) => {
        if (old) URL.revokeObjectURL(old.previewUrl);
        return p;
      });
      // 위치 응답을 잠깐 기다린다 (매대 모드만, 최대 5초)
      if (needPlace) for (let i = 0; i < 25 && posRef.current === undefined; i++) await new Promise((r) => setTimeout(r, 200));
      const fd = new FormData();
      fd.set("mode", mode);
      fd.set("city", korea ? "korea" : city);
      fd.set("deviceId", deviceId());
      fd.set("capture", capture);
      fd.set("hash", p.hash);
      fd.set("inCity", needPlace && posRef.current ? String(inCity(city, posRef.current)) : "");
      if (store && "id" in store) fd.set("storeId", String(store.id));
      if (store && "name" in store) fd.set("storeName", store.name);
      p.images.forEach((b, i) => {
        fd.append("image", b, `part${i + 1}.jpg`);
        fd.append("label", p.labels[i] ?? "");
      });
      const res = await fetch("/api/shelf", { method: "POST", body: fd });
      const j = await res.json().catch(() => ({ error: "응답을 읽지 못했어요" }));
      if (!res.ok) throw new Error(j.error ?? "사진을 읽지 못했어요");
      setResult(j as ShelfResponse | WonResponse);
      setStage("result");
    } catch (e) {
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

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (needPlace) askLocation();
    try {
      await send(await toBitmap(f), "file");
    } catch {
      setError("이 사진은 열 수 없어요");
      setStage("setup");
    }
  };

  /** 입력값을 비워야 같은 사진을 다시 골라도 change가 생긴다 */
  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    void onFile(f);
  };

  const needStore = needPlace && (!store || ("name" in store && store.name.trim().length < 2));
  const again = () => {
    setResult(null);
    setStage("setup");
  };

  return (
    <div className="mt-3">
      {stage !== "result" && (
        <div className="-mx-4 flex border-b border-line px-4 text-[15px]" role="tablist">
          {(
            [
              ["single", "이 술 확인"],
              ["shelf", korea ? "매대 한 번에" : "매대 찍고 이용권 받기"],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              disabled={stage !== "setup"}
              onClick={() => setMode(m)}
              className={`h-11 flex-1 border-b-3 ${mode === m ? "border-amber font-bold" : "border-transparent text-muted"}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {stage === "setup" && (
        <>
          <ul className="mt-4 space-y-1.5 rounded-2xl border border-warm-line bg-warm-tint p-4 text-sm">
            <li>📵 촬영 금지 매장에서는 찍지 마세요</li>
            <li>🙅 사람이 나오지 않게 찍어 주세요</li>
            {mode === "single" ? (
              <li>🍶 궁금한 병을 가운데에, 가격표가 함께 나오게</li>
            ) : (
              <li>🗄️ 선반 한 칸 전체를, 가격표가 보이게{!korea && " (서로 다른 술 5병 이상의 가격이 보이면 이용권 적립 대상)"}</li>
            )}
          </ul>

          {!korea && <div className="mt-4 space-y-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="w-12 shrink-0 text-muted">도시</span>
              <div className="flex gap-1">
                {CITIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={city === c.id}
                    onClick={() => changeCity(c.id)}
                    className={`rounded-full border px-3.5 py-2 text-[13px] font-semibold ${city === c.id ? "border-ink bg-ink text-paper" : "border-outline"}`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
            <StoreField stores={stores} value={store} onChange={pickStore} required={mode === "shelf"} />
          </div>}

          {error && <p className="mt-3 rounded-lg bg-danger-tint p-3 text-sm text-danger">{error}</p>}

          <button
            type="button"
            onClick={openCamera}
            disabled={needStore}
            className="btn-primary mt-5"
          >
            <CameraIcon />
            카메라 열기
          </button>
          {needStore && <p className="mt-1 text-center text-xs text-muted">매대 모드는 매장을 먼저 골라 주세요</p>}
          <button type="button" onClick={() => fileRef.current?.click()} disabled={needStore} className="btn-outline mt-2">
            앨범에서 고르기
          </button>
          <p className="mt-2 text-center text-xs text-muted">앨범 사진은 {korea ? "비교만 하고 가격을 보내지 않아요" : `판정만 해요${mode === "shelf" ? " (이용권 적립 제외)" : ""}`}</p>
          {children}
        </>
      )}

      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/heic,image/webp" className="hidden" onChange={onPick} />

      {stage === "camera" && (
        <div className="mt-3">
          {camError ? (
            <div className="rounded-xl bg-card p-4 text-sm">
              <p>카메라를 열 수 없어요. 브라우저 설정에서 카메라를 허용하거나, 기본 카메라로 찍어 올려 주세요.</p>
              <label className="btn-primary mt-3 cursor-pointer">
                기본 카메라로 찍기
                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={onPick} />
              </label>
              <button type="button" onClick={() => (setCamError(false), setStage("setup"))} className="mt-2 w-full text-xs text-muted underline">
                돌아가기
              </button>
            </div>
          ) : (
            <>
              <div className="relative overflow-hidden rounded-xl bg-black">
                <video ref={videoRef} playsInline muted className="aspect-[3/4] w-full object-cover" />
                {mode === "single" && <div className="pointer-events-none absolute inset-x-[25%] inset-y-[10%] rounded-lg border-2 border-white/70" aria-hidden />}
              </div>
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => (stopCamera(), setStage("setup"))} className="btn-outline w-auto shrink-0">
                  취소
                </button>
                <button type="button" onClick={shoot} disabled={shooting} className="btn-primary">
                  {shooting ? "찍는 중…" : "찍기"}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {stage === "working" && (
        <div className="mt-6 text-center" aria-live="polite">
          {photo && (
            // eslint-disable-next-line @next/next/no-img-element -- 이 기기에서 만든 blob 주소
            <img src={photo.previewUrl} alt="찍은 사진" className="mx-auto max-h-64 rounded-lg opacity-60" />
          )}
          <p className="mt-4 text-sm text-muted">{mode === "single" ? "술과 가격표를 읽는 중… (10초쯤)" : `매대를 읽는 중… (${korea ? "20~30초쯤" : "병이 많으면 1분쯤"} 걸려요)`}</p>
        </div>
      )}

      {stage === "result" && result && "won" in result && <KoreaResult result={result} previewUrl={photo?.previewUrl ?? null} onAgain={again} />}
      {stage === "result" && result && "lines" in result && <ShelfResult result={result} previewUrl={photo?.previewUrl ?? null} onAgain={again} />}
    </div>
  );
}

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z" />
    </svg>
  );
}

function StoreField({
  stores,
  value,
  onChange,
  required,
}: {
  stores: { id: number; name: string }[];
  value: StorePick;
  onChange: (v: StorePick) => void;
  required: boolean;
}) {
  const typing = value != null && "name" in value;
  const sel = value == null ? "" : "id" in value ? String(value.id) : "__new";
  return (
    <div className="flex items-start gap-2">
      <span className="w-12 shrink-0 pt-3 text-muted">매장</span>
      <div className="flex-1 space-y-1.5">
        <select
          value={sel}
          onChange={(e) => {
            const v = e.target.value;
            onChange(v === "" ? null : v === "__new" ? { name: "" } : { id: Number(v) });
          }}
          className="w-full field"
        >
          <option value="">{required ? "매장을 골라 주세요" : "모름 (가격은 저장하지 않아요)"}</option>
          {stores.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
          <option value="__new">목록에 없어요 (직접 적기)</option>
        </select>
        {typing && (
          <input
            value={(value as { name: string }).name}
            onChange={(e) => onChange({ name: e.target.value })}
            placeholder="예: 돈키호테 나카스점"
            maxLength={60}
            className="w-full field"
          />
        )}
      </div>
    </div>
  );
}
