"use client";

// 국내 매장 사진의 결과: 읽은 원화 가격을 국내 판매가와 견준다. 면세점가·일본 면세가는 참고로만 (spec §8-⑪).
// 보낸 가격은 운영자가 확인한 뒤 국내 판매가에 들어간다.
import { useState } from "react";
import type { WonResponse } from "@/app/api/shelf/route";
import { deviceId } from "@/shelf/browserImage";
import { farReason, inWonRange, parseWon, wonStatus, type WonLine, type WonStatus } from "@/shelf/won";
import { fmtKrw, fmtKrwShort, fmtPct } from "@/web/pricing";
import { monthDay } from "@/web/picks";
import { useCart } from "../_components/cart";
import { KoreaStoreField, remember, remembered, toStore, type StorePick } from "../_components/KoreaStoreField";

/** 후보에서 고른 술. null = 이 중에 없음 */
type Picked = string | null;
type State = { kind: "ok" } | { kind: "ask" } | { kind: "no" } | { kind: "edit"; raw: string };
type Now = WonLine & { status: WonStatus; vsRetail: number | null };

function current(l: WonLine, s: State, picked: Picked | undefined): Now {
  const krw = s.kind === "edit" ? parseWon(s.raw) : l.krw;
  const product = l.product ?? l.choices.find((c) => c.productId === picked) ?? null;
  const regularKrw = l.regularKrw != null && krw != null && l.regularKrw > krw ? l.regularKrw : null;
  return { ...l, krw, regularKrw, product, confirmReason: farReason(krw, product) ?? l.confirmReason, ...wonStatus(krw, product, l.choices.length > 0 && picked === undefined) };
}

function headline(now: Now[]): string {
  const n = (s: WonStatus) => now.filter((l) => l.status === s).length;
  const parts = ([["국내 판매가보다 싼 술", "cheaper"], ["비슷한 술", "same"], ["비싼 술", "dearer"], ["골라 주세요", "choose"]] as const).filter(([, s]) => n(s) > 0).map(([t, s]) => `${t} ${n(s)}병`);
  return parts.join(" · ") || `가격 ${now.filter((l) => l.krw != null).length}개를 읽었어요`;
}

export function KoreaResult({ result, previewUrl, onAgain }: { result: WonResponse; previewUrl: string | null; onAgain: () => void }) {
  const [states, setStates] = useState<State[]>(() => result.won.map((l) => ({ kind: l.confirmReason ? "ask" : "ok" })));
  const [picks, setPicks] = useState<Record<number, Picked | undefined>>({});
  const [store, setStore] = useState<StorePick>(remembered);
  const [sent, setSent] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const now = result.won.map((l) => current(l, states[l.index]!, picks[l.index]));
  const lines = now.flatMap((l) => {
    const s = states[l.index]!;
    if (l.status === "choose" || (s.kind !== "ok" && s.kind !== "edit") || l.krw == null || !inWonRange(l.krw)) return [];
    return [{ index: l.index, productId: l.product?.productId ?? null, krw: l.krw, userEdited: s.kind === "edit" }];
  });
  /** 술을 고르면 그 술의 가격과 견줘 다시 물을지 정한다. 이미 고쳤거나 뺀 줄은 그대로 둔다 */
  const pick = (l: WonLine, p: Picked | undefined) => {
    setPicks((m) => ({ ...m, [l.index]: p }));
    if (p === undefined) return;
    const ask = farReason(l.krw, l.choices.find((c) => c.productId === p) ?? null) ?? l.confirmReason;
    setStates((m) => m.map((s, i) => (i === l.index && (s.kind === "ok" || s.kind === "ask") ? { kind: ask ? "ask" : "ok" } : s)));
  };
  const place = toStore(store);
  const empty = now.length === 0;

  const submit = async () => {
    if (place === undefined) return;
    setSent("sending");
    remember(store);
    const res = await fetch("/api/shelf/confirm-korea", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ submissionId: result.submissionId, deviceId: deviceId(), store: place, lines }),
    }).catch(() => null);
    const j = (await res?.json().catch(() => null)) as { error?: string } | null;
    setMessage(j?.error ?? "보내지 못했어요. 잠시 뒤 다시 해 주세요");
    setSent(res?.ok ? "done" : "error");
  };

  return (
    <div className="mt-3">
      <div className="flex gap-3">
        {previewUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- 이 기기에서 만든 blob 주소 (서버에 없음)
          <img src={previewUrl} alt="찍은 사진" className="h-24 w-20 shrink-0 rounded-lg object-cover" />
        )}
        <div className="min-w-0">
          <p className="text-lg font-extrabold leading-snug">{empty ? "위스키·사케·와인을 찾지 못했어요" : result.mode === "single" && now.length === 1 ? "이 술은" : headline(now.filter((l) => states[l.index]!.kind !== "no"))}</p>
          {empty && result.photoNote && <p className="mt-1 text-xs text-muted">{result.photoNote}</p>}
        </div>
      </div>

      <ul className="mt-4 flex flex-col gap-2">
        {now.map((l) => (
          <Line
            key={l.index}
            line={l}
            state={states[l.index]!}
            picked={picks[l.index] !== undefined}
            onState={(s) => setStates((m) => m.map((x, i) => (i === l.index ? s : x)))}
            onPick={(p) => pick(result.won[l.index]!, p)}
          />
        ))}
      </ul>

      {result.canSave && !empty && (
        <section className="mt-5 space-y-2 rounded-xl bg-card p-4 text-sm">
          {sent === "done" ? (
            <p role="status" className="text-center font-bold">
              고마워요! 확인한 뒤 국내 판매가에 반영할게요
            </p>
          ) : (
            <>
              <h2 className="font-bold">이 가격을 알려 주세요</h2>
              <KoreaStoreField pick={store} onPick={setStore} />
              <button type="button" disabled={lines.length === 0 || place === undefined || sent === "sending"} onClick={submit} className="btn-primary">
                {sent === "sending" ? "보내는 중…" : `확인한 가격 ${lines.length}개 보내기`}
              </button>
              <p className="text-center text-xs text-muted">매장 이름은 화면에 나오지 않아요. 확인한 뒤 국내 판매가에 반영해요</p>
              {sent === "error" && (
                <p role="alert" className="text-center text-xs text-danger">
                  {message}
                </p>
              )}
            </>
          )}
        </section>
      )}

      <button type="button" onClick={onAgain} className="btn-outline mt-4">
        다시 찍기
      </button>
      <p className="mt-3 text-xs text-muted">AI가 읽은 가격이라 틀릴 수 있어요. 사기 전에 매장 가격표를 다시 확인하세요. 사진은 저장하지 않아요.</p>
    </div>
  );
}

function verdict(l: Now): { text: string; cls: string } {
  switch (l.status) {
    case "cheaper":
      return { text: `국내 판매가보다 ${fmtPct(l.vsRetail!)} 저렴`, cls: "font-bold text-accent" };
    case "same":
      return { text: "국내 판매가와 비슷해요", cls: "font-semibold" };
    case "dearer":
      return { text: `국내 판매가보다 ${fmtPct(-l.vsRetail!)} 비쌈`, cls: "font-semibold" };
    case "no_retail":
      return { text: "국내 판매가는 아직 모으는 중이에요", cls: "text-muted" };
    case "no_price":
      return { text: "가격을 못 읽었어요", cls: "text-muted" };
    case "choose":
      return { text: "어떤 술인지 골라 주세요", cls: "font-semibold text-warm-ink" };
    case "unlisted":
      return { text: "아직 목록에 없는 술이에요", cls: "text-muted" };
  }
}

function Line({ line: l, state, picked, onState, onPick }: { line: Now; state: State; picked: boolean; onState: (s: State) => void; onPick: (p: Picked | undefined) => void }) {
  const { add } = useCart();
  const [added, setAdded] = useState(false);
  const p = l.product;
  const ml = p?.volumeMl ?? l.readVolumeMl;
  const off = state.kind === "no";
  const v = verdict(l);
  const refs = p
    ? [
        p.retailKrw != null && `국내 판매가 ${fmtKrwShort(p.retailKrw)}${p.retailStores > 0 ? ` (매장 ${p.retailStores}곳)` : ""}`,
        p.dutyFreeKrw != null && `면세점가 ${fmtKrwShort(p.dutyFreeKrw)}`,
        p.japanKrw != null && `일본 면세가 ${fmtKrwShort(p.japanKrw)}`,
      ].filter(Boolean)
    : [];
  return (
    <li className={`rounded-xl border border-line p-3 ${off ? "opacity-40" : ""}`}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[15px] font-bold leading-snug">
          {p?.nameKo ?? l.readName} {ml != null && <span className="text-xs text-muted">{ml}ml</span>}
        </p>
        <p className="shrink-0 text-base font-extrabold tabular-nums">{l.krw != null ? fmtKrw(l.krw) : "-"}</p>
      </div>
      {l.promo && l.krw != null && (
        <p className="text-right text-xs text-muted">
          행사가{l.regularKrw != null && ` · 정상가 ${fmtKrw(l.regularKrw)}`}
          {l.promoUntil && ` · ${monthDay(l.promoUntil)}까지`}
        </p>
      )}
      {!p && l.labelText !== l.readName && <p className="text-xs text-muted">{l.labelText}</p>}
      <p className={`mt-1 text-sm ${v.cls}`}>{state.kind === "edit" && l.krw == null ? "가격을 적어 주세요" : v.text}</p>
      {refs.length > 0 && <p className="mt-0.5 text-xs text-muted">{refs.join(" · ")}</p>}

      {l.status === "choose" && !off && (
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
      {state.kind === "ask" && l.status !== "choose" && (
        <div className="mt-2 rounded-xl border border-warm-line bg-warm-tint p-3 text-sm">
          <p className="font-bold">{l.krw == null ? "가격표의 가격을 알려 주세요" : "이 술·가격 맞나요?"}</p>
          {l.krw != null && l.confirmReason && <p className="mt-0.5 text-xs text-muted">{l.confirmReason}</p>}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {l.krw != null && (
              <button type="button" onClick={() => onState({ kind: "ok" })} className="btn-small bg-ink text-paper">
                맞아요
              </button>
            )}
            <button type="button" onClick={() => onState({ kind: "edit", raw: l.krw ? String(l.krw) : "" })} className="btn-small border border-outline bg-paper">
              가격 고치기
            </button>
            <button type="button" onClick={() => onState({ kind: "no" })} className="btn-small border border-outline bg-paper">
              이 술 아니에요
            </button>
          </div>
        </div>
      )}
      {state.kind === "edit" && (
        <label className="mt-2 flex items-center gap-2 text-sm">
          <span className="text-muted">₩</span>
          <input inputMode="numeric" autoFocus aria-label="고친 가격 (원)" value={state.raw} onChange={(e) => onState({ kind: "edit", raw: e.target.value })} className="field w-36 font-bold" />
        </label>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        {p && !off && state.kind !== "ask" && l.krw != null && (
          <button
            type="button"
            onClick={() => {
              add({ productId: p.productId, nameKo: p.nameKo, volumeMl: p.volumeMl, yen: 0, won: l.krw!, taxIncluded: true, taxRefund: true, domesticKrw: p.retailKrw, dutyFreeKrw: p.dutyFreeKrw, japanKrw: p.japanKrw });
              setAdded(true);
            }}
            className="btn-small text-ink"
          >
            {added ? "담았어요 ✓" : "담기"}
          </button>
        )}
        {picked && !off && (
          <button type="button" onClick={() => (setAdded(false), onPick(undefined))} className="py-2 underline">
            다시 고르기
          </button>
        )}
        {state.kind === "ok" && l.status !== "choose" && (
          <button type="button" onClick={() => onState({ kind: "edit", raw: l.krw ? String(l.krw) : "" })} className="py-2 underline">
            가격 고치기
          </button>
        )}
        {off && (
          <button type="button" onClick={() => onState({ kind: "ask" })} className="py-2 underline">
            되돌리기
          </button>
        )}
      </div>
    </li>
  );
}
