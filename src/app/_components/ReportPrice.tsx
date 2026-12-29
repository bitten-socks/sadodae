"use client";

// 한국 매장에서 본 가격 알려주기 (spec §8-⑪). 운영자가 확인한 뒤 국내 판매가에 들어간다.
import { useState } from "react";
import { deviceId } from "@/shelf/browserImage";
import { EMPTY_STORE, KoreaStoreField, remember, remembered, toStore, type StorePick } from "./KoreaStoreField";

/** startOpen은 누른 뒤에만 그리는 화면에서 쓴다 (이 기기에 기억한 매장을 바로 읽는다) */
export function ReportPrice({ productId, priceKrw, startOpen = false }: { productId: string; priceKrw: number; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [pick, setPick] = useState<StorePick>(() => (startOpen ? remembered() : EMPTY_STORE));
  const [promo, setPromo] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "error">("idle");
  const [sentPrice, setSentPrice] = useState<number | null>(null);
  const [message, setMessage] = useState("");

  if (sentPrice === priceKrw) {
    return (
      <p className="mt-2 text-center text-xs text-accent" role="status">
        고마워요! 확인한 뒤 국내 판매가에 반영할게요
      </p>
    );
  }
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setPick(remembered());
          setOpen(true);
        }}
        className="mt-1 w-full py-2 text-sm text-muted underline"
      >
        매장에서 본 가격이면 알려주기
      </button>
    );
  }

  const store = toStore(pick);
  const send = async () => {
    if (store === undefined) return;
    setState("sending");
    remember(pick);
    try {
      const res = await fetch("/api/price-reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ productId, priceKrw, promo, store, deviceId: deviceId() }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error);
      setSentPrice(priceKrw);
      setPromo(false);
      setState("idle");
    } catch (e) {
      setMessage((e instanceof Error && e.message) || "보내지 못했어요. 잠시 뒤 다시 해 주세요");
      setState("error");
    }
  };

  return (
    <div className="mt-3 space-y-2 border-t border-outline pt-3 text-sm">
      <KoreaStoreField pick={pick} onPick={setPick} />
      <label className="flex items-center gap-2 py-1">
        <input type="checkbox" checked={promo} onChange={(e) => setPromo(e.target.checked)} className="size-4" />
        행사·할인 가격이에요
      </label>
      <button
        type="button"
        disabled={store === undefined || state === "sending"}
        onClick={send}
        className="btn-outline"
      >
        {state === "sending" ? "보내는 중…" : `${priceKrw.toLocaleString("ko-KR")}원으로 알려주기`}
      </button>
      {state === "error" && (
        <p role="alert" className="text-xs text-danger">
          {message}
        </p>
      )}
    </div>
  );
}
