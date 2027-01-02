"use client";

// 화면 아래 탭: 사진 확인 → 추천 → 지역 술 → 담기 (docs/spec-travel.md §3)
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { useCart } from "./cart";

const TABS = [
  { href: "/", label: "사진 확인", icon: "M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z" },
  { href: "/picks", label: "추천", icon: "M12 4l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z" },
  { href: "/local", label: "지역 술", icon: "M12 21c4-4.5 6.5-7.8 6.5-11a6.5 6.5 0 10-13 0c0 3.2 2.5 6.5 6.5 11zM12 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z" },
  { href: "/cart", label: "담기", icon: "M5 8h14l-1 12H6zM9 8V6a3 3 0 016 0v2" },
];

export function TabBar() {
  return (
    <Suspense fallback={<Bar path="" />}>
      <ActiveBar />
    </Suspense>
  );
}

function ActiveBar() {
  return <Bar path={usePathname()} />;
}

function Bar({ path }: { path: string }) {
  const { lines, ready } = useCart();
  const count = ready ? lines.length : 0;
  return (
    <nav aria-label="주요 화면" className="fixed inset-x-0 bottom-0 z-30 mx-auto flex h-16 w-full max-w-md border-t border-line bg-paper">
      {TABS.map((t) => {
        const active = path === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${active ? "font-bold" : "font-medium text-muted"}`}
          >
            {/* 위쪽 탭의 밑줄과 같은 표시 */}
            {active && <span className="absolute -top-px h-[3px] w-10 bg-amber" aria-hidden />}
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={active ? 2.2 : 1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={t.icon} />
            </svg>
            {t.label}
            {t.href === "/cart" && count > 0 && (
              <span className="absolute left-1/2 top-1 ml-2 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] font-semibold leading-4 text-paper">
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
