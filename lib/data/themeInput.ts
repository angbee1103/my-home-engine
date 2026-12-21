/**
 * 테마 · 홈 정보 고치기의 값 검사 — 가짜 문(lib/data/fake/theme.ts)과 서버 문(lib/server/doors/themes.ts)이 같이 써요
 * (25 문서 7장 1번 "규칙을 두 번 쓰지 않아요" · D10-B10).
 *
 * - 두 문은 "파일을 어디서 찾나"만 달라요(가짜 = 이 브라우저의 자료 · 서버 = 파일 표를 잠그고 읽음). 그래서 파일 찾기를 함수로 받아요.
 * - 손님도 읽는 자리(테마 · 홈 공개 설정)의 그림 · 글꼴 · 소리 = **직접 올린 꾸밈 파일만**(D3 8-3 · D9 5-3 F18 ~ F20 · S23):
 *   이미 그 자리에 쓰이던 파일, 또는 **내가 올린 아직 안 붙은 파일(temp)** → 꾸밈 파일로(공개 통). 앨범 글 · 남의 파일 · 다른 종류는 거절.
 * - 틀린 칸 이름의 차례는 가짜 문이 원래 내던 차례 그대로예요(화면이 이 차례로 안내를 골라요).
 */

import { APP_ICON_MODES, BACKGROUNDS, BASE_FONTS, BGM_REPEAT, BGM_START, LOGO_MODES, SFX_KEYS, SHADOWS, TAB_ICON_MODES, THEME_COLOR_KEYS, type AppIconMode, type BgmRepeat, type BgmStart, type LogoMode, type SfxKey, type Background, type Shadow, type TabIconMode } from "@/lib/config/keys";
import { IMG_TYPES, SFX_FILE, THEME_BGM, THEME_NAME_MAX, WALL_PHOTOS_MAX } from "@/lib/config/limits";
import { checkCursorPatch, checkScreenFxPatch, cursorFiles, CURSOR_0, fxFiles, readCursor, readScreenFx, SCREEN_FX_0, type CursorCfg, type ScreenFxCfg } from "@/lib/effects/config";
import { cleanGoogleName, fontFileLabel } from "@/lib/media/fonts";
import { refKey, toImageRef, type ImageRef } from "@/lib/media/refs";
import { VIDEO_MIMES } from "@/lib/media/sniff";
import { bgmSource } from "@/lib/media/youtube";
import { appNameOk, cleanEn, homeEnOk, homeIntroOk, homeNameOk, readHomeLook } from "@/lib/shell/homeLook";
import { iconSizeOk } from "@/lib/shell/iconSize";
import { checkWallLook, pruneWallLook, type WallLookItem } from "@/lib/shell/wallLook";
import { cleanName } from "@/lib/text/names";
import type { HomePublicRow, ThemeFont, ThemeRow } from "./types";

/** 붙이려는 파일에 대해 문이 아는 것(가짜 자료의 줄 · 서버 파일 표의 줄) */
export type FileFacts = { id: string; type: string; state: string; owner_id: string | null };
/** 파일 번호 → 그 파일(없으면 null) — 서버는 이 자리에서 줄을 잠가요(둘이 같은 파일을 동시에 붙이지 못하게) */
export type FileLookup = (id: string) => Promise<FileFacts | null>;

/**
 * 새 홈의 처음 테마 한 벌(설치의 마지막 걸음 · 0009가 B10 전에 설치한 홈에 넣는 값과 같아요 — tests/unit/theme-0-sql.test.ts).
 * 색은 화면의 처음 색(lib/shell/theme.ts의 FALLBACK_COLORS)과 같아요 — 모노톤 바탕 + 포인트 하나(CLAUDE.md 6장).
 */
export const THEME_0: Omit<ThemeRow, "id" | "ord"> = {
  name: "기본",
  colors: { bg: "#ebe6dd", sf: "#fffdf8", tx: "#1d1b18", ac: "#c4553f" },
  font: { body: "sans", title: "serif" },
  shadow: "2",
  wall: { kind: "grid", photos: [] },
  fx: { ...SCREEN_FX_0 },
  cursor: { ...CURSOR_0 },
  bgm: { url: "", skip: [], rep: "all", start: "first", vol: 60 },
  sfx: "none",
  sfx_file: null,
  v: 1,
};

/** 복사한 테마의 이름 — "○○ 복사", 이미 있으면 "○○ 복사 2" … (THEME_NAME_MAX 안에서) */
export function copyName(base: string, taken: string[]): string {
  const cut = (s: string, n: number) => [...s].slice(0, n).join("");
  for (let i = 1; i < 100; i++) {
    const tail = i === 1 ? " 복사" : ` 복사 ${i}`;
    const name = cut(base, THEME_NAME_MAX - [...tail].length).trimEnd() + tail;
    if (!taken.includes(name)) return name;
  }
  return cut(`${base} ${Date.now()}`, THEME_NAME_MAX);
}

/* ── 테마 고치기 ─────────────────────────────────────────── */

export type ThemePatch = {
  /** 테마 이름(F18 ① 테마 위젯 › 테마 탭 — THEME_NAME_MAX) */
  name?: string;
  /** 홈 브금 주소 — 빈 글자면 브금 없음. 유튜브 영상 · 플레이리스트 주소만(URL_RULE) */
  bgm_url?: string;
  /** 브금 플레이어 위젯 › 플레이리스트 탭(F18 ①): 뺀 곡(영상 번호) · 반복 · 처음 곡 · 소리 크기 · 곡마다 따로 넣은 그림 */
  bgm_skip?: string[];
  bgm_rep?: BgmRepeat;
  bgm_start?: BgmStart;
  bgm_vol?: number;
  /** 곡마다 그림 — { 영상 번호: 그림 | null(유튜브 사진으로 되돌림) } 바뀐 곡만 */
  bgm_covers?: Record<string, ImageRef | null>;
  sfx?: SfxKey;
  wall?: Background;
  shadow?: Shadow;
  /** 화면 효과(F19 ② — 보낸 칸만 · lib/effects/config.ts의 엄한 검사) */
  fx?: Partial<ScreenFxCfg>;
  /** 커서 이펙트(F19 ② — 보낸 칸만) */
  cursor?: Partial<CursorCfg>;
  /** 색 넷(F20 제어판 › 색 · 글꼴 — 보낸 색만 · #rrggbb만) */
  colors?: Partial<ThemeRow["colors"]>;
  /** 본문 · 제목 글꼴(F20 — 기본 글꼴 넷 · 구글 폰트 이름 · 올린 글꼴 파일) */
  font?: Partial<ThemeRow["font"]>;
  /** 내 음원(F20 — mp3 · ogg · SFX_FILE). null = 빼기(소리가 "내 음원"이었으면 "없음"으로) */
  sfx_file?: ImageRef | null;
  /** 바탕 사진(F20 — 차례대로 · WALL_PHOTOS_MAX · 직접 올린 그림만) */
  wall_photos?: ImageRef[];
  /** 바탕 사진마다 PC · 폰 맞춤(F20 ② 고침 — 통째로 바꿈 · 바탕 사진(같이 보낸 것 또는 지금 것)에 있는 사진만) */
  wall_look?: WallLookItem[];
  /** 바탕화면 아이콘 크기 %(F20 ② 고침 — ICON_SIZE · 칸에 맞는 정수만) */
  icon_size?: number;
};

/** 유튜브 영상 번호(11글자) */
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const IMAGE_TYPES = IMG_TYPES as readonly string[];
const VIDEO_TYPES = VIDEO_MIMES as readonly string[];
const HEX = /^#[0-9a-fA-F]{6}$/;
const FONT_FILE_TYPES: readonly string[] = ["font/woff2", "font/ttf"];
const SFX_TYPES: readonly string[] = SFX_FILE.types;

/** 내가 올린 아직 안 붙은 파일인가(그 종류 가운데 하나) */
function looseMine(f: FileFacts | null, me: string | null, types: readonly string[]): f is FileFacts {
  return !!f && types.includes(f.type) && f.state === "temp" && me !== null && f.owner_id === me;
}

/**
 * 파일 하나 검사 — 돌려주는 값: 꾸밈으로 옮길 파일 번호(이미 그 자리에 쓰이던 것이면 "") · 안 되면 null
 */
async function adoptOne(file: FileLookup, me: string | null, ref: unknown, had: Set<string>, types: readonly string[]): Promise<string | null> {
  const r = toImageRef(ref);
  if (!r || !("file" in r)) return null;
  if (had.has(refKey(r))) return "";
  const f = await file(r.file);
  return looseMine(f, me, types) ? f.id : null;
}

/** 곡 그림 검사 — 이미 이 테마의 곡 그림인 것 · 내가 올린 아직 안 붙은 그림(→ 꾸밈 그림으로) */
async function checkCovers(t: ThemeRow, me: string | null, raw: unknown, file: FileLookup): Promise<{ set: Record<string, ImageRef | null>; adopt: string[] } | null> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const had = new Set(Object.values(t.bgm.covers ?? {}).map(refKey));
  const set: Record<string, ImageRef | null> = {};
  const adopt: string[] = [];
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > THEME_BGM.covers) return null;
  for (const [vid, v] of entries) {
    if (!VIDEO_ID.test(vid)) return null;
    if (v === null) {
      set[vid] = null;
      continue;
    }
    const img = toImageRef(v);
    if (!img || !("file" in img)) return null;
    if (!had.has(refKey(img))) {
      const f = await file(img.file);
      if (!looseMine(f, me, IMAGE_TYPES)) return null;
      adopt.push(f.id);
    }
    set[vid] = img;
  }
  return { set, adopt };
}

/** 화면 효과 · 커서의 그림 칸 검사(F19 ②) — 진짜 눈(ovl)만 영상(mp4 · webm)도 받아요 */
async function checkEffectFiles(t: ThemeRow, me: string | null, refs: { ref: ImageRef; video: boolean }[], file: FileLookup): Promise<string[] | null> {
  const had = new Set([...fxFiles(readScreenFx(t.fx)), ...cursorFiles(readCursor(t.cursor))].map(refKey));
  const adopt: string[] = [];
  for (const { ref, video } of refs) {
    if (had.has(refKey(ref))) continue;
    if (!("file" in ref)) return null;
    const f = await file(ref.file);
    if (!looseMine(f, me, video ? [...IMAGE_TYPES, ...VIDEO_TYPES] : IMAGE_TYPES)) return null;
    adopt.push(f.id);
  }
  return adopt;
}

/** 글꼴 칸 하나 검사 — 기본 넷 / 구글 폰트 이름(X1-78) / 글꼴 파일 */
async function checkThemeFont(me: string | null, raw: unknown, had: Set<string>, file: FileLookup): Promise<{ font: ThemeFont; adopt: string } | null> {
  if (typeof raw === "string") return (BASE_FONTS as readonly string[]).includes(raw) ? { font: raw as ThemeFont, adopt: "" } : null;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if ("google" in o) {
    const g = cleanGoogleName(o.google);
    return g && Object.keys(o).length === 1 ? { font: { google: g }, adopt: "" } : null;
  }
  if (typeof o.file !== "string" || Object.keys(o).some((k) => k !== "file" && k !== "name")) return null;
  const got = await adoptOne(file, me, { file: o.file }, had, FONT_FILE_TYPES);
  if (got === null) return null;
  return { font: { file: o.file, name: fontFileLabel(o.name) }, adopt: got };
}

const fontFileOf = (f: ThemeFont | undefined): string | null => (f && typeof f === "object" && "file" in f ? f.file : null);

export type PatchCheck<R> = { ok: false; fields: string[] } | { ok: true; apply: (row: R) => R; adopt: string[] };

/**
 * 테마 고치기 값 검사 — 됐으면 apply(지금 줄 → 새 줄)와 꾸밈으로 옮길 파일 번호들. 보낸 칸만 바꿔요.
 * patch가 묶음이 아니면 부르기 전에 문이 "patch"로 거절해요.
 */
export async function checkThemePatch(t: ThemeRow, patch: ThemePatch, me: string | null, file: FileLookup): Promise<PatchCheck<ThemeRow>> {
  const bad: string[] = [];
  let name: string | undefined;
  if (patch.name !== undefined) {
    const n = typeof patch.name === "string" ? cleanName(patch.name) : "";
    if (!n || [...n].length > THEME_NAME_MAX) bad.push("name");
    else name = n;
  }
  let url: string | undefined;
  if (patch.bgm_url !== undefined) {
    if (typeof patch.bgm_url !== "string") bad.push("bgm_url");
    else if (patch.bgm_url.trim() === "") url = "";
    else if (!bgmSource(patch.bgm_url)) bad.push("bgm_url");
    else url = patch.bgm_url.trim();
  }
  if (patch.sfx !== undefined && !(SFX_KEYS as readonly string[]).includes(patch.sfx)) bad.push("sfx");
  if (patch.wall !== undefined && !(BACKGROUNDS as readonly string[]).includes(patch.wall)) bad.push("wall");
  if (patch.shadow !== undefined && !(SHADOWS as readonly string[]).includes(patch.shadow)) bad.push("shadow");
  if (patch.bgm_skip !== undefined && !(Array.isArray(patch.bgm_skip) && patch.bgm_skip.length <= THEME_BGM.skip && patch.bgm_skip.every((x) => typeof x === "string" && VIDEO_ID.test(x)))) bad.push("bgm_skip");
  if (patch.bgm_rep !== undefined && !(BGM_REPEAT as readonly string[]).includes(patch.bgm_rep)) bad.push("bgm_rep");
  if (patch.bgm_start !== undefined && !(BGM_START as readonly string[]).includes(patch.bgm_start)) bad.push("bgm_start");
  if (patch.bgm_vol !== undefined && !(typeof patch.bgm_vol === "number" && Number.isInteger(patch.bgm_vol) && patch.bgm_vol >= 0 && patch.bgm_vol <= 100)) bad.push("bgm_vol");
  const covers = patch.bgm_covers !== undefined ? await checkCovers(t, me, patch.bgm_covers, file) : undefined;
  if (covers === null) bad.push("bgm_covers");
  let fxPatch: Partial<ScreenFxCfg> | undefined;
  let cursorPatch: Partial<CursorCfg> | undefined;
  if (patch.fx !== undefined) {
    const r = checkScreenFxPatch(patch.fx);
    if (r.ok) fxPatch = r.value;
    else bad.push(`fx.${r.field}`);
  }
  if (patch.cursor !== undefined) {
    const r = checkCursorPatch(patch.cursor);
    if (r.ok) cursorPatch = r.value;
    else bad.push(`cursor.${r.field}`);
  }
  // 색 넷 · 글꼴 · 내 음원 · 바탕 사진(F20)
  let colors: Partial<ThemeRow["colors"]> | undefined;
  if (patch.colors !== undefined) {
    const c = patch.colors as Record<string, unknown> | null;
    if (!c || typeof c !== "object" || Array.isArray(c) || Object.keys(c).some((k) => !(THEME_COLOR_KEYS as readonly string[]).includes(k)) || Object.values(c).some((v) => typeof v !== "string" || !HEX.test(v))) bad.push("colors");
    else colors = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, (v as string).toLowerCase()]));
  }
  const extra: string[] = [];
  let font: Partial<ThemeRow["font"]> | undefined;
  if (patch.font !== undefined) {
    const f = patch.font as Record<string, unknown> | null;
    const had = new Set([fontFileOf(t.font.body), fontFileOf(t.font.title)].filter((x): x is string => !!x).map((x) => `f:${x}`));
    if (!f || typeof f !== "object" || Array.isArray(f) || Object.keys(f).some((k) => k !== "body" && k !== "title")) bad.push("font");
    else {
      font = {};
      for (const k of ["body", "title"] as const) {
        if (f[k] === undefined) continue;
        const got = await checkThemeFont(me, f[k], had, file);
        if (!got) {
          bad.push(`font.${k}`);
          continue;
        }
        font[k] = got.font;
        if (got.adopt) extra.push(got.adopt);
      }
    }
  }
  let sfxFile: ImageRef | null | undefined;
  if (patch.sfx_file !== undefined) {
    if (patch.sfx_file === null) sfxFile = null;
    else {
      const had = new Set(t.sfx_file ? [refKey(t.sfx_file)] : []);
      const got = await adoptOne(file, me, patch.sfx_file, had, SFX_TYPES);
      if (got === null) bad.push("sfx_file");
      else {
        sfxFile = toImageRef(patch.sfx_file);
        if (got) extra.push(got);
      }
    }
  }
  const nextSfxFile = sfxFile !== undefined ? sfxFile : t.sfx_file;
  if (patch.sfx === "custom" && !nextSfxFile) bad.push("sfx");
  let wallPhotos: ImageRef[] | undefined;
  if (patch.wall_photos !== undefined) {
    if (!Array.isArray(patch.wall_photos) || patch.wall_photos.length > WALL_PHOTOS_MAX) bad.push("wall_photos");
    else {
      const had = new Set(t.wall.photos.map(refKey));
      const seen = new Set<string>();
      wallPhotos = [];
      for (const raw of patch.wall_photos) {
        const got = await adoptOne(file, me, raw, had, IMAGE_TYPES);
        const r = toImageRef(raw);
        if (got === null || !r || seen.has(refKey(r))) {
          bad.push("wall_photos");
          break;
        }
        seen.add(refKey(r));
        wallPhotos.push(r);
        if (got) extra.push(got);
      }
    }
  }
  let wallLook: WallLookItem[] | undefined;
  if (patch.wall_look !== undefined) {
    const got = checkWallLook(patch.wall_look, wallPhotos ?? t.wall.photos);
    if (!got) bad.push("wall_look");
    else wallLook = got;
  }
  if (patch.icon_size !== undefined && !iconSizeOk(patch.icon_size)) bad.push("icon_size");
  let effectAdopt: string[] = [];
  if (fxPatch || cursorPatch) {
    const refs = [
      ...(fxPatch?.mine ? [{ ref: fxPatch.mine, video: false }] : []),
      ...(fxPatch?.ovl ? [{ ref: fxPatch.ovl, video: true }] : []),
      ...(cursorPatch ? cursorFiles(cursorPatch).map((ref) => ({ ref, video: false })) : []),
    ];
    const got = await checkEffectFiles(t, me, refs, file);
    if (got === null) bad.push("effect_files");
    else effectAdopt = got;
  }
  if (bad.length) return { ok: false, fields: bad };

  const apply = (src: ThemeRow): ThemeRow => {
    const row: ThemeRow = structuredClone(src);
    if (name !== undefined) row.name = name;
    if (url !== undefined) row.bgm = { ...row.bgm, url, skip: url === row.bgm.url ? row.bgm.skip : [] };
    if (patch.bgm_skip !== undefined) row.bgm = { ...row.bgm, skip: [...new Set(patch.bgm_skip)] };
    if (patch.bgm_rep !== undefined) row.bgm = { ...row.bgm, rep: patch.bgm_rep };
    if (patch.bgm_start !== undefined) row.bgm = { ...row.bgm, start: patch.bgm_start };
    if (patch.bgm_vol !== undefined) row.bgm = { ...row.bgm, vol: patch.bgm_vol };
    if (covers) {
      const next = { ...(row.bgm.covers ?? {}) };
      for (const [vid, img] of Object.entries(covers.set)) {
        if (img) next[vid] = img;
        else delete next[vid];
      }
      row.bgm = { ...row.bgm, covers: next };
    }
    if (fxPatch) row.fx = { ...readScreenFx(row.fx), ...fxPatch, v: 1 };
    if (cursorPatch) row.cursor = { ...readCursor(row.cursor), ...cursorPatch, v: 1 };
    if (colors) row.colors = { ...row.colors, ...colors };
    if (font) row.font = { ...row.font, ...font };
    if (sfxFile !== undefined) {
      row.sfx_file = sfxFile;
      if (!sfxFile && row.sfx === "custom") row.sfx = "none";
    }
    if (wallPhotos) row.wall = { ...row.wall, photos: wallPhotos, look: pruneWallLook(row.wall.look, wallPhotos) };
    if (wallLook) row.wall = { ...row.wall, look: wallLook };
    if (patch.icon_size !== undefined) row.icon_size = patch.icon_size;
    if (patch.sfx !== undefined) row.sfx = patch.sfx;
    if (patch.wall !== undefined) row.wall = { ...row.wall, kind: patch.wall };
    if (patch.shadow !== undefined) row.shadow = patch.shadow;
    return row;
  };
  return { ok: true, apply, adopt: [...new Set([...(covers?.adopt ?? []), ...effectAdopt, ...extra])] };
}

/* ── 홈 정보 고치기 ─────────────────────────────────────── */

export type HomePatch = {
  motion_off?: boolean;
  name?: string;
  /** 영어 표기(영어 글자 · 숫자 · 띄어쓰기 · HOME_EN_MAX — 빈 글자 = 안 씀) · 한 줄 소개(HOME_INTRO_MAX) — F20 */
  name_en?: string;
  intro?: string;
  /** 로고 · 탭 아이콘 · 홈 화면 아이콘 이름과 그림(F20 — 그림은 직접 올린 꾸밈 그림만) */
  logo?: { mode: LogoMode; img: ImageRef | null };
  tab_icon?: { mode: TabIconMode; img: ImageRef | null };
  app_name?: string;
  app_icon?: { mode: AppIconMode; img: ImageRef | null };
  /** 검색 로봇에게 홈을 열어 둘까(24 문서 8장 ② · B14) */
  search_open?: boolean;
};

/** 홈 공개 설정 가운데 홈 정보 문이 바꾸는 칸 */
export type HomeInfoCols = Pick<HomePublicRow, "name" | "name_en" | "intro" | "motion_off"> & {
  logo?: HomePublicRow["logo"];
  tab_icon?: HomePublicRow["tab_icon"];
  app_name?: HomePublicRow["app_name"];
  app_icon?: HomePublicRow["app_icon"];
  search_open?: boolean;
};

type LookPart<T extends string> = { mode: T; img: ImageRef | null };

/** 그림이 붙는 칸 하나(모양 + 그림) 검사 */
async function checkLookPart<T extends string>(me: string | null, raw: unknown, modes: readonly T[], had: Set<string>, file: FileLookup): Promise<{ v: LookPart<T>; adopt: string } | null> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (Object.keys(o).some((k) => k !== "mode" && k !== "img")) return null;
  if (!(modes as readonly string[]).includes(o.mode as string)) return null;
  if (o.img === null || o.img === undefined) return { v: { mode: o.mode as T, img: null }, adopt: "" };
  const got = await adoptOne(file, me, o.img, had, IMAGE_TYPES);
  if (got === null) return null;
  return { v: { mode: o.mode as T, img: toImageRef(o.img) }, adopt: got };
}

/** 홈 정보 고치기 값 검사(제어판 › 홈 정보 — F5 모션 끄기 · 홈 이름 + F20 영어 표기 · 소개 · 로고 · 아이콘) */
export async function checkHomePatch(now: HomeInfoCols, patch: HomePatch, me: string | null, file: FileLookup): Promise<PatchCheck<HomeInfoCols>> {
  const bad: string[] = [];
  if (patch.motion_off !== undefined && typeof patch.motion_off !== "boolean") bad.push("motion_off");
  if (patch.search_open !== undefined && typeof patch.search_open !== "boolean") bad.push("search_open");
  let name: string | undefined;
  if (patch.name !== undefined) {
    name = typeof patch.name === "string" ? patch.name.trim() : "";
    if (!homeNameOk(name)) bad.push("name");
  }
  let nameEn: string | undefined;
  if (patch.name_en !== undefined) {
    nameEn = typeof patch.name_en === "string" ? cleanEn(patch.name_en.trim()) : "";
    if (typeof patch.name_en !== "string" || !homeEnOk(nameEn)) bad.push("name_en");
  }
  let intro: string | undefined;
  if (patch.intro !== undefined) {
    intro = typeof patch.intro === "string" ? cleanName(patch.intro) : "";
    if (typeof patch.intro !== "string" || !homeIntroOk(intro)) bad.push("intro");
  }
  let appName: string | undefined;
  if (patch.app_name !== undefined) {
    appName = typeof patch.app_name === "string" ? cleanName(patch.app_name) : "";
    if (!appNameOk(appName)) bad.push("app_name");
  }
  const look = readHomeLook(now);
  const had = new Set([look.logo.img, look.tab_icon.img, look.app_icon.img].filter((x): x is ImageRef => !!x).map(refKey));
  const adopt: string[] = [];
  const parts: { logo?: LookPart<LogoMode>; tab_icon?: LookPart<TabIconMode>; app_icon?: LookPart<AppIconMode> } = {};
  const one = async <T extends string>(k: "logo" | "tab_icon" | "app_icon", modes: readonly T[]) => {
    const raw = patch[k];
    if (raw === undefined) return;
    const got = await checkLookPart(me, raw, modes, had, file);
    if (!got) {
      bad.push(k);
      return;
    }
    (parts as Record<string, unknown>)[k] = got.v;
    if (got.adopt) adopt.push(got.adopt);
  };
  await one("logo", LOGO_MODES);
  await one("tab_icon", TAB_ICON_MODES);
  await one("app_icon", APP_ICON_MODES);
  if (bad.length) return { ok: false, fields: bad };
  const apply = (h: HomeInfoCols): HomeInfoCols => {
    const out = { ...h };
    if (patch.motion_off !== undefined) out.motion_off = patch.motion_off;
    if (patch.search_open !== undefined) out.search_open = patch.search_open;
    if (name !== undefined) out.name = name;
    if (nameEn !== undefined) out.name_en = nameEn;
    if (intro !== undefined) out.intro = intro;
    if (appName !== undefined) out.app_name = appName;
    if (parts.logo) out.logo = parts.logo;
    if (parts.tab_icon) out.tab_icon = parts.tab_icon;
    if (parts.app_icon) out.app_icon = parts.app_icon;
    return out;
  };
  return { ok: true, apply, adopt: [...new Set(adopt)] };
}
