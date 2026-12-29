// 국내 매장 사진에서 확인된 가격을 받는다. 바로 반영하지 않고 확인 대기로 넣는다 (npm run review:reports, review:candidates). 접수당 한 번.
import type { NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { checkStore } from "@/korea/stores";
import { confirmWonPrices } from "@/shelf/store";
import type { WonConfirm } from "@/shelf/won";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

const REASON_TEXT = {
  not_found: "보낼 사진을 찾지 못했어요",
  already: "이미 보낸 사진이에요",
  no_store: "매장을 다시 확인해 주세요",
  not_live: "앨범에서 고른 사진은 비교만 해요. 카메라로 바로 찍은 가격만 보낼 수 있어요",
  bad_lines: "가격을 다시 확인해 주세요",
} as const;

export async function POST(req: NextRequest) {
  const db = getDb();
  if (!db) return Response.json({ error: "지금은 저장할 수 없어요" }, { status: 503 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const lines = Array.isArray(b?.lines) ? (b.lines as WonConfirm[]) : null;
  const store = b ? checkStore(b.store) : undefined;
  if (!b || !isId(b.submissionId) || !isId(b.deviceId) || !lines || lines.length > 60 || !lines.every((l) => Number.isInteger(l?.index) && (l.productId === null || typeof l.productId === "string") && typeof l.krw === "number" && typeof l.userEdited === "boolean")) {
    return Response.json({ error: "요청 형식이 맞지 않아요" }, { status: 400 });
  }
  if (store === undefined) return Response.json({ error: REASON_TEXT.no_store }, { status: 400 });
  const r = await confirmWonPrices(db, { submissionId: b.submissionId, deviceId: b.deviceId, store, lines });
  if (!r.ok) return Response.json({ error: REASON_TEXT[r.reason] }, { status: r.reason === "bad_lines" ? 400 : 409 });
  return Response.json({ saved: r.saved });
}
