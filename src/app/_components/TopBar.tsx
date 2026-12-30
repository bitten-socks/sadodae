"use client";

// 위쪽 띠: 로고, 지역, 원화·엔화
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSyncExternalStore, useTransition } from "react";
import { CITIES, CITY_COOKIE, DEFAULT_CITY, isCity, type City } from "@/market/city";
import { Logo } from "./Logo";
import { setCurrency, useCurrency } from "./Money";

const listeners = new Set<() => void>();
const readCity = (): City => {
  const v = document.cookie.match(new RegExp(`(?:^|; )${CITY_COOKIE}=([^;]*)`))?.[1];
  return isCity(v) ? v : DEFAULT_CITY;
};
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};

function saveCity(city: City) {
  document.cookie = `${CITY_COOKIE}=${city}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  listeners.forEach((cb) => cb());
}

export function TopBar() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const city = useSyncExternalStore(subscribe, readCity, () => DEFAULT_CITY);
  const currency = useCurrency();
  return (
    <div className="mx-auto flex h-12 w-full max-w-md items-center gap-2 bg-amber px-4 text-on-amber">
      <Link href="/" aria-label="사도돼 첫 화면으로" className="mr-auto">
        <Logo />
      </Link>
      <span className={`relative inline-flex items-center ${pending ? "opacity-60" : ""}`}>
        <select
          aria-label="지역"
          value={city}
          onChange={(e) => {
            if (!isCity(e.target.value)) return;
            saveCity(e.target.value);
            start(() => router.refresh());
          }}
          className="h-9 appearance-none rounded-lg bg-paper pl-3 pr-7 text-sm font-semibold text-ink"
        >
          {CITIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute right-2 size-4 text-muted" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </span>
      <div role="group" aria-label="금액 표기" className="flex h-9 overflow-hidden rounded-lg bg-paper text-sm font-bold text-ink">
        {(
          [
            ["KRW", "₩", "원화"],
            ["JPY", "¥", "엔화"],
          ] as const
        ).map(([id, sign, name]) => (
          <button key={id} type="button" aria-label={`${name}로 보기`} aria-pressed={currency === id} onClick={() => setCurrency(id)} className={`w-9 ${currency === id ? "bg-ink text-paper" : "text-muted"}`}>
            {sign}
          </button>
        ))}
      </div>
    </div>
  );
}
