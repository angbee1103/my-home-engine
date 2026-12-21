/**
 * 문에서 받은 답 → 권한 함수가 보는 모양(화면 쪽).
 * 화면은 이 모양으로 can()을 불러 버튼을 그릴지 정해요. 진짜 막는 곳은 문(서버)이에요.
 */

import type { BoardTarget, PostTarget } from "@/lib/auth/types";
import type { BoardItem, PostItem } from "./types";

export function boardTargetOf(b: BoardItem): BoardTarget {
  return {
    id: b.id,
    kind: b.kind ?? "posting",
    view: b.view,
    write: b.write,
    comments: b.comments,
    show_pw: b.show_pw,
    show_member: b.show_member,
    deleted: false,
    ...(b.kind === "world" ? { world_on: b.world_on === true } : {}),
  };
}

/** 읽을 수 있게 온 글(open) — 그래서 unlocked는 늘 true예요 */
export function postTargetOf(p: PostItem, b: BoardItem): PostTarget {
  const data = p.data as { comments?: { on?: boolean; photos?: boolean }; status?: string };
  return {
    id: p.id,
    board: boardTargetOf(b),
    author_id: p.author_id,
    author_is_owner: p.author_is_owner,
    vis: p.vis,
    deleted: false,
    unlocked: true,
    comments_on: data.comments?.on !== false,
    comment_photos: data.comments?.photos === true,
    memo_done: data.status === "done",
  };
}
