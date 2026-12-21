/**
 * 앨범의 주소 — 목록 칸(?page ?q ?tag ?sort)을 들고 크게 보기로 가고, 닫으면 같은 목록으로 돌아와요(CLAUDE.md 6장 "상태 유지").
 *
 * 목록에서 열었으면 닫을 때 "뒤로"(방문 기록이 쌓이지 않게) · 주소로 바로 왔으면 목록 주소로 가요.
 */

import { ROUTES } from "@/lib/routes";

const LIST_KEYS = ["page", "q", "tag", "sort"] as const;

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

export const albumHref = (boardId: string, postId: string) => `${ROUTES.post(boardId, postId)}${listSearch()}`;
export const albumListHref = (boardId: string) => `${ROUTES.board(boardId)}${listSearch()}`;

/** 목록에서 연 크게 보기의 깊이(‹ ›로 옮겨 다녀도 replace라 한 칸) */
let openedFromList = false;
export function markOpenedFromList(): void {
  openedFromList = true;
}
/** 닫을 때 뒤로 가도 되나(목록에서 열었을 때만) — 한 번 쓰면 지워요 */
export function takeOpenedFromList(): boolean {
  const v = openedFromList;
  openedFromList = false;
  return v;
}
