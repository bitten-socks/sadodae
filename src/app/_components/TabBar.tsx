"use client";

// 화면 아래 탭: 목록 · 추천 · 사진 · 담기 (spec §3-0). 고른 도시는 탭을 옮겨도 유지한다.
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useCart } from "./cart";

const TABS = [
  { href: "/", label: "목록", icon: "M4 6h16M4 12h16M4 18h16" },
  { href: "/deals", label: "추천", icon: "M12 4l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z" },
  { href: "/shelf", label: "사진", icon: "M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z" },
  { href: "/cart", label: "담기", icon: "M5 8h14l-1 12H6zM9 8V6a3 3 0 016 0v2" },
];

export function TabBar() {
  return (
    <Suspense fallback={<Bar path="" city={null} />}>
      <ActiveBar />
    </Suspense>
  );
}

function ActiveBar() {
  return <Bar path={usePathname()} city={useSearchParams().get("city")} />;
}

function Bar({ path, city }: { path: string; city: string | null }) {
  const { lines, ready } = useCart();
  const count = ready ? lines.length : 0;
  return (
    <nav
      aria-label="주요 화면"
      className="fixed inset-x-0 bottom-0 z-30 mx-auto flex h-14 w-full max-w-md border-t border-neutral-200 bg-background dark:border-neutral-800"
    >
      {TABS.map((t) => {
        const active = path === t.href;
        return (
          <Link
            key={t.href}
            href={city ? `${t.href}?city=${encodeURIComponent(city)}` : t.href}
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
