import "server-only";
import { can, isOk } from "@/lib/auth/can";
import { checkFrame, checkPair, checkPairName, pairDefaults, pairKindProblem, pairRefs, pairSearchText, type PairData } from "@/lib/data/pair";
import { boardTarget } from "@/lib/data/readCore";
import type { Fail } from "@/lib/data/types";
import { checkPostPassword, checkTags, checkVis } from "@/lib/data/validate";
import { defaultVis } from "@/lib/data/vis";
import type { ImageRef } from "@/lib/media/refs";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "../door";
import { attachToPost, ownRefsFail } from "../files/refs";
import { newId } from "../ids";
import { hashPassword } from "../password";
import { objOf } from "../postInput";
import { boardRow, postWithTarget } from "../posts";

/**
 * 페어 정리형 쓰기(25 문서 6장 B8 · D4 4-4 · D5 7-5) — 가짜 문(lib/data/fake/pair.ts)과 같은 이름 · 같은 차례 · 같은 답.
 *
 * - pair_create = [새 페어] 창의 [만들고 채우러 가기]. 누르는 순간 목록에 생겨요(쓰던 글이 아님 — D4 4-4).
 *   이름 + 페어틀 테마만 받고, 처음 공개 범위는 defaultVis(D4 11장 7번). 번호 = 이 사람이 읽을 수 있는 이 게시판의 페어 수 + 1
 *   (못 읽는 페어의 수를 알리지 않게 · 두 자리).
 * - pair_update = 바로 편집(저절로 저장)과 페어틀 편집이 같이 써요. **쓴 사람만**(post.edit — 주인도 남의 페어는 못 고침 · D2 4-2).
 *   보내지 않은 칸은 그대로 · 공개 범위는 바뀔 때만 게시판과 견줘요 · 비밀번호 · 공개 범위가 바뀌면 판 번호를 올려요(X1-13).
 * - 그림 칸에는 그림만 · 글꼴 칸에는 글꼴 파일만 · 영상 칸에는 영상 파일만(lib/data/pair.ts pairKindProblem — 가짜 문과 같은 규칙) →
 *   그다음 "이 글의 것 또는 내가 올린 것"만(X1-15 · S17).
 * 쓴 사람 · 쓴 때 · 게시판 · 번호는 문이 정해요 — 화면이 보낸 값은 안 믿어요(D7 E3).
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

/** 이 페어가 가리키는 파일의 이름표(없는 파일은 빠져요) */
async function typesOf(tx: Tx, refs: readonly ImageRef[]): Promise<Map<string, string>> {
  const ids = [...new Set(refs.flatMap((r) => ("file" in r ? [r.file] : [])))];
  if (!ids.length) return new Map();
  const rows = (await tx`select id, type from app.files where id = any(${ids})`) as unknown as Raw[];
  return new Map(rows.map((r) => [r.id as string, r.type as string]));
}

/* ── 만들기 ─────────────────────────────────────────────── */

type CreateIn = { boardId: unknown; input: Record<string, unknown> };

export const pair_create = defineDoor<CreateIn, { id: string }>({
  name: "pair_create",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { boardId: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { boardId, input }) => {
    const v = ctx.viewer;
    const b = await boardRow(ctx.tx, boardId, "share");
    if (!b || b.t !== "board" || b.deleted_at !== null || b.kind !== "pair") return NOT_FOUND;
    const bt = boardTarget(b);
    if (!isOk(can(v, "board.view", bt))) return NOT_FOUND;
    const a = can(v, "post.create", bt);
    if (!isOk(a)) return refuse(a);
    const title = checkPairName(input.title);
    const frame = input.frame === undefined ? ({ ok: true, value: "full" } as const) : checkFrame(input.frame);
    const bad = [title, frame].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
    if (bad.length || !title.ok || !frame.ok) return invalid(...bad);

    // 번호 = 읽을 수 있는 이 게시판의 페어 수 + 1(DB의 읽기 규칙과 같은 함수로 셈 — 비밀번호를 푼 브라우저면 그 페어도)
    const [n] = (await ctx.tx`
      select count(*)::int as n from app.posts where board_id = ${b.id} and kind = 'pair' and app.can_read_post(id)`) as unknown as Raw[];
    const data: PairData = { ...pairDefaults(frame.value), no: String(((n?.n as number) ?? 0) + 1).padStart(2, "0") };
    const id = newId();
    await ctx.tx`
      insert into app.posts (id, board_id, kind, author_id, title, vis, tags, pinned, search_text, data, cover, created_at, updated_at)
      values (${id}, ${b.id}, 'pair', ${v.id}, ${title.value}, ${defaultVis("pair", b.view)}, ${[] as string[]}, false,
              ${pairSearchText(title.value, data, [])}, ${ctx.tx.json(data as never)}, null, ${ctx.now}::timestamptz, ${ctx.now}::timestamptz)`;
    return done({ id });
  },
});

/* ── 고치기(쓴 사람만 · 저절로 저장) ────────────────────── */

type UpdateIn = { id: unknown; input: Record<string, unknown> };

export const pair_update = defineDoor<UpdateIn, { id: string }>({
  name: "pair_update",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { id, input }) => {
    const v = ctx.viewer;
    const found = await postWithTarget(ctx.tx, id, "update");
    if (!found || found.p.kind !== "pair" || !isOk(can(v, "post.view", found.t))) return NOT_FOUND; // 못 읽는 페어는 없는 것처럼
    const { p, t } = found;
    const a = can(v, "post.edit", t);
    if (!isOk(a)) return refuse(a);

    const title = input.title === undefined ? { ok: true as const, value: p.title } : checkPairName(input.title);
    const vis = input.vis === undefined ? { ok: true as const, value: p.vis } : checkVis(input.vis);
    const tags = input.tags === undefined ? { ok: true as const, value: p.tags } : checkTags(input.tags);
    const bad = [title, vis, tags].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
    if (bad.length || !title.ok || !vis.ok || !tags.ok) return invalid(...bad);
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
    const pair = checkPair(input.pair === undefined ? p.data : input.pair, input.pair !== undefined);
    if (!pair.ok) return invalid(pair.field);
    const refs = pairRefs(pair.value);
    const types = await typesOf(ctx.tx, refs);
    const kind = pairKindProblem(pair.value, (f) => types.get(f));
    if (kind) return invalid(kind);
    const own = await ownRefsFail(ctx.tx, v, refs, p.id);
    if (own) return own;

    await ctx.tx`
      update app.posts set title = ${title.value}, vis = ${vis.value}, tags = ${tags.value}, data = ${ctx.tx.json(pair.value as never)},
        search_text = ${pairSearchText(title.value, pair.value, tags.value)}, updated_at = ${ctx.now}::timestamptz
      where id = ${p.id}`;
    if (newPw !== null || vis.value !== p.vis) {
      // 비밀 줄은 지우지 않고 판만 올려요(옛 통과표가 되살아나지 않게 — X1-13 · D10-B6 91)
      const hash = newPw !== null ? await hashPassword(newPw) : null;
      const bumped = await ctx.tx`update app.post_secrets set pw_hash = coalesce(${hash}, pw_hash), rev = rev + 1 where post_id = ${p.id} returning post_id`;
      if (!bumped.length && hash) await ctx.tx`insert into app.post_secrets (post_id, pw_hash, rev) values (${p.id}, ${hash}, 1)`;
    }
    await attachToPost(ctx.tx, v.id, refs, p.id); // 붙이면 그 페어를 읽는 사람이 받아요
    return done({ id: p.id });
  },
});
