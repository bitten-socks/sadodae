"use client";

// 가격 확인: 술 한 병과 가격표를 찍거나, 이름을 골라 가격을 넣는다. 사진과 가격은 저장하지 않는다.
import { useId, useState } from "react";
import type { PhotoResponse } from "@/app/api/shelf/route";
import type { PhotoLine } from "@/market/photo";
import { PriceCheck, type PriceTarget } from "../_components/PriceCheck";
import { Camera } from "./Camera";

type Item = PriceTarget & { nameJa: string | null };
type Shot = { result: PhotoResponse; previewUrl: string };

export function CheckApp({ items, fxJpy }: { items: Item[]; fxJpy: number }) {
  const [shot, setShot] = useState<Shot | null>(null);
  return (
    <>
      {shot ? <PhotoResult shot={shot} items={items} fxJpy={fxJpy} onAgain={() => (URL.revokeObjectURL(shot.previewUrl), setShot(null))} /> : <Camera onResult={(result, previewUrl) => setShot({ result, previewUrl })} />}
      <ByName items={items} fxJpy={fxJpy} />
    </>
  );
}

function PhotoResult({ shot, items, fxJpy, onAgain }: { shot: Shot; items: Item[]; fxJpy: number; onAgain: () => void }) {
  return (
    <div className="mt-4">
      <div className="flex gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- 이 기기에서 만든 blob 주소 (서버에 없음) */}
        <img src={shot.previewUrl} alt="찍은 사진" className="h-24 w-20 shrink-0 rounded-lg object-cover" />
        <div className="min-w-0">
          <p className="text-lg font-extrabold leading-snug">{shot.result.lines.length ? "사진에서 읽은 술이에요" : "술과 가격표를 찾지 못했어요"}</p>
          <p className="mt-1 text-xs text-muted">{shot.result.lines.length ? "AI가 읽어서 틀릴 수 있어요. 가격표와 다르면 고쳐 주세요." : shot.result.photoNote || "병과 가격표가 함께 나오게 다시 찍어 주세요."}</p>
        </div>
      </div>
      <ul className="mt-4 flex flex-col gap-3">
        {shot.result.lines.map((l, i) => (
          <Read key={i} line={l} items={items} fxJpy={fxJpy} />
        ))}
      </ul>
      <button type="button" onClick={onAgain} className="btn-outline mt-4">
        다시 찍기
      </button>
    </div>
  );
}

function Read({ line: l, items, fxJpy }: { line: PhotoLine; items: Item[]; fxJpy: number }) {
  const [pickId, setPickId] = useState<string | null>(null);
  const drink = l.drink ?? l.choices.find((c) => c.id === pickId) ?? null;
  const target: PriceTarget | null = drink && (items.find((i) => i.id === drink.id) ?? { ...drink, market: null, dutyFreeKrw: null });
  const volume = drink?.volumeMl ?? l.readVolumeMl;
  return (
    <li className="rounded-xl border border-line p-3">
      <p className="text-[15px] font-bold leading-snug">
        {drink?.nameKo ?? l.readName} {volume != null && <span className="text-sm font-normal text-muted">{volume}ml</span>}
      </p>
      {target ? (
        <>
          {l.warn && <p className="mt-2 rounded-lg bg-warm-tint px-3 py-2 text-sm">{l.warn}</p>}
          <PriceCheck key={target.id} item={target} fxJpy={fxJpy} initialYen={l.yen} />
          {!l.drink && (
            <button type="button" onClick={() => setPickId(null)} className="mt-1 py-2 text-sm text-muted underline">
              다른 술로 고르기
            </button>
          )}
        </>
      ) : l.choices.length > 0 ? (
        <div className="mt-2 flex flex-col gap-1.5 text-sm">
          <p className="text-muted">어떤 술인지 골라 주세요. 없으면 아래 이름으로 찾아 주세요.</p>
          {l.choices.map((c) => (
            <button key={c.id} type="button" onClick={() => setPickId(c.id)} className="rounded-lg bg-card px-3 py-2.5 text-left font-semibold">
              {c.nameKo} <span className="text-xs font-normal text-muted">{c.volumeMl}ml</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-1 text-sm text-muted">아직 시세가 없는 술이에요.</p>
      )}
    </li>
  );
}

const plain = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
const MAX_SHOWN = 8;

function ByName({ items, fxJpy }: { items: Item[]; fxJpy: number }) {
  const id = useId();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Item | null>(null);
  const key = plain(q);
  const hits = key ? items.filter((i) => plain(`${i.nameKo}${i.nameJa ?? ""}`).includes(key)) : [];
  return (
    <section className="band">
      <h2 className="section-title">
        <label htmlFor={id}>이름으로 확인하기</label>
      </h2>
      {picked ? (
        <>
          <div className="mt-2 flex items-start justify-between gap-2">
            <p className="font-bold leading-snug">
              {picked.nameKo} <span className="text-sm font-normal text-muted">{picked.volumeMl}ml</span>
            </p>
            <button type="button" onClick={() => setPicked(null)} className="shrink-0 text-sm text-muted underline">
              다른 술
            </button>
          </div>
          <PriceCheck key={picked.id} item={picked} fxJpy={fxJpy} />
        </>
      ) : (
        <>
          <input id={id} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" placeholder="예: 야마자키" className="field mt-2 w-full" />
          {key && hits.length === 0 && <p className="mt-2 text-sm text-muted">시세가 있는 술 중에는 없어요. 지금은 오사카 위스키 {items.length}종을 확인할 수 있어요.</p>}
          {hits.length > 0 && (
            <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
              {hits.slice(0, MAX_SHOWN).map((i) => (
                <li key={i.id}>
                  <button type="button" onClick={() => setPicked(i)} className="w-full px-3 py-3 text-left text-sm font-semibold">
                    {i.nameKo} <span className="font-normal text-muted">{i.volumeMl}ml</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {hits.length > MAX_SHOWN && <p className="mt-1.5 text-xs text-muted">{hits.length - MAX_SHOWN}종이 더 있어요. 이름을 더 적어 주세요.</p>}
        </>
      )}
    </section>
  );
}
