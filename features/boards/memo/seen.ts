"use client";

/**
 * 메모 타래를 어디까지 봤나(목록의 "새 N" · 타래의 "새" 딱지와 "새로 이어진 메모 N개 ↓").
 *
 * - **승인된 사람**(멤버 · 공동 작성자 · 주인 · 세계 전용 멤버)은 **사람마다 서버에** 둬요(백엔드 B7 · 25 문서 3장 조각) —
 *   문이 목록 · 글에 `memo.seen`(본 곳)을 실어 주고, 타래를 열면 `memo_seen` 문으로 적어요. 다른 기기에서도 같은 "새 N"이에요.
 *   본 적이 없는 타래는 "승인한 때"가 본 곳이에요(그 뒤에 남이 이은 낱장이 새것).
 *   적은 뒤에는 이 탭에서 바로 보이게 덧칠해 두고(overlay), 목록 · 글의 받아 둔 자료는 "낡음"으로만 표시해요(다시 받는 호출 0 —
 *   다음에 그 화면을 열 때 새로 받아요 · 24 문서 R7).
 * - **손님 쪽**(문이 `memo.seen`을 안 실어 줌)은 지금처럼 **이 기기에만** 둬요 — 처음 여는 타래는 "새"가 없어요.
 *   사람마다 다른 것이라 로그아웃 · 보는 사람 바꾸기 때 지워요(LOCAL_KEYS.memoSeen · personal — X1-80).
 * - 저장소가 막혀 있으면 이 탭 안에서만 기억해요.
 */

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import { useBellLess } from "@/features/notify/useNoticed";
import { memo_seen } from "@/lib/data";
import { useViewer } from "@/lib/data/useDoor";
import { LOCAL_KEYS } from "@/lib/config/keys";

type Seen = Record<string, string>;
const KEY = LOCAL_KEYS.memoSeen.name;
const listeners = new Set<() => void>();
let memory: Seen = {};
let cacheRaw: string | null = null;
let cache: Seen = {};
/** 서버에 적은 본 곳의 덧칠(이 탭 · "사람:타래" → 때) */
const overlay = new Map<string, string>();
let overlayRev = 0;

function read(): Seen {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw === cacheRaw) return cache;
    cacheRaw = raw;
    const v = raw ? (JSON.parse(raw) as unknown) : {};
    cache = v && typeof v === "object" && !Array.isArray(v) ? (v as Seen) : {};
    return cache;
  } catch {
    return memory;
  }
}

function notify(): void {
  for (const fn of listeners) fn();
}

/** 이 기기에 둔 본 곳(손님 쪽 · 없으면 null) */
export function seenAt(postId: string): string | null {
  if (typeof window === "undefined") return null;
  const v = read()[postId];
  return typeof v === "string" ? v : null;
}

/** 이 기기에 봤다고 적어요(마지막 낱장의 때 · 더 옛것으로는 안 되돌려요) — 손님 쪽 */
export function markSeen(postId: string, at: string | null): void {
  if (typeof window === "undefined" || !at) return;
  const cur = read();
  if (cur[postId] && cur[postId] >= at) return;
  const next = { ...cur, [postId]: at };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    memory = next;
  }
  notify();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

function snapshot(): string {
  try {
    return `${overlayRev}|${window.localStorage.getItem(KEY) ?? ""}`;
  } catch {
    return `${overlayRev}|${JSON.stringify(memory)}`;
  }
}

const later = (a: string | null | undefined, b: string | null | undefined): string | null => (a && b ? (a > b ? a : b) : (a ?? b ?? null));

/**
 * 본 곳을 묻는 함수 — server = 문이 실어 준 본 곳(memo.seen · 없으면 손님 쪽이라 이 기기의 것).
 * 본 곳이 바뀌면 다시 그려요.
 */
export function useSeen(): (postId: string, server?: string) => string | null {
  useSyncExternalStore(subscribe, snapshot, () => "");
  const me = useViewer().data;
  const who = me?.ok ? me.data.id : null;
  return useCallback((postId: string, server?: string) => (server === undefined ? seenAt(postId) : later(server, overlay.get(`${who}:${postId}`))), [who]);
}

/**
 * 봤다고 적는 함수 — server = 이 타래에 문이 본 곳을 실어 줬나(승인된 사람). 서버면 memo_seen 문으로 적고 이 탭에 덧칠,
 * 아니면 이 기기에 적어요. 이미 그 때까지 봤으면 아무것도 안 해요(문을 부르지 않아요).
 */
export function useMarkSeen(): (postId: string, at: string | null, server?: string) => void {
  const qc = useQueryClient();
  const bell = useBellLess();
  const me = useViewer().data;
  const who = me?.ok ? me.data.id : null;
  return useCallback(
    (postId: string, at: string | null, server?: string) => {
      if (!at) return;
      if (server === undefined || !who) {
        markSeen(postId, at);
        return;
      }
      const key = `${who}:${postId}`;
      const cur = later(server, overlay.get(key));
      if (cur && cur >= at) return;
      overlay.set(key, at);
      overlayRev++;
      notify();
      void memo_seen(postId, at)
        .then((res) => {
          if (!res.ok) return;
          // 목록 · 글의 받아 둔 자료는 낡음으로만(지금 다시 받지 않아요 — 다음에 열 때 새로)
          void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "door" && (q.queryKey[2] === "list_posts" || q.queryKey[2] === "get_post"), refetchType: "none" });
          bell(res.data.noticed ?? 0); // 서버가 이 타래의 알림도 읽음으로 바꿨어요
        })
        .catch(() => undefined);
    },
    [qc, who, bell],
  );
}

/** 남이 쓴 낱장 가운데 본 뒤에 생긴 것의 수(본 곳이 없으면 = 0) */
export function freshCount(others: string[], seen: string | null): number {
  if (!seen) return 0;
  return others.filter((at) => at > seen).length;
}
