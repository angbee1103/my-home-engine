import "server-only";
import { can, isOk } from "@/lib/auth/can";
import { IMG_TYPES } from "@/lib/config/limits";
import { boardTarget } from "@/lib/data/readCore";
import { checkSession, readSession, sessionRefs, sessionSearchText, type SessionData } from "@/lib/data/trpg";
import type { Fail } from "@/lib/data/types";
import { checkPostPassword, checkTags, checkTitle, checkVis } from "@/lib/data/validate";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "../door";
import { attachToPost, ownRefsFail } from "../files/refs";
import { newId } from "../ids";
import { hashPassword } from "../password";
import { objOf } from "../postInput";
import { boardRow, postWithTarget } from "../posts";

/**
 * TRPG 세션 카드형 쓰기(25 문서 6장 B9 · D4 4-7 · D5 7-7) — 가짜 문(lib/data/fake/trpg.ts)과 같은 이름 · 같은 차례 · 같은 답.
 *
 * - session_create = [+ 세션] 등록 창의 [세션 올리기] — 그 게시판에 쓸 수 있는 사람(post.create).
 * - session_update = 정보창 [편집] → [고친 내용 저장] — **쓴 사람만**(post.edit — 주인 · 공동 작성자도 남의 세션은 못 고침 · D2 4-2).
 *   보내지 않은 칸은 그대로 · 공개 범위는 바뀔 때만 게시판과 견줘요 · 비밀번호 · 공개 범위가 바뀌면 글 비밀의 판을 올려요(X1-13).
 * - 백업 로그가 있나(has_log) · 로그 보기의 처음 모습(log_view · log_from)은 이 문이 안 받아요 — 로그 가져오기만 바꿔요.
 * - 세션카드 그림은 그림 파일만(글꼴 · 영상 파일은 "card" — 가짜 문과 같은 칸 이름) → 그다음 "이 글의 것 또는 내가 올린 것"만(X1-15).
 * - 지우기 · 되살리기는 다른 글과 같은 post_trash · trash_restore예요(B6). 영구 삭제하면 로그 묶음 · 화자도 같이 지워져요(0008 on delete cascade).
 * 쓴 사람 · 쓴 때 · 게시판은 문이 정해요 — 화면이 보낸 값은 안 믿어요(D7 E3).
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });
const IMAGE_TYPES: readonly string[] = IMG_TYPES;

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

/** 세션카드 그림은 그림 파일만(가짜 문 checkImageKind — 없는 파일은 다음 걸음 ownRefsFail이 막아요) */
async function imageKindFail(tx: Tx, s: Pick<SessionData, "card">): Promise<Fail | null> {
  const img = s.card.img;
  if (!img || !("file" in img)) return null;
  const [f] = (await tx`select type from app.files where id = ${img.file}`) as unknown as Raw[];
  if (f && !IMAGE_TYPES.includes(f.type as string)) return invalid("card");
  return null;
}

type In = { target: unknown; input: Record<string, unknown> };

/* ── [세션 올리기] ──────────────────────────────────────── */

export const session_create = defineDoor<In, { id: string }>({
  name: "session_create",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { target: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { target, input }) => {
    const v = ctx.viewer;
    const b = await boardRow(ctx.tx, target, "share");
    if (!b || b.t !== "board" || b.deleted_at !== null || b.kind !== "session") return NOT_FOUND;
    const bt = boardTarget(b);
    if (!isOk(can(v, "board.view", bt))) return NOT_FOUND;
    const a = can(v, "post.create", bt);
    if (!isOk(a)) return refuse(a);

    const title = checkTitle(input.title);
    const vis = checkVis(input.vis);
    const tags = checkTags(input.tags);
    const s = checkSession(input.session);
    const bad = [title, vis, tags, s].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
    if (bad.length || !title.ok || !vis.ok || !tags.ok || !s.ok) return invalid(...bad);
    const choice = can(v, "post.vis_choice", { board: bt, vis: vis.value });
    if (!isOk(choice)) return refuse(choice); // 게시판보다 넓은 공개 범위는 거절(D7 E4)
    let pw: string | null = null;
    if (vis.value === "password") {
      const c = checkPostPassword(input.password);
      if (!c.ok) return invalid(c.field);
      pw = c.value;
    }
    const data: SessionData = { ...s.value, has_log: false };
    const kind = await imageKindFail(ctx.tx, data);
    if (kind) return kind;
    const refs = sessionRefs(data);
    const own = await ownRefsFail(ctx.tx, v, refs, null);
    if (own) return own;

    const id = newId();
    await ctx.tx`
      insert into app.posts (id, board_id, kind, author_id, title, vis, tags, pinned, search_text, data, cover, created_at, updated_at)
      values (${id}, ${b.id}, 'session', ${v.id}, ${title.value}, ${vis.value}, ${tags.value}, false,
              ${sessionSearchText(title.value, data, tags.value)}, ${ctx.tx.json(data as never)}, null, ${ctx.now}::timestamptz, ${ctx.now}::timestamptz)`;
    if (pw !== null) await ctx.tx`insert into app.post_secrets (post_id, pw_hash, rev) values (${id}, ${await hashPassword(pw)}, 1)`;
    await attachToPost(ctx.tx, v.id, refs, id);
    return done({ id });
  },
});

/* ── 정보창 [편집] → [고친 내용 저장] ─────────────────── */

export const session_update = defineDoor<In, { id: string }>({
  name: "session_update",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { target: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { target, input }) => {
    const v = ctx.viewer;
    const found = await postWithTarget(ctx.tx, target, "update");
    if (!found || found.p.kind !== "session" || !isOk(can(v, "post.view", found.t))) return NOT_FOUND; // 못 읽으면 없는 것처럼
    const { p, t } = found;
    const a = can(v, "post.edit", t);
    if (!isOk(a)) return refuse(a);

    const title = input.title === undefined ? { ok: true as const, value: p.title } : checkTitle(input.title);
    const vis = input.vis === undefined ? { ok: true as const, value: p.vis } : checkVis(input.vis);
    const tags = input.tags === undefined ? { ok: true as const, value: p.tags } : checkTags(input.tags);
    const old = readSession(p.data);
    const s = input.session === undefined ? { ok: true as const, value: old } : checkSession(input.session);
    const bad = [title, vis, tags, s].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
    if (bad.length || !title.ok || !vis.ok || !tags.ok || !s.ok) return invalid(...bad);
    if (vis.value !== p.vis) {
      const choice = can(v, "post.vis_choice", { board: t.board, vis: vis.value });
      if (!isOk(choice)) return refuse(choice); // 게시판보다 넓은 공개 범위는 거절(D7 E4)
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
    // 백업 로그 · 로그 보기의 처음 모습은 이 창이 못 바꿔요(로그 가져오기만)
    const data: SessionData = { ...s.value, has_log: old.has_log, ...(old.log_view !== undefined ? { log_view: old.log_view } : {}), ...(old.log_from ? { log_from: old.log_from } : {}) };
    const kind = await imageKindFail(ctx.tx, data);
    if (kind) return kind;
    const refs = sessionRefs(data);
    const own = await ownRefsFail(ctx.tx, v, refs, p.id);
    if (own) return own;

    await ctx.tx`
      update app.posts set title = ${title.value}, vis = ${vis.value}, tags = ${tags.value}, data = ${ctx.tx.json(data as never)},
        search_text = ${sessionSearchText(title.value, data, tags.value)}, updated_at = ${ctx.now}::timestamptz
      where id = ${p.id}`;
    if (newPw !== null || vis.value !== p.vis) {
      // 비밀 줄은 지우지 않고 판만 올려요(옛 통과표가 되살아나지 않게 — X1-13 · D10-B6 91)
      const hash = newPw !== null ? await hashPassword(newPw) : null;
      const bumped = await ctx.tx`update app.post_secrets set pw_hash = coalesce(${hash}, pw_hash), rev = rev + 1 where post_id = ${p.id} returning post_id`;
      if (!bumped.length && hash) await ctx.tx`insert into app.post_secrets (post_id, pw_hash, rev) values (${p.id}, ${hash}, 1)`;
    }
    await attachToPost(ctx.tx, v.id, refs, p.id);
    return done({ id: p.id });
  },
});
