"use client";

/**
 * 스티커 보관함(F19) — 바탕화면의 붙인 스티커 · 보관함 창 · 설정 패널이 같이 보는 "이 화면에서만" 상태.
 *
 * - sel = 고른 붙인 스티커(손잡이 · [맨 앞] … 이 보임 · 설정 패널의 크기 · 돌리기 막대가 이것을 고쳐요)
 * - over = 끄는 동안 · 막대를 미는 동안의 값(문에 저장하기 전 — 저장이 끝나고 새 목록이 들어오면 지워요)
 * - hiddenAll = [붙인 스티커 모두 떼기] 뒤 알림이 떠 있는 동안 숨긴 테마(D4 3-1 나 — 알림이 사라지면 진짜로 떼요)
 * - hiddenStickers = 보관함에서 지우기 뒤 알림이 떠 있는 동안 숨긴 스티커(보관함 창 · 바탕화면 둘 다에서)
 * - ghost = 보관함에서 끌어 오는 동안 손가락 · 마우스를 따라오는 그림(화면 좌표)
 * - local · localAdded · localGone = **내 화면에서만** 옮기고 · 돌리고 · 키우고 · 붙이고 · 뗀 스티커(확정 2026-12-06 —
 *   위젯과 똑같이 누구나 서랍이 꺼져 있어도 붙인 스티커를 만지고 보관함에서 꺼내 붙여요. 새로고침하면 원래대로.
 *   서랍을 열면 비워요 — 서랍은 처음 들어온 사람이 보는 모습을 고치는 곳).
 * 저장하지 않아요(서버 · 기기 저장소 어디에도). 보는 사람이 바뀌면 비워요(X1-80과 같은 생각).
 */

import { useSyncExternalStore } from "react";
import { subscribeSession } from "@/lib/data/session";
import type { ImageRef } from "@/lib/media/refs";
import type { PlacedStickerItem } from "@/lib/data/types";

export type PlacedPatch = Partial<Pick<PlacedStickerItem, "x" | "y" | "w" | "rot" | "flip">>;
/** 내 화면에서만 바꾼 값(겹침 차례 z 포함) */
export type LocalPatch = PlacedPatch & { z?: number };
/** 내 화면에서만 붙인 스티커(그 테마에서만 보여요) */
export type LocalAdded = { theme: string; item: PlacedStickerItem };
export type Ghost = { sticker_id: string; img: ImageRef; name: string; cx: number; cy: number; w: number; ar: number };

type State = {
  sel: string | null;
  over: ReadonlyMap<string, PlacedPatch>;
  hiddenAll: ReadonlySet<string>;
  hiddenStickers: ReadonlySet<string>;
  ghost: Ghost | null;
  local: ReadonlyMap<string, LocalPatch>;
  localAdded: readonly LocalAdded[];
  localGone: ReadonlySet<string>;
};

const EMPTY: State = { sel: null, over: new Map(), hiddenAll: new Set(), hiddenStickers: new Set(), ghost: null, local: new Map(), localAdded: [], localGone: new Set() };
/** 내 화면에서 맨 앞 · 맨 뒤로 보낸 스티커의 겹침 번호(저장된 차례보다 늘 앞 · 뒤) */
let zTop = 100000;
let zBottom = -100000;
let seq = 0;
let state: State = EMPTY;
const subs = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  for (const fn of [...subs]) fn();
}

subscribeSession(() => set(EMPTY));

export function useStickerBus(): State {
  return useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    () => state,
    () => EMPTY,
  );
}

export const stickerBus = {
  get: () => state,
  select: (id: string | null) => {
    if (state.sel !== id) set({ sel: id });
  },
  patch: (id: string, p: PlacedPatch) => {
    const n = new Map(state.over);
    n.set(id, { ...(n.get(id) ?? {}), ...p });
    set({ over: n });
  },
  clearOver: (id: string) => {
    if (!state.over.has(id)) return;
    const n = new Map(state.over);
    n.delete(id);
    set({ over: n });
  },
  hideAll: (theme: string, on: boolean) => {
    const n = new Set(state.hiddenAll);
    if (on) n.add(theme);
    else n.delete(theme);
    set({ hiddenAll: n, sel: on ? null : state.sel });
  },
  hideSticker: (id: string, on: boolean) => {
    const n = new Set(state.hiddenStickers);
    if (on) n.add(id);
    else n.delete(id);
    set({ hiddenStickers: n });
  },
  ghost: (g: Ghost | null) => set({ ghost: g }),

  /* ── 내 화면에서만(새로고침하면 원래대로) ── */
  localPatch: (id: string, p: LocalPatch) => {
    const n = new Map(state.local);
    n.set(id, { ...(n.get(id) ?? {}), ...p });
    set({ local: n });
  },
  localOrder: (id: string, to: "front" | "back") => stickerBus.localPatch(id, { z: to === "front" ? ++zTop : --zBottom }),
  /** 내 화면에서만 붙이기 — 새 번호를 돌려줘요(문 번호와 겹치지 않게 "local-"로 시작) */
  localAdd: (theme: string, item: Omit<PlacedStickerItem, "id" | "z">): string => {
    const id = `local-${++seq}`;
    set({ localAdded: [...state.localAdded, { theme, item: { ...item, id, z: ++zTop } }] });
    return id;
  },
  localRemove: (id: string) => {
    if (state.localAdded.some((a) => a.item.id === id)) set({ localAdded: state.localAdded.filter((a) => a.item.id !== id), sel: state.sel === id ? null : state.sel });
    else set({ localGone: new Set([...state.localGone, id]), sel: state.sel === id ? null : state.sel });
  },
  hasLocal: () => state.local.size > 0 || state.localAdded.length > 0 || state.localGone.size > 0,
  clearLocal: () => {
    if (!stickerBus.hasLocal()) return;
    set({ local: new Map(), localAdded: [], localGone: new Set(), sel: null });
  },
};
