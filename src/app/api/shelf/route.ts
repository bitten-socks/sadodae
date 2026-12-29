// 매대 사진 인식 (4단계, spec §4). 브라우저가 줄이거나 나눈 사진 조각만 받는다. 원본·조각은 저장하지 않는다.
// 순서: 입력 확인 → 하루 한도 → 접수 기록 → Claude가 글자·가격 읽기(Haiku) → DB에서 술 찾기 → 판정 → 리워드 자격 → 접수 갱신
import Anthropic from "@anthropic-ai/sdk";
import type { NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { isHash } from "@/shelf/hash";
import { identifierFor } from "@/shelf/known";
import { costUsd, recognizeShelf, SHELF_EFFORT, SHELF_MODEL, type ShelfMode } from "@/shelf/recognize";
import { LIMIT_TEXT, REWARD_REASON_TEXT, rewardDecision, type Capture, type City } from "@/shelf/reward";
import { earlierHashes, finishSubmission, hashIp, kstToday, openSubmission } from "@/shelf/store";
import { shelfLabel } from "@/shelf/tiles";
import { recognizeWon } from "@/shelf/recognizeWon";
import { buildVerdicts, type VerdictLine } from "@/shelf/verdict";
import { buildWonLines, createWonIdentifier, type WonLine } from "@/shelf/won";
import { getKnownProducts, getListData } from "@/web/queries";

/** 병이 30개 넘는 매대는 1분쯤 걸린다 (2026-12-22 실측 52초, 미리보기 65초) */
export const maxDuration = 120;
/** 함수가 끊기기 전에 우리가 먼저 멈추고 안내한다 (요청 시작부터, 뒤처리 시간을 남김) */
const RECOGNIZE_DEADLINE_MS = 100_000;

const CITIES: City[] = ["fukuoka", "osaka", "tokyo"];
const MAX_BYTES = 4_000_000; // Vercel 함수 본문 한도(4.5MB) 안
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface ShelfResponse {
  submissionId: string;
  mode: ShelfMode;
  lines: VerdictLine[];
  photoNote: string;
  canSave: boolean; // 바로 찍은 사진이고 매장을 알아 가격을 보낼 수 있음
  fxJpy: number; // 1엔 = 몇 원 (화면에서 고친 가격을 다시 판정할 때)
  reward: { eligible: boolean; text: string } | null; // 매대 모드만
}

/** 국내 매장 사진 (원화). 매장은 보낼 때 고른다 */
export interface WonResponse {
  submissionId: string;
  mode: ShelfMode;
  won: WonLine[];
  photoNote: string;
  canSave: boolean;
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
  const mode = str("mode") as ShelfMode;
  const korea = str("city") === "korea";
  const city = str("city") as City;
  const deviceId = str("deviceId");
  const capture = str("capture") as Capture;
  if (!["single", "shelf"].includes(mode) || !(korea || CITIES.includes(city)) || !UUID.test(deviceId) || !["live", "file"].includes(capture)) {
    return fail(400, "요청 형식이 맞지 않아요");
  }
  const inCity = str("inCity") === "true" ? true : str("inCity") === "false" ? false : null;
  const imageHash = isHash(str("hash")) ? str("hash") : null;
  const files = form.getAll("image").filter((f): f is File => typeof f !== "string");
  const labels = form.getAll("label").map(String);
  const total = files.reduce((a, f) => a + f.size, 0);
  if (files.length < 1 || files.length > (mode === "single" ? 1 : 4) || total > MAX_BYTES || files.some((f) => f.type !== "image/jpeg")) {
    return fail(400, "사진 크기나 형식이 맞지 않아요. 다시 찍어 주세요");
  }

  // ── 하루 한도 + 접수 ──
  const day = kstToday();
  const ipHash = hashIp(clientIp(req), day);
  const storeIdRaw = Number(str("storeId"));
  const store = Number.isInteger(storeIdRaw) && storeIdRaw > 0 ? { id: storeIdRaw } : { name: str("storeName") };
  const opened = await openSubmission(db, { day, mode, deviceId, ipHash, city: korea ? null : city, store, capture, inCity, imageHash, model: SHELF_MODEL });
  if (!opened.ok) return opened.reason === "limit" ? fail(429, LIMIT_TEXT[opened.hit]) : fail(400, "매장을 골라 주세요");
  const { id: submissionId, storeId } = opened;

  // 견줄 술 목록과 가격을 먼저 불러온다. 없으면 AI를 부르지 않는다(비용)
  const [list, known] = await Promise.all([getListData(korea ? "korea" : city), getKnownProducts()]);
  if (!list.ok || list.data.fxJpy == null || !known.ok) {
    await finishSubmission(db, submissionId, { status: "failed" });
    return fail(503, "가격 정보를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요");
  }

  // ── 인식 ──
  const images = await Promise.all(files.map(async (f, i) => ({ data: Buffer.from(await f.arrayBuffer()).toString("base64"), label: shelfLabel(labels[i]) })));
  const signal = AbortSignal.timeout(Math.max(1000, RECOGNIZE_DEADLINE_MS - (Date.now() - startedAt)));
  const ask = { model: SHELF_MODEL, effort: SHELF_EFFORT, images, brands: known.data.brands, mode, signal };
  const client = new Anthropic({ maxRetries: 0 });
  let rec: { yen: Awaited<ReturnType<typeof recognizeShelf>> } | { won: Awaited<ReturnType<typeof recognizeWon>> };
  try {
    rec = korea ? { won: await recognizeWon(client, ask) } : { yen: await recognizeShelf(client, ask) };
  } catch (e) {
    console.error("shelf recognize", e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e);
    await finishSubmission(db, submissionId, { status: "failed" });
    if (signal.aborted) return fail(504, "시간이 너무 오래 걸려 멈췄어요. 병이 적게 나오게 나눠 찍어 주세요");
    return fail(502, "사진을 읽지 못했어요. 잠시 뒤 다시 찍어 주세요");
  }
  const read = "won" in rec ? rec.won : rec.yen;
  const usd = costUsd(SHELF_MODEL, read.usage);
  if (!read.result) {
    await finishSubmission(db, submissionId, { status: read.stopReason === "refusal" ? "refused" : "failed", usd });
    if (read.stopReason === "max_tokens") return fail(422, "병이 너무 많아 다 읽지 못했어요. 병이 적게 나오게 나눠 찍어 주세요");
    return fail(422, "이 사진은 읽을 수 없어요. 술과 가격표가 보이게 다시 찍어 주세요");
  }

  // ── 판정 ──
  const identify = identifierFor(known.data.known);
  const byId = new Map(list.data.items.map((p) => [p.id, p]));
  if ("won" in rec) {
    const find = createWonIdentifier(identify, known.data.known);
    const r = buildWonLines(rec.won.result!.items.map((item) => ({ item, found: find(item) })), byId, day);
    // 국내 리워드 조건은 아직 정하지 않았다 (§8-⑧). 나중에 따질 수 있게 읽은 술 수와 사진 지문만 남긴다
    await finishSubmission(db, submissionId, { status: "ok", usd, recognizedCount: r.count, pricedCount: r.pricedCount, items: r.items });
    const body: WonResponse = { submissionId, mode, won: r.lines, photoNote: rec.won.result!.photo_note, canSave: capture === "live" && r.pricedCount > 0 };
    return Response.json(body);
  }
  const { lines, items, count, pricedCount } = buildVerdicts(
    rec.yen.result!.items.map((item) => ({ item, found: identify(item) })),
    byId,
    list.data.fxJpy,
  );

  let reward: ShelfResponse["reward"] = null;
  let decision: ReturnType<typeof rewardDecision> | null = null;
  if (mode === "shelf") {
    const earlier = await earlierHashes(db, { deviceId, day, exceptId: submissionId });
    decision = rewardDecision({ mode, capture, inCity, pricedCount, hash: imageHash, earlierHashes: earlier });
    reward = { eligible: decision.eligible, text: REWARD_REASON_TEXT[decision.reason] };
  }
  await finishSubmission(db, submissionId, {
    status: "ok",
    usd,
    recognizedCount: count,
    pricedCount,
    rewardEligible: decision?.eligible ?? false,
    rewardReason: decision?.reason ?? null,
    items,
  });

  const body: ShelfResponse = {
    submissionId,
    mode,
    lines,
    photoNote: rec.yen.result!.photo_note,
    canSave: capture === "live" && storeId != null && lines.some((l) => l.yen != null),
    fxJpy: list.data.fxJpy,
    reward,
  };
  return Response.json(body);
}
