import type { Metadata } from "next";
import { Suspense } from "react";
import type { ShelfMode } from "@/shelf/recognize";
import { resolvePlace } from "@/web/place";
import { isCity } from "@/web/pricing";
import { Notice } from "../_components/ui";
import { ShelfApp } from "./ShelfApp";

// 4단계: 매대 사진으로 바로 판정 (spec §4). 사진 원본은 저장하지 않는다.
export const metadata: Metadata = { title: "사진으로 확인 · 사도돼 (가제)" };

type Query = { city?: string; mode?: string };

export default function ShelfPage({ searchParams }: { searchParams: Promise<Query> }) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-24">
      <header className="pt-6 pb-1">
        <h1 className="text-xl font-bold">사진으로 확인</h1>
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
  const { place } = await resolvePlace(q.city);
  // 한국 가격표(원) 인식은 4.6단계. 지금 찍으면 원을 엔으로 읽을 수 있어 막는다
  if (!isCity(place)) {
    return <Notice title="한국 가격표 사진은 준비 중이에요" body="목록에서 술을 찾아 가격을 적으면 바로 비교해 드려요. 일본에 계시면 목록 오른쪽 위에서 도시를 골라 주세요." />;
  }
  const mode: ShelfMode = q.mode === "shelf" ? "shelf" : "single";
  // Next.js는 탭을 옮겨도 화면 상태를 보존한다. 도시를 바꾸고 돌아오면 이전 도시·매장이 남지 않게 새로 시작한다
  return <ShelfApp key={place} initialCity={place} initialMode={mode} />;
}
