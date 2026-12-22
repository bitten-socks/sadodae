"use client";

// 담기: 이 기기 브라우저(localStorage)에만 저장한다. 로그인 없음 (2026-12-21 사용자 결정).
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import type { CartLine } from "@/web/dutyFree";

const KEY = "sadodae:cart:v1";
const EMPTY: CartLine[] = [];

let cache: { raw: string | null; lines: CartLine[] } = { raw: null, lines: EMPTY };
const listeners = new Set<() => void>();

function isLine(x: unknown): x is CartLine {
  const l = x as CartLine;
  return (
    !!l &&
    typeof l.key === "string" &&
    typeof l.productId === "string" &&
    typeof l.nameKo === "string" &&
    typeof l.volumeMl === "number" &&
    typeof l.yen === "number" &&
    (l.yen > 0 || (typeof l.won === "number" && l.won > 0) || (typeof l.usd === "number" && l.usd > 0)) &&
    typeof l.taxIncluded === "boolean" &&
    typeof l.taxRefund === "boolean" &&
    (l.domesticKrw === null || typeof l.domesticKrw === "number")
  );
}

function read(): CartLine[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return EMPTY;
  }
  if (raw === cache.raw) return cache.lines;
  let lines: CartLine[] = EMPTY;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    lines = Array.isArray(parsed) ? parsed.filter(isLine) : EMPTY;
  } catch {
    lines = EMPTY;
  }
  cache = { raw, lines };
  return lines;
}

function write(lines: CartLine[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(lines));
  } catch {
    // 저장이 막힌 브라우저(사생활 보호 모드 등)에서는 이번 화면에서만 유지
    cache = { raw: cache.raw, lines };
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

interface CartApi {
  lines: CartLine[];
  ready: boolean; // 서버 렌더링 중에는 false (담은 내용을 아직 모름)
  add: (line: Omit<CartLine, "key">) => void;
  update: (key: string, patch: Partial<Omit<CartLine, "key">>) => void;
  remove: (key: string) => void;
  clear: () => void;
}

const CartContext = createContext<CartApi | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const lines = useSyncExternalStore(subscribe, read, () => EMPTY);
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const add = useCallback((line: Omit<CartLine, "key">) => {
    write([...read(), { ...line, key: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}` }]);
  }, []);
  const update = useCallback((key: string, patch: Partial<Omit<CartLine, "key">>) => {
    write(read().map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }, []);
  const remove = useCallback((key: string) => write(read().filter((l) => l.key !== key)), []);
  const clear = useCallback(() => write([]), []);
  const api = useMemo(() => ({ lines, ready, add, update, remove, clear }), [lines, ready, add, update, remove, clear]);
  return <CartContext.Provider value={api}>{children}</CartContext.Provider>;
}

export function useCart(): CartApi {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart는 CartProvider 안에서만 쓸 수 있습니다");
  return ctx;
}
