"use client";

// 국내 주류매장의 사진 탭 아래: 찍을 수 없는 매장에서 본 가격을 글자로 알려 준다 (docs/flow-4.9-place-ux.md C).
import Link from "next/link";
import { useState } from "react";
import { ReportPrice } from "../_components/ReportPrice";

export interface ReportItem {
  id: string;
  name: string;
  ml: number;
  note: string | null; // 지금 알고 있는 국내 판매가
}

const squash = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
const SHOW = 8;

export function ReportDrink({ items }: { items: ReportItem[] }) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<ReportItem | null>(null);
  const [raw, setRaw] = useState("");
  const words = query.trim().split(/\s+/).map(squash).filter(Boolean);
  const found = words.length === 0 ? [] : items.filter((i) => words.every((w) => squash(`${i.name}${i.ml}ml`).includes(w)));
  const won = Number(raw.replace(/[^\d]/g, ""));

  if (picked) {
    return (
      <div className="mt-4 rounded-xl bg-card p-4">
        <div className="flex items-start justify-between gap-2">
          <p className="font-bold leading-snug">
            {picked.name} <span className="text-sm font-normal text-muted">{picked.ml}ml</span>
          </p>
          <button type="button" onClick={() => setPicked(null)} className="shrink-0 py-1 text-xs text-muted underline">
            다른 술
          </button>
        </div>
        <p className="mt-0.5 text-sm text-muted">{picked.note ?? "국내 판매가는 아직 모으는 중이에요"}</p>
        <label className="mt-3 flex items-center rounded-lg border border-outline bg-paper px-3 focus-within:border-ink">
          <span className="text-muted">₩</span>
          <input inputMode="numeric" autoComplete="off" aria-label="매장에서 본 가격 (원)" placeholder="예: 89000" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full bg-transparent px-1 py-2.5 text-base font-bold outline-none placeholder:font-normal" />
        </label>
        {won >= 1000 && won < 100_000_000 && <ReportPrice key={picked.id} productId={picked.id} priceKrw={won} startOpen />}
        <Link href={`/p/${picked.id}?city=korea`} className="mt-2 block py-2 text-center text-sm text-muted underline">
          이 술의 가격 비교하고 담기
        </Link>
      </div>
    );
  }
  return (
    <div className="mt-4">
      <input type="search" autoComplete="off" aria-label="본 술의 이름" placeholder="어떤 술이에요? 예: 발렌타인 17" value={query} onChange={(e) => setQuery(e.target.value)} className="field w-full" />
      <ul className="mt-2 divide-y divide-line" aria-live="polite">
        {found.slice(0, SHOW).map((i) => (
          <li key={i.id}>
            <button
              type="button"
              onClick={() => {
                setPicked(i);
                setRaw("");
              }}
              className="w-full py-3 text-left text-[15px] font-semibold"
            >
              {i.name} <span className="text-sm font-normal text-muted">{i.ml}ml</span>
            </button>
          </li>
        ))}
      </ul>
      {found.length > SHOW && <p className="text-xs text-muted">{found.length - SHOW}종이 더 있어요. 연수나 용량까지 적어 보세요.</p>}
      {words.length > 0 && found.length === 0 && <p className="text-sm text-muted">목록에 없는 술이에요. 새 술 등록은 아직 준비 중이에요.</p>}
    </div>
  );
}
