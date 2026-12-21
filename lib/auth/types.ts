/**
 * 권한 함수가 쓰는 형(型) — "누가"와 "무엇에"의 모양이에요.
 *
 * 기준: D2 4 ~ 5장 · 12장 A · B, D3 16장 D, D7 9 · 10장, D8 19-2.
 * 이 형은 화면용 can()과 가짜 자료의 문이 같이 써요(백엔드도 같은 규칙표에서 나와야 해요).
 */

import type { BoardKind, BoardView, BoardWrite, DelegateKey, Role, Visibility } from "@/lib/config/keys";

/** 보는 사람. role · delegate는 물을 때마다 자료에서 새로 읽어요(D2 12장 A). */
export type Viewer = {
  /** 손님이면 null */
  id: string | null;
  role: Role;
  /** 맡기기 스위치 — 공동 작성자에게만 뜻이 있어요(주인은 늘 다 됨) */
  delegate: Readonly<Record<DelegateKey, boolean>>;
  /** "이 기기에서 로그인 유지"로 들어왔나(X1-14 · 기기 알림) */
  keepLogin?: boolean;
};

/** 권한 함수의 답 네 가지(D2 5장) */
export type Answer =
  | { result: "ok" }
  | { result: "hidden" }
  | { result: "notfound" }
  | { result: "blocked"; reason: BlockReason };

/** "보이되 막힘"의 까닭 — 화면은 이 열쇠로 까닭 글을 골라요(글은 F2 공통 부품에서) */
export type BlockReason =
  /** 비밀번호를 아직 안 푼 비밀번호 글 */
  | "password"
  /** 손님 쪽이 멤버 공개 글을 봄 → 로그인하면 볼 수 있어요 */
  | "login"
  /** 게시판보다 넓은 공개 범위(D4 3-5) */
  | "board_narrower"
  /** 손님 댓글 도배 막기(GUEST_FLOOD) */
  | "flood"
  /** 완결한 메모 타래에 잇기(D4 4-3) */
  | "memo_done"
  /** 가입을 받지 않는 홈의 가입 신청 */
  | "join_closed"
  /** 게시판이 휴지통에 있어서 그 안의 글을 못 되살림(D2 4-6) */
  | "board_in_trash"
  /** 로그인 유지 없이 들어와 기기 알림을 못 켬(X1-14) */
  | "need_keep_login";

/** 게시판 — can()이 보는 칸만 */
export type BoardTarget = {
  id: string;
  kind: BoardKind;
  view: BoardView;
  write: BoardWrite;
  comments: "on" | "off";
  show_pw: "lock" | "hide";
  show_member: "lock" | "hide";
  deleted: boolean;
  /** 세계형 게시판만: 세계형 쓰기가 켜져 있나(안 적으면 꺼진 것 — 좁은 쪽) */
  world_on?: boolean;
};

/** 글 한 편 — can()이 보는 칸만 */
export type PostTarget = {
  id: string;
  board: BoardTarget;
  author_id: string | null;
  /** 쓴 사람이 주인인가(공동 작성자는 주인의 글을 못 지움 — D2 9장 ②) */
  author_is_owner: boolean;
  vis: Visibility;
  deleted: boolean;
  /** 이 브라우저가 비밀번호를 풀었나(통과표가 살아 있나) */
  unlocked: boolean;
  /** 포스팅형: 이 글이 댓글을 받나 · 댓글에 사진을 받나 */
  comments_on?: boolean;
  comment_photos?: boolean;
  /** 메모형 타래: 완결했나 */
  memo_done?: boolean;
};

export type CommentTarget = {
  post: PostTarget;
  author_id: string | null;
  author_is_owner: boolean;
  /** 손님 쪽이 쓴 댓글(이름 + "(손님)") */
  guest: boolean;
};

/** 메모 낱장 */
export type MemoEntryTarget = {
  post: PostTarget;
  author_id: string | null;
  author_is_owner: boolean;
  /** 타래의 첫 메모(따로 못 지움 — 타래째 지움) */
  first: boolean;
};

/** 멤버 한 사람에게 하는 일(역할 바꾸기 · 내보내기 · 다시 정하기 코드) */
export type MemberTarget = {
  id: string;
  role: Role;
  /** 역할 바꾸기의 바꿀 값 */
  to?: Role;
  /** 세계형을 쓰는 홈인가 — 세계 전용 멤버로 바꾸기는 그때만(안 적으면 아닌 것으로) */
  world_on?: boolean;
};

/** 휴지통의 한 줄 */
export type TrashTarget = {
  kind: "post" | "comment" | "memo_entry" | "board" | "widget" | "world";
  deleted_by: string | null;
  author_id: string | null;
  author_is_owner: boolean;
  /** 글이면 공개 범위 */
  vis?: Visibility;
  /** 글이 든 게시판이 휴지통에 있나 */
  board_deleted?: boolean;
  /** 세계 줄: 준비 중인 채로 지웠나(지운 사람 · 주인 말고는 없는 것처럼 — D7 M13) */
  prep?: boolean;
};

export type LinkTarget = {
  kind: "related" | "card_log" | "version";
  from: PostTarget;
  to: PostTarget;
};
