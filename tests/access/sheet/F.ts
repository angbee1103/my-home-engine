import type { Line } from "../types";

/**
 * F. 댓글(D7 5장 F · D4 4-1 · 25 문서 6장 B6) — 포스팅형 글에만 있어요.
 * 서버 문(api)과 가짜 문(fake)에 같은 일을 해 보고 답이 같은지 봐요. 해 보는 일은 tests/db/writes.test.ts의 PROBES.
 * 손님 도배 막기(F3)는 서버가 "접속한 곳"으로, 가짜 문은 "이 브라우저의 사람"으로 세서 서버 문으로만 끝까지 봐요.
 */
const GUESTY = ["guest", "pending", "rejected", "world_only"] as const;

export const F: Line[] = [
  {
    id: "F1",
    who: ["guest", "member1", "owner"],
    action: "comment_create",
    target: "post:댓글 '끔' 게시판의 글 · '댓글 받기'를 끈 글 · 포스팅형이 아닌 글",
    via: ["api", "fake"],
    expect: "denied",
    say: "댓글 '끔' 게시판 · '댓글 받기'를 끈 글 · 포스팅형이 아닌 글에 댓글 — 거절(아무것도 안 생김) · 끈 게시판의 댓글 목록은 빈 목록",
    since: "B6",
  },
  {
    id: "F2",
    who: [...GUESTY, "member2", "co"],
    action: "list_comments",
    target: "post:멤버 공개 글(손님 쪽) · 안 푼 비밀번호 글 · 남의 비공개 글",
    via: ["api", "fake"],
    expect: "absent",
    say: "잠긴 글 · 안 푼 비밀번호 글 · 비공개 글의 댓글: 읽기는 없음 / 쓰기는 거절 · 없음 / 목록의 댓글 수 0",
    since: "B6",
  },
  {
    id: "F3",
    who: "guest",
    action: "comment_create",
    target: "post:누구나 보는 글 · 손님 댓글",
    via: ["api", "fake"],
    expect: "blocked",
    say: "손님: 승인된 사람의 닉네임과 같은 · 닮은 이름 — 거절 / GUEST_FLOOD보다 많이 — 막힘(까닭 flood · 서버는 접속한 곳으로 세요)",
    since: "B6",
  },
  {
    id: "F4",
    who: [...GUESTY],
    action: "comment_update",
    target: "comment:손님 댓글 · 멤버 댓글",
    via: ["api", "fake"],
    expect: "denied",
    say: "손님 쪽: 댓글 고치기 · 지우기 · 사진 붙이기 — 거절(손님 댓글이라도)",
    since: "B6",
  },
  {
    id: "F5",
    who: ["member2", "co", "owner"],
    action: "comment_update",
    target: "comment:멤버 1의 댓글",
    via: ["api", "fake"],
    expect: "denied",
    say: "남의 댓글 고치기 — 거절(주인도) · 내용은 그대로",
    since: "B6",
  },
  {
    id: "F6",
    who: ["member1", "co"],
    action: "comment_delete",
    target: "comment:멤버 1의 글에 달린 남의 댓글 · 주인의 댓글",
    via: ["api", "fake"],
    expect: "denied",
    say: "멤버가 자기 글에 달린 남의 댓글 지우기 / 공동 작성자가 주인의 댓글 지우기 — 거절 · 주인 · 공동 작성자가 남의 댓글을 지우면 관리 기록 한 줄",
    since: "B6",
  },
  {
    id: "F7",
    who: "member1",
    action: "comment_create",
    target: "comment:답글의 답글",
    via: ["api", "fake"],
    expect: "ok",
    say: "답글에 답글을 달아도 같은 댓글 아래 한 칸으로만(REPLY_DEPTH) · 지운 · 다른 글의 댓글에는 답글 거절 · 댓글을 지우면 달린 답글도 같이",
    since: "B6",
  },
];
