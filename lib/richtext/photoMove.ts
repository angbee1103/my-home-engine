/**
 * 편집기에서 사진 옮기기(포스팅 본문 · 2026-12-16) — 사진을 잡아 다른 사진 옆에 놓으면 한 줄에 나란히, 글 사이에 놓으면 한 장만 따로.
 *
 * 화면(포인터)과 떼어 둔 셈만 있어요: 어디에 놓일지 고르기(pickDrop) · 놓기(movePhoto). 브라우저 없이 시험해요.
 * - 한 줄에는 RICH_PHOTO.rowMax장까지. 꽉 찬 줄 옆에는 못 놓아요(그 줄 안에서 차례 바꾸기는 돼요).
 * - 나란히 놓은 줄에서 한 장만 남으면 그냥 사진이 돼요.
 */

import { NodeSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import type { Node as PmDocNode } from "@tiptap/pm/model";
import { RICH_PHOTO } from "@/lib/config/limits";
import { toImageRef, type ImageRef } from "@/lib/media/refs";

/** 사진 한 장의 자리 — 마디 자리(pos)와 그 안의 몇 번째인지 */
export type PhotoAt = { pos: number; index: number };
/** 놓일 곳: beside = pos 마디의 index번째 앞(끝이면 장수) · line = 글 사이(pos) */
export type Drop = { kind: "beside"; pos: number; index: number } | { kind: "line"; pos: number };

type Box = { left: number; top: number; right: number; bottom: number };
/** 글의 줄 하나(접은 글 안의 줄도 하나씩) — 사진 줄이면 photos에 사진마다의 네모 */
export type LineBox = { pos: number; size: number; box: Box; photos: Box[] | null };

/** 마디에 든 사진들(사진 · 나란히 놓은 줄만 — ‹ › 묶음은 따로 움직여요) */
export function photosIn(node: PmDocNode | null | undefined): ImageRef[] {
  if (!node) return [];
  const raw = node.type.name === "imageBlock" ? [node.attrs.img] : node.type.name === "rowBlock" && Array.isArray(node.attrs.imgs) ? (node.attrs.imgs as unknown[]) : [];
  return raw.map(toImageRef).filter((x): x is ImageRef => x !== null);
}

/**
 * 포인터 자리 → 놓일 곳. 사진 줄의 높이 안이면 그 사진 옆(위 · 아래 끝 1/5은 줄과 줄 사이), 아니면 가장 가까운 줄 사이.
 * lines는 위에서 아래 차례.
 */
export function pickDrop(lines: readonly LineBox[], x: number, y: number, beside = true): Drop | null {
  if (lines.length === 0) return null;
  if (beside) {
    for (const l of lines) {
      if (!l.photos?.length) continue;
      const top = Math.min(...l.photos.map((p) => p.top));
      const bottom = Math.max(...l.photos.map((p) => p.bottom));
      const edge = (bottom - top) / 5;
      if (y < top + edge || y > bottom - edge) continue;
      const index = l.photos.filter((p) => x > (p.left + p.right) / 2).length;
      return { kind: "beside", pos: l.pos, index };
    }
  }
  let best: { pos: number; d: number } | null = null;
  for (const l of lines) {
    for (const [pos, at] of [
      [l.pos, l.box.top],
      [l.pos + l.size, l.box.bottom],
    ] as const) {
      const d = Math.abs(y - at);
      if (!best || d < best.d) best = { pos, d };
    }
  }
  return best && { kind: "line", pos: best.pos };
}

/** 그 자리에 놓을 수 있나: ok · same(제자리 — 아무 일도 없음) · full(그 줄이 꽉 참) */
export function canDrop(doc: PmDocNode, from: PhotoAt, to: Drop): "ok" | "same" | "full" {
  const src = photosIn(doc.nodeAt(from.pos));
  if (to.kind === "line") return src.length === 1 && (to.pos === from.pos || to.pos === from.pos + 1) ? "same" : "ok";
  if (to.pos === from.pos) return to.index === from.index || to.index === from.index + 1 ? "same" : "ok";
  return photosIn(doc.nodeAt(to.pos)).length >= RICH_PHOTO.rowMax ? "full" : "ok";
}

/** 글 맨 끝이 사진이면 빈 줄을 하나 둬요(그 아래에 글을 이어 쓸 수 있게) */
function roomBelow(tr: Transaction, blank: PmDocNode) {
  if (photosIn(tr.doc.lastChild).length) tr.insert(tr.doc.content.size, blank);
}

/** 옮긴 글(할 수 없으면 null). 옮긴 사진의 줄이 골라진 채로 끝나요 */
export function movePhoto(state: EditorState, from: PhotoAt, to: Drop): Transaction | null {
  const { imageBlock, rowBlock, paragraph } = state.schema.nodes;
  const node = state.doc.nodeAt(from.pos);
  const imgs = photosIn(node);
  const img = imgs[from.index];
  if (!node || !img || !imageBlock || !paragraph || canDrop(state.doc, from, to) !== "ok") return null;
  const tr = state.tr;

  // 같은 줄 안에서 차례 바꾸기
  if (to.kind === "beside" && to.pos === from.pos) {
    const next = imgs.filter((_, i) => i !== from.index);
    next.splice(to.index > from.index ? to.index - 1 : to.index, 0, img);
    tr.setNodeMarkup(from.pos, undefined, { ...node.attrs, imgs: next });
    return tr.setSelection(NodeSelection.create(tr.doc, from.pos));
  }

  let landed: number;
  if (to.kind === "beside") {
    const target = state.doc.nodeAt(to.pos);
    if (!rowBlock || !target) return null;
    const next = [...photosIn(target)];
    next.splice(to.index, 0, img);
    tr.replaceWith(to.pos, to.pos + target.nodeSize, rowBlock.create({ imgs: next, w: target.type === rowBlock ? target.attrs.w : null }));
    landed = to.pos;
  } else {
    tr.insert(to.pos, imageBlock.create({ img, w: node.type === imageBlock ? node.attrs.w : null }));
    landed = to.pos;
  }

  // 있던 자리에서 빼기
  const at = tr.mapping.map(from.pos, 1);
  const rest = imgs.filter((_, i) => i !== from.index);
  const before = tr.steps.length;
  if (rest.length === 0) {
    const $at = tr.doc.resolve(at);
    // 그 칸(글 · 접은 글)에 이것 하나뿐이면 빈 줄을 남겨요
    if ($at.parent.childCount === 1) tr.replaceWith(at, at + 1, paragraph.create());
    else tr.delete(at, at + 1);
  } else if (rest.length === 1) tr.replaceWith(at, at + 1, imageBlock.create({ img: rest[0], w: null }));
  else tr.setNodeMarkup(at, undefined, { ...node.attrs, imgs: rest });
  landed = tr.mapping.slice(before).map(landed, 1);
  roomBelow(tr, paragraph.create());
  return tr.setSelection(NodeSelection.create(tr.doc, landed));
}

/** 줄에서 사진 한 장 빼기(한 장만 남으면 그냥 사진 · 다 빠지면 줄째) */
export function dropFromRow(state: EditorState, from: PhotoAt): Transaction | null {
  const node = state.doc.nodeAt(from.pos);
  const imgs = photosIn(node);
  const image = state.schema.nodes.imageBlock;
  if (!node || !image || imgs.length < 2 || !imgs[from.index]) return null;
  const rest = imgs.filter((_, i) => i !== from.index);
  const tr = state.tr;
  if (rest.length === 1) tr.replaceWith(from.pos, from.pos + 1, image.create({ img: rest[0], w: null }));
  else tr.setNodeMarkup(from.pos, undefined, { ...node.attrs, imgs: rest });
  return tr.setSelection(NodeSelection.create(tr.doc, from.pos));
}

/** 바로 앞(빈 줄은 건너뜀)의 사진 줄 — [앞 사진 옆에 놓기]가 갈 곳. 없거나 꽉 찼으면 null */
export function besidePrev(doc: PmDocNode, pos: number): Drop | null {
  const $pos = doc.resolve(pos);
  let at = pos;
  for (let i = $pos.index() - 1; i >= 0; i--) {
    const n = $pos.parent.child(i);
    at -= n.nodeSize;
    if (n.type.name === "paragraph" && n.content.size === 0) continue;
    const have = photosIn(n).length;
    return have > 0 && have < RICH_PHOTO.rowMax ? { kind: "beside", pos: at, index: have } : null;
  }
  return null;
}

/** 여백 없이 세로로 이어 보는 묶음인가 */
const isStrip = (n: PmDocNode) => n.type.name === "galleryBlock" && n.attrs.look === "strip";
const isBlank = (n: PmDocNode) => n.type.name === "paragraph" && n.content.size === 0;

/**
 * 고른 사진과 바로 위 · 아래로 이어진 낱장 사진들(사이의 빈 줄은 건너뜀 · 이미 세로로 묶은 것도)을 "여백 없이 세로로" 한 묶음으로.
 * 글 · 나란히 놓은 줄 · ‹ › 묶음에서 멈춰요. 이어진 사진이 없으면 그 한 장만(본문 칸에 꽉 차게 보여요).
 */
export function stripAround(state: EditorState, pos: number): Transaction | null {
  const { galleryBlock, imageBlock, paragraph } = state.schema.nodes;
  const $pos = state.doc.resolve(pos);
  const box = $pos.parent;
  const at = $pos.index();
  if (!galleryBlock || !imageBlock || !paragraph || box.maybeChild(at)?.type !== imageBlock) return null;
  const joins = (n: PmDocNode) => n.type === imageBlock || isStrip(n);
  /** 그쪽으로 이어진 마지막 사진의 차례 */
  const reach = (dir: -1 | 1) => {
    let last = at;
    for (let i = at + dir; i >= 0 && i < box.childCount; i += dir) {
      const n = box.child(i);
      if (joins(n)) last = i;
      else if (!isBlank(n)) break;
    }
    return last;
  };
  const [from, to] = [reach(-1), reach(1)];
  let start = pos;
  for (let i = from; i < at; i++) start -= box.child(i).nodeSize;
  let end = start;
  const imgs: ImageRef[] = [];
  for (let i = from; i <= to; i++) {
    const n = box.child(i);
    end += n.nodeSize;
    if (isStrip(n)) imgs.push(...(n.attrs.imgs as unknown[]).map(toImageRef).filter((x): x is ImageRef => x !== null));
    else imgs.push(...photosIn(n));
  }
  if (!imgs.length) return null;
  const tr = state.tr.replaceWith(start, end, galleryBlock.create({ imgs, look: "strip" }));
  if (tr.doc.lastChild?.type === galleryBlock) tr.insert(tr.doc.content.size, paragraph.create());
  return tr.setSelection(NodeSelection.create(tr.doc, start));
}

/** 줄을 통째로 한 칸 위 · 아래로(끌기 대신 쓰는 단추) — 같은 칸(글 · 접은 글) 안에서만. 끝이면 null */
export function moveLine(state: EditorState, pos: number, dir: -1 | 1): Transaction | null {
  const node = state.doc.nodeAt(pos);
  const $pos = state.doc.resolve(pos);
  const i = $pos.index();
  const other = i + dir;
  if (!node || !state.schema.nodes.paragraph || other < 0 || other >= $pos.parent.childCount) return null;
  const size = $pos.parent.child(other).nodeSize;
  const at = dir < 0 ? pos - size : pos + size;
  const tr = state.tr.delete(pos, pos + node.nodeSize).insert(at, node);
  roomBelow(tr, state.schema.nodes.paragraph.create());
  return tr.setSelection(NodeSelection.create(tr.doc, at));
}
