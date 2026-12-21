/**
 * 백업 파일의 자료 묶음 — 들어가는 표 · 칸, 그리고 **받은 파일을 읽는 검사**(D5 8-2 · 8-6 · 9장).
 * 파일은 믿지 않아요 — 아는 표 · 칸 모양만 받고 사람 쪽 칸은 읽지 않아요. backup.ts가 만들기 · 가져오기에 써요.
 * F23 가-10에서 backup.ts를 나눴어요.
 */

import { BOARD_KINDS_V1, BOARD_VIEW, BOARD_WRITE, FILE_MAGIC, VISIBILITY } from "@/lib/config/keys";
import { COMMENT_MAX, FILE_READ_LIMITS, FILE_SPEC, TITLE_MAX, UPLOAD_MAX } from "@/lib/config/limits";
import type { BackupManifest } from "../types";

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const str = (x: unknown): x is string => typeof x === "string";

/* ── 백업에 들어가는 표 (D5 8-2 · 15장 B) ───────────────── */

/** 파일에 들어가는 표 — 이 밖의 이름은 가져올 때 건너뛰어요 */
export const BACKUP_TABLES = [
  "boards",
  "posts",
  "post_secrets",
  "comments",
  "memo_entries",
  "log_lines",
  "log_speakers",
  "post_links",
  "themes",
  "widgets",
  "placed_stickers",
  "calendar_events",
  "calendar_colors",
  "calendar_stickers",
  "calendar_memos",
  "ddays",
  "link_banners",
  "stickers",
  "color_sets",
  "files",
] as const;
export type Table = (typeof BACKUP_TABLES)[number];
/** 홈 공개 설정의 꾸밈 칸만(문 여닫는 칸 · 손님에게 보이기는 안 넣어요 — D5 2장 4번 · 8-2) */
export const HOME_DECOR = ["name", "name_en", "intro", "logo", "tab_icon", "app_name", "app_icon", "motion_off", "main_theme", "my_banner"] as const;
/** 글에 붙은 파일 · 꾸밈 파일 · 얼굴 · 디데이 사진(쓰던 글 · 올리는 중 · 임시 파일은 안 넣어요) */
export const FILE_KEEP = new Set(["post", "decor", "face", "dday"]);

export type Rows = Record<Table, Record<string, unknown>[]>;

/* ── 가져오기 ───────────────────────────────────────────── */

export type Picked = { rows: Rows; home: Record<string, unknown>; authors: { id: string; login_id: string; nickname: string }[]; skipped: number };

export const okId = (x: unknown): x is string => str(x) && x.length > 0 && x.length <= FILE_READ_LIMITS.id && x !== "__proto__" && x !== "constructor" && x !== "prototype";
const httpsOrEmpty = (x: unknown) => x === null || x === "" || (str(x) && /^https:\/\/[^\s]+$/.test(x) && x.length <= FILE_READ_LIMITS.url);

/**
 * 표마다 꼭 맞아야 하는 모양(D5 9장 6 · 7번) — 맞지 않는 줄은 건너뛰고 세요.
 * 진짜 서버는 화면 저장과 같은 검사 함수(스키마)를 지나요(D5 15장 G) — 가짜는 사람 쪽 · 권한 · 주소처럼 새면 안 되는 칸을 봐요.
 */
const ROW_OK: Record<Table, (r: Record<string, unknown>) => boolean> = {
  boards: (r) =>
    okId(r.id) &&
    (r.t === "board" ? (BOARD_KINDS_V1 as readonly unknown[]).includes(r.kind) && (BOARD_VIEW as readonly unknown[]).includes(r.view) && (BOARD_WRITE as readonly unknown[]).includes(r.write) : r.t === "link" && httpsOrEmpty(r.url)) &&
    str(r.name) &&
    [...r.name].length <= FILE_READ_LIMITS.name,
  posts: (r) => okId(r.id) && okId(r.board_id) && (BOARD_KINDS_V1 as readonly unknown[]).includes(r.kind) && (VISIBILITY as readonly unknown[]).includes(r.vis) && str(r.title) && [...r.title].length <= TITLE_MAX && isObj(r.data) && Array.isArray(r.tags) && str(r.created_at),
  post_secrets: (r) => okId(r.post_id) && str(r.pw) && typeof r.rev === "number",
  comments: (r) => okId(r.id) && okId(r.post_id) && str(r.body) && [...r.body].length <= COMMENT_MAX && (r.parent_id === null || okId(r.parent_id)),
  memo_entries: (r) => okId(r.id) && okId(r.post_id) && Array.isArray(r.photos),
  log_lines: (r) => okId(r.post_id) && typeof r.ord === "number",
  log_speakers: (r) => okId(r.id) && okId(r.board_id),
  post_links: (r) => okId(r.a) && okId(r.b) && (r.kind === "related" || r.kind === "card_log" || r.kind === "version"),
  themes: (r) => okId(r.id) && str(r.name) && isObj(r.colors),
  widgets: (r) => okId(r.id) && okId(r.theme_id) && str(r.kind),
  placed_stickers: (r) => okId(r.id) && okId(r.theme_id) && okId(r.sticker_id),
  calendar_events: (r) => okId(r.id) && str(r.name) && str(r.start),
  calendar_colors: (r) => typeof r.i === "number" && str(r.color) && /^#[0-9a-fA-F]{6}$/.test(r.color),
  calendar_stickers: (r) => str(r.date) && str(r.sticker),
  calendar_memos: (r) => str(r.month) && str(r.body),
  ddays: (r) => okId(r.id) && str(r.name) && str(r.since),
  link_banners: (r) => okId(r.id) && str(r.name) && httpsOrEmpty(r.url),
  stickers: (r) => okId(r.id) && isObj(r.img),
  color_sets: (r) => okId(r.id) && str(r.name) && isObj(r.colors),
  files: (r) => okId(r.id) && str(r.state) && FILE_KEEP.has(r.state) && str(r.type) && typeof r.bytes === "number" && r.bytes >= 0 && r.bytes <= UPLOAD_MAX.videoBytes,
};

/** 파일의 자료 묶음을 다듬어요 — 아는 표 · 맞는 줄만 · 지움 표시는 떼고 · 사람 쪽 칸은 안 읽어요 */
export function pickData(raw: unknown): Picked | null {
  if (!isObj(raw)) return null;
  let skipped = 0;
  const rows = {} as Rows;
  for (const t of BACKUP_TABLES) {
    const list = Array.isArray(raw[t]) ? (raw[t] as unknown[]) : [];
    const ok: Record<string, unknown>[] = [];
    for (const r of list) {
      if (!isObj(r) || !ROW_OK[t](r)) {
        skipped++;
        continue;
      }
      const clean: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(r)) if (k !== "__proto__" && k !== "constructor") clean[k] = val;
      if ("deleted_at" in clean) clean.deleted_at = null;
      if ("deleted_by" in clean) clean.deleted_by = null;
      ok.push(clean);
    }
    rows[t] = ok;
  }
  for (const k of Object.keys(raw)) if (!(BACKUP_TABLES as readonly string[]).includes(k) && k !== "home" && k !== "authors") skipped++;
  const home: Record<string, unknown> = {};
  if (isObj(raw.home)) for (const k of HOME_DECOR) if (raw.home[k] !== undefined) home[k] = raw.home[k];
  const authors = (Array.isArray(raw.authors) ? raw.authors : []).filter((a): a is { id: string; login_id: string; nickname: string } => isObj(a) && okId(a.id) && str(a.login_id) && str(a.nickname)).map((a) => ({ id: a.id, login_id: a.login_id.toLowerCase(), nickname: a.nickname }));
  return { rows, home, authors, skipped };
}

export function readManifest(raw: unknown): BackupManifest | null {
  if (!isObj(raw) || raw.magic !== FILE_MAGIC || raw.kind !== "backup" || !str(raw.spec) || !str(raw.home_id) || !str(raw.made_at) || !str(raw.seal)) return null;
  if (raw.spec.split(".")[0] !== FILE_SPEC.split(".")[0]) return null;
  const files = (Array.isArray(raw.files) ? raw.files : []).filter((f): f is BackupManifest["files"][number] => isObj(f) && okId(f.id) && str(f.path) && str(f.type) && typeof f.bytes === "number" && str(f.sha256));
  const c = isObj(raw.counts) ? raw.counts : {};
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? Math.max(0, Math.floor(x)) : 0);
  return {
    magic: FILE_MAGIC,
    kind: "backup",
    spec: raw.spec,
    engine_min: str(raw.engine_min) ? raw.engine_min : "0.0.0",
    made_with: str(raw.made_with) ? raw.made_with.slice(0, FILE_READ_LIMITS.madeWith) : "",
    made_at: raw.made_at,
    title: str(raw.title) ? raw.title.slice(0, FILE_READ_LIMITS.title) : "",
    home_id: raw.home_id,
    counts: { boards: n(c.boards), posts: n(c.posts), photos: n(c.photos), themes: n(c.themes), members: n(c.members) },
    files,
    seal: raw.seal,
  };
}
