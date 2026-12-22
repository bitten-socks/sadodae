"use client";

// 지금 어디서 사는지 고르기. 일본(도시)·한국 매장·한국 면세점에 따라 가격 단위와 비교 기준이 바뀐다 (spec §3-0).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CITIES, type Place } from "@/web/pricing";

/** hrefs = 장소별로 갈 주소 (다른 필터는 유지). 기억하기는 TabBar가 주소를 보고 한다. */
export function PlaceSelect({ place, hrefs }: { place: Place; hrefs: Record<Place, string> }) {
  const router = useRouter();
  return (
    <select
      aria-label="지금 사는 곳"
      value={place}
      onChange={(e) => router.replace(hrefs[e.target.value as Place], { scroll: false })}
      className="ml-auto shrink-0 rounded-full border border-neutral-300 bg-background px-2 py-1.5 text-sm dark:border-neutral-700"
    >
      <optgroup label="일본에서 사요">
        {CITIES.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </optgroup>
      <optgroup label="한국에서 사요">
        <option value="korea">한국 매장</option>
        <option value="dutyfree">한국 면세점</option>
      </optgroup>
    </select>
  );
}

/** 처음 온 사람에게 한 번만 묻는다. 고르면 사라진다. */
export function PlaceQuestion({ japan, korea, dutyfree }: { japan: string; korea: string; dutyfree: string }) {
  const cls = "flex-1 rounded-lg border border-neutral-300 bg-background py-2 text-center text-sm font-semibold dark:border-neutral-700";
  return (
    <div className="mt-3 rounded-xl bg-neutral-100 p-3 dark:bg-neutral-900">
      <p className="text-sm font-semibold">지금 어디서 사세요?</p>
      <div className="mt-2 flex gap-2">
        <Link replace scroll={false} href={japan} className={cls}>
          일본 매장 ¥
        </Link>
        <Link replace scroll={false} href={dutyfree} className={cls}>
          면세점 $
        </Link>
        <Link replace scroll={false} href={korea} className={cls}>
          한국 매장 ₩
        </Link>
      </div>
    </div>
  );
}
