"use client";

// 상세 → 목록. 목록에서 카드를 눌러 왔으면 뒤로 가기로 돌아가 보던 자리를 지킨다 (약 1,000종 목록이라 자리를 잃으면 다시 찾아야 한다).
import Link from "next/link";
import { useRouter } from "next/navigation";

const KEY = "sadodae:from-list";

/** 목록에서 상세 링크를 누를 때 부른다. */
export function rememberListLink(href: string) {
  try {
    window.sessionStorage.setItem(KEY, href);
  } catch {}
}

export function BackLink({ href }: { href: string }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      onClick={(e) => {
        let from: string | null = null;
        try {
          from = window.sessionStorage.getItem(KEY);
          window.sessionStorage.removeItem(KEY);
        } catch {}
        // 상세에서 도시를 바꿨거나 주소로 바로 들어왔으면 보통 링크로 간다
        if (from !== window.location.pathname + window.location.search) return;
        e.preventDefault();
        router.back();
      }}
      className="-ml-1 inline-flex min-h-10 items-center px-1 text-sm font-semibold text-muted"
    >
      ← 목록
    </Link>
  );
}
