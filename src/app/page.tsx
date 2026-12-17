import Link from "next/link";

// 임시 첫 화면. 3단계(웹 MVP)에서 적정가 리스트로 바뀐다.
export default function Home() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-5 py-12">
      <p className="text-sm text-neutral-500">사도돼 (가제)</p>
      <h1 className="mt-2 text-2xl font-bold leading-snug">
        일본 여행에서
        <br />
        지금 사기 좋은 술
      </h1>
      <p className="mt-3 text-neutral-600 dark:text-neutral-400">
        스크롤만으로 국내보다 싸게 살 수 있는 술을 찾는 서비스를 준비하고 있어요.
      </p>
      <Link
        href="/catalog"
        className="mt-8 inline-block rounded-lg bg-neutral-900 px-4 py-3 text-sm font-medium text-white dark:bg-white dark:text-neutral-900"
      >
        카탈로그 100종 보기
      </Link>
    </main>
  );
}
