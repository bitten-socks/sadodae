import { Suspense } from "react";
import { currentCity } from "@/market/currentCity";
import { getMarket } from "@/market/queries";
import { CartBar } from "./_components/CartBar";
import { CheckApp } from "./_components/CheckApp";
import { loadFailNotice } from "./_components/ui";

// 첫 화면 = 사진으로 가격 확인 (docs/spec-travel.md §3, 2026-12-30 사용자 결정)
export default function Home() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-32">
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted">불러오는 중…</p>}>
        <Body />
      </Suspense>
    </main>
  );
}

async function Body() {
  const city = await currentCity();
  const res = await getMarket(city);
  if (!res.ok) return loadFailNotice(res.reason);
  const { items, stores, fxJpy, fxUsd } = res.data;
  // 이름으로 찾기: 알려 줄 가격이 하나라도 있는 위스키
  const names = items
    .filter((i) => i.category === "whisky" && (i.market || i.dutyFree))
    .map((i) => ({ id: i.id, nameKo: i.nameKo, nameJa: i.nameJa, volumeMl: i.volumeMl, priced: i.market != null }))
    .sort((a, b) => Number(b.priced) - Number(a.priced) || a.nameKo.localeCompare(b.nameKo, "ko", { numeric: true }));
  return (
    <>
      {/* 지역을 바꾸면 그 지역 시세로 새로 시작한다 */}
      <CheckApp key={city} city={city} names={names} stores={stores} fxJpy={fxJpy} />
      <CartBar fxJpy={fxJpy} fxUsd={fxUsd} />
    </>
  );
}
