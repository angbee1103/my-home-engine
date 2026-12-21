/**
 * 가짜 문 — 댓글(포스팅형만 · D2 4-3 · D4 4-1 · D7 F).
 *
 * 누가:
 * - 읽기 = 그 글을 읽을 수 있는 사람(비밀번호를 안 푼 사람 · 잠금 줄만 보는 사람은 못 읽음 — D7 F2).
 *   게시판 댓글이 "끔"이면 영역이 통째로 안 보여서 줄도 안 줘요(달린 댓글은 지우지 않음 — D4 11장 4번).
 * - 쓰기 = 게시판 댓글 켬 + 그 글의 "댓글 받기" 켬 + 그 글을 읽을 수 있음. 손님 쪽(손님 · 승인 대기 · 세계 전용 멤버)은
 *   이름 칸(GUEST_NAME_MAX) + "(손님)" · 도배 막기(GUEST_FLOOD) · 사진은 못 붙임(D4 11장 5번).
 * - 고치기 = 로그인한 사람이 자기 것만(주인도 남의 것은 못 고침 — D7 F5). 손님 댓글은 못 고침.
 * - 지우기 = 내 것 / 주인 · 공동 작성자(주인의 것은 빼고) · 손님 댓글은 주인 · 공동 작성자만. 달린 답글도 같이(D4 4-1).
 */

import { can, guestLike, isOk } from "@/lib/auth/can";
import { GUEST_FLOOD } from "@/lib/config/limits";
import { toImageRef } from "@/lib/media/refs";
import { nameKey } from "@/lib/text/names";
import type { CommentItem, CommentRow, Fail, FakeDb, Result } from "../types";
import { checkComment, checkGuestName, invalidOf } from "../validate";
import { noteAudit } from "./audit";
import { attachToPost, checkRefs } from "./files";
import { FORBIDDEN, NOT_FOUND } from "./read";
import { countHits, getDb, mutate } from "./store";
import { currentViewer, isOwnerId, nicknameOf, postTarget } from "./targets";
import { noteComment, recount } from "./notify";

const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const ok = <T>(data: T): Result<T> => ({ ok: true, data: structuredClone(data) });

function newId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `c-${crypto.randomUUID()}`;
  } catch {
    /* 예비 길로 */
  }
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

/** 글과 그 글의 권한 대상 — 없거나 못 읽으면 "없는 것처럼" */
function postOf(d: FakeDb, postId: string) {
  const p = d.posts.find((x) => x.id === postId);
  const t = p ? postTarget(d, p) : null;
  return p && t ? { p, t } : null;
}

const boardOff = (d: FakeDb, boardId: string) => d.boards.find((b) => b.id === boardId)?.comments === "off";

/** 승인된 사람(멤버 · 공동 작성자 · 주인)의 닉네임과 닮은 이름인가 — 사칭 막기(D2 8장 5번 · X1-79) */
function nameTaken(d: FakeDb, name: string, mine: string | null): boolean {
  const key = nameKey(name);
  return d.members.some((m) => (m.role === "member" || m.role === "co" || m.role === "owner") && m.id !== mine && nameKey(m.nickname) === key);
}

/* ── 읽기 ───────────────────────────────────────────────── */

export async function list_comments(postId: string): Promise<Result<CommentItem[]>> {
  const d = getDb();
  const v = currentViewer(d);
  const x = postOf(d, postId);
  if (!x || !isOk(can(v, "comment.view", x.t))) return NOT_FOUND;
  if (x.p.kind !== "posting" || boardOff(d, x.p.board_id)) return ok([]);

  const live = d.comments.filter((c) => c.post_id === postId && c.deleted_at === null);
  const item = (c: CommentRow): CommentItem => ({
    id: c.id,
    post_id: c.post_id,
    parent_id: c.parent_id,
    name: c.guest_name ?? nicknameOf(d, c.author_id),
    guest: c.guest_name !== null,
    author_id: c.author_id,
    author_is_owner: isOwnerId(d, c.author_id),
    body: c.body,
    photo: c.photo ?? null,
    created_at: c.created_at,
    edited: c.updated_at !== c.created_at,
  });
  const byTime = (a: { created_at: string }, b: { created_at: string }) => a.created_at.localeCompare(b.created_at);
  const out: CommentItem[] = [];
  for (const top of live.filter((c) => c.parent_id === null).sort(byTime)) {
    out.push(item(top));
    for (const r of live.filter((c) => c.parent_id === top.id).sort(byTime)) out.push(item(r));
  }
  return ok(out);
}

/* ── 쓰기 ───────────────────────────────────────────────── */

export type CommentInput = { body: unknown; guest_name?: unknown; parent_id?: unknown; photo?: unknown };

export async function comment_create(postId: string, input: CommentInput): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const x = postOf(d, postId);
  if (!x) return NOT_FOUND;
  const { t } = x;

  const guest = guestLike(v); // 승인 대기 · 세계 전용 멤버도 손님처럼(D7 9장 3번)
  const floodKey = `guestflood:${v.id ?? "guest"}`; // 서버에서는 접속한 곳의 해시
  const windowMs = GUEST_FLOOD.windowMinutes * 60_000;
  const flooded = guest && countHits(floodKey, windowMs, false) >= GUEST_FLOOD.max;
  const a = can(v, "comment.create", { post: t, flooded });
  if (!isOk(a)) return can(v, "post.view", t).result === "notfound" ? NOT_FOUND : refuse(a); // 못 읽는 글은 없는 것처럼

  const body = checkComment(input.body);
  if (!body.ok) return invalidOf(body); // 빈 칸 · 너무 김을 따로(D9 3장 12번)

  let guestName: string | null = null;
  if (guest) {
    const n = checkGuestName(input.guest_name);
    if (!n.ok) return invalidOf(n);
    if (nameTaken(d, n.value, v.id)) return invalid("guest_name_taken"); // 멤버 닉네임과 같은 · 닮은 이름
    guestName = n.value;
  }

  // 사진: 로그인한 사람만 · 글 설정이 허용일 때 · 내가 올린 것만(X1-15)
  let photo = null;
  if (input.photo !== undefined && input.photo !== null) {
    if (!isOk(can(v, "comment.photo", t))) return FORBIDDEN;
    photo = toImageRef(input.photo);
    if (!photo || !("file" in photo)) return invalid("photo");
    const bad = checkRefs(d, v, [photo], null);
    if (bad) return bad;
  }

  let parent: string | null = null;
  let replyTo: string | null = null;
  if (input.parent_id !== undefined && input.parent_id !== null) {
    const pc = d.comments.find((c) => c.id === input.parent_id && c.post_id === postId && c.deleted_at === null);
    if (!pc) return invalid("parent_id");
    replyTo = pc.id;
    parent = pc.parent_id ?? pc.id; // 답글은 한 칸까지(REPLY_DEPTH) — 답글에 답글을 달면 같은 댓글 아래에 나란히
  }

  if (guest) countHits(floodKey, windowMs, true);
  const id = newId();
  const now = new Date().toISOString();
  mutate((db) => {
    db.comments.push({ id, post_id: postId, author_id: guest ? null : v.id, guest_name: guestName, parent_id: parent, body: body.value, photo, created_at: now, updated_at: now, deleted_at: null, deleted_by: null });
    if (photo) attachToPost(db, v.id, [photo], postId); // 붙인 뒤로는 그 글을 읽는 사람이 봐요
    noteComment(db, guest ? null : v.id, x.p, replyTo, id); // 내 글에 댓글 · 내 댓글에 답글 알림(F22 · D8 4-2)
  });
  return ok({ id });
}

/** 내 댓글 고치기([저장] → 시각 옆 "· 수정됨") */
export async function comment_update(id: string, input: { body: unknown }): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const c = d.comments.find((x) => x.id === id && x.deleted_at === null);
  const x = c ? postOf(d, c.post_id) : null;
  if (!c || !x) return NOT_FOUND;
  if (!isOk(can(v, "comment.view", x.t)) || boardOff(d, x.p.board_id)) return NOT_FOUND;
  const a = can(v, "comment.edit", { post: x.t, author_id: c.author_id, author_is_owner: isOwnerId(d, c.author_id), guest: c.guest_name !== null });
  if (!isOk(a)) return refuse(a);
  const body = checkComment(input.body);
  if (!body.ok) return invalidOf(body);
  mutate((db) => {
    const row = db.comments.find((r) => r.id === id);
    if (row) Object.assign(row, { body: body.value, updated_at: new Date().toISOString() });
  });
  return ok({ id });
}

export async function comment_delete(id: string): Promise<Result<{ count: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  const c = d.comments.find((x) => x.id === id && x.deleted_at === null);
  const x = c ? postOf(d, c.post_id) : null;
  if (!c || !x) return NOT_FOUND;
  const a = can(v, "comment.delete", { post: x.t, author_id: c.author_id, author_is_owner: isOwnerId(d, c.author_id), guest: c.guest_name !== null });
  if (!isOk(a)) return a.result === "hidden" && !isOk(can(v, "comment.view", x.t)) ? NOT_FOUND : refuse(a);
  const now = new Date().toISOString();
  let count = 0;
  const others = c.guest_name !== null || c.author_id !== v.id; // 남의 댓글(손님 댓글 포함) — 관리 기록에 남겨요(D3 4장)
  mutate((db) => {
    for (const r of db.comments) {
      if ((r.id === id || r.parent_id === id) && r.deleted_at === null) {
        Object.assign(r, { deleted_at: now, deleted_by: v.id });
        count++;
      }
    }
    recount(db, `post:${c.post_id}:comments`);
    if (others) noteAudit(db, v.id, "comment.remove", null, { count });
  });
  return ok({ count }); // 달린 답글도 같이(D4 4-1)
}
