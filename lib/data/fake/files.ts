/**
 * 가짜 문 — 사진(D8 3장의 화면 쪽 모양 · 23 문서 F4).
 *
 * 올리기 차례(D8 3-2): ① upload_begin — 서버가 붙일 수 있는 사람인지 · 형식 · 크기를 보고 임시 자리의 올리기 주소를 줌
 * ② put_file — 브라우저가 그 주소로 저장소에 바로 올림(여러 장은 한 장씩) ③ upload_finish — 서버가 **진짜 내용**을 보고
 * 제자리로(아직 아무 글에도 안 붙음 = 올린 본인만 읽음). 글을 저장할 때 붙여요(write.ts · draft.ts).
 *
 * 누가 읽나:
 * - 글에 붙은 사진 = 그 글을 읽을 수 있는 사람(잠금 줄 · 못 읽는 글에는 주소가 없음 — D8 3-3)
 * - 아직 안 붙은 사진 · 쓰던 글의 사진 = 올린 본인만(주인도 못 봄 — X1-15)
 * - 앨범에서 고른 사진 = 그 앨범 글을 읽을 수 있는 사람(복사하지 않고 가리킴 — D3 5-5)
 * 못 읽으면 "없는 것처럼"(그 칸은 빈칸).
 *
 * 가짜라서 다른 것: 위치 정보 지우기 · 보기용 사본 만들기는 하지 않아요(백엔드 실험 18). 사진 내용은 IndexedDB에만.
 */

import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { ALBUM_PICK_PER, FAKE_UPLOAD, FILE_READ_LIMITS, SFX_FILE, UPLOAD_MAX } from "@/lib/config/limits";
import { toImageRef, type ImageRef } from "@/lib/media/refs";
import { reachOf } from "@/lib/media/reach";
import { acceptableType, fontInfo, imageInfo, sfxInfo, SFX_MIMES, videoInfo, VIDEO_MIMES, type FontMime } from "@/lib/media/sniff";
import type { AlbumPhoto, AlbumPhotoPage, Fail, FakeDb, FileRow, ImageUrl, PostRow, Reach, Result, UploadDone, UploadTicket } from "../types";
import { blobUrl, deleteBlobs, getBlob, putBlob } from "./blobs";
import { patternSvg, shapeSvg } from "./pattern";
import { FORBIDDEN, NOT_FOUND } from "./read";
import { getDb, mutate } from "./store";
import { boardTarget, currentViewer, postTarget } from "./targets";

const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const PUT_PREFIX = "fake-upload://";
/** 형식 · 크기를 읽으려고 앞부분만 봐요(JPEG는 사진 정보 칸이 길 수 있어서 넉넉히) */
const HEAD_BYTES = 512 * 1024;

function newFileId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `f-${crypto.randomUUID()}`;
  } catch {
    /* 예비 길로 */
  }
  return `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/* ── 누가 읽나 ──────────────────────────────────────────── */

export function readablePost(d: FakeDb, v: Viewer, postId: string | null): PostRow | null {
  const p = postId ? d.posts.find((x) => x.id === postId) : undefined;
  const t = p ? postTarget(d, p) : null;
  return p && t && isOk(can(v, "post.view", t)) ? p : null;
}

/** 이 사람이 이 파일을 읽을 수 있나 */
function canReadFile(d: FakeDb, v: Viewer, f: FileRow): boolean {
  if (f.state === "post") return readablePost(d, v, f.post_id) !== null;
  if (f.state === "temp" || f.state === "draft") return f.owner_id !== null && isOk(can(v, "file.own", { owner_id: f.owner_id }));
  // 꾸밈 그림(테마 바탕 등)은 홈을 보는 누구나(진짜는 공개 통 — D8 3-1 · CLAUDE.md 4장)
  if (f.state === "decor") return true;
  // 기억해 둔 로그 화자의 얼굴 = 그 게시판에 글을 쓸 수 있는 사람(로그 화자 표를 읽는 사람과 같음 — D7 9장 1번 · F14)
  if (f.state === "face") return canWriteBoard(d, v, f.board_id ?? null);
  // D-day 위젯에 넣은 사진 = 디데이를 볼 수 있는 사람(멤버부터 · "손님에게 디데이 보이기"를 켜면 누구나 — D8 15장 ② · F17)
  if (f.state === "dday") return isOk(can(v, "dday.view", { guest_dday: d.home_public.guest_dday }));
  return false;
}

/** 그 게시판을 보고 글을 쓸 수 있나 */
export function canWriteBoard(d: FakeDb, v: Viewer, boardId: string | null): boolean {
  const b = boardId ? d.boards.find((x) => x.id === boardId && x.t === "board" && x.deleted_at === null) : undefined;
  if (!b) return false;
  const bt = boardTarget(b);
  return isOk(can(v, "board.view", bt)) && isOk(can(v, "post.create", bt));
}

/** 앨범 글이 가리키는 사진 파일 */
export function albumFile(d: FakeDb, p: PostRow): FileRow | null {
  if (p.kind !== "album") return null;
  const img = toImageRef((p.data as { img?: unknown }).img);
  if (!img || !("file" in img)) return null;
  const f = d.files.find((x) => x.id === img.file);
  return f && f.state === "post" && f.post_id === p.id ? f : null;
}

/** 그림 가리키기 → 이 사람이 읽을 수 있는 파일(못 읽으면 null) */
export function readableFile(d: FakeDb, v: Viewer, ref: ImageRef): FileRow | null {
  if ("file" in ref) {
    const f = d.files.find((x) => x.id === ref.file);
    return f && canReadFile(d, v, f) ? f : null;
  }
  const p = readablePost(d, v, ref.album_post);
  return p ? albumFile(d, p) : null;
}

async function urlOf(f: FileRow): Promise<string | null> {
  if (f.pattern?.shape) return shapeSvg(f.pattern.shape, f.pattern.label, f.pattern.hue, f.w, f.h);
  if (f.pattern) return patternSvg(f.pattern.label, f.pattern.hue, f.w, f.h);
  return blobUrl(f.id);
}

/* ── 붙이기 규칙 (X1-15) — write.ts · draft.ts가 불러요 ────── */

/**
 * 글 · 쓰던 글에 넣으려는 그림이 붙일 수 있는 것인가.
 * - 올린 파일: 이미 **이 글**의 것이거나, **내가 올린 것** 가운데 아직 안 붙었거나 내 쓰던 글에 든 것
 * - 앨범 사진: 내가 읽을 수 있는 앨범 글
 * 하나라도 아니면 통째로 거절(남이 올린 사진의 번호를 끼워 넣는 길을 막아요 — D8 S17).
 */
export function checkRefs(d: FakeDb, v: Viewer, refs: ImageRef[], postId: string | null): Fail | null {
  for (const ref of refs) {
    if ("file" in ref) {
      const f = d.files.find((x) => x.id === ref.file);
      if (!f) return invalid("image");
      const ofThisPost = f.state === "post" && postId !== null && f.post_id === postId;
      const mineLoose = (f.state === "temp" || f.state === "draft") && v.id !== null && f.owner_id === v.id;
      if (!ofThisPost && !mineLoose) return invalid("image");
    } else {
      const p = readablePost(d, v, ref.album_post);
      if (!p || !albumFile(d, p)) return invalid("image");
    }
  }
  return null;
}

/**
 * 그림 칸에는 그림 파일만 · 영상 줄에는 영상 파일만(포스팅 본문 — 확정 2026-12-03).
 * 누구의 파일인지는 checkRefs가 따로 봐요. 영상은 앨범 글을 가리킬 수 없어요.
 */
export function checkMediaKinds(d: FakeDb, images: ImageRef[], videos: ImageRef[]): Fail | null {
  for (const r of images) {
    if (!("file" in r)) continue;
    const f = d.files.find((x) => x.id === r.file);
    if (f && !acceptableType(f.type)) return invalid("image");
  }
  for (const r of videos) {
    if (!("file" in r)) return invalid("video");
    const f = d.files.find((x) => x.id === r.file);
    if (!f || !VIDEO_TYPE_LIST.includes(f.type)) return invalid("video");
  }
  return null;
}

/** 글을 저장할 때: 내 떠도는 사진 · 쓰던 글의 사진을 그 글에 붙여요 */
export function attachToPost(db: FakeDb, ownerId: string | null, refs: ImageRef[], postId: string): void {
  for (const ref of refs) {
    if (!("file" in ref)) continue;
    const f = db.files.find((x) => x.id === ref.file);
    if (f && f.owner_id === ownerId && (f.state === "temp" || f.state === "draft")) Object.assign(f, { state: "post", post_id: postId, draft_id: null });
  }
}

/** 쓰던 글을 저장할 때: 들어간 사진은 "쓰던 글의 것"으로, 빠진 사진은 다시 떠도는 사진으로 */
export function attachToDraft(db: FakeDb, ownerId: string, refs: ImageRef[], draftId: string): void {
  const keep = new Set(refs.flatMap((r) => ("file" in r ? [r.file] : [])));
  for (const f of db.files) {
    if (f.owner_id !== ownerId) continue;
    if (keep.has(f.id) && f.state === "temp") Object.assign(f, { state: "draft", draft_id: draftId });
    else if (!keep.has(f.id) && f.state === "draft" && f.draft_id === draftId) Object.assign(f, { state: "temp", draft_id: null });
  }
}

/** 쓰던 글이 지워질 때 그 사진도(D8 3-2 · X1-15). 저장소의 내용은 뒤에서 지워요 */
export function dropDraftFiles(db: FakeDb, draftIds: string[]): void {
  const gone = db.files.filter((f) => f.state === "draft" && f.draft_id !== null && draftIds.includes(f.draft_id)).map((f) => f.id);
  if (!gone.length) return;
  db.files = db.files.filter((f) => !gone.includes(f.id));
  void deleteBlobs(gone);
}

/** 글이 진짜 지워질 때(영구 삭제) 그 사진 원본도(D8 3-4 · D7 J5) */
/** 게시판이 영구히 지워질 때: 그 게시판에 기억해 둔 화자 얼굴도(F14) · only = 잊은 화자의 얼굴만(2026-12-15) */
export function dropFaceFiles(db: FakeDb, boardId: string, only: string[] | null = null): void {
  const gone = db.files.filter((f) => f.state === "face" && f.board_id === boardId && (!only || only.includes(f.id))).map((f) => f.id);
  if (!gone.length) return;
  db.files = db.files.filter((f) => !gone.includes(f.id));
  void deleteBlobs(gone);
}

/** 게시판 꾸밈 그림(decor + board_id) 가운데 keep이 아닌 것을 지워요 — 꾸밈을 바꾸거나 게시판을 영구 삭제할 때 */
export function dropBoardDecor(db: FakeDb, boardId: string, keep: string | null = null): void {
  // 폴더 아이콘 그림(F16 · 아이콘 꾸미기)도 이 게시판의 꾸밈 그림이에요 — 지금 쓰는 아이콘은 남겨요
  const row = db.boards.find((b) => b.id === boardId);
  const icon = row?.icon && row.icon.type === "image" ? row.icon.file : null;
  const gone = db.files.filter((f) => f.state === "decor" && f.board_id === boardId && f.id !== keep && f.id !== icon).map((f) => f.id);
  if (!gone.length) return;
  db.files = db.files.filter((f) => !gone.includes(f.id));
  void deleteBlobs(gone);
}

/**
 * 파일 하나를 새 자리로 베껴요(F14 — 기억해 둔 얼굴 ↔ 세션의 얼굴). 진짜는 서버가 저장소 안에서 복사해요.
 * 새 파일 줄을 돌려주고(표에 넣는 것은 부르는 쪽), 사진 내용(IndexedDB)은 여기서 베껴요.
 */
export async function copyFile(src: FileRow, to: Pick<FileRow, "state" | "post_id" | "board_id" | "owner_id">): Promise<FileRow> {
  const id = newFileId();
  if (!src.pattern) {
    const blob = await getBlob(src.id);
    if (blob) await putBlob(id, blob);
  }
  return { ...src, id, draft_id: null, created_at: new Date().toISOString(), ...to };
}

export function dropPostFiles(db: FakeDb, postIds: string[]): void {
  const gone = db.files.filter((f) => f.state === "post" && f.post_id !== null && postIds.includes(f.post_id)).map((f) => f.id);
  if (!gone.length) return;
  db.files = db.files.filter((f) => !gone.includes(f.id));
  void deleteBlobs(gone);
}

/* ── 올리기 ─────────────────────────────────────────────── */

/**
 * kind = "font"이면 글꼴 파일(페어 글꼴 창 — FONT_TYPES · UPLOAD_MAX.fontBytes · F11) ·
 * "video"면 영상 파일(메신저 사진 · 동영상 칸 — VIDEO_MIMES · UPLOAD_MAX.videoBytes · 길이는 브라우저가 먼저 봄 · 진짜는 서버가 한 번 더) ·
 * "sfx"면 내 음원(클릭 효과음 — SFX_FILE · mp3 · ogg · 길이는 브라우저가 먼저 봄 · F20). 없으면 사진
 */
export type UploadInput = { name: unknown; type: unknown; bytes: unknown; kind?: "image" | "font" | "video" | "sfx" };

const FONT_TYPE_LIST: readonly string[] = ["font/woff2", "font/ttf"] satisfies FontMime[];
const VIDEO_TYPE_LIST: readonly string[] = VIDEO_MIMES;
const SFX_TYPE_LIST: readonly string[] = SFX_MIMES;

/** ① 올릴 자리 받기 — 형식 · 크기를 먼저 봐요(서버가 한 번 더 — ③) */
export async function upload_begin(input: UploadInput): Promise<Result<UploadTicket>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!isOk(can(v, "file.upload"))) return FORBIDDEN;
  const font = input.kind === "font";
  const video = input.kind === "video";
  const sfx = input.kind === "sfx";
  const okType = (t: string) => (font ? FONT_TYPE_LIST.includes(t) : video ? VIDEO_TYPE_LIST.includes(t) : sfx ? SFX_TYPE_LIST.includes(t) : acceptableType(t));
  if (typeof input.type !== "string" || !okType(input.type)) return invalid("type");
  if (typeof input.bytes !== "number" || !Number.isInteger(input.bytes) || input.bytes <= 0) return invalid("bytes");
  if (input.bytes > (font ? UPLOAD_MAX.fontBytes : video ? UPLOAD_MAX.videoBytes : sfx ? SFX_FILE.maxBytes : UPLOAD_MAX.imageBytes)) return { ok: false, error: "blocked", reason: "too_big" };
  const name = typeof input.name === "string" ? input.name.slice(0, FILE_READ_LIMITS.photoName) : "사진";
  const id = newFileId();
  mutate((db) => {
    db.files.push({ id, owner_id: v.id, state: "uploading", post_id: null, draft_id: null, type: input.type as string, bytes: input.bytes as number, w: 0, h: 0, name, created_at: new Date().toISOString() });
  });
  return { ok: true, data: { upload_id: id, put_url: `${PUT_PREFIX}${id}` } };
}

/** 올리기 주소의 주인 · 상태 확인(남의 주소로 덮어쓰지 못하게 — D8 S8) */
function ticketRow(d: FakeDb, v: Viewer, id: string): FileRow | null {
  const f = d.files.find((x) => x.id === id);
  return f && f.state === "uploading" && v.id !== null && f.owner_id === v.id ? f : null;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * ② 저장소에 바로 올리기(가짜: IndexedDB). 진짜는 브라우저가 올리기 주소로 보내고 보낸 양으로 진행률을 그려요.
 * 크기는 ①에서 알린 크기와 같아야 해요(올리기 주소가 크기에 묶여 있음 — X1-74).
 */
export async function put_file(putUrl: string, file: Blob, onProgress?: (ratio: number) => void): Promise<Result<{ done: true }>> {
  if (typeof putUrl !== "string" || !putUrl.startsWith(PUT_PREFIX)) return NOT_FOUND;
  const id = putUrl.slice(PUT_PREFIX.length);
  const d = getDb();
  const f = ticketRow(d, currentViewer(d), id);
  if (!f) return NOT_FOUND;
  if (!(file instanceof Blob) || file.size !== f.bytes) return invalid("bytes");
  for (let i = 1; i <= FAKE_UPLOAD.steps; i++) {
    await wait(FAKE_UPLOAD.stepMs);
    onProgress?.(i / FAKE_UPLOAD.steps);
  }
  await putBlob(id, file);
  return { ok: true, data: { done: true } };
}

/** ③ 서버가 진짜 내용을 확인하고 제자리로 — 확인 못 한 파일은 못 가요(D8 3-2 4번) */
export async function upload_finish(uploadId: string): Promise<Result<UploadDone>> {
  const d = getDb();
  const v = currentViewer(d);
  const f = typeof uploadId === "string" ? ticketRow(d, v, uploadId) : null;
  if (!f) return NOT_FOUND;
  const blob = await getBlob(f.id);
  const fail = (field: string): Fail => {
    mutate((db) => {
      db.files = db.files.filter((x) => x.id !== f.id);
    });
    void deleteBlobs([f.id]);
    return invalid(field);
  };
  if (!blob || blob.size !== f.bytes) return fail("bytes");
  let head: Uint8Array;
  try {
    head = new Uint8Array(await blob.slice(0, HEAD_BYTES).arrayBuffer());
  } catch {
    return fail("type");
  }
  if (FONT_TYPE_LIST.includes(f.type)) {
    // 글꼴 파일: 내용이 이름표와 같은 글꼴 형식이어야 해요(그림 · 다른 파일을 글꼴 이름표로 올리면 거절)
    if (fontInfo(head) !== f.type) return fail("type");
    mutate((db) => {
      const row = db.files.find((x) => x.id === f.id);
      if (row) Object.assign(row, { state: "temp" });
    });
    return { ok: true, data: { ref: { file: f.id }, w: 0, h: 0, type: f.type, bytes: f.bytes } };
  }
  if (SFX_TYPE_LIST.includes(f.type)) {
    // 소리 파일: 내용이 이름표와 같은 소리 형식이어야 해요(그림 · 다른 파일을 소리 이름표로 올리면 거절)
    if (sfxInfo(head) !== f.type) return fail("type");
    mutate((db) => {
      const row = db.files.find((x) => x.id === f.id);
      if (row) Object.assign(row, { state: "temp" });
    });
    return { ok: true, data: { ref: { file: f.id }, w: 0, h: 0, type: f.type, bytes: f.bytes } };
  }
  if (VIDEO_TYPE_LIST.includes(f.type)) {
    // 영상 파일: 내용이 이름표와 같은 영상 형식이어야 해요(진짜 서버는 길이 · 찍은 곳 정보도 봐요 — D8 3-2 · 실험 17)
    if (videoInfo(head) !== f.type) return fail("type");
    mutate((db) => {
      const row = db.files.find((x) => x.id === f.id);
      if (row) Object.assign(row, { state: "temp" });
    });
    return { ok: true, data: { ref: { file: f.id }, w: 0, h: 0, type: f.type, bytes: f.bytes } };
  }
  const info = imageInfo(head);
  // 이름표만 바꾼 파일 · 그림이 아닌 파일 · 이름표와 내용이 다른 파일은 거절(D8 S7)
  if (!info || info.type !== f.type) return fail("type");
  mutate((db) => {
    const row = db.files.find((x) => x.id === f.id);
    if (row) Object.assign(row, { state: "temp", w: info.width, h: info.height });
  });
  return { ok: true, data: { ref: { file: f.id }, w: info.width, h: info.height, type: info.type, bytes: f.bytes } };
}

/** 올리다 그만둔 것(취소 · 실패) — 내 올리기 줄만 지워요 */
export async function upload_cancel(uploadId: string): Promise<Result<{ done: true }>> {
  const d = getDb();
  const f = typeof uploadId === "string" ? ticketRow(d, currentViewer(d), uploadId) : null;
  if (!f) return NOT_FOUND;
  mutate((db) => {
    db.files = db.files.filter((x) => x.id !== f.id);
  });
  void deleteBlobs([f.id]);
  return { ok: true, data: { done: true } };
}

/* ── 보기 ───────────────────────────────────────────────── */

/** 그림 한 장의 보기 주소 — 못 읽으면 없는 것처럼(그 칸은 빈칸 — D4 3-11) */
export async function file_url(raw: unknown): Promise<Result<ImageUrl>> {
  const ref = toImageRef(raw);
  if (!ref) return NOT_FOUND;
  const d = getDb();
  const f = readableFile(d, currentViewer(d), ref);
  if (!f) return NOT_FOUND;
  const url = await urlOf(f);
  return url ? { ok: true, data: { url, w: f.w, h: f.h, name: f.name, ...((VIDEO_MIMES as readonly string[]).includes(f.type) ? { video: true as const } : {}) } } : NOT_FOUND;
}

/** 원본 받기(D4 4-2 [원본 내려받기] · 페어 [원본 한 번에 받기]) — 진짜는 SIGNED_URL_TTL의 내려받기 값만큼 사는 주소 */
export async function file_original(raw: unknown): Promise<Result<ImageUrl>> {
  return file_url(raw);
}

/* ── 앨범에서 고르기 ────────────────────────────────────── */

export type AlbumPickInput = { page?: number; device?: "pc" | "mobile" };

/** 내가 읽을 수 있는 앨범 사진만(잠긴 글 · 남의 비공개 사진은 안 나와요) — 새것부터 */
export async function list_album_photos(input: AlbumPickInput = {}): Promise<Result<AlbumPhotoPage>> {
  const d = getDb();
  const v = currentViewer(d);
  const per = input.device === "mobile" ? ALBUM_PICK_PER.mobile : ALBUM_PICK_PER.pc;
  const items: { p: PostRow; f: FileRow; reach: Reach }[] = [];
  for (const b of d.boards) {
    if (b.t !== "board" || b.kind !== "album" || b.deleted_at !== null || !isOk(can(v, "board.view", boardTarget(b)))) continue;
    for (const p of d.posts) {
      if (p.board_id !== b.id || p.deleted_at !== null) continue;
      if (!readablePost(d, v, p.id)) continue;
      const f = albumFile(d, p);
      if (f) items.push({ p, f, reach: reachOf(b.view, p.vis) });
    }
  }
  items.sort((a, z) => (a.p.created_at < z.p.created_at ? 1 : a.p.created_at > z.p.created_at ? -1 : 0));
  const pages = Math.max(1, Math.ceil(items.length / per));
  const page = Math.min(Math.max(1, Math.floor(Number(input.page) || 1)), pages);
  const slice = items.slice((page - 1) * per, page * per);
  const rows: AlbumPhoto[] = [];
  for (const x of slice) {
    const url = await urlOf(x.f);
    if (url) rows.push({ post_id: x.p.id, title: x.p.title, reach: x.reach, w: x.f.w, h: x.f.h, url, created_at: x.p.created_at });
  }
  return { ok: true, data: structuredClone({ rows, page, pages, total: items.length }) };
}

/** 파일 몇 개를 지워요(메모 낱장을 영구 삭제할 때 그 낱장의 사진 — F9). 글에 붙은 사진만 */
export function dropFiles(db: FakeDb, fileIds: string[]): void {
  const gone = db.files.filter((f) => f.state === "post" && fileIds.includes(f.id)).map((f) => f.id);
  if (!gone.length) return;
  db.files = db.files.filter((f) => !gone.includes(f.id));
  void deleteBlobs(gone);
}
