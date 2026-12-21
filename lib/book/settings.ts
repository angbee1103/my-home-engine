/**
 * 리플레이북 설정(F15 · 시안 9-7 · 9-8 · D4 4-7 · D3 5-4 "책 설정 묶음").
 *
 * - `BookSettings` = 설정 묶음에 저장되는 값(판형 · 여백 · 글 · 색 · 장 · 표지 모양 · 권 나누기). 열쇠 이름은 배포 뒤 못 바꿔요
 *   (book_presets.settings — F23에서 D5 15장 C에 적기).
 * - 표지 사진 · 표지 글 · 표지 색 · 올린 글꼴 파일은 **저장하지 않아요**(시안 "표지 사진·사진 배치와 표지 글은 로그마다 달라서 저장하지 않아요") — `CoverState`.
 * - readSettings = 너그럽게(옛 값 · 모르는 값은 처음 값) / checkSettings = 문이 저장 전에 엄하게.
 */

import { BOOK_BLEEDS, BOOK_COVER, BOOK_MARGINS, BOOK_PAPERS, BOOK_SAMPLE, BOOK_SIZES, BOOK_SPLIT, BOOK_TEXT } from "@/lib/config/limits";
import {
  BOOK_BIND,
  BOOK_CHAT,
  BOOK_COLOR,
  BOOK_COVER_MODE,
  BOOK_COVER_SHAPE,
  BOOK_FONT_KEYS,
  BOOK_OUT,
  BOOK_PAPER_KEYS,
  BOOK_PNO,
  BOOK_READ,
  BOOK_SIZE_KEYS,
  BOOK_TEMPLATE_KEYS,
  BOOK_TITLE_POS,
  BOOK_TOC_STYLES,
  LOG_DICE_CARDS,
  READ_ALIGNS,
} from "@/lib/config/keys";
import type { Check } from "@/lib/data/validate";

export type BookSize = (typeof BOOK_SIZE_KEYS)[number];
export type BookFont = (typeof BOOK_FONT_KEYS)[number];
export type BookPaper = (typeof BOOK_PAPER_KEYS)[number];
export type DiceCard = (typeof LOG_DICE_CARDS)[number];

export type BookSettings = {
  v: 1;
  size: BookSize;
  /** 직접 고른 판형(mm) — size가 custom일 때만 씀 */
  w: number;
  h: number;
  m_in: number;
  m_out: number;
  m_top: number;
  m_bot: number;
  bleed: (typeof BOOK_BLEEDS)[number];
  marks: boolean;
  safe: boolean;
  out: (typeof BOOK_OUT)[number];
  bind: (typeof BOOK_BIND)[number];
  paper: BookPaper;
  color: (typeof BOOK_COLOR)[number];
  read: (typeof BOOK_READ)[number];
  chat: (typeof BOOK_CHAT)[number];
  dice: DiceCard;
  stat: boolean;
  head: boolean;
  font: BookFont;
  pt: number;
  lh: number;
  /** 다른 종류 줄 사이(줄 간격과 같은 단위 · 요청 2026-12-04) */
  gap: number;
  /** 같은 종류 줄 사이(같은 단위 · 2026-12-08) */
  same: number;
  /** 글 정렬(요청 2026-12-04 · 처음 값 = 양쪽 맞춤 + 마지막 줄 왼쪽) */
  align: (typeof READ_ALIGNS)[number];
  pno: (typeof BOOK_PNO)[number];
  title_pg: boolean;
  copy_pg: boolean;
  chap_right: boolean;
  chap_new: boolean;
  toc: boolean;
  /** 목차 모양(요청 2026-12-04 — 세계형 책의 목차 모양처럼) */
  toc_style: (typeof BOOK_TOC_STYLES)[number];
  cov_mode: (typeof BOOK_COVER_MODE)[number];
  cov_shape: (typeof BOOK_COVER_SHAPE)[number];
  cov_tsz: number;
  cov_pos: (typeof BOOK_TITLE_POS)[number];
  tmpl: (typeof BOOK_TEMPLATE_KEYS)[number];
  tmpl_on: boolean;
  split: boolean;
  max_p: number;
};

/** 시안 9-7 DEF 그대로(gap · align · toc_style은 요청 2026-12-04로 더함 — 처음 값은 Claude가 정함) */
export const BOOK_DEFAULT: BookSettings = {
  v: 1,
  size: "a5",
  w: BOOK_SIZES.a5.w,
  h: BOOK_SIZES.a5.h,
  m_in: BOOK_MARGINS.normal.in,
  m_out: BOOK_MARGINS.normal.out,
  m_top: BOOK_MARGINS.normal.top,
  m_bot: BOOK_MARGINS.normal.bot,
  bleed: 3,
  marks: true,
  safe: true,
  out: "single",
  bind: "perfect",
  paper: "mojo80",
  color: "color",
  read: "script",
  chat: "drop",
  dice: "min",
  stat: true,
  head: true,
  font: "gowun-batang",
  pt: BOOK_TEXT.pt.default,
  lh: BOOK_TEXT.lh.default,
  gap: BOOK_TEXT.gap.default,
  same: BOOK_TEXT.same.default,
  align: "justify",
  pno: "center",
  title_pg: true,
  copy_pg: true,
  chap_right: true,
  chap_new: true,
  toc: true,
  toc_style: "dots",
  cov_mode: "sep",
  cov_shape: "spread",
  cov_tsz: BOOK_COVER.titleSize.default,
  cov_pos: "low",
  tmpl: "t3",
  tmpl_on: false,
  split: false,
  max_p: BOOK_SPLIT.default,
};

export const SAMPLE_DEFAULT = BOOK_SAMPLE.default;

/* ── 표지(저장 안 함) ─────────────────────────────────── */

export type PieceKey = "f" | "b" | "s" | "w";
/** 표지 사진 한 장 — 주소는 이 기기 안(blob:)이거나 문이 준 그림 주소 */
export type CoverImage = { url: string; w: number; h: number; label: string; from: "card" | "album" | "device" };
export type CoverPiece = { img: CoverImage | null; place: "box" | "top" | "full"; zoom: number; x: number; y: number; dim: number; tx: "white" | "dark" };
export type CoverState = {
  title: string;
  sub: string;
  author: string;
  date: string;
  back: string;
  /** null = 테마 포인트 색 */
  bg: string | null;
  pieces: Record<PieceKey, CoverPiece>;
};

const piece = (place: CoverPiece["place"]): CoverPiece => ({ img: null, place, zoom: 100, x: 50, y: 50, dim: BOOK_COVER.dim.default, tx: "white" });
export const newPieces = (): Record<PieceKey, CoverPiece> => ({ f: piece("box"), b: piece("box"), s: piece("full"), w: piece("full") });

/* ── 판형 ─────────────────────────────────────────────── */

export function pageSize(s: Pick<BookSettings, "size" | "w" | "h">): { W: number; H: number } {
  if (s.size === "custom") return { W: s.w, H: s.h };
  const z = BOOK_SIZES[s.size];
  return { W: z.w, H: z.h };
}

export const paperMm = (p: BookPaper) => BOOK_PAPERS[p];

export type MarginKey = "narrow" | "normal" | "wide";
export function marginPreset(s: Pick<BookSettings, "m_in" | "m_out" | "m_top" | "m_bot">): MarginKey | null {
  for (const k of ["narrow", "normal", "wide"] as const) {
    const m = BOOK_MARGINS[k];
    if (m.in === s.m_in && m.out === s.m_out && m.top === s.m_top && m.bot === s.m_bot) return k;
  }
  return null;
}

/* ── 읽기 · 검사 ──────────────────────────────────────── */

const SETTING_KEYS = Object.keys(BOOK_DEFAULT) as (keyof BookSettings)[];
const has = <T extends string | number>(list: readonly T[], v: unknown): v is T => (list as readonly unknown[]).includes(v);
const num = (v: unknown, lo: number, hi: number, step?: number) => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < lo - 1e-9 || v > hi + 1e-9) return false;
  if (!step) return true;
  const k = (v - lo) / step;
  return Math.abs(k - Math.round(k)) < 1e-6;
};
const bool = (v: unknown) => typeof v === "boolean";

/** 칸 하나가 맞는 값인가 */
const okField: { [K in keyof BookSettings]: (v: unknown) => boolean } = {
  v: (v) => v === 1,
  size: (v) => has(BOOK_SIZE_KEYS, v),
  w: (v) => num(v, BOOK_SIZES.custom.wMin, BOOK_SIZES.custom.wMax),
  h: (v) => num(v, BOOK_SIZES.custom.hMin, BOOK_SIZES.custom.hMax),
  m_in: (v) => num(v, BOOK_MARGINS.min, BOOK_MARGINS.max, BOOK_MARGINS.step),
  m_out: (v) => num(v, BOOK_MARGINS.min, BOOK_MARGINS.max, BOOK_MARGINS.step),
  m_top: (v) => num(v, BOOK_MARGINS.min, BOOK_MARGINS.max, BOOK_MARGINS.step),
  m_bot: (v) => num(v, BOOK_MARGINS.min, BOOK_MARGINS.max, BOOK_MARGINS.step),
  bleed: (v) => has(BOOK_BLEEDS, v),
  marks: bool,
  safe: bool,
  out: (v) => has(BOOK_OUT, v),
  bind: (v) => has(BOOK_BIND, v),
  paper: (v) => has(BOOK_PAPER_KEYS, v),
  color: (v) => has(BOOK_COLOR, v),
  read: (v) => has(BOOK_READ, v),
  chat: (v) => has(BOOK_CHAT, v),
  dice: (v) => has(LOG_DICE_CARDS, v),
  stat: bool,
  head: bool,
  font: (v) => has(BOOK_FONT_KEYS, v),
  pt: (v) => num(v, BOOK_TEXT.pt.min, BOOK_TEXT.pt.max, BOOK_TEXT.pt.step),
  lh: (v) => num(v, BOOK_TEXT.lh.min, BOOK_TEXT.lh.max, BOOK_TEXT.lh.step),
  gap: (v) => num(v, BOOK_TEXT.gap.min, BOOK_TEXT.gap.max, BOOK_TEXT.gap.step),
  same: (v) => num(v, BOOK_TEXT.same.min, BOOK_TEXT.same.max, BOOK_TEXT.same.step),
  align: (v) => has(READ_ALIGNS, v),
  pno: (v) => has(BOOK_PNO, v),
  title_pg: bool,
  copy_pg: bool,
  chap_right: bool,
  chap_new: bool,
  toc: bool,
  toc_style: (v) => has(BOOK_TOC_STYLES, v),
  cov_mode: (v) => has(BOOK_COVER_MODE, v),
  cov_shape: (v) => has(BOOK_COVER_SHAPE, v),
  cov_tsz: (v) => num(v, BOOK_COVER.titleSize.min, BOOK_COVER.titleSize.max, BOOK_COVER.titleSize.step),
  cov_pos: (v) => has(BOOK_TITLE_POS, v),
  tmpl: (v) => has(BOOK_TEMPLATE_KEYS, v),
  tmpl_on: bool,
  split: bool,
  max_p: (v) => num(v, BOOK_SPLIT.min, BOOK_SPLIT.max, BOOK_SPLIT.step),
};

/** 너그럽게 — 맞지 않는 칸은 처음 값 */
export function readSettings(raw: unknown): BookSettings {
  const o = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const out = { ...BOOK_DEFAULT } as Record<string, unknown>;
  for (const k of SETTING_KEYS) if (okField[k](o[k])) out[k] = o[k];
  return out as BookSettings;
}

/** 엄하게 — 모든 칸이 있어야 하고 맞아야 해요(모르는 칸이 있어도 거절 — 글자 · 코드를 끼워 넣지 못하게) */
export function checkSettings(raw: unknown): Check<BookSettings> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, field: "settings" };
  // 같은 종류 줄 사이(2026-12-08)는 늦게 생긴 칸 — 빠져 있으면 처음 값(그 전에 만든 화면 · 묶음도 받게)
  const o = { ...(raw as Record<string, unknown>) };
  if (o.same === undefined) o.same = BOOK_DEFAULT.same;
  for (const k of Object.keys(o)) if (!(SETTING_KEYS as string[]).includes(k)) return { ok: false, field: "settings" };
  for (const k of SETTING_KEYS) if (!okField[k](o[k])) return { ok: false, field: k };
  return { ok: true, value: { ...(o as BookSettings) } };
}

/** 설정 묶음에 넣을 값만(표지 사진 · 글 · 색은 이 형에 아예 없어요) */
export const pickSettings = (s: BookSettings): BookSettings => Object.fromEntries(SETTING_KEYS.map((k) => [k, s[k]])) as BookSettings;
