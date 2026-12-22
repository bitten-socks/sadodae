"use client";

// 화면 아래 탭: 목록 · 추천 · 사진 · 담기 (spec §3-0). 고른 장소는 탭을 옮겨도, 다시 열어도 유지한다.
// 한국에서 살 때는 일본 전용인 추천·담기를 숨긴다.
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useSyncExternalStore } from "react";
import { isPlace, PLACE_COOKIE, type Place } from "@/web/pricing";
import { useCart } from "./cart";

const TABS = [
  { href: "/", label: "목록", icon: "M4 6h16M4 12h16M4 18h16" },
  { href: "/deals", japanOnly: true, label: "추천", icon: "M12 4l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z" },
  { href: "/shelf", label: "사진", icon: "M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z" },
  { href: "/cart", japanOnly: true, label: "담기", icon: "M5 8h14l-1 12H6zM9 8V6a3 3 0 016 0v2" },
];

function savedPlace(): Place | null {
  const v = document.cookie.match(new RegExp(`(?:^|; )${PLACE_COOKIE}=([a-z]+)`))?.[1];
  return isPlace(v) ? v : null;
}
const subscribeNothing = () => () => {}; // 화면을 옮길 때마다 다시 읽으므로 따로 알릴 필요가 없다

export function TabBar() {
  return (
    <Suspense fallback={<Bar path="" place={null} />}>
      <ActiveBar />
    </Suspense>
  );
}

function ActiveBar() {
  const path = usePathname();
  const param = useSearchParams().get("city");
  const saved = useSyncExternalStore(subscribeNothing, savedPlace, () => null);
  const fromUrl = isPlace(param) ? param : null;
  useEffect(() => {
    if (fromUrl) document.cookie = `${PLACE_COOKIE}=${fromUrl}; path=/; max-age=31536000; samesite=lax`;
  }, [fromUrl]);
  return <Bar path={path} place={fromUrl ?? saved} />;
}

function Bar({ path, place }: { path: string; place: Place | null }) {
  const { lines, ready } = useCart();
  const count = ready ? lines.length : 0;
  return (
    <nav
      aria-label="주요 화면"
      className="fixed inset-x-0 bottom-0 z-30 mx-auto flex h-14 w-full max-w-md border-t border-neutral-200 bg-background dark:border-neutral-800"
    >
      {TABS.filter((t) => place !== "korea" || !t.japanOnly).map((t) => {
        const active = path === t.href;
        return (
          <Link
            key={t.href}
            href={place ? `${t.href}?city=${place}` : t.href}
            aria-current={active ? "page" : undefined}
            className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${active ? "font-semibold" : "text-neutral-500"}`}
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={active ? 2.2 : 1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={t.icon} />
            </svg>
            {t.label}
            {t.href === "/cart" && count > 0 && (
              <span className="absolute left-1/2 top-1 ml-2 min-w-4 rounded-full bg-emerald-700 px-1 text-center text-[10px] font-semibold leading-4 text-white">
                {count}
                <span className="sr-only">병</span>
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
