import { describe, expect, it } from "vitest";
import { blocksFromText, imageRefs, isEmptyBlocks, normalizeBlocks, plainText, safeHref, type Blocks } from "@/lib/richtext/blocks";
import { blocksToDoc, docToBlocks } from "@/lib/richtext/convert";
import { RICH_MEDIA_MAX } from "@/lib/config/limits";

describe("서식 글 다듬기 (D5 7-1)", () => {
  it("정해진 서식만 남기고 모르는 꾸밈 · 조각은 버려요(글자는 남김)", () => {
    const b = normalizeBlocks({
      v: 1,
      blocks: [
        { t: "p", align: "center", lh: 1.9, ls: 0.05, c: [{ text: "가", b: true, color: { theme: "ac" }, size: 24, hl: "#F3E7A6", font: "Comic", onclick: "x" }] },
        { t: "p", align: "start", lh: 7, c: [{ text: "나", color: "rgb(1,2,3)", size: 4, href: "javascript:alert(1)" }] },
        { t: "h1", c: [{ text: "제목처럼" }] },
        "그냥 글자",
        { t: "img", img: { file: "f-1" } },
        { t: "img", img: { url: "https://evil" } },
        { t: "hr" },
      ],
    });
    expect(b?.blocks).toEqual([
      { t: "p", align: "center", lh: 1.9, ls: 0.05, c: [{ text: "가", b: true, color: { theme: "ac" }, size: 24, hl: "#f3e7a6" }] },
      { t: "p", c: [{ text: "나" }] },
      { t: "p", c: [{ text: "제목처럼" }] },
      { t: "p", c: [{ text: "그냥 글자" }] },
      { t: "img", img: { file: "f-1" } },
      { t: "hr" },
    ]);
  });
  it("양쪽 정렬(justify)은 남아요 — 마지막 줄 왼쪽(2026-12-19)", () => {
    const b = normalizeBlocks({ v: 1, blocks: [{ t: "p", align: "justify", c: [{ text: "긴 글" }] }] });
    expect(b?.blocks).toEqual([{ t: "p", align: "justify", c: [{ text: "긴 글" }] }]);
  });
  it("굵게만 되는 판에서는 굵게 말고 다 빠져요(메모 낱장 · 투두 내용)", () => {
    const b = normalizeBlocks({ v: 1, blocks: [{ t: "p", align: "right", c: [{ text: "a", b: true, i: true, color: "#111111" }] }, { t: "img", img: { file: "f" } }] }, "bold");
    expect(b?.blocks).toEqual([{ t: "p", c: [{ text: "a", b: true }] }]);
  });
  it("링크는 https와 이 홈 안의 주소만", () => {
    expect(safeHref("https://example.com/a")).toBe("https://example.com/a");
    expect(safeHref("/b/diary?page=2")).toBe("/b/diary?page=2");
    expect(safeHref("//evil.com")).toBeNull();
    expect(safeHref("/\\evil.com")).toBeNull();
    expect(safeHref("http://example.com")).toBeNull();
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,hi")).toBeNull();
  });
  it("사진 · 유튜브 수에는 끝이 있어요", () => {
    const many = { v: 1, blocks: Array.from({ length: RICH_MEDIA_MAX.images + 5 }, (_, i) => ({ t: "img", img: { file: `f-${i}` } })) };
    expect(normalizeBlocks(many)?.blocks.length).toBe(RICH_MEDIA_MAX.images);
  });
  it("그냥 글자 · 넣은 그림 · 빈 글", () => {
    const b: Blocks = blocksFromText("첫 줄\n\n셋째 줄");
    expect(plainText(b)).toBe("첫 줄\n셋째 줄");
    expect(isEmptyBlocks({ v: 1, blocks: [{ t: "p", c: [{ text: "  " }] }] })).toBe(true);
    expect(isEmptyBlocks({ v: 1, blocks: [{ t: "hr" }] })).toBe(false);
    expect(imageRefs({ v: 1, blocks: [{ t: "img", img: { album_post: "p" } }] })).toEqual([{ album_post: "p" }]);
    expect(normalizeBlocks("nope")).toBeNull();
    expect(normalizeBlocks({ v: 1, blocks: [] })?.blocks).toEqual([{ t: "p", c: [] }]);
  });
});

describe("편집기 모양 ↔ 저장 모양", () => {
  const sample: Blocks = {
    v: 1,
    blocks: [
      { t: "p", align: "center", lh: 2.2, c: [{ text: "굵게", b: true }, { text: " 보통 " }, { text: "색", color: "#3d6fb5", size: 24 }, { text: "링크", href: "https://example.com/" }] },
      { t: "p", c: [{ text: "첫째\n둘째", i: true, hl: "#f3e7a6" }] },
      { t: "p", c: [] },
      { t: "img", img: { album_post: "p-1" } },
      { t: "yt", id: "dQw4w9WgXcQ" },
      { t: "hr" },
      { t: "p", ls: 0.1, c: [{ text: "테마 색", color: { theme: "tx" }, u: true, s: true }] },
    ],
  };
  it("저장 → 편집기 → 저장이 같아요(왕복)", () => {
    expect(docToBlocks(blocksToDoc(sample))).toEqual(sample);
  });
  it("편집기의 모르는 마디(붙여 넣은 목록 · 표)는 글자만 남아요", () => {
    const doc = { type: "doc", content: [{ type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "목록 글" }] }] }] }] };
    expect(docToBlocks(doc).blocks).toEqual([{ t: "p", c: [{ text: "목록 글" }] }]);
  });
});
