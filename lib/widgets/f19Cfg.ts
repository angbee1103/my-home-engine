/**
 * 위젯 안 설정(cfg) — 대사 이미지 · 스티커 보관함 · 꾸밈 창 (F19 · D5 6장 · 15장 D · 시안 8-11 · 8-12 · 8-15 ~ 8-18).
 *
 * - 열쇠 이름은 D5 15장 D 그대로예요 — 배포 뒤 바꾸지도 지우지도 않아요.
 *   quote `{ img, flip, lines, ord, mo, idle, bub, pos, dur, color, cols: { bb, bt, bl } }`
 *   stickers `{}`(모양뿐 — 스티커 그림은 같이 쓰는 보관함 · 붙인 자리는 "붙인 스티커" 표)
 *   popup `{ chrome, fx, max, icon, tx: { … } }`
 * - D5 15장 D의 quote `w` · popup `type` · `w`는 위젯 줄의 칸(폭 = w · 창 종류 = layout)과 같은 값이라 cfg에 두 번 적지 않아요(23-F19-followup 2장 ③).
 * - 읽기(read*)는 너그럽게 · 검사(check*)는 엄하게(content.ts와 같은 약속) — 글자는 한 줄 글로만(조종 글자 · 줄바꿈 · 방향 글자 빼기),
 *   색은 #rrggbb만(글자로 CSS를 끼워 넣을 수 없게), 고른 것은 아는 열쇠만.
 */

import { DECO_RANGE, POPUP_CASCADE, POPUP_TX_MAX, QUOTE_LIMITS } from "@/lib/config/limits";
import { POPUP_CHROMES, POPUP_FX, POPUP_ICONS, POPUP_TYPES, QUOTE_BUBBLES, QUOTE_COLOR_MODES, QUOTE_IDLE, QUOTE_MOTIONS, QUOTE_ORDER, QUOTE_POSITIONS } from "@/lib/config/keys";
import { toImageRef, type ImageRef } from "@/lib/media/refs";
import { cleanLine, clampNum, inRange, isObj, oneOf, onlyKeys } from "./cfgParts";

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v: unknown, d: string) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : d);

/* ── 대사 이미지 ─────────────────────────────────────── */

export type QuoteMotion = (typeof QUOTE_MOTIONS)[number];
export type QuoteIdle = (typeof QUOTE_IDLE)[number];
export type QuoteBubble = (typeof QUOTE_BUBBLES)[number];
export type QuotePos = (typeof QUOTE_POSITIONS)[number];
export type QuoteOrder = (typeof QUOTE_ORDER)[number];
export type QuoteColors = { bb: string; bt: string; bl: string };
export type QuoteCfg = {
  img: ImageRef | null;
  flip: boolean;
  lines: string[];
  ord: QuoteOrder;
  mo: QuoteMotion;
  idle: QuoteIdle;
  bub: QuoteBubble;
  pos: QuotePos;
  dur: number;
  color: (typeof QUOTE_COLOR_MODES)[number];
  cols: QuoteColors;
};

export const QUOTE_DURS = DECO_RANGE.quote.bubbleSec;
/** 처음 값(시안 8-11의 첫 캐릭터 — 통통 · 둥실둥실 · 둥근 말풍선 · 위 · 3초 · 홈 테마 색) */
export const QUOTE_0: QuoteCfg = {
  img: null,
  flip: false,
  lines: [],
  ord: "rand",
  mo: "bounce",
  idle: "float",
  bub: "round",
  pos: "top",
  dur: 3,
  color: "home",
  cols: { bb: "#ffffff", bt: "#111111", bl: "#111111" },
};
/** 누를 때 "무작위"가 고르는 모션(없음 · 무작위는 빼고 — 시안 RM) */
export const QUOTE_RANDOM_POOL = QUOTE_MOTIONS.filter((m) => m !== "random" && m !== "none");

function readLines(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((v) => cleanLine(v, QUOTE_LIMITS.line))
    .filter((v): v is string => v !== null)
    .slice(0, QUOTE_LIMITS.lines);
}

export function readQuote(raw: unknown): QuoteCfg {
  const o = isObj(raw) ? raw : {};
  const c = isObj(o.cols) ? o.cols : {};
  return {
    img: toImageRef(o.img),
    flip: o.flip === true,
    lines: readLines(o.lines),
    ord: oneOf(o.ord, QUOTE_ORDER) ? o.ord : QUOTE_0.ord,
    mo: oneOf(o.mo, QUOTE_MOTIONS) ? o.mo : QUOTE_0.mo,
    idle: oneOf(o.idle, QUOTE_IDLE) ? o.idle : QUOTE_0.idle,
    bub: oneOf(o.bub, QUOTE_BUBBLES) ? o.bub : QUOTE_0.bub,
    pos: oneOf(o.pos, QUOTE_POSITIONS) ? o.pos : QUOTE_0.pos,
    dur: (QUOTE_DURS as readonly number[]).includes(o.dur as number) ? (o.dur as number) : QUOTE_0.dur,
    color: oneOf(o.color, QUOTE_COLOR_MODES) ? o.color : QUOTE_0.color,
    cols: { bb: hex(c.bb, QUOTE_0.cols.bb), bt: hex(c.bt, QUOTE_0.cols.bt), bl: hex(c.bl, QUOTE_0.cols.bl) },
  };
}

export function checkQuote(raw: unknown): QuoteCfg | null {
  if (!isObj(raw) || !onlyKeys(raw, ["img", "flip", "lines", "ord", "mo", "idle", "bub", "pos", "dur", "color", "cols"])) return null;
  const img = raw.img === null || raw.img === undefined ? null : toImageRef(raw.img);
  if (raw.img !== null && raw.img !== undefined && !img) return null;
  if (typeof raw.flip !== "boolean") return null;
  if (!Array.isArray(raw.lines) || raw.lines.length > QUOTE_LIMITS.lines) return null;
  const lines: string[] = [];
  for (const l of raw.lines) {
    const v = cleanLine(l, QUOTE_LIMITS.line);
    if (v === null) return null;
    lines.push(v);
  }
  if (!oneOf(raw.ord, QUOTE_ORDER) || !oneOf(raw.mo, QUOTE_MOTIONS) || !oneOf(raw.idle, QUOTE_IDLE) || !oneOf(raw.bub, QUOTE_BUBBLES) || !oneOf(raw.pos, QUOTE_POSITIONS)) return null;
  if (!(QUOTE_DURS as readonly number[]).includes(raw.dur as number)) return null;
  if (!oneOf(raw.color, QUOTE_COLOR_MODES)) return null;
  const c = raw.cols;
  if (!isObj(c) || !onlyKeys(c, ["bb", "bt", "bl"]) || ![c.bb, c.bt, c.bl].every((v) => typeof v === "string" && HEX.test(v))) return null;
  return {
    img,
    flip: raw.flip,
    lines,
    ord: raw.ord,
    mo: raw.mo,
    idle: raw.idle,
    bub: raw.bub,
    pos: raw.pos,
    dur: raw.dur as number,
    color: raw.color,
    cols: { bb: (c.bb as string).toLowerCase(), bt: (c.bt as string).toLowerCase(), bl: (c.bl as string).toLowerCase() },
  };
}

/**
 * 다음 대사 고르기(시안 fire) — 차례대로면 다음 줄, 무작위면 직전과 다른 줄(대사가 둘 이상일 때).
 * rnd는 시험에서 바꿔 넣으려고.
 */
export function nextLine(c: Pick<QuoteCfg, "lines" | "ord">, last: number | null, rnd = Math.random): number | null {
  const n = c.lines.length;
  if (!n) return null;
  if (c.ord === "seq") return last === null ? 0 : (last + 1) % n;
  let i = Math.floor(rnd() * n);
  if (n > 1 && i === last) i = (i + 1) % n;
  return i;
}

/** 누를 때의 모션 — 무작위면 직전과 다른 모션(시안 Version 275) */
export function nextMotion(mo: QuoteMotion, last: QuoteMotion | null, rnd = Math.random): QuoteMotion {
  if (mo !== "random") return mo;
  const pool = QUOTE_RANDOM_POOL;
  let m = pool[Math.floor(rnd() * pool.length)]!;
  if (pool.length > 1 && m === last) m = pool[(pool.indexOf(m) + 1) % pool.length]!;
  return m;
}

/* ── 스티커 보관함 ───────────────────────────────────── */

/** 모양만(레이아웃) — 안 설정은 빈 묶음(D5 6장) */
export function checkStickers(raw: unknown): Record<string, never> | null {
  return isObj(raw) && Object.keys(raw).length === 0 ? {} : null;
}

/* ── 꾸밈 창 ─────────────────────────────────────────── */

export type PopupType = (typeof POPUP_TYPES)[number];
export type PopupChrome = (typeof POPUP_CHROMES)[number];
export type PopupFx = (typeof POPUP_FX)[number];
export type PopupIcon = (typeof POPUP_ICONS)[number];
/** 창 안의 글자 칸(종류마다 쓰는 칸이 달라요 — 시안 DEF) */
export const POPUP_TX_KEYS = ["title", "msg", "sub", "b1", "b2", "file", "status", "from", "time", "logo", "q", "hint", "code"] as const;
export type PopupTxKey = (typeof POPUP_TX_KEYS)[number];
export type PopupCfg = { chrome: PopupChrome; fx: PopupFx; max: number; icon: PopupIcon; tx: Partial<Record<PopupTxKey, string>> };

/** 종류마다 쓰는 글자 칸(차례 = 창 안 위에서 아래 — 설정 › 글자 탭의 차례) */
export const POPUP_FIELDS: Record<PopupType, readonly PopupTxKey[]> = {
  error: ["title", "msg", "sub", "b1", "b2"],
  download: ["title", "file", "status", "b1"],
  message: ["title", "from", "time", "msg", "b1", "b2"],
  search: ["title", "logo", "q", "b1", "hint"],
  notfound: ["title", "code", "msg", "sub", "b1"],
  trash: ["title", "msg", "sub", "b1", "b2"],
};

const CM = DECO_RANGE.popup.cascadeMax;
/** 처음 값(시안 8-17 새로 꺼낸 창 — 효과 없음 · 기본 모양 · 연달아 뜨는 최대 4 · 오류 그림) */
export const POPUP_0: PopupCfg = { chrome: "flat", fx: "none", max: CM.default, icon: "x", tx: {} };

function readPopupTx(raw: unknown): Partial<Record<PopupTxKey, string>> {
  const out: Partial<Record<PopupTxKey, string>> = {};
  if (!isObj(raw)) return out;
  for (const k of POPUP_TX_KEYS) {
    const v = cleanLine(raw[k], POPUP_TX_MAX);
    if (v && v.trim()) out[k] = v;
  }
  return out;
}

export function readPopup(raw: unknown): PopupCfg {
  const o = isObj(raw) ? raw : {};
  return {
    chrome: oneOf(o.chrome, POPUP_CHROMES) ? o.chrome : POPUP_0.chrome,
    fx: oneOf(o.fx, POPUP_FX) ? o.fx : POPUP_0.fx,
    max: clampNum(o.max, CM.min, CM.max, POPUP_0.max),
    icon: oneOf(o.icon, POPUP_ICONS) ? o.icon : POPUP_0.icon,
    tx: readPopupTx(o.tx),
  };
}

export function checkPopup(raw: unknown): PopupCfg | null {
  if (!isObj(raw) || !onlyKeys(raw, ["chrome", "fx", "max", "icon", "tx"])) return null;
  if (!oneOf(raw.chrome, POPUP_CHROMES) || !oneOf(raw.fx, POPUP_FX) || !oneOf(raw.icon, POPUP_ICONS) || !inRange(raw.max, CM.min, CM.max)) return null;
  const t = raw.tx ?? {};
  if (!isObj(t) || !onlyKeys(t, POPUP_TX_KEYS)) return null;
  const tx: Partial<Record<PopupTxKey, string>> = {};
  for (const k of Object.keys(t) as PopupTxKey[]) {
    const v = cleanLine(t[k], POPUP_TX_MAX);
    if (v === null) return null;
    if (v.trim()) tx[k] = v;
  }
  return { chrome: raw.chrome, fx: raw.fx, max: raw.max as number, icon: raw.icon, tx };
}

/** 창 종류(레이아웃 칸 — 모르는 값이면 오류창) */
export function popupType(layout: string): PopupType {
  return oneOf(layout, POPUP_TYPES) ? layout : "error";
}

/**
 * "저절로 연달아 뜨기"의 지금 개수 — 0.38초마다 하나씩 최대 개수까지 쌓이고 잠깐(네 걸음) 멈췄다 하나로 돌아가요(시안 tick % (max + 4)).
 * 돌려주는 값 = 원래 창 뒤에 더 뜬 창 수. **최대 개수는 원래 창까지 센 수**예요(시안은 원래 창 + 최대 개수였어요 — 23-F19-followup 2장 ③).
 */
export function autoCount(tick: number, max: number): number {
  return Math.min(tick % (max + 3), max - 1);
}

/** "누르면 연달아 뜨기" — 단추를 누를 때마다 하나 더(원래 창까지 세어 최대 개수를 넘으면 다 닫혀요) */
export function cascadeNext(copies: number, max: number): { copies: number; reset: boolean } {
  return copies + 2 > max ? { copies: 0, reset: true } : { copies: copies + 1, reset: false };
}

/** 연달아 뜬 창이 비껴 놓이는 거리(px — 시안 22px) */
export const POPUP_CASCADE_STEP = POPUP_CASCADE.step;
/** "저절로 연달아 뜨기"의 한 걸음(초 — 시안 0.38초) */
export const POPUP_AUTO_SEC = POPUP_CASCADE.autoSec;
