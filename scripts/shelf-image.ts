// 실측용 사진 준비: EXIF 방향대로 돌리고, 지정한 크기 안으로 줄여 JPEG로 다시 저장한다.
// 실제 서비스에서는 브라우저가 캔버스로 같은 일을 한 뒤 보낸다(원본은 저장하지 않음).
// 이 PC는 네이티브 이미지 라이브러리(sharp)가 막혀 있어 순수 JS(jpeg-js)로 한다.
import jpeg from "jpeg-js";

export interface SizeSpec {
  maxLongEdge: number;
  maxTokens: number; // ⌈w/28⌉×⌈h/28⌉
}

export const SIZES: Record<"hi" | "lo", SizeSpec> = {
  hi: { maxLongEdge: 2576, maxTokens: 4784 }, // 4.7 이후 모델의 최대 해상도 그대로
  lo: { maxLongEdge: 1568, maxTokens: 1600 }, // 약 1/3 비용
};

export const visualTokens = (w: number, h: number) => Math.ceil(w / 28) * Math.ceil(h / 28);

export function fitSize(w: number, h: number, spec: SizeSpec): { w: number; h: number } {
  let s = Math.min(1, spec.maxLongEdge / Math.max(w, h), Math.sqrt((spec.maxTokens * 784) / (w * h)));
  let tw = Math.floor(w * s);
  let th = Math.floor(h * s);
  while (visualTokens(tw, th) > spec.maxTokens) {
    s *= 0.99;
    tw = Math.floor(w * s);
    th = Math.floor(h * s);
  }
  return { w: tw, h: th };
}

export function exifOrientation(buf: Buffer): number {
  const i = buf.indexOf(Buffer.from("Exif\0\0"));
  if (i < 0) return 1;
  const t = i + 6;
  const le = buf.toString("ascii", t, t + 2) === "II";
  const r16 = (o: number) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
  const r32 = (o: number) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
  const ifd = t + r32(t + 4);
  const n = r16(ifd);
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + k * 12;
    if (r16(e) === 0x0112) return r16(e + 8);
  }
  return 1;
}

type Img = { width: number; height: number; data: Uint8Array };

/** 면적 평균 축소 (RGBA) */
function downscale(src: Img, tw: number, th: number): Img {
  const acc = new Float64Array(tw * th * 3);
  const cnt = new Uint32Array(tw * th);
  const sx = tw / src.width;
  const sy = th / src.height;
  for (let y = 0; y < src.height; y++) {
    const ty = Math.min(th - 1, Math.floor(y * sy));
    for (let x = 0; x < src.width; x++) {
      const tx = Math.min(tw - 1, Math.floor(x * sx));
      const si = (y * src.width + x) * 4;
      const ti = ty * tw + tx;
      acc[ti * 3] += src.data[si]!;
      acc[ti * 3 + 1] += src.data[si + 1]!;
      acc[ti * 3 + 2] += src.data[si + 2]!;
      cnt[ti]!++;
    }
  }
  const out = new Uint8Array(tw * th * 4);
  for (let i = 0; i < tw * th; i++) {
    const c = cnt[i] || 1;
    out[i * 4] = acc[i * 3]! / c;
    out[i * 4 + 1] = acc[i * 3 + 1]! / c;
    out[i * 4 + 2] = acc[i * 3 + 2]! / c;
    out[i * 4 + 3] = 255;
  }
  return { width: tw, height: th, data: out };
}

/** EXIF 6 = 시계 방향 90°, 8 = 반시계 90°, 3 = 180° */
function orient(img: Img, o: number): Img {
  if (o !== 3 && o !== 6 && o !== 8) return img;
  const { width: w, height: h, data } = img;
  const rotate90 = o === 6 || o === 8;
  const nw = rotate90 ? h : w;
  const nh = rotate90 ? w : h;
  const out = new Uint8Array(nw * nh * 4);
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      let sx: number, sy: number;
      if (o === 6) [sx, sy] = [y, h - 1 - x];
      else if (o === 8) [sx, sy] = [w - 1 - y, x];
      else [sx, sy] = [w - 1 - x, h - 1 - y];
      const si = (sy * w + sx) * 4;
      const di = (y * nw + x) * 4;
      out[di] = data[si]!;
      out[di + 1] = data[si + 1]!;
      out[di + 2] = data[si + 2]!;
      out[di + 3] = 255;
    }
  }
  return { width: nw, height: nh, data: out };
}

export function prepareJpeg(buf: Buffer, spec: SizeSpec, quality = 85): { jpeg: Buffer; w: number; h: number; tokens: number } {
  const src = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 1024, maxResolutionInMP: 200 }) as Img;
  const o = exifOrientation(buf);
  const rotated = o === 6 || o === 8;
  // 돌린 뒤의 가로·세로 기준으로 크기를 정하고, 돌리기 전에 줄인다(계산량 절약)
  const fit = rotated ? fitSize(src.height, src.width, spec) : fitSize(src.width, src.height, spec);
  const small = rotated ? downscale(src, fit.h, fit.w) : downscale(src, fit.w, fit.h);
  const img = orient(small, o);
  const out = jpeg.encode({ width: img.width, height: img.height, data: img.data }, quality);
  return { jpeg: Buffer.from(out.data), w: img.width, h: img.height, tokens: visualTokens(img.width, img.height) };
}

function crop(img: Img, x0: number, y0: number, x1: number, y1: number): Img {
  const w = x1 - x0;
  const h = y1 - y0;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) data.set(img.data.subarray(((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x1) * 4), y * w * 4);
  return { width: w, height: h, data };
}

/** 사진을 똑바로 세운 뒤 cols×rows 조각으로 겹쳐 자른다(overlap: 조각 크기 대비 비율). 조각마다 spec 안으로만 줄이므로
 *  한 장 전체를 줄여 보낼 때보다 작은 글씨가 크게 남는다. 순서는 왼쪽 위부터 행 우선 */
export function prepareTiles(buf: Buffer, cols: number, rows: number, spec: SizeSpec, overlap = 0.1, quality = 85) {
  const src = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 2048, maxResolutionInMP: 200 }) as Img;
  const img = orient(src, exifOrientation(buf));
  const tw = Math.ceil(img.width / (cols - (cols - 1) * overlap));
  const th = Math.ceil(img.height / (rows - (rows - 1) * overlap));
  const tiles: { jpeg: Buffer; w: number; h: number; tokens: number; label: string }[] = [];
  const name = (r: number, c: number) => `${["위", "가운데", "아래"][rows === 2 && r === 1 ? 2 : r]}${cols > 1 ? ` ${["왼쪽", "가운데", "오른쪽"][cols === 2 && c === 1 ? 2 : c]}` : ""}`;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = Math.min(img.width - tw, Math.round(c * tw * (1 - overlap)));
      const y0 = Math.min(img.height - th, Math.round(r * th * (1 - overlap)));
      const part = crop(img, Math.max(0, x0), Math.max(0, y0), Math.min(img.width, x0 + tw), Math.min(img.height, y0 + th));
      const fit = fitSize(part.width, part.height, spec);
      const small = fit.w === part.width && fit.h === part.height ? part : downscale(part, fit.w, fit.h);
      const out = jpeg.encode({ width: small.width, height: small.height, data: small.data }, quality);
      tiles.push({ jpeg: Buffer.from(out.data), w: small.width, h: small.height, tokens: visualTokens(small.width, small.height), label: name(r, c) });
    }
  }
  return tiles;
}
