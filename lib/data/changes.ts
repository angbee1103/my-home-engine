import { DELEGATE_KEYS } from "@/lib/config/keys";
import { PERM_KEYS } from "./boards";

/**
 * "무엇이 바뀌었나"를 세는 작은 함수 — 관리 기록의 덧붙임(meta)에 써요(25 문서 6장 B3).
 * 가짜 문(lib/data/fake/members.ts)과 서버 문(lib/server/doors/members.ts)이 같은 함수를 불러서 기록의 모양이 같아요.
 */

/** 가입 방식에서 실제로 바뀐 칸(차례 = 화면의 차례) */
export function joinConfigChanged(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  return ["mode", "join_q", "age_on", "age_text"].filter((k) => before[k] !== after[k]);
}

/** 맡기기에서 켜진 것 · 꺼진 것(차례 = DELEGATE_KEYS) */
export function delegateChanged(before: Record<string, boolean>, after: Record<string, boolean>): { on: string[]; off: string[] } {
  return { on: DELEGATE_KEYS.filter((k) => after[k] === true && before[k] !== true), off: DELEGATE_KEYS.filter((k) => after[k] !== true && before[k] === true) };
}

/** 게시판 권한 칸(볼 · 쓸 수 있는 사람 · 댓글 · 권한 없는 글 표시) 가운데 실제로 바뀐 칸(차례 = PERM_KEYS · B4) */
export function boardPermChanged(before: Record<string, unknown>, patch: Record<string, unknown>): string[] {
  return PERM_KEYS.filter((k) => k in patch && patch[k] !== before[k]);
}
