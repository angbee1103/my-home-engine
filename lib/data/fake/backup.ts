/**
 * 가짜 문 — 제어판 › 휴지통 · 백업(F21 ② · 시안 12-7 · D2 4-6 · D5 8장 · 9장 · D8 5장 · X1-02 · X1-03 · X1-09 · X1-10 · X1-11).
 *
 * 누가 무엇을(서버가 "무슨 일인가"로 봐요 — D2 3-3):
 * - backup_status · backup_remind_set · backup_make = "백업 · 휴지통 비우기"(backup.create · 기록은 backup.log — 같은 스위치).
 * - backup_preview · backup_import · backup_restore_preview · backup_restore = backup.import(+ 홈 이름을 그대로 써야 함).
 * - trash_empty = "모든 사람의 휴지통" + "백업 · 휴지통 비우기"(trash.empty) — **보이는 것만** 지우고, 공동 작성자가 비우면 게시판 줄은 남아요(X1-11).
 * 손님 · 승인 대기 · 세계 전용 멤버 · 멤버 · 맡기기를 끈 공동 작성자는 거절이에요(시험 door-f21b).
 *
 * 백업 파일(D5 8-2): 휴지통에 있는 것 · 사람 쪽(계정 · 역할 · 맡기기 · 비밀번호 · 코드) · 문 여닫는 칸(가입 방식 · 가입 질문 · 연령 안내 · 손님에게 보이기) ·
 * 본인만 읽는 표(쓰던 글 · 알림 · 글 모양 · 책 설정) · 기록은 **안 들어가요.** 글쓴이는 닉네임 · 아이디 · 안쪽 번호만(authors).
 * 비공개 · 비밀번호 글은 들어가요(글 비밀번호는 서버에서는 되돌려 읽을 수 없는 모양 — 가짜는 글자 그대로라 파일에도 그대로예요).
 *
 * 가져오기(D5 8-6 · 9장): 파일은 믿지 않아요 — 아는 표 · 칸 모양만 받고(모르는 것은 건너뛰고 세어 알림) 사람 쪽 칸은 읽지 않아요.
 * "같은 홈"은 도장(X1-03)이 맞고 홈 번호가 같을 때만이에요. 다른 홈의 파일이면 주인이 가져올 때만 같은 아이디로 승인된 사람에게 글을 이어요(8-3).
 * 바꾸기 · 되돌리기 직전에는 지금 홈을 자동 백업(가져오기 직전)으로 남겨요. 자동 백업은 아무도 내려받지 못하고 되돌리기만 돼요(D8 5장).
 * 가짜 자료의 자동 백업 내용은 이 브라우저의 IndexedDB(`auto:<번호>`)에 있고, "주마다" 것은 백업 탭을 열 때 날마다 도는 일 흉내로 만들어요.
 */

import { can, isOk } from "@/lib/auth/can";
import { ENGINE_VERSION, FILE_MAGIC } from "@/lib/config/keys";
import { AUTO_BACKUP_KEEP, FILE_SPEC, TRASH_DAYS } from "@/lib/config/limits";
import { VIDEO_MIMES } from "@/lib/media/sniff";
import { capThemeWidgets } from "@/lib/pack/themePack";
import type { AutoBackupRow, BackupData, BackupMade, BackupManifest, BackupPreview, BackupStatus, BoardRow, Fail, FakeDb, FileRow, PostRow, Result } from "../types";
import { deleteBlobs, getBlob, putBlob } from "./blobs";
import { FORBIDDEN, NOT_FOUND, trashTargets } from "./read";
import { noteAudit } from "./audit";
import { getDb, mutate } from "./store";
import { trashAct } from "./write";
import { currentViewer, nicknameOf } from "./targets";
import { noteCoBackup, pruneNotifyRefs } from "./notify";
import { FILE_KEEP, HOME_DECOR, okId, pickData, readManifest, type Picked, type Rows } from "./backupFile";

export { BACKUP_TABLES, pickData } from "./backupFile";

const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const done = <T>(data: T): Result<T> => ({ ok: true, data: structuredClone(data) });
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const str = (x: unknown): x is string => typeof x === "string";
const DAY = 86_400_000;

function newId(prefix: string): string {
  try {
    return `${prefix}-${crypto.randomUUID()}`;
  } catch {
    return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }
}

/** 지금 홈에서 백업 파일의 자료 묶음을 만들어요(휴지통에 있는 것 · 그 안에 딸린 것은 빼요) */
export function snapshot(d: FakeDb): { data: BackupData; counts: BackupManifest["counts"] } {
  const boards = d.boards.filter((b) => b.deleted_at === null);
  const boardIds = new Set(boards.map((b) => b.id));
  const posts = d.posts.filter((p) => p.deleted_at === null && boardIds.has(p.board_id));
  const postIds = new Set(posts.map((p) => p.id));
  const comments = d.comments.filter((c) => c.deleted_at === null && postIds.has(c.post_id) && (c.parent_id === null || d.comments.some((x) => x.id === c.parent_id && x.deleted_at === null)));
  const entries = d.memo_entries.filter((e) => e.deleted_at === null && postIds.has(e.post_id));
  const widgets = d.widgets.filter((w) => w.deleted_at === null);
  const files = d.files.filter((f) => FILE_KEEP.has(f.state) && !f.draft_id && (f.post_id === null || postIds.has(f.post_id)));
  const authorIds = new Set<string>();
  for (const r of [...posts, ...comments, ...entries]) if (r.author_id) authorIds.add(r.author_id);
  const authors = d.members.filter((m) => authorIds.has(m.id)).map((m) => ({ id: m.id, login_id: m.login_id, nickname: m.nickname }));
  const home: Record<string, unknown> = { v: 1 };
  for (const k of HOME_DECOR) if (d.home_public[k] !== undefined) home[k] = d.home_public[k];
  const rows: Rows = {
    boards: boards as unknown as Record<string, unknown>[],
    posts: posts as unknown as Record<string, unknown>[],
    post_secrets: d.post_secrets.filter((s) => postIds.has(s.post_id)) as unknown as Record<string, unknown>[],
    comments: comments as unknown as Record<string, unknown>[],
    memo_entries: entries as unknown as Record<string, unknown>[],
    log_lines: d.log_lines.filter((l) => postIds.has(l.post_id)) as unknown as Record<string, unknown>[],
    log_speakers: d.log_speakers.filter((s) => boardIds.has(s.board_id) && (s.post_id === null || postIds.has(s.post_id))) as unknown as Record<string, unknown>[],
    post_links: d.post_links.filter((l) => postIds.has(l.a) && postIds.has(l.b)) as unknown as Record<string, unknown>[],
    themes: d.themes as unknown as Record<string, unknown>[],
    widgets: widgets as unknown as Record<string, unknown>[],
    placed_stickers: d.placed_stickers as unknown as Record<string, unknown>[],
    calendar_events: d.calendar_events as unknown as Record<string, unknown>[],
    calendar_colors: d.calendar_colors as unknown as Record<string, unknown>[],
    calendar_stickers: d.calendar_stickers as unknown as Record<string, unknown>[],
    calendar_memos: d.calendar_memos as unknown as Record<string, unknown>[],
    ddays: d.ddays as unknown as Record<string, unknown>[],
    link_banners: d.link_banners as unknown as Record<string, unknown>[],
    stickers: d.stickers as unknown as Record<string, unknown>[],
    color_sets: d.color_sets as unknown as Record<string, unknown>[],
    files: files as unknown as Record<string, unknown>[],
  };
  const data: BackupData = structuredClone({ home, authors, ...rows });
  const counts = { boards: boards.filter((b) => b.t === "board").length, posts: posts.length, photos: files.filter((f) => f.state === "post").length, themes: d.themes.length, members: authors.length };
  return { data, counts };
}

/* ── 도장(X1-03) ────────────────────────────────────────── */

/** 표 이름 차례로 늘 같은 글 — 파일을 표마다 나눠 담아도 같은 값이 나와요 */
export function canonical(data: BackupData): string {
  return Object.keys(data)
    .sort()
    .map((k) => `${k}:${JSON.stringify(data[k])}`)
    .join("\n");
}

async function hmac(key: string, text: string): Promise<string> {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const sealText = (m: Pick<BackupManifest, "home_id" | "made_at" | "files">, data: BackupData) => `${m.home_id}\n${m.made_at}\n${JSON.stringify(m.files.map((f) => [f.id, f.sha256]))}\n${canonical(data)}`;

async function sealOf(d: FakeDb, m: Pick<BackupManifest, "home_id" | "made_at" | "files">, data: BackupData): Promise<string> {
  return hmac(d.home_private.backup_key ?? "", sealText(m, data));
}

/* ── 권한 ───────────────────────────────────────────────── */

function gate(action: "backup.create" | "backup.import"): Fail | null {
  const v = currentViewer(getDb());
  return isOk(can(v, action)) ? null : FORBIDDEN;
}

/* ── 자동 백업(D8 5장 · X1-09) ──────────────────────────── */

const autoKey = (id: string) => `auto:${id}`;

async function makeAuto(kind: AutoBackupRow["kind"], now = Date.now()): Promise<AutoBackupRow> {
  const d = getDb();
  const { data } = snapshot(d);
  const text = JSON.stringify({ home_id: d.home_private.home_id, data });
  const row: AutoBackupRow = { id: newId("ab"), kind, at: new Date(now).toISOString(), bytes: new Blob([text]).size };
  await putBlob(autoKey(row.id), new Blob([text], { type: "application/json" }));
  const gone: string[] = [];
  mutate((db) => {
    db.auto_backups = [row, ...db.auto_backups];
    // 갈래마다 AUTO_BACKUP_KEEP개 · 개수 안이어도 만든 지 TRASH_DAYS가 지난 것은 지워요(X1-09)
    const keep: AutoBackupRow[] = [];
    for (const k of ["before_import", "weekly"] as const) {
      const max = k === "weekly" ? AUTO_BACKUP_KEEP.weekly : AUTO_BACKUP_KEEP.beforeImport;
      const list = db.auto_backups.filter((a) => a.kind === k).sort((a, b) => b.at.localeCompare(a.at));
      list.forEach((a, i) => {
        if (i < max && now - Date.parse(a.at) <= AUTO_BACKUP_KEEP.maxAgeDays * DAY) keep.push(a);
        else gone.push(a.id);
      });
    }
    db.auto_backups = keep.sort((a, b) => b.at.localeCompare(a.at));
  });
  if (gone.length) await deleteBlobs(gone.map(autoKey));
  return row;
}

/** 날마다 도는 일 흉내 — 지난 주마다 백업이 7일보다 오래됐으면 하나 만들어요(서버에서는 예약 실행이 해요) */
async function weeklyTick(now = Date.now()): Promise<void> {
  const last = getDb().auto_backups.filter((a) => a.kind === "weekly").sort((a, b) => b.at.localeCompare(a.at))[0];
  if (!last || now - Date.parse(last.at) >= 7 * DAY) await makeAuto("weekly", now);
}

/* ── 백업 탭 ────────────────────────────────────────────── */

function sizeOf(d: FakeDb): BackupStatus["size"] {
  const { data } = snapshot(d);
  const base = new Blob([canonical(data)]).size;
  const files = (data.files as FileRow[]) ?? [];
  const isVideo = (f: FileRow) => (VIDEO_MIMES as readonly string[]).includes(f.type);
  const photos = files.filter((f) => !isVideo(f));
  const videos = files.filter(isVideo);
  return { base, photos: photos.reduce((s, f) => s + f.bytes, 0), videos: videos.reduce((s, f) => s + f.bytes, 0), photo_n: photos.length, video_n: videos.length };
}

export async function backup_status(): Promise<Result<BackupStatus>> {
  const g = gate("backup.create");
  if (g) return g;
  await weeklyTick();
  const d = getDb();
  const makes = d.backup_log.filter((r) => r.what === "make").sort((a, b) => b.at.localeCompare(a.at));
  return done({
    last_at: makes[0]?.at ?? null,
    remind: d.home_private.backup_remind !== false,
    size: sizeOf(d),
    log: [...d.backup_log].sort((a, b) => b.at.localeCompare(a.at)).map((r) => ({ id: r.id, at: r.at, by_name: nicknameOf(d, r.by), what: r.what })),
    auto: [...d.auto_backups].sort((a, b) => b.at.localeCompare(a.at)),
  });
}

/** 한 달마다 백업 알려 주기([저장] 줄로 — 홈 안쪽 설정) */
export async function backup_remind_set(on: unknown): Promise<Result<{ remind: boolean }>> {
  const g = gate("backup.create");
  if (g) return g;
  if (typeof on !== "boolean") return invalid("remind");
  mutate((db) => {
    db.home_private.backup_remind = on;
  });
  return done({ remind: on });
}

/**
 * 백업 파일 만들기 — 자료 묶음 + 겉봉(도장) + (고르면) 원본 파일. 브라우저가 zip으로 묶어 내려받아요(lib/pack/backupFile.ts).
 * 진짜 서버는 파일을 서버에서 만들어 잠깐 쓰는 주소로 줘요(D8 18장 C). 공동 작성자가 만들면 주인에게 알림(F22).
 */
export async function backup_make(opts: unknown): Promise<Result<BackupMade>> {
  const g = gate("backup.create");
  if (g) return g;
  const o = isObj(opts) ? opts : {};
  const withPhotos = o.photos === true;
  const withVideos = withPhotos && o.videos !== false;
  const d = getDb();
  const v = currentViewer(d);
  const made_at = new Date().toISOString();
  const { data, counts } = snapshot(d);
  const files: BackupMade["files"] = [];
  const list: BackupManifest["files"] = [];
  if (withPhotos) {
    for (const f of (data.files as FileRow[]) ?? []) {
      if (!withVideos && (VIDEO_MIMES as readonly string[]).includes(f.type)) continue;
      const blob = await getBlob(f.id);
      if (!blob) continue; // 처음 모습의 무늬 사진은 원본 파일이 없어요(코드로 그린 자리표시)
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const ext = (f.type.split("/")[1] ?? "bin").replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
      const path = `files/${f.id.replace(/[^A-Za-z0-9_-]/g, "_")}.${ext}`;
      files.push({ id: f.id, path, type: f.type, bytes });
      const h = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
      list.push({ id: f.id, path, type: f.type, bytes: bytes.length, sha256: [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("") });
    }
  }
  const base = { home_id: d.home_private.home_id, made_at, files: list };
  const manifest: BackupManifest = {
    magic: FILE_MAGIC,
    kind: "backup",
    spec: FILE_SPEC,
    engine_min: ENGINE_VERSION,
    made_with: ENGINE_VERSION,
    made_at,
    title: d.home_public.name,
    home_id: d.home_private.home_id,
    counts,
    files: list,
    seal: await sealOf(d, base, data),
  };
  mutate((db) => {
    db.backup_log.push({ id: newId("bk"), at: made_at, by: v.id, what: "make" });
    noteCoBackup(db, v.id, "make"); // 공동 작성자면 주인에게 알림(D8 4-2 · F22)
  });
  return done({ manifest, data, files });
}

/* ── 가져오기 ─────────────────────────────────────────────── */

/** 글쓴이를 누구에게 이을지(D5 8-3 · 15장 F) */
function authorMapper(d: FakeDb, same: boolean, authors: Picked["authors"], byOwner: boolean): (id: unknown) => string | null {
  const map = new Map<string, string | null>();
  for (const a of authors) {
    if (same) {
      const m = d.members.find((x) => x.id === a.id && x.login_id === a.login_id && (x.role === "owner" || x.role === "co" || x.role === "member" || x.role === "world_only"));
      map.set(a.id, m ? m.id : null);
    } else if (byOwner) {
      const m = d.members.find((x) => x.login_id === a.login_id && (x.role === "owner" || x.role === "co" || x.role === "member"));
      map.set(a.id, m ? m.id : null);
    } else map.set(a.id, null);
  }
  return (id) => (str(id) ? (map.get(id) ?? null) : null);
}

const VIS_RANK: Record<string, number> = { all: 3, member: 2, password: 1, private: 0 };
const VIEW_RANK: Record<string, number> = { all: 3, member: 2, co: 1 };

type Ctx = { manifest: BackupManifest; picked: Picked; same: boolean };

async function open(input: unknown): Promise<Ctx | Fail> {
  if (!isObj(input)) return invalid("file");
  const manifest = readManifest(input.manifest);
  if (!manifest) return invalid("manifest");
  const picked = pickData(input.data);
  if (!picked) return invalid("data");
  const d = getDb();
  const want = await sealOf(d, manifest, input.data as BackupData);
  // 도장이 맞고 홈 번호가 같을 때만 "같은 홈"(X1-03) — 도장이 없거나 틀리면 다른 홈의 파일처럼 다뤄요
  const same = want === manifest.seal && manifest.home_id === d.home_private.home_id;
  // 다른 홈의 파일은 테마 하나에 THEME_WIDGETS_MAX개까지만(서버 문과 같음 · 27 문서 8장 ⑥)
  if (!same) {
    const capped = capThemeWidgets(picked.rows.widgets);
    picked.rows.widgets = capped.kept;
    picked.skipped += capped.cut;
  }
  return { manifest, picked, same };
}

/** 바꾸기 · 되돌리기 때 그사이 좁힌 것이 예전 범위로 돌아가는 수 · 지금 휴지통에서 사라지는 수(보는 사람이 볼 수 있는 것만 — X1-10) */
function replaceLoss(d: FakeDb, p: Picked): { widen_back: number; trash_gone: number } {
  const v = currentViewer(d);
  let widen = 0;
  for (const r of p.rows.posts) {
    const now = d.posts.find((x) => x.id === r.id);
    if (now && (VIS_RANK[String(r.vis)] ?? 0) > (VIS_RANK[now.vis] ?? 0) && (v.role === "owner" || now.vis !== "private" || now.author_id === v.id)) widen++;
  }
  for (const r of p.rows.boards) {
    const now = d.boards.find((x) => x.id === r.id);
    if (now && now.t === "board" && (VIEW_RANK[String(r.view)] ?? 0) > (VIEW_RANK[now.view] ?? 0)) widen++;
  }
  const trash_gone = trashTargets(d).filter((x) => isOk(can(v, "trash.see", x.t))).length;
  return { widen_back: widen, trash_gone };
}

async function missingPhotos(p: Picked, given: Set<string>): Promise<number> {
  let n = 0;
  for (const f of p.rows.files) {
    if (f.state !== "post" || given.has(String(f.id))) continue;
    // 처음 모습의 무늬 사진(pattern)은 코드로 그려서 원본이 없어도 보여요
    if (isObj(f.pattern)) continue;
    if (!(await getBlob(String(f.id)))) n++;
  }
  return n;
}

function previewOf(d: FakeDb, c: Ctx, given: Set<string>, missing: number): BackupPreview {
  const v = currentViewer(d);
  const byOwner = v.role === "owner";
  const map = authorMapper(d, c.same, c.picked.authors, byOwner);
  const link_people: BackupPreview["link_people"] = [];
  if (!c.same && byOwner) {
    for (const a of c.picked.authors) {
      const to = map(a.id);
      if (!to) continue;
      const n = c.picked.rows.posts.filter((r) => r.author_id === a.id).length;
      link_people.push({ login_id: a.login_id, nickname: a.nickname, posts: n });
    }
  }
  void given;
  return {
    title: c.manifest.title,
    made_at: c.manifest.made_at,
    made_with: c.manifest.made_with,
    counts: c.manifest.counts,
    same_home: c.same,
    link_people,
    authors_kept: c.same || byOwner,
    ...replaceLoss(d, c.picked),
    skipped: c.picked.skipped,
    missing_photos: missing,
  };
}

/** 가져오기 전 요약(아직 아무것도 안 바뀌어요) */
export async function backup_preview(input: unknown): Promise<Result<BackupPreview>> {
  const g = gate("backup.import");
  if (g) return g;
  const c = await open(input);
  if ("ok" in c) return c;
  const given = new Set<string>(isObj(input) && Array.isArray(input.file_ids) ? (input.file_ids as unknown[]).filter(str) : []);
  return done(previewOf(getDb(), c, given, await missingPhotos(c.picked, given)));
}

/** 이름이 겹치면 뒤에 2 · 3 …(D5 8-6) */
function freeName(taken: string[], name: string): string {
  const key = (s: string) => s.trim().toLowerCase();
  if (!taken.some((t) => key(t) === key(name))) return name;
  for (let i = 2; i < 100; i++) {
    const n = `${[...name].slice(0, 9).join("")} ${i}`;
    if (!taken.some((t) => key(t) === key(n))) return n;
  }
  return name;
}

/** 파일에서 온 줄을 지금 홈 모양으로(글쓴이 · 지움 표시 · 이 홈의 칸이 없으면 처음 값) */
function fitPost(r: Record<string, unknown>, author: (id: unknown) => string | null): PostRow {
  const p = r as unknown as PostRow;
  return { ...p, pinned: p.pinned === true, search_text: str(p.search_text) ? p.search_text : "", updated_at: str(p.updated_at) ? p.updated_at : p.created_at, author_id: author(r.author_id), deleted_at: null, deleted_by: null };
}

function applyReplace(db: FakeDb, p: Picked, author: (id: unknown) => string | null): void {
  const r = p.rows;
  db.boards = r.boards.map((b, i) => ({ ...(b as unknown as BoardRow), ord: typeof b.ord === "number" ? b.ord : i }));
  const boardIds = new Set(db.boards.map((b) => b.id));
  db.posts = r.posts.filter((x) => boardIds.has(String(x.board_id))).map((x) => fitPost(x, author));
  const postIds = new Set(db.posts.map((x) => x.id));
  db.post_secrets = r.post_secrets.filter((x) => postIds.has(String(x.post_id))) as unknown as FakeDb["post_secrets"];
  db.comments = r.comments.filter((x) => postIds.has(String(x.post_id))).map((x) => ({ ...(x as unknown as FakeDb["comments"][number]), author_id: author(x.author_id) }));
  db.memo_entries = r.memo_entries.filter((x) => postIds.has(String(x.post_id))).map((x) => ({ ...(x as unknown as FakeDb["memo_entries"][number]), author_id: author(x.author_id) }));
  db.log_lines = r.log_lines.filter((x) => postIds.has(String(x.post_id))) as unknown as FakeDb["log_lines"];
  db.log_speakers = r.log_speakers.filter((x) => boardIds.has(String(x.board_id))) as unknown as FakeDb["log_speakers"];
  db.post_links = r.post_links.filter((x) => postIds.has(String(x.a)) && postIds.has(String(x.b))) as unknown as FakeDb["post_links"];
  if (r.themes.length) {
    db.themes = r.themes as unknown as FakeDb["themes"];
    const themeIds = new Set(db.themes.map((t) => t.id));
    db.widgets = r.widgets.filter((w) => themeIds.has(String(w.theme_id))) as unknown as FakeDb["widgets"];
    db.placed_stickers = r.placed_stickers.filter((s) => themeIds.has(String(s.theme_id))) as unknown as FakeDb["placed_stickers"];
    db.layout_history = db.layout_history.filter((h) => themeIds.has(h.theme_id));
  }
  db.calendar_events = r.calendar_events as unknown as FakeDb["calendar_events"];
  if (r.calendar_colors.length) db.calendar_colors = r.calendar_colors as unknown as FakeDb["calendar_colors"];
  db.calendar_stickers = r.calendar_stickers as unknown as FakeDb["calendar_stickers"];
  db.calendar_memos = r.calendar_memos as unknown as FakeDb["calendar_memos"];
  db.ddays = r.ddays as unknown as FakeDb["ddays"];
  db.link_banners = r.link_banners as unknown as FakeDb["link_banners"];
  db.stickers = r.stickers as unknown as FakeDb["stickers"];
  db.color_sets = r.color_sets as unknown as FakeDb["color_sets"];
  // 파일 목록: 파일의 것 + 지금 쓰던 글 · 올리는 중인 것(본인 것이라 그대로) — 사라진 글의 사진은 서버에서는 TRASH_DAYS 뒤 정리(D8 3-4)
  const keepMine = db.files.filter((f) => !FILE_KEEP.has(f.state));
  db.files = [...(r.files as unknown as FileRow[]).filter((f) => f.post_id === null || postIds.has(f.post_id)), ...keepMine];
  // 홈 꾸밈 칸(문 여닫는 칸 · 손님에게 보이기 · 가입 방식은 그대로)
  for (const k of HOME_DECOR) if (p.home[k] !== undefined) (db.home_public as Record<string, unknown>)[k] = p.home[k];
  if (!db.themes.some((t) => t.id === db.home_public.main_theme) && db.themes[0]) db.home_public.main_theme = db.themes[0].id;
  // 쓰던 글 · 고치던 내용은 가리키는 게시판 · 글이 남아 있을 때만(X1-10)
  db.drafts = db.drafts.filter((x) => boardIds.has(x.board_id) && (x.post_id === null || postIds.has(x.post_id)));
  db.log_styles = db.log_styles.filter((x) => boardIds.has(x.board_id));
}

function applyMerge(db: FakeDb, p: Picked, author: (id: unknown) => string | null): { narrowed: number } {
  const r = p.rows;
  let narrowed = 0;
  const fileBoards = new Map(r.boards.map((b) => [String(b.id), b]));
  // 없는 게시판만 메뉴 맨 아래에(같은 이름이면 뒤에 2)
  let ord = Math.max(0, ...db.boards.map((b) => b.ord));
  for (const b of r.boards) {
    if (db.boards.some((x) => x.id === b.id)) continue;
    const row = b as unknown as BoardRow;
    db.boards.push({ ...row, name: freeName(db.boards.filter((x) => x.deleted_at === null).map((x) => x.name), row.name), ord: ++ord, deleted_at: null, deleted_by: null });
  }
  const boardIds = new Set(db.boards.map((b) => b.id));
  for (const x of r.posts) {
    const have = db.posts.find((y) => y.id === x.id);
    if (have) {
      // 비어 있는 글쓴이만 같은 규칙으로 이어요(D5 15장 F)
      if (have.author_id === null && x.author_id) have.author_id = author(x.author_id);
      continue;
    }
    if (!boardIds.has(String(x.board_id))) continue;
    const post = fitPost(x, author);
    // 게시판이 파일 때보다 넓게 열려 있으면 그때 수준으로 좁혀서 들여와요(D5 8-6 · 약속 7번)
    const now = db.boards.find((b) => b.id === post.board_id);
    const then = fileBoards.get(post.board_id);
    if (now && then) {
      if (then.view === "member" && now.view === "all" && post.vis === "all") {
        post.vis = "member";
        narrowed++;
      } else if (then.view === "co" && now.view !== "co" && (post.vis === "all" || post.vis === "member")) {
        post.vis = "private";
        narrowed++;
      }
    }
    db.posts.push(post);
  }
  const postIds = new Set(db.posts.map((x) => x.id));
  const addBy = <T extends Record<string, unknown>>(list: T[], have: { id: string }[], ok: (x: T) => boolean, fit: (x: T) => unknown) => {
    for (const x of list) if (!have.some((y) => y.id === x.id) && ok(x)) (have as unknown[]).push(fit(x));
  };
  addBy(r.comments, db.comments, (x) => postIds.has(String(x.post_id)), (x) => ({ ...x, author_id: author(x.author_id) }));
  addBy(r.memo_entries, db.memo_entries, (x) => postIds.has(String(x.post_id)), (x) => ({ ...x, author_id: author(x.author_id) }));
  for (const s of r.post_secrets) if (!db.post_secrets.some((y) => y.post_id === s.post_id) && postIds.has(String(s.post_id))) db.post_secrets.push(s as unknown as FakeDb["post_secrets"][number]);
  const haveLines = new Set(db.log_lines.map((l) => l.post_id));
  for (const l of r.log_lines) if (!haveLines.has(String(l.post_id)) && postIds.has(String(l.post_id))) db.log_lines.push(l as unknown as FakeDb["log_lines"][number]);
  addBy(r.log_speakers, db.log_speakers, (x) => boardIds.has(String(x.board_id)), (x) => x);
  for (const l of r.post_links) if (postIds.has(String(l.a)) && postIds.has(String(l.b)) && !db.post_links.some((y) => y.a === l.a && y.b === l.b && y.kind === l.kind)) db.post_links.push(l as unknown as FakeDb["post_links"][number]);
  addBy(r.calendar_events, db.calendar_events, () => true, (x) => x);
  addBy(r.ddays, db.ddays, () => true, (x) => x);
  addBy(r.link_banners, db.link_banners, () => true, (x) => x);
  addBy(r.stickers, db.stickers, () => true, (x) => x);
  addBy(r.color_sets, db.color_sets, () => true, (x) => x);
  for (const s of r.calendar_stickers) if (!db.calendar_stickers.some((y) => y.date === s.date)) db.calendar_stickers.push(s as unknown as FakeDb["calendar_stickers"][number]);
  for (const m of r.calendar_memos) if (!db.calendar_memos.some((y) => y.month === m.month)) db.calendar_memos.push(m as unknown as FakeDb["calendar_memos"][number]);
  // 파일 목록: 더한 글 · 스티커 · 배너에 붙은 것(테마 · 위젯 · 홈 꾸밈은 더하기에서 안 바뀌어요)
  addBy(r.files, db.files, (f) => (f.post_id ? postIds.has(String(f.post_id)) : !!(f.sticker_id || f.link_banner_id)), (x) => x);
  return { narrowed };
}

type ImportOut = { mode: "merge" | "replace"; narrowed: number; missing_photos: number; skipped: number };

async function putFiles(c: Ctx, raw: unknown): Promise<Set<string>> {
  const given = new Set<string>();
  if (!Array.isArray(raw)) return given;
  const want = new Map(c.manifest.files.map((f) => [f.id, f]));
  for (const x of raw) {
    if (!isObj(x) || !okId(x.id) || !(x.bytes instanceof Uint8Array)) continue;
    const m = want.get(x.id);
    const row = c.picked.rows.files.find((f) => f.id === x.id);
    if (!m || !row || x.bytes.length !== m.bytes) continue;
    // 지문이 겉봉과 같을 때만(D5 9장 9번 — 종류 머리는 브라우저 쪽 lib/pack/backupFile.ts가 먼저 봐요)
    const h = await crypto.subtle.digest("SHA-256", x.bytes as BufferSource);
    if ([...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("") !== m.sha256) continue;
    await putBlob(x.id, new Blob([x.bytes as BlobPart], { type: String(row.type) }));
    given.add(x.id);
  }
  return given;
}

/**
 * 가져오기 — 더하기(merge) / 바꾸기(replace). 홈 이름을 그대로 써야 해요. 직전에 지금 홈을 자동 백업으로 남겨요.
 * 사람 쪽(계정 · 역할 · 맡기기 · 주인) · 문 여닫는 칸은 어느 쪽이든 그대로예요(D5 2장 4번).
 */
export async function backup_import(input: unknown): Promise<Result<ImportOut>> {
  const g = gate("backup.import");
  if (g) return g;
  if (!isObj(input) || (input.mode !== "merge" && input.mode !== "replace")) return invalid("mode");
  const d0 = getDb();
  if (input.confirm !== d0.home_public.name) return invalid("confirm");
  const c = await open(input);
  if ("ok" in c) return c;
  const v = currentViewer(d0);
  await makeAuto("before_import");
  const given = await putFiles(c, input.files);
  const missing = await missingPhotos(c.picked, given);
  const author = authorMapper(getDb(), c.same, c.picked.authors, v.role === "owner");
  let narrowed = 0;
  mutate((db) => {
    if (input.mode === "replace") applyReplace(db, c.picked, author);
    else narrowed = applyMerge(db, c.picked, author).narrowed;
    db.backup_log.push({ id: newId("bk"), at: new Date().toISOString(), by: v.id, what: input.mode === "replace" ? "import_replace" : "import_merge" });
    if (input.mode === "replace") pruneNotifyRefs(db); // 사라진 글 · 일정을 가리키는 알림은 같이 지워요(X1-10)
    noteAudit(db, v.id, "backup.import", null, { mode: input.mode }); // 관리 기록 한 줄(서버 문과 같음 · D10-B15 ②)
    noteCoBackup(db, v.id, "import"); // 가져온 글은 알림을 만들지 않고, 공동 작성자가 가져왔다는 것만 주인에게(D8 4-2)
  });
  return done({ mode: input.mode, narrowed, missing_photos: missing, skipped: c.picked.skipped });
}

/* ── 직전 백업으로 되돌리기(D8 5장) ─────────────────────── */

async function loadAuto(id: unknown): Promise<{ row: AutoBackupRow; picked: Picked } | null> {
  if (!okId(id)) return null;
  const row = getDb().auto_backups.find((a) => a.id === id);
  if (!row) return null;
  const blob = await getBlob(autoKey(row.id));
  if (!blob) return null;
  try {
    const raw = JSON.parse(await blob.text()) as { home_id?: unknown; data?: unknown };
    if (raw.home_id !== getDb().home_private.home_id) return null;
    const picked = pickData(raw.data);
    return picked ? { row, picked } : null;
  } catch {
    return null;
  }
}

/** 되돌리기 전 요약 — 두 줄(좁힌 것이 돌아감 · 휴지통이 사라짐 · X1-10) */
export async function backup_restore_preview(id: unknown): Promise<Result<{ at: string; kind: AutoBackupRow["kind"]; widen_back: number; trash_gone: number }>> {
  const g = gate("backup.import");
  if (g) return g;
  const a = await loadAuto(id);
  if (!a) return NOT_FOUND;
  return done({ at: a.row.at, kind: a.row.kind, ...replaceLoss(getDb(), a.picked) });
}

/** 되돌리기 = "지금 홈을 바꾸기"와 같은 길(같은 홈이라 글쓴이는 번호 · 아이디가 같은 사람에게) */
export async function backup_restore(input: unknown): Promise<Result<{ at: string }>> {
  const g = gate("backup.import");
  if (g) return g;
  if (!isObj(input)) return invalid("id");
  const d0 = getDb();
  if (input.confirm !== d0.home_public.name) return invalid("confirm");
  const a = await loadAuto(input.id);
  if (!a) return NOT_FOUND;
  const v = currentViewer(d0);
  await makeAuto("before_import");
  const author = authorMapper(getDb(), true, a.picked.authors, v.role === "owner");
  mutate((db) => {
    applyReplace(db, a.picked, author);
    db.backup_log.push({ id: newId("bk"), at: new Date().toISOString(), by: v.id, what: "restore" });
    pruneNotifyRefs(db);
    noteAudit(db, v.id, "backup.restore", null, { kind: a.row.kind });
    noteCoBackup(db, v.id, "restore");
  });
  return done({ at: a.row.at });
}

/* ── 휴지통 비우기(D2 4-6 · X1-11) ──────────────────────── */

/** 보는 사람에게 보이는 것만 영구 삭제 — 공동 작성자에게 게시판 줄은 남아요 · 되살리기 · 영구 삭제와 같은 지우기 길(write.ts) */
export async function trash_empty(): Promise<Result<{ count: number; kept_boards: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!isOk(can(v, "trash.empty"))) return FORBIDDEN;
  const seen = trashTargets(d).filter((x) => isOk(can(v, "trash.see", x.t)));
  const ids = seen.filter((x) => isOk(can(v, "trash.purge", x.t))).map((x) => x.id);
  const kept = seen.length - ids.length;
  if (!ids.length) return done({ count: 0, kept_boards: kept });
  const r = await trashAct(ids, "trash.purge", false); // 영구 삭제와 같은 지우기 길 · 관리 기록은 "비우기" 한 줄만
  if (!r.ok) return r;
  mutate((db) => noteAudit(db, v.id, "trash.empty", null, { count: r.data.count })); // 휴지통 비우기(D3 4장)
  return done({ count: r.data.count, kept_boards: kept });
}

/** 시험용: 만든 지 n일 지난 것처럼(자동 백업 정리 X1-09) */
export const _autoForTests = { makeAuto, weeklyTick, TRASH_DAYS };
