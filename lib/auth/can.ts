/**
 * 권한 함수 — 화면이 "이 버튼을 그릴까 · 막을까 · 없는 것처럼 할까"를 묻는 곳은 여기 하나예요.
 *
 * 기준(답안지): D2 4장 표 · 3-3 겹침 · 12장 A · B, D3 8-2 · 16장 D, D7 9 · 10장, D8 19-2(X1-11 · X1-14).
 * - 답은 네 가지: ok(됨) · hidden(안 보임) · blocked(보이되 막힘 + 까닭) · notfound(없는 것처럼).
 * - 화면에서 숨기는 것은 권한이 아니에요. 진짜 문은 서버(가짜 자료일 때는 lib/data의 문)예요.
 *   문도 이 함수를 그대로 불러서 걸러요 — 그래서 화면과 문이 같은 답을 내요.
 * - 맡기기 스위치는 "어느 화면에서 눌렀나"가 아니라 "무슨 일인가"로 확인해요(D2 3-3).
 * - 손님 · 승인 대기 · 세계 전용 멤버는 홈에서 늘 같은 답이에요(D2 4장).
 * - 세계형: 홈 쪽에서 정하는 것(세계형 게시판을 볼 수 있나 · 홈의 세계형 설정)만 여기에 있어요. 세계 안의 권한은 lib/world/can.ts(D6a 10장).
 */

import type { DelegateKey, Role, Visibility } from "@/lib/config/keys";
import type {
  Answer,
  BlockReason,
  BoardTarget,
  CommentTarget,
  LinkTarget,
  MemberTarget,
  MemoEntryTarget,
  PostTarget,
  TrashTarget,
  Viewer,
} from "./types";

/* ── 답 ─────────────────────────────────────────────────── */

export const OK: Answer = { result: "ok" };
export const HIDDEN: Answer = { result: "hidden" };
export const NOTFOUND: Answer = { result: "notfound" };
export const blocked = (reason: BlockReason): Answer => ({ result: "blocked", reason });
export const isOk = (a: Answer) => a.result === "ok";

/* ── 사람 ───────────────────────────────────────────────── */

/** 홈에서 "손님만큼" 보는 사람(D2 4장 · D3 8-1) */
export function guestLike(v: Viewer): boolean {
  return v.role === "guest" || v.role === "pending" || v.role === "world_only";
}
/** 홈 멤버부터(멤버 · 공동 작성자 · 주인) */
export function memberish(v: Viewer): boolean {
  return v.role === "member" || v.role === "co" || v.role === "owner";
}

/** 공동 작성자가 스위치를 모두 맡았나 · 주인은 늘 됨 */
function holds(v: Viewer, keys: readonly DelegateKey[]): boolean {
  if (v.role === "owner") return true;
  if (v.role !== "co") return false;
  return keys.every((k) => v.delegate[k] === true);
}

/* ── 게시판과 글 (D2 4-1 · D3 8-2) ──────────────────────── */

function boardView(v: Viewer, b: BoardTarget): Answer {
  if (b.deleted) return NOTFOUND;
  if (b.kind === "world" && b.world_on !== true) return HIDDEN; // 세계형을 끈 홈에는 세계형 게시판이 안 보여요
  if (b.view === "all") return OK;
  if (b.view === "member") return memberish(v) ? OK : HIDDEN;
  return v.role === "co" || v.role === "owner" ? OK : HIDDEN; // 공동 작성자부터
}

const isAuthor = (v: Viewer, authorId: string | null) => v.id !== null && authorId === v.id;

/**
 * 글을 읽는 일곱 차례(D3 8-2). mode가 "list"면 목록의 한 줄, "open"이면 주소로 연 글이에요.
 * - 목록: 게시판 설정이 "숨기기"인 잠긴 글은 줄이 없어요(hidden).
 * - 열기: 비밀번호 글은 "숨기기"여도 비밀번호 창(D4 3-6), 멤버 공개 글은 로그인 안내(D2 6장).
 */
function postRead(v: Viewer, p: PostTarget, mode: "list" | "open"): Answer {
  if (p.deleted) return NOTFOUND; // 1. 지워진 글
  const board = boardView(v, p.board); // 2. 게시판이 먼저
  if (board.result !== "ok") return board;
  if (isAuthor(v, p.author_id) || v.role === "owner") return OK; // 3. 쓴 사람 · 주인
  if (p.vis === "all") return OK; // 4
  if (p.vis === "member") {
    if (memberish(v)) return OK; // 5
    if (mode === "list" && p.board.show_member === "hide") return HIDDEN;
    return blocked("login"); // 잠금 줄(안내 문장만) / 로그인 안내
  }
  if (p.vis === "password") {
    if (p.unlocked) return OK; // 6. 서버가 비밀번호를 확인한 브라우저
    if (mode === "list" && p.board.show_pw === "hide") return HIDDEN;
    return blocked("password");
  }
  return NOTFOUND; // 7. 남의 비공개 글 — 있다는 것도 숨겨요
}

function postCreate(v: Viewer, b: BoardTarget): Answer {
  const board = boardView(v, b);
  if (board.result !== "ok") return board;
  if (b.kind === "world") return HIDDEN; // 세계형 게시판에는 글 줄이 안 생겨요(세계는 세계 표에 — D6a 14장 1번)
  if (!memberish(v)) return HIDDEN;
  if (b.write === "owner") return v.role === "owner" ? OK : HIDDEN;
  if (b.write === "co") return v.role === "co" || v.role === "owner" ? OK : HIDDEN;
  return OK; // 멤버까지
}

/** 고치기 · 공개 범위 바꾸기 = 쓴 사람만(주인도 남의 글은 못 고침 — D2 9장 ②). 투두는 예외(D2 8장 13번) */
function postEdit(v: Viewer, p: PostTarget): Answer {
  const read = postRead(v, p, "open");
  if (read.result === "notfound" || read.result === "hidden") return read;
  if (p.board.kind === "todo") return postCreate(v, p.board);
  if (!memberish(v) || !isAuthor(v, p.author_id)) return HIDDEN;
  return OK;
}

/** 휴지통으로 = 쓴 사람 · 주인 · 공동 작성자(주인의 글 · 남의 비공개 글은 빼고 — D7 9장 4번) */
function postTrash(v: Viewer, p: PostTarget): Answer {
  const read = postRead(v, p, "open");
  if (read.result === "notfound" || read.result === "hidden") return read;
  if (!memberish(v)) return HIDDEN;
  if (isAuthor(v, p.author_id) || v.role === "owner") return OK;
  if (v.role === "co") return p.author_is_owner ? HIDDEN : OK; // 비밀번호를 안 풀었어도 됨
  return HIDDEN;
}

/** 공개 범위 칸에서 이 값을 고를 수 있나(D4 3-5 · D2 4-1 "글은 게시판보다 넓게 못 엶") */
function visChoice(b: BoardTarget, vis: Visibility): Answer {
  if (vis === "password" || vis === "private") return OK;
  if (b.view === "member" && vis === "all") return blocked("board_narrower");
  if (b.view === "co" && vis === "member") return blocked("board_narrower"); // "전체 공개" 칸이 "공동 작성자만"
  return OK;
}

/* ── 댓글 · 메모 낱장 (D2 4-3 · D3 12장 5번) ─────────────── */

function commentCreate(v: Viewer, p: PostTarget, flooded: boolean): Answer {
  if (p.board.kind !== "posting") return HIDDEN;
  if (p.board.comments === "off" || p.comments_on === false) return HIDDEN;
  if (postRead(v, p, "open").result !== "ok") return HIDDEN;
  if (guestLike(v) && flooded) return blocked("flood");
  return OK;
}

/** 남의 것 지우기 = 주인 · 공동 작성자(주인의 것은 빼고). 내 것 = 로그인한 멤버부터 */
function removeOthers(v: Viewer, authorId: string | null, authorIsOwner: boolean): Answer {
  if (memberish(v) && isAuthor(v, authorId)) return OK;
  if (v.role === "owner") return OK;
  if (v.role === "co") return authorIsOwner ? HIDDEN : OK;
  return HIDDEN;
}

/* ── 휴지통 (D2 4-6 · X1-11) ────────────────────────────── */

function trashSee(v: Viewer, t: TrashTarget): Answer {
  if (!memberish(v)) return NOTFOUND;
  if (v.role === "owner") return OK;
  if (t.deleted_by === v.id) return OK; // 내가 지운 것
  if (v.role === "co" && holds(v, ["trash"])) {
    // 남의 비공개 글은 공동 작성자에게 없는 것처럼(개수에도 안 셈)
    if (t.vis === "private" && t.author_id !== v.id) return NOTFOUND;
    if (t.kind === "world" && t.prep) return NOTFOUND; // 준비 중인 채로 지운 남의 세계(D7 M13)
    return OK;
  }
  return NOTFOUND;
}

function trashRestore(v: Viewer, t: TrashTarget): Answer {
  const see = trashSee(v, t);
  if (see.result !== "ok") return see;
  if (t.kind === "board") return holds(v, ["boards", "perm"]) ? OK : HIDDEN;
  if (t.board_deleted) return blocked("board_in_trash");
  return OK;
}

function trashPurge(v: Viewer, t: TrashTarget): Answer {
  const see = trashSee(v, t);
  if (see.result !== "ok") return see;
  if (t.kind === "board" || t.kind === "world") return v.role === "owner" ? OK : HIDDEN; // X1-11 게시판 줄 · 세계 줄은 주인만
  return OK;
}

/* ── 멤버 (D2 2-7 · 12장 B) ──────────────────────────────── */

function memberAct(v: Viewer, t: MemberTarget, act: "role" | "kick" | "resetcode"): Answer {
  if (v.id !== null && t.id === v.id) return HIDDEN; // 자기 자신은 누구도
  if (v.role === "owner") {
    if (!(t.role === "member" || t.role === "co" || t.role === "world_only")) return HIDDEN;
    if (act === "role" && t.to !== undefined && !(t.to === "member" || t.to === "co" || (t.to === "world_only" && t.world_on === true))) return HIDDEN; // 세계 전용은 세계형을 쓰는 홈에서만(D2 8장 11번)
    return OK;
  }
  if (v.role === "co" && holds(v, ["members"])) {
    if (!(t.role === "member" || t.role === "world_only")) return HIDDEN; // 주인 · 다른 공동 작성자는 못 건드림
    if (act === "role" && t.to !== undefined && !(t.to === "member" || (t.to === "world_only" && t.world_on === true))) return HIDDEN; // 공동 작성자를 못 만듦
    return OK;
  }
  return HIDDEN;
}

function joinApprove(v: Viewer, to?: Role, worldOn?: boolean): Answer {
  if (!holds(v, ["approve"])) return HIDDEN;
  if (to === undefined || to === "member") return OK;
  if (to === "co") return v.role === "owner" ? OK : HIDDEN;
  return to === "world_only" && worldOn === true ? OK : HIDDEN; // 세계 전용은 세계형을 쓰는 홈에서만
}

/* ── 맡기기 스위치 하나 · 둘로 정해지는 일 (D2 12장 B) ──── */

const DELEGATED = {
  "home.info": ["info"],
  "theme.manage": ["theme"],
  "widget.manage": ["theme"],
  "sticker.manage": ["theme"],
  "calendar.manage": ["theme"],
  "dday.manage": ["theme"],
  "banner.manage": ["theme"],
  "colorset.manage": ["theme"],
  "widget.guest_visibility": ["theme"],
  "board.manage": ["boards"],
  /** 프로필 "내가 정한 순서" · 목록 글꼴(D4 11장 8번) */
  "board.card_order": ["boards"],
  "board.perm": ["boards", "perm"],
  "board.delete": ["boards", "perm"],
  "board.restore": ["boards", "perm"],
  "member.list": ["members"],
  "join.config": ["join"],
  "invite.manage": ["join"],
  "trash.all": ["trash"],
  "trash.empty": ["trash", "backup"],
  "backup.create": ["backup"],
  "backup.import": ["backup"],
  "backup.log": ["backup"],
  /** 홈의 세계형 설정 — 세계형 쓰기 · 세계를 만들 수 있는 사람 · 새 세계의 처음 글꼴(D2 4-8 · D11 4장 1번) */
  "home.world_config": ["world"],
  /** 세계 전용 멤버를 홈 멤버로 올리기(제어판 › 멤버 › 세계형 — 두 스위치를 다 맡아야 · D2 3-3) */
  "world.promote": ["world", "members"],
} as const satisfies Record<string, readonly DelegateKey[]>;

/** 주인만(스위치와 상관없이 — D2 3-2) */
/** notice.band = 홈 첫 화면의 보안 공지 띠(D8 7-3 "보안 공지는 주인에게 홈 첫 화면에도" — F21 ②) */
/** notify.owner_ops = 주인에게만 가는 알림(공동 작성자가 백업을 만들거나 가져옴 · 다시 정하기 코드를 만듦 · 저장 공간 — D8 4-2 · F22) */
/** backup.no_owner_note = 백업을 만들어도 "주인에게 알림이 가요"가 붙지 않는 사람(= 주인 — 공동 작성자가 하면 주인에게 알림 · D8 4-2 · F23 가-05) */
/** push.test = 제어판 › 버전 · 공지 › 연결 점검의 [시험 알림 보내기](2026-12-27 · 29 문서 4장 5번 · 정답지 Z38-owner) */
const OWNER_ONLY = ["delegate.manage", "audit.view", "notice.band", "notify.owner_ops", "backup.no_owner_note", "push.test"] as const;

/* ── 행동과 대상 ────────────────────────────────────────── */

type Targets = { [K in keyof typeof DELEGATED]: undefined } & { [K in (typeof OWNER_ONLY)[number]]: undefined } & {
  "board.view": BoardTarget;
  "post.list": PostTarget;
  "post.view": PostTarget;
  "post.unlock": PostTarget;
  "post.create": BoardTarget;
  "post.edit": PostTarget;
  "post.trash": PostTarget;
  "post.vis_choice": { board: BoardTarget; vis: Visibility };
  "todo.item": BoardTarget;
  "memo.append": PostTarget;
  "memo.entry_edit": MemoEntryTarget;
  "memo.entry_delete": MemoEntryTarget;
  "log.import": PostTarget;
  "book.make": PostTarget;
  "book.view": PostTarget;
  "link.manage": LinkTarget;
  "comment.view": PostTarget;
  "comment.create": { post: PostTarget; flooded: boolean };
  "comment.edit": CommentTarget;
  "comment.delete": CommentTarget;
  "comment.photo": PostTarget;
  "draft.own": { owner_id: string };
  /** 사진 올리기(F4 · D8 3-2 1번) — 승인된 사람만. 붙일 곳에 쓸 수 있는지는 붙일 때 그 글의 행동으로 한 번 더 봐요 */
  "file.upload": undefined;
  /** 아직 글에 안 붙은 사진 · 쓰던 글에 든 사진 — 올린 본인만 읽고 붙여요(주인도 못 봄 — X1-15) */
  "file.own": { owner_id: string };
  "calendar.view": { guest_calendar: boolean };
  "dday.view": { guest_dday: boolean };
  "member.role": MemberTarget;
  "member.kick": MemberTarget;
  "member.resetcode": MemberTarget;
  "join.approve": { to?: Role; world_on?: boolean };
  "join.apply": { mode: "open" | "invite" | "closed" };
  "trash.own": undefined;
  "trash.see": TrashTarget;
  "trash.restore": TrashTarget;
  "trash.purge": TrashTarget;
  "admin.enter": undefined;
  "admin.misc": undefined;
  /** 메뉴의 [내 세계] — 세계형 게시판이 메뉴에 안 보일 수 있는 세계 전용 멤버에게만(멤버부터는 게시판 메뉴로 가요) */
  "world.menu": undefined;
  "account.self": undefined;
  "account.leave": undefined;
  "account.cancel": undefined;
  "notify.own": undefined;
  /** 메모 "새 N"의 본 곳을 서버에 둘 수 있나(승인된 사람 — 손님 쪽은 그 기기에만 · 백엔드 B7) */
  "memo.seen": undefined;
  "push.enable": undefined;
};

export type Action = keyof Targets;
type Args<A extends Action> = Targets[A] extends undefined ? [] : [Targets[A]];

/**
 * 권한 함수 — 누가(v) · 무엇을(action) · 무엇에(target).
 * 화면 곳곳에서 역할을 견주지 말고 늘 이 함수를 불러요.
 */
export function can<A extends Action>(v: Viewer, action: A, ...args: Args<A>): Answer {
  const t = args[0] as Targets[Action];

  if ((OWNER_ONLY as readonly string[]).includes(action)) return v.role === "owner" ? OK : HIDDEN;
  if (action in DELEGATED) return holds(v, DELEGATED[action as keyof typeof DELEGATED]) ? OK : HIDDEN;

  switch (action) {
    case "board.view":
      return boardView(v, t as BoardTarget);
    case "post.list":
      return postRead(v, t as PostTarget, "list");
    case "post.view":
    case "book.view":
      return postRead(v, t as PostTarget, "open");
    case "post.unlock": {
      const p = t as PostTarget;
      const r = postRead(v, p, "open");
      return r.result === "blocked" && r.reason === "password" ? OK : HIDDEN;
    }
    case "post.create":
    case "todo.item":
      return postCreate(v, t as BoardTarget);
    case "post.edit":
    case "log.import":
    case "book.make":
      return postEdit(v, t as PostTarget);
    case "post.trash":
      return postTrash(v, t as PostTarget);
    case "post.vis_choice": {
      const x = t as Targets["post.vis_choice"];
      return visChoice(x.board, x.vis);
    }
    case "memo.append": {
      const p = t as PostTarget;
      const create = postCreate(v, p.board);
      if (create.result !== "ok") return create;
      if (postRead(v, p, "open").result !== "ok") return HIDDEN;
      return p.memo_done ? blocked("memo_done") : OK;
    }
    case "memo.entry_edit": {
      const e = t as MemoEntryTarget;
      if (postRead(v, e.post, "open").result !== "ok") return HIDDEN;
      return memberish(v) && isAuthor(v, e.author_id) ? OK : HIDDEN;
    }
    case "memo.entry_delete": {
      const e = t as MemoEntryTarget;
      if (e.first || postRead(v, e.post, "open").result !== "ok") return HIDDEN;
      return removeOthers(v, e.author_id, e.author_is_owner);
    }
    case "link.manage": {
      const l = t as LinkTarget;
      if (postEdit(v, l.from).result !== "ok") return HIDDEN;
      if (l.kind === "version") return postEdit(v, l.to).result === "ok" ? OK : HIDDEN; // 내 카드끼리만(D7 10장 ①)
      return postRead(v, l.to, "open").result === "ok" ? OK : HIDDEN;
    }
    case "comment.view":
      return postRead(v, t as PostTarget, "open").result === "ok" ? OK : HIDDEN;
    case "comment.create": {
      const x = t as Targets["comment.create"];
      return commentCreate(v, x.post, x.flooded);
    }
    case "comment.edit": {
      const c = t as CommentTarget;
      if (postRead(v, c.post, "open").result !== "ok") return HIDDEN;
      return memberish(v) && !c.guest && isAuthor(v, c.author_id) ? OK : HIDDEN;
    }
    case "comment.delete": {
      const c = t as CommentTarget;
      if (postRead(v, c.post, "open").result !== "ok") return HIDDEN;
      if (c.guest) return v.role === "owner" || v.role === "co" ? OK : HIDDEN; // 손님 댓글은 주인 · 공동 작성자만
      return removeOthers(v, c.author_id, c.author_is_owner);
    }
    case "comment.photo": {
      const p = t as PostTarget;
      if (commentCreate(v, p, false).result !== "ok") return HIDDEN;
      return memberish(v) && p.comment_photos === true ? OK : HIDDEN; // 로그인한 사람만(D4 11장 5번)
    }
    case "draft.own":
    case "file.own":
      return memberish(v) && v.id === (t as { owner_id: string }).owner_id ? OK : HIDDEN;
    case "file.upload":
      return memberish(v) ? OK : HIDDEN;
    case "calendar.view":
      return memberish(v) || (t as { guest_calendar: boolean }).guest_calendar ? OK : HIDDEN;
    case "dday.view":
      return memberish(v) || (t as { guest_dday: boolean }).guest_dday ? OK : HIDDEN;
    case "member.role":
      return memberAct(v, t as MemberTarget, "role");
    case "member.kick":
      return memberAct(v, t as MemberTarget, "kick");
    case "member.resetcode":
      return memberAct(v, t as MemberTarget, "resetcode");
    case "join.approve":
      return joinApprove(v, (t as { to?: Role } | undefined)?.to, (t as { world_on?: boolean } | undefined)?.world_on);
    case "join.apply": {
      if (v.role !== "guest") return HIDDEN;
      return (t as { mode: string }).mode === "closed" ? blocked("join_closed") : OK;
    }
    case "trash.own":
      return memberish(v) ? OK : HIDDEN;
    case "trash.see":
      return trashSee(v, t as TrashTarget);
    case "trash.restore":
      return trashRestore(v, t as TrashTarget);
    case "trash.purge":
      return trashPurge(v, t as TrashTarget);
    case "admin.enter":
      return v.role === "guest" || v.role === "pending" ? HIDDEN : OK;
    case "admin.misc":
      return v.role === "co" || v.role === "owner" ? OK : HIDDEN;
    case "world.menu":
      return v.role === "world_only" ? OK : HIDDEN;
    case "account.self":
      return v.role === "guest" || v.role === "pending" ? HIDDEN : OK;
    case "account.leave":
      return v.role === "world_only" || v.role === "member" || v.role === "co" ? OK : HIDDEN;
    case "account.cancel":
      return v.role === "pending" ? OK : HIDDEN;
    case "notify.own":
    case "memo.seen":
      return v.role === "guest" || v.role === "pending" ? HIDDEN : OK;
    case "push.enable":
      if (v.role === "guest" || v.role === "pending") return HIDDEN;
      return v.keepLogin ? OK : blocked("need_keep_login");
    default:
      // 정답지에 없는 일은 막아요(D7 2장 6번)
      return HIDDEN;
  }
}
