// 사진 결과를 보면서 바꾼 것을 기록에 반영한다: 지역(그 지역의 시세를 돌려준다), "이 술이 아니에요"
import type { NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { isCity } from "@/market/city";
import { updateSubmission } from "@/market/photoStore";
import { drinkMap, getKnownProducts, getMarket, type DrinkInfo } from "@/market/queries";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fail = (status: number, error: string) => Response.json({ error }, { status });

export interface UpdateResponse {
  drinks: DrinkInfo[]; // 지역을 바꿨을 때만
}

export async function POST(req: NextRequest) {
  const db = getDb();
  if (!db) return fail(503, "지금은 바꿀 수 없어요");
  const b = (await req.json().catch(() => null)) as { submissionId?: unknown; deviceId?: unknown; city?: unknown; none?: { index?: unknown; value?: unknown } } | null;
  const city = isCity(b?.city) ? b.city : undefined;
  const none = b?.none && Number.isInteger(b.none.index) && typeof b.none.value === "boolean" ? { index: b.none.index as number, value: b.none.value } : undefined;
  if (!b || typeof b.submissionId !== "string" || !UUID.test(b.submissionId) || typeof b.deviceId !== "string" || !UUID.test(b.deviceId) || (!city && !none)) return fail(400, "요청 형식이 맞지 않아요");
  const ids = await updateSubmission(db, { submissionId: b.submissionId, deviceId: b.deviceId, city, none });
  if (!ids) return fail(404, "사진 기록을 찾지 못했어요");
  if (!city) return Response.json({ drinks: [] } satisfies UpdateResponse);
  const [known, market] = await Promise.all([getKnownProducts(), getMarket(city)]);
  if (!known.ok || !market.ok) return fail(503, "가격을 불러오지 못했어요");
  const byId = drinkMap(known.data.known, market.data.items);
  return Response.json({ drinks: ids.flatMap((id) => byId.get(id) ?? []) } satisfies UpdateResponse);
}
