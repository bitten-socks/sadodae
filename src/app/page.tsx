import Link from "next/link";
import { Suspense } from "react";
import { CartBar } from "./_components/CartBar";
import { GanadaList } from "./_components/GanadaList";
import { PlaceQuestion, PlaceSelect } from "./_components/PlaceSelect";
import { ProductCard } from "./_components/ProductCard";
import { ScrollTopOnChange } from "./_components/ScrollTopOnChange";
import { Chip, loadFailNotice, Notice, Tab } from "./_components/ui";
import { brandLabeler, groupByLetter } from "@/web/ganada";
import { resolvePlace } from "@/web/place";
import { getListData } from "@/web/queries";
import { BANDS, CATEGORIES, filterItems, isCity, parseFilter, sortItems, SORTS, toCard, type ListFilter, type Place } from "@/web/pricing";

// 메인: 눈앞의 술을 오른쪽 가나다 조절바로 찾는 국내 가격표 (spec §3-0, 2026-12-22 사용자 결정)
type Query = { c?: string; band?: string; sort?: string; city?: string };

export default function Home({ searchParams }: { searchParams: Promise<Query> }) {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 pb-32">
      <h1 className="sr-only">사도돼 — 국내에서 사면 얼마? 술 가격 목록</h1>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted">불러오는 중…</p>}>
        <ListBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function hrefWith(f: ListFilter & { place: Place }, patch: Partial<Record<"c" | "band" | "sort" | "city", string | null>>): string {
  const q: Record<string, string | null> = {
    c: f.category,
    band: f.band ? String(f.band) : null,
    sort: f.sort === "name" ? null : f.sort,
    city: f.place, // 기억해 둔 장소보다 주소가 우선이라 늘 적는다
    ...patch,
  };
  const s = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1])).toString();
  return s ? `/?${s}` : "/";
}

async function ListBody({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams;
  const { place, chosen } = await resolvePlace(q.city);
  const f = { ...parseFilter(q), place };
  const korea = place === "korea";
  const res = await getListData(place);
  if (!res.ok) return loadFailNotice(res.reason);
  const { items, fxJpy, fxUsd, computedOn } = res.data;
  const { shown, hiddenWines } = filterItems(items, f);
  const today = computedOn ?? "";

  return (
    <>
      <ScrollTopOnChange watch={`${f.category}|${f.band}|${f.sort}`} />
      {!chosen && <PlaceQuestion japan={hrefWith(f, { city: "fukuoka" })} korea={hrefWith(f, { city: "korea" })} dutyfree={hrefWith(f, { city: "dutyfree" })} />}
      <nav aria-label="목록 고르기" className="sticky top-0 z-20 -mx-4 bg-paper">
        <div className="flex items-center border-b border-line pl-1 pr-3">
          <Tab href={hrefWith(f, { c: null })} active={!f.category}>
            전체
          </Tab>
          {CATEGORIES.map((c) => (
            <Tab key={c.id} href={hrefWith(f, { c: c.id })} active={f.category === c.id}>
              {c.label}
            </Tab>
          ))}
          <PlaceSelect
            place={place}
            hrefs={{
              fukuoka: hrefWith(f, { city: "fukuoka" }),
              osaka: hrefWith(f, { city: "osaka" }),
              tokyo: hrefWith(f, { city: "tokyo" }),
              korea: hrefWith(f, { city: "korea" }),
              dutyfree: hrefWith(f, { city: "dutyfree" }),
            }}
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto px-4 py-2 [scrollbar-width:none]">
          {SORTS.map((s) => (
            <Chip replace key={s.id} href={hrefWith(f, { sort: s.id === "name" ? null : s.id })} active={f.sort === s.id}>
              {s.label}
            </Chip>
          ))}
          <span className="mx-1 w-px shrink-0 bg-outline" aria-hidden />
          {BANDS.map((b) => (
            <Chip replace key={b.id} href={hrefWith(f, { band: f.band === b.id ? null : String(b.id) })} active={f.band === b.id}>
              {b.label}
            </Chip>
          ))}
        </div>
      </nav>

      {!computedOn && <Notice title="아직 계산된 가격이 없어요" body="매일 새벽 3시에 가격을 모아 계산해요." />}
      {computedOn && shown.length === 0 && <Notice title="조건에 맞는 술이 없어요" body="필터를 바꿔 보세요." />}

      {f.sort === "name" ? (
        <GanadaList
          sections={groupByLetter(shown, brandLabeler(items)).map((s) => ({
            letter: s.letter,
            brands: s.brands.map((b) => ({ label: b.label, items: b.items.map(toCard) })),
          }))}
          fxJpy={fxJpy}
          fxUsd={fxUsd}
          today={today}
          place={place}
        />
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {sortItems(shown, f.sort).map((i) => (
            <ProductCard key={i.id} item={toCard(i)} fxJpy={fxJpy} fxUsd={fxUsd} today={today} place={place} />
          ))}
        </ul>
      )}

      {hiddenWines > 0 && (
        <Link replace href={hrefWith(f, { c: "wine" })} scroll={false} className="mt-4 block rounded-xl bg-card p-4 text-center text-sm">
          와인 {hiddenWines}종은 <b>와인 탭</b>에서 볼 수 있어요 ›
        </Link>
      )}

      <footer className="mt-10 space-y-1 text-xs text-muted">
        {computedOn && fxJpy && fxUsd && (
          <p>
            {computedOn} 기준 · 1엔 {fxJpy.toFixed(2)}원 · 1달러 {Math.round(fxUsd).toLocaleString("ko-KR")}원
          </p>
        )}
        <p>국내 가격: 신라면세점 온라인몰(비회원가)·직접 조사 / 일본 가격: 직접 조사·매대 사진 / 환율: 유럽중앙은행(Frankfurter)</p>
        <p>
          면세점가는 출국할 때 면세점에서 사는 가격이라 마트·주류점 판매가보다 싼 편이에요. 저희가 확인한 가격이고, 더 싼 곳이 있을 수 있어요.{" "}
          {!isCity(place)
            ? "일본 면세가는 후쿠오카·오사카·도쿄에서 확인된 가격 중 가장 싼 것을 원화로 바꾼 값이에요. "
            : "매대 제안가는 면세점가(국내 판매가가 더 싸면 그 가격)보다 20% 싼 가격이에요(일본 면세가 기준, 매대 표시는 세금 포함으로 환산). "}
          가격은 바뀔 수 있으니 매장에서 다시 확인하세요.
        </p>
      </footer>

      {fxJpy && fxUsd && <CartBar fxJpy={fxJpy} fxUsd={fxUsd} korea={korea} />}
    </>
  );
}
