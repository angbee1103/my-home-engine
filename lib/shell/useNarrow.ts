"use client";

/**
 * 폰 폭인가(640px 이하 — 시안 모바일 보드의 폭 · app/globals.css의 @media와 같은 값).
 * 화면 하나 = 코드 하나라서(2장 6번) 대부분은 CSS가 갈라요. 개수 · 비율처럼 자료가 달라지는 곳만 이것을 써요
 * (한 쪽 개수 PER_PAGE의 PC / 모바일 · 대표 이미지의 4:3 / 1:1).
 */

import { useSyncExternalStore } from "react";

const QUERY = "(max-width: 640px)";

function subscribe(fn: () => void): () => void {
  const m = window.matchMedia(QUERY);
  m.addEventListener("change", fn);
  return () => m.removeEventListener("change", fn);
}

export function useNarrow(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
}
