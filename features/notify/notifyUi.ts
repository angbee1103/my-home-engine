/**
 * 알림 창 · 알림 설정 창을 여닫는 손잡이(F22) — 창은 맨 바깥 틀에 하나씩만 있어요(NotifyHost).
 * 메뉴줄 · 모바일 머리줄의 종 모양 · 내 정보의 [알림 설정] · 기기 알림 첫 안내 줄이 같은 창을 열어요.
 * 저장하지 않는 "지금 화면에서만"의 값이에요.
 */

import { useSyncExternalStore } from "react";

export type SetTab = "kind" | "how" | "dnd";
type State = { bell: boolean; settings: SetTab | null };

let state: State = { bell: false, settings: null };
const listeners = new Set<() => void>();

function set(next: State): void {
  state = next;
  for (const fn of [...listeners]) fn();
}

export function openBell(): void {
  set({ bell: true, settings: null });
}

export function openNotifySettings(tab: SetTab = "kind"): void {
  set({ bell: false, settings: tab });
}

export function closeNotify(): void {
  set({ bell: false, settings: null });
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

const SERVER: State = { bell: false, settings: null };

export function useNotifyUi(): State {
  return useSyncExternalStore(subscribe, () => state, () => SERVER);
}
