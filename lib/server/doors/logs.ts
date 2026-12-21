import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { IMG_TYPES, LOG_CHUNK, LOG_LIMITS } from "@/lib/config/limits";
import { checkLine, pickType, readLine, readSpeaker, readType, readView, type LogLine, type LogSpeaker, type LogType } from "@/lib/data/log";
import { checkFinishInput } from "@/lib/data/logFinish";
import { boardTarget, postTargetOf } from "@/lib/data/readCore";
import { readSession } from "@/lib/data/trpg";
import type { BoardRow, Fail, LogDetail, LogParts, PostRow } from "@/lib/data/types";
import type { ImageRef } from "@/lib/media/refs";
import { firstKeys, headBytes, isPartKey, packLog, partKey, type LogPart, type LogToc } from "@/lib/log/parts";
import { namesOf, toBoard, toPost } from "../boardRows";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid, type DoorCtx } from "../door";
import { allKeys, fileKey, type FileState, type Variant } from "../files/keys";
import { attachToPost, removeFiles } from "../files/refs";
import { isIdLike, newId } from "../ids";
import { objOf } from "../postInput";
import { postWithTarget } from "../posts";

/**
 * TRPG 백업 로그(25 문서 6장 B9 · F14 · D4 4-7 · D3 5-4 · D8 7-5 · D7 E14 · G8 · G9 · G13 · G20) — 가짜 문(lib/data/fake/log.ts)과 같은 답.
 *
 * 저장(24 문서 8장 ⑤ · D10-B9): 로그는 줄마다가 아니라 **묶음**(app.log_chunks — 메인 · 잡담 따로 · LOG_CHUNK.lines 안팎)과
 * **머리**(app.log_heads — 목차 · 나오는 화자 이름 · 판 · 줄 수)로. 묶음 계산은 가짜 문과 같은 함수(lib/log/parts.ts packLog).
 *
 * 누가:
 * - get_log · get_log_parts = 그 세션을 읽을 수 있는 사람(글과 같은 규칙 — 없음 · 권한 없음 · 비밀번호). "그 사람으로 내려가서" 읽어요 —
 *   DB의 읽기 규칙(0008 read_log_heads · read_log_chunks)이 못 읽는 세션의 줄을 처음부터 안 줘요(D7 G8).
 *   화자는 **그 로그에 나오는 사람만**(D7 9장 1번 — 머리의 이름 목록으로 거름). 처음에는 앞쪽 묶음만(firstKeys) · 나머지는 get_log_parts.
 * - log_speakers_known = 그 게시판에 글을 쓸 수 있는 사람만(D7 G9 — 규칙 read_log_speakers도 같은 답).
 * - log_style_mine = 본인 것만(주인도 남의 것은 못 봐요 — G20).
 * - log_import_begin · part · finish = **그 세션을 쓴 사람만**(post.edit — 주인 · 공동 작성자도 남의 세션은 못 함 · D7 E14).
 *   보내는 중인 것은 app.log_imports · log_import_parts(서버만 — 표시 글자는 지문으로만). finish 전에는 로그가 그대로예요 · finish에서 통째로.
 *   차례 · 세션 · 쓴 사람은 문이 정해요(화면이 보낸 차례는 안 믿음).
 * 얼굴 그림: 이 세션의 것 · 내가 올린 떠도는 것 · 이 게시판에 기억해 둔 얼굴(face)만(X1-15). 기억해 둔 얼굴을 쓰면 세션 쪽으로 한 벌 베끼고,
 * 기억을 끄면(forget) 게시판의 기억과 그 얼굴 파일을 지워요. "다음 로그에도 기억"을 켠 화자의 얼굴은 게시판 쪽으로 한 벌 베껴요(세션을 지워도 기억은 남게 · 기억을 바꿔도 지난 로그는 그대로).
 */

type Raw = Record<string, unknown>;
type Lock = "none" | "share" | "update";
const done = <T>(data: T) => ({ ok: true as const, data });
const IMAGE_TYPES: readonly string[] = IMG_TYPES;
const LOCKED: Fail = { ok: false, error: "locked" };
const STALE: Fail = { ok: false, error: "blocked", reason: "stale" };
/** 보내는 중인 가져오기 표시의 지문(통과표 · 로그인 표시와 같은 모양 — 글자 그대로는 어디에도 안 남겨요) */
const importHash = (token: string) => createHash("sha256").update(`v2l\n${token}`).digest("base64url");
const TOKEN = /^[A-Za-z0-9_-]{20,100}$/;

/* ── 세션을 읽을 수 있나 · 고칠 수 있나 ─────────────────── */

type Found = { p: PostRow; b: BoardRow };

/** (읽기 문 — 내려가서) 그 세션을 읽을 수 있나: 없음 · 권한 없음 · 비밀번호(가짜 문 readableSession과 같은 답) */
async function readableSession(tx: Tx, v: Viewer, id: unknown): Promise<Found | Fail> {
  if (!isIdLike(id)) return NOT_FOUND;
  const [r] = (await tx`select p.*, p.id = any(app.passed_posts()) as passed from app.posts p where p.id = ${id}`) as unknown as Raw[];
  if (!r) {
    // 읽기 규칙이 안 내준 세션: 정해진 칸만 보고 없음 / 권한 없음 / 비밀번호를 가려요(줄 · 화자는 하나도 안 보냄)
    const [g] = (await tx`select * from app.post_gate(${id})`) as unknown as Raw[];
    if (!g || g.kind !== "session") return NOT_FOUND;
    const board = toBoard({ id: g.board_id, t: g.board_t, kind: g.board_kind, name: "", in_menu: false, on_desk: false, ord: 0, view: g.board_view, write: g.board_write, comments: g.board_comments, show_pw: g.board_show_pw, show_member: g.board_show_member, per_pc: 1, per_mob: 1, new_tab: false, deleted_at: g.board_deleted ? new Date(0) : null });
    const p = toPost({ id: g.id, board_id: g.board_id, kind: g.kind, author_id: null, title: "", vis: g.vis, created_at: g.created_at ?? new Date(0), deleted_at: g.deleted ? new Date(0) : null });
    const a = can(v, "post.view", postTargetOf(p, board, false, false));
    if (a.result === "notfound" || a.result === "ok") return NOT_FOUND;
    if (a.result === "blocked" && a.reason === "password") return LOCKED;
    return FORBIDDEN;
  }
  if (r.kind !== "session") return NOT_FOUND;
  const [b] = (await tx`select * from app.boards where id = ${r.board_id as string}`) as unknown as Raw[];
  if (!b) return NOT_FOUND;
  const p = toPost(r);
  const owner = p.author_id ? (await namesOf(tx, [p.author_id])).get(p.author_id)?.owner === true : false;
  const board = toBoard(b);
  const a = can(v, "post.view", postTargetOf(p, board, owner, r.passed === true));
  if (!isOk(a)) return NOT_FOUND; // 규칙과 can()이 다르게 답하면 좁은 쪽으로
  return { p, b: board };
}

/** (쓰기 문 — 서버 그대로) 그 세션을 고칠 수 있나(쓴 사람만) — 못 읽으면 없는 것처럼(가짜 문 editableSession) */
async function editableSession(tx: Tx, v: Viewer, id: unknown, lock: Lock): Promise<Found | Fail> {
  const x = await postWithTarget(tx, id, lock);
  if (!x || x.p.kind !== "session") return NOT_FOUND;
  const a = can(v, "post.view", x.t);
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "hidden") return FORBIDDEN;
  if (a.result === "blocked") return a.reason === "password" ? NOT_FOUND : FORBIDDEN;
  const e = can(v, "post.edit", x.t);
  if (!isOk(e)) return e.result === "blocked" ? { ok: false, error: "blocked", reason: e.reason } : FORBIDDEN;
  return { p: x.p, b: x.b };
}

/* ── 읽기 ───────────────────────────────────────────────── */

type Head = { rev: string; total: number; names: string[]; toc: LogToc[] };

async function headOf(tx: Tx, postId: string): Promise<Head | null> {
  const [h] = (await tx`select rev, total, names, toc from app.log_heads where post_id = ${postId}`) as unknown as Raw[];
  if (!h) return null;
  return { rev: h.rev as string, total: h.total as number, names: (h.names as string[]) ?? [], toc: (h.toc as LogToc[]) ?? [] };
}

/** 묶음 목록(줄 없이 — 가벼운 칸만 · 차례는 가짜 문과 같게: 메인 → 잡담 · 번호 차례) */
async function partsOf(tx: Tx, postId: string): Promise<LogPart[]> {
  const rows = (await tx`
    select tab, no, first_ord, last_ord, n, bytes from app.log_chunks where post_id = ${postId} order by tab = 'chat', no`) as unknown as Raw[];
  return rows.map((r) => ({ key: partKey(r.tab as LogPart["tab"], r.no as number), tab: r.tab as LogPart["tab"], no: r.no as number, first: r.first_ord as number, last: r.last_ord as number, n: r.n as number, bytes: r.bytes as number }));
}

/** 묶음의 줄(받을 묶음만 · 요청한 차례대로) */
async function chunkLines(tx: Tx, postId: string, keys: readonly string[]): Promise<Map<string, LogLine[]>> {
  if (!keys.length) return new Map();
  const rows = (await tx`
    select tab, no, lines from app.log_chunks where post_id = ${postId} and (tab || ':' || no) = any(${keys as string[]})`) as unknown as Raw[];
  return new Map(rows.map((r) => [partKey(r.tab as LogPart["tab"], r.no as number), (r.lines as LogLine[]) ?? []]));
}

export const get_log = defineDoor<{ id: unknown }, LogDetail>({
  name: "get_log",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    const { tx, viewer: v } = ctx;
    const f = await readableSession(tx, v, id);
    if ("ok" in f) return f;
    const s = readSession(f.p.data);
    const view = readView(s.log_view);
    const from = s.log_from ?? null;
    const head = s.has_log ? await headOf(tx, f.p.id) : null;
    if (!head) return done({ lines: [], speakers: [], view, from, rev: "", total: 0, parts: [], toc: [], loaded: [] });
    const parts = await partsOf(tx, f.p.id);
    const keys = firstKeys(parts, view.chat, headBytes(parts, head.toc, head.names));
    const got = await chunkLines(tx, f.p.id, keys);
    const lines = keys.flatMap((k) => got.get(k) ?? []).sort((a, b) => a.ord - b.ord); // 차례대로(가짜 문과 같게)
    const sp = (await tx`
      select name, role, color, face from app.log_speakers where post_id = ${f.p.id} and name = any(${head.names}) order by ord, id`) as unknown as Raw[];
    const speakers = sp.map((x) => readSpeaker(x)).filter((x): x is LogSpeaker => x !== null);
    return done({ lines, speakers, view, from, rev: head.rev, total: head.total, parts, toc: head.toc, loaded: keys });
  },
});

export const get_log_parts = defineDoor<{ id: unknown; rev: unknown; keys: unknown }, LogParts>({
  name: "get_log_parts",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], rev: args[1], keys: args[2] } }),
  run: async (ctx, { id, rev, keys }) => {
    const { tx, viewer: v } = ctx;
    const f = await readableSession(tx, v, id);
    if ("ok" in f) return f;
    if (!Array.isArray(keys) || keys.length === 0 || keys.length > LOG_CHUNK.perCall || !keys.every(isPartKey) || new Set(keys).size !== keys.length) return invalid("keys");
    const head = readSession(f.p.data).has_log ? await headOf(tx, f.p.id) : null;
    if (typeof rev !== "string" || rev !== (head?.rev ?? "")) return STALE;
    const got = await chunkLines(tx, f.p.id, keys as string[]);
    const out: LogParts["parts"] = [];
    for (const k of keys as string[]) {
      const lines = got.get(k);
      if (!lines) return invalid("keys");
      out.push({ key: k, lines });
    }
    return done({ parts: out });
  },
});

/** 세션 게시판(볼 수 있고 · 지우지 않음) — 읽기 규칙이 내준 게시판만 */
async function sessionBoard(tx: Tx, v: Viewer, id: unknown): Promise<BoardRow | null> {
  if (!isIdLike(id)) return null;
  const [b] = (await tx`select * from app.boards where id = ${id}`) as unknown as Raw[];
  if (!b) return null;
  const board = toBoard(b);
  if (board.t !== "board" || board.deleted_at !== null || board.kind !== "session" || !isOk(can(v, "board.view", boardTarget(board)))) return null;
  return board;
}
const canWrite = (v: Viewer, b: BoardRow) => isOk(can(v, "board.view", boardTarget(b))) && isOk(can(v, "post.create", boardTarget(b)));

export const log_speakers_known = defineDoor<{ id: unknown }, LogSpeaker[]>({
  name: "log_speakers_known",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    const { tx, viewer: v } = ctx;
    const b = await sessionBoard(tx, v, id);
    if (!b) return NOT_FOUND;
    if (!canWrite(v, b)) return FORBIDDEN;
    const rows = (await tx`select name, role, color, face from app.log_speakers where board_id = ${b.id} and post_id is null order by ord, id`) as unknown as Raw[];
    return done(rows.map((x) => readSpeaker(x)).filter((x): x is LogSpeaker => x !== null));
  },
});

export const log_style_mine = defineDoor<{ id: unknown }, LogType | null>({
  name: "log_style_mine",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    const { tx, viewer: v } = ctx;
    const b = await sessionBoard(tx, v, id);
    if (!b) return NOT_FOUND;
    if (v.id === null || !canWrite(v, b)) return FORBIDDEN;
    const [r] = (await tx`select type from app.log_styles where owner_id = ${v.id} and board_id = ${b.id}`) as unknown as Raw[];
    return done(r ? readType(r.type) : null);
  },
});

/* ── 가져오기 · 고치기 ──────────────────────────────────── */

/** 내 보내는 중인 가져오기(끝나지 않은 것 · 붙잡아요 — 둘이 같은 표시로 동시에 보내도 차례로) */
async function myImport(ctx: DoorCtx, token: unknown): Promise<Raw | null> {
  if (ctx.viewer.id === null || typeof token !== "string" || !TOKEN.test(token)) return null;
  const [r] = (await ctx.tx`
    select key_hash, post_id, total, got from app.log_imports
    where key_hash = ${importHash(token)} and owner_id = ${ctx.viewer.id} and expires_at > ${ctx.now}::timestamptz
    for update`) as unknown as Raw[];
  return r ?? null;
}
const keepUntil = (now: Date) => new Date(now.getTime() + LOG_CHUNK.keepMin * 60_000);

/** ① 시작 — 몇 줄을 보낼지 알려요 */
export const log_import_begin = defineDoor<{ id: unknown; input: Record<string, unknown> }, { token: string }>({
  name: "log_import_begin",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { id, input }) => {
    const v = ctx.viewer;
    const f = await editableSession(ctx.tx, v, id, "share");
    if ("ok" in f) return f;
    const total = input.total;
    if (typeof total !== "number" || !Number.isInteger(total) || total < 0 || total > LOG_LIMITS.lines) return invalid("total");
    // 지난 가져오기 정리(끝나는 때가 지난 것 · 이 사람이 이 세션에 보내다 만 것 — 한 세션에 하나씩)
    await ctx.tx`delete from app.log_imports where expires_at <= ${ctx.now}::timestamptz or (owner_id = ${v.id} and post_id = ${f.p.id})`;
    const token = randomBytes(32).toString("base64url");
    await ctx.tx`
      insert into app.log_imports (key_hash, owner_id, post_id, total, got, expires_at)
      values (${importHash(token)}, ${v.id}, ${f.p.id}, ${total}, 0, ${keepUntil(ctx.now)}::timestamptz)`;
    return done({ token });
  },
});

/** ② 줄 보내기(여러 번) — 줄마다 다시 봐요 */
export const log_import_part = defineDoor<{ token: unknown; lines: unknown }, { got: number }>({
  name: "log_import_part",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { token: args[0], lines: args[1] } }),
  run: async (ctx, { token, lines }) => {
    const imp = await myImport(ctx, token);
    if (!imp) return NOT_FOUND; // 남의 가져오기에는 못 끼어요
    if (!Array.isArray(lines) || lines.length === 0 || lines.length > LOG_LIMITS.part) return invalid("lines");
    const got = imp.got as number;
    if (got + lines.length > (imp.total as number)) return invalid("lines");
    const ok: Omit<LogLine, "ord">[] = [];
    for (const raw of lines) {
      const c = checkLine(raw);
      if (!c.ok) return invalid(c.field);
      ok.push(c.value);
    }
    const [nx] = (await ctx.tx`select coalesce(max(seq) + 1, 0)::int as seq from app.log_import_parts where key_hash = ${imp.key_hash as string}`) as unknown as { seq: number }[];
    const seq = nx?.seq ?? 0;
    await ctx.tx`insert into app.log_import_parts (key_hash, seq, lines) values (${imp.key_hash as string}, ${seq}, ${ctx.tx.json(ok as never)})`;
    await ctx.tx`update app.log_imports set got = ${got + ok.length}, expires_at = ${keepUntil(ctx.now)}::timestamptz where key_hash = ${imp.key_hash as string}`;
    return done({ got: got + ok.length });
  },
});

type FileFull = Raw & { id: string; state: FileState; type: string; variants: string[] };

/** 파일 한 벌 베끼기(저장소의 갈래까지) — 새 줄의 번호 · 상태 · 붙은 곳은 받은 대로 */
async function copyFileRow(ctx: DoorCtx, src: FileFull, to: { state: FileState; post_id: string | null; board_id: string | null }): Promise<string> {
  const id = newId();
  const variants = (src.variants ?? []).filter((x): x is Variant => x === "orig" || x === "view" || x === "thumb");
  if (variants.length) {
    const store = ctx.store();
    for (const k of allKeys({ id: src.id, state: src.state, type: src.type, variants })) {
      const variant = k.key.split("/")[2]!.split(".")[0] as Variant;
      const dest = fileKey({ id, state: to.state, type: src.type }, variant, to.state);
      // 원본이 저장소에 없으면(지워짐) 그냥 지나가요 — 새 줄도 같은 모습(그림 없음)이에요
      if (dest) await store.copy(k, dest).catch(() => undefined);
    }
  }
  await ctx.tx`
    insert into app.files (id, owner_id, state, post_id, draft_id, board_id, type, bytes, w, h, name, variants, created_at)
    values (${id}, ${ctx.viewer.id}, ${to.state}, ${to.post_id}, null, ${to.board_id}, ${src.type}, ${src.bytes as number}, ${src.w as number}, ${src.h as number},
            ${(src.name as string) ?? ""}, ${variants}, ${ctx.now}::timestamptz)`;
  return id;
}

/** 게시판에 기억해 둔 화자를 잊어요 — 줄과 그 얼굴 파일까지(지난 로그의 얼굴은 따로 베낀 것이라 그대로 · 2026-12-15) */
async function forgetSpeakers(ctx: DoorCtx, boardId: string, names: string[]): Promise<void> {
  const gone = (await ctx.tx`delete from app.log_speakers where board_id = ${boardId} and post_id is null and name = any(${names}) returning face`) as unknown as Raw[];
  const ids = gone.flatMap((r) => {
    const img = (r.face as { img?: { file?: unknown } } | null)?.img;
    return typeof img?.file === "string" ? [img.file] : [];
  });
  if (!ids.length) return;
  // 남은 기억이 같은 파일을 쓰고 있으면 남겨요
  const files = (await ctx.tx`
    delete from app.files f where f.id = any(${ids}) and f.state = 'face' and f.board_id = ${boardId}
      and not exists (select 1 from app.log_speakers s where s.board_id = ${boardId} and s.post_id is null and s.face->'img'->>'file' = f.id)
    returning id, state, type, variants`) as unknown as Raw[];
  await removeFiles(files, ctx.store, ctx.afterCommit);
}

/** ③ 끝내기 — 화자 · 처음 모습 · (고르면) 날짜별 플레이 시간을 같이 받고 통째로 바꿔요 */
export const log_import_finish = defineDoor<{ token: unknown; input: Record<string, unknown> }, { count: number }>({
  name: "log_import_finish",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { token: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { token, input }) => {
    const { tx, viewer: v } = ctx;
    const imp = await myImport(ctx, token);
    if (!imp) return NOT_FOUND;
    // 보내는 사이에 권한이 바뀌었을 수 있어서 다시 봐요(못 하게 됐으면 보내던 것도 지워요 — 가짜 문과 같음)
    const f = await editableSession(tx, v, imp.post_id, "update");
    // 거절로 끝나면 이 거래는 없던 일이라 보내던 것도 남아요(끝나는 때 · 다음 시작이 지워요 — 그 사람만 다시 부를 수 있고 또 같은 거절)
    if ("ok" in f) return f;
    if ((imp.got as number) !== (imp.total as number)) return invalid("lines");
    const p = f.p;
    const old = readSession(p.data);
    const chk = checkFinishInput(input, old);
    if (!chk.ok) return invalid(chk.field);
    const { speakers, remember, forget, view, from, dates, style } = chk.value;

    // 얼굴 — 하나라도 붙일 수 없으면 통째로 거절(X1-15)
    const faceIds = [...new Set(speakers.flatMap((s) => (s.face && "file" in s.face.img ? [s.face.img.file] : [])))];
    const files = new Map(
      ((faceIds.length ? await tx`select * from app.files where id = any(${faceIds})` : []) as unknown as FileFull[]).map((r) => [r.id, r]),
    );
    const writable = canWrite(v, f.b);
    // 게시판의 기억을 지우는 것은 그 기억을 볼 수 있는 사람(그 게시판에 쓸 수 있는 사람 — G9)만
    if (forget.length && !writable) return FORBIDDEN;
    const sources = new Map<string, FileFull | "mine" | "post">();
    for (const s of speakers) {
      if (!s.face) continue;
      const ref = s.face.img;
      const file = "file" in ref ? files.get(ref.file) : undefined;
      let src: FileFull | "mine" | "post" | null = null;
      if (file && IMAGE_TYPES.includes(file.type)) {
        if (file.state === "post" && file.post_id === p.id) src = "post";
        else if ((file.state === "temp" || file.state === "draft") && v.id !== null && file.owner_id === v.id) src = "mine";
        else if (file.state === "face" && file.board_id === p.board_id && writable) src = file;
      }
      if (!src) return invalid("face");
      sources.set(s.name, src);
    }

    // 얼굴 베끼기(기억해 둔 얼굴 → 이 세션 · "다음 로그에도 기억" → 게시판)
    const faceOf = new Map<string, ImageRef>();
    for (const s of speakers) {
      const src = sources.get(s.name);
      if (!src || !s.face) continue;
      if (src === "post" || src === "mine") faceOf.set(s.name, s.face.img);
      else faceOf.set(s.name, { file: await copyFileRow(ctx, src, { state: "post", post_id: p.id, board_id: null }) });
    }
    const rememberFaces = new Map<string, ImageRef>();
    for (const s of speakers) {
      if (!remember.has(s.name) || !s.face) continue;
      const src = sources.get(s.name);
      if (src && src !== "post" && src !== "mine") {
        rememberFaces.set(s.name, s.face.img); // 이미 기억해 둔 그 얼굴 그대로
        continue;
      }
      const file = "file" in s.face.img ? files.get(s.face.img.file) : undefined;
      if (!file) continue;
      rememberFaces.set(s.name, { file: await copyFileRow(ctx, file, { state: "face", post_id: null, board_id: p.board_id }) });
    }

    // 줄 — 보낸 조각을 차례대로 · 차례(ord)는 문이 매겨요 → 가짜 문과 같은 계산으로 묶음
    const partRows = (await tx`select lines from app.log_import_parts where key_hash = ${imp.key_hash as string} order by seq`) as unknown as Raw[];
    const raw = partRows.flatMap((r) => (r.lines as unknown[]) ?? []);
    const lines = raw.map((l, i) => readLine(l, i));
    const pack = packLog(lines);

    // 내가 올린 떠도는 얼굴은 이 세션에 붙여요
    await attachToPost(tx, v.id, [...faceOf.values()], p.id);
    await tx`delete from app.log_chunks where post_id = ${p.id}`;
    await tx`delete from app.log_heads where post_id = ${p.id}`;
    if (pack.total > 0) {
      await tx`
        insert into app.log_heads (post_id, rev, total, names, toc, updated_at)
        values (${p.id}, ${pack.rev}, ${pack.total}, ${pack.names}, ${tx.json(pack.toc as never)}, ${ctx.now}::timestamptz)`;
      for (const c of pack.chunks) {
        await tx`
          insert into app.log_chunks (post_id, tab, no, first_ord, last_ord, n, bytes, lines)
          values (${p.id}, ${c.tab}, ${c.no}, ${c.first}, ${c.last}, ${c.n}, ${c.bytes}, ${tx.json(c.lines as never)})`;
      }
    }
    await tx`delete from app.log_speakers where post_id = ${p.id}`;
    let ord = 0;
    for (const s of speakers) {
      const ref = faceOf.get(s.name);
      const face = ref && s.face ? { img: ref, crop: s.face.crop } : null;
      await tx`
        insert into app.log_speakers (id, board_id, post_id, ord, name, role, color, face, updated_at)
        values (${newId()}, ${p.board_id}, ${p.id}, ${ord++}, ${s.name}, ${s.role}, ${s.color}, ${face ? tx.json(face as never) : null}, ${ctx.now}::timestamptz)`;
      if (!remember.has(s.name)) continue;
      const rf = rememberFaces.get(s.name);
      const kept = rf && s.face ? { img: rf, crop: s.face.crop } : null;
      const updated = await tx`
        update app.log_speakers set role = ${s.role}, color = ${s.color}, face = ${kept ? tx.json(kept as never) : null}, updated_at = ${ctx.now}::timestamptz
        where board_id = ${p.board_id} and post_id is null and name = ${s.name} returning id`;
      if (!updated.length) {
        const [nx] = (await tx`select coalesce(max(ord) + 1, 0)::int as n from app.log_speakers where board_id = ${p.board_id} and post_id is null`) as unknown as { n: number }[];
        const n = nx?.n ?? 0;
        await tx`
          insert into app.log_speakers (id, board_id, post_id, ord, name, role, color, face, updated_at)
          values (${newId()}, ${p.board_id}, null, ${n}, ${s.name}, ${s.role}, ${s.color}, ${kept ? tx.json(kept as never) : null}, ${ctx.now}::timestamptz)`;
      }
    }
    if (forget.length) await forgetSpeakers(ctx, p.board_id, forget);
    if (style === true && v.id) {
      await tx`
        insert into app.log_styles (owner_id, board_id, type, updated_at) values (${v.id}, ${p.board_id}, ${tx.json(pickType(view) as never)}, ${ctx.now}::timestamptz)
        on conflict (owner_id, board_id) do update set type = excluded.type, updated_at = excluded.updated_at`;
    } else if (style === false && v.id) await tx`delete from app.log_styles where owner_id = ${v.id} and board_id = ${p.board_id}`;
    const data = { ...old, has_log: lines.length > 0, log_view: view, ...(from ? { log_from: from } : {}), ...(dates ? { dates } : {}) };
    await tx`update app.posts set data = ${tx.json(data as never)}, updated_at = ${ctx.now}::timestamptz where id = ${p.id}`;
    await tx`delete from app.log_imports where key_hash = ${imp.key_hash as string}`;
    return done({ count: lines.length });
  },
});
