"use client";

// 담기: 이 기기 브라우저(localStorage)에만 저장한다. 로그인 없음 (2026-12-21 사용자 결정).
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import type { CartLine } from "@/web/dutyFree";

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

/** localStorage의 목록 하나. 다른 탭에서 바꾼 것도 따라간다. */
function listStore<T>(key: string, isItem: (x: unknown) => x is T) {
  const EMPTY: T[] = [];
  let cache: { raw: string | null; items: T[] } = { raw: null, items: EMPTY };
  const listeners = new Set<() => void>();
  return {
    empty: () => EMPTY,
    read(): T[] {
      let raw: string | null = null;
      try {
        raw = window.localStorage.getItem(key);
      } catch {
        return cache.items;
      }
      if (raw === cache.raw) return cache.items;
      let items = EMPTY;
      try {
        const parsed: unknown = raw ? JSON.parse(raw) : [];
        items = Array.isArray(parsed) ? parsed.filter(isItem) : EMPTY;
      } catch {
        items = EMPTY;
      }
      cache = { raw, items };
      return items;
    },
    write(items: T[]) {
      try {
        window.localStorage.setItem(key, JSON.stringify(items));
      } catch {
        // 저장이 막힌 브라우저(사생활 보호 모드 등)에서는 이번 화면에서만 유지
        cache = { raw: cache.raw, items };
      }
      listeners.forEach((l) => l());
    },
    subscribe(cb: () => void) {
      listeners.add(cb);
      const onStorage = (e: StorageEvent) => {
        if (e.key === key) cb();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(cb);
        window.removeEventListener("storage", onStorage);
      };
    },
  };
}
const cart = listStore("sadodae:cart:v1", isLine);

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
  const lines = useSyncExternalStore(cart.subscribe, cart.read, cart.empty);
  const ready = useSyncExternalStore(
    cart.subscribe,
    () => true,
    () => false,
  );
  const add = useCallback((line: Omit<CartLine, "key">) => {
    cart.write([...cart.read(), { ...line, key: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}` }]);
  }, []);
  const update = useCallback((key: string, patch: Partial<Omit<CartLine, "key">>) => {
    cart.write(cart.read().map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }, []);
  const remove = useCallback((key: string) => cart.write(cart.read().filter((l) => l.key !== key)), []);
  const clear = useCallback(() => cart.write([]), []);
  const api = useMemo(() => ({ lines, ready, add, update, remove, clear }), [lines, ready, add, update, remove, clear]);
  return <CartContext.Provider value={api}>{children}</CartContext.Provider>;
}

export function useCart(): CartApi {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart는 CartProvider 안에서만 쓸 수 있습니다");
  return ctx;
}
