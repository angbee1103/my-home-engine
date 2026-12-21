/**
 * 메모의 주소 — 목록 칸(?page ?q ?tag ?st)을 들고 타래로 가고, "← 메모 목록"을 누르면 같은 목록으로 돌아와요(CLAUDE.md 6장 "상태 유지").
 * 타래는 같은 화면 안에서 열리는 것이라 글 주소를 가져요(D4 11장 14번) · 낱장 하나는 `?entry=`.
 */

import { ROUTES } from "@/lib/routes";

const LIST_KEYS = ["page", "q", "tag", "st"] as const;

/** 지금 주소의 목록 칸만 */
export function listSearch(): string {
  if (typeof window === "undefined") return "";
  const from = new URLSearchParams(window.location.search);
  const out = new URLSearchParams();
  for (const k of LIST_KEYS) {
    const v = from.get(k);
    if (v) out.set(k, v);
  }
  const s = out.toString();
  return s ? `?${s}` : "";
}

export const threadHref = (boardId: string, postId: string) => `${ROUTES.post(boardId, postId)}${listSearch()}`;
export const memoListHref = (boardId: string) => `${ROUTES.board(boardId)}${listSearch()}`;

/** 링크 복사에 쓰는 낱장의 온 주소(이 홈 안의 주소 — 받는 사람도 권한대로만 열려요) */
export function entryUrl(boardId: string, postId: string, entryId: string): string {
  const path = ROUTES.entry(boardId, postId, entryId);
  return typeof window === "undefined" ? path : `${window.location.origin}${path}`;
}
