import "server-only";
import { noteMemo } from "../notify/make";
import { recount } from "../notify/recount";
import { can, isOk } from "@/lib/auth/can";
import type { MemoEntryTarget, Viewer } from "@/lib/auth/types";
import { MEMO_PIN_MAX } from "@/lib/config/limits";
import { checkAlign, checkEntry, checkStatus, memoData, memoSearchText, readMemo } from "@/lib/data/memo";
import { boardTarget, postTargetOf } from "@/lib/data/readCore";
import type { Fail, MemoEntryItem } from "@/lib/data/types";
import { checkPostPassword, checkTags, checkTitle, checkVis } from "@/lib/data/validate";
import type { ImageRef } from "@/lib/media/refs";
import type { Blocks } from "@/lib/richtext/blocks";
import { writeAudit } from "../audit";
import { namesOf, toBoard, toPost } from "../boardRows";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid, type DoorCtx } from "../door";
import { attachToPost, ownRefsFail } from "../files/refs";
import { isIdLike, newId } from "../ids";
import { hashPassword } from "../password";
import { objOf } from "../postInput";
import { boardRow, nicknames, postWithTarget, postsWithTarget, refreshMemoSearch, type Lock, type PostWithTarget } from "../posts";
import { dropMyDraft } from "./posts";

/**
 * 메모형(25 문서 6장 B7 · D4 4-3 · D3 5-4 · 12장 5번 · D5 7-4) — 가짜 문(lib/data/fake/memo.ts)과 같은 이름 · 같은 차례 · 같은 답.
 *
 * - list_memo_entries = 타래의 낱장들(쓴 때 차례). "그 사람으로 내려가서" 읽어요 — DB의 읽기 규칙(0004 read_memo_entries)이
 *   못 읽는 타래의 낱장 · 지운 낱장을 처음부터 안 줘요(D7 G8). 못 읽는 타래는 없음 / 게시판을 못 봄 · 잠긴 타래는 권한 없음.
 * - memo_create = 새 메모(제목 · 태그 하나 · 첫 메모 · 공개 범위 · 상태 · 글 정렬 · 맨 앞에 고정) — 그 게시판에 쓸 수 있는 사람.
 *   [올리기]하면 그 게시판의 내 쓰던 글은 지워요(D4 3-4 · D10-B6 6장 B7 줄).
 * - memo_update = 타래의 제목 · 태그 · 공개 범위 · 고정 · 상태 · 글 정렬(타래 전체 · 2026-12-16) — **타래를 시작한 사람만**(post.edit · D7 E10).
 * - 맨 앞 고정은 게시판마다 MEMO_PIN_MAX까지 — **보는 사람이 목록에서 읽을 수 있는 고정 타래만** 세요(D9 3장 3번 · D7 D12 ·
 *   못 보는 타래가 있다는 것이 거절로 드러나지 않게). 고정을 거는 일은 그 게시판 줄을 붙잡고 해요(둘이 동시에 걸어도 한도 안).
 * - memo_append = 이어 쓰기 — 그 게시판에 쓸 수 있는 사람(memo.append) · 완결한 타래는 막힘(memo_done · D7 E11).
 * - memo_entry_update = 낱장 고치기 — 그 낱장을 쓴 사람만(주인도 남의 낱장은 못 고침 · D7 E10).
 * - memo_entry_delete = 낱장 지우기(휴지통으로) — 쓴 사람 · 주인 · 공동 작성자(주인의 낱장은 빼고). 첫 메모는 따로 못 지움(E11).
 *   남의 낱장을 지우면 관리 기록 한 줄(memo.remove — 백엔드 B7 · 가짜 문도 같은 줄).
 * - memo_seen = 이 타래를 어디까지 봤나(목록의 "새 N" · 타래의 "새" — 사람마다 · 25 문서 3장 B7 조각). 승인된 사람만 · 앞으로만 ·
 *   마지막 낱장보다 앞서지 않게. 본 적이 없으면 승인한 때(lib/server/boardRows.ts memoInfos).
 * - 낱장 사진은 "내가 올린 것 또는 이 타래의 것"만(X1-15 · S17) · 붙이면 그 타래의 것이에요.
 * 쓴 사람 · 쓴 때 · 게시판은 문이 정해요(D7 E3). 메모 잇기 알림은 B13에서 끼워요.
 * 쓰는 문은 그 타래를 붙잡아요(지우는 중인 타래에 낱장이 반쯤 붙지 않게 — D7 R17).
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

/** 읽을 수 있는 메모 타래(못 읽으면 없는 것처럼 — 가짜 문 readableThread) */
async function readableThread(tx: Tx, v: Viewer, id: unknown, lock: Lock): Promise<PostWithTarget | null> {
  const x = await postWithTarget(tx, id, lock);
  if (!x || x.p.kind !== "memo" || !isOk(can(v, "post.view", x.t))) return null;
  return x;
}

/** 살아 있는 낱장의 번호 · 쓴 사람(쓴 때 차례) */
async function aliveEntries(tx: Tx, postId: string): Promise<{ id: string; author_id: string | null; created_at: Date }[]> {
  const rows = (await tx`select id, author_id, created_at from app.memo_entries where post_id = ${postId} and deleted_at is null order by created_at, id`) as unknown as Raw[];
  return rows.map((r) => ({ id: r.id as string, author_id: (r.author_id as string | null) ?? null, created_at: r.created_at as Date }));
}

/**
 * 이 게시판의 고정 타래 수 — **보는 사람이 목록에서 읽을 수 있는 것만**(지운 것 · 이 타래 빼고 · 가짜 문 pinCount와 같은 셈).
 * 목록의 "(N/4)"와 같은 숫자예요. 화면과 같은 can()으로 셉니다(비밀번호를 푼 브라우저면 그 타래도).
 */
async function pinCount(tx: Tx, v: Viewer, boardId: string, except: string | null): Promise<number> {
  const rows = (await tx`
    select id from app.posts
    where board_id = ${boardId} and kind = 'memo' and pinned and deleted_at is null and id <> ${except ?? ""}`) as unknown as Raw[];
  const found = await postsWithTarget(
    tx,
    rows.map((r) => r.id as string),
  );
  return [...found.values()].filter((x) => isOk(can(v, "post.list", x.t))).length;
}

/* ── 읽기 ───────────────────────────────────────────────── */

export const list_memo_entries = defineDoor<{ id: unknown }, MemoEntryItem[]>({
  name: "list_memo_entries",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    const { tx, viewer: v } = ctx;
    if (!isIdLike(id)) return NOT_FOUND;
    // 읽기 규칙이 내준 타래만(못 읽는 타래 · 지운 타래는 줄이 없어요)
    const [r] = (await tx`select p.*, p.id = any(app.passed_posts()) as passed from app.posts p where p.id = ${id}`) as unknown as Raw[];
    if (!r) {
      // 못 읽는 타래: 없는 것처럼 / 게시판을 못 봄 · 잠긴 타래 → 권한 없음(낱장은 하나도 안 보냄 — 가짜 문과 같은 차례)
      const [g] = (await tx`select * from app.post_gate(${id})`) as unknown as Raw[];
      if (!g || g.kind !== "memo") return NOT_FOUND;
      const board = toBoard({ id: g.board_id, t: g.board_t, kind: g.board_kind, name: "", in_menu: false, on_desk: false, ord: 0, view: g.board_view, write: g.board_write, comments: g.board_comments, show_pw: g.board_show_pw, show_member: g.board_show_member, per_pc: 1, per_mob: 1, new_tab: false, deleted_at: g.board_deleted ? new Date(0) : null });
      const p = toPost({ id: g.id, board_id: g.board_id, kind: g.kind, author_id: null, title: "", vis: g.vis, created_at: g.created_at ?? new Date(0), deleted_at: g.deleted ? new Date(0) : null });
      const a = can(v, "post.view", postTargetOf(p, board, false, false));
      return a.result === "notfound" || a.result === "ok" ? NOT_FOUND : FORBIDDEN;
    }
    if (r.kind !== "memo") return NOT_FOUND;
    const [b] = (await tx`select * from app.boards where id = ${r.board_id as string}`) as unknown as Raw[];
    if (!b) return NOT_FOUND;
    const p = toPost(r);
    const author = await namesOf(tx, [p.author_id]);
    const t = postTargetOf(p, toBoard(b), p.author_id ? author.get(p.author_id)?.owner === true : false, r.passed === true);
    if (!isOk(can(v, "post.view", t))) return NOT_FOUND; // 규칙과 can()이 다르게 답하면 좁은 쪽으로

    const rows = (await tx`
      select id, post_id, author_id, body, photos, bg, created_at, updated_at
      from app.memo_entries where post_id = ${p.id} order by created_at, id`) as unknown as Raw[];
    const names = await namesOf(
      tx,
      rows.map((e) => (e.author_id as string | null) ?? null),
    );
    const firstId = rows[0]?.id as string | undefined;
    return done(
      rows.map((e) => {
        const by = (e.author_id as string | null) ?? null;
        const n = by ? names.get(by) : undefined;
        return {
          id: e.id as string,
          post_id: e.post_id as string,
          name: n?.nickname ?? null,
          author_id: by,
          author_is_owner: n?.owner === true,
          first: e.id === firstId,
          body: e.body as Blocks,
          photos: (e.photos as ImageRef[]) ?? [],
          bg: (e.bg as string | null) ?? null,
          created_at: iso(e.created_at),
          edited: iso(e.updated_at) !== iso(e.created_at),
        };
      }),
    );
  },
});

/* ── 새 메모 ────────────────────────────────────────────── */

type CreateIn = { boardId: unknown; input: Record<string, unknown> };

export const memo_create = defineDoor<CreateIn, { id: string }>({
  name: "memo_create",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { boardId: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { boardId, input }) => {
    const v = ctx.viewer;
    // 맨 앞에 고정하며 올리면 게시판 줄을 붙잡아요(둘이 동시에 고정해도 한도를 넘지 않게) · 아니면 함께 붙잡기만
    const b = await boardRow(ctx.tx, boardId, input.pinned === true ? "update" : "share");
    if (!b || b.t !== "board" || b.kind !== "memo") return NOT_FOUND;
    const bt = boardTarget(b);
    const a = can(v, "post.create", bt);
    if (!isOk(a)) return refuse(a);

    const title = checkTitle(input.title);
    const vis = checkVis(input.vis);
    const tags = checkTags(input.tags);
    const status = input.status === undefined ? ({ ok: true, value: "open" } as const) : checkStatus(input.status);
    const align = input.align === undefined ? ({ ok: true, value: "left" } as const) : checkAlign(input.align);
    const bad = [title, vis, tags, status, align].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
    if (bad.length || !title.ok || !vis.ok || !tags.ok || !status.ok || !align.ok) return invalid(...bad);
    if (tags.value.length > 1) return invalid("tags"); // 메모의 태그는 하나(D4 4-3)
    const first = checkEntry(objOf(input.first));
    if (!first.ok) return invalid(first.field);
    const refBad = await ownRefsFail(ctx.tx, v, first.value.photos, null);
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
    if (pinned && (await pinCount(ctx.tx, v, b.id, null)) >= MEMO_PIN_MAX) return { ok: false, error: "blocked", reason: "pin_full" };

    const id = newId();
    const data = memoData(status.value, align.value);
    await ctx.tx`
      insert into app.posts (id, board_id, kind, author_id, title, vis, tags, pinned, search_text, data, cover, created_at, updated_at)
      values (${id}, ${b.id}, 'memo', ${v.id}, ${title.value}, ${vis.value}, ${tags.value}, ${pinned},
              ${memoSearchText(title.value, [first.value.plain], tags.value)}, ${ctx.tx.json(data as never)}, null,
              ${ctx.now}::timestamptz, ${ctx.now}::timestamptz)`;
    await ctx.tx`
      insert into app.memo_entries (id, post_id, author_id, body, photos, bg, created_at, updated_at)
      values (${newId()}, ${id}, ${v.id}, ${ctx.tx.json(first.value.body as never)}, ${ctx.tx.json(first.value.photos as never)}, ${first.value.bg},
              ${ctx.now}::timestamptz, ${ctx.now}::timestamptz)`;
    if (pw !== null) await ctx.tx`insert into app.post_secrets (post_id, pw_hash, rev) values (${id}, ${await hashPassword(pw)}, 1)`;
    await attachToPost(ctx.tx, v.id, first.value.photos, id);
    await dropMyDraft(ctx, v.id, b.id, null); // [올리기]를 누르면 쓰던 글은 지워져요(D4 3-4)
    return done({ id });
  },
});

/* ── 타래 고치기(시작한 사람만) ─────────────────────────── */

type UpdateIn = { id: unknown; input: Record<string, unknown> };

/** 보내지 않은 칸은 그대로 둬요([제목 고치기]는 title만 · [완결로 바꾸기]는 status만 …) */
export const memo_update = defineDoor<UpdateIn, { id: string }>({
  name: "memo_update",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { id, input }) => {
    const v = ctx.viewer;
    const found = await readableThread(ctx.tx, v, id, "update");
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
    if (pinned && !p.pinned) {
      await boardRow(ctx.tx, p.board_id, "update"); // 고정을 거는 동안 그 게시판의 다른 고정을 기다려요(한도 안 — 위 설명)
      if ((await pinCount(ctx.tx, v, p.board_id, p.id)) >= MEMO_PIN_MAX) return { ok: false, error: "blocked", reason: "pin_full" };
    }

    // 공개 범위를 바꿀 때만 게시판과 견줘요(게시판을 나중에 좁혔어도 제목 · 고정 · 상태는 고칠 수 있게 — D10-B6 87)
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

    await ctx.tx`
      update app.posts set title = ${title.value}, tags = ${tags.value}, vis = ${vis.value}, pinned = ${pinned},
        data = ${ctx.tx.json(memoData(status.value, align.value) as never)}, updated_at = ${ctx.now}::timestamptz
      where id = ${p.id}`;
    await refreshMemoSearch(ctx.tx, p.id); // 찾기용 글 = 새 제목 · 태그 + 살아 있는 낱장
    if (newPw !== null || vis.value !== p.vis) {
      // 비밀 줄은 지우지 않고 판만 올려요(옛 통과표가 되살아나지 않게 — X1-13 · D10-B6 91)
      const hash = newPw !== null ? await hashPassword(newPw) : null;
      const bumped = await ctx.tx`update app.post_secrets set pw_hash = coalesce(${hash}, pw_hash), rev = rev + 1 where post_id = ${p.id} returning post_id`;
      if (!bumped.length && hash) await ctx.tx`insert into app.post_secrets (post_id, pw_hash, rev) values (${p.id}, ${hash}, 1)`;
    }
    return done({ id: p.id });
  },
});

/* ── 낱장 ───────────────────────────────────────────────── */

type EntryIn = { id: unknown; input: Record<string, unknown> };

/** [메모 잇기] */
export const memo_append = defineDoor<EntryIn, { id: string }>({
  name: "memo_append",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { id: postId, input }) => {
    const v = ctx.viewer;
    const found = await readableThread(ctx.tx, v, postId, "share");
    if (!found) return NOT_FOUND;
    const a = can(v, "memo.append", found.t);
    if (!isOk(a)) return refuse(a); // 완결한 타래 = 막힘(memo_done) · 쓸 수 없는 사람 = 권한 없음
    const c = checkEntry(input);
    if (!c.ok) return invalid(c.field);
    const refBad = await ownRefsFail(ctx.tx, v, c.value.photos, found.p.id);
    if (refBad) return refBad;

    const id = newId();
    await ctx.tx`
      insert into app.memo_entries (id, post_id, author_id, body, photos, bg, created_at, updated_at)
      values (${id}, ${found.p.id}, ${v.id}, ${ctx.tx.json(c.value.body as never)}, ${ctx.tx.json(c.value.photos as never)}, ${c.value.bg},
              ${ctx.now}::timestamptz, ${ctx.now}::timestamptz)`;
    await attachToPost(ctx.tx, v.id, c.value.photos, found.p.id);
    await refreshMemoSearch(ctx.tx, found.p.id);
    // 타래에 낱장을 쓴 적 있는 사람들에게 알림(거래 안 · 가짜 문 noteMemo · B13)
    await noteMemo(ctx, v.id, found, id);
    return done({ id });
  },
});

type FoundEntry = { e: Raw; x: PostWithTarget; t: MemoEntryTarget };

/**
 * 읽을 수 있는 낱장(못 읽으면 없는 것처럼 — 가짜 문 readableEntry). 타래를 먼저 붙잡고 그다음 낱장을 붙잡아요
 * (휴지통 · 영구 삭제와 같은 차례라 서로 기다리다 멈추지 않게).
 */
async function readableEntry(tx: Tx, v: Viewer, entryId: unknown): Promise<FoundEntry | null> {
  if (!isIdLike(entryId)) return null;
  const [peek] = (await tx`select post_id from app.memo_entries where id = ${entryId} and deleted_at is null`) as unknown as Raw[];
  if (!peek) return null;
  const x = await readableThread(tx, v, peek.post_id, "share");
  if (!x) return null;
  const [e] = (await tx`select * from app.memo_entries where id = ${entryId} and post_id = ${x.p.id} and deleted_at is null for update`) as unknown as Raw[];
  if (!e) return null;
  const list = await aliveEntries(tx, x.p.id);
  const by = (e.author_id as string | null) ?? null;
  const owner = by ? (await nicknames(tx, [by])).get(by)?.owner === true : false;
  return { e, x, t: { post: x.t, author_id: by, author_is_owner: owner, first: e.id === list[0]?.id } };
}

/** 낱장 고치기 — 쓴 사람만 · 내용만(사진 · 바탕은 그대로 — 시안 4-1의 [수정]은 글 칸뿐) */
export const memo_entry_update = defineDoor<EntryIn, { id: string }>({
  name: "memo_entry_update",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { id, input }) => {
    const v = ctx.viewer;
    const found = await readableEntry(ctx.tx, v, id);
    if (!found) return NOT_FOUND;
    const a = can(v, "memo.entry_edit", found.t);
    if (!isOk(a)) return refuse(a);
    const c = checkEntry({ body: input.body, photos: found.e.photos, bg: found.e.bg });
    if (!c.ok) return invalid(c.field);
    await ctx.tx`update app.memo_entries set body = ${ctx.tx.json(c.value.body as never)}, updated_at = ${ctx.now}::timestamptz where id = ${found.e.id as string}`;
    await refreshMemoSearch(ctx.tx, found.x.p.id);
    return done({ id: found.e.id as string });
  },
});

/** 낱장 지우기(휴지통으로) — 되살리기는 trash_restore([낱장 번호]) */
export const memo_entry_delete = defineDoor<{ id: unknown }, { count: number }>({
  name: "memo_entry_delete",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    const v = ctx.viewer;
    const found = await readableEntry(ctx.tx, v, id);
    if (!found) return NOT_FOUND;
    const a = can(v, "memo.entry_delete", found.t);
    if (!isOk(a)) return refuse(a); // 첫 메모는 따로 못 지움(타래째)
    await ctx.tx`update app.memo_entries set deleted_at = ${ctx.now}::timestamptz, deleted_by = ${v.id} where id = ${found.e.id as string}`;
    await refreshMemoSearch(ctx.tx, found.x.p.id);
    await recount(ctx.tx, `memo:${found.x.p.id}`, ctx.now); // 지운 낱장은 안 읽은 알림의 수에서 빠져요
    // 남의 낱장(나간 사람 것 포함)을 지우면 관리 기록에(D3 4장 · 댓글과 같은 무게 · 가짜 문과 같은 줄)
    if (found.t.author_id !== v.id) await writeAudit(ctx.tx, ctx.now, v.id, "memo.remove", null, { count: 1 });
    return done({ count: 1 });
  },
});

/* ── 본 곳(사람마다 "새 N") ─────────────────────────────── */

/** 지금 본 곳(줄이 없으면 승인한 때 · 승인한 때가 없으면 신청한 때 — 목록의 memoInfos와 같은 셈) */
async function seenNow(tx: Tx, memberId: string, postId: string): Promise<Date | null> {
  const [r] = (await tx`
    select coalesce(
      (select seen_at from app.memo_seen where member_id = ${memberId} and post_id = ${postId}),
      (select coalesce(approved_at, applied_at) from app.members where id = ${memberId})
    ) as at`) as unknown as Raw[];
  return r?.at instanceof Date ? r.at : null;
}

/**
 * 이 타래를 여기까지 봤어요 — at = 화면이 받은 마지막 낱장의 때. 그 타래의 마지막 낱장보다 앞으로는 못 가고, 옛 때로 되돌리지도 않아요.
 * 둘이 동시에 적어도 늦은 때가 남아요(greatest). 답은 저장된 본 곳 · noticed = 이 타래의 내 알림이 읽음이 됐으면 그 줄 수(화면이 종 숫자를 다시 묻지 않고 빼요).
 */
export const memo_seen = defineDoor<{ id: unknown; at: unknown }, { seen: string; noticed?: number }>({
  name: "memo_seen",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], at: args[1] } }),
  run: async (ctx: DoorCtx, { id, at }) => {
    const v = ctx.viewer;
    if (!v.id || !isOk(can(v, "memo.seen"))) return FORBIDDEN; // 손님 · 승인 대기 · 거절됨은 그 기기에만 둬요
    const found = await readableThread(ctx.tx, v, id, "share");
    if (!found) return NOT_FOUND;
    if (typeof at !== "string" || Number.isNaN(Date.parse(at))) return invalid("at");
    const cur = await seenNow(ctx.tx, v.id, found.p.id);
    const list = await aliveEntries(ctx.tx, found.p.id);
    const last = list.at(-1)?.created_at ?? null;
    const want = new Date(Date.parse(at));
    const capped = last && want.getTime() > last.getTime() ? last : last ? want : null; // 마지막 낱장까지만
    const curMs = cur ? new Date(cur.toISOString()).getTime() : -Infinity;
    if (capped && new Date(capped.toISOString()).getTime() > curMs) {
      await ctx.tx`
        insert into app.memo_seen (member_id, post_id, seen_at) values (${v.id}, ${found.p.id}, ${capped}::timestamptz)
        on conflict (member_id, post_id) do update set seen_at = greatest(app.memo_seen.seen_at, excluded.seen_at)`;
      const noticed = await recount(ctx.tx, `memo:${found.p.id}`, ctx.now, { to: [v.id] }); // 타래를 봤으면 종 모양에서 안 눌러도 읽은 거예요
      return done({ seen: capped.toISOString(), ...(noticed ? { noticed } : {}) });
    }
    return done({ seen: cur ? cur.toISOString() : "" });
  },
});
