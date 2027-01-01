// 사진 크기 계산 (브라우저 촬영 화면과 scripts/shelf-image.ts 가 함께 쓴다). 순수 함수.
// Claude 비전: 28×28 조각 하나가 토큰 하나. 높은 해상도 단계는 긴 변 2576px·4784 토큰까지 (2026-12-21 실측 문서 참고).

export interface SizeSpec {
  maxLongEdge: number;
  maxTokens: number;
}

export const SIZES = {
  /** 한 장·조각 최대 해상도 */
  hi: { maxLongEdge: 2576, maxTokens: 4784 },
  /** 약 1/3 (단품 사진 기본) */
  lo: { maxLongEdge: 1568, maxTokens: 1600 },
} satisfies Record<string, SizeSpec>;

/** 매대 사진을 2×2로 나눌 최소 긴 변. 이보다 작으면 나눠도 글씨가 커지지 않아 한 장으로 보낸다 */
export const TILE_MIN_LONG_EDGE = 2800;
export const TILE_OVERLAP = 0.1;

export const visualTokens = (w: number, h: number) => Math.ceil(w / 28) * Math.ceil(h / 28);

/** 비율을 지키며 긴 변·토큰 한도 안으로 줄인 크기 (키우지는 않음) */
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

/** object-cover로 그 비율(가로÷세로)의 틀에 보이는 가운데 부분 */
export function coverRect(w: number, h: number, aspect: number): { x: number; y: number; w: number; h: number } {
  const cw = Math.max(1, Math.round(Math.min(w, h * aspect)));
  const ch = Math.max(1, Math.round(Math.min(h, w / aspect)));
  return { x: Math.round((w - cw) / 2), y: Math.round((h - ch) / 2), w: cw, h: ch };
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

const ROW = ["위", "가운데", "아래"];
const COL = ["왼쪽", "가운데", "오른쪽"];

/** 똑바로 선 사진(w×h)을 cols×rows 조각으로 겹쳐 자를 좌표. 왼쪽 위부터 행 우선 */
export function tileRects(w: number, h: number, cols: number, rows: number, overlap = TILE_OVERLAP): Rect[] {
  const tw = Math.min(w, Math.ceil(w / (cols - (cols - 1) * overlap)));
  const th = Math.min(h, Math.ceil(h / (rows - (rows - 1) * overlap)));
  const name = (r: number, c: number) =>
    `${ROW[rows === 2 && r === 1 ? 2 : r]}${cols > 1 ? ` ${COL[cols === 2 && c === 1 ? 2 : c]}` : ""}`;
  const out: Rect[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = Math.max(0, Math.min(w - tw, Math.round(c * tw * (1 - overlap))));
      const y = Math.max(0, Math.min(h - th, Math.round(r * th * (1 - overlap))));
      out.push({ x, y, w: tw, h: th, label: name(r, c) });
    }
  }
  return out;
}

const SHELF_LABELS = new Set(tileRects(100, 100, 2, 2).map((r) => r.label));
/** 브라우저가 보낸 조각 이름은 우리가 만드는 네 가지만 쓴다 (AI 지시문에 그대로 붙으므로) */
export const shelfLabel = (s: string | undefined): string | undefined => (s && SHELF_LABELS.has(s) ? s : undefined);

/** 매대 사진을 보낼 방식: 충분히 크면 2×2, 아니면 한 장 */
export function shelfPlan(w: number, h: number): Rect[] {
  if (Math.max(w, h) < TILE_MIN_LONG_EDGE) return [{ x: 0, y: 0, w, h, label: "" }];
  return tileRects(w, h, 2, 2);
}
