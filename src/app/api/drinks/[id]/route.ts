// 이름으로 고른 술의 정보 (가격 확인 결과 화면)
import type { NextRequest } from "next/server";
import { isCity } from "@/market/city";
import { drinkInfo, getMarket } from "@/market/queries";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const city = req.nextUrl.searchParams.get("city");
  if (!isCity(city)) return Response.json({ error: "지역을 골라 주세요" }, { status: 400 });
  const res = await getMarket(city);
  if (!res.ok) return Response.json({ error: "가격을 불러오지 못했어요" }, { status: 503 });
  const item = res.data.items.find((i) => i.id === id);
  return item ? Response.json(drinkInfo(item)) : Response.json({ error: "찾지 못한 술이에요" }, { status: 404 });
}
