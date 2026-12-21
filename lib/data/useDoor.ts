"use client";

/**
 * 화면이 문을 부르는 길 — TanStack Query로 같은 자료를 짧은 사이에 다시 부르지 않게 해요.
 *
 * 자료 열쇠에 "보는 사람 판 번호"를 넣어요(23 문서 10장 C). 보는 사람이 바뀌면 판 번호가 올라가서
 * 옛 사람의 자료가 새 사람의 화면에 잠깐이라도 보이는 일이 없어요(X1-80).
 */

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useSyncExternalStore } from "react";
import { can, type Action } from "@/lib/auth/can";
import type { Answer, Viewer } from "@/lib/auth/types";
import { get_viewer } from "./index";
import { sessionVersion, subscribeSession } from "./session";
import type { Result, ViewerInfo } from "./types";

export function useSessionVersion(): number {
  return useSyncExternalStore(subscribeSession, sessionVersion, () => 0);
}

/**
 * 문 하나를 불러요. name과 args가 자료 열쇠가 돼요.
 * fresh = 화면을 열 때마다 새로 받아요(다른 기기에서 바뀌었을 수 있는 자료 — 쓰던 글을 다른 기기에서 이어 쓰기 · 백엔드 B6).
 */
export function useDoor<T>(name: string, args: readonly unknown[], fn: () => Promise<Result<T>>, enabled = true, fresh = false) {
  const version = useSessionVersion();
  // fn에 TanStack의 물음 정보(queryKey · signal …)를 넘기지 않아요 — 그대로 넘기면 문의 인자로 서버까지 실려 가요(B16 실측)
  return useQuery({ queryKey: ["door", version, name, ...args], queryFn: () => fn(), enabled, ...(fresh ? { staleTime: 0, refetchOnMount: "always" as const } : {}) });
}

/** 지금 보는 사람 */
export function useViewer() {
  return useDoor<ViewerInfo>("get_viewer", [], get_viewer);
}

/** 권한 함수에 넘길 보는 사람(아직 모르면 손님으로 그려요 — 모를 때는 늘 좁은 쪽) */
export function toViewer(info: ViewerInfo | undefined): Viewer {
  if (!info) return { id: null, role: "guest", delegate: {} as Viewer["delegate"] };
  return { id: info.id, role: info.role, delegate: info.delegate, keepLogin: info.keepLogin };
}

/** 화면에서 권한을 묻는 손잡이 — 늘 can() 하나를 거쳐요 */
export function useCan(): (action: Action, ...target: unknown[]) => Answer {
  const { data } = useViewer();
  const v = toViewer(data?.ok ? data.data : undefined);
  return (action, ...target) => (can as (v: Viewer, a: Action, ...t: unknown[]) => Answer)(v, action, ...target);
}

/**
 * 같은 사람인 채로 자료가 바뀌었을 때(글을 지움 · 올림 · 비밀번호를 풂) 화면의 자료를 다시 받아요.
 * 다시 받는 동안 지금 화면은 그대로 둬요(편집 모드 · 고른 것이 풀리지 않게).
 * 사람이 바뀌었을 때는 이것이 아니라 notifySessionChanged()예요(옛 사람의 자료를 한순간도 안 보여 줌 — X1-80).
 */
export function useRefreshDoors(): () => Promise<void> {
  const qc = useQueryClient();
  // 기다리면(await) 지금 화면에 쓰이는 자료를 다 다시 받은 뒤에 끝나요 — 기다리지 않고 불러도 돼요
  return useCallback(() => qc.invalidateQueries({ queryKey: ["door"] }).catch(() => undefined), [qc]);
}
