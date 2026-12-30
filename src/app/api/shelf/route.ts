// 가격 확인 사진 인식 (docs/spec-travel.md §3): 술 한 병과 가격표. 브라우저가 줄인 사진만 받고 저장하지 않는다.
// 순서: 입력 확인 → 하루 한도 → 접수 기록 → Claude가 글자·가격 읽기(Haiku) → DB에서 술 찾기 → 접수 갱신
// 읽은 술과 가격은 접수 기록에 남고, 바로 찍은 사진이면 사람이 확인한 뒤 대표가에 들어간다 (npm run review:photos). 하루 한도와 접수 기록(shelf_submissions)은 1차 버전과 함께 쓴다.
import Anthropic from "@anthropic-ai/sdk";
import type { NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { isHash } from "@/shelf/hash";
import { identifierFor } from "@/shelf/known";
import { costUsd, recognizeShelf, SHELF_EFFORT, SHELF_MODEL } from "@/shelf/recognize";
import { LIMIT_TEXT, type Capture } from "@/shelf/reward";
import { finishSubmission, hashIp, kstToday, openSubmission } from "@/shelf/store";
import { buildPhotoLines, type PhotoLine } from "@/market/photo";
import { isCity } from "@/market/city";
import { markPending, saveUnknownDrinks } from "@/market/photoStore";
import { drinkMap, getKnownProducts, getMarket, type DrinkInfo } from "@/market/queries";

/** 한 병은 10초쯤 걸린다 */
export const maxDuration = 60;
/** 함수가 끊기기 전에 우리가 먼저 멈추고 안내한다 (요청 시작부터, 뒤처리 시간을 남김) */
const RECOGNIZE_DEADLINE_MS = 50_000;

const MAX_BYTES = 4_000_000; // Vercel 함수 본문 한도(4.5MB) 안
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface PhotoResponse {
  submissionId: string;
  lines: PhotoLine<DrinkInfo>[];
  photoNote: string;
  live: boolean; // 바로 찍은 사진. 가격이 있으면 매장을 묻는다
}

const fail = (status: number, message: string) => Response.json({ error: message }, { status });

function clientIp(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const db = getDb();
  if (!db || !process.env.ANTHROPIC_API_KEY) return fail(503, "지금은 사진 인식을 쓸 수 없어요");

  // ── 입력 ──
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, "사진을 받지 못했어요. 다시 찍어 주세요");
  }
  const str = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : "");
  const deviceId = str("deviceId");
  const capture = str("capture") as Capture;
  const city = str("city");
  if (!isCity(city) || !UUID.test(deviceId) || !["live", "file"].includes(capture)) return fail(400, "요청 형식이 맞지 않아요");
  const image = form.get("image");
  if (!image || typeof image === "string" || image.size > MAX_BYTES || image.type !== "image/jpeg") {
    return fail(400, "사진 크기나 형식이 맞지 않아요. 다시 찍어 주세요");
  }

  // ── 하루 한도 + 접수 ──
  const day = kstToday();
  const ipHash = hashIp(clientIp(req), day);
  const opened = await openSubmission(db, { day, mode: "single", deviceId, ipHash, city, store: {}, capture, inCity: null, imageHash: isHash(str("hash")) ? str("hash") : null, model: SHELF_MODEL });
  if (!opened.ok) return opened.reason === "limit" ? fail(429, LIMIT_TEXT[opened.hit]) : fail(400, "요청 형식이 맞지 않아요");
  const submissionId = opened.id;

  // 견줄 술 목록을 먼저 불러온다. 없으면 AI를 부르지 않는다(비용)
  const [known, market] = await Promise.all([getKnownProducts(), getMarket(city)]);
  if (!known.ok || !market.ok) {
    await finishSubmission(db, submissionId, { status: "failed" });
    return fail(503, "술 목록을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요");
  }

  // ── 인식 ──
  const images = [{ data: Buffer.from(await image.arrayBuffer()).toString("base64"), label: "" }];
  const signal = AbortSignal.timeout(Math.max(1000, RECOGNIZE_DEADLINE_MS - (Date.now() - startedAt)));
  let read: Awaited<ReturnType<typeof recognizeShelf>>;
  try {
    read = await recognizeShelf(new Anthropic({ maxRetries: 0 }), { model: SHELF_MODEL, effort: SHELF_EFFORT, images, brands: known.data.brands, mode: "single", signal });
  } catch (e) {
    console.error("shelf recognize", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
    await finishSubmission(db, submissionId, { status: "failed" });
    if (signal.aborted) return fail(504, "시간이 너무 오래 걸려 멈췄어요. 한 병만 나오게 다시 찍어 주세요");
    return fail(502, "사진을 읽지 못했어요. 잠시 뒤 다시 찍어 주세요");
  }
  const usd = costUsd(SHELF_MODEL, read.usage);
  if (!read.result) {
    await finishSubmission(db, submissionId, { status: read.stopReason === "refusal" ? "refused" : "failed", usd });
    if (read.stopReason === "max_tokens") return fail(422, "병이 너무 많아 다 읽지 못했어요. 한 병만 나오게 다시 찍어 주세요");
    return fail(422, "이 사진은 읽을 수 없어요. 술과 가격표가 보이게 다시 찍어 주세요");
  }

  // ── 어떤 술인지 ──
  const identify = identifierFor(known.data.known);
  const { lines, items } = buildPhotoLines(read.result.items.map((item) => ({ item, found: identify(item) })), drinkMap(known.data.known, market.data.items));
  const live = capture === "live";
  await finishSubmission(db, submissionId, { status: "ok", usd, recognizedCount: lines.length, pricedCount: lines.filter((l) => l.yen != null).length, items: live ? markPending(items) : items });
  // 데이터를 모으는 일이 실패해도 고객의 답은 돌려준다. 매장을 고르면 그때 다시 넣는다 (attachStore)
  if (live) await saveUnknownDrinks(db, { submissionId, city, day, items }).catch((e) => console.error("saveUnknownDrinks", e));
  const body: PhotoResponse = { submissionId, lines, photoNote: read.result.photo_note, live };
  return Response.json(body);
}
