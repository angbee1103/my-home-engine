/**
 * 화면을 옮긴 뒤에 띄울 알림을 맡겨 두는 곳 — 알림은 화면을 옮기면 끝나서(F2 · 지우기 미루기를 보내려고),
 * 옮기기 전에 띄우면 바로 사라져요(예: 로그아웃 → 홈 · 글 보기에서 지우기 → 목록 + [되돌리기]).
 * 앱 틀의 useNavToast(components/shell/navToast.ts)가 주소가 바뀐 뒤에 꺼내 띄워요.
 */

import type { ToastInput } from "./queue";

let pending: ToastInput | null = null;

export function toastAfterNav(input: ToastInput | string): void {
  pending = typeof input === "string" ? { text: input } : input;
}

export function takeAfterNav(): ToastInput | null {
  const p = pending;
  pending = null;
  return p;
}
