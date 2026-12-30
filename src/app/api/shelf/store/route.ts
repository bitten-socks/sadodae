// "어느 매장이에요?" 답을 사진 기록에 더한다. 사람이 확인하기 전에는 대표가에 들어가지 않는다 (npm run review:photos)
import type { NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { isCity } from "@/market/city";
import { attachStore } from "@/market/photoStore";
import type { UserLine } from "@/market/review";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const REASON = { not_found: "사진 기록을 찾지 못했어요", already: "이미 알려 주셨어요", no_store: "매장 이름을 두 글자 이상 적어 주세요" } as const;
const fail = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(req: NextRequest) {
  const db = getDb();
  if (!db) return fail(503, "지금은 저장할 수 없어요");
  const b = (await req.json().catch(() => null)) as { submissionId?: unknown; deviceId?: unknown; city?: unknown; storeId?: unknown; storeName?: unknown; lines?: unknown } | null;
  const lines = Array.isArray(b?.lines) ? (b.lines as UserLine[]) : null;
  if (
    !b ||
    typeof b.submissionId !== "string" ||
    !UUID.test(b.submissionId) ||
    typeof b.deviceId !== "string" ||
    !UUID.test(b.deviceId) ||
    !isCity(b.city) ||
    !lines ||
    lines.length > 40 ||
    !lines.every((l) => Number.isInteger(l?.index) && (l.productId === null || typeof l.productId === "string") && typeof l.yen === "number")
  ) {
    return fail(400, "요청 형식이 맞지 않아요");
  }
  const store = Number.isInteger(b.storeId) ? { id: b.storeId as number } : { name: typeof b.storeName === "string" ? b.storeName : "" };
  const r = await attachStore(db, { submissionId: b.submissionId, deviceId: b.deviceId, city: b.city, store, lines });
  return r.ok ? Response.json({ ok: true }) : fail(r.reason === "no_store" ? 400 : 409, REASON[r.reason]);
}
