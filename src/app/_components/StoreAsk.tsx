"use client";

// "어느 매장이에요?" 안 눌러도 결과는 다 보인다. 누르면 사진에서 읽은 가격이 어느 매장 것인지 알 수 있다.
import { useState } from "react";
import type { City } from "@/market/city";
import type { UserLine } from "@/market/review";
import { deviceId } from "@/shelf/browserImage";

export interface StoreOption {
  id: number;
  name: string;
}

export function StoreAsk({ submissionId, city, stores, lines }: { submissionId: string; city: City; stores: StoreOption[]; lines: () => UserLine[] }) {
  const [state, setState] = useState<"ask" | "busy" | "done">("ask");
  const [other, setTyping] = useState(false);
  const typing = other || stores.length === 0;
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const send = async (store: { storeId: number } | { storeName: string }) => {
    setState("busy");
    setError(null);
    try {
      const res = await fetch("/api/shelf/store", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ submissionId, deviceId: deviceId(), city, lines: lines(), ...store }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error);
      setState("done");
    } catch (e) {
      setError((e instanceof Error && e.message) || "보내지 못했어요. 다시 눌러 주세요");
      setState("ask");
    }
  };

  if (state === "done") return <p className="mt-4 rounded-xl bg-card px-4 py-3 text-sm" role="status">고마워요. 확인한 뒤 시세에 반영할게요.</p>;
  return (
    <section className="mt-4 rounded-xl bg-card p-4">
      <h2 className="font-bold">어느 매장이에요?</h2>
      <p className="mt-0.5 text-xs text-muted">알려 주시면 이 가격이 시세에 더해져 다음 여행자에게 도움이 돼요.</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {stores.map((s) => (
          <button key={s.id} type="button" disabled={state === "busy"} onClick={() => send({ storeId: s.id })} className="rounded-full border border-outline bg-paper px-3 py-2 text-[13px] font-semibold">
            {s.name}
          </button>
        ))}
        {!typing && (
          <button type="button" onClick={() => setTyping(true)} className="rounded-full border border-outline bg-paper px-3 py-2 text-[13px] font-semibold">
            다른 매장
          </button>
        )}
      </div>
      {typing && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim().length >= 2) send({ storeName: name });
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="off" aria-label="매장 이름" placeholder="매장 이름과 지점" className="field min-w-0 flex-1" />
          <button type="submit" disabled={state === "busy" || name.trim().length < 2} className="btn-primary w-auto shrink-0">
            보내기
          </button>
        </form>
      )}
      {error && (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
