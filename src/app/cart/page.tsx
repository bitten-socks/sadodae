import type { Metadata } from "next";
import { Suspense } from "react";
import { resolvePlace } from "@/web/place";
import { isCity } from "@/web/pricing";
import { getLatestFx, getStorePrices } from "@/web/queries";
import { loadFailNotice, Notice } from "../_components/ui";
import { CartView } from "./CartView";

export const metadata: Metadata = { title: "담기 · 사도돼" };

type Query = { city?: string };

export default function CartPage({ searchParams }: { searchParams: Promise<Query> }) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-24">
      <header className="pt-6">
        <h1 className="text-[22px] font-extrabold leading-tight">담기</h1>
      </header>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted">불러오는 중…</p>}>
        <CartBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function CartBody({ searchParams }: { searchParams: Promise<Query> }) {
  const place = await resolvePlace((await searchParams).city);
  const [res, stores] = await Promise.all([getLatestFx(), getStorePrices()]);
  if (!res.ok) return loadFailNotice(res.reason);
  if (!res.data) return <Notice title="아직 환율이 없어요" body="매일 새벽 3시에 환율을 받아 와요." />;
  const city = isCity(place) ? place : "fukuoka"; // 한국 가격을 보던 중이면 후쿠오카부터
  // 매장 가격을 못 읽어도 담은 술은 보여 준다
  return <CartView key={place} {...res.data} prices={stores.ok ? stores.data : []} initialCity={city} place={place} />;
}
