import Image from "next/image";
import Link from "next/link";
import { chartPoints, type CardPrice, type Point } from "@/web/pricing";

export function Notice({ title, body }: { title: string; body: string }) {
  return (
    <div className="mt-6 rounded-xl bg-card p-5 text-sm">
      <p className="text-base font-bold">{title}</p>
      <p className="mt-1 text-muted">{body}</p>
    </div>
  );
}

export function loadFailNotice(reason: "no_db" | "error") {
  return reason === "no_db" ? (
    <Notice title="DB가 연결되지 않았어요" body="DATABASE_URL 환경변수를 설정하면 가격이 보여요." />
  ) : (
    <Notice title="가격을 불러오지 못했어요" body="잠시 뒤 다시 열어 주세요." />
  );
}

export function Chip({ href, active, replace, children }: { replace?: boolean; href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      replace={replace}
      aria-current={active ? "true" : undefined}
      className={`shrink-0 rounded-full border px-3 py-1.5 text-[13px] font-semibold ${active ? "border-ink bg-ink text-paper" : "border-outline bg-paper text-ink"}`}
    >
      {children}
    </Link>
  );
}

/** 밑줄 탭: 큰 갈래(품목·도시) 고르기. 필터는 Chip을 쓴다. */
export function Tab({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      replace
      aria-current={active ? "true" : undefined}
      className={`flex h-11 shrink-0 items-center border-b-2 px-2.5 text-[15px] ${active ? "border-ink font-bold" : "border-transparent text-muted"}`}
    >
      {children}
    </Link>
  );
}

/** 큰 가격 아래의 비교 줄 (cardPrice) */
export function PriceLines({ lines }: { lines: CardPrice["lines"] }) {
  return lines.map((l) => (
    <p key={l.text} className={`text-[13px] ${l.good ? "font-semibold text-accent" : "text-muted"}`}>
      {l.text}
    </p>
  ));
}

/** 제품 이미지 (출처 사이트 이미지, Vercel이 캐시). 없으면 빈 상자. */
export function Thumb({ src, alt, width = 60, height = 76, onCard = false }: { src: string | null; alt: string; width?: number; height?: number; onCard?: boolean }) {
  return (
    <div
      className={`relative isolate shrink-0 overflow-hidden rounded-lg dark:bg-white ${onCard ? "bg-paper" : "bg-card"}`}
      style={{ width, height }}
    >
      {/* 상품 사진은 흰 바탕이라 회색 칸과 겹쳐 바탕을 지운다 */}
      {src ? <Image src={src} alt={alt} fill sizes={`${width}px`} className="object-contain p-1 mix-blend-multiply" /> : <BottleIcon />}
    </div>
  );
}

function BottleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="absolute inset-0 m-auto size-7 text-[#9a8f80]" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10 3h4v5l2 3v10H8V11l2-3zM8 14h8" />
    </svg>
  );
}

/** "신라면세점 https://…" → 출처 이름과 링크. */
export function parseImageSource(s: string | null): { name: string; url: string | null } | null {
  if (!s) return null;
  const m = s.match(/^(.*?)\s+(https?:\/\/\S+)$/);
  return m ? { name: m[1], url: m[2] } : { name: s, url: null };
}

/** 두 줄(엔화 면세가·원화) 또는 한 줄 시세 그래프. 값 축은 줄마다 따로 맞춘다. */
export function LineChart({
  series,
  height = 96,
}: {
  series: { label: string; points: Point[]; className: string; format: (n: number) => string }[];
  height?: number;
}) {
  const width = 320;
  return (
    <figure className="mt-2">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-24 w-full" role="img" aria-label={series.map((s) => s.label).join(", ")}>
        {series.map((s) => (
          <polyline
            key={s.label}
            points={chartPoints(s.points, width, height)}
            fill="none"
            strokeWidth={2}
            strokeLinejoin="round"
            className={s.className}
          />
        ))}
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {series.map((s) => {
          const v = s.points.map((p) => p.value);
          return (
            <span key={s.label}>
              {s.label} {s.format(Math.min(...v))}~{s.format(Math.max(...v))}
            </span>
          );
        })}
      </figcaption>
    </figure>
  );
}
