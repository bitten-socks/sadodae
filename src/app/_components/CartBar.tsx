"use client";

// 아래 탭 바로 위에 고정: 담은 병 수와 면세 한도(2L·$400) 요약. 누르면 담기 화면.
import Link from "next/link";
import { LIQUOR_ALLOWANCE, summarizeCart } from "@/web/dutyFree";
import { fmtUsd } from "@/web/pricing";
import { useCart } from "./cart";

export function CartBar({ fxJpy, fxUsd }: { fxJpy: number; fxUsd: number }) {
  const { lines, ready } = useCart();
  if (!ready || lines.length === 0) return null;
  const s = summarizeCart(lines, fxJpy, fxUsd);
  return (
    <Link
      href="/cart"
      className={`fixed inset-x-0 bottom-14 z-20 mx-auto flex h-10 w-full max-w-md items-center justify-between gap-3 px-4 text-sm text-white shadow-lg ${
        s.over ? "bg-red-600" : "bg-neutral-900 dark:bg-neutral-800"
      }`}
    >
      <span className="font-semibold">담은 술 {s.count}병</span>
      <span className="tabular-nums">
        {(s.volumeMl / 1000).toFixed(2)}L / {LIQUOR_ALLOWANCE.volumeMl / 1000}L · {fmtUsd(Math.round(s.paidUsd))} / $
        {LIQUOR_ALLOWANCE.usd}
        {s.over ? " · 한도 넘음" : ""}
      </span>
      <span aria-hidden>›</span>
    </Link>
  );
}
