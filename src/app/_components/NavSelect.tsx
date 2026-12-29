"use client";

// 고르면 그 주소로 가는 드롭다운: 사는 곳, 표시할 가격, 정렬, 가격대 (spec §3-0).
// 고른 곳을 기억하는 일은 TabBar가 주소를 보고 한다.
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";

export interface NavOption {
  value: string;
  label: string;
  href: string;
  group?: string;
}

export function NavSelect({ label, value, options, pin = false, className = "" }: { label: string; value: string; options: NavOption[]; pin?: boolean; className?: string }) {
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
      {pin && (
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-2 size-4 text-accent" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 21c4.5-4.6 7-8.2 7-11a7 7 0 10-14 0c0 2.8 2.5 6.4 7 11zM12 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z" />
        </svg>
      )}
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
        className={`h-9 appearance-none rounded-lg bg-card pr-7 text-sm font-semibold text-ink ${pin ? "pl-7" : "pl-3"}`}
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
