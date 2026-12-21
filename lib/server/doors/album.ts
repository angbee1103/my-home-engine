import "server-only";
import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { ALBUM_UPLOAD_MAX, TAG_MAX } from "@/lib/config/limits";
import { albumData, albumSearchText, albumTitle, checkDesc, readAlbum } from "@/lib/data/album";
import { boardTarget } from "@/lib/data/readCore";
import type { Fail } from "@/lib/data/types";
import { checkPostPassword, checkTags, checkVis } from "@/lib/data/validate";
import { toCrop, toImageRef, type ImageRef } from "@/lib/media/refs";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "../door";
import { attachToPost, refsFail } from "../files/refs";
import { newId } from "../ids";
import { hashPassword } from "../password";
import { objOf } from "../postInput";
import { boardRow, postWithTarget, postsWithTarget, type PostWithTarget } from "../posts";

/**
 * 앨범형 쓰기(25 문서 6장 B7 · D4 4-2 · D5 7-3) — 가짜 문(lib/data/fake/album.ts)과 같은 이름 · 같은 차례 · 같은 답.
 *
 * - album_upload = 사진 여러 장을 한 번에(사진 한 장 = 글 한 줄 · "한 묶음으로"면 같은 묶음 번호와 차례).
 *   **하나라도 안 되면 통째로 안 올려요**(D7 9장 2번 — 거래 하나). 사진은 **내가 올린 · 아직 안 붙은 파일만**(X1-15 · S17 —
 *   남이 올린 사진 · 다른 앨범 글을 가리키는 사진 · 같은 사진 두 번은 거절).
 * - album_update = 크게 보기의 [태그·설명 고치기] · [미리보기 영역 다시 고르기] — **쓴 사람만**(D2 4-2 · post.edit).
 *   공개 범위를 바꿀 때만 게시판과 견줘요(F20 ② · D10-B6 87). 비밀번호 · 공개 범위가 바뀌면 판 번호만 올려요(X1-13 · D10-B6 91).
 * - album_tag_add = 편집 모드의 [태그 붙이기] — 내가 올린 사진에만 더하고 남의 사진은 수만 알려요(post.edit).
 *   못 읽는 사진이 하나라도 섞이면 통째로 "없음" · 한 사진의 태그 수를 넘으면 통째로 거절.
 * 쓴 사람 · 쓴 때 · 게시판 · 묶음 번호는 문이 정해요(D7 E3). 지우기는 post_trash(B6).
 */

const done = <T>(data: T) => ({ ok: true as const, data });

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

/** 읽을 수 있는 앨범 글(못 읽으면 없는 것처럼 — 가짜 문 readableAlbumPost) */
async function readableAlbum(tx: Tx, v: Viewer, id: unknown): Promise<PostWithTarget | null> {
  const x = await postWithTarget(tx, id, "update");
  if (!x || x.p.kind !== "album" || !isOk(can(v, "post.view", x.t))) return null;
  return x;
}

/* ── 올리기 ─────────────────────────────────────────────── */

type UploadIn = { boardId: unknown; input: Record<string, unknown> };

export const album_upload = defineDoor<UploadIn, { ids: string[] }>({
  name: "album_upload",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { boardId: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { boardId, input }) => {
    const v = ctx.viewer;
    const b = await boardRow(ctx.tx, boardId, "share");
    if (!b || b.t !== "board" || b.kind !== "album") return NOT_FOUND;
    const bt = boardTarget(b);
    const a = can(v, "post.create", bt);
    if (!isOk(a)) return refuse(a);

    const vis = checkVis(input.vis);
    if (!vis.ok) return invalid("vis");
    const choice = can(v, "post.vis_choice", { board: bt, vis: vis.value });
    if (!isOk(choice)) return refuse(choice); // 게시판보다 넓은 공개 범위(D7 E4)
    let pw: string | null = null;
    if (vis.value === "password") {
      const c = checkPostPassword(input.password);
      if (!c.ok) return invalid(c.field);
      pw = c.value;
    }

    const raw = input.items;
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > ALBUM_UPLOAD_MAX) return invalid("items");
    const items: { img: ImageRef; thumb: ReturnType<typeof toCrop>; desc: string; tags: string[] }[] = [];
    const seen = new Set<string>();
    for (const x of raw as unknown[]) {
      const o = objOf(x);
      const img = toImageRef(o.img);
      // 앨범 사진은 직접 올린 파일만(다른 앨범 글을 가리키는 사진은 안 받아요) · 같은 파일을 두 번 넣지 않아요
      if (!img || !("file" in img) || seen.has(img.file)) return invalid("image");
      seen.add(img.file);
      const desc = checkDesc(o.desc);
      const tags = checkTags(o.tags);
      if (!desc.ok) return invalid("desc");
      if (!tags.ok) return invalid("tags");
      items.push({ img, thumb: toCrop(o.thumb), desc: desc.value, tags: tags.value });
    }
    // 그림 파일만(영상 · 글꼴 · 소리 파일은 거절) · 내가 올린 · 아직 안 붙은 사진만(X1-15) — 가짜 문과 같은 차례(종류가 먼저)
    const bad = await refsFail(ctx.tx, v, items.map((x) => x.img), [], null);
    if (bad) return bad;

    const grouped = input.group === true && items.length > 1;
    const group = grouped ? newId() : null;
    const hash = pw !== null ? await hashPassword(pw) : null;
    const ids = items.map(() => newId());
    for (const [i, it] of items.entries()) {
      // 올린 차례대로 목록 앞에 오게(최신순이라 첫 사진이 가장 늦은 때)
      const at = new Date(ctx.now.getTime() - i);
      const id = ids[i]!;
      const data = albumData({ img: it.img, thumb: it.thumb, desc: it.desc, group, group_ord: grouped ? i : 0 });
      await ctx.tx`
        insert into app.posts (id, board_id, kind, author_id, title, vis, tags, pinned, search_text, data, cover, created_at, updated_at)
        values (${id}, ${b.id}, 'album', ${v.id}, ${albumTitle(it.desc)}, ${vis.value}, ${it.tags}, false,
                ${albumSearchText(it.desc, it.tags)}, ${ctx.tx.json(data as never)}, null, ${at}::timestamptz, ${at}::timestamptz)`;
      if (hash !== null) await ctx.tx`insert into app.post_secrets (post_id, pw_hash, rev) values (${id}, ${hash}, 1)`;
      await attachToPost(ctx.tx, v.id, [it.img], id); // 이 사진은 이제 이 글의 것(그 글을 읽는 사람이 봐요)
    }
    return done({ ids });
  },
});

/* ── 고치기(쓴 사람만) ──────────────────────────────────── */

type UpdateIn = { id: unknown; input: Record<string, unknown> };

/** 보내지 않은 칸은 그대로 둬요([미리보기 영역 다시 고르기]는 thumb만 보내요) */
export const album_update = defineDoor<UpdateIn, { id: string }>({
  name: "album_update",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { id, input }) => {
    const v = ctx.viewer;
    const found = await readableAlbum(ctx.tx, v, id);
    if (!found) return NOT_FOUND;
    const { p, t } = found;
    const a = can(v, "post.edit", t);
    if (!isOk(a)) return refuse(a);

    const cur = readAlbum(p.data);
    const tags = input.tags === undefined ? { ok: true as const, value: p.tags } : checkTags(input.tags);
    const desc = input.desc === undefined ? { ok: true as const, value: cur.desc } : checkDesc(input.desc);
    const vis = input.vis === undefined ? { ok: true as const, value: p.vis } : checkVis(input.vis);
    const bad = [tags, desc, vis].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
    if (bad.length || !tags.ok || !desc.ok || !vis.ok) return invalid(...bad);
    const thumb = input.thumb === undefined ? cur.thumb : toCrop(input.thumb);

    // 공개 범위를 바꿀 때만 게시판과 견줘요(게시판을 나중에 좁혔어도 태그 · 설명 · 영역은 고칠 수 있게)
    if (vis.value !== p.vis) {
      const choice = can(v, "post.vis_choice", { board: t.board, vis: vis.value });
      if (!isOk(choice)) return refuse(choice);
    }
    let newPw: string | null = null;
    if (vis.value === "password") {
      // 칸을 비워 두면 지금 비밀번호 그대로(D4 3-5) · 처음 비밀번호로 바꾸면 꼭 써야 해요
      const keep = (input.password === undefined || input.password === "") && p.vis === "password";
      if (!keep) {
        const c = checkPostPassword(input.password);
        if (!c.ok) return invalid(c.field);
        newPw = c.value;
      }
    }

    const data = albumData({ ...cur, desc: desc.value, thumb });
    await ctx.tx`
      update app.posts set title = ${albumTitle(desc.value)}, vis = ${vis.value}, tags = ${tags.value},
        search_text = ${albumSearchText(desc.value, tags.value)}, data = ${ctx.tx.json(data as never)}, updated_at = ${ctx.now}::timestamptz
      where id = ${p.id}`;
    if (newPw !== null || vis.value !== p.vis) {
      // 비밀 줄은 지우지 않고 판만 올려요(옛 통과표가 되살아나지 않게 — X1-13 · D10-B6 91)
      const hash = newPw !== null ? await hashPassword(newPw) : null;
      const bumped = await ctx.tx`update app.post_secrets set pw_hash = coalesce(${hash}, pw_hash), rev = rev + 1 where post_id = ${p.id} returning post_id`;
      if (!bumped.length && hash) await ctx.tx`insert into app.post_secrets (post_id, pw_hash, rev) values (${p.id}, ${hash}, 1)`;
    }
    return done({ id: p.id });
  },
});

/* ── 편집 모드의 [태그 붙이기] ─────────────────────────── */

type TagIn = { ids: unknown; tags: unknown };

export const album_tag_add = defineDoor<TagIn, { changed: number; skipped: number }>({
  name: "album_tag_add",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { ids: args[0], tags: args[1] } }),
  run: async (ctx, { ids, tags: tagsRaw }) => {
    const v = ctx.viewer;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > ALBUM_UPLOAD_MAX * 4) return invalid("ids");
    const tags = checkTags(tagsRaw);
    if (!tags.ok || tags.value.length === 0) return invalid("tags");

    // 고를 줄을 번호 차례로 한꺼번에 붙잡아요(서로 기다리다 멈추지 않게 · 동시에 고치면 늦은 쪽은 바뀐 뒤를 봐요)
    const found = await postsWithTarget(ctx.tx, ids.filter((x): x is string => typeof x === "string"), "update");
    const mine: PostWithTarget[] = [];
    let skipped = 0;
    for (const id of new Set(ids)) {
      const x = typeof id === "string" ? found.get(id) : undefined;
      if (!x || x.p.kind !== "album" || !isOk(can(v, "post.view", x.t))) return NOT_FOUND; // 못 읽는 사진이 하나라도 섞이면 통째로 없는 것처럼
      if (isOk(can(v, "post.edit", x.t))) mine.push(x);
      else skipped++;
    }
    for (const x of mine) {
      const merged = [...new Set([...x.p.tags, ...tags.value])];
      if (merged.length > TAG_MAX.perPost) return invalid("tags"); // 한 사진의 태그 수를 넘으면 통째로 안 붙여요
    }
    for (const x of mine) {
      const merged = [...new Set([...x.p.tags, ...tags.value])];
      await ctx.tx`
        update app.posts set tags = ${merged}, search_text = ${albumSearchText(readAlbum(x.p.data).desc, merged)}, updated_at = ${ctx.now}::timestamptz
        where id = ${x.p.id}`;
    }
    return done({ changed: mine.length, skipped });
  },
});
