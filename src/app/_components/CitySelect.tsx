"use client";

import { useRouter } from "next/navigation";
import { CITIES, type City } from "@/web/pricing";

/** 도시 고르기. hrefs = 도시별로 갈 주소 (다른 필터는 유지). */
export function CitySelect({ city, hrefs }: { city: City; hrefs: Record<City, string> }) {
  const router = useRouter();
  return (
    <select
      aria-label="일본 가격을 볼 도시"
      value={city}
      onChange={(e) => router.replace(hrefs[e.target.value as City], { scroll: false })}
      className="ml-auto shrink-0 rounded-full border border-neutral-300 bg-background px-2 py-1.5 text-sm dark:border-neutral-700"
    >
      {CITIES.map((c) => (
        <option key={c.id} value={c.id}>
          {c.label}
        </option>
      ))}
    </select>
  );
}
