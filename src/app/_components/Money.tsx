"use client";

// 원화·엔화 표기. 고른 통화는 이 기기에 남고, 바꾸면 모든 금액이 바로 바뀐다.
import { useSyncExternalStore } from "react";
import { fmtKrwShort, fmtYen } from "@/web/pricing";

export type Currency = "KRW" | "JPY";
const KEY = "sadodae:currency:v1";
const listeners = new Set<() => void>();
let memory: Currency = "KRW"; // 저장이 막힌 브라우저

function read(): Currency {
  try {
    return localStorage.getItem(KEY) === "JPY" ? "JPY" : "KRW";
  } catch {
    return memory;
  }
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
export function setCurrency(c: Currency) {
  memory = c;
  try {
    localStorage.setItem(KEY, c);
  } catch {}
  listeners.forEach((cb) => cb());
}
export const useCurrency = () => useSyncExternalStore(subscribe, read, () => "KRW" as const);

/** 원래 엔화인 금액은 yen, 원래 원화인 금액(면세점가·차액)은 krw로 준다. 환율로 바꾼 엔화는 100엔 단위의 "약"으로 적는다 */
type Amount = { yen: number; krw?: undefined } | { krw: number; yen?: undefined };

export function moneyText(c: Currency, a: Amount, fxJpy: number): string {
  if (c === "KRW") return fmtKrwShort(a.yen != null ? a.yen * fxJpy : a.krw!);
  if (a.yen != null) return fmtYen(a.yen);
  const yen = a.krw! / fxJpy;
  return `약 ${fmtYen(yen >= 1000 ? Math.round(yen / 100) * 100 : yen)}`;
}

/** 고른 통화로. sub면 고르지 않은 쪽(옆에 작게 적는 값) */
export function Money({ fxJpy, sub = false, ...amount }: Amount & { fxJpy: number; sub?: boolean }) {
  const c = useCurrency();
  return <>{moneyText(sub ? (c === "KRW" ? "JPY" : "KRW") : c, amount as Amount, fxJpy)}</>;
}
