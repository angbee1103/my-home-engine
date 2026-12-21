/**
 * 가짜 문 — 메모형(D4 4-3 · D3 5-4 · 12장 5번 · D5 7-4 · 시안 4-1 ~ 4-4).
 *
 * - list_memo_entries = 타래의 낱장들(그 타래를 읽을 수 있는 사람만 · 쓴 때 차례).
 * - memo_create = 새 메모(제목 · 태그 하나 · 첫 메모 · 공개 범위 · 상태 · 맨 앞에 고정) — 그 게시판에 쓸 수 있는 사람.
 * - memo_update = 타래의 제목 · 태그 · 공개 범위 · 고정 · 상태 — **타래를 시작한 사람만**(post.edit · D3 12장 5번).
 *   고정은 게시판마다 MEMO_PIN_MAX까지(D5 7-4). 공개 범위 · 비밀번호를 바꾸면 비밀번호 판을 올려요(X1-13).
 * - memo_append = 이어 쓰기([메모 잇기]) — 그 게시판에 쓸 수 있는 사람(memo.append) · 완결한 타래는 막힘(D4 11장 6번).
 * - memo_entry_update = 낱장 고치기 — 그 낱장을 쓴 사람만(주인도 남의 낱장은 못 고침 · D7 E10).
 * - memo_entry_delete = 낱장 지우기(휴지통으로) — 쓴 사람 · 주인 · 공동 작성자(주인의 낱장은 빼고). 첫 메모는 따로 못 지움(타래째).
 * - 낱장 사진은 "내가 올린 것 또는 이 타래의 것"만(X1-15 · checkRefs) · 붙이면 그 타래의 것이에요.
 *
 * - memo_seen = 이 타래를 어디까지 봤나(목록의 "새 N" · 타래의 "새" — 백엔드 B7 · 사람마다). 승인된 사람만(손님 쪽은 화면이
 *   그 기기에 둬요) · 앞으로만 · 마지막 낱장보다 앞서지 않게. 본 적이 없으면 승인한 때(read.ts의 seenOf).
 * - 남의 낱장을 지우면 관리 기록 한 줄(memo.remove — 댓글과 같은 무게 · 백엔드 B7).
 *
 * 쓴 사람 · 쓴 때 · 게시판은 문이 정해요 — 화면이 보낸 값은 안 믿어요(D7 E3).
 * 이어지면 참여한 사람들에게 알림이 가는 것은 F22(알림)에서 더해요.
 */

import { can, isOk } from "@/lib/auth/can";
import type { MemoEntryTarget, Viewer } from "@/lib/auth/types";
import { MEMO_PIN_MAX } from "@/lib/config/limits";
import { plainText } from "@/lib/richtext/blocks";
import { checkAlign, checkEntry, checkStatus, memoData, memoSearchText, readMemo } from "../memo";
import type { Fail, FakeDb, MemoEntryItem, MemoEntryRow, PostRow, Result } from "../types";
import { checkPostPassword, checkTags, checkTitle, checkVis } from "../validate";
import { dropDraft } from "./draft";
import { noteAudit } from "./audit";
import { attachToPost, checkRefs } from "./files";
import { FORBIDDEN, NOT_FOUND, seenOf } from "./read";
import { getDb, mutate } from "./store";
import { boardTarget, currentViewer, isOwnerId, nicknameOf, postTarget } from "./targets";
import { noteMemo, recount } from "./notify";

const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const done = <T>(data: T): Result<T> => ({ ok: true, data });

function newId(prefix: string): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `${prefix}-${crypto.randomUUID()}`;
  } catch {
    /* 예비 길로 */
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

/** 읽을 수 있는 메모 타래(못 읽으면 없는 것처럼) */
function readableThread(d: FakeDb, v: Viewer, id: unknown): { p: PostRow; t: NonNullable<ReturnType<typeof postTarget>> } | null {
  if (typeof id !== "string") return null;
  const p = d.posts.find((x) => x.id === id);
  const t = p ? postTarget(d, p) : null;
  if (!p || !t || p.kind !== "memo" || !isOk(can(v, "post.view", t))) return null;
  return { p, t };
}

const alive = (d: FakeDb, postId: string) => d.memo_entries.filter((e) => e.post_id === postId && e.deleted_at === null).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));

function entryTarget(d: FakeDb, t: NonNullable<ReturnType<typeof postTarget>>, e: MemoEntryRow, firstId: string | undefined): MemoEntryTarget {
  return { post: t, author_id: e.author_id, author_is_owner: isOwnerId(d, e.author_id), first: e.id === firstId };
}

function searchOf(db: FakeDb, p: PostRow, title = p.title, tags = p.tags): string {
  return memoSearchText(title, alive(db, p.id).map((e) => plainText(e.body)), tags);
}

/**
 * 이 게시판의 고정 타래 수 — **보는 사람이 목록에서 읽을 수 있는 것만**(지운 것 · 이 타래 빼고).
 * 목록의 "(N/4)"(read.ts의 pins)와 같은 숫자를 봐요. 그래서 못 보는 타래가 있다는 것이 거절로 드러나지 않고,
 * 내 화면 맨 앞에는 늘 MEMO_PIN_MAX개까지예요(결정 2026-12-08 · F23 나-07 — 다 보는 주인 화면엔 더 많이 보일 수 있음).
 */
function pinCount(d: FakeDb, v: Viewer, boardId: string, except: string | null): number {
  return d.posts.filter((p) => {
    if (p.board_id !== boardId || p.kind !== "memo" || !p.pinned || p.deleted_at !== null || p.id === except) return false;
    const t = postTarget(d, p);
    return !!t && isOk(can(v, "post.list", t));
  }).length;
}

/* ── 읽기 ───────────────────────────────────────────────── */

export async function list_memo_entries(postId: string): Promise<Result<MemoEntryItem[]>> {
  const d = getDb();
  const v = currentViewer(d);
  const found = readableThread(d, v, postId);
  if (!found) {
    // 못 읽는 타래: 없는 것처럼 / 게시판을 못 봄 · 잠긴 타래 → 권한 없음(낱장은 하나도 안 보냄)
    const p = d.posts.find((x) => x.id === postId && x.kind === "memo");
    const t = p ? postTarget(d, p) : null;
    const a = t ? can(v, "post.view", t) : null;
    return !a || a.result === "notfound" ? NOT_FOUND : FORBIDDEN;
  }
  const list = alive(d, postId);
  const firstId = list[0]?.id;
  return done(
    structuredClone(
      list.map((e) => ({
        id: e.id,
        post_id: e.post_id,
        name: nicknameOf(d, e.author_id),
        author_id: e.author_id,
        author_is_owner: isOwnerId(d, e.author_id),
        first: e.id === firstId,
        body: e.body,
        photos: e.photos,
        bg: e.bg,
        created_at: e.created_at,
        edited: e.updated_at !== e.created_at,
      })),
    ),
  );
}

/* ── 새 메모 ────────────────────────────────────────────── */

export type MemoCreateInput = {
  title: unknown;
  tags?: unknown;
  vis: unknown;
  password?: unknown;
  status?: unknown;
  /** 글 정렬(타래 전체) */
  align?: unknown;
  pinned?: unknown;
  /** 첫 메모 — { body(굵게만), photos, bg } */
  first: unknown;
};

export async function memo_create(boardId: string, input: MemoCreateInput): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const b = d.boards.find((x) => x.id === boardId && x.t === "board");
  if (!b || b.kind !== "memo") return NOT_FOUND;
  const bt = boardTarget(b);
  const a = can(v, "post.create", bt);
  if (!isOk(a)) return refuse(a);

  const title = checkTitle(input?.title);
  const vis = checkVis(input?.vis);
  const tags = checkTags(input?.tags);
  const status = input?.status === undefined ? ({ ok: true, value: "open" } as const) : checkStatus(input.status);
  const align = input?.align === undefined ? ({ ok: true, value: "left" } as const) : checkAlign(input.align);
  const bad = [title, vis, tags, status, align].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
  if (bad.length || !title.ok || !vis.ok || !tags.ok || !status.ok || !align.ok) return invalid(...bad);
  if (tags.value.length > 1) return invalid("tags"); // 메모의 태그는 하나(D4 4-3)
  const first = checkEntry((input.first && typeof input.first === "object" ? input.first : {}) as Record<string, unknown>);
  if (!first.ok) return invalid(first.field);
  const refBad = checkRefs(d, v, first.value.photos, null);
  if (refBad) return refBad;

  const choice = can(v, "post.vis_choice", { board: bt, vis: vis.value });
  if (!isOk(choice)) return refuse(choice);
  let pw: string | null = null;
  if (vis.value === "password") {
    const c = checkPostPassword(input.password);
    if (!c.ok) return invalid(c.field);
    pw = c.value;
  }
  const pinned = input.pinned === true;
  if (pinned && pinCount(d, v, b.id, null) >= MEMO_PIN_MAX) return { ok: false, error: "blocked", reason: "pin_full" };

  const id = newId("p");
  const now = new Date().toISOString();
  mutate((db) => {
    db.posts.push({
      id,
      board_id: b.id,
      kind: "memo",
      author_id: v.id, // 문이 정함
      title: title.value,
      vis: vis.value,
      tags: tags.value,
      pinned,
      search_text: memoSearchText(title.value, [first.value.plain], tags.value),
      data: memoData(status.value, align.value),
      cover: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      deleted_by: null,
    });
    db.memo_entries.push({ id: newId("me"), post_id: id, author_id: v.id, body: first.value.body, photos: first.value.photos, bg: first.value.bg, created_at: now, updated_at: now, deleted_at: null, deleted_by: null });
    if (pw !== null) db.post_secrets.push({ post_id: id, pw, rev: 1 });
    attachToPost(db, v.id, first.value.photos, id);
    dropDraft(db, v.id, b.id, null); // [올리기]를 누르면 쓰던 글은 지워져요(D4 3-4)
  });
  return done({ id });
}

/* ── 타래 고치기(시작한 사람만) ─────────────────────────── */

export type MemoUpdateInput = { title?: unknown; tags?: unknown; vis?: unknown; password?: unknown; pinned?: unknown; status?: unknown; align?: unknown };

/** 보내지 않은 칸은 그대로 둬요([제목 고치기]는 title만 · [완결로 바꾸기]는 status만 …) */
export async function memo_update(id: string, input: MemoUpdateInput): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const found = readableThread(d, v, id);
  if (!found) return NOT_FOUND;
  const { p, t } = found;
  const a = can(v, "post.edit", t);
  if (!isOk(a)) return refuse(a);

  const title = input.title === undefined ? ({ ok: true, value: p.title } as const) : checkTitle(input.title);
  const tags = input.tags === undefined ? ({ ok: true, value: p.tags } as const) : checkTags(input.tags);
  const vis = input.vis === undefined ? ({ ok: true, value: p.vis } as const) : checkVis(input.vis);
  const status = input.status === undefined ? ({ ok: true, value: readMemo(p.data).status } as const) : checkStatus(input.status);
  const align = input.align === undefined ? ({ ok: true, value: readMemo(p.data).align } as const) : checkAlign(input.align);
  const bad = [title, tags, vis, status, align].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
  if (bad.length || !title.ok || !tags.ok || !vis.ok || !status.ok || !align.ok) return invalid(...bad);
  if (tags.value.length > 1) return invalid("tags");
  const pinned = input.pinned === undefined ? p.pinned : input.pinned === true;
  if (pinned && !p.pinned && pinCount(d, v, p.board_id, p.id) >= MEMO_PIN_MAX) return { ok: false, error: "blocked", reason: "pin_full" };

  // 공개 범위를 바꿀 때만 게시판과 견줘요(앨범 album_update와 같은 생각 — 게시판을 나중에 좁혔어도 제목 · 고정 · 상태는 고칠 수 있게)
  if (vis.value !== p.vis) {
    const choice = can(v, "post.vis_choice", { board: t.board, vis: vis.value });
    if (!isOk(choice)) return refuse(choice);
  }
  let newPw: string | null = null;
  if (vis.value === "password") {
    const keep = (input.password === undefined || input.password === "") && p.vis === "password";
    if (!keep) {
      const c = checkPostPassword(input.password);
      if (!c.ok) return invalid(c.field);
      newPw = c.value;
    }
  }

  const now = new Date().toISOString();
  mutate((db) => {
    const row = db.posts.find((x) => x.id === id);
    if (!row) return;
    const visChanged = row.vis !== vis.value;
    Object.assign(row, { title: title.value, tags: tags.value, vis: vis.value, pinned, data: memoData(status.value, align.value), search_text: searchOf(db, row, title.value, tags.value), updated_at: now });
    const secret = db.post_secrets.find((x) => x.post_id === id);
    if (newPw !== null || visChanged) {
      if (secret) Object.assign(secret, { pw: newPw ?? (vis.value === "password" ? secret.pw : ""), rev: secret.rev + 1 });
      else if (newPw !== null) db.post_secrets.push({ post_id: id, pw: newPw, rev: 1 });
    }
  });
  return done({ id });
}

/* ── 낱장 ───────────────────────────────────────────────── */

export type EntryInput = { body?: unknown; photos?: unknown; bg?: unknown };

/** [메모 잇기] */
export async function memo_append(postId: string, input: EntryInput): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const found = readableThread(d, v, postId);
  if (!found) return NOT_FOUND;
  const a = can(v, "memo.append", found.t);
  if (!isOk(a)) return refuse(a); // 완결한 타래 = 막힘(memo_done) · 쓸 수 없는 사람 = 권한 없음
  const c = checkEntry(input ?? {});
  if (!c.ok) return invalid(c.field);
  const refBad = checkRefs(d, v, c.value.photos, postId);
  if (refBad) return refBad;

  const id = newId("me");
  const now = new Date().toISOString();
  mutate((db) => {
    db.memo_entries.push({ id, post_id: postId, author_id: v.id, body: c.value.body, photos: c.value.photos, bg: c.value.bg, created_at: now, updated_at: now, deleted_at: null, deleted_by: null });
    attachToPost(db, v.id, c.value.photos, postId);
    const row = db.posts.find((x) => x.id === postId);
    if (row) Object.assign(row, { search_text: searchOf(db, row) });
    if (row) noteMemo(db, v.id, row, id); // 타래에 낱장을 쓴 적 있는 사람들에게 알림(F22 · D8 4-2)
  });
  return done({ id });
}

function readableEntry(d: FakeDb, v: Viewer, entryId: unknown): { e: MemoEntryRow; t: MemoEntryTarget } | null {
  if (typeof entryId !== "string") return null;
  const e = d.memo_entries.find((x) => x.id === entryId && x.deleted_at === null);
  if (!e) return null;
  const found = readableThread(d, v, e.post_id);
  if (!found) return null;
  return { e, t: entryTarget(d, found.t, e, alive(d, e.post_id)[0]?.id) };
}

/** 낱장 고치기 — 쓴 사람만 · 내용만(사진 · 바탕은 그대로 — 시안 4-1의 [수정]은 글 칸뿐) */
export async function memo_entry_update(entryId: string, input: { body?: unknown }): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const found = readableEntry(d, v, entryId);
  if (!found) return NOT_FOUND;
  const a = can(v, "memo.entry_edit", found.t);
  if (!isOk(a)) return refuse(a);
  const c = checkEntry({ body: input?.body, photos: found.e.photos, bg: found.e.bg });
  if (!c.ok) return invalid(c.field);
  const now = new Date().toISOString();
  mutate((db) => {
    const row = db.memo_entries.find((x) => x.id === entryId);
    if (row) Object.assign(row, { body: c.value.body, updated_at: now });
    const p = db.posts.find((x) => x.id === found.e.post_id);
    if (p) Object.assign(p, { search_text: searchOf(db, p) });
  });
  return done({ id: entryId });
}

/** 낱장 지우기(휴지통으로) — 되살리기는 trash_restore([낱장 번호]) */
export async function memo_entry_delete(entryId: string): Promise<Result<{ count: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  const found = readableEntry(d, v, entryId);
  if (!found) return NOT_FOUND;
  const a = can(v, "memo.entry_delete", found.t);
  if (!isOk(a)) return refuse(a); // 첫 메모는 따로 못 지움(타래째)
  const now = new Date().toISOString();
  mutate((db) => {
    const row = db.memo_entries.find((x) => x.id === entryId);
    if (row) Object.assign(row, { deleted_at: now, deleted_by: v.id });
    const p = db.posts.find((x) => x.id === found.e.post_id);
    if (p) Object.assign(p, { search_text: searchOf(db, p) });
    recount(db, `memo:${found.e.post_id}`);
    if (found.e.author_id !== v.id) noteAudit(db, v.id, "memo.remove", null, { count: 1 }); // 남의 낱장(나간 사람 것 포함)
  });
  return done({ count: 1 });
}

/* ── 본 곳(사람마다 "새 N") ─────────────────────────────── */

/**
 * 이 타래를 여기까지 봤어요 — at = 화면이 받은 마지막 낱장의 때. 그 타래의 마지막 낱장보다 앞으로는 못 가고, 옛 때로 되돌리지도 않아요.
 * 답은 저장된 본 곳(늘 지금 것 이상) · noticed = 읽음이 된 이 타래의 내 알림 줄 수(있을 때만).
 */
export async function memo_seen(postId: string, at: unknown): Promise<Result<{ seen: string; noticed?: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!v.id || !isOk(can(v, "memo.seen"))) return FORBIDDEN; // 손님 · 승인 대기 · 거절됨은 그 기기에만 둬요
  const found = readableThread(d, v, postId);
  if (!found) return NOT_FOUND;
  if (typeof at !== "string" || Number.isNaN(Date.parse(at))) return invalid("at");
  const cur = seenOf(d, v, postId) ?? "";
  const last = alive(d, postId).at(-1)?.created_at ?? "";
  const want = new Date(Date.parse(at)).toISOString();
  const next = [want < last ? want : last, cur].sort().at(-1)!; // 마지막 낱장까지만 · 앞으로만
  let noticed = 0;
  if (next && next !== cur) {
    const me = v.id;
    mutate((db) => {
      const row = db.memo_seen.find((x) => x.member_id === me && x.post_id === postId);
      if (row) row.seen_at = next;
      else db.memo_seen.push({ member_id: me, post_id: postId, seen_at: next });
      noticed = recount(db, `memo:${postId}`, { to: me });
    });
  }
  return done({ seen: next || cur, ...(noticed ? { noticed } : {}) });
}
