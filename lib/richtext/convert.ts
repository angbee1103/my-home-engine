/**
 * 편집기 안의 모양(Tiptap 문서 JSON) ↔ 저장하는 모양(blocks) 바꾸기.
 *
 * 편집기 고유의 모양은 저장하지 않아요(23 문서 10장 D). 편집기를 바꿔도 저장된 글은 그대로예요.
 * 바꾼 뒤에는 늘 normalizeBlocks를 지나서, 편집기가 무엇을 내놓든 정해진 서식만 남아요.
 * 이 파일은 브라우저 없이 돌아서 시험에서 바로 써요.
 */

import type { TextAlign, TextThemeColor } from "@/lib/config/keys";
import { mergeSegments, normalizeBlocks, type Block, type FlatBlock, type Blocks, type RichMode, type RichOpts, type Segment, type TextColor } from "./blocks";
import { toImageRef, type ImageRef } from "@/lib/media/refs";

export type PmMark = { type: string; attrs?: Record<string, unknown> };
export type PmNode = { type: string; attrs?: Record<string, unknown>; content?: PmNode[]; text?: string; marks?: PmMark[] };

/* ── 편집기 → 저장 ───────────────────────────────────────── */

/** 글자색 칸: "#rrggbb" 또는 "theme:tx" */
export function colorFromAttr(v: unknown): TextColor | undefined {
  if (typeof v !== "string") return undefined;
  if (v.startsWith("theme:")) return { theme: v.slice(6) as TextThemeColor };
  return v as `#${string}`;
}

export function colorToAttr(c: TextColor | undefined): string | null {
  if (!c) return null;
  return typeof c === "string" ? c : `theme:${c.theme}`;
}

function segmentOf(node: PmNode): Segment {
  const s: Segment = { text: node.text ?? "" };
  for (const m of node.marks ?? []) {
    const a = m.attrs ?? {};
    if (m.type === "bold") s.b = true;
    else if (m.type === "italic") s.i = true;
    else if (m.type === "underline") s.u = true;
    else if (m.type === "strike") s.s = true;
    else if (m.type === "highlight" && typeof a.color === "string") s.hl = a.color;
    else if (m.type === "link" && typeof a.href === "string") s.href = a.href;
    else if (m.type === "textStyle") {
      const c = colorFromAttr(a.color);
      if (c) s.color = c;
      const size = typeof a.size === "number" ? a.size : typeof a.size === "string" ? Number(a.size) : NaN;
      if (Number.isFinite(size)) s.size = size;
    }
  }
  return s;
}

function paragraphOf(node: PmNode): FlatBlock {
  const a = node.attrs ?? {};
  const segs: Segment[] = [];
  for (const child of node.content ?? []) {
    if (child.type === "text") segs.push(segmentOf(child));
    else if (child.type === "hardBreak") segs.push({ ...(segs[segs.length - 1] ?? {}), text: "\n" });
  }
  const p: Extract<FlatBlock, { t: "p" }> = { t: "p", c: mergeSegments(segs) };
  if (typeof a.textAlign === "string") p.align = a.textAlign as TextAlign;
  const lh = typeof a.lineHeight === "string" ? Number(a.lineHeight) : a.lineHeight;
  if (typeof lh === "number" && Number.isFinite(lh)) p.lh = lh;
  const ls = typeof a.letterSpacing === "string" ? Number(a.letterSpacing) : a.letterSpacing;
  if (typeof ls === "number" && Number.isFinite(ls)) p.ls = ls;
  return p;
}

const widthOf = (v: unknown): { w?: number } => (typeof v === "number" ? { w: v } : {});

/** 접은 글이 아닌 마디 하나 → 저장하는 줄(없으면 null) */
function flatOf(node: PmNode): FlatBlock | null {
  const a = node.attrs ?? {};
  if (node.type === "paragraph") return paragraphOf(node);
  if (node.type === "horizontalRule") return { t: "hr" };
  if (node.type === "imageBlock") {
    const img = toImageRef(a.img);
    return img ? { t: "img", img, ...widthOf(a.w) } : null;
  }
  if (node.type === "rowBlock") {
    const imgs = (Array.isArray(a.imgs) ? a.imgs : []).map(toImageRef).filter((x): x is ImageRef => x !== null);
    return imgs.length ? { t: "row", imgs, ...widthOf(a.w) } : null;
  }
  if (node.type === "galleryBlock") {
    const imgs = (Array.isArray(a.imgs) ? a.imgs : []).map(toImageRef).filter((x): x is ImageRef => x !== null);
    return imgs.length ? { t: "gal", imgs, ...(a.look === "strip" ? { look: "strip" as const } : {}) } : null;
  }
  if (node.type === "youtubeBlock") return typeof a.id === "string" ? { t: "yt", id: a.id } : null;
  if (node.type === "videoBlock") return typeof a.file === "string" ? { t: "video", file: a.file } : null;
  // 모르는 마디(붙여 넣은 표 · 목록 등) — 글자만 문단으로
  const text = collectText(node);
  return text ? { t: "p", c: [{ text }] } : null;
}
const flats = (list: PmNode[] | undefined) => (list ?? []).map(flatOf).filter((x): x is FlatBlock => x !== null);

export function docToBlocks(doc: PmNode, mode: RichMode = "full", opts: RichOpts = {}): Blocks {
  const blocks: Block[] = (doc.content ?? []).flatMap((node): Block[] => {
    if (node.type !== "foldBlock") return flats([node]);
    const a = node.attrs ?? {};
    return [{ t: "fold", title: typeof a.title === "string" ? a.title : "", ...(a.open === true ? { open: true as const } : {}), blocks: flats(node.content) }];
  });
  return normalizeBlocks({ v: 1, blocks }, mode, opts) ?? { v: 1, blocks: [{ t: "p", c: [] }] };
}

function collectText(node: PmNode): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  return (node.content ?? []).map(collectText).join("");
}

/* ── 저장 → 편집기 ───────────────────────────────────────── */

function marksOf(s: Segment): PmMark[] {
  const marks: PmMark[] = [];
  if (s.b) marks.push({ type: "bold" });
  if (s.i) marks.push({ type: "italic" });
  if (s.u) marks.push({ type: "underline" });
  if (s.s) marks.push({ type: "strike" });
  if (s.hl) marks.push({ type: "highlight", attrs: { color: s.hl } });
  if (s.href) marks.push({ type: "link", attrs: { href: s.href } });
  if (s.color || s.size) marks.push({ type: "textStyle", attrs: { color: colorToAttr(s.color), size: s.size ?? null } });
  return marks;
}

function inlineOf(s: Segment): PmNode[] {
  const marks = marksOf(s);
  const out: PmNode[] = [];
  s.text.split("\n").forEach((part, i) => {
    if (i > 0) out.push({ type: "hardBreak" });
    if (part) out.push(marks.length ? { type: "text", text: part, marks } : { type: "text", text: part });
  });
  return out;
}

function nodeOf(x: FlatBlock): PmNode {
  if (x.t === "hr") return { type: "horizontalRule" };
  if (x.t === "img") return { type: "imageBlock", attrs: { img: x.img, w: x.w ?? null } };
  if (x.t === "row") return { type: "rowBlock", attrs: { imgs: x.imgs, w: x.w ?? null } };
  if (x.t === "gal") return { type: "galleryBlock", attrs: { imgs: x.imgs, look: x.look ?? null } };
  if (x.t === "yt") return { type: "youtubeBlock", attrs: { id: x.id } };
  if (x.t === "video") return { type: "videoBlock", attrs: { file: x.file } };
  const attrs: Record<string, unknown> = {};
  if (x.align) attrs.textAlign = x.align;
  if (x.lh) attrs.lineHeight = x.lh;
  if (x.ls) attrs.letterSpacing = x.ls;
  const inner = x.c.flatMap(inlineOf);
  return { type: "paragraph", ...(Object.keys(attrs).length ? { attrs } : {}), ...(inner.length ? { content: inner } : {}) };
}

export function blocksToDoc(raw: Blocks | null | undefined, mode: RichMode = "full", opts: RichOpts = {}): PmNode {
  const b = normalizeBlocks(raw ?? { v: 1, blocks: [] }, mode, opts) ?? { v: 1, blocks: [{ t: "p", c: [] }] };
  return { type: "doc", content: b.blocks.map((x) => (x.t === "fold" ? { type: "foldBlock", attrs: { title: x.title, open: x.open === true }, content: x.blocks.map(nodeOf) } : nodeOf(x))) };
}
