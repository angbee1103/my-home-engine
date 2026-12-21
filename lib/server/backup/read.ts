import "server-only";
import { BOARD_KINDS, BOARD_KINDS_V1, BOARD_VIEW, BOARD_WRITE, VISIBILITY } from "@/lib/config/keys";
import { APP_NAME_MAX, COMMENT_MAX, FILE_READ_LIMITS, HOME_INTRO_MAX, TITLE_MAX, UPLOAD_MAX } from "@/lib/config/limits";
import { checkHomeName } from "@/lib/data/validate";
import { capThemeWidgets, readPackData, readBackupWidget, type PackFileKind } from "@/lib/pack/themePack";
import { EMPTY_BLOCKS, normalizeBlocks } from "@/lib/richtext/blocks";
import { cleanEntryRow, cleanGmRow } from "@/lib/world/server/backupPlay";
import { WORLD_BACKUP_TABLES, WORLD_DROP_COLS, WORLD_ROW_OK, cleanCharRow, cleanLogRow, cleanMsgRow, cleanRoomRow, cleanWorldRow, voidWaiting } from "@/lib/world/server/backup";
import { SNAPSHOT_FILE_STATES, SNAPSHOT_HOME_DECOR } from "../../../db/snapshot.mjs";
import type { Db, Tx } from "../db";
import { extOf, keyableId } from "../files/keys";

/**
 * 백업의 자료 묶음을 읽고 다듬어요(백엔드 B15 ② · D5 8-6 · 9장 · 15장 G · D7 K4 · K10 · K14).
 *
 * 자료 묶음의 모양 = **표의 칸 그대로**(db/snapshot.mjs — D10-B15 231). 그래서 칸 이름 · 형은 DB에 물어요(칸 목록을 따로 적지 않아요 —
 * 표에 칸이 늘어도 이 파일을 안 고쳐도 돼요). 옛 백업에 없는 칸은 처음 값(DB의 default)이 돼요.
 *
 * 두 갈래(D10-B15 ② 243):
 * - **믿는 묶음**(trusted) = 이 홈의 도장이 맞는 백업 · 이 홈의 자동 백업. 이 홈의 서버가 쓸 때 이미 검사한 줄이라 칸의 형 · 모양만 봐요
 *   (되돌린 뒤 "그대로"여야 해서 — 복원 리허설).
 * - **안 믿는 묶음** = 그 밖(다른 홈 · 도장이 없거나 틀림 · 고친 파일). 형 · 모양 + 화면과 같은 다듬는 함수를 더 지나요:
 *   서식 글(normalizeBlocks) · 테마(readPackData) · 위젯(readBackupWidget) · 홈 이름 · 소개 글.
 * 둘 다: 아는 표 · 아는 칸만 · 사람 쪽 칸(역할 · 맡기기 · 가입 방식 · 손님에게 보이기 · 검색 로봇 · 계정)은 읽지 않아요(K4) ·
 *   파일 표의 올린 사람 · 쓰던 글 칸은 버려요 · 주소 칸은 https만 · 파일 번호는 저장소 자리에 쓸 수 있는 모양만(X1-02 · K14).
 * 맞지 않는 줄은 건너뛰고 세요(skipped). 칸의 값이 형에 안 맞으면 그 칸만 버려서 처음 값이 되고, 처음 값도 없는 칸이면 그 줄을 건너뛰어요.
 */

type Raw = Record<string, unknown>;
/** 백업에 들어가는 표(db/snapshot.mjs의 SNAPSHOT_TABLES와 같은 목록 · 같은 차례 — 시험 restore.test.ts가 견줘요) */
export const BACKUP_TABLES_SERVER = [
  "boards",
  "posts",
  "post_secrets",
  "comments",
  "memo_entries",
  "log_heads",
  "log_chunks",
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
  ...WORLD_BACKUP_TABLES,
  "files",
] as const;
export type Table = (typeof BACKUP_TABLES_SERVER)[number];
export type Author = { id: string; login_id: string; nickname: string };
export type Picked = { rows: Record<Table, Raw[]>; home: Raw; authors: Author[]; skipped: number };

const isObj = (x: unknown): x is Raw => !!x && typeof x === "object" && !Array.isArray(x);
const str = (x: unknown): x is string => typeof x === "string";
const len = (s: string) => [...s].length;
/** 번호 — 가짜 문(lib/data/fake/backupFile.ts okId)과 같은 끝 */
export const okId = (x: unknown): x is string => str(x) && x.length > 0 && x.length <= FILE_READ_LIMITS.id && x !== "__proto__" && x !== "constructor" && x !== "prototype";
const httpsOrEmpty = (x: unknown) => x === null || x === undefined || x === "" || (str(x) && /^https:\/\/[^\s]+$/.test(x) && x.length <= FILE_READ_LIMITS.url);
const HEX = /^#[0-9a-fA-F]{6}$/;
const intOk = (x: unknown) => typeof x === "number" && Number.isInteger(x);

/* ── 칸 목록(DB에 물어요 · 서버가 떠 있는 동안 기억) ─────── */

export type Col = { name: string; type: string; nullable: boolean; hasDefault: boolean };
let colsCache: Map<string, Col[]> | null = null;

export async function tableCols(db: Db | Tx): Promise<Map<string, Col[]>> {
  if (colsCache) return colsCache;
  const rows = (await db`
    select table_name, column_name, data_type, is_nullable, column_default
    from information_schema.columns where table_schema = 'app' and table_name = any(${[...BACKUP_TABLES_SERVER, "home_public"]})
    order by table_name, ordinal_position`) as unknown as Raw[];
  const m = new Map<string, Col[]>();
  for (const r of rows) {
    const t = r.table_name as string;
    if (!m.has(t)) m.set(t, []);
    m.get(t)!.push({ name: r.column_name as string, type: r.data_type as string, nullable: r.is_nullable === "YES", hasDefault: r.column_default !== null });
  }
  colsCache = m;
  return m;
}

/** 백업에서 받지 않는 칸 — 지움 표시 · 파일의 올린 사람 · 쓰던 글(D10-B15 232) */
const DROP_COLS: Record<string, readonly string[]> = { files: ["owner_id", "draft_id"], ...WORLD_DROP_COLS };
const STRIP = new Set(["deleted_at", "deleted_by"]);
/**
 * 지움 표시가 "휴지통"이 아니라 그 줄의 모양인 표 — 세계 대화의 지운 메시지(〈삭제된 메시지예요〉 · deleted_kind와 짝)는 그대로 받아요.
 * 지우면 짝 규칙(w_messages의 "둘 다 있거나 둘 다 없음")에 걸려 가져오기 전체가 멈췄어요(고침 2026-12-19 · D11-W4-3 10-6-3).
 */
const KEEP_DELETED = new Set(["w_messages"]);

/** 칸 하나의 값을 그 형에 맞나 봐요 — 맞으면 그 값, 아니면 undefined(그 칸을 버려요) */
function fitValue(c: Col, v: unknown): unknown {
  if (v === null) return c.nullable ? null : undefined;
  switch (c.type) {
    case "text":
      return str(v) && !v.includes("\u0000") ? v : undefined;
    case "integer":
    case "smallint":
    case "bigint":
      return intOk(v) && Math.abs(v as number) <= Number.MAX_SAFE_INTEGER ? v : undefined;
    case "double precision":
    case "numeric":
      return typeof v === "number" && Number.isFinite(v) ? v : undefined;
    case "boolean":
      return typeof v === "boolean" ? v : undefined;
    case "timestamp with time zone":
      return str(v) && v.length <= 40 && Number.isFinite(Date.parse(v)) ? v : undefined;
    case "ARRAY":
      return Array.isArray(v) && v.length <= 1000 && v.every((x) => str(x) && !x.includes("\u0000")) ? v : undefined;
    case "jsonb":
      return JSON.stringify(v).includes("\\u0000") ? undefined : v;
    default:
      return undefined;
  }
}

/** 줄 하나를 그 표의 칸만으로(형이 맞는 값만) — 처음 값이 없는 칸이 빠지면 null(줄을 건너뜀) */
function fitRow(table: string, cols: Col[], r: Raw): Raw | null {
  const drop = DROP_COLS[table] ?? [];
  const out: Raw = {};
  for (const c of cols) {
    if (drop.includes(c.name)) continue;
    if (STRIP.has(c.name) && !KEEP_DELETED.has(table)) {
      out[c.name] = null;
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(r, c.name)) {
      if (!c.nullable && !c.hasDefault) return null;
      continue;
    }
    const v = fitValue(c, r[c.name]);
    if (v === undefined) {
      if (!c.nullable && !c.hasDefault) return null;
      continue;
    }
    out[c.name] = v;
  }
  return out;
}

/* ── 표마다 꼭 맞아야 하는 것(가짜 문 ROW_OK의 서버 판 — 새면 안 되는 칸 · 주소 · 번호) ─── */

const ROW_OK: Record<Table, (r: Raw) => boolean> = {
  boards: (r) =>
    okId(r.id) &&
    str(r.name) &&
    len(r.name) <= FILE_READ_LIMITS.name &&
    (r.t === "board"
      ? (BOARD_KINDS as readonly unknown[]).includes(r.kind) && (r.view === undefined || (BOARD_VIEW as readonly unknown[]).includes(r.view)) && (r.write === undefined || (BOARD_WRITE as readonly unknown[]).includes(r.write))
      : r.t === "link" && httpsOrEmpty(r.url)),
  posts: (r) => okId(r.id) && okId(r.board_id) && (BOARD_KINDS_V1 as readonly unknown[]).includes(r.kind) && (VISIBILITY as readonly unknown[]).includes(r.vis) && (r.title === undefined || (str(r.title) && len(r.title) <= TITLE_MAX)) && (r.data === undefined || isObj(r.data)),
  post_secrets: (r) => okId(r.post_id) && str(r.pw_hash),
  comments: (r) => okId(r.id) && okId(r.post_id) && (r.body === undefined || (str(r.body) && len(r.body) <= COMMENT_MAX)) && (r.parent_id === undefined || r.parent_id === null || okId(r.parent_id)),
  memo_entries: (r) => okId(r.id) && okId(r.post_id) && (r.photos === undefined || Array.isArray(r.photos)),
  log_heads: (r) => okId(r.post_id),
  log_chunks: (r) => okId(r.post_id) && str(r.tab) && intOk(r.no) && Array.isArray(r.lines),
  log_speakers: (r) => okId(r.id) && okId(r.board_id) && (r.post_id === undefined || r.post_id === null || okId(r.post_id)) && str(r.color) && HEX.test(r.color),
  post_links: (r) => okId(r.a) && okId(r.b) && (r.kind === "related" || r.kind === "card_log" || r.kind === "version"),
  themes: (r) => okId(r.id) && str(r.name) && isObj(r.colors),
  widgets: (r) => okId(r.id) && okId(r.theme_id) && str(r.kind),
  placed_stickers: (r) => okId(r.id) && okId(r.theme_id) && okId(r.sticker_id),
  calendar_events: (r) => okId(r.id) && str(r.name) && str(r.start_day),
  calendar_colors: (r) => intOk(r.i) && str(r.color) && HEX.test(r.color),
  calendar_stickers: (r) => str(r.day) && str(r.sticker),
  calendar_memos: (r) => str(r.month) && str(r.body),
  ddays: (r) => okId(r.id) && str(r.name) && str(r.since),
  link_banners: (r) => okId(r.id) && httpsOrEmpty(r.url),
  stickers: (r) => okId(r.id) && isObj(r.img),
  color_sets: (r) => okId(r.id) && str(r.name) && isObj(r.colors),
  ...WORLD_ROW_OK,
  files: (r) =>
    okId(r.id) &&
    keyableId(r.id as string) &&
    (SNAPSHOT_FILE_STATES as readonly unknown[]).includes(r.state) &&
    str(r.type) &&
    extOf(r.type) !== null &&
    typeof r.bytes === "number" &&
    r.bytes >= 0 &&
    r.bytes <= UPLOAD_MAX.videoBytes &&
    (r.state !== "post" || okId(r.post_id)) &&
    // 세계의 파일에는 세계 번호가 꼭 · 홈의 파일에는 없어야 해요(0018의 검사와 같은 뜻)
    (String(r.state).startsWith("w_") ? okId(r.world_id) : r.world_id === undefined || r.world_id === null),
};

/* ── 안 믿는 묶음만: 화면과 같은 다듬는 함수 ─────────────── */

/** 값 속의 서식 글({ v: 1, blocks })을 모두 화면의 다듬는 함수로(모르는 조각 · 위험한 링크는 빠져요 — L5 · K10) */
function cleanRich(v: unknown, depth = 0): unknown {
  if (depth > 40) return null;
  if (Array.isArray(v)) return v.map((x) => cleanRich(x, depth + 1));
  if (!isObj(v)) return v;
  if (v.v === 1 && Array.isArray(v.blocks)) return normalizeBlocks(v, "full", { video: true }) ?? EMPTY_BLOCKS;
  const out: Raw = {};
  for (const [k, x] of Object.entries(v)) out[k] = cleanRich(x, depth + 1);
  return out;
}

/** 파일 종류 → 팩의 갈래(테마 다듬기에 넘겨요 — 그림 칸에는 그림 파일만 · 글꼴 칸에는 글꼴만) */
function fileKindOf(type: string): PackFileKind | null {
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("font/")) return "font";
  if (type.startsWith("audio/")) return "sfx";
  return null;
}

/* ── 읽기 ──────────────────────────────────────────────── */

/**
 * 자료 묶음을 다듬어요. 모양이 아예 틀리면(객체가 아님 · 아는 표가 하나도 없음) null.
 * cols = tableCols()의 답. trusted = 위의 "믿는 묶음".
 */
export function pickBackup(raw: unknown, cols: Map<string, Col[]>, trusted: boolean): Picked | null {
  if (!isObj(raw)) return null;
  if (!BACKUP_TABLES_SERVER.some((t) => Array.isArray(raw[t]))) return null;
  let skipped = 0;
  const rows = {} as Record<Table, Raw[]>;
  for (const t of BACKUP_TABLES_SERVER) {
    const list = Array.isArray(raw[t]) ? (raw[t] as unknown[]) : [];
    const tc = cols.get(t) ?? [];
    const out: Raw[] = [];
    for (const r of list) {
      if (!isObj(r) || !ROW_OK[t](r)) {
        skipped++;
        continue;
      }
      const fit = fitRow(t, tc, r);
      if (!fit) {
        skipped++;
        continue;
      }
      out.push(fit);
    }
    rows[t] = out;
  }
  // 모르는 표 이름(가짜 자료의 log_lines · 앞으로 생길 표)은 건너뛰고 세요
  for (const k of Object.keys(raw)) if (!(BACKUP_TABLES_SERVER as readonly string[]).includes(k) && k !== "home" && k !== "authors" && Array.isArray(raw[k])) skipped += (raw[k] as unknown[]).length || 1;

  // 위젯 종류를 모르면 건너뛰어요(믿는 묶음도 — 엔진에서 종류를 뺐을 수 있어요)
  const widgets: Raw[] = [];
  for (const w of rows.widgets) {
    const fixed = readBackupWidget(w);
    if (!fixed) {
      skipped++;
      continue;
    }
    widgets.push(trusted ? w : { ...w, ...fixed, cfg: cleanRich(fixed.cfg) });
  }
  // 다른 홈의 파일은 테마 하나에 THEME_WIDGETS_MAX개까지만(넘는 줄은 건너뛰고 세요 — 이 홈이 만든 백업은 그대로 · 27 문서 8장 ⑥)
  const capped = trusted ? { kept: widgets, cut: 0 } : capThemeWidgets(widgets);
  skipped += capped.cut;
  rows.widgets = capped.kept;

  if (!trusted) {
    const decorKind = new Map<string, PackFileKind>();
    for (const f of rows.files) {
      const k = fileKindOf(String(f.type));
      if (k) decorKind.set(String(f.id), k);
    }
    // 테마 = 테마 팩을 가져올 때와 같은 다듬는 함수(색 · 글꼴 · 바탕 · 브금 · 효과 — 그림 칸에는 이 백업 안의 그림만)
    rows.themes = rows.themes.flatMap((t) => {
      const got = readPackData({ theme: t, widgets: [], stickers: [], placed_stickers: [] }, (id) => (decorKind.has(id) ? { id, kind: decorKind.get(id)! } : null), String(t.name));
      if (!got) {
        skipped++;
        return [];
      }
      const { name, colors, font, shadow, wall, icon_size, fx, cursor, bgm, sfx, sfx_file } = got.theme;
      return [{ ...t, name, colors, font, shadow, wall, icon_size, fx, cursor, bgm, sfx, sfx_file, v: 1 }];
    });
    // 서식 글이 들어가는 칸
    for (const p of rows.posts) {
      if (p.data !== undefined) p.data = cleanRich(p.data);
      if (p.cover !== undefined) p.cover = cleanRich(p.cover);
    }
    for (const e of rows.memo_entries) if (e.body !== undefined) e.body = cleanRich(e.body);
    for (const b of rows.boards) if (b.t === "link") b.kind = null;
    rows.w_worlds = rows.w_worlds.map(cleanWorldRow);
    rows.w_characters = rows.w_characters.map(cleanCharRow);
    rows.w_rooms = rows.w_rooms.map(cleanRoomRow);
    rows.w_messages = rows.w_messages.map(cleanMsgRow);
    rows.w_gm_log = rows.w_gm_log.map(cleanLogRow);
    rows.w_entries = rows.w_entries.map(cleanEntryRow);
    rows.w_message_gm = rows.w_message_gm.map(cleanGmRow);
  } else {
    // 이 홈의 백업도 기다리던 교환 카드는 "저절로 취소됨"으로(잠금 표는 백업에 없어요 — W3-②)
    rows.w_messages = rows.w_messages.map(voidWaiting);
  }

  // 홈 꾸밈 칸만(사람 쪽 · 문 여닫는 칸은 안 읽어요 — K4)
  const home: Raw = {};
  const h = isObj(raw.home) ? raw.home : {};
  const hc = new Map((cols.get("home_public") ?? []).map((c) => [c.name, c]));
  for (const k of SNAPSHOT_HOME_DECOR) {
    const c = hc.get(k);
    if (!c || h[k] === undefined) continue;
    const v = fitValue(c, h[k]);
    if (v === undefined) continue;
    home[k] = v;
  }
  if (!trusted) {
    if (home.name !== undefined) {
      const n = checkHomeName(home.name);
      if (n.ok) home.name = n.value;
      else delete home.name;
    }
    for (const [k, max] of [
      ["name_en", 40],
      ["intro", HOME_INTRO_MAX],
      ["app_name", APP_NAME_MAX],
    ] as const)
      if (str(home[k]) && len(home[k] as string) > max) home[k] = [...(home[k] as string)].slice(0, max).join("");
    for (const k of ["logo", "tab_icon", "app_icon", "my_banner"]) if (home[k] !== undefined && home[k] !== null && !(isObj(home[k]) && Object.keys(home[k] as Raw).every((x) => x === "file" || x === "name") && okId((home[k] as Raw).file))) delete home[k];
  }

  const authors: Author[] = (Array.isArray(raw.authors) ? raw.authors : [])
    .filter((a): a is Author => isObj(a) && okId(a.id) && str(a.login_id) && a.login_id.length <= 60 && str(a.nickname))
    .map((a) => ({ id: a.id, login_id: a.login_id.toLowerCase(), nickname: [...a.nickname].slice(0, 40).join("") }));
  return { rows, home, authors, skipped };
}

/**
 * 파일 번호 바꾸기 — 백업 안의 사진 X를 이번에 올린 파일 L로 받을 때, 자료 묶음 안에서 X를 가리키는 값을 모두 L로(jsonb 칸만 · 글자 그대로 같은 값만).
 * 그림 가리키기는 `{ file: "번호" }` 모양이라 jsonb 칸 속 글자 값으로만 나와요(lib/media/refs).
 */
export function remapFiles(p: Picked, cols: Map<string, Col[]>, to: Map<string, string>): void {
  if (!to.size) return;
  const walk = (v: unknown): unknown => {
    if (str(v)) return to.get(v) ?? v;
    if (Array.isArray(v)) return v.map(walk);
    if (isObj(v)) {
      const out: Raw = {};
      for (const [k, x] of Object.entries(v)) out[k] = walk(x);
      return out;
    }
    return v;
  };
  for (const t of BACKUP_TABLES_SERVER) {
    if (t === "files") continue;
    const json = (cols.get(t) ?? []).filter((c) => c.type === "jsonb").map((c) => c.name);
    for (const r of p.rows[t]) for (const k of json) if (r[k] !== undefined) r[k] = walk(r[k]);
  }
  for (const k of ["logo", "tab_icon", "app_icon", "my_banner"]) if (p.home[k] !== undefined) p.home[k] = walk(p.home[k]);
}
