/**
 * 테마 팩(.theme) — 내보내기 · 가져오기의 모양과 검사(F20 ② · D5 2장 · 4장 · 5장 · 9장 · 15장 A · B · G).
 *
 * 파일 = zip 하나: `manifest.json`(겉봉) · `theme.json`(테마 한 벌 + 위젯 + 붙인 스티커 + 그 스티커 그림) · `files/<번호>.<확장자>`.
 * 값만 담아요(코드 · CSS 없음). 화면과 문이 이 파일의 함수를 같이 써요 — 진짜 검사는 늘 문(서버)이 한 번 더 해요.
 *
 * 안 들어가는 것(D5 5-2): 대표 테마인지 · 지난 배치 · 휴지통 위젯 · 앨범에서 고른 사진 · 주소 전부(홈 브금의 유튜브 주소만 예외) ·
 * 모든 테마가 같이 쓰는 기록(일정 · 디데이 · 배너 링크 · 컬러 세트 · 투두 항목) · 어느 게시판과 이어졌는지 · 손님에게 보이기 · 홈 이름 · 로고.
 * 파일 번호는 팩 안의 번호(f1 · f2 …)로 바꿔 넣어요(이 홈의 안쪽 번호가 밖으로 안 나가게).
 */

import { BACKGROUNDS, BGM_REPEAT, BGM_START, SFX_KEYS, SHADOWS, THEME_COLOR_KEYS, type WidgetKind } from "@/lib/config/keys";
import { ENGINE_VERSION } from "@/lib/config/keys";
import { CREDIT_MAX, FILE_SPEC, PACK_MAX, STICKER_PLACE, THEME_BGM, THEME_NAME_MAX, THEME_WIDGETS_MAX, WALL_PHOTOS_MAX } from "@/lib/config/limits";
import type { PlacedStickerRow, StickerRow, ThemeFont, ThemeRow, WidgetRow } from "@/lib/data/types";
import { byStickerOrd } from "@/lib/data/stickerInput";
import { readCursor, readScreenFx } from "@/lib/effects/config";
import { cleanGoogleName, fontFileLabel } from "@/lib/media/fonts";
import { readIconSize } from "@/lib/shell/iconSize";
import { readWallLook } from "@/lib/shell/wallLook";
import { bgmSource } from "@/lib/media/youtube";
import { FALLBACK_COLORS } from "@/lib/shell/theme";
import { readCalendar } from "@/lib/widgets/calendarCfg";
import { checkColors } from "@/lib/widgets/colors";
import { readBanner, readDday, readGallery } from "@/lib/widgets/content";
import { readBgm, readThemeW, readTodoW } from "@/lib/widgets/f18Cfg";
import { readLinks, readNotice } from "@/lib/widgets/f18bCfg";
import { readPopup, readQuote } from "@/lib/widgets/f19Cfg";
import { clampWidth, firstLayout, isKind, safeLayout } from "@/lib/widgets/kinds";

export const PACK_MAGIC = "HOMEFILE";
export const PACK_EXT = ".theme";
/** 팩 안 파일 이름 허용 목록(D5 15장 G) */
export const PACK_NAME = /^files\/f[0-9]{1,4}\.(png|jpg|gif|webp|woff2|ttf|mp3|ogg)$/;
export const packNameOk = (n: string) => n === "manifest.json" || n === "theme.json" || PACK_NAME.test(n);

export type PackCredit = { by: string; terms: string; from: string };
export type PackFileKind = "image" | "font" | "sfx";
export type PackFile = { id: string; path: string; kind: PackFileKind; type: string; bytes: number; sha256: string };
export type PackManifest = {
  magic: typeof PACK_MAGIC;
  kind: "theme";
  spec: string;
  engine_min: string;
  made_with: string;
  made_at: string;
  title: string;
  credit: PackCredit;
  files: PackFile[];
};

type Ref = { file: string };
export type PackSticker = { id: string; img: Ref; name: string };
export type PackPlaced = { sticker: string; x: number; y: number; w: number; rot: number; flip: boolean; z: number };
export type PackWidget = Pick<WidgetRow, "kind" | "layout" | "name" | "out" | "x" | "y" | "w" | "z" | "color_mode" | "colors" | "on_mobile" | "mobile_ord" | "cfg" | "cfg_v">;
export type PackTheme = Omit<ThemeRow, "id" | "ord">;
export type PackData = { v: 1; theme: PackTheme; widgets: PackWidget[]; placed_stickers: PackPlaced[]; stickers: PackSticker[] };

/** 문 theme_export · theme_import의 답 */
export type ThemeExport = { data: PackData; title: string; files: { packId: string; fileId: string; kind: PackFileKind; type: string; name: string }[]; dropped: PackDropped };
export type ThemeImported = { theme: ThemeRow; notes: PackNote[] };

/** 내보낼 때 빠진 것(알림 — D5 5-1 "앨범에서 고른 사진 N장과 주소 N개는 팩에 안 들어가요") */
export type PackDropped = { album: number; urls: number; boards: number };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const len = (s: string) => [...s].length;
const cut = (s: string, n: number) => [...s].slice(0, n).join("");
const clampInt = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d);
const HEX = /^#[0-9a-fA-F]{6}$/;

/* ── 파일 번호 바꾸기(그림 · 글꼴 · 소리 가리키기) ─────────────────── */

/**
 * 값 속의 그림 가리키기를 모두 바꿔요: `{ file }` → fn이 주는 새 번호(null이면 뺌) · `{ album_post }` → 늘 뺌(onAlbum으로 셈).
 * 배열에서 빠진 것은 지우고, 객체 칸이면 null로 둬요(읽는 함수가 처음 값으로 바꿔요).
 */
export function mapRefs(v: unknown, fn: (file: string) => string | null, onAlbum: () => void = () => undefined): unknown {
  if (Array.isArray(v)) return v.map((x) => mapRefs(x, fn, onAlbum)).filter((x) => x !== null);
  if (!isObj(v)) return v;
  const keys = Object.keys(v);
  if (keys.length === 1 && typeof v.album_post === "string") {
    onAlbum();
    return null;
  }
  if (typeof v.file === "string" && keys.every((k) => k === "file" || k === "name")) {
    const n = fn(v.file);
    return n === null ? null : { ...v, file: n };
  }
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) out[k] = mapRefs(x, fn, onAlbum);
  return out;
}

/** 위젯 cfg에서 이 홈에만 뜻이 있는 것을 빼요 — 주소 · 게시판 연결 · 디데이(D5 5-2 · 6장 표의 "빠지는 것") */
function stripCfg(kind: WidgetKind, cfg: Record<string, unknown>, themeId: string, dropped: PackDropped): Record<string, unknown> {
  const c = structuredClone(cfg);
  if (kind === "banner" && Array.isArray(c.slides)) {
    for (const s of c.slides) if (isObj(s) && typeof s.link === "string" && s.link) {
      s.link = "";
      dropped.urls++;
    }
  }
  if (kind === "notice" && Array.isArray(c.msgs)) {
    for (const m of c.msgs) if (isObj(m) && typeof m.link === "string" && m.link) {
      m.link = "";
      dropped.urls++;
    }
  }
  if ((kind === "gallery" || kind === "calendar" || kind === "todo") && typeof c.board === "string" && c.board) {
    c.board = kind === "todo" ? null : "";
    dropped.boards++;
  }
  if (kind === "dday") {
    c.show = [];
    c.photo = {};
  }
  if (kind === "theme" && isObj(c.pics)) {
    // 테마마다의 사진 — 이 테마 것만 "self"로(받는 홈에서 새 테마 번호로 바꿔요)
    const own = c.pics[themeId];
    c.pics = own ? { self: own } : {};
  }
  return c;
}

/**
 * 내보내기 — 테마 한 벌 + 그 테마의 위젯(꺼낸 것 · 넣어 둔 것) + 그 테마의 스티커 보관함 · 붙인 스티커와 그 그림 → 팩 자료.
 * fileOk(번호, 종류) = 이 파일을 팩에 넣어도 되나(꾸밈 파일인가) — 아니면 그 칸을 비워요.
 */
export function exportPack(input: {
  theme: ThemeRow;
  widgets: WidgetRow[];
  placed: PlacedStickerRow[];
  stickers: StickerRow[];
  fileOk: (id: string) => PackFileKind | null;
}): { data: PackData; files: { packId: string; fileId: string; kind: PackFileKind }[]; dropped: PackDropped } {
  const dropped: PackDropped = { album: 0, urls: 0, boards: 0 };
  const files: { packId: string; fileId: string; kind: PackFileKind }[] = [];
  const idOf = (fileId: string) => {
    const kind = input.fileOk(fileId);
    if (!kind) return null;
    const had = files.find((f) => f.fileId === fileId);
    if (had) return had.packId;
    const packId = `f${files.length + 1}`;
    files.push({ packId, fileId, kind });
    return packId;
  };
  const map = <T>(v: T) => mapRefs(v, idOf, () => dropped.album++) as T;
  const { id: _id, ord: _ord, ...rest } = input.theme;
  void _id;
  void _ord;
  const theme = map(structuredClone(rest)) as PackTheme;
  const widgets = input.widgets
    .filter((w) => w.theme_id === input.theme.id && w.deleted_at === null)
    .map((w) => {
      const cfg = map(stripCfg(w.kind, w.cfg ?? {}, input.theme.id, dropped));
      return { kind: w.kind, layout: w.layout, name: w.name, out: w.out, x: w.x, y: w.y, w: w.w, z: w.z, color_mode: w.color_mode, colors: w.colors, on_mobile: w.on_mobile, mobile_ord: w.mobile_ord, cfg, cfg_v: w.cfg_v } as PackWidget;
    });
  // 스티커 보관함(테마마다 — D10-B12 190)의 스티커 전부(보관함 차례) + 그 테마에 붙인 스티커
  const stickers: PackSticker[] = [];
  for (const s of input.stickers.filter((x) => x.theme_id === input.theme.id).sort(byStickerOrd)) {
    const img = map(s.img) as Ref | null;
    if (!img) continue; // 앨범 글 사진으로 만든 스티커는 안 들어가요
    stickers.push({ id: `s${stickers.length + 1}`, img, name: `s:${s.id}` });
  }
  const placedOut: PackPlaced[] = [];
  for (const p of input.placed.filter((x) => x.theme_id === input.theme.id)) {
    const ps = stickers.find((x) => x.name === `s:${p.sticker_id}`);
    if (!ps) continue;
    placedOut.push({ sticker: ps.id, x: p.x, y: p.y, w: p.w, rot: p.rot, flip: p.flip, z: p.z });
  }
  // 스티커 이름 칸을 원래 이름으로(안쪽 번호를 이름에 남기지 않게)
  for (const ps of stickers) ps.name = input.stickers.find((x) => `s:${x.id}` === ps.name)?.name ?? "";
  return { data: { v: 1, theme, widgets, placed_stickers: placedOut, stickers }, files, dropped };
}

/** 만든 사람 · 이용 조건 · 받은 곳(D5 4-1 · 12장 ① — 비워도 됨 · 글자로만 보여요) */
export function cleanCredit(raw: unknown): PackCredit {
  const o = isObj(raw) ? raw : {};
  const one = (v: unknown, n: number) => (typeof v === "string" ? cut(v.replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, " ").trim(), n) : "");
  return { by: one(o.by, CREDIT_MAX.by), terms: one(o.terms, CREDIT_MAX.terms), from: one(o.from, CREDIT_MAX.from) };
}

/* ── 가져오기: 겉봉 ───────────────────────────────────────── */

const major = (v: string) => Number(v.split(".")[0]);
/** a < b ? (x.y.z) */
export function versionLess(a: string, b: string): boolean {
  const pa = a.split(".").map((x) => Number(x) || 0);
  const pb = b.split(".").map((x) => Number(x) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0);
  return false;
}

export type ManifestCheck = { ok: true; value: PackManifest } | { ok: false; why: "magic" | "spec" | "engine" | "files"; need?: string };

/** 겉봉 검사(D5 4-2 · 9장 5번) — 하나라도 틀리면 하나도 안 가져와요 */
export function checkManifest(raw: unknown): ManifestCheck {
  if (!isObj(raw) || raw.magic !== PACK_MAGIC || raw.kind !== "theme") return { ok: false, why: "magic" };
  if (typeof raw.spec !== "string" || major(raw.spec) !== major(FILE_SPEC)) return { ok: false, why: "spec" };
  const need = typeof raw.engine_min === "string" ? raw.engine_min : "0.0.0";
  if (versionLess(ENGINE_VERSION, need)) return { ok: false, why: "engine", need };
  if (!Array.isArray(raw.files) || raw.files.length > PACK_MAX.files) return { ok: false, why: "files" };
  const files: PackFile[] = [];
  for (const f of raw.files) {
    if (!isObj(f) || typeof f.id !== "string" || !/^f[0-9]{1,4}$/.test(f.id) || typeof f.path !== "string" || !PACK_NAME.test(f.path)) continue;
    if (f.kind !== "image" && f.kind !== "font" && f.kind !== "sfx") continue;
    if (typeof f.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(f.sha256)) continue;
    files.push({ id: f.id, path: f.path, kind: f.kind, type: typeof f.type === "string" ? f.type : "", bytes: clampInt(f.bytes, 0, PACK_MAX.bytes, 0), sha256: f.sha256 });
  }
  const title = typeof raw.title === "string" ? cut(raw.title.trim(), THEME_NAME_MAX) : "";
  return {
    ok: true,
    value: {
      magic: PACK_MAGIC,
      kind: "theme",
      spec: raw.spec,
      engine_min: need,
      made_with: typeof raw.made_with === "string" ? cut(raw.made_with, 20) : "",
      made_at: typeof raw.made_at === "string" ? cut(raw.made_at, 40) : "",
      title,
      credit: cleanCredit(raw.credit),
      files,
    },
  };
}

/** JSON 읽기 — 길이 · 깊이 끝(D5 15장 G "JSON은 깊이 · 길이 상한") */
export function safeJson(text: string, maxLen = 2_000_000, maxDepth = 24): unknown {
  if (text.length > maxLen) return null;
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return null;
  }
  const deep = (x: unknown, d: number): boolean => {
    if (d > maxDepth) return true;
    if (Array.isArray(x)) return x.some((y) => deep(y, d + 1));
    if (isObj(x)) return Object.values(x).some((y) => deep(y, d + 1));
    return false;
  };
  return deep(v, 0) ? null : v;
}

/* ── 가져오기: 안의 값(화면의 요약과 문이 같은 함수로 다듬어요) ───────────── */

export type PackNote =
  | { kind: "widget_kind"; what: string }
  | { kind: "layout"; what: string }
  | { kind: "effects"; n: number }
  | { kind: "files"; n: number }
  | { kind: "stickers"; n: number }
  | { kind: "widgets"; n: number };

/** 위젯 종류마다 너그럽게 읽기(모르는 값은 처음 값 — D5 2장 5 · 6번) */
function readCfgOf(kind: WidgetKind, raw: unknown): Record<string, unknown> {
  const r: Record<WidgetKind, (x: unknown) => unknown> = {
    banner: readBanner,
    gallery: readGallery,
    dday: readDday,
    calendar: readCalendar,
    bgm: readBgm,
    notice: readNotice,
    links: readLinks,
    todo: readTodoW,
    theme: readThemeW,
    quote: readQuote,
    stickers: () => ({}),
    popup: readPopup,
  };
  return structuredClone(r[kind](raw)) as Record<string, unknown>;
}

function readFont(v: unknown, fileOk: (id: string) => boolean): ThemeFont {
  if (typeof v === "string") return (["sans", "serif", "hand", "dot"] as const).includes(v as "sans") ? (v as ThemeFont) : "sans";
  if (isObj(v)) {
    if (typeof v.google === "string") {
      const g = cleanGoogleName(v.google);
      if (g) return { google: g };
    }
    if (typeof v.file === "string" && fileOk(v.file)) return { file: v.file, name: fontFileLabel(v.name) };
  }
  return "sans";
}

/**
 * 팩 자료를 이 홈의 모양으로 다듬어요. files(팩 번호 → 이 홈의 파일 번호 · 그 종류) — 없거나 종류가 다른 그림은 그 칸을 비워요.
 * 돌려주는 위젯 · 스티커 · 붙인 스티커는 번호 없는 줄이에요(문이 새 번호를 붙여요). notes = 끝에 한 줄씩 알릴 것(D5 5-5).
 */
export function readPackData(
  raw: unknown,
  files: (packId: string) => { id: string; kind: PackFileKind } | null,
  title: string,
): { theme: PackTheme; widgets: PackWidget[]; stickers: PackSticker[]; placed: PackPlaced[]; notes: PackNote[] } | null {
  if (!isObj(raw) || !isObj(raw.theme)) return null;
  const notes: PackNote[] = [];
  let lostFiles = 0;
  const kindOf = new Map<string, PackFileKind>();
  const fn = (packId: string) => {
    const f = files(packId);
    if (!f) {
      lostFiles++;
      return null;
    }
    kindOf.set(f.id, f.kind);
    return f.id;
  };
  const data = mapRefs(raw, fn) as Record<string, unknown>;
  const t = isObj(data.theme) ? data.theme : {};
  const isKindOf = (id: unknown, k: PackFileKind) => typeof id === "string" && kindOf.get(id) === k;
  const imgRef = (v: unknown): Ref | null => (isObj(v) && isKindOf(v.file, "image") ? { file: v.file as string } : null);

  const c = isObj(t.colors) ? t.colors : {};
  const colors = Object.fromEntries(THEME_COLOR_KEYS.map((k) => [k, typeof c[k] === "string" && HEX.test(c[k] as string) ? (c[k] as string).toLowerCase() : FALLBACK_COLORS[k]])) as ThemeRow["colors"];
  const f = isObj(t.font) ? t.font : {};
  const fontOk = (id: string) => isKindOf(id, "font");
  const wall = isObj(t.wall) ? t.wall : {};
  const photos = (Array.isArray(wall.photos) ? wall.photos : []).map(imgRef).filter((x): x is Ref => !!x).slice(0, WALL_PHOTOS_MAX);
  const bgm = isObj(t.bgm) ? t.bgm : {};
  const url = typeof bgm.url === "string" && bgmSource(bgm.url) ? bgm.url.trim() : "";
  const covers: Record<string, Ref> = {};
  if (isObj(bgm.covers)) for (const [k, v] of Object.entries(bgm.covers).slice(0, THEME_BGM.covers)) if (/^[A-Za-z0-9_-]{11}$/.test(k) && imgRef(v)) covers[k] = imgRef(v)!;
  const sfxFile = isObj(t.sfx_file) && isKindOf(t.sfx_file.file, "sfx") ? { file: t.sfx_file.file as string } : null;
  let sfx = (SFX_KEYS as readonly string[]).includes(t.sfx as string) ? (t.sfx as ThemeRow["sfx"]) : "none";
  if (sfx === "custom" && !sfxFile) sfx = "none";

  // 화면 효과 · 커서 — 너그럽게 읽고, 모르는 입자 · 필터 · 모양은 "없음"(D5 5-5)
  const fx = readScreenFx(t.fx);
  const cursor = readCursor(t.cursor);
  let lostFx = 0;
  if (isObj(t.fx) && typeof t.fx.p === "string" && t.fx.p !== fx.p) lostFx++;
  if (isObj(t.fx) && typeof t.fx.f === "string" && t.fx.f !== fx.f) lostFx++;
  for (const k of ["mine", "ovl"] as const) if (fx[k] && !isKindOf((fx[k] as Ref).file, "image")) (fx as Record<string, unknown>)[k] = null;
  for (const k of ["n", "h", "p"] as const) if (cursor.mine[k] && !isKindOf(cursor.mine[k]!.file, "image")) cursor.mine[k] = null;
  if (cursor.tr_mine && !isKindOf(cursor.tr_mine.file, "image")) cursor.tr_mine = null;
  if (lostFx) notes.push({ kind: "effects", n: lostFx });

  const theme: PackTheme = {
    name: cut((typeof t.name === "string" && t.name.trim()) || title || "가져온 테마", THEME_NAME_MAX),
    colors,
    font: { body: readFont(f.body, fontOk), title: readFont(f.title, fontOk) },
    shadow: (SHADOWS as readonly string[]).includes(t.shadow as string) ? (t.shadow as ThemeRow["shadow"]) : "4",
    wall: {
      kind: (BACKGROUNDS as readonly string[]).includes(wall.kind as string) ? (wall.kind as ThemeRow["wall"]["kind"]) : "grid",
      photos,
      // 사진마다 맞춤(F20 ② 고침) — 가져온 바탕 사진에 있는 것만 · 값은 너그럽게
      look: readWallLook(wall.look, photos),
    },
    icon_size: readIconSize(t.icon_size),
    fx,
    cursor,
    bgm: {
      url,
      skip: Array.isArray(bgm.skip) ? bgm.skip.filter((x): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{11}$/.test(x)).slice(0, THEME_BGM.skip) : [],
      rep: (BGM_REPEAT as readonly string[]).includes(bgm.rep as string) ? (bgm.rep as ThemeRow["bgm"]["rep"]) : "all",
      start: (BGM_START as readonly string[]).includes(bgm.start as string) ? (bgm.start as ThemeRow["bgm"]["start"]) : "first",
      vol: clampInt(bgm.vol, 0, 100, 60),
      covers,
    },
    sfx,
    sfx_file: sfxFile,
    v: 1,
  };

  // 위젯
  // 위젯 줄은 앞에서 THEME_WIDGETS_MAX개까지만 읽어요(넘는 것은 빼고 한 줄로 알림 — 27 문서 8장 ⑥)
  const widgets: PackWidget[] = [];
  const packWidgets: unknown[] = Array.isArray(data.widgets) ? data.widgets : [];
  if (packWidgets.length > THEME_WIDGETS_MAX) notes.push({ kind: "widgets", n: packWidgets.length - THEME_WIDGETS_MAX });
  for (const w of packWidgets.slice(0, THEME_WIDGETS_MAX)) {
    if (!isObj(w)) continue;
    if (!isKind(w.kind)) {
      notes.push({ kind: "widget_kind", what: typeof w.kind === "string" ? cut(w.kind, 20) : "?" });
      continue;
    }
    const kind = w.kind;
    const layout = safeLayout(kind, w.layout);
    if (typeof w.layout === "string" && w.layout !== layout && w.layout !== "") notes.push({ kind: "layout", what: kind });
    const cfg = readCfgOf(kind, w.cfg);
    // 그림 칸은 그림 파일만(글꼴 · 소리 번호를 끼우면 빼요)
    const clean = mapRefs(cfg, (id) => (isKindOf(id, "image") ? id : null)) as Record<string, unknown>;
    const colors2 = w.color_mode === "custom" ? checkColors(w.colors) : null;
    widgets.push({
      kind,
      layout: layout || firstLayout(kind),
      name: typeof w.name === "string" ? cut(w.name.replace(/[\u0000-\u001f\u007f]/g, ""), 20) : "",
      out: w.out !== false,
      x: clampInt(w.x, 0, 6000, 40),
      y: clampInt(w.y, 0, 6000, 40),
      w: clampWidth(kind, clampInt(w.w, 0, 2000, 260)),
      z: clampInt(w.z, 0, 10000, 1),
      color_mode: colors2 ? "custom" : "follow",
      colors: colors2,
      on_mobile: w.on_mobile === true,
      mobile_ord: clampInt(w.mobile_ord, 0, 1000, 0),
      cfg: clean,
      cfg_v: 1,
    });
  }

  // 스티커 그림 · 붙인 자리
  const stickers: PackSticker[] = [];
  for (const s of Array.isArray(data.stickers) ? data.stickers : []) {
    if (!isObj(s) || typeof s.id !== "string" || !/^s[0-9]{1,4}$/.test(s.id)) continue;
    const img = imgRef(s.img);
    if (!img) continue;
    stickers.push({ id: s.id, img, name: typeof s.name === "string" ? cut(s.name.replace(/[\u0000-\u001f\u007f]/g, "").trim(), 40) : "" });
  }
  const placed: PackPlaced[] = [];
  for (const p of Array.isArray(data.placed_stickers) ? data.placed_stickers : []) {
    if (!isObj(p) || !stickers.some((s) => s.id === p.sticker)) continue;
    if (placed.length >= STICKER_PLACE.max) break;
    placed.push({
      sticker: p.sticker as string,
      x: clampInt(p.x, 0, 6000, 40),
      y: clampInt(p.y, 0, 6000, 40),
      w: clampInt(p.w, STICKER_PLACE.w.min, STICKER_PLACE.w.max, STICKER_PLACE.w0),
      rot: clampInt(p.rot, STICKER_PLACE.rot.min, STICKER_PLACE.rot.max, 0),
      flip: p.flip === true,
      z: clampInt(p.z, 0, 10000, 1),
    });
  }
  if (lostFiles) notes.push({ kind: "files", n: lostFiles });
  return { theme, widgets, stickers, placed, notes };
}

/**
 * 다른 홈의 백업 파일에 든 위젯 한 줄을 이 홈의 모양으로 다듬어요(백엔드 B15 ② · D5 15장 G — 팩과 같은 읽는 함수).
 * 팩과 다른 것: 그림 · 앨범 사진 가리키기 · 게시판 연결 · 주소를 **그대로 둬요**(같은 백업 안의 글 · 사진을 가리키니까 —
 * 없는 번호는 화면이 빈칸으로 그려요). 모르는 위젯 종류면 null(건너뛰고 세요 — CLAUDE.md 1장 "떼어 낼 수 있게").
 */
export function readBackupWidget(w: unknown): PackWidget | null {
  if (!isObj(w) || !isKind(w.kind)) return null;
  const kind = w.kind;
  const layout = safeLayout(kind, w.layout);
  const colors = w.color_mode === "custom" ? checkColors(w.colors) : null;
  return {
    kind,
    layout: layout || firstLayout(kind),
    name: typeof w.name === "string" ? cut(w.name.replace(/[\u0000-\u001f\u007f]/g, ""), 20) : "",
    out: w.out !== false,
    x: clampInt(w.x, 0, 6000, 40),
    y: clampInt(w.y, 0, 6000, 40),
    w: clampWidth(kind, clampInt(w.w, 0, 2000, 260)),
    z: clampInt(w.z, 0, 10000, 1),
    color_mode: colors ? "custom" : "follow",
    colors,
    on_mobile: w.on_mobile === true,
    mobile_ord: clampInt(w.mobile_ord, 0, 1000, 0),
    cfg: readCfgOf(kind, w.cfg),
    cfg_v: 1,
  };
}

/**
 * 다른 홈의 백업 파일: 테마 하나의 위젯 줄을 THEME_WIDGETS_MAX개까지만(파일에 적힌 차례로) — 넘는 줄 수를 같이 돌려줘요.
 * 이 홈이 만든 백업에는 안 써요(자료를 버리지 않게 · 27 문서 8장 ⑥). 서버 문 · 가짜 문이 같이 써요.
 */
export function capThemeWidgets<T extends Record<string, unknown>>(rows: T[]): { kept: T[]; cut: number } {
  const seen = new Map<string, number>();
  const kept = rows.filter((w) => {
    const n = (seen.get(String(w.theme_id)) ?? 0) + 1;
    seen.set(String(w.theme_id), n);
    return n <= THEME_WIDGETS_MAX;
  });
  return { kept, cut: rows.length - kept.length };
}

/** 요약 창의 개수(D5 5-1 "들어 있는 것") */
export function packCounts(d: { widgets: PackWidget[]; stickers: PackSticker[]; placed: PackPlaced[] }, files: PackFile[]) {
  return {
    widgets: d.widgets.length,
    stickers: d.placed.length,
    photos: files.filter((f) => f.kind === "image").length,
    fonts: files.filter((f) => f.kind === "font").length,
    sounds: files.filter((f) => f.kind === "sfx").length,
  };
}

/** 같은 이름이 있으면 뒤에 2 · 3 …(D5 5-1) */
export function freeName(name: string, taken: string[]): string {
  if (!taken.includes(name)) return name;
  for (let i = 2; i < 100; i++) {
    const tail = ` ${i}`;
    const n = cut(name, THEME_NAME_MAX - tail.length).trimEnd() + tail;
    if (!taken.includes(n)) return n;
  }
  return cut(`${name} ${Date.now()}`, THEME_NAME_MAX);
}

/** 확장자(파일 종류에서) */
export function extOf(type: string): string | null {
  return ({ "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "font/woff2": "woff2", "font/ttf": "ttf", "audio/mpeg": "mp3", "audio/ogg": "ogg" } as Record<string, string>)[type] ?? null;
}

export const packFileName = (title: string) => `${title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim() || "theme"}${PACK_EXT}`;
export { len as packLen };
