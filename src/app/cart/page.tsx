import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getLatestFx } from "@/web/queries";
import { loadFailNotice, Notice } from "../_components/ui";
import { CartView } from "./CartView";

export const metadata: Metadata = { title: "담은 술 · 사도돼" };

export default function CartPage() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-16">
      <header className="pt-6">
        <Link href="/" className="text-sm text-neutral-500">
          ← 리스트
        </Link>
        <h1 className="mt-2 text-xl font-bold">담은 술</h1>
      </header>
      <Suspense fallback={<p className="py-10 text-center text-sm text-neutral-500">불러오는 중…</p>}>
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
