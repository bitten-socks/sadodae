// 매대 사진에서 읽은 가격 중 사용자가 확인한 것만 저장한다 (prices.kind = shelf, 목록에 없는 술은 product_candidates). 접수당 한 번.
import type { NextRequest } from "next/server";
import { getDb } from "@/db/client";
import type { ConfirmLine } from "@/shelf/confirmLines";
import { confirmPrices } from "@/shelf/store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const REASON_TEXT = {
  not_found: "보낼 사진을 찾지 못했어요",
  already: "이미 보낸 사진이에요",
  no_store: "매장을 고르지 않은 사진은 가격을 보낼 수 없어요",
  not_live: "앨범에서 고른 사진은 판정만 해요. 카메라로 바로 찍은 가격만 보낼 수 있어요",
  bad_lines: "가격을 다시 확인해 주세요",
} as const;

export async function POST(req: NextRequest) {
  const db = getDb();
  if (!db) return Response.json({ error: "지금은 저장할 수 없어요" }, { status: 503 });
  const body = (await req.json().catch(() => null)) as { submissionId?: unknown; deviceId?: unknown; lines?: unknown } | null;
  const lines = Array.isArray(body?.lines) ? (body.lines as ConfirmLine[]) : null;
  if (
    !body ||
    typeof body.submissionId !== "string" ||
    !UUID.test(body.submissionId) ||
    typeof body.deviceId !== "string" ||
    !UUID.test(body.deviceId) ||
    !lines ||
    lines.length > 60 ||
    !lines.every((l) => Number.isInteger(l?.index) && (l.productId === null || typeof l.productId === "string") && typeof l.yen === "number" && typeof l.userEdited === "boolean")
  ) {
    return Response.json({ error: "요청 형식이 맞지 않아요" }, { status: 400 });
  }
  const r = await confirmPrices(db, { submissionId: body.submissionId, deviceId: body.deviceId, lines });
  if (!r.ok) return Response.json({ error: REASON_TEXT[r.reason] }, { status: r.reason === "bad_lines" ? 400 : 409 });
  return Response.json({ saved: r.saved });
}
