// 사용자가 알려준 국내 판매가 (spec §8-⑪). 바로 반영하지 않고 확인 대기로 저장한다 (npm run review:reports).
import { and, asc, eq, exists, isNull, like, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { priceReports, prices, products, stores } from "@/db/schema";
import { checkStore } from "@/korea/stores";
import { hashIp, kstToday } from "@/shelf/store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DAILY = { device: 50, ip: 200, total: 3000 };
const fail = (status: number, message: string) => Response.json({ error: message }, { status });

/** 확인이 끝난, 체인이 아닌 매장. 가격이 있는 곳만 보여 준다 */
export async function GET() {
  const db = getDb();
  if (!db) return Response.json({ shops: [] });
  const hasPrice = exists(
    db
      .select({ one: sql`1` })
      .from(prices)
      .where(and(eq(prices.storeId, stores.id), isNull(prices.voidedAt))),
  );
  const shops = await db
    .select({ name: stores.name, region: stores.region })
    .from(stores)
    .where(and(like(stores.code, "kr-shop:%"), hasPrice))
    .orderBy(asc(stores.name))
    .limit(200);
  return Response.json({ shops });
}

export async function POST(req: NextRequest) {
  const db = getDb();
  if (!db) return fail(503, "지금은 받을 수 없어요");
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const store = b ? checkStore(b.store) : undefined;
  if (!b || typeof b.productId !== "string" || typeof b.deviceId !== "string" || !UUID.test(b.deviceId) || typeof b.promo !== "boolean") {
    return fail(400, "요청 형식이 맞지 않아요");
  }
  if (store === undefined) return fail(400, "매장을 다시 확인해 주세요");
  const priceKrw = b.priceKrw;
  if (typeof priceKrw !== "number" || !Number.isInteger(priceKrw) || priceKrw < 1000 || priceKrw >= 100_000_000) return fail(400, "가격을 다시 확인해 주세요");

  const day = kstToday();
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
  const values = {
    createdOn: day,
    productId: b.productId,
    priceKrw,
    promo: b.promo,
    chain: store?.chain ?? null,
    storeName: store ? (store.chain === null ? store.name : store.branch) : null,
    region: store && store.chain === null ? store.region : null,
    deviceId: b.deviceId,
    ipHash: hashIp(ip, day),
  };
  const result = await db.transaction(async (tx) => {
    // 동시에 온 요청이 같은 수를 보고 모두 통과하지 않게 (매대 사진 접수와 같은 방식)
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('price_reports_limit'))`);
    const [used] = await tx
      .select({
        device: sql<number>`(count(*) filter (where ${priceReports.deviceId} = ${values.deviceId}))::int`,
        ip: sql<number>`(count(*) filter (where ${priceReports.ipHash} = ${values.ipHash}))::int`,
        total: sql<number>`count(*)::int`,
      })
      .from(priceReports)
      // 사진 한 장에서 여러 줄이 들어온다. 사진은 촬영 횟수로 따로 제한한다
      .where(and(eq(priceReports.createdOn, day), isNull(priceReports.submissionId)));
    if (used.device >= DAILY.device || used.ip >= DAILY.ip || used.total >= DAILY.total) return "limit";
    const [product] = await tx.select({ id: products.id }).from(products).where(eq(products.id, values.productId));
    if (!product) return "no_product";
    await tx.insert(priceReports).values(values);
    return "ok";
  });
  if (result === "limit") return fail(429, "오늘은 더 받을 수 없어요. 내일 다시 알려 주세요");
  if (result === "no_product") return fail(404, "목록에 없는 술이에요");
  return Response.json({ ok: true });
}
