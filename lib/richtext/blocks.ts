/**
 * 서식 글의 모양(D5 7-1 · 15장 E) — 포스팅 본문 · 프로필 소개 글 · (굵게만) 메모 낱장 · 투두 내용.
 *
 * 웹 문서 조각(HTML)이 아니라 "문단 · 글자 조각 · 사진 · 유튜브 · 영상 파일 · 가로선"의 목록이에요.
 * - 영상 파일 줄(`{ t: "video", file }` — 올린 mp4 · webm)은 **포스팅 본문에만**(확정 2026-12-03).
 *   `normalizeBlocks(…, "full", { video: true })`로 부를 때만 남고, 그 밖(프로필 소개 · 메모 · 투두)에서는 빠져요.
 * - 사진 묶음(`{ t: "gal", imgs }` — ‹ ›로 넘겨 보는 한 칸)과 접은 글(`{ t: "fold", title, open?, blocks }`)도 포스팅 본문에만
 *   (2026-12-16). 포스팅 본문이 아닌 곳에 오면 잃지 않게 풀어요: 묶음 → 낱장 사진들 · 접은 글 → 제목 줄 + 안의 글.
 *   접은 글 안에는 접은 글을 또 넣지 않아요(안쪽 것은 풀어요).
 *   묶음에 `look: "strip"`이 있으면 ‹ › 대신 **여백 없이 세로로 이어서**(웹툰처럼 · 본문 칸에 꽉 차게) 보여요. 한 장이어도 돼요.
 *   이것을 모르는 옛 판은 그냥 ‹ › 묶음으로 보여요(사진은 안 잃어요).
 * - 사진의 크기(`w` — 본문 폭의 %)와 나란히 놓은 줄(`{ t: "row", imgs, w? }` — 2 ~ 4장)도 포스팅 본문에만(2026-12-16).
 *   다른 곳에 오면 크기는 떼고 낱장 사진들로 풀어요. `w`가 없으면 전처럼 원래 크기(본문 폭까지)예요.
 * - 저장 · 가져오기 · 보여 주기 전에 늘 `normalizeBlocks`를 지나요. 이 함수가 **문**이에요:
 *   모르는 조각은 안의 글자만 남기고 꾸밈은 버려요(D5 7-1). 색은 #rrggbb 또는 테마 색 넷, 크기는 RICH_SIZE 안,
 *   링크는 https 또는 이 홈 안의 경로만(그 밖은 링크를 떼고 글자만).
 * - 글자는 어디서나 글자로만 그려요. `<script>` 같은 글이 들어 있어도 화면에 그 글자가 보일 뿐이에요(D5 9장).
 */

import { TEXT_ALIGNS, TEXT_THEME_COLORS, type TextAlign, type TextThemeColor } from "@/lib/config/keys";
import { DECO_RANGE, RICH_FOLD, RICH_GALLERY, RICH_MEDIA_MAX, RICH_PHOTO, RICH_SIZE } from "@/lib/config/limits";
import { toImageRef, type ImageRef } from "@/lib/media/refs";
import { isVideoId } from "@/lib/media/youtube";

export type TextColor = `#${string}` | { theme: TextThemeColor };

export type Segment = {
  text: string;
  b?: true;
  i?: true;
  u?: true;
  s?: true;
  /** 형광펜 색 */
  hl?: string;
  color?: TextColor;
  /** 글자 크기(px) */
  size?: number;
  href?: string;
};

export type Paragraph = { t: "p"; align?: TextAlign; lh?: number; ls?: number; c: Segment[] };
/** 접은 글 안에도 들어가는 줄(접은 글 말고 전부) */
export type FlatBlock =
  | Paragraph
  | { t: "img"; img: ImageRef; w?: number }
  | { t: "row"; imgs: ImageRef[]; w?: number }
  | { t: "gal"; imgs: ImageRef[]; look?: "strip" }
  | { t: "yt"; id: string }
  | { t: "video"; file: string }
  | { t: "hr" };
/** 접은 글 — 제목을 누르면 펼쳐져요. open = 처음부터 펼친 채로 */
export type FoldBlock = { t: "fold"; title: string; open?: true; blocks: FlatBlock[] };
export type Block = FlatBlock | FoldBlock;
/** 포스팅 본문에만 되는 것(영상 파일 · 사진 묶음 · 나란히 놓은 줄 · 사진 크기 · 접은 글)을 받을지 */
export type RichOpts = { video?: boolean };
export type Blocks = { v: 1; blocks: Block[] };

/** 서식이 어디까지 되나: full = 포스팅 · 프로필 / bold = 굵게만(메모 낱장 · 투두 내용 — D5 7-1 끝줄) */
export type RichMode = "full" | "bold";

export const EMPTY_BLOCKS: Blocks = { v: 1, blocks: [{ t: "p", c: [] }] };

const HEX = /^#[0-9a-fA-F]{6}$/;
/** 줄바꿈 · 탭 말고는 보이지 않는 조종 글자를 빼요 */
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
export const LINE_HEIGHTS: readonly number[] = [...new Set([...DECO_RANGE.posting.lineHeights, ...DECO_RANGE.card.lineHeights])];
export const LETTER_SPACINGS: readonly number[] = DECO_RANGE.card.letterSpacingEm;

export const isHex = (v: unknown): v is `#${string}` => typeof v === "string" && HEX.test(v);

/** 링크 주소: https 또는 이 홈 안의 경로("/"로 시작 · "//"는 안 됨) */
export function safeHref(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  if (v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\")) {
    try {
      const u = new URL(v, "http://home.invalid");
      return u.origin === "http://home.invalid" ? `${u.pathname}${u.search}${u.hash}` : null;
    } catch {
      return null;
    }
  }
  try {
    const u = new URL(v);
    return u.protocol === "https:" && u.hostname.length > 0 ? u.toString() : null;
  } catch {
    return null;
  }
}

function color(raw: unknown): TextColor | undefined {
  if (isHex(raw)) return raw.toLowerCase() as `#${string}`;
  if (raw && typeof raw === "object" && typeof (raw as { theme?: unknown }).theme === "string") {
    const t = (raw as { theme: string }).theme;
    if ((TEXT_THEME_COLORS as readonly string[]).includes(t)) return { theme: t as TextThemeColor };
  }
  return undefined;
}

function segment(raw: unknown, mode: RichMode): Segment | null {
  if (typeof raw === "string") return raw ? { text: raw.replace(CONTROL, "") } : null;
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.text !== "string") return null;
  const text = o.text.replace(CONTROL, "");
  if (!text) return null;
  const s: Segment = { text };
  if (o.b === true) s.b = true;
  if (mode === "bold") return s;
  if (o.i === true) s.i = true;
  if (o.u === true) s.u = true;
  if (o.s === true) s.s = true;
  if (isHex(o.hl)) s.hl = o.hl.toLowerCase();
  const c = color(o.color);
  if (c) s.color = c;
  if (typeof o.size === "number" && Number.isFinite(o.size)) {
    const n = Math.round(o.size);
    if (n >= RICH_SIZE.min && n <= RICH_SIZE.max) s.size = n;
  }
  const href = safeHref(o.href);
  if (href) s.href = href;
  return s;
}

const sameStyle = (a: Segment, b: Segment) =>
  a.b === b.b && a.i === b.i && a.u === b.u && a.s === b.s && a.hl === b.hl && a.size === b.size && a.href === b.href && JSON.stringify(a.color) === JSON.stringify(b.color);

/** 같은 꾸밈이 이어진 조각은 하나로 */
export function mergeSegments(list: Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const s of list) {
    const last = out[out.length - 1];
    if (last && sameStyle(last, s)) last.text += s.text;
    else out.push({ ...s });
  }
  return out;
}

/** 사진 폭(본문 폭의 %) — 범위 밖은 끝 값으로 · 숫자가 아니면 없음(원래 크기) */
export function photoWidth(raw: unknown): number | undefined {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return undefined;
  return Math.round(Math.min(RICH_PHOTO.wPct.max, Math.max(RICH_PHOTO.wPct.min, raw)));
}

/** 모르는 조각에서 글자만 건져요 */
function textOf(raw: unknown, depth = 0): string {
  if (depth > 6) return "";
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) return raw.map((x) => textOf(x, depth + 1)).join("");
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    if (typeof o.text === "string") return o.text;
    // 안쪽(조각 목록 · 줄 · 칸)으로 내려가며 text 칸만 모아요 — 주소 · 색 같은 다른 글자 칸은 안 건져요
    return Object.values(o)
      .filter((x) => x && typeof x === "object")
      .map((x) => textOf(x, depth + 1))
      .join("");
  }
  return "";
}

function paragraph(o: Record<string, unknown>, mode: RichMode): Paragraph {
  const segs = Array.isArray(o.c) ? o.c.map((x) => segment(x, mode)).filter((x): x is Segment => x !== null) : [];
  const p: Paragraph = { t: "p", c: mergeSegments(segs) };
  if (mode === "bold") return p;
  if (typeof o.align === "string" && (TEXT_ALIGNS as readonly string[]).includes(o.align) && o.align !== "left") p.align = o.align as TextAlign;
  if (typeof o.lh === "number" && LINE_HEIGHTS.includes(o.lh)) p.lh = o.lh;
  if (typeof o.ls === "number" && LETTER_SPACINGS.includes(o.ls) && o.ls !== 0) p.ls = o.ls;
  return p;
}

/**
 * 서식 글을 정해진 모양으로 다듬어요. 값이 아예 아니면(객체가 아님) null.
 * 사진 · 유튜브는 RICH_MEDIA_MAX까지만 남겨요(넘는 것은 빠짐 — 화면이 먼저 막아요).
 */
export function normalizeBlocks(raw: unknown, mode: RichMode = "full", opts: RichOpts = {}): Blocks | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const list = (raw as { blocks?: unknown }).blocks;
  if (!Array.isArray(list)) return null;
  const full = mode === "full";
  const posting = full && opts.video === true;
  // 개수는 접은 글 안까지 합쳐서 세요
  const n = { images: 0, videos: 0, files: 0, folds: 0 };

  const takeImage = (v: unknown): ImageRef | null => {
    const img = toImageRef(v);
    if (!img || n.images >= RICH_MEDIA_MAX.images) return null;
    n.images++;
    return img;
  };

  /** 접은 글이 아닌 줄 하나 → 0 ~ 여러 줄 */
  const flat = (item: unknown): FlatBlock[] => {
    if (!item || typeof item !== "object") {
      const t = textOf(item).replace(CONTROL, "");
      return t ? [{ t: "p", c: [{ text: t }] }] : [];
    }
    const o = item as Record<string, unknown>;
    if (o.t === "p") return [paragraph(o, mode)];
    if (o.t === "hr" && full) return [{ t: "hr" }];
    if (o.t === "img" && full) {
      const img = takeImage(o.img);
      const w = posting ? photoWidth(o.w) : undefined;
      return img ? [{ t: "img", img, ...(w ? { w } : {}) }] : [];
    }
    if (o.t === "row" && Array.isArray(o.imgs)) {
      if (!full) return [];
      const imgs = o.imgs.slice(0, RICH_MEDIA_MAX.images).map(takeImage).filter((x): x is ImageRef => x !== null);
      const w = posting ? photoWidth(o.w) : undefined;
      if (!posting) return imgs.map((img) => ({ t: "img", img }));
      // 한 줄에 드는 수를 넘으면 다음 줄로 · 한 장만 남으면 그냥 사진
      const out: FlatBlock[] = [];
      for (let i = 0; i < imgs.length; i += RICH_PHOTO.rowMax) {
        const part = imgs.slice(i, i + RICH_PHOTO.rowMax);
        out.push(part.length > 1 ? { t: "row", imgs: part, ...(w ? { w } : {}) } : { t: "img", img: part[0]!, ...(w ? { w } : {}) });
      }
      return out;
    }
    if (o.t === "gal" && Array.isArray(o.imgs)) {
      if (!full) return [];
      const strip = posting && o.look === "strip";
      const imgs = o.imgs.slice(0, strip ? RICH_MEDIA_MAX.images : RICH_GALLERY.max).map(takeImage).filter((x): x is ImageRef => x !== null);
      if (strip) return imgs.length ? [{ t: "gal", imgs, look: "strip" }] : [];
      // 한 장짜리 묶음은 그냥 사진 · 포스팅 본문이 아니면 낱장으로 풀어요
      return posting && imgs.length > 1 ? [{ t: "gal", imgs }] : imgs.map((img) => ({ t: "img", img }));
    }
    if (o.t === "yt" && full) {
      if (!isVideoId(o.id) || n.videos >= RICH_MEDIA_MAX.videos) return [];
      n.videos++;
      return [{ t: "yt", id: o.id }];
    }
    if (o.t === "video") {
      // 영상 파일 줄: 포스팅 본문에서만 · 올린 파일 번호만(앨범 글은 못 가리켜요) — 아니면 조용히 빠져요(글자가 없어서)
      const ref = toImageRef({ file: o.file });
      if (!posting || !ref || !("file" in ref) || n.files >= RICH_MEDIA_MAX.files) return [];
      n.files++;
      return [{ t: "video", file: ref.file }];
    }
    if (o.t === "fold" && Array.isArray(o.blocks)) return unfold(o);
    // 모르는 조각(또는 이 판에서 안 되는 조각): 안의 글자만
    const t = textOf(o).replace(CONTROL, "");
    return t ? [{ t: "p", c: [{ text: t }] }] : [];
  };

  /** 접은 글을 풀어요(제목 줄 + 안의 글) — 접은 글이 안 되는 곳 · 접은 글 안의 접은 글 */
  const unfold = (o: Record<string, unknown>, depth = 0): FlatBlock[] => {
    const title = foldTitle(o.title);
    const inner = (o.blocks as unknown[]).flatMap((x) => {
      const isFold = x && typeof x === "object" && (x as Record<string, unknown>).t === "fold" && Array.isArray((x as Record<string, unknown>).blocks);
      return isFold ? (depth < 4 ? unfold(x as Record<string, unknown>, depth + 1) : []) : flat(x);
    });
    return [...(title ? [{ t: "p" as const, c: [{ text: title }] }] : []), ...inner];
  };

  const out: Block[] = [];
  for (const item of list) {
    const o = item && typeof item === "object" ? (item as Record<string, unknown>) : null;
    if (posting && o?.t === "fold" && Array.isArray(o.blocks) && n.folds < RICH_FOLD.count) {
      n.folds++;
      const inner = o.blocks.flatMap(flat);
      out.push({ t: "fold", title: foldTitle(o.title), ...(o.open === true ? { open: true as const } : {}), blocks: inner.length ? inner : [{ t: "p", c: [] }] });
    } else out.push(...flat(item));
  }
  if (out.length === 0) out.push({ t: "p", c: [] });
  return { v: 1, blocks: out };
}

/** 접은 글 제목 — 한 줄 · RICH_FOLD.title자까지(빈 제목은 그대로 두고 화면이 처음 글을 보여요) */
function foldTitle(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return [...raw.replace(CONTROL, "").replace(/\s+/g, " ")].slice(0, RICH_FOLD.title).join("").trim();
}

/** 접은 글 안까지 펼친 줄 전부(차례대로) */
const deep = (list: readonly Block[]): FlatBlock[] => list.flatMap((x) => (x.t === "fold" ? x.blocks : [x]));

const lineText = (x: FlatBlock) => (x.t === "p" ? x.c.map((s) => s.text).join("") : "");

/**
 * 그냥 글자(검색 칸 · 글자 수 세기) — 접은 글의 제목과 안의 글도 들어가요.
 * folded: false = 접은 글 안은 빼고 제목만(목록 미리보기 — 접어 둔 글이 목록에서 새지 않게).
 */
export function plainText(b: Blocks, opts: { folded?: boolean } = {}): string {
  return b.blocks
    .flatMap((x) => (x.t === "fold" ? [x.title, ...(opts.folded === false ? [] : x.blocks.map(lineText))] : [lineText(x)]))
    .filter((t) => t.length > 0)
    .join("\n");
}

/** 줄 하나에 든 사진들 */
export const photosOf = (x: FlatBlock): readonly ImageRef[] => (x.t === "img" ? [x.img] : x.t === "gal" || x.t === "row" ? x.imgs : []);

/** 글에 넣은 그림들(문이 "붙여도 되는 그림인가"를 볼 때) — 묶음 · 나란히 놓은 줄 · 접은 글 안까지 */
export function imageRefs(b: Blocks): ImageRef[] {
  return deep(b.blocks).flatMap(photosOf);
}

/** 글에 넣은 영상 파일들(문이 "붙여도 되는 영상인가"를 볼 때) — 접은 글 안까지 */
export function videoRefs(b: Blocks): ImageRef[] {
  return deep(b.blocks).flatMap((x) => (x.t === "video" ? [{ file: x.file }] : []));
}

/** 글자 하나 없이 빈 글인가(사진 · 유튜브 · 영상 · 가로선이 있으면 빈 글이 아님 · 제목만 있는 접은 글도 빈 글이 아님) */
export function isEmptyBlocks(b: Blocks): boolean {
  const blank = (x: FlatBlock) => x.t === "p" && x.c.every((s) => s.text.trim() === "");
  return b.blocks.every((x) => (x.t === "fold" ? x.title === "" && x.blocks.every(blank) : blank(x)));
}

/** 그냥 글자 → 서식 글(줄마다 문단) */
export function blocksFromText(text: string): Blocks {
  const lines = text.replace(CONTROL, "").split(/\r?\n/);
  return { v: 1, blocks: lines.map((l) => ({ t: "p", c: l ? [{ text: l }] : [] })) };
}
