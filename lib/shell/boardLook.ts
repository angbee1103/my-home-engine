/**
 * 지금 열린 게시판의 꾸밈(요청 2026-12-04) — 게시판 주소에 있는 동안만 걸려요.
 *
 * - BoardPlace가 게시판을 받으면 그 게시판의 꾸밈을 넣고, 게시판 밖으로 나가면 비워요.
 * - 테마 입히기(ThemeProvider)가 이것을 읽어 색 넷을 덮어쓰고, BoardBackLayer가 뒷배경을 깔아요.
 * - 꾸밈을 고르는 곳은 제어판 › 게시판 꾸미기(창 안의 작은 미리보기로 봐요 — 화면 전체를 바꾸지 않아요).
 * 서버 · 기기 저장소에는 아무것도 안 가요(메모리에만).
 */

import { useSyncExternalStore } from "react";
import type { BoardLook } from "@/lib/data/boardLook";

type State = { boardId: string | null; saved: BoardLook | null };
const EMPTY: State = { boardId: null, saved: null };
let state: State = EMPTY;
const listeners = new Set<() => void>();
const emit = () => {
  for (const fn of [...listeners]) fn();
};

export function setBoardLook(boardId: string | null, saved: BoardLook | null): void {
  if (state.boardId === boardId && state.saved === saved) return;
  state = { boardId, saved };
  emit();
}

/** 게시판을 떠날 때 — 그 게시판의 것일 때만 비워요(다음 게시판이 먼저 넣었을 수 있어서) */
export function clearBoardLook(boardId: string): void {
  if (state.boardId !== boardId) return;
  state = EMPTY;
  emit();
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const get = () => state;
const server = () => EMPTY;

/** 지금 화면에 걸 꾸밈(게시판 밖이면 null) */
export function useBoardLook(): BoardLook | null {
  return useSyncExternalStore(subscribe, get, server).saved;
}
