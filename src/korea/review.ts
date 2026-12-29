// 사용자가 알려준 국내 가격의 승인·거절 (spec §8-⑪). scripts/review-reports.ts가 트랜잭션 안에서 부른다.
import { and, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import sourcesJson from "../../data/sources.json";
import { priceReports, prices, sources, stores } from "../db/schema";
import { storeRow, type KoreaStore } from "./stores";

const SOURCE_ID = "price_report";
const STORE_SOURCE = "manual_survey"; // 조사한 매장과 같은 목록을 쓴다
type Report = typeof priceReports.$inferSelect;

export function storeOf(r: Report): ReturnType<typeof storeRow> | null {
  const s: KoreaStore | null = r.chain ? { chain: r.chain, branch: r.storeName } : r.storeName ? { chain: null, name: r.storeName, region: r.region ?? "" } : null;
  return s && storeRow(s);
}

/** 알려준 가격의 출처가 없으면 만든다 */
export async function ensureReportSource(tx: Pick<PostgresJsDatabase, "insert">): Promise<string> {
  const src = sourcesJson.find((s) => s.id === SOURCE_ID)!;
  await tx
    .insert(sources)
    .values({ id: src.id, name: src.name, country: "KR", currency: src.currency, url: src.url, termsNote: src.termsNote })
    .onConflictDoNothing();
  return SOURCE_ID;
}

/** 하나라도 대기 중이 아니면 오류를 던져 전부 되돌린다. 돌려주는 값은 알림 문구 */
export async function applyReview(tx: Pick<PostgresJsDatabase, "select" | "insert" | "update">, { approve, reject }: { approve: number[]; reject: number[] }): Promise<string[]> {
  const notes: string[] = [];
  const take = async (id: number, status: "approved" | "rejected") => {
    const [r] = await tx
      .update(priceReports)
      .set({ status, reviewedAt: new Date() })
      .where(and(eq(priceReports.id, id), eq(priceReports.status, "pending")))
      .returning();
    if (!r) throw new Error(`${id}번은 확인 대기가 아닙니다. 아무것도 바꾸지 않았습니다`);
    return r;
  };
  for (const id of reject) await take(id, "rejected");
  if (approve.length > 0) await ensureReportSource(tx);
  for (const id of approve) {
    const r = await take(id, "approved");
    const s = storeOf(r);
    let storeId: number | null = null;
    if (s) {
      // 이미 있는 매장이면 처음 이름을 그대로 둔다
      await tx.insert(stores).values({ sourceId: STORE_SOURCE, ...s }).onConflictDoNothing();
      const [row] = await tx
        .select({ id: stores.id })
        .from(stores)
        .where(and(eq(stores.sourceId, STORE_SOURCE), eq(stores.code, s.code)));
      storeId = row.id;
    }
    const added = await tx
      .insert(prices)
      .values({
        productId: r.productId,
        sourceId: SOURCE_ID,
        storeId,
        collectedOn: r.createdOn,
        currency: "KRW",
        price: r.priceKrw,
        kind: "manual",
        promo: r.promo,
        promoUntil: r.promoUntil,
        // 행사가와 평소 가격은 같은 날 함께 있을 수 있다
        sourceSku: r.promo ? `${r.productId}:promo` : r.productId,
        sourceName: r.submissionId ? "국내 매장 사진" : "사용자가 알려준 가격",
      })
      .onConflictDoNothing()
      .returning({ id: prices.id });
    if (added.length === 0) notes.push(`${id}번: 같은 날 같은 매장 가격이 이미 있어 가격은 넣지 않음`);
  }
  return notes;
}
