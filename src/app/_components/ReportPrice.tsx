"use client";

// 한국 매장에서 본 가격 알려주기 (spec §8-⑪). 운영자가 확인한 뒤 국내 판매가에 들어간다.
// 고른 매장은 이 기기에 기억해 같은 매장에서 여러 병을 알려줄 때 다시 고르지 않는다.
import { useEffect, useState } from "react";
import { checkStore, PUBLIC_CHAINS } from "@/korea/stores";
import { deviceId } from "@/shelf/browserImage";

const KEY = "sadodae:kr-store:v1";
const FIELD = "w-full rounded-md border border-neutral-300 bg-white px-2 py-2 text-base dark:border-neutral-700 dark:bg-neutral-950";
type Shop = { name: string; region: string };
/** 고른 값: "" 아직 · unknown 모름 · other 직접 적기 · 체인 id · shop:<번호> */
interface Pick {
  sel: string;
  branch: string;
  name: string;
  region: string;
}
const EMPTY: Pick = { sel: "", branch: "", name: "", region: "" };

function remembered(): Pick {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Pick> | null;
    const text = (x: unknown) => (typeof x === "string" ? x : "");
    return v ? { sel: text(v.sel), branch: text(v.branch), name: text(v.name), region: text(v.region) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

function toStore(p: Pick) {
  if (p.sel === "") return undefined;
  if (p.sel === "unknown") return null;
  return checkStore(p.sel === "other" ? { chain: null, name: p.name, region: p.region } : { chain: p.sel, branch: p.branch });
}

export function ReportPrice({ productId, priceKrw }: { productId: string; priceKrw: number }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<Pick>(EMPTY);
  const [shops, setShops] = useState<Shop[]>([]);
  const [promo, setPromo] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "error">("idle");
  const [sentPrice, setSentPrice] = useState<number | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!open) return;
    let live = true;
    fetch("/api/price-reports")
      .then((r) => r.json())
      .then((d: { shops?: Shop[] }) => live && setShops(d.shops ?? []))
      .catch(() => {}); // 목록이 없어도 직접 적을 수 있다
    return () => {
      live = false;
    };
  }, [open]);

  if (sentPrice === priceKrw) {
    return (
      <p className="mt-2 text-center text-xs text-emerald-700 dark:text-emerald-400" role="status">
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
        className="mt-1 w-full py-2 text-sm text-neutral-600 underline dark:text-neutral-400"
      >
        매장에서 본 가격이면 알려주기
      </button>
    );
  }

  const store = toStore(pick);
  const send = async () => {
    if (store === undefined) return;
    setState("sending");
    try {
      localStorage.setItem(KEY, JSON.stringify(pick));
    } catch {
      // 저장이 막힌 브라우저에서는 기억하지 않는다
    }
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

  const shopAt = shops.findIndex((s) => pick.sel === "other" && s.name === pick.name && s.region === pick.region);
  return (
    <div className="mt-3 space-y-2 border-t border-neutral-200 pt-3 text-sm dark:border-neutral-800">
      <select
        aria-label="가격을 본 매장"
        value={shopAt >= 0 ? `shop:${shopAt}` : pick.sel}
        onChange={(e) => {
          const v = e.target.value;
          const shop = v.startsWith("shop:") ? shops[Number(v.slice(5))] : null;
          setPick(shop ? { sel: "other", branch: "", ...shop } : { ...EMPTY, sel: v });
        }}
        className={FIELD}
      >
        <option value="">어느 매장에서 봤나요?</option>
        {PUBLIC_CHAINS.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
        {shops.map((s, i) => (
          <option key={`${s.region}:${s.name}`} value={`shop:${i}`}>
            {s.name} ({s.region})
          </option>
        ))}
        <option value="other">그 밖의 매장 (직접 적기)</option>
        <option value="unknown">모름</option>
      </select>
      {PUBLIC_CHAINS.some((c) => c.id === pick.sel) && (
        <input aria-label="지점" value={pick.branch} maxLength={30} onChange={(e) => setPick({ ...pick, branch: e.target.value })} placeholder="지점 (선택, 예: 성수점)" className={FIELD} />
      )}
      {pick.sel === "other" && shopAt < 0 && (
        <div className="flex gap-2">
          <input aria-label="매장 이름" value={pick.name} maxLength={40} onChange={(e) => setPick({ ...pick, name: e.target.value })} placeholder="매장 이름" className={FIELD} />
          <input aria-label="지역" value={pick.region} maxLength={30} onChange={(e) => setPick({ ...pick, region: e.target.value })} placeholder="지역 (예: 서울 마포)" className={FIELD} />
        </div>
      )}
      <label className="flex items-center gap-2 py-1">
        <input type="checkbox" checked={promo} onChange={(e) => setPromo(e.target.checked)} className="size-4" />
        행사·할인 가격이에요
      </label>
      <button
        type="button"
        disabled={store === undefined || state === "sending"}
        onClick={send}
        className="w-full rounded-md border border-neutral-900 py-2 font-medium disabled:opacity-40 dark:border-white"
      >
        {state === "sending" ? "보내는 중…" : `${priceKrw.toLocaleString("ko-KR")}원으로 알려주기`}
      </button>
      {state === "error" && (
        <p role="alert" className="text-xs text-red-600">
          {message}
        </p>
      )}
    </div>
  );
}
