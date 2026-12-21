import "server-only";
import { toImageRef, type ImageRef } from "@/lib/media/refs";
import type { Tx } from "../db";
import type { FileState } from "./keys";

/**
 * 파일 표에서 그림 한 장을 찾는 길(D10-B5).
 *
 * 읽기 문은 "그 사람으로 내려가서" 돌아서(D10-B1 ⑫), 아래 물음에는 **DB의 읽기 규칙이 같이 걸려요**:
 * 못 읽는 글의 사진 · 남이 올린 안 붙은 사진 · 올리는 중인 파일은 줄이 아예 안 나와요(0005의 read_files · 글 표의 read_posts).
 * 그래서 "없는 번호"와 "못 읽는 번호"의 답이 같아요(D7 G1 · C9와 같은 생각).
 */

export type FileLite = { id: string; state: FileState; type: string; variants: string[]; w: number; h: number; name: string };

type Raw = Record<string, unknown>;
const toLite = (r: Raw): FileLite => ({
  id: r.id as string,
  state: r.state as FileState,
  type: r.type as string,
  variants: (r.variants as string[]) ?? [],
  w: Number(r.w ?? 0),
  h: Number(r.h ?? 0),
  name: (r.name as string) ?? "",
});

/** 그림 가리키기 여러 개 → 읽을 수 있는 파일(못 읽으면 null) — 물음 두 번(직접 올린 파일 · 앨범 글이 가리키는 파일) */
export async function readableFiles(tx: Tx, raws: readonly unknown[]): Promise<(FileLite | null)[]> {
  const refs = raws.map((r) => toImageRef(r));
  const fileIds = [...new Set(refs.flatMap((r) => (r && "file" in r ? [r.file] : [])))];
  const albumIds = [...new Set(refs.flatMap((r) => (r && "album_post" in r ? [r.album_post] : [])))];
  const byFile = new Map<string, FileLite>();
  const byAlbum = new Map<string, FileLite>();
  if (fileIds.length) {
    const rows = (await tx`select id, state, type, variants, w, h, name from app.files where id = any(${fileIds})`) as unknown as Raw[];
    for (const r of rows) byFile.set(r.id as string, toLite(r));
  }
  if (albumIds.length) {
    // 앨범 글이 가리키는 그 글의 사진(D3 5-5 — 복사하지 않고 가리킴). 글 · 파일 둘 다 읽기 규칙을 지나야 나와요
    const rows = (await tx`
      select p.id as album_post, f.id, f.state, f.type, f.variants, f.w, f.h, f.name
      from app.posts p
      join app.files f on f.id = p.data -> 'img' ->> 'file' and f.state = 'post' and f.post_id = p.id
      where p.id = any(${albumIds}) and p.kind = 'album'`) as unknown as Raw[];
    for (const r of rows) byAlbum.set(r.album_post as string, toLite(r));
  }
  return refs.map((r: ImageRef | null) => (!r ? null : "file" in r ? (byFile.get(r.file) ?? null) : (byAlbum.get(r.album_post) ?? null)));
}
