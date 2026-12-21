// 촬영 화면의 매장 목록 (그 도시의 직접 조사 매장 + 사용자가 적은 매장)
import type { NextRequest } from "next/server";
import { getDb } from "@/db/client";
import type { City } from "@/shelf/reward";
import { listStores } from "@/shelf/store";

export async function GET(req: NextRequest) {
  const city = req.nextUrl.searchParams.get("city") as City | null;
  if (!city || !["fukuoka", "osaka", "tokyo"].includes(city)) return Response.json({ error: "도시" }, { status: 400 });
  const db = getDb();
  if (!db) return Response.json({ stores: [] });
  return Response.json({ stores: await listStores(db, city) });
}
