import "server-only";
import { noteComment } from "../notify/make";
import { recount } from "../notify/recount";
import { can, guestLike, isOk } from "@/lib/auth/can";
import { GUEST_FLOOD } from "@/lib/config/limits";
import { postTargetOf } from "@/lib/data/readCore";
import type { CommentItem, Fail } from "@/lib/data/types";
import { checkComment, checkGuestName, invalidOf } from "@/lib/data/validate";
import { toImageRef } from "@/lib/media/refs";
import { nameKey } from "@/lib/text/names";
import { writeAudit } from "../audit";
import { namesOf, toBoard, toPost } from "../boardRows";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "../door";
import { attachToPost, ownRefsFail } from "../files/refs";
import { isIdLike, newId } from "../ids";
import { objOf } from "../postInput";
import { postWithTarget } from "../posts";
import { clientKey, rateHit, ratePeek } from "../rate";

/**
 * 댓글(포스팅형만 · D2 4-3 · D4 4-1 · D7 F · 25 문서 6장 B6) — 가짜 문(lib/data/fake/comments.ts)과 같은 이름 · 같은 답.
 *
 * - 읽기(list_comments) = 그 글을 읽을 수 있는 사람. "그 사람으로 내려가서" 읽어요 — DB의 읽기 규칙(0004 read_comments)이
 *   지운 댓글 · 못 읽는 글(잠금 줄 · 안 푼 비밀번호 · 남의 비공개 · 휴지통)의 댓글을 처음부터 안 줘요(D7 F2 · G8).
 *   게시판 댓글이 "끔"이면 빈 목록(달린 댓글은 지우지 않음 — D4 11장 4번).
 * - 쓰기 = 게시판 댓글 켬 + 그 글의 "댓글 받기" 켬 + 그 글을 읽을 수 있음. 손님 쪽은 이름 칸 · 승인된 닉네임과 같은 · 닮은 이름 거절 ·
 *   도배 막기(GUEST_FLOOD — **된 댓글만** 접속한 곳마다 세요 · 세는 것도 댓글과 같은 거래 안에서) · 사진은 못 붙임.
 * - 고치기 = 로그인한 사람이 자기 것만(주인도 남의 것은 못 고침 — F5). 지우기 = 내 것 / 주인 · 공동 작성자(주인의 것은 빼고) ·
 *   손님 댓글은 주인 · 공동 작성자만. 달린 답글도 같이(D4 4-1). 남의 댓글을 지우면 관리 기록 한 줄(D3 4장).
 * - 쓰는 문은 그 글을 잠깐 붙잡아요(지우는 중인 글에 댓글이 반쯤 붙지 않게 — D7 R17).
 * - 댓글 · 답글 알림은 B13에서 끼워요.
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

/* ── 읽기 ───────────────────────────────────────────────── */

export const list_comments = defineDoor<{ id: unknown }, CommentItem[]>({
  name: "list_comments",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    const { tx, viewer: v } = ctx;
    if (!isIdLike(id)) return NOT_FOUND;
    // 읽기 규칙이 내준 글만(못 읽는 글 · 지운 글은 줄이 없어요 — 없는 글과 같은 답)
    const [r] = (await tx`select p.*, p.id = any(app.passed_posts()) as passed from app.posts p where p.id = ${id}`) as unknown as Raw[];
    if (!r) return NOT_FOUND;
    const [b] = (await tx`select * from app.boards where id = ${r.board_id as string}`) as unknown as Raw[];
    if (!b) return NOT_FOUND;
    const p = toPost(r);
    const board = toBoard(b);
    const authors = await namesOf(tx, [p.author_id]);
    const t = postTargetOf(p, board, p.author_id ? authors.get(p.author_id)?.owner === true : false, r.passed === true);
    if (!isOk(can(v, "comment.view", t))) return NOT_FOUND;
    if (p.kind !== "posting" || board.comments === "off") return done([]);

    const rows = (await tx`
      select id, post_id, author_id, guest_name, parent_id, body, photo, created_at, updated_at
      from app.comments where post_id = ${p.id} order by created_at, id`) as unknown as Raw[];
    const names = await namesOf(
      tx,
      rows.map((c) => (c.author_id as string | null) ?? null),
    );
    const item = (c: Raw): CommentItem => {
      const author = (c.author_id as string | null) ?? null;
      const guestName = (c.guest_name as string | null) ?? null;
      const n = author ? names.get(author) : undefined;
      return {
        id: c.id as string,
        post_id: c.post_id as string,
        parent_id: (c.parent_id as string | null) ?? null,
        name: guestName ?? n?.nickname ?? null,
        guest: guestName !== null,
        author_id: author,
        author_is_owner: n?.owner === true,
        body: c.body as string,
        photo: (c.photo as CommentItem["photo"]) ?? null,
        created_at: iso(c.created_at),
        edited: iso(c.updated_at) !== iso(c.created_at),
      };
    };
    const out: CommentItem[] = [];
    for (const top of rows.filter((c) => c.parent_id === null)) {
      out.push(item(top));
      for (const reply of rows.filter((c) => c.parent_id === top.id)) out.push(item(reply));
    }
    return done(out);
  },
});

/* ── 쓰기 ───────────────────────────────────────────────── */

type CommentIn = { id: unknown; input: Record<string, unknown> };

export const comment_create = defineDoor<CommentIn, { id: string }>({
  name: "comment_create",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { id: postId, input }) => {
    const { tx, viewer: v } = ctx;
    const x = await postWithTarget(tx, postId, "share");
    if (!x) return NOT_FOUND;
    const { t } = x;

    const guest = guestLike(v); // 승인 대기 · 세계 전용 멤버도 손님처럼(D7 9장 3번)
    const ip = clientKey(ctx.headers);
    const flooded = guest && (await ratePeek(tx, "comment", ip, ctx.now)) >= GUEST_FLOOD.max;
    const a = can(v, "comment.create", { post: t, flooded });
    if (!isOk(a)) return can(v, "post.view", t).result === "notfound" ? NOT_FOUND : refuse(a); // 못 읽는 글은 없는 것처럼

    const body = checkComment(input.body);
    if (!body.ok) return invalidOf(body); // 빈 칸 · 너무 김을 따로(D9 3장 12번)

    let guestName: string | null = null;
    if (guest) {
      const n = checkGuestName(input.guest_name);
      if (!n.ok) return invalidOf(n);
      // 승인된 사람(멤버 · 공동 작성자 · 주인)의 닉네임과 같은 · 닮은 이름 — 사칭 막기(D2 8장 5번 · X1-79)
      const taken = await tx`
        select 1 from app.members where role in ('member', 'co', 'owner') and name_key = ${nameKey(n.value)} and id is distinct from ${v.id} limit 1`;
      if (taken.length) return invalid("guest_name_taken");
      guestName = n.value;
    }

    // 사진: 로그인한 사람만 · 글 설정이 허용일 때 · 내가 올린 것만(X1-15)
    let photo = null;
    if (input.photo !== undefined && input.photo !== null) {
      if (!isOk(can(v, "comment.photo", t))) return FORBIDDEN;
      photo = toImageRef(input.photo);
      if (!photo || !("file" in photo)) return invalid("photo");
      const bad = await ownRefsFail(tx, v, [photo], null);
      if (bad) return bad;
    }

    let parent: string | null = null;
    let replyTo: string | null = null;
    if (input.parent_id !== undefined && input.parent_id !== null) {
      const pid = input.parent_id;
      const [pc] = (isIdLike(pid) ? await tx`select id, parent_id from app.comments where id = ${pid} and post_id = ${x.p.id} and deleted_at is null` : []) as unknown as Raw[];
      if (!pc) return invalid("parent_id");
      replyTo = pc.id as string;
      parent = (pc.parent_id as string | null) ?? (pc.id as string); // 답글은 한 칸까지(REPLY_DEPTH) — 답글에 답글을 달면 같은 댓글 아래에 나란히
    }

    const id = newId();
    await tx`
      insert into app.comments (id, post_id, author_id, guest_name, parent_id, body, photo, created_at, updated_at)
      values (${id}, ${x.p.id}, ${guest ? null : v.id}, ${guestName}, ${parent}, ${body.value},
              ${photo ? tx.json(photo as never) : null}, ${ctx.now}::timestamptz, ${ctx.now}::timestamptz)`;
    if (photo) await attachToPost(tx, v.id, [photo], x.p.id); // 붙인 뒤로는 그 글을 읽는 사람이 봐요
    if (guest) {
      // 된 댓글만 세요 — 같은 거래라 댓글이 없던 일이 되면 센 것도 같이(둘이 동시에 와도 한도를 못 넘어요)
      const hit = await rateHit(tx, "comment", ip, GUEST_FLOOD.windowMinutes * 60_000, ctx.now);
      if (hit.n > GUEST_FLOOD.max) return { ok: false, error: "blocked", reason: "flood" };
    }
    // 내 글에 댓글 · 내 댓글에 답글 알림(D8 4-2 · 가짜 문 noteComment — 같은 거래 안 · 받는 사람이 그 순간 볼 수 있을 때만 · B13)
    await noteComment(ctx, guest ? null : v.id, x, replyTo, id);
    return done({ id });
  },
});

/** 살아 있는 댓글 한 줄 + 그 글(없거나 지웠으면 null) */
async function liveComment(tx: Parameters<typeof postWithTarget>[0], id: unknown) {
  if (!isIdLike(id)) return null;
  const [c] = (await tx`select * from app.comments where id = ${id} and deleted_at is null for update`) as unknown as Raw[];
  if (!c) return null;
  const x = await postWithTarget(tx, c.post_id, "share");
  if (!x) return null;
  const author = (c.author_id as string | null) ?? null;
  const [o] = (author ? await tx`select role = 'owner' as owner from app.members where id = ${author}` : []) as unknown as Raw[];
  return { c, x, target: { post: x.t, author_id: author, author_is_owner: o?.owner === true, guest: c.guest_name !== null } };
}

/** 내 댓글 고치기([저장] → 시각 옆 "· 수정됨") */
export const comment_update = defineDoor<CommentIn, { id: string }>({
  name: "comment_update",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { id, input }) => {
    const v = ctx.viewer;
    const got = await liveComment(ctx.tx, id);
    if (!got) return NOT_FOUND;
    const { x, target } = got;
    if (!isOk(can(v, "comment.view", x.t)) || x.b.comments === "off") return NOT_FOUND;
    const a = can(v, "comment.edit", target);
    if (!isOk(a)) return refuse(a);
    const body = checkComment(input.body);
    if (!body.ok) return invalidOf(body);
    await ctx.tx`update app.comments set body = ${body.value}, updated_at = ${ctx.now}::timestamptz where id = ${got.c.id as string}`;
    return done({ id: got.c.id as string });
  },
});

/** 댓글 지우기 — 휴지통으로 · 달린 답글도 같이(D4 4-1) */
export const comment_delete = defineDoor<{ id: unknown }, { count: number }>({
  name: "comment_delete",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    const v = ctx.viewer;
    const got = await liveComment(ctx.tx, id);
    if (!got) return NOT_FOUND;
    const { c, x, target } = got;
    const a = can(v, "comment.delete", target);
    if (!isOk(a)) return a.result === "hidden" && !isOk(can(v, "comment.view", x.t)) ? NOT_FOUND : refuse(a);
    const gone = await ctx.tx`
      update app.comments set deleted_at = ${ctx.now}::timestamptz, deleted_by = ${v.id}
      where (id = ${c.id as string} or parent_id = ${c.id as string}) and deleted_at is null returning id`;
    await recount(ctx.tx, `post:${c.post_id as string}:comments`, ctx.now); // 지운 댓글은 안 읽은 알림의 수에서 빠져요
    // 남의 댓글(손님 댓글 포함)을 지우면 관리 기록에(D3 4장 · 가짜 문과 같은 줄)
    if (c.guest_name !== null || c.author_id !== v.id) await writeAudit(ctx.tx, ctx.now, v.id, "comment.remove", null, { count: gone.length });
    return done({ count: gone.length });
  },
});
