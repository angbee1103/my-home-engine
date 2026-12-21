/**
 * TRPG 백업 로그의 자료(F14 — D3 5-4 · D5 7-7 · D4 4-7 · 시안 9-3 ~ 9-6).
 *
 * - **로그 줄**(log_lines 표): 어느 세션 · 차례(ord) · 시각(at) · 탭(본문 main / 잡담 chat) · 화자(who — 이름 글자) ·
 *   종류(D5 15장 C — say 대사 · narr 나레이션 · dice 주사위 · stat 상태 변화 · sep 구분선(글이 있으면 판정 안내 줄) · end 엔딩 · doc 받은 자료) · 글 · 주사위(식 · 기능 · 목표치 · 값 · 결과) · 여기서 장 시작(장 제목).
 * - **로그 화자**(log_speakers 표): 이름 · 역할 · 이름색 · 얼굴. 세션마다 한 벌(그 로그를 보는 사람에게 문이 붙여 줌) +
 *   "다음 로그에도 기억"을 켠 것은 게시판에 한 벌 더(다음 가져오기의 처음 값 · 그 게시판에 쓸 수 있는 사람만 읽음 — D7 9장 1번).
 * - **로그 보기의 처음 모습**(session.log_view `{ mode, chat, dice, dice_color, font, size, lh, gap, side }` — D5 15장 E): 대본형 / 소설형 · 잡담 · 주사위 카드 · 판정 색(D5 7-7 · 처음 값 = 대본형 · 접기 · 미니멀 · 테마 색)
 *   + 글 모양(글꼴 · 글자 크기 · 줄 간격 · 줄 사이 간격 · 양옆 여백 — 요청 2026-12-04 · null = 기본). **가져올 때 쓴 사람만 정해요 — 보는 사람은 못 바꿔요.**
 * - **기억한 글 모양**(log_styles 표): "다음 로그에도 이 글 모양 쓰기"를 켠 사람 · 게시판마다 한 벌 — **본인만** 읽고 써요(쓰던 글처럼 · 백업에 안 들어감).
 *
 * 줄 · 화자의 칸 이름(ord · at · tab · who · kind · text · dice · stat · chapter / name · role · color · face)은 F14가 정했어요 —
 * 배포 뒤 못 바꿔요(F23에서 D5 15장 C에 적기).
 *
 * readX = 너그럽게 읽기(옛 자료 · 모르는 값은 처음 값) / checkX = 문이 쓰기 전에 엄하게 보기(틀리면 그 칸 이름으로 거절).
 */

import { LOG_LIMITS, LOG_ROLL_LIMITS, LOG_TYPE } from "@/lib/config/limits";
import { BASE_FONTS, type BaseFont, LOG_CHAT, LOG_DICE_CARDS, LOG_DICE_COLORS, LOG_FROM, LOG_LINE_KINDS, LOG_ROLES, LOG_TABS, LOG_VIEWS, ROLL_GRADES, READ_ALIGNS } from "@/lib/config/keys";
import { toCrop, toImageRef, type Crop, type ImageRef } from "@/lib/media/refs";
import { dayKey } from "@/lib/text/date";
import type { Check } from "./validate";

export type LogKind = (typeof LOG_LINE_KINDS)[number];
export type LogTab = (typeof LOG_TABS)[number];
export type LogRole = (typeof LOG_ROLES)[number];
export type RollGrade = (typeof ROLL_GRADES)[number];
export type LogFrom = (typeof LOG_FROM)[number];

/** 주사위 한 번(줄의 dice 칸): 식 · 기능 이름 · 목표치 · 나온 값 · 결과 글 · 등급 · 주사위 눈 · 피해 */
export type LogRoll = { expr: string; skill: string; target: number | null; value: number | null; result: string; grade: RollGrade; dice: number[]; dmg: number | null };
/** 상태 변화(SAN 80 → 79) */
export type LogStat = { name: string; from: number; to: number };

export type LogLine = {
  ord: number;
  /** 시각(ISO) — 붙여넣기는 없음 */
  at: string | null;
  tab: LogTab;
  /** 화자 이름("" = 없음 — 나레이션 · 구분선) */
  who: string;
  kind: LogKind;
  text: string;
  dice?: LogRoll;
  stat?: LogStat;
  /** 여기서 장이 시작돼요(장 제목) */
  chapter?: string;
};

export type LogFace = { img: ImageRef; crop: Crop };
export type LogSpeaker = { name: string; role: LogRole; color: string; face: LogFace | null };

/**
 * 글 모양 — 모두 null이면 기본(보기 방식마다 처음 값).
 * font = 기본 글꼴 넷 가운데 / size = 글자 px(LOG_TYPE.size) / lh = 줄 간격(LOG_TYPE.lh) /
 * gap = 다른 종류 줄 사이(숫자 · 줄 간격과 같은 단위 — 요청 2026-12-04) / same = 같은 종류 줄 사이(같은 단위 — 2026-12-08) /
 * side = 0 ~ 4 걸음(2 = 보통) /
 * align = 글 정렬(READ_ALIGNS · 기본 = 양쪽 맞춤 + 마지막 줄 왼쪽)
 */
export type LogType = { font: BaseFont | null; size: number | null; lh: number | null; gap: number | null; same: number | null; side: number | null; align: TextAlign | null };
export const LOG_TYPE_0: LogType = { font: null, size: null, lh: null, gap: null, same: null, side: null, align: null };
export const LOG_TYPE_KEYS = ["font", "size", "lh", "gap", "same", "side", "align"] as const;
export type TextAlign = (typeof READ_ALIGNS)[number];

/** D5 15장 E session.log_view `{ mode, chat, dice, dice_color }` + 글 모양 */
export type LogView = {
  mode: (typeof LOG_VIEWS)[number];
  chat: (typeof LOG_CHAT)[number];
  dice: (typeof LOG_DICE_CARDS)[number];
  dice_color: (typeof LOG_DICE_COLORS)[number];
} & LogType;

/** 로그 보기의 처음 모습 — D5 7-7 "대본형 · 잡담 접기 · 미니멀 · 테마 색" · 글 모양은 기본 */
export const LOG_VIEW_0: LogView = { mode: "script", chat: "fold", dice: "min", dice_color: "theme", ...LOG_TYPE_0 };

/** 이름색 고르기(시안 9-5의 여덟 색) */
export const LOG_PALETTE = ["#4f7aa6", "#a6524f", "#7d6aa0", "#3f7f6c", "#b07a2a", "#c0587a", "#8a7f6d", "#4a4a4a"] as const;
/** 잡담(플레이어) 이름의 처음 색 */
export const LOG_CHAT_COLOR = "#888888";

const COLOR = /^#[0-9a-fA-F]{6}$/;
const len = (s: string) => [...s].length;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const clip = (v: unknown, max: number) => [...str(v)].slice(0, max).join("");
const oneOf = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);
const has = <T extends string>(list: readonly T[], v: unknown): v is T => (list as readonly string[]).includes(v as string);
/** 줄 글에서 빼는 조종 글자(줄바꿈 · 탭은 남김) */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f‪-‮⁦-⁩]/g;
const cleanText = (s: string) => s.replace(/\r\n?/g, "\n").replace(CONTROL, "");
const cleanName = (s: string) => s.replace(/[\r\n\t]+/g, " ").replace(CONTROL, "").trim();
const isoOk = (v: unknown): v is string => typeof v === "string" && v.length <= LOG_ROLL_LIMITS.at && !Number.isNaN(new Date(v).getTime());
const intOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);

/* ── 처음 모습 ──────────────────────────────────────────── */

const STEP = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < LOG_TYPE.steps;
/** 0.1 걸음의 숫자(범위 안) */
const TENTHS = (lo: number, hi: number) => (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= lo - 1e-9 && v <= hi + 1e-9 && Math.abs(v * 10 - Math.round(v * 10)) < 1e-6;
const inList = (list: readonly number[], v: unknown) => typeof v === "number" && list.includes(v);
/** 글 모양 칸 하나가 맞는 값인가(null = 기본도 맞음) */
const typeOk: Record<keyof LogType, (v: unknown) => boolean> = {
  font: (v) => (BASE_FONTS as readonly unknown[]).includes(v),
  size: (v) => inList(LOG_TYPE.size, v),
  lh: (v) => inList(LOG_TYPE.lh, v),
  gap: TENTHS(LOG_TYPE.gap.min, LOG_TYPE.gap.max),
  same: TENTHS(LOG_TYPE.same.min, LOG_TYPE.same.max),
  side: STEP,
  align: (v) => (READ_ALIGNS as readonly unknown[]).includes(v),
};

/** 글 모양 — 너그럽게(모르는 값은 기본) */
export function readType(raw: unknown): LogType {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = { ...LOG_TYPE_0 } as Record<keyof LogType, unknown>;
  for (const k of LOG_TYPE_KEYS) if (typeOk[k](o[k])) out[k] = o[k];
  return out as LogType;
}

/** 글 모양 — 엄하게(빠진 칸은 기본 · 틀린 값은 거절) */
export function checkType(raw: unknown): Check<LogType> {
  const o = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
  if (!o) return { ok: false, field: "type" };
  const out = { ...LOG_TYPE_0 } as Record<keyof LogType, unknown>;
  for (const k of LOG_TYPE_KEYS) {
    const v = o[k];
    if (v === undefined || v === null) continue;
    if (!typeOk[k](v)) return { ok: false, field: k };
    out[k] = v;
  }
  return { ok: true, value: out as LogType };
}

export const pickType = (v: LogView | LogType): LogType => ({ font: v.font, size: v.size, lh: v.lh, gap: v.gap, same: v.same ?? null, side: v.side, align: v.align });
export const isTypeDefault = (t: LogType) => LOG_TYPE_KEYS.every((k) => t[k] === null);

export function readView(raw: unknown): LogView {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    mode: oneOf(LOG_VIEWS, o.mode, LOG_VIEW_0.mode),
    chat: oneOf(LOG_CHAT, o.chat, LOG_VIEW_0.chat),
    dice: oneOf(LOG_DICE_CARDS, o.dice, LOG_VIEW_0.dice),
    dice_color: oneOf(LOG_DICE_COLORS, o.dice_color, LOG_VIEW_0.dice_color),
    ...readType(o),
  };
}

export function checkView(raw: unknown): Check<LogView> {
  const o = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
  if (!o || !has(LOG_VIEWS, o.mode) || !has(LOG_CHAT, o.chat) || !has(LOG_DICE_CARDS, o.dice) || !has(LOG_DICE_COLORS, o.dice_color)) return { ok: false, field: "view" };
  const t = checkType(o);
  if (!t.ok) return { ok: false, field: "view" };
  return { ok: true, value: { mode: o.mode, chat: o.chat, dice: o.dice, dice_color: o.dice_color, ...t.value } };
}

/* ── 줄 ─────────────────────────────────────────────────── */

function readRoll(raw: unknown): LogRoll {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    expr: clip(o.expr, LOG_ROLL_LIMITS.expr),
    skill: clip(o.skill, LOG_ROLL_LIMITS.skill),
    target: intOrNull(o.target),
    value: intOrNull(o.value),
    result: clip(o.result, LOG_ROLL_LIMITS.result),
    grade: oneOf(ROLL_GRADES, o.grade, "none"),
    dice: Array.isArray(o.dice) ? o.dice.map(intOrNull).filter((n): n is number => n !== null).slice(0, LOG_ROLL_LIMITS.dice) : [],
    dmg: intOrNull(o.dmg),
  };
}

/** 너그럽게 읽기 — 로그 보기 · 고치기가 써요 */
export function readLine(raw: unknown, ord: number): LogLine {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const kind = oneOf(LOG_LINE_KINDS, o.kind, "narr");
  const line: LogLine = {
    ord,
    at: isoOk(o.at) ? o.at : null,
    tab: oneOf(LOG_TABS, o.tab, "main"),
    who: cleanName(clip(o.who, LOG_LIMITS.name)),
    kind,
    text: cleanText(clip(o.text, LOG_LIMITS.text)),
  };
  if (kind === "dice") line.dice = readRoll(o.dice);
  if (kind === "stat") {
    const s = (o.stat && typeof o.stat === "object" ? o.stat : {}) as Record<string, unknown>;
    line.stat = { name: clip(s.name, LOG_ROLL_LIMITS.stat), from: intOrNull(s.from) ?? 0, to: intOrNull(s.to) ?? 0 };
  }
  const chap = typeof o.chapter === "string" ? cleanName(clip(o.chapter, LOG_LIMITS.chapter)) : null;
  if (chap !== null) line.chapter = chap;
  return line;
}

const finiteInt = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;

/**
 * 엄하게 보기 — 서버가 줄마다 다시 봐요(D8 7-5 "서버가 줄마다 다시 검사").
 * 차례(ord)는 화면이 보낸 값을 안 믿고 문이 받은 차례대로 다시 매겨요.
 */
export function checkLine(raw: unknown): Check<Omit<LogLine, "ord">> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, field: "line" };
  const o = raw as Record<string, unknown>;
  if (!has(LOG_LINE_KINDS, o.kind) || !has(LOG_TABS, o.tab)) return { ok: false, field: "line" };
  if (o.at !== null && o.at !== undefined && !isoOk(o.at)) return { ok: false, field: "at" };
  if (typeof o.who !== "string" || len(o.who) > LOG_LIMITS.name || /[\r\n]/.test(o.who)) return { ok: false, field: "who" };
  if (typeof o.text !== "string" || len(o.text) > LOG_LIMITS.text) return { ok: false, field: "text" };
  const out: Omit<LogLine, "ord"> = { at: (o.at as string | null | undefined) ?? null, tab: o.tab, who: cleanName(o.who), kind: o.kind, text: cleanText(o.text) };
  if (o.kind === "dice") {
    const r = (o.dice && typeof o.dice === "object" ? o.dice : null) as Record<string, unknown> | null;
    if (!r) return { ok: false, field: "dice" };
    const okStr = (v: unknown, max: number) => v === undefined || (typeof v === "string" && len(v) <= max);
    const okNum = (v: unknown) => v === undefined || v === null || finiteInt(v, -999999, 999999);
    if (!okStr(r.expr, LOG_ROLL_LIMITS.expr) || !okStr(r.skill, LOG_ROLL_LIMITS.skill) || !okStr(r.result, LOG_ROLL_LIMITS.result) || !okNum(r.target) || !okNum(r.value) || !okNum(r.dmg)) return { ok: false, field: "dice" };
    if (r.grade !== undefined && !has(ROLL_GRADES, r.grade)) return { ok: false, field: "dice" };
    if (r.dice !== undefined && (!Array.isArray(r.dice) || r.dice.length > LOG_ROLL_LIMITS.dice || !r.dice.every((n) => finiteInt(n, 0, 9999)))) return { ok: false, field: "dice" };
    out.dice = readRoll(r);
  } else if (o.dice !== undefined) return { ok: false, field: "dice" };
  if (o.kind === "stat") {
    const s = (o.stat && typeof o.stat === "object" ? o.stat : null) as Record<string, unknown> | null;
    if (!s || typeof s.name !== "string" || len(s.name) > LOG_ROLL_LIMITS.stat || !finiteInt(s.from, -999999, 999999) || !finiteInt(s.to, -999999, 999999)) return { ok: false, field: "stat" };
    out.stat = { name: cleanName(s.name), from: s.from as number, to: s.to as number };
  } else if (o.stat !== undefined) return { ok: false, field: "stat" };
  if (o.chapter !== undefined) {
    if (typeof o.chapter !== "string" || len(o.chapter) > LOG_LIMITS.chapter || /[\r\n]/.test(o.chapter)) return { ok: false, field: "chapter" };
    out.chapter = cleanName(o.chapter);
  }
  return { ok: true, value: out };
}

/* ── 화자 ───────────────────────────────────────────────── */

function readFace(raw: unknown): LogFace | null {
  const o = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
  const img = o ? toImageRef(o.img) : null;
  return img ? { img, crop: toCrop(o!.crop) } : null;
}

export function readSpeaker(raw: unknown): LogSpeaker | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const name = cleanName(clip(o.name, LOG_LIMITS.name));
  if (!name) return null;
  return { name, role: oneOf(LOG_ROLES, o.role, "pc"), color: typeof o.color === "string" && COLOR.test(o.color) ? o.color.toLowerCase() : LOG_CHAT_COLOR, face: readFace(o.face) };
}

export function checkSpeaker(raw: unknown): Check<LogSpeaker> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, field: "speaker" };
  const o = raw as Record<string, unknown>;
  if (typeof o.name !== "string" || !cleanName(o.name) || len(o.name) > LOG_LIMITS.name || /[\r\n]/.test(o.name)) return { ok: false, field: "speaker" };
  if (!has(LOG_ROLES, o.role)) return { ok: false, field: "speaker" };
  if (typeof o.color !== "string" || !COLOR.test(o.color)) return { ok: false, field: "color" };
  let face: LogFace | null = null;
  if (o.face !== null && o.face !== undefined) {
    const f = readFace(o.face);
    // 얼굴은 올린 파일만(앨범 글을 가리키지 않아요 — 로그를 읽는 사람이 앨범은 못 볼 수 있어서)
    if (!f || !("file" in f.img)) return { ok: false, field: "face" };
    face = f;
  }
  return { ok: true, value: { name: cleanName(o.name), role: o.role, color: o.color.toLowerCase(), face } };
}

/** 화자 얼굴 그림들(문이 "이 글의 것 · 내가 올린 것 · 기억해 둔 얼굴"인지 봐요) */
export function speakerRefs(list: LogSpeaker[]): ImageRef[] {
  return list.flatMap((s) => (s.face ? [s.face.img] : []));
}

/* ── 플레이 시간 · 장 ──────────────────────────────────── */

const minutesBetween = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 60000;

/**
 * 본문(main) 줄의 시각으로 플레이 시간을 세요(시안 9-5 "메인 탭 시각으로 90분 넘게 끊기면 다른 날로 나눠 더했어요").
 * 끊긴 덩어리마다 (마지막 − 처음)분을 그 덩어리가 시작한 날(홈 시간대)에 더해요. 시각이 없으면 빈 목록.
 */
export function playDays(lines: Pick<LogLine, "at" | "tab">[], gapMin: number = LOG_LIMITS.gapMin): { d: string; min: number }[] {
  const times = lines.filter((l) => l.tab === "main" && l.at).map((l) => l.at!).sort();
  const out = new Map<string, number>();
  let start: string | null = null;
  let prev: string | null = null;
  const close = () => {
    if (start && prev) {
      const d = dayKey(start);
      out.set(d, (out.get(d) ?? 0) + Math.round(minutesBetween(start, prev)));
    }
  };
  for (const t of times) {
    if (prev && minutesBetween(prev, t) > gapMin) {
      close();
      start = t;
    }
    if (!start) start = t;
    prev = t;
  }
  close();
  return [...out.entries()].map(([d, min]) => ({ d, min })).sort((a, b) => a.d.localeCompare(b.d));
}

/** 앞의 시각 있는 줄에서 gapMin분보다 오래 비는 줄 → 빈 분(4단계의 "여기서 새 장" 자리) */
export function gapsOf(lines: Pick<LogLine, "at">[], gapMin: number = LOG_LIMITS.gapMin): Map<number, number> {
  const out = new Map<number, number>();
  let prev: string | null = null;
  lines.forEach((l, i) => {
    if (!l.at) return;
    if (prev) {
      const m = minutesBetween(prev, l.at);
      if (m > gapMin) out.set(i, Math.round(m));
    }
    prev = l.at;
  });
  return out;
}

/** 분 → "3시간 20분"(시안 hm) */
export function hoursText(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (!h && !m) return "0분";
  return [h ? `${h}시간` : "", m ? `${m}분` : ""].filter(Boolean).join(" ");
}

/** 판정 결과 글 → 등급(코코포리아 · Roll20 CoC 시트의 글 — 긴 낱말부터 견줘요) */
const GRADES: [string, RollGrade][] = [
  ["대실패", "fumble"],
  ["펌블", "fumble"],
  ["대성공", "crit"],
  ["크리티컬", "crit"],
  ["극단적 성공", "extreme"],
  ["대단한 성공", "extreme"],
  ["어려운 성공", "hard"],
  ["보통 성공", "success"],
  ["성공", "success"],
  ["실패", "fail"],
];
export function gradeOf(text: string): { result: string; grade: RollGrade } {
  for (const [w, g] of GRADES) if (text.includes(w)) return { result: w, grade: g };
  return { result: "", grade: "none" };
}

/** 받는 값인지(가짜 문 · 화면이 같이 써요) */
export const isLogRole = (v: unknown): v is LogRole => has(LOG_ROLES, v);
export const isLogFrom = (v: unknown): v is LogFrom => has(LOG_FROM, v);
