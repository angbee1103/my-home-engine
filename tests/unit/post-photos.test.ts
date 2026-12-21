import { EditorState } from "@tiptap/pm/state";
import { getSchema } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import HorizontalRule from "@tiptap/extension-horizontal-rule";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import { describe, expect, it } from "vitest";
import { FoldBlock, GalleryBlock, ImageBlock, RowBlock, VideoBlock, YoutubeBlock } from "@/components/common/editor/extensions";
import { RICH_GALLERY, RICH_MEDIA_MAX, RICH_PHOTO } from "@/lib/config/limits";
import { imageRefs, isEmptyBlocks, normalizeBlocks, type Block, type Blocks } from "@/lib/richtext/blocks";
import { blocksToDoc, docToBlocks, type PmNode } from "@/lib/richtext/convert";
import { besidePrev, canDrop, dropFromRow, moveLine, movePhoto, pickDrop, stripAround, type Drop, type LineBox } from "@/lib/richtext/photoMove";

/** 포스팅 본문 사진: 크기(w) · 나란히 놓은 줄(row) · 옮기기(2026-12-16) */

const V = { video: true } as const;
const f = (id: string) => ({ file: id });
const p = (text: string) => ({ t: "p" as const, c: text ? [{ text }] : [] });
const img = (id: string, w?: number) => ({ t: "img" as const, img: f(id), ...(w ? { w } : {}) });
const row = (ids: string, w?: number) => ({ t: "row" as const, imgs: [...ids].map(f), ...(w ? { w } : {}) });

describe("저장하는 모양", () => {
  const body: Blocks = { v: 1, blocks: [p("앞"), img("a", 40), row("bcd", 80), { t: "fold", title: "접은", blocks: [row("ef"), img("g")] }] };
  it("저장 → 편집기 → 저장이 그대로 · 붙이기 규칙이 볼 사진에 다 들어가요", () => {
    expect(normalizeBlocks(body, "full", V)).toEqual(body);
    expect(docToBlocks(blocksToDoc(body, "full", V), "full", V)).toEqual(body);
    expect(imageRefs(body)).toEqual([..."abcdefg"].map(f));
    expect(isEmptyBlocks({ v: 1, blocks: [row("ab")] })).toBe(false);
  });
  it("포스팅 본문이 아니면 크기는 떼고 낱장으로 풀어요 · 굵게만 되는 칸에서는 빠져요", () => {
    expect(normalizeBlocks({ v: 1, blocks: body.blocks.slice(0, 3) }, "full")?.blocks).toEqual([p("앞"), ...[..."abcd"].map((x) => img(x))]);
    expect(normalizeBlocks({ v: 1, blocks: body.blocks.slice(0, 3) }, "bold")?.blocks).toEqual([p("앞")]);
  });
  it("이상한 값: 폭은 범위 안으로 · 넷을 넘으면 다음 줄로 · 한 장짜리 줄은 그냥 사진 · 바깥 주소는 빠져요", () => {
    const n = (blocks: unknown[]) => normalizeBlocks({ v: 1, blocks }, "full", V)?.blocks;
    expect(n([{ ...img("a"), w: 900 }, { ...img("b"), w: -3 }, { ...img("c"), w: "50%" }, { ...img("d"), w: 33.4 }])).toEqual([img("a", RICH_PHOTO.wPct.max), img("b", RICH_PHOTO.wPct.min), img("c"), img("d", 33)]);
    expect(n([row("abcde")])).toEqual([row("abcd"), img("e")]);
    expect(n([{ t: "row", imgs: [f("a"), { url: "https://evil" }] }, { t: "row", imgs: [] }])).toEqual([img("a")]);
  });
  it("사진 수는 나란히 놓은 줄까지 합쳐서 세요", () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({ t: "row", imgs: [0, 1, 2, 3].map((j) => f(`x${i}-${j}`)) }));
    expect(imageRefs(normalizeBlocks({ v: 1, blocks: rows }, "full", V)!).length).toBe(RICH_MEDIA_MAX.images);
  });
});

const strip = (ids: string) => ({ t: "gal" as const, imgs: [...ids].map(f), look: "strip" as const });

describe("여백 없이 세로로 묶기", () => {
  const body: Blocks = { v: 1, blocks: [p("앞"), strip("abc"), strip("d"), { t: "gal", imgs: [f("e"), f("g")] }, { t: "fold", title: "접은", blocks: [strip("hi")] }] };
  it("저장 → 편집기 → 저장이 그대로(한 장짜리도) · 붙이기 규칙이 볼 사진에 다 들어가요", () => {
    expect(normalizeBlocks(body, "full", V)).toEqual(body);
    expect(docToBlocks(blocksToDoc(body, "full", V), "full", V)).toEqual(body);
    expect(imageRefs(body)).toEqual([..."abcdeghi"].map(f));
  });
  it("‹ › 묶음보다 많이(한 글의 사진 수까지) 들어가고 · 모르는 look은 ‹ › 묶음 · 포스팅 본문이 아니면 낱장으로", () => {
    const many = Array.from({ length: RICH_MEDIA_MAX.images + 5 }, (_, i) => f(`x${i}`));
    const n = (b: unknown, o = {}) => normalizeBlocks({ v: 1, blocks: [b] }, "full", o)!.blocks;
    expect(n({ t: "gal", imgs: many, look: "strip" }, V)[0]).toMatchObject({ look: "strip", imgs: many.slice(0, RICH_MEDIA_MAX.images) });
    expect(n({ t: "gal", imgs: many, look: "<b>" }, V)).toEqual([{ t: "gal", imgs: many.slice(0, RICH_GALLERY.max) }]);
    expect(n(strip("ab"))).toEqual([img("a"), img("b")]);
    expect(n({ t: "gal", imgs: [{ url: "https://evil" }], look: "strip" }, V)).toEqual([p("")]);
  });
  it("고른 사진의 위 · 아래로 이어진 사진까지(빈 줄은 건너뜀) · 글 · 나란히 놓은 줄에서 멈춰요", () => {
    const s = stateOf([img("z"), p("글"), img("a", 40), img("b"), p(""), strip("cd"), img("e"), row("xy"), img("k")]);
    const at = (id: string) => {
      let pos = -1;
      s.doc.forEach((n, o) => {
        if (n.type.name === "imageBlock" && n.attrs.img.file === id) pos = o;
      });
      return pos;
    };
    const want = [img("z"), p("글"), strip("abcde"), row("xy"), img("k")];
    for (const id of "abe") expect(after(stripAround(s, at(id))), id).toEqual(want);
    expect(after(stripAround(s, at("z")))?.[0]).toEqual(strip("z"));
    // 글 맨 끝이면 아래에 빈 줄 하나(이어 쓸 수 있게)
    expect(after(stripAround(s, at("k")))?.slice(-2)).toEqual([strip("k"), p("")]);
    // 사진이 아닌 자리 · 나란히 놓은 줄에서는 안 돼요
    expect(stripAround(s, 1)).toBeNull();
  });
});

const schema = getSchema([Document, Paragraph, Text, HorizontalRule, ImageBlock, RowBlock, GalleryBlock, YoutubeBlock, VideoBlock, FoldBlock]);
const stateOf = (blocks: Block[]) => EditorState.create({ schema, doc: schema.nodeFromJSON(blocksToDoc({ v: 1, blocks }, "full", V)) });
const after = (tr: ReturnType<typeof movePhoto>) => {
  if (!tr) return null;
  tr.doc.check();
  return docToBlocks(tr.doc.toJSON() as PmNode, "full", V).blocks;
};
const beside = (pos: number, index: number): Drop => ({ kind: "beside", pos, index });
const between = (pos: number): Drop => ({ kind: "line", pos });

describe("사진 옮기기", () => {
  it("한 장을 다른 사진 옆에 놓으면 나란히 · 왼쪽과 오른쪽 · 뒤에 있던 것도", () => {
    const s = stateOf([img("a"), img("b", 50), p("글")]);
    expect(after(movePhoto(s, { pos: 1, index: 0 }, beside(0, 1)))).toEqual([row("ab"), p("글")]);
    expect(after(movePhoto(s, { pos: 1, index: 0 }, beside(0, 0)))).toEqual([row("ba"), p("글")]);
    expect(after(movePhoto(s, { pos: 0, index: 0 }, beside(1, 1)))).toEqual([row("ba"), p("글")]);
  });
  it("줄에 더 놓기 · 네 장이면 더 못 놓아요 · 그 줄 안에서 차례 바꾸기는 돼요", () => {
    const s = stateOf([row("abc", 70), img("d"), img("e"), p("")]);
    const four = movePhoto(s, { pos: 1, index: 0 }, beside(0, 1))!;
    expect(after(four)).toEqual([row("adbc", 70), img("e"), p("")]);
    const full = s.apply(four);
    expect(canDrop(full.doc, { pos: 1, index: 0 }, beside(0, 4))).toBe("full");
    expect(movePhoto(full, { pos: 1, index: 0 }, beside(0, 4))).toBeNull();
    expect(after(movePhoto(full, { pos: 0, index: 0 }, beside(0, 4)))?.[0]).toEqual(row("dbca", 70));
    expect(after(movePhoto(full, { pos: 0, index: 3 }, beside(0, 0)))?.[0]).toEqual(row("cadb", 70));
  });
  it("줄에서 떼어 글 사이로 — 한 장만 남으면 그냥 사진", () => {
    const s = stateOf([p("글"), row("ab"), p("끝")]);
    const at = s.doc.child(0).nodeSize;
    expect(after(movePhoto(s, { pos: at, index: 0 }, between(0)))).toEqual([img("a"), p("글"), img("b"), p("끝")]);
    expect(after(movePhoto(s, { pos: at, index: 0 }, between(at)))).toEqual([p("글"), img("a"), img("b"), p("끝")]);
    expect(after(movePhoto(s, { pos: at, index: 0 }, between(at + 1)))).toEqual([p("글"), img("b"), img("a"), p("끝")]);
  });
  it("제자리에 놓으면 아무 일도 없어요", () => {
    const s = stateOf([img("a"), row("bc"), p("")]);
    expect(movePhoto(s, { pos: 0, index: 0 }, between(0))).toBeNull();
    expect(movePhoto(s, { pos: 0, index: 0 }, between(1))).toBeNull();
    expect(movePhoto(s, { pos: 0, index: 0 }, beside(0, 1))).toBeNull();
    expect(movePhoto(s, { pos: 1, index: 0 }, beside(1, 1))).toBeNull();
  });
  it("접은 글 안팎으로 · 접은 글이 비면 빈 줄을 남기고 · 글 끝이 사진이면 쓸 줄을 남겨요", () => {
    const s = stateOf([p("위"), { t: "fold", title: "접은", blocks: [img("a")] }, img("b", 30), p("")]);
    const fold = s.doc.child(0).nodeSize;
    const end = s.doc.content.size;
    expect(after(movePhoto(s, { pos: fold + 1, index: 0 }, between(end)))).toEqual([p("위"), { t: "fold", title: "접은", blocks: [p("")] }, img("b", 30), p(""), img("a"), p("")]);
    expect(after(movePhoto(s, { pos: fold + 3, index: 0 }, beside(fold + 1, 1)))).toEqual([p("위"), { t: "fold", title: "접은", blocks: [row("ab")] }, p("")]);
    expect(after(movePhoto(s, { pos: fold + 3, index: 0 }, between(0)))?.[0]).toEqual(img("b", 30));
  });
  it("단추: 한 줄 위 · 아래 · 앞 사진 옆에(빈 줄은 건너뜀) · 줄에서 빼기", () => {
    const s = stateOf([img("a"), p(""), img("b"), p("글"), row("cd"), p("")]);
    expect(after(moveLine(s, 3, 1))).toEqual([img("a"), p(""), p("글"), img("b"), row("cd"), p("")]);
    expect(after(moveLine(s, 3, -1))).toEqual([img("a"), img("b"), p(""), p("글"), row("cd"), p("")]);
    expect(moveLine(s, 0, -1)).toBeNull();
    expect(besidePrev(s.doc, 3)).toEqual(beside(0, 1));
    expect(besidePrev(s.doc, 0)).toBeNull();
    const r = 4 + s.doc.child(3).nodeSize;
    expect(besidePrev(s.doc, r)).toBeNull(); // 바로 앞이 글이면 없음
    expect(after(dropFromRow(s, { pos: r, index: 0 }))?.[4]).toEqual(img("d"));
  });
});

describe("놓일 자리 고르기", () => {
  const b = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
  const lines: LineBox[] = [
    { pos: 0, size: 4, box: b(0, 0, 600, 40), photos: null },
    { pos: 4, size: 1, box: b(0, 50, 600, 250), photos: [b(0, 50, 290, 250), b(300, 50, 600, 250)] },
    { pos: 5, size: 2, box: b(0, 260, 600, 290), photos: null },
  ];
  it("사진 높이 안이면 그 사진의 왼쪽 · 오른쪽, 위아래 끝이나 글 위면 줄 사이", () => {
    expect(pickDrop(lines, 20, 150)).toEqual(beside(4, 0));
    expect(pickDrop(lines, 280, 150)).toEqual(beside(4, 1));
    expect(pickDrop(lines, 590, 150)).toEqual(beside(4, 2));
    expect(pickDrop(lines, 20, 60)).toEqual(between(4));
    expect(pickDrop(lines, 20, 245)).toEqual(between(5));
    expect(pickDrop(lines, 20, 900)).toEqual(between(7));
    expect(pickDrop(lines, 20, -50)).toEqual(between(0));
    expect(pickDrop(lines, 20, 150, false)?.kind).toBe("line"); // 나란히가 없는 곳(프로필 소개)
    expect(pickDrop([], 0, 0)).toBeNull();
  });
});
