import type { Metadata } from "next";
import { Suspense } from "react";
import { getLatestFx } from "@/web/queries";
import { loadFailNotice, Notice } from "../_components/ui";
import { CartView } from "./CartView";

export const metadata: Metadata = { title: "담은 술 · 사도돼" };

export default function CartPage() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-24">
      <header className="pt-6">
        <h1 className="text-[22px] font-extrabold leading-tight">담은 술</h1>
      </header>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted">불러오는 중…</p>}>
        <CartBody />
      </Suspense>
    </main>
  );
}

async function CartBody() {
  const res = await getLatestFx();
  if (!res.ok) return loadFailNotice(res.reason);
  if (!res.data) return <Notice title="아직 환율이 없어요" body="매일 새벽 3시에 환율을 받아 와요." />;
  return <CartView {...res.data} />;
}
