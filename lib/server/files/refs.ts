import "server-only";
import type { Viewer } from "@/lib/auth/types";
import type { Fail } from "@/lib/data/types";
import type { ImageRef } from "@/lib/media/refs";
import { VIDEO_MIMES, acceptableType } from "@/lib/media/sniff";
import type { Tx } from "../db";
import { invalid } from "../door";
import type { Store } from "../storage";
import { allKeys, type FileState } from "./keys";

/**
 * 글 · 댓글 · 쓰던 글에 그림을 붙이는 규칙(X1-15 · D8 3-1 · D10-B5 6장의 B6 줄) — 가짜 문(lib/data/fake/files.ts의
 * checkRefs · checkMediaKinds · attachToPost · attachToDraft · dropDraftFiles · dropPostFiles)과 같은 뜻 · 같은 답.
 * 쓰기 문이 자기 거래 안에서 불러요(서버 그대로 읽어요 — "읽을 수 있나"는 DB의 읽기 규칙과 같은 함수 app.can_read_post로).
 *
 * 붙일 수 있는 그림 = **이미 이 글의 것** · **내가 올린 떠도는 · 쓰던 글의 파일** · **내가 읽을 수 있는 앨범 글**뿐.
 * 하나라도 아니면 통째로 거절(남이 올린 사진의 번호를 끼워 넣는 길을 막아요 — D8 S17).
 */

type Raw = Record<string, unknown>;
type FileInfo = { id: string; state: FileState; type: string; post_id: string | null; owner_id: string | null; draft_id: string | null };
const VIDEO: readonly string[] = VIDEO_MIMES;

async function filesOf(tx: Tx, refs: readonly ImageRef[]): Promise<Map<string, FileInfo>> {
  const ids = [...new Set(refs.flatMap((r) => ("file" in r ? [r.file] : [])))];
  if (!ids.length) return new Map();
  const rows = (await tx`select id, state, type, post_id, owner_id, draft_id from app.files where id = any(${ids})`) as unknown as Raw[];
  return new Map(
    rows.map((r) => [
      r.id as string,
      { id: r.id as string, state: r.state as FileState, type: r.type as string, post_id: (r.post_id as string | null) ?? null, owner_id: (r.owner_id as string | null) ?? null, draft_id: (r.draft_id as string | null) ?? null },
    ]),
  );
}

/** 읽을 수 있는 앨범 글 가운데 그 글의 사진이 있는 것(앨범에서 고른 사진 — 복사하지 않고 가리켜요 · D3 5-5) */
async function albumOk(tx: Tx, refs: readonly ImageRef[]): Promise<Set<string>> {
  const ids = [...new Set(refs.flatMap((r) => ("album_post" in r ? [r.album_post] : [])))];
  if (!ids.length) return new Set();
  const rows = (await tx`
    select p.id from app.posts p
    where p.id = any(${ids}) and p.kind = 'album' and app.can_read_post(p.id)
      and exists (select 1 from app.files f where f.id = p.data -> 'img' ->> 'file' and f.state = 'post' and f.post_id = p.id)`) as unknown as Raw[];
  return new Set(rows.map((r) => r.id as string));
}

/**
 * 그림 칸에는 그림 파일만 · 영상 줄에는 영상 파일만(가짜 문 checkMediaKinds) → 그다음 누구의 파일인가(checkRefs).
 * 가짜 문과 같은 차례로 봐요(종류가 먼저). 붙일 수 없으면 Fail.
 */
export async function refsFail(tx: Tx, v: Viewer, images: readonly ImageRef[], videos: readonly ImageRef[], postId: string | null): Promise<Fail | null> {
  const all = [...images, ...videos];
  const files = await filesOf(tx, all);
  for (const r of images) {
    if (!("file" in r)) continue;
    const f = files.get(r.file);
    if (f && !acceptableType(f.type)) return invalid("image");
  }
  for (const r of videos) {
    if (!("file" in r)) return invalid("video");
    const f = files.get(r.file);
    if (!f || !VIDEO.includes(f.type)) return invalid("video");
  }
  return ownFail(v, all, files, await albumOk(tx, all), postId);
}

/** 누구의 파일인가만(종류는 안 봄 — 사진 칸 · 메모 사진 · 프로필 그림처럼 가짜 문이 checkRefs만 부르는 곳) */
export async function ownRefsFail(tx: Tx, v: Viewer, refs: readonly ImageRef[], postId: string | null): Promise<Fail | null> {
  return ownFail(v, refs, await filesOf(tx, refs), await albumOk(tx, refs), postId);
}

function ownFail(v: Viewer, refs: readonly ImageRef[], files: Map<string, FileInfo>, albums: Set<string>, postId: string | null): Fail | null {
  for (const ref of refs) {
    if ("file" in ref) {
      const f = files.get(ref.file);
      if (!f) return invalid("image");
      const ofThisPost = f.state === "post" && postId !== null && f.post_id === postId;
      const mineLoose = (f.state === "temp" || f.state === "draft") && v.id !== null && f.owner_id === v.id;
      if (!ofThisPost && !mineLoose) return invalid("image");
    } else if (!albums.has(ref.album_post)) return invalid("image");
  }
  return null;
}

const fileIdsOf = (refs: readonly ImageRef[]) => [...new Set(refs.flatMap((r) => ("file" in r ? [r.file] : [])))];

/** 글을 저장할 때: 내 떠도는 사진 · 쓰던 글의 사진을 그 글에 붙여요(그 뒤로는 그 글을 읽는 사람이 봐요 — 같은 비공개 통 · 옮기지 않음) */
export async function attachToPost(tx: Tx, ownerId: string | null, refs: readonly ImageRef[], postId: string): Promise<void> {
  const ids = fileIdsOf(refs);
  if (!ids.length || !ownerId) return;
  await tx`
    update app.files set state = 'post', post_id = ${postId}, draft_id = null
    where id = any(${ids}) and owner_id = ${ownerId} and state in ('temp', 'draft')`;
}

/** 쓰던 글을 저장할 때: 든 사진은 그 쓰던 글의 것(TEMP_KEEP으로 안 지움) · 빠진 사진은 다시 떠도는 사진 */
export async function attachToDraft(tx: Tx, ownerId: string, refs: readonly ImageRef[], draftId: string): Promise<void> {
  const keep = fileIdsOf(refs);
  await tx`update app.files set state = 'draft', draft_id = ${draftId} where owner_id = ${ownerId} and state = 'temp' and id = any(${keep})`;
  await tx`update app.files set state = 'temp', draft_id = null where owner_id = ${ownerId} and state = 'draft' and draft_id = ${draftId} and not (id = any(${keep}))`;
}

export type AfterCommit = (fn: () => Promise<void>) => void;

/**
 * 파일 줄을 지우고 저장소의 갈래(원본 · 사본 · 작은 그림)는 **저장이 끝난 뒤에** 지워요(거래가 없던 일이 되면 파일도 그대로).
 * 저장소에 값이 없는 곳(시험 DB)에서도 지울 줄이 없으면 저장소를 부르지 않아요. 놓친 파일은 날마다 도는 "떠도는 파일" 정리(B14)가 찾아요.
 */
export async function removeFiles(rows: readonly Raw[], store: () => Store, afterCommit: AfterCommit): Promise<number> {
  const keys = rows.flatMap((r) => allKeys({ id: r.id as string, state: r.state as FileState, type: r.type as string, variants: (r.variants as string[]) ?? [] }));
  if (keys.length)
    afterCommit(async () => {
      const s = store();
      for (const k of keys) await s.remove(k.bucket, [k.key]).catch(() => undefined);
    });
  return rows.length;
}

/** 이 쓰던 글들에만 든 사진을 지워요(버리기 · 올리기 · 고친 내용 저장 뒤 — 글에 붙은 것은 이미 그 글의 것) */
export async function dropDraftFiles(tx: Tx, draftIds: readonly string[], store: () => Store, afterCommit: AfterCommit): Promise<void> {
  if (!draftIds.length) return;
  const gone = (await tx`delete from app.files where state = 'draft' and draft_id = any(${draftIds as string[]}) returning id, state, type, variants`) as unknown as Raw[];
  await removeFiles(gone, store, afterCommit);
}
