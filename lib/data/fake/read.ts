/**
 * 가짜 문 — 읽기. 서버처럼 걸러서 줘요(23 문서 2장 2번 · 10장 C).
 *
 * - 차례는 D3 8-2의 일곱 차례 그대로(권한 함수 can()이 판단).
 * - 못 볼 사람에게는 처음부터 그 자료를 안 줘요. 잠금 줄에는 정해진 칸만(D3 16장 C).
 * - "없는 것처럼"은 진짜 없는 것과 똑같은 답이에요(D7 2장 · C9).
 * - 함수 이름은 서버 길의 이름과 같게 지었어요(list_posts · trash_list …).
 */

import { readHomeLook } from "@/lib/shell/homeLook";
import { can, isOk } from "@/lib/auth/can";
import type { TrashTarget, Viewer } from "@/lib/auth/types";
import { MEMO_NEW_SCAN, POSTPW_LOCK, TRASH_DAYS } from "@/lib/config/limits";
import { plainText } from "@/lib/richtext/blocks";
import { logsOf, versionsOf } from "./card";
import type {
  BoardItem,
  BoardRow,
  CalendarResult,
  DdayResult,
  Fail,
  FakeDb,
  HomeInfo,
  ListPostsResult,
  LinkedPost,
  MemoInfo,
  PostDetail,
  PostItem,
  PostRow,
  Result,
  TrashItem,
  ViewerInfo,
} from "../types";
import { boardItem, commentCountOf, finishList, groupIdsOf, linkedPost, lockRow, nearOf, planList, postItemOf, trashChildLabel, withGroup, without, type ListPostsInput } from "../readCore";
import { byOrd, byStart, calendarItem } from "../calendarInput";
import { addPass, clearCount, countHits, getDb } from "./store";
import { boardTarget, currentViewer, isOwnerId, nicknameOf, postTarget, viewerInfo } from "./targets";

/* ── 답 만들기 ──────────────────────────────────────────── */

/** 화면이 받은 자료를 고쳐도 가짜 자료가 안 바뀌게 늘 복사해서 줘요 */
const ok = <T>(data: T): Result<T> => ({ ok: true, data: structuredClone(data) });
export const NOT_FOUND: Fail = { ok: false, error: "notfound" };
export const FORBIDDEN: Fail = { ok: false, error: "forbidden" };

// 글 읽기의 알맹이는 서버 문과 같이 써요(lib/data/readCore.ts — 백엔드 B4)
export { boardItem, linkedPost, without };

/** 글에 달린 살아 있는 댓글 수(게시판 댓글이 꺼져 있으면 null — 댓글 칸이 통째로 안 보여요 · D4 4-1) */
function commentCount(d: FakeDb, p: PostRow): number | null {
  const b = d.boards.find((x) => x.id === p.board_id);
  return commentCountOf(p, b, d.comments.filter((c) => c.post_id === p.id && c.deleted_at === null).length);
}

/**
 * 이 사람이 이 타래를 어디까지 봤나(백엔드 B7 — 사람마다 · 서버 문 memoInfos와 같은 뜻).
 * 줄이 없으면 승인한 때(그 뒤에 남이 이은 낱장이 새것 — 23 문서 6-2). 승인된 사람(can memo.seen)이 아니면 없음.
 */
export function seenOf(d: FakeDb, v: Viewer, postId: string): string | undefined {
  if (!v.id || !isOk(can(v, "memo.seen"))) return undefined;
  const row = d.memo_seen.find((x) => x.member_id === v.id && x.post_id === postId);
  if (row) return row.seen_at;
  const m = d.members.find((x) => x.id === v.id);
  return m ? (m.approved_at ?? m.applied_at) : undefined;
}

/** 메모 타래의 낱장 수 · 마지막 때 · 남이 쓴 낱장의 때 · 이 사람의 본 곳(목록의 "새 N") */
function memoInfo(d: FakeDb, p: PostRow, viewerId: string | null): MemoInfo {
  const list = d.memo_entries.filter((e) => e.post_id === p.id && e.deleted_at === null).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const others = list.filter((e) => e.author_id === null || e.author_id !== viewerId).map((e) => e.created_at);
  const v = currentViewer(d);
  const seen = v.id !== null && v.id === viewerId ? seenOf(d, v, p.id) : undefined;
  return { count: list.length, last_at: list.at(-1)?.created_at ?? null, others: others.slice(-MEMO_NEW_SCAN), ...(seen !== undefined ? { seen } : {}) };
}

/** 읽을 수 있는 글 한 줄 — 이 함수는 can()으로 읽을 수 있다고 정해진 글에만 불러요 */
export function postItem(d: FakeDb, p: PostRow, viewerId: string | null = null): PostItem {
  return postItemOf(p, {
    author_name: nicknameOf(d, p.author_id),
    author_is_owner: isOwnerId(d, p.author_id),
    comment_count: commentCount(d, p),
    ...(p.kind === "memo" ? { memo: memoInfo(d, p, viewerId) } : {}),
  });
}

/** 보는 사람이 읽을 수 있는 글인가(연결 · 찾는 창이 씀) */
export function readable(d: FakeDb, v: Viewer, p: PostRow | undefined): p is PostRow {
  if (!p) return false;
  const t = postTarget(d, p);
  return t !== null && isOk(can(v, "post.view", t));
}

/** 연관 포스트 — 양쪽을 다 읽을 수 있을 때만 줄이 보여요(D3 5-4 · D7 G7) */
function relatedOf(d: FakeDb, v: Viewer, postId: string): LinkedPost[] {
  // 양쪽(2026-12-19): 이 글이 묶은 글(정한 차례) 다음에 이 글을 묶어 둔 글(최신순 · 같은 때면 번호 차례) — 서버 relatedBoth와 같은 차례
  const fwd = d.post_links
    .filter((l) => l.kind === "related" && l.a === postId)
    .sort((x, y) => x.ord - y.ord)
    .map((l) => d.posts.find((p) => p.id === l.b));
  const back = d.post_links
    .filter((l) => l.kind === "related" && l.b === postId)
    .map((l) => d.posts.find((p) => p.id === l.a))
    .filter((p): p is PostRow => !!p)
    .sort((x, y) => (x.created_at === y.created_at ? (x.id < y.id ? -1 : 1) : x.created_at < y.created_at ? 1 : -1));
  const seen = new Set<string>();
  return [...fwd, ...back]
    .filter((p): p is PostRow => readable(d, v, p) && p.id !== postId && (seen.has(p.id) ? false : (seen.add(p.id), true)))
    .map(linkedPost);
}

/* ── 사람 · 홈 ──────────────────────────────────────────── */

export async function get_viewer(): Promise<Result<ViewerInfo>> {
  const d = getDb();
  return ok(viewerInfo(d, currentViewer(d)));
}

export async function get_home(): Promise<Result<HomeInfo>> {
  const h = getDb().home_public;
  const look = readHomeLook(h);
  return ok({ name: h.name, name_en: h.name_en, intro: h.intro, join_mode: h.join_mode, guest_calendar: h.guest_calendar, guest_dday: h.guest_dday, motion_off: h.motion_off, main_theme: h.main_theme, join_q: h.join_q, age_on: h.age_on, age_text: h.age_text, ...look, search_open: h.search_open === true });
}

/* ── 게시판 ─────────────────────────────────────────────── */

/** 내가 볼 수 있는 게시판 + 바깥 링크(메뉴 순서대로). "메뉴에 보이기"는 화면이 걸러요 */
export async function list_boards(): Promise<Result<BoardItem[]>> {
  const d = getDb();
  const v = currentViewer(d);
  const list = d.boards
    .filter((b) => b.deleted_at === null)
    .filter((b) => b.t === "link" || isOk(can(v, "board.view", boardTarget(b))))
    .sort((a, b) => a.ord - b.ord)
    .map(boardItem);
  return ok(list);
}

function boardGate(d: FakeDb, boardId: string): { board: BoardRow } | Fail {
  const b = d.boards.find((x) => x.id === boardId && x.t === "board");
  if (!b) return NOT_FOUND;
  const a = can(currentViewer(d), "board.view", boardTarget(b));
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result !== "ok") return FORBIDDEN; // 권한 없는 게시판은 "권한 없음"(D2 6장 확정) — 이름 · 글 수는 안 보냄
  return { board: b };
}

export async function get_board(id: string): Promise<Result<BoardItem>> {
  const d = getDb();
  const g = boardGate(d, id);
  return "board" in g ? ok(boardItem(g.board)) : g;
}

/* ── 글 목록 (D3 16장 C list_posts · D4 3-6 · 3-10 · 15장 C) ─ */

export type { ListPostsInput };

export async function list_posts(boardId: string, input: ListPostsInput = {}): Promise<Result<ListPostsResult>> {
  const d = getDb();
  const g = boardGate(d, boardId);
  if (!("board" in g)) return g;
  const v = currentViewer(d);
  const rows = d.posts.filter((x) => x.board_id === boardId);
  const plan = planList(g.board, v, rows, (p) => postTarget(d, p), input, (p, q) => p.search_text.toLowerCase().includes(q));
  return ok(finishList(plan, (p) => postItem(d, p, v.id)));
}

/** 글 하나를 받을 때: 그 묶음에서 보는 사람이 읽을 수 있는 사진들(묶음 안의 차례) */
function groupOf(d: FakeDb, v: Viewer, p: PostRow): string[] {
  if (p.kind !== "album") return [];
  return groupIdsOf(p, d.posts.filter((x) => x.board_id === p.board_id && readable(d, v, x)));
}

/* ── 글 한 편 ───────────────────────────────────────────── */

export async function get_post(id: string): Promise<Result<PostDetail>> {
  const d = getDb();
  const v = currentViewer(d);
  const p = d.posts.find((x) => x.id === id);
  const t = p ? postTarget(d, p) : null;
  if (!p || !t) return NOT_FOUND;

  const a = can(v, "post.view", t);
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "hidden") return FORBIDDEN; // 게시판을 못 봄(게시판이 먼저)
  if (a.result === "blocked") {
    if (a.reason === "password") return { ok: false, error: "locked", lock: lockRow(p, "password") };
    return FORBIDDEN; // 멤버 공개 글 — 제목 · 본문은 안 보냄
  }

  // 이전 · 다음 글 = 읽을 수 있는 글끼리만(D4 11장 3번)
  const siblings = d.posts.filter((x) => x.board_id === p.board_id).filter((x) => readable(d, v, x));
  return ok({ ...withGroup(postItem(d, p, v.id), groupOf(d, v, p)), ...nearOf(siblings, p.id), related: relatedOf(d, v, p.id), ...(p.kind === "card" ? { card: { versions: versionsOf(d, v, p), logs: logsOf(d, v, p.id) } } : {}) });
}

/** 글 비밀번호 확인(D2 4-1 · POSTPW_LOCK · X1-13) — 비교는 문 안에서만 */
export async function post_unlock(id: string, password: string): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const p = d.posts.find((x) => x.id === id);
  const t = p ? postTarget(d, p) : null;
  if (!p || !t) return NOT_FOUND;
  const view = can(v, "post.view", t);
  if (view.result === "ok") return ok({ id }); // 이미 열림(쓴 사람 · 주인 · 통과표)
  if (!isOk(can(v, "post.unlock", t))) return view.result === "notfound" ? NOT_FOUND : FORBIDDEN;

  const key = `postpw:${v.id ?? "guest"}:${id}`; // 서버에서는 "아이디 + 접속한 곳"의 해시(D2 12장 D)
  const windowMs = POSTPW_LOCK.minutes * 60_000;
  // 먼저 세고 나서 비교해요(한꺼번에 여러 번 보내 잠금을 넘지 못하게 — X1-18)
  const tries = countHits(key, windowMs, true);
  if (tries > POSTPW_LOCK.tries) return { ok: false, error: "blocked", reason: "locked", left: 0 };

  const secret = d.post_secrets.find((s) => s.post_id === id);
  if (secret && secret.pw === password) {
    clearCount(key);
    addPass(id, secret.rev);
    return ok({ id });
  }
  const left = POSTPW_LOCK.tries - tries;
  return { ok: false, error: "blocked", reason: left <= 0 ? "locked" : "wrong", left: Math.max(0, left) };
}

/* ── 휴지통 (D2 4-6 · D3 10장 · trash_list) ─────────────── */

function daysLeft(deletedAt: string, now = Date.now()): number {
  const passed = Math.floor((now - Date.parse(deletedAt)) / 86_400_000);
  return Math.max(0, TRASH_DAYS - passed);
}

/** 휴지통 줄의 권한 함수용 칸 — 쓰기 쪽(되살리기 · 영구 삭제)도 같은 것을 써요 */
export function trashTargets(d: FakeDb): { id: string; kind: TrashItem["kind"]; label: string; deleted_at: string; t: TrashTarget }[] {
  const out: { id: string; kind: TrashItem["kind"]; label: string; deleted_at: string; t: TrashTarget }[] = [];
  const boardDeleted = (boardId: string) => d.boards.some((b) => b.id === boardId && b.deleted_at !== null);
  for (const b of d.boards) {
    if (b.t !== "board" || !b.deleted_at) continue;
    out.push({ id: b.id, kind: "board", label: b.name, deleted_at: b.deleted_at, t: { kind: "board", deleted_by: b.deleted_by, author_id: null, author_is_owner: false } });
  }
  for (const p of d.posts) {
    if (!p.deleted_at) continue;
    out.push({
      id: p.id,
      kind: "post",
      label: p.title,
      deleted_at: p.deleted_at,
      t: { kind: "post", deleted_by: p.deleted_by, author_id: p.author_id, author_is_owner: isOwnerId(d, p.author_id), vis: p.vis, board_deleted: boardDeleted(p.board_id) },
    });
  }
  for (const e of d.memo_entries) {
    if (!e.deleted_at) continue;
    const p = d.posts.find((x) => x.id === e.post_id);
    if (!p || p.deleted_at) continue; // 타래째 지워진 낱장은 타래 한 줄에 같이(D3 10장)
    out.push({
      id: e.id,
      kind: "memo_entry",
      label: plainText(e.body).replace(/\s+/g, " ").slice(0, 30) || "메모",
      deleted_at: e.deleted_at,
      // 낱장은 그 타래의 공개 범위를 따라가요(남의 비공개 타래의 낱장도 공동 작성자에게 안 보임)
      t: { kind: "memo_entry", deleted_by: e.deleted_by, author_id: p.author_id, author_is_owner: isOwnerId(d, e.author_id), vis: p.vis, board_deleted: d.boards.some((b) => b.id === p.board_id && b.deleted_at !== null) },
    });
  }
  // 지운 위젯(F16 · D3 10장 "그 밖") — 위젯 이름으로. 지운 사람 · 주인 · 휴지통을 맡은 공동 작성자가 봐요(D2 4-6)
  for (const w of d.widgets) {
    if (!w.deleted_at) continue;
    out.push({ id: w.id, kind: "widget", label: w.name, deleted_at: w.deleted_at, t: { kind: "widget", deleted_by: w.deleted_by, author_id: null, author_is_owner: false } });
  }
  for (const c of d.comments) {
    if (!c.deleted_at) continue;
    const p = d.posts.find((x) => x.id === c.post_id);
    if (!p || p.deleted_at) continue; // 글째 지워진 댓글은 글 한 줄에 같이(D3 10장)
    out.push({
      id: c.id,
      kind: "comment",
      label: c.body.slice(0, 30),
      deleted_at: c.deleted_at,
      // 댓글은 그 글의 공개 범위를 따라가요(남의 비공개 글의 댓글도 공동 작성자에게 안 보임)
      t: { kind: "comment", deleted_by: c.deleted_by, author_id: p.author_id, author_is_owner: isOwnerId(d, c.author_id), vis: p.vis },
    });
  }
  return out;
}

/**
 * 휴지통 줄의 "종류 · 게시판" 칸(F21 ② · 시안 12-7 tRows): 있던 게시판의 종류는 늘 · 이름은 보는 사람이 그 게시판을 볼 수 있을 때만.
 * 게시판 줄은 그 안의 글 수(보는 사람이 읽을 수 있는 글만 — 남의 비공개 글 수가 새지 않게).
 */
function trashPlace(d: FakeDb, v: Viewer, x: ReturnType<typeof trashTargets>[number]): Pick<TrashItem, "post_kind" | "board_name" | "post_count"> {
  if (x.kind === "widget") return { post_kind: null, board_name: null };
  if (x.kind === "board") {
    const b = d.boards.find((y) => y.id === x.id);
    const n = d.posts.filter((p) => p.board_id === x.id && (p.deleted_at === null || p.deleted_at === b?.deleted_at) && (v.role === "owner" || p.vis !== "private" || p.author_id === v.id)).length;
    return { post_kind: b?.kind ?? null, board_name: null, post_count: n };
  }
  const postId = x.kind === "post" ? x.id : x.kind === "comment" ? d.comments.find((c) => c.id === x.id)?.post_id : d.memo_entries.find((e) => e.id === x.id)?.post_id;
  const p = d.posts.find((y) => y.id === postId);
  const b = p ? d.boards.find((y) => y.id === p.board_id) : undefined;
  const seeBoard = !!b && b.deleted_at === null && isOk(can(v, "board.view", boardTarget(b)));
  return { post_kind: b?.kind ?? p?.kind ?? null, board_name: seeBoard ? b!.name : null };
}

/** 딸린 줄(지운 댓글 · 메모 낱장)이 붙은 글의 권한 칸(이 브라우저의 통과표까지) — 못 찾으면 null */
function parentTarget(d: FakeDb, x: ReturnType<typeof trashTargets>[number]) {
  const postId = x.kind === "comment" ? d.comments.find((c) => c.id === x.id)?.post_id : d.memo_entries.find((e) => e.id === x.id)?.post_id;
  const p = d.posts.find((y) => y.id === postId);
  return p ? postTarget(d, p) : null;
}

export async function trash_list(): Promise<Result<TrashItem[]>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!isOk(can(v, "trash.own"))) return FORBIDDEN;
  const items: TrashItem[] = trashTargets(d)
    .filter((x) => isOk(can(v, "trash.see", x.t)))
    .sort((a, b) => b.deleted_at.localeCompare(a.deleted_at))
    .map((x) => ({
      id: x.id,
      kind: x.kind,
      // 딸린 줄(댓글 · 낱장)의 내용 앞머리는 그 글을 읽을 수 있는 사람에게만 — 아니면 종류 이름만(정답지 J2-b · 서버 문과 같은 함수)
      label: x.kind === "comment" || x.kind === "memo_entry" ? trashChildLabel(v, x.kind, x.label, parentTarget(d, x)) : x.label,
      deleted_at: x.deleted_at,
      deleted_by_name: nicknameOf(d, x.t.deleted_by),
      days_left: daysLeft(x.deleted_at),
      deleted_by: x.t.deleted_by,
      author_id: x.t.author_id,
      author_is_owner: x.t.author_is_owner,
      vis: x.t.vis,
      board_deleted: x.t.board_deleted,
      ...(v.role === "owner" && x.t.vis === "private" ? { private_mark: true } : {}),
      ...trashPlace(d, v, x),
    }));
  return ok(items);
}

/* ── 캘린더 · D-day (D3 13장 ① · 손님 스위치) ──────────── */

export async function calendar_list(): Promise<Result<CalendarResult>> {
  const d = getDb();
  const visible = isOk(can(currentViewer(d), "calendar.view", { guest_calendar: d.home_public.guest_calendar }));
  // 만든 사람 번호(by)는 싣지 않아요(D7 H12) · 시작한 날 차례
  return ok({ visible, events: visible ? [...d.calendar_events].sort(byStart).map(calendarItem) : [] });
}

export async function dday_list(): Promise<Result<DdayResult>> {
  const d = getDb();
  const visible = isOk(can(currentViewer(d), "dday.view", { guest_dday: d.home_public.guest_dday }));
  return ok({ visible, ddays: visible ? [...d.ddays].sort(byOrd) : [] });
}
