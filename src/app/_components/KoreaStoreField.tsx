"use client";

// 가격을 본 국내 매장 고르기 (spec §8-⑪). 가격 알려주기와 국내 사진 결과가 같이 쓴다.
// 고른 매장은 이 기기에 기억해 같은 매장에서 여러 병을 알려줄 때 다시 고르지 않는다.
import { useEffect, useState } from "react";
import { checkStore, PUBLIC_CHAINS } from "@/korea/stores";

const KEY = "sadodae:kr-store:v1";
const FIELD = "field w-full";
type Shop = { name: string; region: string };
/** 고른 값: "" 아직 · unknown 모름 · other 직접 적기 · 체인 id · shop:<번호> */
export interface StorePick {
  sel: string;
  branch: string;
  name: string;
  region: string;
}
export const EMPTY_STORE: StorePick = { sel: "", branch: "", name: "", region: "" };

export function remembered(): StorePick {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<StorePick> | null;
    const text = (x: unknown) => (typeof x === "string" ? x : "");
    return v ? { sel: text(v.sel), branch: text(v.branch), name: text(v.name), region: text(v.region) } : EMPTY_STORE;
  } catch {
    return EMPTY_STORE;
  }
}

export function remember(p: StorePick) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // 저장이 막힌 브라우저에서는 기억하지 않는다
  }
}

/** 아직 고르지 않았거나 덜 적었으면 undefined, 모름이면 null */
export function toStore(p: StorePick) {
  if (p.sel === "") return undefined;
  if (p.sel === "unknown") return null;
  return checkStore(p.sel === "other" ? { chain: null, name: p.name, region: p.region } : { chain: p.sel, branch: p.branch });
}

export function KoreaStoreField({ pick, onPick }: { pick: StorePick; onPick: (p: StorePick) => void }) {
  const [shops, setShops] = useState<Shop[]>([]);
  useEffect(() => {
    let live = true;
    fetch("/api/price-reports")
      .then((r) => r.json())
      .then((d: { shops?: Shop[] }) => live && setShops(d.shops ?? []))
      .catch(() => {}); // 목록이 없어도 직접 적을 수 있다
    return () => {
      live = false;
    };
  }, []);

  const shopAt = shops.findIndex((s) => pick.sel === "other" && s.name === pick.name && s.region === pick.region);
  return (
    <>
      <select
        aria-label="가격을 본 매장"
        value={shopAt >= 0 ? `shop:${shopAt}` : pick.sel}
        onChange={(e) => {
          const v = e.target.value;
          const shop = v.startsWith("shop:") ? shops[Number(v.slice(5))] : null;
          onPick(shop ? { sel: "other", branch: "", ...shop } : { ...EMPTY_STORE, sel: v });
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
        <input aria-label="지점" value={pick.branch} maxLength={30} onChange={(e) => onPick({ ...pick, branch: e.target.value })} placeholder="지점 (선택, 예: 성수점)" className={FIELD} />
      )}
      {pick.sel === "other" && shopAt < 0 && (
        <div className="flex gap-2">
          <input aria-label="매장 이름" value={pick.name} maxLength={40} onChange={(e) => onPick({ ...pick, name: e.target.value })} placeholder="매장 이름" className={FIELD} />
          <input aria-label="지역" value={pick.region} maxLength={30} onChange={(e) => onPick({ ...pick, region: e.target.value })} placeholder="지역 (예: 서울 마포)" className={FIELD} />
        </div>
      )}
    </>
  );
}
