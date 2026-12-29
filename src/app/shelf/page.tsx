import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { ShelfMode } from "@/shelf/recognize";
import { resolvePlace } from "@/web/place";
import { CITIES, fmtKrwShort, isCity, retailNote } from "@/web/pricing";
import { getListData } from "@/web/queries";
import { loadFailNotice } from "../_components/ui";
import { ReportDrink } from "./ReportDrink";
import { ShelfApp } from "./ShelfApp";

// 4단계: 매대 사진으로 바로 판정 (spec §4). 사진 원본은 저장하지 않는다.
export const metadata: Metadata = { title: "사진으로 확인 · 사도돼 (가제)" };

type Query = { city?: string; mode?: string };

export default function ShelfPage({ searchParams }: { searchParams: Promise<Query> }) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-24">
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted">불러오는 중…</p>}>
        <Body searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Body({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams;
  const place = await resolvePlace(q.city);
  const mode: ShelfMode = q.mode === "shelf" ? "shelf" : "single";
  if (place === "korea") {
    const res = await getListData(place);
    return (
      <>
        <Head title="사진으로 확인" body="국내 매장의 가격표를 찍으면 국내 판매가보다 싼지 바로 알려 드려요." />
        <ShelfApp key="korea" korea initialCity="fukuoka" initialMode={mode}>
          <section className="mt-10">
            <h2 className="text-sm font-bold">사진을 못 찍는 매장이면 본 가격만 적어 주세요</h2>
            {res.ok ? (
              <ReportDrink items={res.data.items.map((i) => ({ id: i.id, name: i.nameKo, ml: i.volumeMl, note: i.retail && `국내 판매가 ${fmtKrwShort(i.retail.krw)}${i.retail.stores ? ` · ${retailNote(i.retail.stores)}` : ""}` }))} />
            ) : (
              loadFailNotice(res.reason)
            )}
          </section>
          <JapanCities />
        </ShelfApp>
      </>
    );
  }
  if (!isCity(place)) {
    return (
      <>
        <Head title="사진 없이 담으세요" body="면세점 술은 가격을 이미 알고 있어서 찍지 않아도 돼요. 목록에서 술을 누르면 달러 가격이 채워져 있어요." />
        <Link href="/?city=dutyfree" className="btn-primary mt-4">
          면세점 목록 보기
        </Link>
        <JapanCities />
      </>
    );
  }
  // Next.js는 탭을 옮겨도 화면 상태를 보존한다. 도시를 바꾸고 돌아오면 이전 도시·매장이 남지 않게 새로 시작한다
  return (
    <>
      <Head title="사진으로 확인" body="찍으면 한국에서 살 때보다 얼마나 싼지 바로 알려 드려요." />
      <ShelfApp key={place} initialCity={place} initialMode={mode} />
    </>
  );
}

function Head({ title, body }: { title: string; body: string }) {
  return (
    <header className="pt-6 pb-1">
      <h1 className="text-[22px] font-extrabold leading-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted">{body}</p>
    </header>
  );
}

function JapanCities() {
  return (
    <section className="mt-10">
      <h2 className="text-sm font-bold">일본 매장에 계신가요? 도시를 고르면 엔화 가격표를 찍을 수 있어요</h2>
      <div className="mt-2 flex gap-2">
        {CITIES.map((c) => (
          <Link key={c.id} href={`/shelf?city=${c.id}`} replace className="btn-outline">
            {c.label}
          </Link>
        ))}
      </div>
    </section>
  );
}
