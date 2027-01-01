// 브라우저에서 사진 준비: 똑바로 세우고, 단품은 한 장으로 줄이고, 매대는 2×2로 겹쳐 자른다.
// 원본은 기기 밖으로 보내지 않는다. 서버에는 줄인 JPEG와 지문(dHash)만 간다.
import { dHashFromRgba, HASH_H, HASH_W } from "./hash";
import type { ShelfMode } from "./recognize";
import { coverRect, fitSize, shelfPlan, SIZES } from "./tiles";

export interface PreparedPhoto {
  images: Blob[];
  labels: string[];
  hash: string;
  previewUrl: string; // 결과 화면 썸네일 (이 기기 안에서만)
  width: number; // 원본 해상도 (안내용)
  height: number;
}

const MAX_TOTAL_BYTES = 3_800_000;

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("canvas");
  return { c, ctx };
}

const toJpeg = (c: HTMLCanvasElement, q: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("jpeg"))), "image/jpeg", q));

/** 파일·촬영 결과 → 똑바로 선 비트맵 (EXIF 방향 반영) */
export async function toBitmap(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob, { imageOrientation: "from-image" });
}

export async function preparePhoto(src: ImageBitmap | HTMLCanvasElement, mode: ShelfMode): Promise<PreparedPhoto> {
  const W = src.width;
  const H = src.height;
  const rects = mode === "single" ? [{ x: 0, y: 0, w: W, h: H, label: "" }] : shelfPlan(W, H);

  const draws = rects.map((r) => {
    const fit = fitSize(r.w, r.h, SIZES.hi);
    const { c, ctx } = canvas(fit.w, fit.h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, fit.w, fit.h);
    return { c, label: r.label };
  });
  let q = 0.85;
  let images = await Promise.all(draws.map((d) => toJpeg(d.c, q)));
  // Vercel 본문 한도 안으로: 너무 크면 화질을 조금씩 낮춘다
  while (images.reduce((a, b) => a + b.size, 0) > MAX_TOTAL_BYTES && q > 0.5) {
    q -= 0.1;
    images = await Promise.all(draws.map((d) => toJpeg(d.c, q)));
  }

  const h = canvas(HASH_W, HASH_H);
  h.ctx.drawImage(src, 0, 0, HASH_W, HASH_H);
  const hash = dHashFromRgba(h.ctx.getImageData(0, 0, HASH_W, HASH_H).data);

  const pv = fitSize(W, H, { maxLongEdge: 900, maxTokens: 1e9 });
  const p = canvas(pv.w, pv.h);
  p.ctx.drawImage(src, 0, 0, pv.w, pv.h);
  const previewUrl = URL.createObjectURL(await toJpeg(p.c, 0.8));

  return { images, labels: draws.map((d) => d.label), hash, previewUrl, width: W, height: H };
}

/** 카메라 미리보기에서 한 장 찍기: 되는 브라우저는 ImageCapture로 센서 해상도, 아니면 영상 프레임 */
export async function captureFrame(video: HTMLVideoElement, track: MediaStreamTrack | null): Promise<ImageBitmap | HTMLCanvasElement> {
  const IC = (globalThis as unknown as { ImageCapture?: new (t: MediaStreamTrack) => { takePhoto(): Promise<Blob> } }).ImageCapture;
  if (IC && track) {
    try {
      return await toBitmap(await new IC(track).takePhoto());
    } catch {
      // 일부 기기는 takePhoto가 실패한다 → 프레임으로
    }
  }
  const { c, ctx } = canvas(video.videoWidth, video.videoHeight);
  ctx.drawImage(video, 0, 0);
  return c;
}

/** 화면의 틀에 보이던 부분만 남긴다. 영상은 object-cover로 잘려 보이므로, 사용자가 보지 못한 옆 술이나 사람을 보내지 않게 한다 */
export function cropToView(shot: ImageBitmap | HTMLCanvasElement, video: HTMLVideoElement): ImageBitmap | HTMLCanvasElement {
  const { clientWidth: vw, clientHeight: vh } = video;
  // 사진이 영상과 다른 방향으로 나오는 기기에서는 어디가 보였는지 알 수 없어 그대로 쓴다
  if (!vw || !vh || shot.width > shot.height !== video.videoWidth > video.videoHeight) return shot;
  const r = coverRect(shot.width, shot.height, vw / vh);
  const { c, ctx } = canvas(r.w, r.h);
  ctx.drawImage(shot, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  return c;
}

const DEVICE_KEY = "sadodae:device:v1";
let memoryId: string | null = null; // 저장이 막힌 브라우저: 화면을 여는 동안 같은 id를 쓴다

/** 로그인 전 기기 구분용 무작위 id (이 브라우저에만) */
export function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return (memoryId ??= crypto.randomUUID());
  }
}
