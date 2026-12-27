"use client";

// 인식 결과: 요약 + 판정 목록. 어떤 술인지 애매한 줄은 후보에서 고르게 하고, 확신이 낮은 줄은 "이 가격 맞나요?"를 묻는다.
// 확인된 가격만 보낸다. 목록에 없는 술은 이름·가격·원화만 보여 주고, 운영자가 확인한 뒤 목록에 올린다.
import { useState } from "react";
import type { ShelfResponse } from "@/app/api/shelf/route";
import { deviceId } from "@/shelf/browserImage";
import { inYenRange, judgeLine, parseYen, summarize, type LineStatus } from "@/shelf/judge";
import type { VerdictLine } from "@/shelf/verdict";
import { checkShelfPrice, fmtKrwShort, fmtPct, fmtYen } from "@/web/pricing";
import { useCart } from "../_components/cart";
import { PriceCompare } from "../_components/PriceCompare";

/** 후보에서 고른 술. null = 이 중에 없음 */
type Pick = string | null;
type LineState = { kind: "ok" } | { kind: "edit"; raw: string } | { kind: "no" } | { kind: "ask" };

const BADGE: Record<LineStatus, { mark: string; text: string; cls: string }> = {
  fair: { mark: "✓", text: "적정가", cls: "rounded-full px-2.5 py-1 text-[13px] font-extrabold bg-warm text-on-warm" },
  normal: { mark: "–", text: "보통", cls: "rounded-full px-2.5 py-1 text-[13px] font-extrabold bg-sand" },
  expensive: { mark: "!", text: "비싼 편", cls: "rounded-full px-2.5 py-1 text-[13px] font-extrabold bg-charcoal text-white" },
  no_domestic: { mark: "", text: "국내 가격 확인 중", cls: "text-muted" },
  choose: { mark: "👉", text: "어떤 술인지 골라 주세요", cls: "font-semibold text-warm-ink" },
  unlisted: { mark: "🆕", text: "아직 목록에 없는 술이에요", cls: "text-muted" },
  no_price: { mark: "❔", text: "가격 못 읽음", cls: "text-muted" },
};

/** 고른 술과 고친 가격으로 다시 판정한다 (적다 만 값은 아직 판정하지 않음) */
function current(l: VerdictLine, s: LineState, pick: Pick | undefined, fxJpy: number): VerdictLine {
  const yen = s.kind === "edit" ? parseYen(s.raw) : l.yen;
  const product = l.product ?? l.choices.find((c) => c.productId === pick) ?? null;
  return { ...l, yen, product, ...judgeLine(yen, product, l.choices.length > 0 && pick === undefined, fxJpy) };
}

const word = (r: number) => (r >= 0 ? `${fmtPct(r)} 저렴` : `${fmtPct(-r)} 비쌈`);

export function ShelfResult({ result, previewUrl, onAgain }: { result: ShelfResponse; previewUrl: string | null; onAgain: () => void }) {
  const [states, setStates] = useState<LineState[]>(() => result.lines.map((l) => (l.needsConfirm ? { kind: "ask" } : { kind: "ok" })));
  const [picks, setPicks] = useState<Record<number, Pick>>({});
  const [sent, setSent] = useState<"idle" | "sending" | "done" | string>("idle");
  const set = (i: number, s: LineState) => setStates((m) => m.map((x, k) => (k === i ? s : x)));
  const pick = (i: number, p: Pick | undefined) =>
    setPicks((m) => {
      const next = { ...m };
      if (p === undefined) delete next[i];
      else next[i] = p;
      return next;
    });

  const now = result.lines.map((l) => current(l, states[l.index]!, picks[l.index], result.fxJpy));
  const toSend = now.flatMap((l) => {
    const s = states[l.index]!;
    if (l.status === "choose" || (s.kind !== "ok" && s.kind !== "edit") || l.yen == null || !inYenRange(l.yen)) return [];
    return [{ index: l.index, productId: l.product?.productId ?? null, yen: l.yen, userEdited: s.kind === "edit" }];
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
  const summary = summarize(now.filter((l) => states[l.index]!.kind !== "no").map((l) => ({ drink: l.product?.productId ?? `?${l.readName}`, status: l.status })));
  return (
    <div className="mt-3">
      <div className="flex gap-3">
        {previewUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- 이 기기에서 만든 blob 주소 (서버에 없음)
          <img src={previewUrl} alt="찍은 사진" className="h-24 w-20 shrink-0 rounded-lg object-cover" />
        )}
        <div className="min-w-0">
          <p className="text-lg font-extrabold leading-snug">{result.mode === "shelf" ? summary : empty ? "위스키·사케·와인을 찾지 못했어요" : "이 술은"}</p>
          {empty && result.photoNote && <p className="mt-1 text-xs text-muted">{result.photoNote}</p>}
          {result.reward && (
            <p className={`mt-1 text-xs ${result.reward.eligible ? "text-accent" : "text-muted"}`}>
              {result.reward.eligible ? "🎟️ " : ""}
              {result.reward.text}
            </p>
          )}
        </div>
      </div>

      {!empty && (
        <ul className="mt-4 flex flex-col gap-2">
          {now.map((l) => (
            <Line key={l.index} line={l} picked={l.index in picks} fxJpy={result.fxJpy} state={states[l.index]!} onState={(s) => set(l.index, s)} onPick={(p) => pick(l.index, p)} />
          ))}
        </ul>
      )}

      {result.canSave && !empty && (
        <div className="mt-4">
          <button
            type="button"
            disabled={toSend.length === 0 || sent === "sending" || sent === "done"}
            onClick={submit}
            className="btn-primary"
          >
            {sent === "done" ? "보냈어요. 고마워요 ✓" : sent === "sending" ? "보내는 중…" : `확인한 가격 ${toSend.length}개 보내기`}
          </button>
          <p className="mt-1 text-center text-xs text-muted">
            {sent !== "idle" && sent !== "sending" && sent !== "done" ? sent : "보낸 가격은 다른 여행자의 매장 가격 비교에 쓰여요. 목록에 없는 술은 확인한 뒤 올려요"}
          </p>
        </div>
      )}

      <button type="button" onClick={onAgain} className="btn-outline mt-4">
        다시 찍기
      </button>
      <p className="mt-3 text-xs text-muted">AI가 읽은 가격이라 틀릴 수 있어요. 사기 전에 매장 가격표를 다시 확인하세요. 사진은 저장하지 않아요.</p>
    </div>
  );
}

interface LineProps {
  line: VerdictLine; // 고른 술·고친 가격이 반영된 줄
  picked: boolean;
  fxJpy: number;
  state: LineState;
  onState: (s: LineState) => void;
  onPick: (p: Pick | undefined) => void;
}

function Line({ line: l, picked, fxJpy, state, onState, onPick }: LineProps) {
  const { add } = useCart();
  const [added, setAdded] = useState(false);
  const b = BADGE[l.status];
  const rejected = state.kind === "no";
  const yen = l.yen;
  const p = l.product;
  const choosing = l.status === "choose";
  const volume = p?.volumeMl ?? l.readVolumeMl;
  const krw = yen != null && !p ? checkShelfPrice(yen, true, null, fxJpy) : null;

  return (
    <li className={`rounded-xl border border-line p-3 ${rejected ? "opacity-40" : ""}`}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[15px] font-bold leading-snug">
          {p?.nameKo ?? l.readName} {volume != null && <span className="text-xs text-muted">{volume}ml</span>}
        </p>
        <p className="shrink-0 text-base font-extrabold tabular-nums">{yen != null ? fmtYen(yen) : "-"}</p>
      </div>
      {!p && l.labelText !== l.readName && <p className="text-xs text-muted">{l.labelText}</p>}
      <p className="mt-1.5 text-sm leading-relaxed">
        <span className={b.cls}>
          {b.mark} {state.kind === "edit" && yen == null ? "가격을 적어 주세요" : b.text}
        </span>
        {p && l.savingsTaxFree != null && l.savingsWithTax != null && (
          <span>
            {" "}
            {p.domesticLabel}보다 면세 시 {word(l.savingsTaxFree)}
            <span className="text-muted"> (면세 없이 {word(l.savingsWithTax)})</span>
          </span>
        )}
      </p>
      {yen != null && p && <PriceCompare yen={yen} domesticKrw={p.domesticKrw} domesticLabel={p.domesticLabel} fxJpy={fxJpy} />}
      {krw && (
        <p className="mt-1 text-sm tabular-nums">
          면세 받으면 {fmtKrwShort(krw.krwTaxFree)} <span className="text-muted">· 세금 포함 {fmtKrwShort(krw.krwWithTax)}</span>
        </p>
      )}
      {choosing && !rejected && (
        <div className="mt-2 flex flex-col gap-1.5 text-sm">
          {l.choices.map((c) => (
            <button key={c.productId} type="button" onClick={() => onPick(c.productId)} className="rounded-lg bg-card px-3 py-2.5 text-left font-semibold">
              {c.nameKo} <span className="text-xs text-muted">{c.volumeMl}ml</span>
            </button>
          ))}
          <button type="button" onClick={() => onPick(null)} className="rounded-md px-3 py-2 text-left text-muted underline">
            이 중에 없어요
          </button>
        </div>
      )}
      {picked && !rejected && (
        <button type="button" onClick={() => (setAdded(false), onPick(undefined))} className="mt-1 text-xs text-muted underline">
          다시 고르기
        </button>
      )}
      {p?.japan && (
        <p className="mt-1 text-xs text-muted">
          이 도시에서 확인된 가격 {fmtYen(p.japan.priceYen)} · 면세 {fmtKrwShort(p.japan.krw)} ({p.japan.storeName}, {p.japan.observedOn})
        </p>
      )}

      {state.kind === "ask" && !choosing && (
        <div className="mt-2 rounded-xl border border-warm-line bg-warm-tint p-3 text-sm">
          <p className="font-bold">{l.yen == null ? "가격을 못 읽었어요. 가격표 가격을 알려 주세요" : "이 술·가격 맞나요?"}</p>
          {l.yen != null && l.confirmReason && <p className="mt-0.5 text-xs text-muted">{l.confirmReason}</p>}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {l.yen != null && (
              <button type="button" onClick={() => onState({ kind: "ok" })} className="btn-small bg-ink text-paper">
                맞아요
              </button>
            )}
            <button type="button" onClick={() => onState({ kind: "edit", raw: l.yen ? String(l.yen) : "" })} className="btn-small border border-outline bg-paper">
              가격 고치기
            </button>
            <button type="button" onClick={() => onState({ kind: "no" })} className="btn-small border border-outline bg-paper">
              이 술 아니에요
            </button>
          </div>
        </div>
      )}
      {state.kind === "edit" && (
        <div className="mt-2 flex items-center gap-2 text-sm">
          <span className="text-muted">세금 포함 ¥</span>
          <input
            inputMode="numeric"
            pattern="[0-9]*"
            autoFocus
            value={state.raw}
            onChange={(e) => onState({ kind: "edit", raw: e.target.value })}
            className="field w-32 font-bold"
          />
        </div>
      )}
      {rejected && (
        <button type="button" onClick={() => onState({ kind: "ask" })} className="mt-1 text-xs underline">
          되돌리기
        </button>
      )}

      {p && !rejected && state.kind !== "ask" && yen != null && (
        <button
          type="button"
          onClick={() => {
            add({ productId: p.productId, nameKo: p.nameKo, volumeMl: p.volumeMl, yen, taxIncluded: true, taxRefund: true, domesticKrw: p.domesticKrw, domesticLabel: p.domesticLabel, dutyFreeKrw: p.dutyFreeKrw });
            setAdded(true);
          }}
          className="btn-small mt-2"
        >
          {added ? "담았어요 ✓" : "담기"}
        </button>
      )}
    </li>
  );
}
