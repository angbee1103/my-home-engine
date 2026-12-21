/**
 * 가짜 문 — 앨범형(D4 4-2 · D5 7-3 · 시안 3-1 ~ 3-4).
 *
 * - album_upload = 사진 여러 장을 한 번에 올리기(사진 한 장 = 글 한 줄). "한 묶음으로 올리기"를 켜면 같은 묶음 번호와 차례를 줘요.
 *   **하나라도 안 되면 통째로 안 올려요**(D7 9장 2번). 사진은 내가 올린 · 아직 아무 데도 안 붙은 파일만(X1-15).
 * - album_update = 크게 보기의 [태그·설명 고치기] · [미리보기 영역 다시 고르기] — **쓴 사람만**(D2 4-2 · post.edit).
 *   공개 범위 · 비밀번호를 바꾸면 비밀번호 판을 올려 예전에 푼 통과표를 못 쓰게 해요(X1-13 — post_update와 같은 규칙).
 * - album_tag_add = 편집 모드의 [태그 붙이기] — 이미 붙은 태그는 그대로 두고 고른 태그만 더해요(D4 4-2).
 *   남의 글은 고칠 수 없어서(post.edit) **내가 올린 사진에만** 붙이고, 나머지는 몇 장인지만 알려요(프로필 [태그 바꾸기]와 같은 생각 — D4 4-5).
 *
 * 쓴 사람 · 쓴 때 · 게시판 · 묶음 번호는 문이 정해요 — 화면이 보낸 값은 안 믿어요(D7 E3).
 */

import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { ALBUM_UPLOAD_MAX, TAG_MAX } from "@/lib/config/limits";
import { toCrop, toImageRef, type ImageRef } from "@/lib/media/refs";
import { albumData, albumSearchText, albumTitle, checkDesc, readAlbum } from "../album";
import type { Fail, FakeDb, PostRow, Result } from "../types";
import { checkPostPassword, checkTags, checkVis } from "../validate";
import { attachToPost, checkMediaKinds, checkRefs } from "./files";
import { FORBIDDEN, NOT_FOUND } from "./read";
import { getDb, mutate } from "./store";
import { boardTarget, currentViewer, postTarget } from "./targets";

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

/** 읽을 수 있는 앨범 글(못 읽으면 없는 것처럼) */
function readableAlbumPost(d: FakeDb, v: Viewer, id: unknown): { p: PostRow; t: NonNullable<ReturnType<typeof postTarget>> } | null {
  if (typeof id !== "string") return null;
  const p = d.posts.find((x) => x.id === id);
  const t = p ? postTarget(d, p) : null;
  if (!p || !t || p.kind !== "album" || !isOk(can(v, "post.view", t))) return null;
  return { p, t };
}

/* ── 올리기 ─────────────────────────────────────────────── */

export type AlbumUploadInput = {
  vis: unknown;
  password?: unknown;
  /** 한 묶음으로 올리기 */
  group?: unknown;
  /** 올린 차례 그대로 — 사진마다 { img, thumb, desc, tags } */
  items: unknown;
};

export async function album_upload(boardId: string, input: AlbumUploadInput): Promise<Result<{ ids: string[] }>> {
  const d = getDb();
  const v = currentViewer(d);
  const b = d.boards.find((x) => x.id === boardId && x.t === "board");
  if (!b || b.kind !== "album") return NOT_FOUND;
  const bt = boardTarget(b);
  const a = can(v, "post.create", bt);
  if (!isOk(a)) return refuse(a);

  const vis = checkVis(input?.vis);
  if (!vis.ok) return invalid("vis");
  const choice = can(v, "post.vis_choice", { board: bt, vis: vis.value });
  if (!isOk(choice)) return refuse(choice); // 게시판보다 넓은 공개 범위는 거절(D7 E4)
  let pw: string | null = null;
  if (vis.value === "password") {
    const c = checkPostPassword(input.password);
    if (!c.ok) return invalid(c.field);
    pw = c.value;
  }

  const raw = input?.items;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > ALBUM_UPLOAD_MAX) return invalid("items");
  const items: { img: ImageRef; thumb: ReturnType<typeof toCrop>; desc: string; tags: string[] }[] = [];
  const seen = new Set<string>();
  for (const x of raw as unknown[]) {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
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
  // 그림 파일만(영상 · 글꼴 · 소리 파일은 거절 — 백엔드 B7) · 내가 올린 · 아직 안 붙은 사진만(X1-15)
  const imgs = items.map((x) => x.img);
  const bad = checkMediaKinds(d, imgs, []) ?? checkRefs(d, v, imgs, null);
  if (bad) return bad;

  const grouped = input.group === true && items.length > 1;
  const group = grouped ? newId("g") : null;
  const base = Date.now();
  const ids = items.map(() => newId("p"));
  mutate((db) => {
    items.forEach((it, i) => {
      // 올린 차례대로 목록 앞에 오게(최신순이라 첫 사진이 가장 늦은 때)
      const at = new Date(base - i).toISOString();
      const id = ids[i]!;
      db.posts.push({
        id,
        board_id: b.id,
        kind: "album",
        author_id: v.id, // 문이 정함
        title: albumTitle(it.desc),
        vis: vis.value,
        tags: it.tags,
        pinned: false,
        search_text: albumSearchText(it.desc, it.tags),
        data: albumData({ img: it.img, thumb: it.thumb, desc: it.desc, group, group_ord: grouped ? i : 0 }),
        cover: null,
        created_at: at,
        updated_at: at,
        deleted_at: null,
        deleted_by: null,
      });
      if (pw !== null) db.post_secrets.push({ post_id: id, pw, rev: 1 });
      attachToPost(db, v.id, [it.img], id); // 이 사진은 이제 이 글의 것(그 글을 읽는 사람이 봐요)
    });
  });
  return done({ ids });
}

/* ── 고치기(쓴 사람만) ──────────────────────────────────── */

export type AlbumUpdateInput = { tags?: unknown; desc?: unknown; vis?: unknown; password?: unknown; thumb?: unknown };

/** 보내지 않은 칸은 그대로 둬요([미리보기 영역 다시 고르기]는 thumb만 보내요) */
export async function album_update(id: string, input: AlbumUpdateInput): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const found = readableAlbumPost(d, v, id);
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

  // 공개 범위를 바꿀 때만 게시판과 견줘요 — 게시판을 나중에 좁혔어도 태그 · 설명 · 영역은 고칠 수 있게(읽기는 늘 게시판이 먼저 막아요)
  if (vis.value !== p.vis) {
    const choice = can(v, "post.vis_choice", { board: t.board, vis: vis.value });
    if (!isOk(choice)) return refuse(choice);
  }
  let newPw: string | null = null;
  if (vis.value === "password") {
    // 비밀번호 사진을 고칠 때 칸을 비워 두면 지금 비밀번호 그대로(D4 3-5) · 처음 비밀번호로 바꾸면 꼭 써야 해요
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
    Object.assign(row, {
      title: albumTitle(desc.value),
      vis: vis.value,
      tags: tags.value,
      search_text: albumSearchText(desc.value, tags.value),
      data: albumData({ ...cur, desc: desc.value, thumb }),
      updated_at: now,
    });
    const secret = db.post_secrets.find((x) => x.post_id === id);
    if (newPw !== null || visChanged) {
      if (secret) Object.assign(secret, { pw: newPw ?? (vis.value === "password" ? secret.pw : ""), rev: secret.rev + 1 });
      else if (newPw !== null) db.post_secrets.push({ post_id: id, pw: newPw, rev: 1 });
    }
  });
  return done({ id });
}

/* ── 편집 모드의 [태그 붙이기] ─────────────────────────── */

export async function album_tag_add(ids: unknown, tagsRaw: unknown): Promise<Result<{ changed: number; skipped: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > ALBUM_UPLOAD_MAX * 4) return invalid("ids");
  const tags = checkTags(tagsRaw);
  if (!tags.ok || tags.value.length === 0) return invalid("tags");

  const mine: PostRow[] = [];
  let skipped = 0;
  for (const id of new Set(ids)) {
    const found = readableAlbumPost(d, v, id);
    if (!found) return NOT_FOUND; // 못 읽는 사진이 하나라도 섞이면 통째로 없는 것처럼
    if (isOk(can(v, "post.edit", found.t))) mine.push(found.p);
    else skipped++;
  }
  for (const p of mine) {
    const merged = [...new Set([...p.tags, ...tags.value])];
    if (merged.length > TAG_MAX.perPost) return invalid("tags"); // 한 사진의 태그 수를 넘으면 통째로 안 붙여요
  }

  const now = new Date().toISOString();
  mutate((db) => {
    for (const x of mine) {
      const row = db.posts.find((y) => y.id === x.id);
      if (!row) continue;
      const merged = [...new Set([...row.tags, ...tags.value])];
      Object.assign(row, { tags: merged, search_text: albumSearchText(readAlbum(row.data).desc, merged), updated_at: now });
    }
  });
  return done({ changed: mine.length, skipped });
}
