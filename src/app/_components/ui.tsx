import Image from "next/image";
import Link from "next/link";
import { chartPoints, type Point } from "@/web/pricing";

export function Notice({ title, body }: { title: string; body: string }) {
  return (
    <div className="mt-6 rounded-xl bg-neutral-100 p-5 text-sm dark:bg-neutral-900">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-neutral-600 dark:text-neutral-400">{body}</p>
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
      className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${
        active
          ? "bg-neutral-900 font-medium text-white dark:bg-white dark:text-neutral-900"
          : "bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
      }`}
    >
      {children}
    </Link>
  );
}

/** 제품 이미지 (출처 사이트 이미지, Vercel이 캐시). 없으면 빈 상자. */
export function Thumb({ src, alt, size = 56 }: { src: string | null; alt: string; size?: number }) {
  return (
    <div
      className="relative shrink-0 overflow-hidden rounded-md bg-neutral-100 dark:bg-neutral-800"
      style={{ width: size, height: size }}
    >
      {src && <Image src={src} alt={alt} fill sizes={`${size}px`} className="object-contain" />}
    </div>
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
      <figcaption className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500">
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
