"use client";

import { useEffect, useRef } from "react";

/** 필터를 바꾸면 새 목록의 처음부터 보여 준다. 뒤로 가기로 돌아온 때는 보던 자리를 그대로 둔다. */
export function ScrollTopOnChange({ watch }: { watch: string }) {
  const prev = useRef(watch);
  useEffect(() => {
    if (prev.current === watch) return;
    prev.current = watch;
    window.scrollTo(0, 0);
  }, [watch]);
  return null;
}
