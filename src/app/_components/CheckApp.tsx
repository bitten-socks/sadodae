"use client";

// 가격 확인: 술 한 병과 가격표를 찍거나, 이름으로 찾아 가격을 넣는다. 사진은 저장하지 않는다.
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { PhotoResponse } from "@/app/api/shelf/route";
import type { UpdateResponse } from "@/app/api/shelf/update/route";
import { cityName, type City } from "@/market/city";
import type { PhotoLine } from "@/market/photo";
import type { DrinkInfo } from "@/market/queries";
import type { UserLine } from "@/market/review";
import { deviceId } from "@/shelf/browserImage";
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
// city: 담긴 시세가 어느 지역 것인지. 위에서 지역을 바꾸면 새 시세가 올 때까지 잠시 다르다
type Shot = { result: PhotoResponse; previewUrl: string; city: City };
type Picked = { drink: DrinkInfo; city: City };

async function postUpdate(body: { submissionId: string; city?: City; none?: { index: number; value: boolean } }): Promise<UpdateResponse> {
  const res = await fetch("/api/shelf/update", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, deviceId: deviceId() }) });
  if (!res.ok) throw new Error();
  return res.json();
}

async function fetchDrink(id: string, city: City): Promise<DrinkInfo> {
  const res = await fetch(`/api/drinks/${encodeURIComponent(id)}?city=${city}`);
  if (!res.ok) throw new Error();
  return res.json();
}

export function CheckApp({ city, names, stores, fxJpy }: { city: City; names: NameItem[]; stores: StoreOption[]; fxJpy: number }) {
  const [shot, setShot] = useState<Shot | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [failed, setFailed] = useState<City | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const now = shot?.city ?? picked?.city ?? city;

  // 결과를 보다가 지역을 바꾸면, 결과는 두고 그 지역 시세로 바꾼다. 사진 기록의 지역도 함께 바뀐다
  useEffect(() => {
    if (now === city || failed === city) return;
    let alive = true; // 그사이 또 바꾸면 앞의 답은 버린다
    (async () => {
      try {
        if (shot) {
          const { drinks } = await postUpdate({ submissionId: shot.result.submissionId, city });
          const byId = new Map(drinks.map((d) => [d.id, d]));
          const fresh = (d: DrinkInfo): DrinkInfo => byId.get(d.id) ?? { ...d, market: null };
          const lines = shot.result.lines.map((l) => ({ ...l, drink: l.drink && fresh(l.drink), choices: l.choices.map(fresh) }));
          if (alive) setShot({ ...shot, city, result: { ...shot.result, lines } });
        } else if (picked) {
          const drink = await fetchDrink(picked.drink.id, city);
          if (alive) setPicked({ drink, city });
        }
      } catch {
        if (alive) setFailed(city);
      }
    })();
    return () => {
      alive = false;
    };
  }, [now, city, failed, shot, picked]);

  const again = () => {
    if (shot) URL.revokeObjectURL(shot.previewUrl);
    setShot(null);
    setPicked(null);
    setFailed(null);
    window.scrollTo(0, 0);
  };
  const pickByName = (drink: DrinkInfo) => {
    setFailed(null);
    setPicked({ drink, city });
  };
  const switching = now !== city && (
    <p className="mt-4 rounded-lg bg-warm-tint px-3 py-2 text-sm" role="status">
      {failed === city ? (
        <>
          {cityName(city)} 시세를 불러오지 못했어요. 아래는 {cityName(now)} 시세예요.{" "}
          <button type="button" onClick={() => setFailed(null)} className="font-semibold underline">
            다시 시도
          </button>
        </>
      ) : (
        `${cityName(city)} 시세로 바꾸는 중…`
      )}
    </p>
  );
  if (shot) {
    return (
      <>
        {switching}
        <PhotoResult shot={shot} storeCity={city} stores={stores} fxJpy={fxJpy} onAgain={again} />
      </>
    );
  }
  if (picked) {
    return (
      <div className="mt-4">
        {switching}
        <DrinkResult drink={picked.drink} city={picked.city} fxJpy={fxJpy} />
        <button type="button" onClick={again} className="btn-outline mt-4">
          다른 술 확인하기
        </button>
      </div>
    );
  }
  return (
    <>
      <header className="pt-5">
        <h1 className="text-[22px] font-extrabold leading-tight">이 가격이면 사도 돼?</h1>
        <p className="mt-1 text-sm text-muted">병과 가격표를 함께 담으면 {cityName(city)} 시세와 국내 면세점가를 알려 드려요.</p>
      </header>
      <Camera
        city={city}
        onName={() => nameInput.current?.focus()}
        onResult={(result, previewUrl) => {
          setShot({ result, previewUrl, city }); // 보낼 때의 지역. 그사이 바꿨으면 위에서 새 시세로 맞춘다
          window.scrollTo(0, 0);
        }}
      />
      <ByName inputRef={nameInput} city={city} names={names} onPick={pickByName} />
    </>
  );
}

/** storeCity: 위에서 고른 지역. 매장 목록은 이 지역 것이다 */
function PhotoResult({ shot, storeCity, stores, fxJpy, onAgain }: { shot: Shot; storeCity: City; stores: StoreOption[]; fxJpy: number; onAgain: () => void }) {
  const { result, city } = shot;
  const { submissionId, live } = result;
  const lines = useRef(new Map<number, UserLine>()); // 화면에서 고친 가격과 고른 술. 매장을 누를 때 함께 보낸다
  const [typed, setTyped] = useState(false); // AI가 못 읽은 가격을 고객이 채웠다
  const onLine = useCallback((index: number, line: Omit<UserLine, "index"> | null) => {
    if (!line) return void lines.current.delete(index);
    lines.current.set(index, { index, ...line });
    setTyped(true);
  }, []);
  // 매장을 고르지 않아도 "이 술이 아니에요"는 남긴다. 실패하면 매장을 고를 때 다시 간다
  const onNone = (index: number, value: boolean) => {
    if (live) postUpdate({ submissionId, none: { index, value } }).catch(() => {});
  };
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
          <Read key={i} index={i} line={l} city={city} fxJpy={fxJpy} onLine={onLine} onNone={onNone} />
        ))}
      </ul>
      {live && (typed || result.lines.some((l) => l.yen != null)) && <StoreAsk submissionId={submissionId} city={storeCity} stores={stores} lines={() => [...lines.current.values()]} />}
      <button type="button" onClick={onAgain} className="btn-outline mt-4">
        다른 술 찍기
      </button>
    </div>
  );
}

interface ReadProps {
  index: number;
  line: PhotoLine<DrinkInfo>;
  city: City;
  fxJpy: number;
  onLine: (index: number, line: Omit<UserLine, "index"> | null) => void;
  onNone: (index: number, value: boolean) => void;
}

function Read({ index, line: l, city, fxJpy, onLine, onNone }: ReadProps) {
  const [pickId, setPickId] = useState<string | null>(null);
  const [none, setNone] = useState(false); // "이 술이 아니에요"
  const [yen, setYen] = useState(l.yen); // 술을 바꿔 골라도 고친 가격을 지킨다
  const drink = none ? null : (l.drink ?? l.choices.find((c) => c.id === pickId) ?? null);
  const drinkId = drink?.id ?? null;
  const onYen = useCallback(
    (v: number | null) => {
      setYen(v);
      onLine(index, v == null ? null : { productId: drinkId, yen: v });
    },
    [onLine, index, drinkId],
  );
  const reject = (value: boolean) => {
    setNone(value);
    setPickId(null);
    onLine(index, null); // 고르던 것을 지운다. 다음 화면이 새 값을 다시 적는다
    onNone(index, value);
  };
  if (drink) {
    return (
      <li>
        {l.warn && <p className="mb-2 rounded-lg bg-warm-tint px-3 py-2 text-sm">{l.warn}</p>}
        <DrinkResult key={drink.id} drink={drink} city={city} fxJpy={fxJpy} initialYen={yen} onYen={onYen} />
        <button
          type="button"
          onClick={() => {
            if (l.drink) return reject(true);
            setPickId(null);
            onLine(index, null);
          }}
          className="mt-1 block py-2 text-sm text-muted underline"
        >
          {l.drink ? "이 술이 아니에요" : "다른 술로 고르기"}
        </button>
      </li>
    );
  }
  if (!none && l.choices.length > 0) {
    return (
      <li className="rounded-xl border border-line p-3">
        <p className="font-bold">{l.readName}</p>
        <p className="mt-1 text-sm text-muted">어떤 술인지 골라 주세요.</p>
        <div className="mt-2 flex flex-col gap-1.5 text-sm">
          {l.choices.map((c) => (
            <button key={c.id} type="button" onClick={() => setPickId(c.id)} className="rounded-lg bg-card px-3 py-2.5 text-left font-semibold">
              {c.nameKo} <span className="text-xs font-normal text-muted">{c.volumeMl}ml</span>
            </button>
          ))}
          <button type="button" onClick={() => reject(true)} className="px-3 py-2 text-left text-muted underline">
            이 중에 없어요
          </button>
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
        initialYen={yen}
        onYen={onYen}
      />
      {none && (
        <button type="button" onClick={() => reject(false)} className="mt-1 block py-2 text-sm text-muted underline">
          되돌리기
        </button>
      )}
    </li>
  );
}

const plain = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
const MAX_SHOWN = 8;

function ByName({ inputRef, city, names, onPick }: { inputRef: React.RefObject<HTMLInputElement | null>; city: City; names: NameItem[]; onPick: (d: DrinkInfo) => void }) {
  const id = useId();
  const [q, setQ] = useState("");
  const [state, setState] = useState<{ busy: string | null; error: string | null }>({ busy: null, error: null });
  const key = plain(q);
  const hits = key ? names.filter((i) => plain(`${i.nameKo}${i.nameJa ?? ""}`).includes(key)) : [];
  const pick = async (drinkId: string) => {
    setState({ busy: drinkId, error: null });
    try {
      onPick(await fetchDrink(drinkId, city));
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
      <input ref={inputRef} id={id} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" placeholder="예: 야마자키" className="field mt-2 w-full scroll-mt-40" />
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
