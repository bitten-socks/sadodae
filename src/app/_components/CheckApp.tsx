"use client";

// 가격 확인: 술 한 병과 가격표를 찍거나, 이름으로 찾아 가격을 넣는다. 사진은 저장하지 않는다.
import { useCallback, useId, useRef, useState } from "react";
import type { PhotoResponse } from "@/app/api/shelf/route";
import { cityName, type City } from "@/market/city";
import type { PhotoLine } from "@/market/photo";
import type { DrinkInfo } from "@/market/queries";
import type { UserLine } from "@/market/review";
import { Camera } from "./Camera";
import { DrinkResult } from "./DrinkResult";
import { StoreAsk, type StoreOption } from "./StoreAsk";

interface NameItem {
  id: string;
  nameKo: string;
  nameJa: string | null;
  volumeMl: number;
  priced: boolean;
}
type Shot = { result: PhotoResponse; previewUrl: string };

export function CheckApp({ city, names, stores, fxJpy }: { city: City; names: NameItem[]; stores: StoreOption[]; fxJpy: number }) {
  const [shot, setShot] = useState<Shot | null>(null);
  const [picked, setPicked] = useState<DrinkInfo | null>(null);
  const again = () => {
    if (shot) URL.revokeObjectURL(shot.previewUrl);
    setShot(null);
    setPicked(null);
    window.scrollTo(0, 0);
  };
  if (shot) return <PhotoResult shot={shot} city={city} stores={stores} fxJpy={fxJpy} onAgain={again} />;
  if (picked) {
    return (
      <div className="mt-4">
        <DrinkResult drink={picked} city={city} fxJpy={fxJpy} />
        <button type="button" onClick={again} className="btn-outline mt-4">
          다른 술 확인하기
        </button>
      </div>
    );
  }
  return (
    <>
      <header className="pt-6">
        <h1 className="text-[22px] font-extrabold leading-tight">이 가격이면 사도 돼?</h1>
        <p className="mt-1 text-sm text-muted">술 한 병과 가격표를 함께 찍으면 {cityName(city)} 시세와 국내 면세점가를 알려 드려요.</p>
      </header>
      <Camera
        city={city}
        onResult={(result, previewUrl) => {
          setShot({ result, previewUrl });
          window.scrollTo(0, 0);
        }}
      />
      <ByName city={city} names={names} onPick={setPicked} />
    </>
  );
}

function PhotoResult({ shot, city, stores, fxJpy, onAgain }: { shot: Shot; city: City; stores: StoreOption[]; fxJpy: number; onAgain: () => void }) {
  const { result } = shot;
  const lines = useRef(new Map<number, UserLine>()); // 화면에서 고친 가격과 고른 술. 매장을 누를 때 함께 보낸다
  const onLine = useCallback((index: number, productId: string | null, yen: number | null) => {
    if (yen == null) lines.current.delete(index);
    else lines.current.set(index, { index, productId, yen });
  }, []);
  return (
    <div className="mt-4">
      <div className="flex gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- 이 기기에서 만든 blob 주소 (서버에 없음) */}
        <img src={shot.previewUrl} alt="찍은 사진" className="h-20 w-16 shrink-0 rounded-lg object-cover" />
        <div className="min-w-0">
          <h1 className="text-lg font-extrabold leading-snug">{result.lines.length ? "이 술이 맞나요?" : "술과 가격표를 찾지 못했어요"}</h1>
          <p className="mt-1 text-xs text-muted">{result.lines.length ? "AI가 읽어서 틀릴 수 있어요. 가격표와 다르면 고쳐 주세요." : result.photoNote || "병과 가격표가 함께 나오게 다시 찍어 주세요."}</p>
        </div>
      </div>
      <ul className="mt-4 flex flex-col gap-4">
        {result.lines.map((l, i) => (
          <Read key={i} index={i} line={l} city={city} fxJpy={fxJpy} onLine={onLine} />
        ))}
      </ul>
      {result.askStore && <StoreAsk submissionId={result.submissionId} stores={stores} lines={() => [...lines.current.values()]} />}
      <button type="button" onClick={onAgain} className="btn-outline mt-4">
        다른 술 찍기
      </button>
    </div>
  );
}

function Read({ index, line: l, city, fxJpy, onLine }: { index: number; line: PhotoLine<DrinkInfo>; city: City; fxJpy: number; onLine: (index: number, productId: string | null, yen: number | null) => void }) {
  const [pickId, setPickId] = useState<string | null>(null);
  const drink = l.drink ?? l.choices.find((c) => c.id === pickId) ?? null;
  const drinkId = drink?.id ?? null;
  const onYen = useCallback((yen: number | null) => onLine(index, drinkId, yen), [onLine, index, drinkId]);
  if (drink) {
    return (
      <li>
        {l.warn && <p className="mb-2 rounded-lg bg-warm-tint px-3 py-2 text-sm">{l.warn}</p>}
        <DrinkResult key={drink.id} drink={drink} city={city} fxJpy={fxJpy} initialYen={l.yen} onYen={onYen} />
        {!l.drink && (
          <button type="button" onClick={() => setPickId(null)} className="mt-1 py-2 text-sm text-muted underline">
            다른 술로 고르기
          </button>
        )}
      </li>
    );
  }
  if (l.choices.length > 0) {
    return (
      <li className="rounded-xl border border-line p-3">
        <p className="font-bold">{l.readName}</p>
        <p className="mt-1 text-sm text-muted">어떤 술인지 골라 주세요. 없으면 다시 찍거나 이름으로 찾아 주세요.</p>
        <div className="mt-2 flex flex-col gap-1.5 text-sm">
          {l.choices.map((c) => (
            <button key={c.id} type="button" onClick={() => setPickId(c.id)} className="rounded-lg bg-card px-3 py-2.5 text-left font-semibold">
              {c.nameKo} <span className="text-xs font-normal text-muted">{c.volumeMl}ml</span>
            </button>
          ))}
        </div>
      </li>
    );
  }
  // 목록에 없는 술: 원화로 얼마인지만 알려 준다. 담으면 이름으로 남는다
  return (
    <li>
      <DrinkResult
        drink={{ id: `photo:${l.readName}`, nameKo: l.readName, volumeMl: l.readVolumeMl ?? 700, imageUrl: null, market: null, dutyFreeKrw: null, about: null }}
        unlisted
        volumeKnown={l.readVolumeMl != null}
        city={city}
        fxJpy={fxJpy}
        initialYen={l.yen}
        onYen={onYen}
      />
    </li>
  );
}

const plain = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
const MAX_SHOWN = 8;

function ByName({ city, names, onPick }: { city: City; names: NameItem[]; onPick: (d: DrinkInfo) => void }) {
  const id = useId();
  const [q, setQ] = useState("");
  const [state, setState] = useState<{ busy: string | null; error: string | null }>({ busy: null, error: null });
  const key = plain(q);
  const hits = key ? names.filter((i) => plain(`${i.nameKo}${i.nameJa ?? ""}`).includes(key)) : [];
  const pick = async (drinkId: string) => {
    setState({ busy: drinkId, error: null });
    try {
      const res = await fetch(`/api/drinks/${encodeURIComponent(drinkId)}?city=${city}`);
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      onPick(j as DrinkInfo);
      window.scrollTo(0, 0);
    } catch {
      setState({ busy: null, error: "술 정보를 불러오지 못했어요. 다시 눌러 주세요" });
    }
  };
  return (
    <section className="band">
      <h2 className="section-title">
        <label htmlFor={id}>이름으로 찾기</label>
      </h2>
      <p className="mt-0.5 text-sm text-muted">촬영 금지 매장에서는 이름으로 확인해 주세요.</p>
      <input id={id} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" placeholder="예: 야마자키" className="field mt-2 w-full" />
      {key && hits.length === 0 && <p className="mt-2 text-sm text-muted">아직 가격을 아는 술 중에는 없어요.</p>}
      {state.error && (
        <p className="mt-2 text-sm text-danger" role="alert">
          {state.error}
        </p>
      )}
      {hits.length > 0 && (
        <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
          {hits.slice(0, MAX_SHOWN).map((i) => (
            <li key={i.id}>
              <button type="button" disabled={state.busy != null} onClick={() => pick(i.id)} className={`w-full px-3 py-3 text-left text-sm font-semibold ${state.busy === i.id ? "opacity-50" : ""}`}>
                {i.nameKo} <span className="font-normal text-muted">{i.volumeMl}ml</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {hits.length > MAX_SHOWN && <p className="mt-1.5 text-xs text-muted">{hits.length - MAX_SHOWN}종이 더 있어요. 이름을 더 적어 주세요.</p>}
    </section>
  );
}
