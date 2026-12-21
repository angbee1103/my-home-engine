/**
 * "내 화면에서만" 구경하는 테마(D4 5-1 테마 ▾ · 00 문서 10-19 결정 (다)).
 *
 * - 대표 테마를 바꿀 수 없는 사람이 테마를 누르면 그 사람 화면에서만 바뀌어요. 서버에는 아무것도 안 가요.
 * - 이 탭(sessionStorage · LOCAL_KEYS.themeView)에만 남아요. 사람마다 다른 것이라
 *   로그아웃 · 보는 사람 바꾸기 때 지워져서 대표 테마로 돌아가요(lib/data/session.ts — X1-80).
 */

import { useSyncExternalStore } from "react";
import { LOCAL_KEYS } from "@/lib/config/keys";
import { subscribeSession } from "@/lib/data/session";

let memory: string | null = null;
const listeners = new Set<() => void>();

export function getThemeView(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(LOCAL_KEYS.themeView.name);
  } catch {
    return memory;
  }
}

export function setThemeView(id: string | null): void {
  memory = id;
  try {
    if (id === null) window.sessionStorage.removeItem(LOCAL_KEYS.themeView.name);
    else window.sessionStorage.setItem(LOCAL_KEYS.themeView.name, id);
  } catch {
    /* 메모리에만 */
  }
  for (const fn of [...listeners]) fn();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  const off = subscribeSession(() => {
    memory = null;
    fn();
  });
  return () => {
    listeners.delete(fn);
    off();
  };
}

export function useThemeView(): string | null {
  return useSyncExternalStore(subscribe, getThemeView, () => null);
}
