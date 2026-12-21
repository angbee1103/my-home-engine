import "server-only";
import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { BODY_MAX, TITLE_MAX } from "@/lib/config/limits";
import { cardRefs, checkCard } from "@/lib/data/card";
import { draftAllowed, memoDraft } from "@/lib/data/drafts";
import { settingsRefs } from "@/lib/data/posting";
import { boardTarget, postTargetOf } from "@/lib/data/readCore";
import type { BoardRow, DraftData, DraftItem, Fail, PostRow } from "@/lib/data/types";
import { checkTags, checkText, checkVis, failsOf, invalidOf } from "@/lib/data/validate";
import { imageRefs, normalizeBlocks, plainText, videoRefs } from "@/lib/richtext/blocks";
import { namesOf, toBoard, toPost } from "../boardRows";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "../door";
import { attachToDraft, dropDraftFiles, ownRefsFail, refsFail } from "../files/refs";
import { isIdLike, newId } from "../ids";
import { cardLogsOf, objOf, postingOf, versionsOf } from "../postInput";
import { boardRow, postWithTarget } from "../posts";

/**
 * 쓰던 글 · 고치던 내용(D3 5-6 · D4 3-4 · DRAFT_PER · 25 문서 6장 B6) — 가짜 문(lib/data/fake/draft.ts)과 같은 이름 · 같은 답.
 *
 * 누가: **본인만** 읽고 써요. 주인도 남의 쓰던 글은 못 받아요(D7 E8) — 읽기는 "그 사람으로 내려가서" 읽어서 DB의 읽기 규칙
 * (0006 read_drafts)도 본인 줄만 내줘요.
 * - 새 글의 쓰던 글 = 그 게시판에 글을 쓸 수 있는 사람(post.create) · 고치던 내용 = 그 글을 고칠 수 있는 사람(post.edit — 쓴 사람)
 * - 한 사람에 게시판마다 새 글 하나 + 고치는 글마다 하나 · 다시 저장하면 덮어써요(DB 색인 drafts_spot — 둘이 동시에 저장해도 한 줄)
 * - 서버에 있어서 **다른 기기에서도 이어 써요**(폰에서 쓰다 컴퓨터에서 [이어 쓰기] — 25 문서 3장의 B6 조각).
 * - 올라가 있는 글은 [고친 내용 저장]을 누르기 전까지 안 바뀌어요(이 문은 글 표를 건드리지 않음 — D7 E9).
 * - 쓰던 글에 넣은 사진은 그 쓰던 글의 것(TEMP_KEEP으로 안 지움 · 빠진 사진은 다시 떠도는 사진 — X1-15).
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));

type Spot = { board: BoardRow; post: PostRow | null; owner: string };

/** 그 자리(게시판 · 글)의 쓰던 글을 다룰 수 있나 — 가짜 문 draftSpot과 같은 차례(값 모양 → 누구 → 게시판 → 글) */
async function draftSpot(tx: Tx, v: Viewer, boardId: unknown, postId: unknown, mode: "read" | "write"): Promise<Spot | Fail> {
  if (typeof boardId !== "string" || (postId !== null && postId !== undefined && typeof postId !== "string")) return NOT_FOUND;
  if (!v.id || !isOk(can(v, "draft.own", { owner_id: v.id }))) return FORBIDDEN;
  // 읽기 문은 그 사람으로 내려가서(읽기 규칙이 볼 수 있는 게시판 · 읽을 수 있는 글만 줌) · 쓰기 문은 서버 그대로 + can()
  const b = mode === "read" ? await viewBoard(tx, boardId) : await boardRow(tx, boardId, "share");
  if (!b || b.t !== "board" || b.deleted_at !== null) return NOT_FOUND;
  const bt = boardTarget(b);
  if (!isOk(can(v, "board.view", bt))) return NOT_FOUND;

  if (postId === null || postId === undefined) {
    if (!draftAllowed(b.kind, "new")) return FORBIDDEN;
    return isOk(can(v, "post.create", bt)) ? { board: b, post: null, owner: v.id } : FORBIDDEN;
  }
  const x = mode === "read" ? await viewPost(tx, postId, b) : await postWithTarget(tx, postId, "share");
  if (!x || x.p.board_id !== b.id || !isOk(can(v, "post.view", x.t))) return NOT_FOUND; // 못 읽는 글은 없는 것처럼
  if (!draftAllowed(b.kind, "edit")) return FORBIDDEN;
  return isOk(can(v, "post.edit", x.t)) ? { board: b, post: x.p, owner: v.id } : FORBIDDEN;
}

async function viewBoard(tx: Tx, id: string): Promise<BoardRow | null> {
  if (!isIdLike(id)) return null;
  const [r] = (await tx`select * from app.boards where id = ${id}`) as unknown as Raw[];
  return r ? toBoard(r) : null;
}

async function viewPost(tx: Tx, id: string, b: BoardRow) {
  if (!isIdLike(id)) return null;
  const [r] = (await tx`select p.*, p.id = any(app.passed_posts()) as passed from app.posts p where p.id = ${id}`) as unknown as Raw[];
  if (!r) return null;
  const p = toPost(r);
  const names = await namesOf(tx, [p.author_id]);
  return { p, t: postTargetOf(p, b, p.author_id ? names.get(p.author_id)?.owner === true : false, r.passed === true) };
}

const mineWhere = (tx: Tx, s: Spot) => tx`owner_id = ${s.owner} and board_id = ${s.board.id} and post_id is not distinct from ${s.post?.id ?? null}`;

type SpotIn = { board: unknown; post: unknown };

/** 쓰던 글 · 고치던 내용 한 벌(없으면 null) */
export const draft_get = defineDoor<SpotIn, DraftItem | null>({
  name: "draft_get",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { board: args[0], post: args[1] ?? null } }),
  run: async (ctx, input) => {
    const s = await draftSpot(ctx.tx, ctx.viewer, input.board, input.post, "read");
    if ("ok" in s) return s;
    const [r] = (await ctx.tx`select board_id, post_id, data, saved_at from app.drafts where ${mineWhere(ctx.tx, s)}`) as unknown as Raw[];
    return done(r ? { board_id: r.board_id as string, post_id: (r.post_id as string | null) ?? null, data: r.data as DraftData, saved_at: iso(r.saved_at) } : null);
  },
});

/** 저장(덮어쓰기) — 쓰는 중이라 제목이 비어도 돼요. 글자 수 상한은 글과 같아요 */
export const draft_save = defineDoor<SpotIn & { input: Record<string, unknown> }, { saved_at: string }>({
  name: "draft_save",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { board: args[0], post: args[1] ?? null, input: objOf(args[2]) } }),
  run: async (ctx, { board, post, input }) => {
    const { tx, viewer: v } = ctx;
    const s = await draftSpot(tx, v, board, post, "write");
    if ("ok" in s) return s;
    const self = s.post?.id ?? null;

    const title = checkText(input.title ?? "", TITLE_MAX, "title");
    const body = checkText(input.body ?? "", BODY_MAX, "body");
    const tags = checkTags(input.tags);
    const vis = input.vis === null || input.vis === undefined ? ({ ok: true, value: null } as const) : checkVis(input.vis);
    if (!title.ok || !body.ok || !tags.ok || !vis.ok) return invalidOf(...failsOf(title, body, tags, vis)); // 빈 칸 · 너무 김을 따로(D9 3장 12번)

    // 서식 글(F4): 정해진 서식으로 다듬고, 넣은 사진이 붙일 수 있는 것인지 봐요(X1-15)
    let blocks: DraftData["blocks"];
    if (input.blocks !== undefined && input.blocks !== null) {
      // 메모는 굵게만(D5 7-1 끝줄) · 영상 파일 줄은 포스팅 본문만(확정 2026-12-03)
      const b = normalizeBlocks(input.blocks, s.board.kind === "memo" ? "bold" : "full", { video: s.board.kind === "posting" });
      if (!b) return invalid("body");
      const long = checkText(plainText(b), BODY_MAX, "body");
      if (!long.ok) return invalidOf(long);
      const bad = await refsFail(tx, v, imageRefs(b), videoRefs(b), self);
      if (bad) return bad;
      blocks = b;
    }

    // 포스팅 글 설정 · 대표 이미지 · 연관 포스트(F7) — 쓰는 중이라 틀린 칸은 처음 값으로(그림은 늘 붙이기 규칙을 봐요)
    let posting: DraftData["posting"];
    if (s.board.kind === "posting" && input.posting !== undefined && input.posting !== null) {
      const x = await postingOf(tx, v, input.posting, self, false);
      if ("ok" in x) return x;
      posting = x;
    }

    // 새 메모(F9): 상태 · 맨 앞에 고정 · 첫 메모의 사진 · 바탕 — 사진은 늘 붙이기 규칙을 봐요
    let memo: DraftData["memo"];
    if (s.board.kind === "memo" && input.memo !== undefined && input.memo !== null) {
      const x = memoDraft(input.memo);
      const bad = await ownRefsFail(tx, v, x.photos, null);
      if (bad) return bad;
      memo = x;
    }

    // 프로필(F10): 카드 묶음 · 로그 · 다른 버전 — 쓰는 중이라 틀린 칸은 처음 값으로(그림 · 로그 · 다른 버전은 늘 규칙을 봐요)
    let card: DraftData["card"];
    if (s.board.kind === "card" && input.card !== undefined && input.card !== null) {
      const o = objOf(input.card);
      const c = checkCard(o.data, false);
      if (!c.ok) return invalid(c.field);
      const bad = await refsFail(tx, v, cardRefs(c.value), [], self); // 그림 칸에는 그림 파일만 → 누구의 파일인가(가짜 문 cardInput과 같은 차례 · B8)
      if (bad) return bad;
      const logs = await cardLogsOf(tx, o.logs, self, false);
      if (!Array.isArray(logs)) return logs;
      const versions = await versionsOf(tx, v, o.versions, self, false);
      if (!Array.isArray(versions)) return versions;
      card = { data: c.value, logs, versions };
    }

    const data: DraftData = { v: 1, title: title.value, vis: vis.value, tags: tags.value, body: body.value, ...(blocks ? { blocks } : {}), ...(posting ? { posting } : {}), ...(memo ? { memo } : {}), ...(card ? { card } : {}) };
    const refs = [...(blocks ? [...imageRefs(blocks), ...videoRefs(blocks)] : []), ...(posting ? settingsRefs(posting.settings, posting.cover) : []), ...(memo ? memo.photos : []), ...(card ? cardRefs(card.data) : [])];
    // 한 자리에 한 줄(둘이 동시에 저장해도 덮어쓰기 — 색인 drafts_spot)
    const [row] = (await tx`
      insert into app.drafts (id, owner_id, board_id, post_id, data, saved_at)
      values (${newId()}, ${s.owner}, ${s.board.id}, ${self}, ${tx.json(data as never)}, ${ctx.now}::timestamptz)
      on conflict (owner_id, board_id, (coalesce(post_id, ''))) do update set data = excluded.data, saved_at = excluded.saved_at
      returning id`) as unknown as Raw[];
    await attachToDraft(tx, s.owner, refs, row!.id as string); // 쓰던 글에 든 사진은 TEMP_KEEP으로 안 지워요
    return done({ saved_at: ctx.now.toISOString() });
  },
});

/** 버리기([새로 쓰기] · [올린 글대로]) — 그 쓰던 글에만 든 사진도 같이(D8 3-2) */
export const draft_discard = defineDoor<SpotIn, { done: true }>({
  name: "draft_discard",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { board: args[0], post: args[1] ?? null } }),
  run: async (ctx, input) => {
    const s = await draftSpot(ctx.tx, ctx.viewer, input.board, input.post, "write");
    if ("ok" in s) return s;
    const rows = (await ctx.tx`select id from app.drafts where ${mineWhere(ctx.tx, s)}`) as unknown as Raw[];
    const ids = rows.map((r) => r.id as string);
    if (ids.length) {
      await dropDraftFiles(ctx.tx, ids, ctx.store, ctx.afterCommit);
      await ctx.tx`delete from app.drafts where id = any(${ids})`;
    }
    return done({ done: true as const });
  },
});
