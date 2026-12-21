/**
 * 포스팅형 글의 "내용" 칸(D5 7-2 · 15장 E posting · posts.cover) — 문(검사 · 저장)과 화면(읽기)이 같이 써요.
 *
 * 글 data = { v, body, font, size, lh, bg: { mode, color, img, text, dim }, frame, fx, bgm: { url, show }, comments: { on, photos } }
 * 대표 이미지 = posts.cover { img, pc, mob } (PC 4:3과 폰 1:1의 맞춤을 따로 — D4 3-11 · F4 정한 것 ①)
 *
 * - check…는 문이 써요: 틀린 값은 "고칠 곳"으로 돌려줘요(유튜브가 아닌 주소 · 색 코드가 아닌 색).
 * - read…는 화면이 써요: 옛 글 · 모르는 값은 처음 값으로 읽어요(D5 2장 6번).
 */

import { BASE_FONTS, POST_BG_MODES, POST_BG_TEXT, type BaseFont, type PostBgMode, type PostBgText } from "@/lib/config/keys";
import { DECO_RANGE, RICH_SIZE } from "@/lib/config/limits";
import { DEFAULT_FX, normalizeFx, type PostFx } from "@/lib/fx";
import { bgmSource } from "@/lib/media/youtube";
import { toCrop, toImageRef, type Crop, type ImageRef } from "@/lib/media/refs";
import { isHex, normalizeBlocks, plainText, type Blocks } from "@/lib/richtext/blocks";

export type PostBg = { mode: PostBgMode; color: string; img: ImageRef | null; text: PostBgText; dim: number };

/** 글 설정에서 고르는 것(본문 · 제목 · 태그 · 공개 범위 · 대표 이미지 · 연관 포스트 말고) */
export type PostingSettings = {
  font: BaseFont | null;
  size: number;
  lh: number;
  bg: PostBg;
  frame: boolean;
  fx: PostFx;
  bgm: { url: string; show: boolean };
  comments: { on: boolean; photos: boolean };
};

export type Cover = { img: ImageRef; pc: Crop; mob: Crop };

/** 처음 값 — 시안 2-5의 처음 모습(배경 없음 · 겉 테두리 있음 · 테마 효과 · 댓글 받기 켬 · 사진 첨부 허용 켬) */
export const POSTING_DEFAULTS: PostingSettings = {
  font: null,
  size: RICH_SIZE.default,
  lh: 1.9,
  bg: { mode: "none", color: "#2b2b2b", img: null, text: "white", dim: 30 },
  frame: true,
  fx: DEFAULT_FX,
  bgm: { url: "", show: true },
  comments: { on: true, photos: true },
};

const LHS = DECO_RANGE.posting.lineHeights as readonly number[];
const DIM = DECO_RANGE.posting.bgDimPct;
const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);
const clampInt = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d);

function readBg(raw: unknown): PostBg {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = POSTING_DEFAULTS.bg;
  return {
    mode: pick(POST_BG_MODES, o.mode, d.mode),
    color: isHex(o.color) ? (o.color as string) : d.color,
    img: toImageRef(o.img),
    text: pick(POST_BG_TEXT, o.text, d.text),
    dim: clampInt(o.dim, DIM.min, DIM.max, d.dim),
  };
}

/** 글 data → 글 설정(모르는 값 · 빠진 칸은 처음 값) */
export function readPosting(data: unknown): PostingSettings {
  const o = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const d = POSTING_DEFAULTS;
  const bgm = (o.bgm && typeof o.bgm === "object" ? o.bgm : {}) as Record<string, unknown>;
  const cm = (o.comments && typeof o.comments === "object" ? o.comments : {}) as Record<string, unknown>;
  return {
    font: (BASE_FONTS as readonly string[]).includes(o.font as string) ? (o.font as BaseFont) : null,
    size: clampInt(o.size, RICH_SIZE.min, RICH_SIZE.max, d.size),
    lh: LHS.includes(o.lh as number) ? (o.lh as number) : d.lh,
    bg: readBg(o.bg),
    frame: o.frame !== false,
    fx: normalizeFx(o.fx),
    bgm: { url: typeof bgm.url === "string" && bgmSource(bgm.url) ? bgm.url : "", show: bgm.show !== false },
    comments: { on: cm.on !== false, photos: cm.photos === true },
  };
}

/** 본문(서식 글) — 없거나 모르는 모양이면 null · 포스팅 본문은 영상 파일 줄도 받아요(확정 2026-12-03) */
export function readBody(data: unknown): Blocks | null {
  const o = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  return normalizeBlocks(o.body, "full", { video: true });
}

export function readCover(raw: unknown): Cover | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const img = toImageRef(o.img);
  return img ? { img, pc: toCrop(o.pc), mob: toCrop(o.mob) } : null;
}

/** 목록의 본문 미리보기(썸네일 목록 두 줄) — 꾸밈을 뺀 글자만 · 접은 글은 제목만(접어 둔 안쪽 글은 목록에 안 보여요) */
export function excerptOf(data: unknown, max = 140): string {
  const b = readBody(data);
  if (!b) return "";
  const t = plainText(b, { folded: false }).replace(/\s+/g, " ").trim();
  return [...t].length > max ? `${[...t].slice(0, max).join("")}…` : t;
}

/* ── 문의 검사 ──────────────────────────────────────────── */

export type Checked<T> = { ok: true; value: T } | { ok: false; field: string };

/**
 * 글 설정 검사(문 · 쓰던 글 저장이 같이 씀).
 * strict = 올리기 · 고치기(틀린 칸은 거절) / 아니면 쓰던 글(틀린 칸은 처음 값으로 — 쓰는 중이라 막지 않음)
 */
export function checkPostingSettings(raw: unknown, strict: boolean): Checked<PostingSettings> {
  if (raw === undefined || raw === null) return { ok: true, value: POSTING_DEFAULTS };
  if (typeof raw !== "object") return strict ? { ok: false, field: "settings" } : { ok: true, value: POSTING_DEFAULTS };
  const o = raw as Record<string, unknown>;
  const value = readPosting(o);
  if (strict) {
    const bgm = (o.bgm ?? {}) as Record<string, unknown>;
    const url = typeof bgm.url === "string" ? bgm.url.trim() : "";
    if (url && !bgmSource(url)) return { ok: false, field: "bgm" }; // 유튜브 주소만(URL_RULE · D4 6장)
    value.bgm.url = url;
    const bg = (o.bg ?? {}) as Record<string, unknown>;
    if (bg.mode === "color" && !isHex(bg.color)) return { ok: false, field: "bg" };
    if (value.bg.mode === "photo" && !value.bg.img) return { ok: false, field: "bg" };
  }
  return { ok: true, value };
}

export function checkCover(raw: unknown): Checked<Cover | null> {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  const c = readCover(raw);
  return c ? { ok: true, value: c } : { ok: false, field: "cover" };
}

/** 이 글에 넣은 그림(본문 말고) — 대표 이미지 · 글 배경 사진. 붙일 수 있는지 문이 같이 봐요(X1-15) */
export function settingsRefs(s: PostingSettings, cover: Cover | null): ImageRef[] {
  const out: ImageRef[] = [];
  if (cover) out.push(cover.img);
  if (s.bg.mode === "photo" && s.bg.img) out.push(s.bg.img);
  return out;
}

/** 저장할 data(본문 + 설정 — 모드가 아닌 사진은 남기지 않아요) */
export function postingData(body: Blocks, s: PostingSettings): Record<string, unknown> & { v: 1 } {
  return {
    v: 1,
    body,
    font: s.font,
    size: s.size,
    lh: s.lh,
    bg: { ...s.bg, img: s.bg.mode === "photo" ? s.bg.img : null },
    frame: s.frame,
    fx: s.fx,
    bgm: s.bgm,
    comments: s.comments,
  };
}
