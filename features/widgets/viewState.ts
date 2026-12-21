"use client";

/**
 * 위젯 창의 "그 사람 화면에서만" 상태(D4 5-2) — 잠깐 닫음(×) · 줄이기 · 크게 보기 · 안쪽 스크롤 켬
 * · **내 화면에서만 옮긴 자리 · 크기**(확정 2026-12-05 — 손님 · 주인 누구나 서랍이 꺼져 있어도 바탕화면의 위젯을
 *   끌어 옮기고 모서리로 크기를 바꿔요. 새로고침하면 원래 배치로. 서랍에서 저장한 배치 = 처음 들어온 사람이 보는 모습).
 *
 * - 저장하지 않아요(서버 · 기기 저장소 어디에도). 새로 고치면 처음으로 돌아와요(시안 8-27 "새로고침하면 다시 나와요").
 * - 홈 안에서 화면을 옮겼다 돌아와도 남아 있게 모듈 하나에 둬요(맨 바깥 틀이 안 다시 만들어지는 것과 같은 생각).
 * - 보는 사람이 바뀌면 비워요(X1-80과 같은 생각 — 앞 사람의 화면 상태가 남지 않게).
 */

import { useSyncExternalStore } from "react";
import { subscribeSession } from "@/lib/data/session";
import { DRAWER_FLASH } from "@/lib/config/limits";

type State = {
  closed: ReadonlySet<string>;
  min: ReadonlySet<string>;
  max: string | null;
  /** 한 번 눌러 안쪽이 스크롤되는 위젯(시안 10-6 "스크롤은 위젯을 한 번 눌러야") */
  active: string | null;
  /** 찾기로 반짝이는 위젯 */
  flash: string | null;
  /** 내 화면에서만 옮긴 자리 · 폭 · 겹침(서랍을 열면 비워요 — 서랍은 원래 배치를 고치는 곳) */
  local: ReadonlyMap<string, LocalPlace>;
};

export type LocalPlace = { x: number; y: number; w: number; z: number };

const EMPTY: State = { closed: new Set(), min: new Set(), max: null, active: null, flash: null, local: new Map() };
let state: State = EMPTY;
/** 내 화면에서 앞으로 올린 위젯의 겹침 번호(저장된 겹침보다 늘 위) */
let zTop = 100000;
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  for (const fn of [...listeners]) fn();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

subscribeSession(() => set(EMPTY));

export function useWidgetView(): State {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

function toggled(s: ReadonlySet<string>, id: string, on: boolean): Set<string> {
  const n = new Set(s);
  if (on) n.add(id);
  else n.delete(id);
  return n;
}

let flashTimer: ReturnType<typeof setTimeout> | null = null;

export const widgetView = {
  closeTemp: (id: string) => set({ closed: toggled(state.closed, id, true), max: state.max === id ? null : state.max }),
  reopen: (id: string) => set({ closed: toggled(state.closed, id, false) }),
  toggleMin: (id: string) => set({ min: toggled(state.min, id, !state.min.has(id)), max: state.max === id ? null : state.max }),
  toggleMax: (id: string) => set({ max: state.max === id ? null : id, min: toggled(state.min, id, false) }),
  restoreMax: () => set({ max: null }),
  activate: (id: string | null) => {
    if (state.active !== id) set({ active: id });
  },
  flash: (id: string) => {
    set({ flash: id, closed: toggled(state.closed, id, false), min: toggled(state.min, id, false) });
    if (flashTimer) clearTimeout(flashTimer);
    flashTimer = setTimeout(() => set({ flash: null }), DRAWER_FLASH.ms);
  },
  /** 내 화면에서만 옮기기 · 크기 바꾸기(저장 안 됨) — base는 지금 그려진 자리 */
  place: (id: string, base: Omit<LocalPlace, "z">, patch: Partial<Omit<LocalPlace, "z">>) => {
    const n = new Map(state.local);
    const cur = n.get(id);
    n.set(id, { ...base, ...cur, ...patch, z: cur?.z ?? ++zTop });
    set({ local: n });
  },
  /** 내 화면에서 맨 앞으로 */
  front: (id: string, base: Omit<LocalPlace, "z">) => {
    const cur = state.local.get(id);
    if (cur && cur.z === zTop) return;
    const n = new Map(state.local);
    n.set(id, { ...base, ...cur, z: ++zTop });
    set({ local: n });
  },
  /** 내 화면에서 옮긴 것을 모두 원래 배치로 */
  clearLocal: () => {
    if (state.local.size) set({ local: new Map() });
  },
  /** 시험 · 확인용 */
  _reset: () => set(EMPTY),
};
