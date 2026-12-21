/**
 * 테마의 화면 효과 · 커서 이펙트 설정(F19 ② · 시안 8-23 Cursor-FX · 8-25 Screen-FX의 cfg · D5 5-3 "화면 효과" · "커서").
 *
 * - 테마마다 따로 저장돼요(테마 = 홈 한 벌 — 00 문서 10-19). 테마는 홈을 보는 누구나 읽어서 **숨길 것을 두지 않아요**.
 * - 그림 칸(내 그림 입자 · 진짜 눈 사진/영상 · 커서 내 그림)은 **직접 올린 꾸밈 그림만**(공개 통 — 앨범 글 사진은 거절).
 *   이 파일은 모양만 봐요(그림 번호의 주인 · 종류는 문 lib/data/fake/theme.ts가 봐요).
 * - 읽기는 너그럽게(옛 테마 · 모르는 값은 처음 값 — D5 2장 6번 · F19 ① 전의 테마는 `{ p, f }`뿐이에요),
 *   검사는 엄하게(모르는 칸 · 범위 밖 · 색 코드가 아닌 색은 통째로 거절 — 글자로 CSS를 끼워 넣지 못하게).
 * - 0.1초 단위로 저장하는 칸: crt_len · sig_len(커서는 life) — 시안 막대 값 그대로.
 */

import {
  CRT_COLORS,
  CRT_MODES,
  CURSOR_CLICKS,
  CURSOR_DIRS,
  CURSOR_SCOPES,
  CURSOR_SHAPES,
  CURSOR_STATES,
  CURSOR_TRAILS,
  FX_COLOR_MODES,
  FX_DIRS,
  FX_FILTERS,
  FX_LAYERS,
  FX_MOUSE,
  FX_PARTICLES,
  TRACK_COLORS,
  type CursorClick,
  type CursorShape,
  type CursorState,
  type CursorTrail,
  type FxFilter,
  type FxParticle,
} from "@/lib/config/keys";
import { DECO_RANGE } from "@/lib/config/limits";
import { refKey, toImageRef, type ImageRef } from "@/lib/media/refs";

type Of<T extends readonly string[]> = T[number];
type FileRef = { file: string };

export type ScreenFxCfg = {
  v: 1;
  /** 입자 하나(none = 입자 없음) · 필터 하나(none = 없음) — FX_STACK */
  p: FxParticle;
  f: FxFilter;
  col: Of<typeof FX_COLOR_MODES>;
  c1: string;
  c2: string;
  amt: number;
  size: number;
  speed: number;
  sway: number;
  dir: Of<typeof FX_DIRS>;
  layer: Of<typeof FX_LAYERS>;
  mouse: Of<typeof FX_MOUSE>;
  /** 빗줄기가 바닥에 닿으면 파문 */
  ripple: boolean;
  /** 모바일에서도 켜기(켜도 양 절반) */
  mob: boolean;
  /** "내 그림" 입자의 그림 */
  mine: FileRef | null;
  /** "진짜 눈(눈 영상 · 사진)"의 사진 또는 영상 */
  ovl: FileRef | null;
  crt: Of<typeof CRT_COLORS>;
  crt_mode: Of<typeof CRT_MODES>;
  /** CRT로 바뀌어 있는 시간(0.1초 단위) · 얼마마다(초) */
  crt_len: number;
  crt_gap: number;
  /** 글리치 2: 왜곡 정도 · 한 번 끊길 때 길이(0.1초 단위) · 얼마마다(초) */
  sig_amt: number;
  sig_len: number;
  sig_gap: number;
  /** 트래킹 박스 개수 · 하나는 마우스를 따라감 · 박스 색 */
  tb_n: number;
  tb_mouse: boolean;
  tb_col: Of<typeof TRACK_COLORS>;
  tb_c: string;
};

export type CursorCfg = {
  v: 1;
  /** 커서 모양 켬 · 평소 / 버튼 위 / 누를 때 모양 · 그때마다 내 그림 · 크기(px) */
  shape_on: boolean;
  sh: Record<CursorState, CursorShape>;
  mine: Record<CursorState, FileRef | null>;
  /**
   * 내 그림의 누르는 점(그림 가로 · 세로에 대한 비율 0 ~ 1) — B10 뒤 커서 고침(25-B10 기록 9장).
   * 나중에 더한 칸이라 없을 수 있어요(없으면 MINE_HOT_0 = 왼쪽 위 · 옛 테마 · 0009의 기본 테마도 그대로).
   */
  mine_hot?: Record<CursorState, [number, number]>;
  csz: number;
  /** 따라다니는 효과 */
  trail_on: boolean;
  tr: CursorTrail;
  tr_mine: FileRef | null;
  /** 누를 때 효과(모바일은 이것만 — 톡 누를 때) */
  click_on: boolean;
  ck: CursorClick;
  col: Of<typeof FX_COLOR_MODES>;
  c1: string;
  c2: string;
  size: number;
  amt: number;
  /** 사라지는 시간(0.1초 단위) */
  life: number;
  dir: Of<typeof CURSOR_DIRS>;
  scope: Of<typeof CURSOR_SCOPES>;
};

const R = DECO_RANGE.screenFx;
const C = DECO_RANGE.cursor;
const tenths = (r: { min: number; max: number }) => ({ min: Math.round(r.min * 10), max: Math.round(r.max * 10) });

/** 정수 칸의 범위(검사 · 읽기 · 화면 막대가 같이 써요) */
export const FX_RANGE = {
  amt: R.amount,
  size: R.size,
  speed: R.speed,
  sway: R.sway,
  crt_len: tenths(R.crtSwitchSec),
  crt_gap: R.crtEverySec,
  sig_amt: R.glitch2Strength,
  sig_len: tenths(R.glitch2LengthSec),
  sig_gap: R.glitch2EverySec,
  tb_n: R.trackingBoxes,
} as const;

export const CURSOR_RANGE = { csz: C.size, size: C.particle, amt: C.amount, life: C.lifeTenths } as const;

/** 새 테마 · 옛 테마의 처음 값 — 효과는 꺼진 채(시안 8-25 "기본" 테마 값 · 색은 테마 색 따라가기) */
export const SCREEN_FX_0: ScreenFxCfg = {
  v: 1,
  p: "none",
  f: "none",
  col: "theme",
  c1: "#ffffff",
  c2: "#c4553f",
  amt: 5,
  size: 12,
  speed: 4,
  sway: 5,
  dir: "down",
  layer: "back",
  mouse: "none",
  ripple: true,
  mob: true,
  mine: null,
  ovl: null,
  crt: "green",
  crt_mode: "always",
  crt_len: 8,
  crt_gap: 6,
  sig_amt: 5,
  sig_len: 6,
  sig_gap: 4,
  tb_n: 3,
  tb_mouse: true,
  tb_col: "white",
  tb_c: "#ffffff",
};

/** 커서 처음 값 — 셋 다 꺼진 채(켜면 시안 8-23 "기본" 테마 값) */
export const CURSOR_0: CursorCfg = {
  v: 1,
  shape_on: false,
  sh: { n: "tak", h: "hand", p: "tak" },
  mine: { n: null, h: null, p: null },
  csz: 26,
  trail_on: false,
  tr: "star4",
  tr_mine: null,
  click_on: false,
  ck: "ripple",
  col: "theme",
  c1: "#c4553f",
  c2: "#f2c14e",
  size: 18,
  amt: 6,
  life: 10,
  dir: "down",
  scope: "home",
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const pick = <T extends readonly string[]>(list: T, v: unknown, d: T[number]): T[number] => ((list as readonly unknown[]).includes(v) ? (v as T[number]) : d);
const int = (r: { min: number; max: number }, v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, Math.round(v))) : d);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const hex = (v: unknown, d: string) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : d);
const hotOf = (v: unknown): [number, number] | null => {
  if (!Array.isArray(v) || v.length !== 2 || !v.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const r = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000;
  return [r(v[0] as number), r(v[1] as number)];
};
const fileRef = (v: unknown): FileRef | null => {
  const r = toImageRef(v);
  return r && "file" in r ? { file: r.file } : null;
};

/** 화면 효과 읽기(너그럽게) — 옛 `{ p, f }`도, 모르는 값도 처음 값으로 */
export function readScreenFx(raw: unknown): ScreenFxCfg {
  const o = isObj(raw) ? raw : {};
  const d = SCREEN_FX_0;
  // 시안의 "입자 없음"은 p: "off"였어요 — 열쇠 이름은 none(D5 15장 C)
  const p = o.p === "off" ? "none" : pick(FX_PARTICLES, o.p, d.p);
  return {
    v: 1,
    p,
    f: pick(FX_FILTERS, o.f, d.f),
    col: pick(FX_COLOR_MODES, o.col, d.col),
    c1: hex(o.c1, d.c1),
    c2: hex(o.c2, d.c2),
    amt: int(FX_RANGE.amt, o.amt, d.amt),
    size: int(FX_RANGE.size, o.size, d.size),
    speed: int(FX_RANGE.speed, o.speed, d.speed),
    sway: int(FX_RANGE.sway, o.sway, d.sway),
    dir: pick(FX_DIRS, o.dir, d.dir),
    layer: pick(FX_LAYERS, o.layer, d.layer),
    mouse: pick(FX_MOUSE, o.mouse, d.mouse),
    ripple: bool(o.ripple, d.ripple),
    mob: bool(o.mob, d.mob),
    mine: fileRef(o.mine),
    ovl: fileRef(o.ovl),
    crt: pick(CRT_COLORS, o.crt, d.crt),
    crt_mode: pick(CRT_MODES, o.crt_mode, d.crt_mode),
    crt_len: int(FX_RANGE.crt_len, o.crt_len, d.crt_len),
    crt_gap: int(FX_RANGE.crt_gap, o.crt_gap, d.crt_gap),
    sig_amt: int(FX_RANGE.sig_amt, o.sig_amt, d.sig_amt),
    sig_len: int(FX_RANGE.sig_len, o.sig_len, d.sig_len),
    sig_gap: int(FX_RANGE.sig_gap, o.sig_gap, d.sig_gap),
    tb_n: int(FX_RANGE.tb_n, o.tb_n, d.tb_n),
    tb_mouse: bool(o.tb_mouse, d.tb_mouse),
    tb_col: pick(TRACK_COLORS, o.tb_col, d.tb_col),
    tb_c: hex(o.tb_c, d.tb_c),
  };
}

/** 내 그림의 누르는 점 처음 값 — 왼쪽 위(화살표 그림처럼 · 윈도우 커서 파일은 파일에 적힌 점) */
export const MINE_HOT_0: [number, number] = [0, 0];

function readMineHot(o: Record<string, unknown>): Record<CursorState, [number, number]> {
  return { n: hotOf(o.n) ?? MINE_HOT_0, h: hotOf(o.h) ?? MINE_HOT_0, p: hotOf(o.p) ?? MINE_HOT_0 };
}

/** 그 때(평소 · 버튼 위 · 누를 때) 내 그림의 누르는 점 */
export const mineHotOf = (c: Pick<CursorCfg, "mine_hot">, s: CursorState): [number, number] => c.mine_hot?.[s] ?? MINE_HOT_0;

/** 커서 읽기(너그럽게) */
export function readCursor(raw: unknown): CursorCfg {
  const o = isObj(raw) ? raw : {};
  const d = CURSOR_0;
  const sh = isObj(o.sh) ? o.sh : {};
  const mine = isObj(o.mine) ? o.mine : {};
  return {
    v: 1,
    shape_on: bool(o.shape_on, d.shape_on),
    sh: { n: pick(CURSOR_SHAPES, sh.n, d.sh.n), h: pick(CURSOR_SHAPES, sh.h, d.sh.h), p: pick(CURSOR_SHAPES, sh.p, d.sh.p) },
    mine: { n: fileRef(mine.n), h: fileRef(mine.h), p: fileRef(mine.p) },
    ...(isObj(o.mine_hot) ? { mine_hot: readMineHot(o.mine_hot) } : {}),
    csz: int(CURSOR_RANGE.csz, o.csz, d.csz),
    trail_on: bool(o.trail_on, d.trail_on),
    tr: pick(CURSOR_TRAILS, o.tr, d.tr),
    tr_mine: fileRef(o.tr_mine),
    click_on: bool(o.click_on, d.click_on),
    ck: pick(CURSOR_CLICKS, o.ck, d.ck),
    col: pick(FX_COLOR_MODES, o.col, d.col),
    c1: hex(o.c1, d.c1),
    c2: hex(o.c2, d.c2),
    size: int(CURSOR_RANGE.size, o.size, d.size),
    amt: int(CURSOR_RANGE.amt, o.amt, d.amt),
    life: int(CURSOR_RANGE.life, o.life, d.life),
    dir: pick(CURSOR_DIRS, o.dir, d.dir),
    scope: pick(CURSOR_SCOPES, o.scope, d.scope),
  };
}

/* ── 엄한 검사(문이 저장 전에 — 모르는 칸 · 범위 밖 · 잘못된 모양이면 그 칸 이름을 돌려줘요) ── */

type Rule = (v: unknown) => boolean;
const oneOf =
  (list: readonly string[]): Rule =>
  (v) =>
    typeof v === "string" && list.includes(v);
const inRange =
  (r: { min: number; max: number }): Rule =>
  (v) =>
    typeof v === "number" && Number.isInteger(v) && v >= r.min && v <= r.max;
const isBool: Rule = (v) => typeof v === "boolean";
const isHex: Rule = (v) => typeof v === "string" && HEX.test(v);
const isRefOrNull: Rule = (v) => v === null || fileRef(v) !== null;

const FX_RULES: Record<keyof Omit<ScreenFxCfg, "v">, Rule> = {
  p: oneOf(FX_PARTICLES),
  f: oneOf(FX_FILTERS),
  col: oneOf(FX_COLOR_MODES),
  c1: isHex,
  c2: isHex,
  amt: inRange(FX_RANGE.amt),
  size: inRange(FX_RANGE.size),
  speed: inRange(FX_RANGE.speed),
  sway: inRange(FX_RANGE.sway),
  dir: oneOf(FX_DIRS),
  layer: oneOf(FX_LAYERS),
  mouse: oneOf(FX_MOUSE),
  ripple: isBool,
  mob: isBool,
  mine: isRefOrNull,
  ovl: isRefOrNull,
  crt: oneOf(CRT_COLORS),
  crt_mode: oneOf(CRT_MODES),
  crt_len: inRange(FX_RANGE.crt_len),
  crt_gap: inRange(FX_RANGE.crt_gap),
  sig_amt: inRange(FX_RANGE.sig_amt),
  sig_len: inRange(FX_RANGE.sig_len),
  sig_gap: inRange(FX_RANGE.sig_gap),
  tb_n: inRange(FX_RANGE.tb_n),
  tb_mouse: isBool,
  tb_col: oneOf(TRACK_COLORS),
  tb_c: isHex,
};

const stateMap =
  (rule: Rule): Rule =>
  (v) =>
    isObj(v) && Object.keys(v).length === CURSOR_STATES.length && CURSOR_STATES.every((k) => k in v && rule(v[k]));

const CURSOR_RULES: Record<keyof Omit<CursorCfg, "v">, Rule> = {
  shape_on: isBool,
  sh: stateMap(oneOf(CURSOR_SHAPES)),
  mine: stateMap(isRefOrNull),
  mine_hot: stateMap((v) => {
    const h = hotOf(v);
    return !!h && h[0] === (v as number[])[0] && h[1] === (v as number[])[1];
  }),
  csz: inRange(CURSOR_RANGE.csz),
  trail_on: isBool,
  tr: oneOf(CURSOR_TRAILS),
  tr_mine: isRefOrNull,
  click_on: isBool,
  ck: oneOf(CURSOR_CLICKS),
  col: oneOf(FX_COLOR_MODES),
  c1: isHex,
  c2: isHex,
  size: inRange(CURSOR_RANGE.size),
  amt: inRange(CURSOR_RANGE.amt),
  life: inRange(CURSOR_RANGE.life),
  dir: oneOf(CURSOR_DIRS),
  scope: oneOf(CURSOR_SCOPES),
};

function checkWith<T>(rules: Record<string, Rule>, raw: unknown): { ok: true; value: Partial<T> } | { ok: false; field: string } {
  if (!isObj(raw)) return { ok: false, field: "patch" };
  for (const [k, v] of Object.entries(raw)) {
    if (k === "v") {
      if (v !== 1) return { ok: false, field: "v" };
      continue;
    }
    const rule = rules[k];
    if (!rule || !rule(v)) return { ok: false, field: k };
  }
  return { ok: true, value: raw as Partial<T> };
}

/** 화면 효과 칸 일부(보낸 칸만 · 엄하게) */
export const checkScreenFxPatch = (raw: unknown) => checkWith<ScreenFxCfg>(FX_RULES, raw);
/** 커서 칸 일부(보낸 칸만 · 엄하게) */
export const checkCursorPatch = (raw: unknown) => checkWith<CursorCfg>(CURSOR_RULES, raw);

/** 설정 안의 그림 번호 전부(문이 "이 테마의 것 또는 내가 올린 것"을 볼 때) */
export function fxFiles(c: Partial<ScreenFxCfg>): ImageRef[] {
  return [c.mine, c.ovl].filter((x): x is FileRef => !!x);
}

export function cursorFiles(c: Partial<CursorCfg>): ImageRef[] {
  const out: ImageRef[] = [];
  if (c.mine) for (const s of CURSOR_STATES) if (c.mine[s]) out.push(c.mine[s] as FileRef);
  if (c.tr_mine) out.push(c.tr_mine);
  return out;
}

export const fileKeys = (refs: ImageRef[]) => new Set(refs.map(refKey));

/** 입자 · 필터가 하나라도 있나(없으면 그리는 쪽이 아무것도 안 만들어요) */
export const fxActive = (c: Pick<ScreenFxCfg, "p" | "f">) => c.p !== "none" || c.f !== "none";
export const cursorActive = (c: Pick<CursorCfg, "shape_on" | "trail_on" | "click_on">) => c.shape_on || c.trail_on || c.click_on;
