"use client";

// 인식 결과: 요약 + 판정 목록. 확신이 낮은 줄은 "이 가격 맞나요?"를 묻고, 확인된 가격만 보낸다.
import { useState } from "react";
import type { ShelfResponse } from "@/app/api/shelf/route";
import { deviceId } from "@/shelf/browserImage";
import { inYenRange, judge, parseYen, summarize, type VerdictStatus } from "@/shelf/judge";
import type { VerdictLine } from "@/shelf/verdict";
import { fmtKrwShort, fmtPct, fmtYen } from "@/web/pricing";
import { useCart } from "../_components/cart";
import { PriceCompare } from "../_components/PriceCompare";

type LineState = { kind: "ok" } | { kind: "edit"; raw: string } | { kind: "no" } | { kind: "ask" };

const BADGE: Record<VerdictStatus, { mark: string; text: string; cls: string }> = {
  fair: { mark: "🟢", text: "적정가", cls: "text-emerald-700 dark:text-emerald-400" },
  normal: { mark: "⚪", text: "보통", cls: "text-neutral-700 dark:text-neutral-300" },
  expensive: { mark: "🔴", text: "비싼 편", cls: "text-red-700 dark:text-red-400" },
  no_domestic: { mark: "⚫", text: "국내 가격 확인 중", cls: "text-neutral-500" },
  no_price: { mark: "❔", text: "가격 못 읽음", cls: "text-neutral-500" },
};

/** 가격을 고치는 중이면 고친 가격으로 다시 판정한다 (적다 만 값은 아직 판정하지 않음) */
function current(l: VerdictLine, s: LineState | undefined, fxJpy: number): VerdictLine {
  if (s?.kind !== "edit") return l;
  const yen = parseYen(s.raw);
  return { ...l, yen, ...judge(yen, l.domesticKrw, fxJpy) };
}

const word = (r: number) => (r >= 0 ? `${fmtPct(r)} 저렴` : `${fmtPct(-r)} 비쌈`);

export function ShelfResult({ result, previewUrl, onAgain }: { result: ShelfResponse; previewUrl: string | null; onAgain: () => void }) {
  const [states, setStates] = useState<Record<string, LineState>>(() =>
    Object.fromEntries(result.lines.map((l) => [l.key, l.needsConfirm ? { kind: "ask" } : { kind: "ok" }])),
  );
  const [sent, setSent] = useState<"idle" | "sending" | "done" | string>("idle");
  const set = (k: string, s: LineState) => setStates((m) => ({ ...m, [k]: s }));

  const toSend = result.lines.flatMap((l) => {
    const s = states[l.key];
    if (s?.kind === "ok" && l.yen != null && inYenRange(l.yen)) return [{ productId: l.productId, yen: l.yen, userEdited: false }];
    if (s?.kind === "edit") {
      const yen = parseYen(s.raw);
      return yen != null ? [{ productId: l.productId, yen, userEdited: true }] : [];
    }
    return [];
  });

  const submit = async () => {
    setSent("sending");
    const res = await fetch("/api/shelf/confirm", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ submissionId: result.submissionId, deviceId: deviceId(), lines: toSend }),
    }).catch(() => null);
    const j = await res?.json().catch(() => null);
    setSent(res?.ok ? "done" : (j?.error ?? "보내지 못했어요"));
  };

  const empty = result.lines.length === 0;
  const summary = summarize(result.lines.filter((l) => states[l.key]?.kind !== "no").map((l) => current(l, states[l.key], result.fxJpy)));
  return (
    <div className="mt-3">
      <div className="flex gap-3">
        {previewUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- 이 기기에서 만든 blob 주소 (서버에 없음)
          <img src={previewUrl} alt="찍은 사진" className="h-24 w-20 shrink-0 rounded-lg object-cover" />
        )}
        <div className="min-w-0">
          <p className="font-semibold leading-snug">{result.mode === "shelf" ? summary : empty ? "인기 100종에서 찾지 못했어요" : "이 술은"}</p>
          {result.outside && <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">{result.outside}</p>}
          {empty && result.photoNote && <p className="mt-1 text-xs text-neutral-500">{result.photoNote}</p>}
          {result.reward && (
            <p className={`mt-1 text-xs ${result.reward.eligible ? "text-emerald-700 dark:text-emerald-400" : "text-neutral-500"}`}>
              {result.reward.eligible ? "🎟️ " : ""}
              {result.reward.text}
            </p>
          )}
        </div>
      </div>

      {!empty && (
        <ul className="mt-4 flex flex-col gap-2">
          {result.lines.map((l) => (
            <Line key={l.key} line={l} fxJpy={result.fxJpy} state={states[l.key] ?? { kind: "ok" }} onState={(s) => set(l.key, s)} />
          ))}
        </ul>
      )}

      {result.canSave && !empty && (
        <div className="mt-4">
          <button
            type="button"
            disabled={toSend.length === 0 || sent === "sending" || sent === "done"}
            onClick={submit}
            className="w-full rounded-xl bg-neutral-900 py-3 text-sm font-semibold text-white disabled:opacity-40 dark:bg-white dark:text-neutral-900"
          >
            {sent === "done" ? "보냈어요. 고마워요 ✓" : sent === "sending" ? "보내는 중…" : `확인한 가격 ${toSend.length}개 보내기`}
          </button>
          <p className="mt-1 text-center text-xs text-neutral-500">
            {sent !== "idle" && sent !== "sending" && sent !== "done" ? sent : "보낸 가격은 다른 여행자의 매장 가격 비교에 쓰여요"}
          </p>
        </div>
      )}

      <button type="button" onClick={onAgain} className="mt-4 w-full rounded-xl bg-neutral-100 py-3 text-sm dark:bg-neutral-800">
        📷 다시 찍기
      </button>
      <p className="mt-3 text-xs text-neutral-500">AI가 읽은 가격이라 틀릴 수 있어요. 사기 전에 매장 가격표를 다시 확인하세요. 사진은 저장하지 않아요.</p>
    </div>
  );
}

function Line({ line, fxJpy, state, onState }: { line: VerdictLine; fxJpy: number; state: LineState; onState: (s: LineState) => void }) {
  const l = current(line, state, fxJpy);
  const { add } = useCart();
  const [added, setAdded] = useState(false);
  const b = BADGE[l.status];
  const rejected = state.kind === "no";
  const yen = l.yen;

  return (
    <li className={`rounded-xl border border-neutral-200 p-3 dark:border-neutral-800 ${rejected ? "opacity-40" : ""}`}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-medium leading-snug">
          {l.nameKo} <span className="text-xs text-neutral-500">{l.volumeMl}ml</span>
        </p>
        <p className="shrink-0 tabular-nums">{yen != null ? fmtYen(yen) : "-"}</p>
      </div>
      <p className={`mt-0.5 text-sm ${b.cls}`}>
        {b.mark} {state.kind === "edit" && yen == null ? "가격을 적어 주세요" : b.text}
        {l.savingsTaxFree != null && l.savingsWithTax != null && (
          <span>
            {" "}
            · {l.domesticLabel}보다 면세 시 {word(l.savingsTaxFree)}
            <span className="text-neutral-500"> (면세 없이 {word(l.savingsWithTax)})</span>
          </span>
        )}
      </p>
      {yen != null && <PriceCompare yen={yen} domesticKrw={l.domesticKrw} domesticLabel={l.domesticLabel} fxJpy={fxJpy} />}
      {l.japan && (
        <p className="mt-1 text-xs text-neutral-500">
          이 도시에서 확인된 가격 {fmtYen(l.japan.priceYen)} · 면세 {fmtKrwShort(l.japan.krw)} ({l.japan.storeName}, {l.japan.observedOn})
        </p>
      )}

      {state.kind === "ask" && (
        <div className="mt-2 rounded-lg bg-amber-50 p-2 text-sm dark:bg-amber-950/40">
          <p>{l.yen == null ? "가격을 못 읽었어요. 가격표 가격을 알려 주세요" : "이 술·가격 맞나요?"}</p>
          {l.yen != null && l.confirmReason && <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">{l.confirmReason}</p>}
          <div className="mt-2 flex gap-1.5">
            {l.yen != null && (
              <button type="button" onClick={() => onState({ kind: "ok" })} className="rounded-md bg-neutral-900 px-3 py-1.5 text-white dark:bg-white dark:text-neutral-900">
                맞아요
              </button>
            )}
            <button type="button" onClick={() => onState({ kind: "edit", raw: l.yen ? String(l.yen) : "" })} className="rounded-md bg-neutral-200 px-3 py-1.5 dark:bg-neutral-800">
              가격 고치기
            </button>
            <button type="button" onClick={() => onState({ kind: "no" })} className="rounded-md bg-neutral-200 px-3 py-1.5 dark:bg-neutral-800">
              이 술 아니에요
            </button>
          </div>
        </div>
      )}
      {state.kind === "edit" && (
        <div className="mt-2 flex items-center gap-2 text-sm">
          <span className="text-neutral-500">세금 포함 ¥</span>
          <input
            inputMode="numeric"
            pattern="[0-9]*"
            autoFocus
            value={state.raw}
            onChange={(e) => onState({ kind: "edit", raw: e.target.value })}
            className="w-28 rounded-md border border-neutral-300 bg-white px-2 py-1.5 dark:border-neutral-700 dark:bg-neutral-950"
          />
        </div>
      )}
      {rejected && (
        <button type="button" onClick={() => onState({ kind: "ask" })} className="mt-1 text-xs underline">
          되돌리기
        </button>
      )}

      {!rejected && state.kind !== "ask" && yen != null && (
        <button
          type="button"
          onClick={() => {
            add({ productId: l.productId, nameKo: l.nameKo, volumeMl: l.volumeMl, yen, taxIncluded: true, taxRefund: true, domesticKrw: l.domesticKrw, domesticLabel: l.domesticLabel, dutyFreeKrw: l.dutyFreeKrw });
            setAdded(true);
          }}
          className="mt-2 rounded-md bg-neutral-100 px-3 py-1.5 text-sm dark:bg-neutral-800"
        >
          {added ? "담았어요 ✓" : "담기"}
        </button>
      )}
    </li>
  );
}
