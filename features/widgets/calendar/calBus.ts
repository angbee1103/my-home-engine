/**
 * 캘린더 위젯 안 ↔ 설정 탭이 같이 보는 "지금 화면에서만"의 값(F17 ② · 저장하지 않아요).
 * - ym: 위젯이 지금 보여 주는 달(설정 › 일정 · 사진 탭이 "이달"로 써요 — 시안 8-7의 패널이 위젯과 같은 달을 봐요)
 * - armed: 설정 › 스티커에서 고른 스티커(그다음 위젯의 날짜를 누르면 붙어요 — 시안 8-7 "보관함에서 고르고 날짜를 누르면 붙음")
 * 위젯 번호마다 따로예요. 새로 고치면 처음(이달 · 고른 스티커 없음)으로.
 */

import { useSyncExternalStore } from "react";
import { todayKey } from "@/lib/widgets/ddayMath";

type State = { ym: string; armed: string | null };
const states = new Map<string, State>();
const listeners = new Map<string, Set<() => void>>();

const initial = (): State => ({ ym: todayKey().slice(0, 7), armed: null });

export function calState(id: string): State {
  let s = states.get(id);
  if (!s) {
    s = initial();
    states.set(id, s);
  }
  return s;
}

export function setCal(id: string, patch: Partial<State>): void {
  const cur = calState(id);
  const next = { ...cur, ...patch };
  if (next.ym === cur.ym && next.armed === cur.armed) return;
  states.set(id, next);
  for (const fn of [...(listeners.get(id) ?? [])]) fn();
}

function subscribe(id: string, fn: () => void): () => void {
  const set = listeners.get(id) ?? new Set<() => void>();
  set.add(fn);
  listeners.set(id, set);
  return () => {
    set.delete(fn);
  };
}

/** 이 위젯의 지금 값 */
export function useCal(id: string): State {
  return useSyncExternalStore(
    (fn) => subscribe(id, fn),
    () => calState(id),
    () => calState(id),
  );
}
