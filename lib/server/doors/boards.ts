import "server-only";
import { checkSort } from "@/lib/data/sort";
import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { CARD_LIMITS, POSTPW_IP_LOCK, POSTPW_LOCK, POSTPW_OPEN, PW_MAX, RELATED_FIND, RELATED_MAX } from "@/lib/config/limits";
import {
  boardItem,
  boardTarget,
  commentCountOf,
  finishList,
  groupIdsOf,
  linkedPost,
  lockRow,
  planList,
  postItemOf,
  postTargetOf,
  versionItem,
  withGroup,
  type ListPostsInput,
} from "@/lib/data/readCore";
import type { AdminBoardItem, BoardItem, BoardRow, Fail, LinkedPost, ListPostsResult, PostDetail, PostItem, PostRow } from "@/lib/data/types";
import { commentCounts, fullPosts, lightPosts, lockPosts, memoInfos, namesOf, toBoard, toPost } from "../boardRows";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "../door";
import { isIdLike } from "../ids";
import { verifyNobody, verifyPassword } from "../password";
import { clientKey, lockHit, rateClear } from "../rate";

/**
 * 게시판과 글을 읽는 문(25 문서 6장 B4 · D3 8-2 · 16장 C · D4 3-6 · 11장) — 가짜 문(lib/data/fake/read.ts · posting.ts ·
 * boardAdmin.ts)과 같은 이름 · 같은 답. 목록을 짜는 계산은 두 문이 같은 함수를 써요(lib/data/readCore.ts).
 *
 * 누가 무엇을 보나(DB가 먼저 거르고 · 문이 can()으로 한 번 더):
 * - 읽기 문은 전부 "그 사람으로 내려가서" 읽어요. DB의 읽기 규칙(0004)이 D3 8-2의 차례 1 ~ 6을 지켜요 —
 *   지운 글 · 못 보는 게시판의 글 · 안 푼 비밀번호 글 · 남의 비공개 글은 이 문들이 받는 줄에 처음부터 없어요.
 * - 못 읽는 글의 "있다"(잠금 줄 · 권한 없음)는 정해진 칸만 주는 함수로만 받아요(app.post_locks · post_gate · board_gate).
 *   잠금 줄에는 비밀번호 글 = 제목 · 날짜 / 멤버 공개 글 = 번호 · 종류뿐(D7 D1 · D2).
 * - 남의 비공개 글 · 휴지통의 글 · 없는 글은 똑같은 "없음"이에요(상태 · 머리말 · 몸까지 — D7 C9).
 * - 쓴 사람 이름은 닉네임만(아이디 0 · 나간 사람은 빈 칸 → 화면에 "나간 멤버" — D7 B2).
 * - 비밀번호를 맞히면 "이 브라우저가 이 글을 풀었다"는 통과표가 생겨요(lib/server/passes.ts · X1-13).
 */

const done = <T>(data: T) => ({ ok: true as const, data });
type Raw = Record<string, unknown>;

/* ── 게시판 ─────────────────────────────────────────────── */

/** 읽기 규칙이 내준 게시판 한 줄(지운 것 · 못 보는 것은 없어요) */
async function viewBoard(tx: Tx, id: string): Promise<BoardRow | null> {
  const [r] = (await tx`select b.*, b.kind = 'world' and app.w_on() as world_on from app.boards b where b.id = ${id}`) as unknown as Raw[];
  return r ? toBoard(r) : null;
}

/**
 * 게시판 문 앞(가짜 문의 boardGate와 같은 답):
 * 볼 수 있는 게시판이면 그 줄 / 없는 · 지운 게시판 · 바깥 링크는 "없음" / 있지만 못 보는 게시판은 "권한 없음"(이름 · 글 수 0 — D2 6장 확정)
 */
async function boardGate(tx: Tx, v: Parameters<typeof can>[0], id: unknown): Promise<{ board: BoardRow } | Fail> {
  if (!isIdLike(id)) return NOT_FOUND;
  const b = await viewBoard(tx, id);
  if (b && b.t === "board" && isOk(can(v, "board.view", boardTarget(b)))) return { board: b };
  const [g] = (await tx`select id, t, kind, view, write, comments, show_pw, show_member, deleted from app.board_gate(${id})`) as unknown as Raw[];
  if (!g || g.t !== "board") return NOT_FOUND;
  // 세계형 게시판인데 세계형을 껐으면 〈지금은 세계형을 쓰지 않아요〉(D6a 14장 18번) — 볼 수 있던 사람에게만. 못 보는 사람에게는 보통의 "권한 없음"
  if (g.kind === "world" && !g.deleted) {
    const [w] = (await tx`select app.w_on() as on`) as unknown as Raw[];
    const see = boardTarget(toBoard({ ...g, world_on: true, name: "", in_menu: false, on_desk: false, ord: 0, per_pc: 1, per_mob: 1, new_tab: false, deleted_at: null }));
    if (w?.on !== true && isOk(can(v, "board.view", see))) return { ok: false, error: "blocked", reason: "world_off" };
  }
  const t = boardTarget(toBoard({ ...g, name: "", in_menu: false, on_desk: false, ord: 0, per_pc: 1, per_mob: 1, new_tab: false, deleted_at: g.deleted ? new Date(0) : null }));
  const a = can(v, "board.view", t);
  if (a.result === "notfound") return NOT_FOUND;
  return a.result === "ok" ? NOT_FOUND : FORBIDDEN; // 규칙과 can()이 다르게 답하면 좁은 쪽으로
}

/** 내가 볼 수 있는 게시판 + 바깥 링크(메뉴 순서대로). "메뉴에 보이기"는 화면이 걸러요 */
export const list_boards = defineDoor<null, BoardItem[]>({
  name: "list_boards",
  mode: "read",
  open: "anyone",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const rows = ((await ctx.tx`select b.*, b.kind = 'world' and app.w_on() as world_on from app.boards b order by b.ord, b.id`) as unknown as Raw[]).map(toBoard);
    return done(rows.filter((b) => b.t === "link" || isOk(can(ctx.viewer, "board.view", boardTarget(b)))).map(boardItem));
  },
});

export const get_board = defineDoor<{ id: unknown }, BoardItem>({
  name: "get_board",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, input) => {
    const g = await boardGate(ctx.tx, ctx.viewer, input.id);
    return "board" in g ? done(boardItem(g.board)) : g;
  },
});

/* ── 글 한 줄의 모양 ─────────────────────────────────────── */

/** 이 쪽에 보일 줄을 통째로 받아 "글 한 줄"로(이름 · 댓글 수 · 메모 낱장 수를 같이) */
async function itemsOf(tx: Tx, board: BoardRow, ids: string[], v: Viewer): Promise<{ items: Map<string, PostItem>; full: Map<string, PostRow> }> {
  const full = await fullPosts(tx, ids);
  const list = [...full.values()];
  const names = await namesOf(
    tx,
    list.map((p) => p.author_id),
  );
  const posting = list.filter((p) => p.kind === "posting" && board.comments === "on").map((p) => p.id);
  const counts = await commentCounts(tx, posting);
  const memo = list.filter((p) => p.kind === "memo").map((p) => p.id);
  const infos = await memoInfos(tx, memo, v.id, isOk(can(v, "memo.seen"))); // 본 곳은 승인된 사람에게만(B7)
  const out = new Map<string, PostItem>();
  for (const p of list) {
    const n = p.author_id ? names.get(p.author_id) : undefined;
    out.set(
      p.id,
      postItemOf(p, {
        author_name: n?.nickname ?? null,
        author_is_owner: n?.owner === true,
        comment_count: commentCountOf(p, board, counts.get(p.id) ?? 0),
        ...(p.kind === "memo" ? { memo: infos.get(p.id) ?? { count: 0, last_at: null, others: [] } } : {}),
      }),
    );
  }
  return { items: out, full };
}

/* ── 글 목록 (D3 16장 C list_posts · D4 3-6 · 3-10 · 15장 C) ─ */

/** 목록의 물음 칸 — 정해진 칸 · 정해진 모양만(그 밖의 칸은 버려요) */
function listInput(raw: unknown): ListPostsInput {
  const o = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 200) : undefined);
  const out: ListPostsInput = {};
  if (typeof o.page === "number" || typeof o.page === "string") out.page = Number(o.page);
  const q = str(o.q);
  if (q !== undefined) out.q = q;
  const tag = str(o.tag);
  if (tag !== undefined) out.tag = tag;
  if (o.device === "pc" || o.device === "mobile") out.device = o.device;
  const sort = str(o.sort);
  if (sort !== undefined) out.sort = sort;
  if (o.all === true) out.all = true;
  const status = str(o.status);
  if (status !== undefined) out.status = status;
  const todo = str(o.todo);
  if (todo !== undefined) out.todo = todo;
  const rule = str(o.rule);
  if (rule !== undefined) out.rule = rule;
  return out;
}

export const list_posts = defineDoor<{ board: unknown; q: ListPostsInput }, ListPostsResult>({
  name: "list_posts",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { board: args[0], q: listInput(args[1]) } }),
  run: async (ctx, input) => {
    const { tx, viewer: v } = ctx;
    const g = await boardGate(tx, v, input.board);
    if (!("board" in g)) return g;
    const board = g.board;
    const q = input.q.q?.trim().toLowerCase() ?? "";
    // 읽을 수 있는 글(가벼운 칸) + 잠금 줄 후보(정해진 칸). 읽을 수 있는 비밀번호 글 = 통과표가 있는 글(쓴 사람 · 주인은 can()이 먼저 열어요)
    const light = await lightPosts(tx, board, q, checkSort(board.kind, input.q.sort) === "name");
    const open = new Set(light.rows.map((p) => p.id));
    const locks = await lockPosts(tx, board.id);
    const rows = [...light.rows, ...locks.filter((p) => !open.has(p.id))];
    const target = (p: PostRow) => postTargetOf(p, board, false, open.has(p.id));
    const plan = planList(board, v, rows, target, input.q, (p) => light.hits.has(p.id));
    const page = plan.slice.filter((c) => c.line.lock === null).map((c) => c.line.p.id);
    const { items } = await itemsOf(tx, board, page, v);
    // 이 쪽의 줄을 받는 사이에 사라진 글(같은 거래 · 한 순간의 모습이라 생기지 않지만)은 잠금 줄 없이 빼요
    const out = finishList({ ...plan, slice: plan.slice.filter((c) => c.line.lock !== null || items.has(c.line.p.id)) }, (p) => items.get(p.id)!);
    return done(out);
  },
});

/* ── 글 한 편 ───────────────────────────────────────────── */

/** 이 글에서 이어진 글(프로필의 로그) — 읽기 규칙이 양쪽을 다 읽을 수 있을 때만 연결 줄을 내줘요(D7 G7) */
async function linksFrom(tx: Tx, id: string, kind: "card_log"): Promise<LinkedPost[]> {
  const rows = (await tx`
    select p.id, p.board_id, p.title, p.tags, p.created_at
    from app.post_links l join app.posts p on p.id = l.b
    where l.a = ${id} and l.kind = ${kind} order by l.ord, p.id`) as unknown as Raw[];
  return rows.map((r) => linkedPost(toPost(r)));
}

/**
 * 연관 포스트는 **양쪽**이에요(2026-12-19 · 26 문서 8장): 이 글이 묶은 글(정한 차례) 다음에 이 글을 묶어 둔 글(최신순).
 * 읽기 규칙이 양쪽을 다 읽을 수 있는 줄만 내줘요(D7 G7) · 서로 묶은 글은 한 번만.
 */
async function relatedBoth(tx: Tx, id: string): Promise<LinkedPost[]> {
  const rows = (await tx`
    select * from (
      select p.id, p.board_id, p.title, p.tags, p.created_at, 0 as side, l.ord
      from app.post_links l join app.posts p on p.id = l.b
      where l.a = ${id} and l.kind = 'related'
      union all
      select p.id, p.board_id, p.title, p.tags, p.created_at, 1 as side, 0 as ord
      from app.post_links l join app.posts p on p.id = l.a
      where l.b = ${id} and l.kind = 'related'
    ) x order by x.side, x.ord, x.created_at desc, x.id`) as unknown as Raw[];
  const seen = new Set<string>();
  return rows.filter((r) => r.id !== id && (seen.has(r.id as string) ? false : (seen.add(r.id as string), true))).map((r) => linkedPost(toPost(r)));
}

/** 프로필의 다른 버전(F10) — 둘 이상일 때만(이 글 + 읽을 수 있는 다른 카드) */
async function versionsOf(tx: Tx, card: PostRow): Promise<ReturnType<typeof versionItem>[]> {
  const rows = (await tx`
    select p.id, p.board_id, p.kind, p.title, p.vis, p.data, p.created_at
    from app.post_links l join app.posts p on p.id = case when l.a = ${card.id} then l.b else l.a end
    where l.kind = 'version' and (l.a = ${card.id} or l.b = ${card.id}) and p.kind = 'card'
    order by l.ord, p.id`) as unknown as Raw[];
  const seen = new Set<string>();
  const list = [card, ...rows.map(toPost)].filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
  return list.length > 1 ? list.map(versionItem) : [];
}

export const get_post = defineDoor<{ id: unknown }, PostDetail>({
  name: "get_post",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, input) => {
    const { tx, viewer: v } = ctx;
    if (!isIdLike(input.id)) return NOT_FOUND;
    const id = input.id;
    const [row] = (await tx`select board_id from app.posts where id = ${id}`) as unknown as Raw[];
    if (!row) {
      // 읽을 수 없는 글 — 정해진 칸만 받아 can()으로 답을 정해요(가짜 문과 같은 차례)
      const [g] = (await tx`select * from app.post_gate(${id})`) as unknown as Raw[];
      if (!g) return NOT_FOUND;
      const board = toBoard({ id: g.board_id, t: g.board_t, kind: g.board_kind, name: "", in_menu: false, on_desk: false, ord: 0, view: g.board_view, write: g.board_write, comments: g.board_comments, show_pw: g.board_show_pw, show_member: g.board_show_member, per_pc: 1, per_mob: 1, new_tab: false, deleted_at: g.board_deleted ? new Date(0) : null });
      const p = toPost({ id: g.id, board_id: g.board_id, kind: g.kind, author_id: null, title: g.title ?? "", vis: g.vis, created_at: g.created_at ?? new Date(0), deleted_at: g.deleted ? new Date(0) : null });
      const a = can(v, "post.view", postTargetOf(p, board, false, false));
      if (a.result === "notfound" || a.result === "ok") return NOT_FOUND;
      if (a.result === "hidden") return FORBIDDEN; // 게시판을 못 봄(게시판이 먼저)
      if (a.reason === "password" && g.title != null) return { ok: false, error: "locked", lock: lockRow(p, "password") };
      return FORBIDDEN; // 멤버 공개 글 — 제목 · 본문은 안 보냄
    }
    const board = await viewBoard(tx, row.board_id as string);
    if (!board) return NOT_FOUND;
    const { items, full } = await itemsOf(tx, board, [id], v);
    const item = items.get(id);
    const p = full.get(id);
    if (!item || !p) return NOT_FOUND;
    if (!isOk(can(v, "post.view", postTargetOf(p, board, item.author_is_owner, true)))) return NOT_FOUND; // 규칙과 can()이 다르게 답하면 좁은 쪽으로
    const detail: PostDetail = {
      ...withGroup(item, await groupOf(tx, p)),
      ...(await nearIn(tx, p)),
      related: await relatedBoth(tx, id),
      ...(p.kind === "card" ? { card: { versions: await versionsOf(tx, p), logs: await linksFrom(tx, id, "card_log") } } : {}),
    };
    return done(detail);
  },
});

/**
 * 이전 · 다음 글(D4 11장 3번) — 같은 게시판의 **읽을 수 있는** 글끼리(읽기 규칙이 걸러요) · 최신순(같은 때면 번호 차례).
 * 게시판의 글을 다 받지 않고 바로 옆 한 줄씩만 물어요(글이 많아도 가볍게 — 실험 13). 가짜 문의 nearOf와 같은 차례예요.
 */
async function nearIn(tx: Tx, p: PostRow): Promise<{ prev: { id: string; title: string } | null; next: { id: string; title: string } | null }> {
  // 기준 때는 DB의 값 그대로(밀리초 아래까지 — 글자로 오가며 잘리지 않게)
  const [prev] = (await tx`
    with me as (select created_at as at from app.posts where id = ${p.id})
    select id, title from app.posts, me
    where board_id = ${p.board_id} and id <> ${p.id} and (created_at < me.at or (created_at = me.at and id > ${p.id}))
    order by created_at desc, id asc limit 1`) as unknown as Raw[];
  const [next] = (await tx`
    with me as (select created_at as at from app.posts where id = ${p.id})
    select id, title from app.posts, me
    where board_id = ${p.board_id} and id <> ${p.id} and (created_at > me.at or (created_at = me.at and id < ${p.id}))
    order by created_at asc, id desc limit 1`) as unknown as Raw[];
  const one = (r: Raw | undefined) => (r ? { id: r.id as string, title: r.title as string } : null);
  return { prev: one(prev), next: one(next) };
}

/** 앨범 묶음(그 묶음에서 읽을 수 있는 사진들 · 묶음 안의 차례) — 같은 묶음 번호의 줄만 물어요 */
async function groupOf(tx: Tx, p: PostRow): Promise<string[]> {
  if (p.kind !== "album") return [];
  const group = (p.data as { group?: unknown }).group;
  if (typeof group !== "string" || !group) return [];
  const rows = (await tx`
    select id, data -> 'group' as g, data -> 'group_ord' as o from app.posts
    where board_id = ${p.board_id} and kind = 'album' and data ->> 'group' = ${group}`) as unknown as Raw[];
  return groupIdsOf(p, rows.map((r) => toPost({ id: r.id, board_id: p.board_id, kind: "album", vis: "all", created_at: p.created_at, data: { group: r.g, group_ord: r.o } })));
}

/* ── 글 비밀번호 풀기 (D2 4-1 · POSTPW_LOCK · X1-13 · X1-18) ── */

/**
 * 세는 열쇠 = **진짜 로그인한 사람의 번호**(없으면 손님) + 접속한 곳 + 글 번호(D2 12장 D "아이디 + 접속한 곳" · 가짜 문과 같은 열쇠).
 * 쿠키의 글자는 열쇠에 넣지 않아요 — 서버가 확인하지 않은 글자라, 지어낸 쿠키를 매번 바꿔 보내거나 다시 로그인하면
 * 매번 "처음 틀린 사람"이 돼서 잠금이 안 걸렸어요(V1 보안 점검 1차 · 27 문서 2장 가 · 정답지 C6-b).
 */
const pwKey = (viewerId: string | null, headers: Headers, id: string) => `${viewerId === null ? "guest" : `u:${viewerId}`}\n${clientKey(headers)}\n${id}`;

export const post_unlock = defineDoor<{ id: string; password: string }, { id: string }>({
  name: "post_unlock",
  mode: "write",
  open: "anyone",
  input: (args) => {
    if (!isIdLike(args[0])) return { ok: false, fail: NOT_FOUND };
    if (typeof args[1] !== "string") return { ok: false, fail: invalid("password") };
    return { ok: true, value: { id: args[0], password: args[1] } };
  },
  // 먼저 세고 나서 견줘요(한꺼번에 여러 번 보내 잠금을 넘지 못하게 — X1-18). 접속한 곳 하나의 전체 횟수도(CPU 시간 — POSTPW_IP_LOCK)
  guard: async (pre, input) => {
    const ip = await lockHit(pre.db, "postpw_ip", clientKey(pre.headers), POSTPW_IP_LOCK, pre.now);
    // "누구인가"는 로그인 표시를 DB에서 확인한 값(끝난 · 지어낸 표시는 손님) — 문의 일이 거래 안에서 다시 읽는 값과 같아요
    const who = await pre.viewer();
    const hit = await lockHit(pre.db, "postpw", pwKey(who.id, pre.headers, input.id), POSTPW_LOCK, pre.now);
    pre.note.over = hit.over || ip.over;
    pre.note.left = hit.left;
    return null; // 잠겼어도 답은 문 안에서 정해요(풀 수 없는 글이면 잠김이 아니라 "없음" — 가짜 문과 같은 차례)
  },
  run: async (ctx, input) => {
    const { tx, viewer: v } = ctx;
    const [r] = (await tx`
      select p.id, p.board_id, p.kind, p.author_id, p.title, p.vis, p.created_at, p.deleted_at, p.data -> 'comments' as comments,
        s.pw_hash, s.rev, p.id = any(app.passed_posts()) as passed,
        exists (select 1 from app.members m where m.id = p.author_id and m.role = 'owner') as author_owner
      from app.posts p left join app.post_secrets s on s.post_id = p.id
      where p.id = ${input.id}`) as unknown as Raw[];
    if (!r) return NOT_FOUND;
    const [b] = (await tx`select * from app.boards where id = ${r.board_id as string}`) as unknown as Raw[];
    if (!b) return NOT_FOUND;
    const p = toPost({ ...r, data: { comments: r.comments } });
    const t = postTargetOf(p, toBoard(b), r.author_owner === true, r.passed === true);
    const view = can(v, "post.view", t);
    if (view.result === "ok") return done({ id: input.id }); // 이미 열림(쓴 사람 · 주인 · 통과표)
    if (!isOk(can(v, "post.unlock", t))) return view.result === "notfound" ? NOT_FOUND : FORBIDDEN;
    if (ctx.pre.over === true) return { ok: false, error: "blocked", reason: "locked", left: 0 };
    const left = typeof ctx.pre.left === "number" ? ctx.pre.left : 0;
    const wrong = { ok: false as const, error: "blocked" as const, reason: left <= 0 ? "locked" : "wrong", left: Math.max(0, left) };
    if (input.password.length > PW_MAX || typeof r.pw_hash !== "string") {
      await verifyNobody(input.password.slice(0, PW_MAX)); // 틀린 답도 비슷한 빠르기로
      return wrong;
    }
    const verdict = await verifyPassword(r.pw_hash, input.password);
    if (!verdict.ok) return wrong;
    await rateClear(tx, "postpw", pwKey(v.id, ctx.headers, input.id));
    await ctx.pass.grant(input.id, r.rev as number, new Date(ctx.now.getTime() + POSTPW_OPEN.maxHours * 3_600_000));
    return done({ id: input.id });
  },
});

/* ── 연관 포스트 찾는 창 (D4 4-1 · D7 G5) ─────────────────── */

export const find_posts = defineDoor<{ q: string; exclude: string | null; ids: string[] | null }, LinkedPost[]>({
  name: "find_posts",
  mode: "read",
  open: "anyone",
  input: (args) => {
    const o = (args[0] && typeof args[0] === "object" ? args[0] : {}) as Record<string, unknown>;
    const ids = Array.isArray(o.ids) ? o.ids.filter((x): x is string => isIdLike(x)).slice(0, Math.max(RELATED_MAX, CARD_LIMITS.logs)) : null;
    return { ok: true, value: { q: typeof o.q === "string" ? o.q.trim().toLowerCase().slice(0, 200) : "", exclude: typeof o.exclude === "string" ? o.exclude : null, ids } };
  },
  run: async (ctx, input) => {
    const v = ctx.viewer;
    if (!v.id || !isOk(can(v, "draft.own", { owner_id: v.id }))) return FORBIDDEN; // 글을 쓰는 사람(승인된 사람)만
    if (input.ids) {
      // 번호로 받기(쓰던 글을 이어 쓸 때 묶어 둔 글의 제목 · 프로필의 로그 탭) — 읽을 수 있는 포스팅 글만 · 받은 차례대로
      const rows = (await ctx.tx`select id, board_id, title, tags, created_at from app.posts where id = any(${input.ids}) and kind = 'posting'`) as unknown as Raw[];
      const by = new Map(rows.map((r) => [r.id as string, linkedPost(toPost(r))]));
      return done(input.ids.map((id) => by.get(id)).filter((x): x is LinkedPost => !!x));
    }
    const rows = (await ctx.tx`
      select id, board_id, title, tags, created_at from app.posts
      where kind = 'posting' and id is distinct from ${input.exclude} ${input.q ? ctx.tx`and strpos(lower(title), ${input.q}) > 0` : ctx.tx``}
      order by created_at desc, id limit ${RELATED_FIND}`) as unknown as Raw[];
    return done(rows.map((r) => linkedPost(toPost(r))));
  },
});

/* ── 제어판 › 게시판 목록 (F20 ② · D9 5-3 · D7 D14) ───────── */

export const board_admin_list = defineDoor<null, AdminBoardItem[]>({
  name: "board_admin_list",
  mode: "read",
  open: "signed_in",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const v = ctx.viewer;
    const a = can(v, "board.manage");
    if (!isOk(a)) return a.result === "notfound" ? NOT_FOUND : a.result === "blocked" ? { ok: false, error: "blocked", reason: a.reason } : FORBIDDEN;
    // 세계형 게시판은 세계형을 끈 동안에도 목록에 남아요("세계형 꺼짐" — 시안 12-3). 켰는지는 world_on 칸으로 같이 보내요
    const boards = ((await ctx.tx`select b.*, b.kind = 'world' and app.w_on() as world_on from app.boards b order by b.ord, b.id`) as unknown as Raw[]).map(toBoard);
    // 글 수 = 보는 사람이 읽을 수 있는 글만(읽기 규칙이 세요 — 남의 비공개 글 수가 새지 않게 · D7 D14)
    const counts = (await ctx.tx`select board_id, count(*)::int as n from app.posts group by board_id`) as unknown as Raw[];
    const n = new Map(counts.map((r) => [r.board_id as string, r.n as number]));
    return done(boards.filter((b) => b.t === "link" || isOk(can(v, "board.view", boardTarget(b.kind === "world" ? { ...b, world_on: true } : b)))).map((b) => ({ ...boardItem(b), count: b.t === "link" ? 0 : (n.get(b.id) ?? 0) })));
  },
});
