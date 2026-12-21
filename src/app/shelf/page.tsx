import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { ShelfMode } from "@/shelf/recognize";
import type { City } from "@/shelf/reward";
import { ShelfApp } from "./ShelfApp";

// 4단계: 매대 사진으로 바로 판정 (spec §4). 사진 원본은 저장하지 않는다.
export const metadata: Metadata = { title: "사진으로 확인 · 사도돼 (가제)" };

type Query = { city?: string; mode?: string };

export default function ShelfPage({ searchParams }: { searchParams: Promise<Query> }) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-24">
      <header className="pt-6 pb-1">
        <Link href="/" className="text-xs text-neutral-500">
          ‹ 국내 가격표
        </Link>
        <h1 className="mt-1 text-xl font-bold">사진으로 확인</h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">찍으면 국내보다 얼마나 싼지 바로 알려 드려요.</p>
      </header>
      <Suspense fallback={<p className="py-10 text-center text-sm text-neutral-500">불러오는 중…</p>}>
        <Body searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Body({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams;
  const city: City = q.city === "osaka" || q.city === "tokyo" ? q.city : "fukuoka";
  const mode: ShelfMode = q.mode === "shelf" ? "shelf" : "single";
  return <ShelfApp initialCity={city} initialMode={mode} />;
}
