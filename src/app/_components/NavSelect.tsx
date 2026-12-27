"use client";

// 고르면 그 주소로 가는 드롭다운: 시세(일본 도시·면세점·국내), 정렬, 가격대 (spec §3-0).
// 고른 시세를 기억하는 일은 TabBar가 주소를 보고 한다.
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";

export interface NavOption {
  value: string;
  label: string;
  href: string;
  group?: string;
}

export function NavSelect({ label, value, options, className = "" }: { label: string; value: string; options: NavOption[]; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [shown, setShown] = useOptimistic(value); // 목록이 바뀌는 동안에도 고른 값을 보여 준다
  const groups = [...new Set(options.map((o) => o.group))];
  const list = (g: string | undefined) =>
    options
      .filter((o) => o.group === g)
      .map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ));
  return (
    <span className={`relative inline-flex shrink-0 items-center ${pending ? "opacity-60" : ""} ${className}`}>
      <select
        aria-label={label}
        value={shown}
        onChange={(e) => {
          const next = options.find((o) => o.value === e.target.value);
          if (!next) return;
          start(() => {
            setShown(next.value);
            router.replace(next.href, { scroll: false });
          });
        }}
        className="h-9 appearance-none rounded-lg bg-card pl-3 pr-7 text-sm font-semibold text-ink"
      >
        {groups.map((g) =>
          g ? (
            <optgroup key={g} label={g}>
              {list(g)}
            </optgroup>
          ) : (
            list(g)
          ),
        )}
      </select>
      <svg viewBox="0 0 24 24" className="pointer-events-none absolute right-2 size-4 text-muted" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M6 9l6 6 6-6" />
      </svg>
    </span>
  );
}
