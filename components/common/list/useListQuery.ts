"use client";

/**
 * 목록의 쪽 번호 · 검색어 · 태그 · 정렬을 주소(?page= ?q= ?tag= ?sort=)에 담아요(CLAUDE.md 6장 "상태 유지").
 * 목록 → 글 보기 → 뒤로 가기를 해도, 새로 고쳐도 같은 쪽 · 같은 거르기에 있어요.
 *
 * - 주소를 바꿀 때 화면을 통째로 새로 열지 않아요(history.replaceState — 브금이 안 끊기게 · D4 11장 15번).
 * - 다른 칸(?tab= 같은 것)은 건드리지 않아요.
 * - 검색어 · 태그 · 정렬을 바꾸면 1쪽으로 돌아가요(시안 2-1).
 */

import { useCallback, useSyncExternalStore } from "react";

export type ListQuery = { page: number; q: string; tag: string; sort: string };
export type ListQueryApi = ListQuery & { set: (patch: Partial<ListQuery>) => void };

const EVENT = "v2:url";

/**
 * 같은 화면 안에서 주소만 바뀌는 것(Next의 Link · router가 부르는 history.pushState / replaceState)도 알아채려고,
 * 두 함수를 한 번만 감싸 바뀔 때마다 알림을 보내요(원래 일은 그대로 해요). popstate(뒤로 가기)는 브라우저가 알려 줘요.
 */
let watching = false;
function watchHistory() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  for (const name of ["pushState", "replaceState"] as const) {
    const original = window.history[name].bind(window.history);
    window.history[name] = (...args: Parameters<History["pushState"]>) => {
      original(...args);
      queueMicrotask(() => window.dispatchEvent(new Event(EVENT)));
    };
  }
}

function subscribe(fn: () => void): () => void {
  watchHistory();
  window.addEventListener("popstate", fn);
  window.addEventListener(EVENT, fn);
  return () => {
    window.removeEventListener("popstate", fn);
    window.removeEventListener(EVENT, fn);
  };
}

const getSearch = () => window.location.search;
const getServerSearch = () => "";

/** 주소의 칸을 바꿔요(빈 값이면 칸을 지움). 같은 화면 안에서만 — 통째로 새로 열지 않아요 */
export function replaceQuery(patch: Record<string, string | null>): void {
  const u = new URL(window.location.href);
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === "") u.searchParams.delete(k);
    else u.searchParams.set(k, v);
  }
  if (u.href === window.location.href) return;
  window.history.replaceState(window.history.state, "", u);
  window.dispatchEvent(new Event(EVENT)); // 감싸기 전에 불려도 알도록 한 번 더(같은 값이면 다시 그리지 않아요)
}

/** 지금 주소의 칸 하나(주소가 바뀌면 다시 그려요) */
export function useQueryParam(name: string): string {
  const search = useSyncExternalStore(subscribe, getSearch, getServerSearch);
  return new URLSearchParams(search).get(name) ?? "";
}

export function useListQuery(): ListQueryApi {
  const search = useSyncExternalStore(subscribe, getSearch, getServerSearch);
  const sp = new URLSearchParams(search);
  const page = Math.max(1, Math.floor(Number(sp.get("page")) || 1));
  const q = sp.get("q") ?? "";
  const tag = sp.get("tag") ?? "";
  const sort = sp.get("sort") ?? "";

  const set = useCallback((patch: Partial<ListQuery>) => {
    const resetPage = "q" in patch || "tag" in patch || "sort" in patch;
    const next: Record<string, string | null> = {};
    if (patch.q !== undefined) next.q = patch.q;
    if (patch.tag !== undefined) next.tag = patch.tag;
    if (patch.sort !== undefined) next.sort = patch.sort;
    if (patch.page !== undefined) next.page = patch.page > 1 ? String(patch.page) : null;
    else if (resetPage) next.page = null;
    replaceQuery(next);
  }, []);

  return { page, q, tag, sort, set };
}
