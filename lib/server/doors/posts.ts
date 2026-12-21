import "server-only";
import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { postingData } from "@/lib/data/posting";
import { boardTarget } from "@/lib/data/readCore";
import type { Fail, PostRow } from "@/lib/data/types";
import { checkPostPassword, checkTags, checkTitle, checkVis, failsOf, invalidOf } from "@/lib/data/validate";
import { imageRefs, videoRefs } from "@/lib/richtext/blocks";
import type { ImageRef } from "@/lib/media/refs";
import { writeAudit } from "../audit";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid, type DoorCtx } from "../door";
import { attachToPost, dropDraftFiles } from "../files/refs";
import { newId } from "../ids";
import { hashPassword } from "../password";
import { contentOf, objOf, postingOf, type Content, type PostInput, type PostingParsed } from "../postInput";
import { boardRow, postWithTarget, postsWithTarget, readableIds, type PostWithTarget } from "../posts";

/**
 * 글 올리기 · 고치기 · 휴지통으로(25 문서 6장 B6 · D2 4-2 · D4 3-4 · 3-5 · D7 E) — 가짜 문(lib/data/fake/write.ts)과 같은 이름 · 같은 답.
 *
 * 누가 무엇을:
 * - 올리기 = 그 게시판에 글을 쓸 수 있는 사람(post.create — 볼 수 있고 · 멤버부터 · 게시판의 "쓸 수 있는 사람")
 * - 고치기 · 공개 범위 바꾸기 = **쓴 사람만**(주인도 남의 글은 못 고침 — D2 9장 ②)
 * - 휴지통으로 = 쓴 사람 · 주인 · 공동 작성자(주인의 글 · 남의 비공개 글은 빼고 — D7 9장 4번). 하나라도 안 되면 통째로 거절(E7)
 * 쓴 사람 · 쓴 때 · 번호 · 게시판은 문이 정해요 — 화면이 보낸 값은 안 믿어요(E3).
 * 게시판보다 넓은 공개 범위는 `blocked · board_narrower`(E4 · D9 5-1 6번) — 고칠 때는 공개 범위를 **바꿀 때만** 견줘요(F20 ②).
 * 글 비밀번호는 되돌려 읽을 수 없는 모양으로만(계정 비밀번호와 같은 지문) · 비밀번호나 공개 범위가 바뀌면 판 번호를 올려
 * 옛 통과표를 그 순간 못 쓰게 해요(X1-13 · C16의 쓰는 쪽).
 * 이 묶음(B6)에서 서버로 올릴 수 있는 글은 **포스팅형**이에요 — 앨범 · 메모 · 투두 · 프로필 · 페어 · 세션은 그 종류의 문으로만(가짜 문과 같이 invalid kind).
 * 알림(댓글 · 메모 잇기)은 B13에서 끼워요.
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

const OTHER_KINDS = ["album", "memo", "todo", "card", "pair", "session"];

/** 대표 이미지 · 글 배경 사진(본문 말고 이 글에 붙는 그림) */
function extraRefs(posting: PostingParsed | null): ImageRef[] {
  if (!posting) return [];
  const out = posting.cover ? [posting.cover.img] : [];
  if (posting.settings.bg.mode === "photo" && posting.settings.bg.img) out.push(posting.settings.bg.img);
  return out;
}

/** 글의 "내용"에 본문 넣기(가짜 문 withBody) */
function withBody(kind: PostRow["kind"], data: PostRow["data"], content: Content, posting: PostingParsed | null): PostRow["data"] {
  if (posting) return postingData(content.blocks, posting.settings);
  if (kind === "posting") return { ...data, v: 1, body: content.blocks };
  return { ...data, v: 1, memo: content.plain };
}

/**
 * 이 글의 연관 포스트 줄을 새로(쓴 사람이 정한 순서 그대로).
 * 묶음은 양쪽이라(2026-12-19 · 26 문서 8장) 이 글을 묶어 둔 줄도 글쓰기 화면에 보였어요 — 그 가운데 **고치는 사람이 읽을 수 있는 줄**만
 * 같이 새로 적어요(빼면 양쪽에서 빠짐). 못 읽는 글이 묶어 둔 줄은 화면에 안 보였으니 그대로 둬요.
 */
async function writeRelated(tx: Tx, postId: string, ids: readonly string[]): Promise<void> {
  const back = (await tx`select a from app.post_links where kind = 'related' and b = ${postId}`) as unknown as Raw[];
  const seen = [...(await readableIds(tx, back.map((r) => r.a as string), { kind: "posting" }))];
  await tx`delete from app.post_links where kind = 'related' and (a = ${postId} or (b = ${postId} and a = any(${seen})))`;
  if (ids.length)
    await tx`
      insert into app.post_links (a, b, kind, ord)
      select ${postId}, x.b, 'related', (x.n - 1)::int from unnest(${ids as string[]}::text[]) with ordinality as x(b, n)`;
}

/** 이 사람의 그 자리 쓰던 글을 지워요([올리기] · [고친 내용 저장] 뒤 — D4 3-4). 글에 붙지 않고 남은 사진만 같이 지워져요 */
export async function dropMyDraft(ctx: Pick<DoorCtx, "tx" | "store" | "afterCommit">, owner: string | null, boardId: string, postId: string | null): Promise<void> {
  if (!owner) return;
  const rows = (await ctx.tx`select id from app.drafts where owner_id = ${owner} and board_id = ${boardId} and post_id is not distinct from ${postId}`) as unknown as Raw[];
  if (!rows.length) return;
  const ids = rows.map((r) => r.id as string);
  await dropDraftFiles(ctx.tx, ids, ctx.store, ctx.afterCommit);
  await ctx.tx`delete from app.drafts where id = any(${ids})`;
}

type In = { id: unknown; input: PostInput };
const inputOf = (args: readonly unknown[]) => ({ ok: true as const, value: { id: args[0], input: objOf(args[1]) as PostInput } });

/** 새 글(포스팅) — 그 게시판의 쓰던 글은 지워요 */
export const post_create = defineDoor<In, { id: string }>({
  name: "post_create",
  mode: "write",
  open: "anyone",
  input: inputOf,
  run: async (ctx, { id: boardId, input }) => {
    const v = ctx.viewer;
    const b = await boardRow(ctx.tx, boardId, "share");
    if (!b || b.t !== "board") return NOT_FOUND;
    const bt = boardTarget(b);
    const a = can(v, "post.create", bt);
    if (!isOk(a)) return refuse(a);

    const title = checkTitle(input.title);
    const vis = checkVis(input.vis);
    const tags = checkTags(input.tags);
    if (!title.ok || !vis.ok || !tags.ok) return invalidOf(...failsOf(title, vis, tags)); // 빈 칸 · 너무 김을 따로(D9 3장 12번)
    const content = await contentOf(ctx.tx, v, input, null, b.kind === "posting");
    if ("ok" in content) return content;
    const posting = b.kind === "posting" ? await postingOf(ctx.tx, v, input.posting, null, true) : null;
    if (posting && "ok" in posting) return posting;

    const choice = can(v, "post.vis_choice", { board: bt, vis: vis.value });
    if (!isOk(choice)) return refuse(choice); // 게시판보다 넓은 공개 범위는 막힘(D7 E4)
    if (b.kind && OTHER_KINDS.includes(b.kind)) return invalid("kind"); // 그 종류의 문으로만(사진 없는 앨범 글 · 묶음 검사를 건너뛴 카드가 생기지 않게)
    let pw: string | null = null;
    if (vis.value === "password") {
      const c = checkPostPassword(input.password);
      if (!c.ok) return invalid(c.field);
      pw = c.value;
    }

    const id = newId();
    const kind = b.kind ?? "posting";
    const data = posting ? postingData(content.blocks, posting.settings) : { v: 1, memo: content.plain };
    await ctx.tx`
      insert into app.posts (id, board_id, kind, author_id, title, vis, tags, pinned, search_text, data, cover, created_at, updated_at)
      values (${id}, ${b.id}, ${kind}, ${v.id}, ${title.value}, ${vis.value}, ${tags.value}, false,
              ${[title.value, content.plain, ...tags.value].join(" ")}, ${ctx.tx.json(data as never)},
              ${posting?.cover ? ctx.tx.json(posting.cover as never) : null}, ${ctx.now}::timestamptz, ${ctx.now}::timestamptz)`;
    if (pw !== null) await ctx.tx`insert into app.post_secrets (post_id, pw_hash, rev) values (${id}, ${await hashPassword(pw)}, 1)`;
    await attachToPost(ctx.tx, v.id, [...imageRefs(content.blocks), ...videoRefs(content.blocks), ...extraRefs(posting)], id); // 넣은 사진을 이 글에 붙여요
    if (posting) await writeRelated(ctx.tx, id, posting.related);
    await dropMyDraft(ctx, v.id, b.id, null); // [올리기]를 누르면 쓰던 글은 지워져요(D4 3-4)
    return done({ id });
  },
});

/** 글 고치기([고친 내용 저장]) — 쓴 사람만 · 이 사람의 고치던 내용은 지워요 */
export const post_update = defineDoor<In, { id: string }>({
  name: "post_update",
  mode: "write",
  open: "anyone",
  input: inputOf,
  run: async (ctx, { id, input }) => {
    const v = ctx.viewer;
    const x = await postWithTarget(ctx.tx, id, "update");
    if (!x || !isOk(can(v, "post.view", x.t))) return NOT_FOUND; // 못 읽는 글은 없는 것처럼
    const { p, t } = x;
    const a = can(v, "post.edit", t);
    if (!isOk(a)) return refuse(a);

    const title = checkTitle(input.title);
    const vis = checkVis(input.vis);
    const tags = checkTags(input.tags);
    if (!title.ok || !vis.ok || !tags.ok) return invalidOf(...failsOf(title, vis, tags));
    const content = await contentOf(ctx.tx, v, input, p.id, p.kind === "posting");
    if ("ok" in content) return content;
    // 글 설정을 안 보내면(옛 길) 지금 설정을 그대로 둬요
    const posting = p.kind === "posting" && input.posting !== undefined ? await postingOf(ctx.tx, v, input.posting, p.id, true) : null;
    if (posting && "ok" in posting) return posting;

    // 공개 범위를 바꿀 때만 게시판과 견줘요(F20 ② — 게시판을 나중에 좁혔어도 제목 · 본문은 고칠 수 있게 · 넓히는 것만 막힘)
    if (vis.value !== p.vis) {
      const choice = can(v, "post.vis_choice", { board: t.board, vis: vis.value });
      if (!isOk(choice)) return refuse(choice);
    }
    if (OTHER_KINDS.includes(p.kind)) return invalid("kind");

    let newPw: string | null = null;
    if (vis.value === "password") {
      const keep = (input.password === undefined || input.password === "") && p.vis === "password";
      if (!keep) {
        const c = checkPostPassword(input.password);
        if (!c.ok) return invalid(c.field);
        newPw = c.value;
      }
    }

    const visChanged = p.vis !== vis.value;
    const data = withBody(p.kind, p.data, content, posting);
    await ctx.tx`
      update app.posts set title = ${title.value}, vis = ${vis.value}, tags = ${tags.value},
        search_text = ${[title.value, content.plain, ...tags.value].join(" ")}, data = ${ctx.tx.json(data as never)},
        ${posting ? ctx.tx`cover = ${posting.cover ? ctx.tx.json(posting.cover as never) : null},` : ctx.tx``}
        updated_at = ${ctx.now}::timestamptz
      where id = ${p.id}`;
    if (newPw !== null || visChanged) {
      // 비밀 줄은 지우지 않고 판만 올려요(판이 처음으로 돌아가 옛 통과표가 되살아나지 않게 — X1-13)
      const hash = newPw !== null ? await hashPassword(newPw) : null;
      const bumped = await ctx.tx`update app.post_secrets set pw_hash = coalesce(${hash}, pw_hash), rev = rev + 1 where post_id = ${p.id} returning post_id`;
      if (!bumped.length && hash) await ctx.tx`insert into app.post_secrets (post_id, pw_hash, rev) values (${p.id}, ${hash}, 1)`;
    }
    await attachToPost(ctx.tx, v.id, [...imageRefs(content.blocks), ...videoRefs(content.blocks), ...extraRefs(posting)], p.id);
    if (posting) await writeRelated(ctx.tx, p.id, posting.related);
    await dropMyDraft(ctx, v.id, p.board_id, p.id);
    return done({ id: p.id });
  },
});

/** 지울 수 있나 — 요청 차례대로 보고 하나라도 안 되면 그 답(E7 · 가짜 문과 같은 차례) */
function trashRefusal(v: Viewer, ids: readonly unknown[], found: Map<string, PostWithTarget>): Fail | null {
  for (const id of ids) {
    const x = typeof id === "string" ? found.get(id) : undefined;
    if (!x) return NOT_FOUND;
    const a = can(v, "post.trash", x.t);
    if (!isOk(a)) return refuse(a);
  }
  return null;
}

/** 휴지통으로(하나 또는 여러 개 — 하나라도 안 되면 통째로 거절) */
export const post_trash = defineDoor<{ ids: unknown }, { count: number }>({
  name: "post_trash",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { ids: args[0] } }),
  run: async (ctx, { ids }) => {
    const v = ctx.viewer;
    if (!Array.isArray(ids) || ids.length === 0) return invalid("ids");
    // 지울 줄을 한꺼번에 붙잡아요(같은 순간 다른 쪽이 지우거나 되살리면 늦은 쪽은 바뀐 뒤의 모습을 봐요 — R17 · R21)
    const found = await postsWithTarget(ctx.tx, ids.filter((x): x is string => typeof x === "string"), "update");
    const bad = trashRefusal(v, ids, found);
    if (bad) return bad;
    const list = [...new Set(ids as string[])];
    await ctx.tx`update app.posts set deleted_at = ${ctx.now}::timestamptz, deleted_by = ${v.id} where id = any(${list})`;
    // 남의 글 지우기는 관리 기록에(D3 4장 · 가짜 문과 같은 줄)
    const others = list.filter((id) => found.get(id)!.p.author_id !== v.id).length;
    if (others > 0) await writeAudit(ctx.tx, ctx.now, v.id, "post.remove", null, { count: others });
    return done({ count: ids.length });
  },
});
