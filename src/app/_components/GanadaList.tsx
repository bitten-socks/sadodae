"use client";

// 가나다 목록 + 오른쪽 조절바. 글자마다 브랜드 줄이 있어 누르면 그 브랜드로 간다.
import type { LetterSection } from "@/web/ganada";
import type { CardItem, Place } from "@/web/pricing";
import { GanadaBar, jumpTo, letterAnchor, refreshLetter } from "./GanadaBar";
import { ProductCard } from "./ProductCard";

export function GanadaList({ sections, fxJpy, fxUsd, today, place }: { sections: LetterSection<CardItem>[]; fxJpy: number | null; fxUsd: number | null; today: string; place: Place }) {
  return (
    <>
      <GanadaBar letters={sections.map((s) => s.letter)} />
      <div className="mr-4">
        {sections.map((s) => (
          <section key={s.letter} id={letterAnchor(s.letter)} className="scroll-mt-24 pt-3">
            <div className="mb-2 flex items-center gap-2">
              <h2 className="shrink-0 text-lg font-bold">{s.letter === "#" ? "숫자·영문" : s.letter}</h2>
              {s.brands.length > 1 && (
                <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
                  {s.brands.map((b, i) => (
                    <button
                      key={b.label}
                      type="button"
                      onClick={() => jumpTo(`${letterAnchor(s.letter)}-${i}`, refreshLetter)}
                      className="shrink-0 rounded-full border border-neutral-200 px-2.5 py-1 text-xs text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                    >
                      {b.label} <span className="text-neutral-400">{b.items.length}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <ul className="flex flex-col gap-2">
              {s.brands.flatMap((b, i) =>
                b.items.map((item, n) => (
                  <ProductCard key={item.id} item={item} fxJpy={fxJpy} fxUsd={fxUsd} today={today} place={place} anchor={n === 0 ? `${letterAnchor(s.letter)}-${i}` : undefined} />
                )),
              )}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
