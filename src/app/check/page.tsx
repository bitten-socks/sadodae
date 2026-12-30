import type { Metadata } from "next";
import { Suspense } from "react";
import { getMarket } from "@/market/queries";
import { CartBar } from "../_components/CartBar";
import { loadFailNotice } from "../_components/ui";
import { CheckApp } from "./CheckApp";

export const metadata: Metadata = { title: "가격 확인 · 사도돼" };

export default function CheckPage() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-32">
      <header className="pt-6">
        <h1 className="text-[22px] font-extrabold leading-tight">이 가격이면 사도 돼?</h1>
        <p className="mt-1 text-sm text-muted">매대에서 본 가격을 오사카 매장 시세와 비교해 드려요.</p>
      </header>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted">불러오는 중…</p>}>
        <Body />
      </Suspense>
    </main>
  );
}

async function Body() {
  const res = await getMarket();
  if (!res.ok) return loadFailNotice(res.reason);
  const { items, fxJpy, fxUsd } = res.data;
  return (
    <>
      <CheckApp
        fxJpy={fxJpy}
        items={items
          .map((i) => ({ id: i.id, nameKo: i.nameKo, nameJa: i.nameJa, volumeMl: i.volumeMl, market: i.market, dutyFreeKrw: i.dutyFree?.krw ?? null }))
          .sort((a, b) => a.nameKo.localeCompare(b.nameKo, "ko", { numeric: true }))}
      />
      <CartBar fxJpy={fxJpy} fxUsd={fxUsd} />
    </>
  );
}
