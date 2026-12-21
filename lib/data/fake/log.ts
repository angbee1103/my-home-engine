/**
 * 가짜 문 — TRPG 백업 로그(F14 · D4 4-7 · D3 5-4 · D8 7-5 · D7 E14 · G8 · G9).
 *
 * 누가:
 * - get_log(로그 보기) = 그 세션을 읽을 수 있는 사람(글과 같은 규칙 — 비밀번호 세션은 풀어야 · 못 읽으면 줄 0 · 화자 0).
 *   화자는 **그 로그에 나오는 사람만** 붙여 줘요(D7 9장 1번 — 화자 표를 통째로 주지 않음).
 *   줄은 **묶음으로 나눠** 줘요(24 문서 8장 ⑤ · 백엔드 B9): 처음에는 머리 + 앞쪽 묶음만, 나머지는 get_log_parts(같은 사람 · 판이 같을 때만).
 * - log_speakers_known(기억해 둔 화자) = 그 게시판에 글을 쓸 수 있는 사람만(D7 G9).
 * - log_import_begin · part · finish(가져오기 · 로그 편집) = **그 세션을 쓴 사람만**(post.edit — 주인 · 공동 작성자도 남의 세션은 못 함 · D7 E14).
 *
 * 가져오기(D8 7-5): 파일은 브라우저가 글자로만 읽고 **읽어 낸 줄만** 보내요. 큰 로그는 begin → part(여러 번) → finish로 나눠 보내고,
 * 문이 줄마다 다시 봐요(checkLine). finish 전에는 아무것도 안 바뀌어요(중간에 끊겨도 옛 로그 그대로) · finish에서 통째로 바꿔요.
 * 차례 · 세션 · 쓴 사람은 문이 정해요(화면이 보낸 차례는 안 믿음).
 *
 * 얼굴 그림: 이 세션의 것 · 내가 올린 떠도는 것 · 이 게시판에 기억해 둔 얼굴(face)만(X1-15). 기억해 둔 얼굴을 쓰면 세션 쪽으로 한 벌 베끼고,
 * "다음 로그에도 기억"을 켠 화자의 얼굴은 게시판 쪽으로 한 벌 베껴요(세션을 지워도 기억은 남게 · 기억을 바꿔도 지난 로그는 그대로).
 */

import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { IMG_TYPES, LOG_CHUNK, LOG_LIMITS } from "@/lib/config/limits";
import { EMPTY_PACK, firstKeys, headBytes, headOf, isPartKey, packLog, type LogPack } from "@/lib/log/parts";
import type { ImageRef } from "@/lib/media/refs";
import { checkLine, pickType, readLine, readSpeaker, readType, readView, type LogLine, type LogSpeaker, type LogType, type LogView } from "../log";
import { checkFinishInput, type LogFinishInput } from "../logFinish";
import { readSession } from "../trpg";
import type { Fail, FakeDb, FileRow, LogDetail, LogParts, PostRow, Result } from "../types";
import { canWriteBoard, copyFile, dropFaceFiles } from "./files";
import { FORBIDDEN, NOT_FOUND } from "./read";
import { getDb, mutate } from "./store";
import { boardTarget, currentViewer, postTarget } from "./targets";

const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const done = <T>(data: T): Result<T> => ({ ok: true, data });
const IMAGE_TYPES: readonly string[] = IMG_TYPES;

function newId(prefix: string): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `${prefix}-${crypto.randomUUID()}`;
  } catch {
    /* 예비 길로 */
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 세션 하나를 읽을 수 있나 — get_post와 같은 답(없음 · 권한 없음 · 비밀번호) */
function readableSession(d: FakeDb, v: Viewer, postId: unknown): { p: PostRow } | Fail {
  const p = typeof postId === "string" ? d.posts.find((x) => x.id === postId) : undefined;
  const t = p ? postTarget(d, p) : null;
  if (!p || !t || p.kind !== "session") return NOT_FOUND;
  const a = can(v, "post.view", t);
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "hidden") return FORBIDDEN;
  if (a.result === "blocked") return a.reason === "password" ? { ok: false, error: "locked" } : FORBIDDEN;
  return { p };
}

/** 그 세션을 고칠 수 있나(쓴 사람만) — 못 읽으면 없는 것처럼 */
function editableSession(d: FakeDb, v: Viewer, postId: unknown): { p: PostRow } | Fail {
  const r = readableSession(d, v, postId);
  if ("ok" in r) return r.error === "locked" ? NOT_FOUND : r;
  const t = postTarget(d, r.p)!;
  const a = can(v, "post.edit", t);
  if (!isOk(a)) return a.result === "blocked" ? { ok: false, error: "blocked", reason: a.reason } : FORBIDDEN;
  return r;
}

const rowsOf = (d: FakeDb, postId: string) => d.log_lines.filter((l) => l.post_id === postId).sort((a, b) => a.ord - b.ord);

/* ── 읽기 ───────────────────────────────────────────────── */

/** 지금 저장된 로그를 묶음으로(서버는 가져올 때 묶어서 저장 · 가짜 문은 줄로 두고 같은 계산으로 그때그때 묶어요) */
function packOf(d: FakeDb, p: PostRow): LogPack {
  const s = readSession(p.data);
  return s.has_log ? packLog(rowsOf(d, p.id).map((l, i) => readLine(l, i))) : EMPTY_PACK;
}

/**
 * 로그 보기 — 머리(목차 · 묶음 목록 · 판) · 나오는 화자 · 처음 모습 + **처음 받을 묶음의 줄만**(24 문서 8장 ⑤ · D10-B9).
 * 짧은 로그는 처음에 다 와요. 나머지는 get_log_parts로.
 */
export async function get_log(postId: string): Promise<Result<LogDetail>> {
  const d = getDb();
  const v = currentViewer(d);
  const r = readableSession(d, v, postId);
  if ("ok" in r) return r;
  const s = readSession(r.p.data);
  const view = readView(s.log_view);
  const pack = packOf(d, r.p);
  const parts = pack.chunks.map(headOf);
  const keys = firstKeys(parts, view.chat, headBytes(parts, pack.toc, pack.names));
  const lines = pack.chunks.filter((c) => keys.includes(c.key)).flatMap((c) => c.lines).sort((a, b) => a.ord - b.ord);
  const names = new Set(pack.names);
  const speakers = d.log_speakers
    .filter((x) => x.post_id === r.p.id && names.has(x.name))
    .map((x) => readSpeaker(x))
    .filter((x): x is LogSpeaker => x !== null);
  return done({ lines, speakers, view, from: s.log_from ?? null, rev: pack.rev, total: pack.total, parts, toc: pack.toc, loaded: keys });
}

/**
 * 묶음 나눠 받기(D10-B9) — get_log과 같은 사람 · 같은 답(없음 · 권한 없음 · 비밀번호).
 * 판(rev)이 다르면(그 사이 로그를 다시 가져옴) "막힘 · stale" — 화면은 처음부터 다시 불러와요. 한 번에 LOG_CHUNK.perCall개까지.
 */
export async function get_log_parts(postId: string, rev: unknown, keys: unknown): Promise<Result<LogParts>> {
  const d = getDb();
  const v = currentViewer(d);
  const r = readableSession(d, v, postId);
  if ("ok" in r) return r;
  if (!Array.isArray(keys) || keys.length === 0 || keys.length > LOG_CHUNK.perCall || !keys.every(isPartKey) || new Set(keys).size !== keys.length) return invalid("keys");
  const pack = packOf(d, r.p);
  if (typeof rev !== "string" || rev !== pack.rev) return { ok: false, error: "blocked", reason: "stale" };
  const out: LogParts["parts"] = [];
  for (const k of keys as string[]) {
    const c = pack.chunks.find((x) => x.key === k);
    if (!c) return invalid("keys");
    out.push({ key: k, lines: c.lines });
  }
  return done({ parts: out });
}

/** 기억해 둔 화자(다음 가져오기의 처음 값) — 그 게시판에 쓸 수 있는 사람만 */
export async function log_speakers_known(boardId: string): Promise<Result<LogSpeaker[]>> {
  const d = getDb();
  const v = currentViewer(d);
  const b = d.boards.find((x) => x.id === boardId && x.t === "board" && x.deleted_at === null);
  if (!b || b.kind !== "session" || !isOk(can(v, "board.view", boardTarget(b)))) return NOT_FOUND;
  if (!canWriteBoard(d, v, b.id)) return FORBIDDEN;
  return done(
    d.log_speakers
      .filter((x) => x.board_id === b.id && x.post_id === null)
      .map((x) => readSpeaker(x))
      .filter((x): x is LogSpeaker => x !== null),
  );
}

/** 내가 이 게시판에 기억해 둔 글 모양(다음 가져오기의 처음 값) — **본인 것만**(주인도 남의 것은 못 봐요) · 없으면 null */
export async function log_style_mine(boardId: string): Promise<Result<LogType | null>> {
  const d = getDb();
  const v = currentViewer(d);
  const b = d.boards.find((x) => x.id === boardId && x.t === "board" && x.deleted_at === null);
  if (!b || b.kind !== "session" || !isOk(can(v, "board.view", boardTarget(b)))) return NOT_FOUND;
  if (v.id === null || !canWriteBoard(d, v, b.id)) return FORBIDDEN;
  const row = d.log_styles.find((x) => x.owner_id === v.id && x.board_id === b.id);
  return done(row ? readType(row.type) : null);
}

/* ── 가져오기 · 고치기 ──────────────────────────────────── */

type Pending = { owner: string; postId: string; total: number; lines: Omit<LogLine, "ord">[]; at: number };
/** 보내는 중인 가져오기(서버에서는 잠깐 쓰는 표 · 짧은 시간 뒤 지움) — 메모리에만 */
const pending = new Map<string, Pending>();
const PENDING_TTL = 30 * 60 * 1000;

function sweep(now: number) {
  for (const [k, p] of pending) if (now - p.at > PENDING_TTL) pending.delete(k);
}

/** ① 시작 — 몇 줄을 보낼지 알려요 */
export async function log_import_begin(postId: string, input: { total?: unknown }): Promise<Result<{ token: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const r = editableSession(d, v, postId);
  if ("ok" in r) return r;
  const total = input?.total;
  if (typeof total !== "number" || !Number.isInteger(total) || total < 0 || total > LOG_LIMITS.lines) return invalid("total");
  const now = Date.now();
  sweep(now);
  const token = newId("log");
  pending.set(token, { owner: v.id!, postId: r.p.id, total, lines: [], at: now });
  return done({ token });
}

/** ② 줄 보내기(여러 번) — 줄마다 다시 봐요 */
export async function log_import_part(token: string, lines: unknown): Promise<Result<{ got: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  const p = typeof token === "string" ? pending.get(token) : undefined;
  if (!p || p.owner !== v.id) return NOT_FOUND; // 남의 가져오기에는 못 끼어요
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > LOG_LIMITS.part) return invalid("lines");
  if (p.lines.length + lines.length > p.total) return invalid("lines");
  const ok: Omit<LogLine, "ord">[] = [];
  for (const raw of lines) {
    const c = checkLine(raw);
    if (!c.ok) return invalid(c.field);
    ok.push(c.value);
  }
  p.lines.push(...ok);
  p.at = Date.now();
  return done({ got: p.lines.length });
}

export type { LogFinishInput } from "../logFinish";

/** 얼굴 그림 하나가 붙일 수 있는 것인가 — 이 세션의 것 · 내가 올린 떠도는 것 · 이 게시판에 기억해 둔 얼굴 */
function faceSource(d: FakeDb, v: Viewer, ref: ImageRef, postId: string, boardId: string): FileRow | "mine" | "post" | null {
  if (!("file" in ref)) return null;
  const f = d.files.find((x) => x.id === ref.file);
  if (!f || !IMAGE_TYPES.includes(f.type)) return null;
  if (f.state === "post" && f.post_id === postId) return "post";
  if ((f.state === "temp" || f.state === "draft") && v.id !== null && f.owner_id === v.id) return "mine";
  if (f.state === "face" && f.board_id === boardId && canWriteBoard(d, v, boardId)) return f;
  return null;
}

/** ③ 끝내기 — 화자 · 처음 모습 · (고르면) 날짜별 플레이 시간을 같이 받고 통째로 바꿔요 */
export async function log_import_finish(token: string, input: LogFinishInput): Promise<Result<{ count: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  const pend = typeof token === "string" ? pending.get(token) : undefined;
  if (!pend || pend.owner !== v.id) return NOT_FOUND;
  // 보내는 사이에 권한이 바뀌었을 수 있어서 다시 봐요
  const r = editableSession(d, v, pend.postId);
  if ("ok" in r) {
    pending.delete(token);
    return r;
  }
  if (pend.lines.length !== pend.total) return invalid("lines");
  const p = r.p;

  const chk = checkFinishInput(input, readSession(p.data));
  if (!chk.ok) return invalid(chk.field);
  const { speakers, remember, forget, view: viewValue, from, dates, style } = chk.value;
  const view = { value: viewValue };

  // 게시판의 기억을 지우는 것은 그 기억을 볼 수 있는 사람만(G9)
  if (forget.length && !canWriteBoard(d, v, p.board_id)) return FORBIDDEN;
  // 얼굴 — 하나라도 붙일 수 없으면 통째로 거절(X1-15)
  const sources = new Map<string, FileRow | "mine" | "post">();
  for (const s of speakers) {
    if (!s.face) continue;
    const src = faceSource(d, v, s.face.img, p.id, p.board_id);
    if (!src) return invalid("face");
    sources.set(s.name, src);
  }

  // 사진 내용 베끼기는 표를 바꾸기 전에(IndexedDB가 기다려야 해서)
  const newFiles: FileRow[] = [];
  const faceOf = new Map<string, ImageRef>();
  for (const s of speakers) {
    const src = sources.get(s.name);
    if (!src || !s.face) continue;
    if (src === "post" || src === "mine") faceOf.set(s.name, s.face.img);
    else {
      const copy = await copyFile(src, { state: "post", post_id: p.id, board_id: null, owner_id: v.id });
      newFiles.push(copy);
      faceOf.set(s.name, { file: copy.id });
    }
  }
  const rememberFaces = new Map<string, ImageRef>();
  for (const s of speakers) {
    if (!remember.has(s.name) || !s.face) continue;
    const src = sources.get(s.name);
    if (src && src !== "post" && src !== "mine") {
      rememberFaces.set(s.name, s.face.img); // 이미 기억해 둔 그 얼굴 그대로
      continue;
    }
    const file = d.files.find((x) => x.id === ("file" in s.face!.img ? s.face!.img.file : ""));
    if (!file) continue;
    const copy = await copyFile(file, { state: "face", post_id: null, board_id: p.board_id, owner_id: v.id });
    newFiles.push(copy);
    rememberFaces.set(s.name, { file: copy.id });
  }

  pending.delete(token);
  const lines = pend.lines;
  const now = new Date().toISOString();
  mutate((db) => {
    const row = db.posts.find((x) => x.id === p.id);
    if (!row) return;
    db.files.push(...newFiles);
    // 내가 올린 떠도는 얼굴은 이 세션에 붙여요
    for (const s of speakers) {
      const ref = faceOf.get(s.name);
      const f = ref && "file" in ref ? db.files.find((x) => x.id === ref.file) : undefined;
      if (f && f.owner_id === v.id && (f.state === "temp" || f.state === "draft")) Object.assign(f, { state: "post", post_id: p.id, draft_id: null });
    }
    db.log_lines = db.log_lines.filter((l) => l.post_id !== p.id);
    db.log_lines.push(...lines.map((l, i) => ({ ...l, ord: i, post_id: p.id })));
    db.log_speakers = db.log_speakers.filter((x) => x.post_id !== p.id);
    for (const s of speakers) {
      const ref = faceOf.get(s.name);
      db.log_speakers.push({ id: newId("sp"), board_id: p.board_id, post_id: p.id, name: s.name, role: s.role, color: s.color, face: ref && s.face ? { img: ref, crop: s.face.crop } : null, updated_at: now });
      if (!remember.has(s.name)) continue;
      const old = db.log_speakers.find((x) => x.board_id === p.board_id && x.post_id === null && x.name === s.name);
      const rf = rememberFaces.get(s.name);
      const face = rf && s.face ? { img: rf, crop: s.face.crop } : null;
      if (old) Object.assign(old, { role: s.role, color: s.color, face, updated_at: now });
      else db.log_speakers.push({ id: newId("sp"), board_id: p.board_id, post_id: null, name: s.name, role: s.role, color: s.color, face, updated_at: now });
    }
    if (forget.length) {
      const off = db.log_speakers.filter((x) => x.board_id === p.board_id && x.post_id === null && forget.includes(x.name));
      db.log_speakers = db.log_speakers.filter((x) => !off.includes(x));
      const fileOf = (x: { face: LogSpeaker["face"] }) => (x.face && "file" in x.face.img ? x.face.img.file : null);
      const still = new Set(db.log_speakers.filter((x) => x.board_id === p.board_id && x.post_id === null).map(fileOf));
      dropFaceFiles(db, p.board_id, off.map(fileOf).filter((id): id is string => id !== null && !still.has(id)));
    }
    if (style === true) {
      const type = pickType(view.value);
      const old = db.log_styles.find((x) => x.owner_id === v.id && x.board_id === p.board_id);
      if (old) Object.assign(old, { type, updated_at: now });
      else db.log_styles.push({ owner_id: v.id!, board_id: p.board_id, type, updated_at: now });
    } else if (style === false) db.log_styles = db.log_styles.filter((x) => !(x.owner_id === v.id && x.board_id === p.board_id));
    const sd = readSession(row.data);
    const data = { ...sd, has_log: lines.length > 0, log_view: view.value satisfies LogView, ...(from ? { log_from: from } : {}), ...(dates ? { dates } : {}) };
    Object.assign(row, { data, updated_at: now });
  });
  return done({ count: lines.length });
}
