// 사진 지문(dHash, 64비트). 브라우저가 사진을 9×8 캔버스에 그려 얻은 RGBA를 넘긴다.
// 원본 대신 이 지문만 저장해 "같은 매장·같은 날 비슷한 사진 반복"을 가린다(spec §4-4). 순수 함수.

export const HASH_W = 9;
export const HASH_H = 8;

/** 9×8 RGBA → 16자리 16진 지문. 각 행에서 왼쪽 칸이 오른쪽 칸보다 밝으면 1 */
export function dHashFromRgba(rgba: ArrayLike<number>): string {
  if (rgba.length !== HASH_W * HASH_H * 4) throw new Error(`dHash 입력은 ${HASH_W}×${HASH_H} RGBA여야 합니다`);
  const gray = (x: number, y: number) => {
    const i = (y * HASH_W + x) * 4;
    return 0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!;
  };
  let hex = "";
  for (let y = 0; y < HASH_H; y++) {
    let byte = 0;
    for (let x = 0; x < 8; x++) byte = (byte << 1) | (gray(x, y) > gray(x + 1, y) ? 1 : 0);
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

export const isHash = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{16}$/.test(s);

/** 두 지문의 다른 비트 수 (0~64) */
export function hamming(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < 16; i += 2) {
    let v = parseInt(a.slice(i, i + 2), 16) ^ parseInt(b.slice(i, i + 2), 16);
    while (v) {
      d += v & 1;
      v >>= 1;
    }
  }
  return d;
}
