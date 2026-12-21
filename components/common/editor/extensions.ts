/**
 * 서식 글 편집기의 부품(Tiptap) — 저장하는 모양(D5 7-1)에 있는 것만 만들어요.
 * 편집기 안의 모양은 저장하지 않고 늘 blocks로 바꿔서 저장해요(lib/richtext/convert.ts).
 *
 * - 문단: 정렬(TextAlign) · 줄 간격 · 글자 사이(ParagraphStyle)
 * - 글자: 굵게 · 기울임 · 밑줄 · 취소선 · 형광펜 · 글자색 · 글자 크기(SpanStyle) · 링크
 * - 한 줄을 차지하는 것: 사진(ImageBlock) · 유튜브(YoutubeBlock) · 올린 영상 파일(VideoBlock — 포스팅 본문만) · 가로선
 * - 포스팅 본문만(2026-12-16): 사진 묶음(GalleryBlock — ‹ ›로 넘겨 보기 · 여백 없이 세로로) · 접은 글(FoldBlock — 안에 글 · 사진 · 영상이 들어가는 칸)
 *   · 나란히 놓은 사진 한 줄(RowBlock — 2 ~ 4장 · 사진을 잡아 다른 사진 옆에 놓으면 생겨요). 사진의 폭(w)은 본문 폭의 %
 * 붙여 넣은 글의 다른 서식(표 · 목록 · 제목 · 바깥 그림)은 이 모양에 없어서 글자만 남아요.
 */

import { Extension, Node, mergeAttributes } from "@tiptap/core";
import type {} from "@tiptap/extension-text-style"; // removeEmptyTextStyle 명령의 형
import { TextSelection } from "@tiptap/pm/state";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { colorFromAttr } from "@/lib/richtext/convert";
import { isHex } from "@/lib/richtext/blocks";
import { FoldNodeView, GalleryNodeView, VideoNodeView, YoutubeNodeView } from "./NodeViews";
import { PhotoNodeView } from "./PhotoNodes";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    paragraphStyle: {
      setLineHeight: (lh: number | null) => ReturnType;
      setLetterSpacing: (ls: number | null) => ReturnType;
    };
    spanStyle: {
      setTextColor: (color: string | null) => ReturnType;
      setTextSize: (size: number | null) => ReturnType;
    };
    imageBlock: {
      insertImageBlock: (img: unknown) => ReturnType;
      /** 여러 장을 한 장씩 이어서(사이에 빈 줄 없이) */
      insertImageBlocks: (imgs: unknown[]) => ReturnType;
    };
    galleryBlock: {
      /** strip = 여백 없이 세로로 이어 보기(없으면 ‹ ›로 넘겨 보기) */
      insertGalleryBlock: (imgs: unknown[], strip?: boolean) => ReturnType;
    };
    foldBlock: {
      /** 고른 글이 있으면 그 글을 접고, 없으면 빈 접은 글을 넣어요 */
      insertFold: () => ReturnType;
    };
    youtubeBlock: {
      insertYoutubeBlock: (id: string) => ReturnType;
    };
    videoBlock: {
      insertVideoBlock: (file: string) => ReturnType;
    };
  }
}

/** 문단의 줄 간격 · 글자 사이 */
export const ParagraphStyle = Extension.create({
  name: "paragraphStyle",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph"],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (el) => {
              const n = Number(el.style.lineHeight);
              return Number.isFinite(n) && n > 0 ? n : null;
            },
            renderHTML: (attrs) => (attrs.lineHeight ? { style: `line-height: ${attrs.lineHeight}` } : {}),
          },
          letterSpacing: {
            default: null,
            parseHTML: (el) => {
              const m = /^(-?[\d.]+)em$/.exec(el.style.letterSpacing);
              return m ? Number(m[1]) : null;
            },
            renderHTML: (attrs) => (attrs.letterSpacing ? { style: `letter-spacing: ${attrs.letterSpacing}em` } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setLineHeight:
        (lh) =>
        ({ commands }) =>
          commands.updateAttributes("paragraph", { lineHeight: lh }),
      setLetterSpacing:
        (ls) =>
        ({ commands }) =>
          commands.updateAttributes("paragraph", { letterSpacing: ls }),
    };
  },
});

/** rgb(1, 2, 3) → #010203 (붙여 넣은 글의 색) */
function toHex(css: string): string | null {
  if (isHex(css)) return css.toLowerCase();
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(css);
  if (!m) return null;
  return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
}

/** 글자색 · 글자 크기 — textStyle 표시에 칸 둘을 더해요(테마 색은 "theme:tx"로 적고 CSS 변수로 그려요) */
export const SpanStyle = Extension.create({
  name: "spanStyle",
  addGlobalAttributes() {
    return [
      {
        types: ["textStyle"],
        attributes: {
          color: {
            default: null,
            parseHTML: (el) => {
              const theme = /var\(--c-(tx|ac|sf|bg)\)/.exec(el.getAttribute("style") ?? "");
              if (theme) return `theme:${theme[1]}`;
              return el.style.color ? toHex(el.style.color) : null;
            },
            renderHTML: (attrs) => {
              const c = colorFromAttr(attrs.color);
              if (!c) return {};
              return { style: `color: ${typeof c === "string" ? c : `var(--c-${c.theme})`}` };
            },
          },
          size: {
            default: null,
            parseHTML: (el) => {
              const m = /^([\d.]+)px$/.exec(el.style.fontSize);
              return m ? Math.round(Number(m[1])) : null;
            },
            renderHTML: (attrs) => (attrs.size ? { style: `font-size: ${attrs.size}px; line-height: 1.35` } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setTextColor:
        (color) =>
        ({ chain }) =>
          color ? chain().setMark("textStyle", { color }).run() : chain().setMark("textStyle", { color: null }).removeEmptyTextStyle().run(),
      setTextSize:
        (size) =>
        ({ chain }) =>
          size ? chain().setMark("textStyle", { size }).run() : chain().setMark("textStyle", { size: null }).removeEmptyTextStyle().run(),
    };
  },
});

/** 사진 한 장(한 줄을 차지) — 그림 가리키기(img)만 담아요. 주소는 볼 때마다 문이 권한을 보고 줘요 */
export const ImageBlock = Node.create({
  name: "imageBlock",
  group: "block",
  atom: true,
  // 옮기기는 브라우저 끌기 대신 우리 끌기로(photoDrag.ts — 손가락 · 펜도 되고, 다른 사진 옆에 놓을 수 있어요)
  draggable: false,
  selectable: true,
  addAttributes() {
    return { img: { default: null, parseHTML: () => null, rendered: false }, w: { default: null, parseHTML: () => null, rendered: false } };
  },
  // 붙여 넣은 <img>는 받지 않아요(바깥 그림 주소를 걸지 않음) — parseHTML 없음
  parseHTML() {
    return [];
  },
  renderHTML({ HTMLAttributes }) {
    return ["figure", mergeAttributes(HTMLAttributes, { "data-type": "image-block" })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(PhotoNodeView);
  },
  addCommands() {
    return {
      insertImageBlock:
        (img) =>
        ({ commands }) =>
          commands.insertContent([{ type: this.name, attrs: { img } }, { type: "paragraph" }]),
      insertImageBlocks:
        (imgs) =>
        ({ commands }) =>
          commands.insertContent([...imgs.map((img) => ({ type: this.name, attrs: { img } })), { type: "paragraph" }]),
    };
  },
});

/** 나란히 놓은 사진 한 줄(포스팅 본문만 · 2026-12-16) — 그림 가리키기 2 ~ 4개. 저마다 비율대로 줄어 높이가 같아요 */
export const RowBlock = Node.create({
  name: "rowBlock",
  group: "block",
  atom: true,
  draggable: false,
  selectable: true,
  addAttributes() {
    return { imgs: { default: [], parseHTML: () => [], rendered: false }, w: { default: null, parseHTML: () => null, rendered: false } };
  },
  parseHTML() {
    return [];
  },
  renderHTML({ HTMLAttributes }) {
    return ["figure", mergeAttributes(HTMLAttributes, { "data-type": "row-block" })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(PhotoNodeView);
  },
});

/** 유튜브 한 편 — 영상 번호만(D5 11장 11번) */
export const YoutubeBlock = Node.create({
  name: "youtubeBlock",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return { id: { default: null, parseHTML: () => null, rendered: false } };
  },
  parseHTML() {
    return [];
  },
  renderHTML({ HTMLAttributes }) {
    return ["figure", mergeAttributes(HTMLAttributes, { "data-type": "youtube-block" })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(YoutubeNodeView);
  },
  addCommands() {
    return {
      insertYoutubeBlock:
        (id) =>
        ({ commands }) =>
          commands.insertContent([{ type: this.name, attrs: { id } }, { type: "paragraph" }]),
    };
  },
});

/** 올린 영상 파일 한 개(포스팅 본문만 — 확정 2026-12-03) — 파일 번호만. 주소는 볼 때마다 문이 권한을 보고 줘요 */
export const VideoBlock = Node.create({
  name: "videoBlock",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return { file: { default: null, parseHTML: () => null, rendered: false } };
  },
  // 붙여 넣은 <video>는 받지 않아요(바깥 영상 주소를 걸지 않음)
  parseHTML() {
    return [];
  },
  renderHTML({ HTMLAttributes }) {
    return ["figure", mergeAttributes(HTMLAttributes, { "data-type": "video-block" })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(VideoNodeView);
  },
  addCommands() {
    return {
      insertVideoBlock:
        (file) =>
        ({ commands }) =>
          commands.insertContent([{ type: this.name, attrs: { file } }, { type: "paragraph" }]),
    };
  },
});

/** 사진 묶음(포스팅 본문만 · 2026-12-16) — 그림 가리키기 목록 + 보이는 방법(look: 없음 = ‹ ›로 넘겨 보기 · "strip" = 여백 없이 세로로) */
export const GalleryBlock = Node.create({
  name: "galleryBlock",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return { imgs: { default: [], parseHTML: () => [], rendered: false }, look: { default: null, parseHTML: () => null, rendered: false } };
  },
  parseHTML() {
    return [];
  },
  renderHTML({ HTMLAttributes }) {
    return ["figure", mergeAttributes(HTMLAttributes, { "data-type": "gallery-block" })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(GalleryNodeView);
  },
  addCommands() {
    return {
      insertGalleryBlock:
        (imgs, strip) =>
        ({ commands }) =>
          commands.insertContent([{ type: this.name, attrs: { imgs, look: strip ? "strip" : null } }, { type: "paragraph" }]),
    };
  },
});

/**
 * 접은 글(포스팅 본문만 · 2026-12-16) — 제목 + 안의 줄들(문단 · 사진 · 묶음 · 유튜브 · 영상 · 가로선 · 접은 글은 안 됨).
 * - 빈 접은 글에서 지우기(Backspace)를 누르면 칸째 없어져요.
 * - 마지막 빈 줄에서 Enter를 누르면 접은 글 밖으로 나가요(목록에서 나가는 것과 같은 생각).
 */
export const FoldBlock = Node.create({
  name: "foldBlock",
  group: "block",
  content: "(paragraph | imageBlock | rowBlock | galleryBlock | youtubeBlock | videoBlock | horizontalRule)+",
  defining: true,
  isolating: true,
  selectable: true,
  addAttributes() {
    return {
      title: { default: "", parseHTML: () => "", rendered: false },
      open: { default: false, parseHTML: () => false, rendered: false },
    };
  },
  parseHTML() {
    return [];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-type": "fold-block" }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(FoldNodeView);
  },
  addCommands() {
    return {
      insertFold:
        () =>
        ({ state, tr, dispatch }) => {
          const type = this.type;
          const { $from, $to, empty } = state.selection;
          for (let d = $from.depth; d > 0; d--) if ($from.node(d).type === type) return false;
          const para = state.schema.nodes.paragraph!;
          if (!empty) {
            // 고른 줄들을 통째로 접어요
            const start = $from.before(1);
            const end = $to.after(1);
            const inner = state.doc.slice(start, end).content;
            if (!type.validContent(inner)) return false;
            if (dispatch) {
              const after = end === state.doc.content.size;
              tr.replaceWith(start, end, [type.create({ title: "", open: false }, inner), ...(after ? [para.create()] : [])]);
              tr.setSelection(TextSelection.near(tr.doc.resolve(start + 2))).scrollIntoView();
            }
            return true;
          }
          const node = type.create({ title: "", open: false }, para.create());
          const blank = $from.parent.type === para && $from.parent.content.size === 0;
          const at = $from.depth ? (blank ? $from.before(1) : $from.after(1)) : $from.pos;
          const to = $from.depth && blank ? $from.after(1) : at;
          if (dispatch) {
            const after = to === state.doc.content.size;
            tr.replaceWith(at, to, [node, ...(after ? [para.create()] : [])]);
            tr.setSelection(TextSelection.near(tr.doc.resolve(at + 2))).scrollIntoView();
          }
          return true;
        },
    };
  },
  addKeyboardShortcuts() {
    const here = () => {
      const { $from, empty } = this.editor.state.selection;
      if (!empty || $from.depth !== 2 || $from.node(1).type !== this.type || $from.parent.content.size > 0) return null;
      return { $from, fold: $from.node(1), index: $from.index(1) };
    };
    return {
      Backspace: () => {
        const h = here();
        if (!h || h.fold.childCount !== 1) return false;
        const start = h.$from.before(1);
        return this.editor.commands.command(({ tr, state, dispatch }) => {
          if (dispatch) {
            tr.replaceWith(start, start + h.fold.nodeSize, state.schema.nodes.paragraph!.create());
            tr.setSelection(TextSelection.near(tr.doc.resolve(start + 1)));
          }
          return true;
        });
      },
      Enter: () => {
        const h = here();
        if (!h || h.fold.childCount < 2 || h.index !== h.fold.childCount - 1) return false;
        const from = h.$from.before(2);
        const to = h.$from.after(2);
        return this.editor.commands.command(({ tr, state, dispatch }) => {
          if (dispatch) {
            tr.delete(from, to);
            const out = tr.mapping.map(h.$from.after(1));
            tr.insert(out, state.schema.nodes.paragraph!.create());
            tr.setSelection(TextSelection.near(tr.doc.resolve(out + 1))).scrollIntoView();
          }
          return true;
        });
      },
    };
  },
});
