import type { Metadata } from "next";
import { Suspense } from "react";
import { currentCity } from "@/market/currentCity";
import { getMarket } from "@/market/queries";
import { loadFailNotice } from "../_components/ui";
import { CartView } from "./CartView";

export const metadata: Metadata = { title: "담기 · 사도돼" };

export default function CartPage() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-24">
      <header className="pt-6">
        <h1 className="text-[22px] font-extrabold leading-tight">담기</h1>
      </header>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted">불러오는 중…</p>}>
        <CartBody />
      </Suspense>
    </main>
  );
}

async function CartBody() {
  const res = await getMarket(await currentCity());
  if (!res.ok) return loadFailNotice(res.reason);
  const { fxJpy, fxUsd, fxOn, items } = res.data;
  return <CartView fxJpy={fxJpy} fxUsd={fxUsd} fxOn={fxOn} best={Object.fromEntries(items.flatMap((i) => (i.market ? [[i.id, i.market.shops[0]]] : [])))} />;
}
