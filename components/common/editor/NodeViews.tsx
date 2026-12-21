"use client";

/**
 * 편집기 안의 사진 묶음 · 유튜브 · 영상 한 줄과 접은 글 칸(사진 한 장 · 나란히 놓은 줄은 PhotoNodes.tsx). 고른 줄은 테두리가 보이고, [빼기]로 뺄 수 있어요(폰에서 지우기 쉬우라고).
 * 빼는 것은 글에서 덜어 내는 것이라 묻지 않아요(D4 3-1 "지우기가 아닌 것" — 되돌리기는 Ctrl+Z).
 */

import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { createContext, memo, useCallback, useContext, useEffect, useId, useRef, useState, type RefObject } from "react";
import { Icon } from "@/components/icons/Icon";
import { RICH_FOLD, RICH_GALLERY } from "@/lib/config/limits";
import { toImageRef, type ImageRef } from "@/lib/media/refs";
import { FOLD, GALLERY_EDIT, VIDEO } from "@/lib/text/media";
import { PhotoChips } from "../media/PhotoChips";
import { VideoPlayer } from "../media/video";
import { useToast } from "../toast/ToastProvider";
import styles from "./editor.module.css";

export function YoutubeNodeView({ node, selected, deleteNode, editor }: ReactNodeViewProps) {
  const id = typeof node.attrs.id === "string" ? node.attrs.id : "";
  return (
    <NodeViewWrapper className={styles.nodeBox} data-selected={selected ? "1" : "0"} data-drag-handle="">
      <div className={styles.ytCard}>
        <Icon name="video" size={28} />
        <span>
          유튜브 영상 <code>{id}</code>
          <small>글 보기에서 재생돼요</small>
        </span>
      </div>
      {editor.isEditable && (
        <button type="button" className={styles.nodeRemove} contentEditable={false} aria-label="이 영상 빼기" onClick={() => deleteNode()}>
          <Icon name="close" size={18} />
        </button>
      )}
    </NodeViewWrapper>
  );
}

export function VideoNodeView({ node, selected, deleteNode, editor }: ReactNodeViewProps) {
  const file = typeof node.attrs.file === "string" ? node.attrs.file : "";
  return (
    <NodeViewWrapper className={styles.nodeBox} data-selected={selected ? "1" : "0"} data-drag-handle="" data-testid="editor-video">
      <div contentEditable={false}>
        <VideoPlayer file={file ? { file } : null} label={VIDEO.inEditor} />
        <small className={styles.nodeHint}>
          {VIDEO.inEditor} · {VIDEO.inEditorHint}
        </small>
      </div>
      {editor.isEditable && (
        <button type="button" className={styles.nodeRemove} contentEditable={false} aria-label={VIDEO.remove} onClick={() => deleteNode()}>
          <Icon name="close" size={18} />
        </button>
      )}
    </NodeViewWrapper>
  );
}

/** 편집기 안 묶음의 [사진 더 넣기] — 창은 편집기(RichEditor)가 하나만 들고 있고, 어느 묶음(자리 · 지금 장수)에서 눌렀는지만 알려요 */
export const GalleryMore = createContext<((pos: number, have: number) => void) | null>(null);

/**
 * 사진 묶음(포스팅 본문만) — 쓰는 동안은 작은 그림으로 펼쳐 보이고 차례 · 빼기 · 더 넣기를 해요.
 * 보이는 방법 둘: ‹ ›로 넘겨 보기 / 여백 없이 세로로(웹툰). ‹ › 묶음은 한 장만 남으면 그냥 사진이 돼요.
 */
export function GalleryNodeView({ node, selected, deleteNode, updateAttributes, editor, getPos }: ReactNodeViewProps) {
  const onMore = useContext(GalleryMore);
  const toast = useToast();
  const strip = node.attrs.look === "strip";
  const imgs = (Array.isArray(node.attrs.imgs) ? node.attrs.imgs : []).map(toImageRef).filter((x): x is ImageRef => x !== null);
  const split = (list: ImageRef[]) => {
    const pos = getPos();
    if (typeof pos !== "number") return;
    editor.commands.command(({ tr, state, dispatch }) => {
      const image = state.schema.nodes.imageBlock;
      if (!image) return false;
      if (dispatch) tr.replaceWith(pos, pos + node.nodeSize, list.map((img) => image.create({ img })));
      return true;
    });
  };
  return (
    <NodeViewWrapper className={styles.nodeBox} data-selected={selected ? "1" : "0"} data-testid="editor-gallery">
      <div className={styles.galBox} contentEditable={false}>
        <p className={styles.galHead}>
          <span data-drag-handle="">
            <Icon name="stack" size={18} />
            {strip ? GALLERY_EDIT.headStrip(imgs.length) : GALLERY_EDIT.head(imgs.length)}
          </span>
        </p>
        <PhotoChips
          imgs={imgs}
          onChange={(order) => {
            const next = order.map((i) => imgs[i]!);
            if (next.length === 0) deleteNode();
            else if (next.length === 1 && !strip) split(next);
            else updateAttributes({ imgs: next });
          }}
        />
        <div className={styles.galBtns} role="radiogroup" aria-label={GALLERY_EDIT.how}>
          {([false, true] as const).map((s) => (
            <button
              key={String(s)}
              type="button"
              role="radio"
              aria-checked={strip === s}
              className={styles.ytPlay}
              onClick={() => {
                if (s === strip) return;
                if (s) updateAttributes({ look: "strip" });
                else if (imgs.length > RICH_GALLERY.max) toast.show(GALLERY_EDIT.tooMany(RICH_GALLERY.max));
                else if (imgs.length === 1) split(imgs);
                else updateAttributes({ look: null });
              }}
            >
              {s ? GALLERY_EDIT.strip : GALLERY_EDIT.slide}
            </button>
          ))}
        </div>
        <small className={styles.nodeHint}>{strip ? GALLERY_EDIT.hintStrip : GALLERY_EDIT.hint}</small>
        <div className={styles.galBtns}>
          <button
            type="button"
            className={styles.ytPlay}
            onClick={() => {
              const pos = getPos();
              if (typeof pos === "number") onMore?.(pos, imgs.length);
            }}
          >
            <Icon name="plus" size={16} />
            {GALLERY_EDIT.more}
          </button>
          <button type="button" className={styles.ytPlay} onClick={() => split(imgs)}>
            {GALLERY_EDIT.split}
          </button>
          <button type="button" className={styles.ytPlay} onClick={() => deleteNode()}>
            {GALLERY_EDIT.remove}
          </button>
        </div>
      </div>
    </NodeViewWrapper>
  );
}

/**
 * 접은 글의 제목 칸 — 글자를 치는 동안 아무도 이 칸을 다시 쓰지 않아요(2026-12-16).
 * 값을 React가 쥐면(value) 한 글자마다 편집기가 먼저 다시 그려지며 옛 글이 잠깐 들어갔다 나와, 폰 자판의 한글 조합이 끊겨요("ㅎ하한").
 * 그래서 처음 값만 주고(defaultValue) 다시 그리지도 않아요(memo). 바깥에서 바뀐 제목은 FoldNodeView가 초점이 없을 때만 넣어요.
 */
const FoldTitle = memo(function FoldTitle({ first, box, onText, onEnter, onLeave }: { first: string; box: RefObject<HTMLInputElement | null>; onText: (v: string) => void; onEnter: () => void; onLeave: () => void }) {
  return (
    <input
      ref={box}
      className={styles.foldTitleInput}
      defaultValue={first}
      maxLength={RICH_FOLD.title}
      placeholder={FOLD.titlePh}
      aria-label={FOLD.titleAria}
      onChange={(e) => onText(e.target.value)}
      onBlur={onLeave}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
        e.preventDefault();
        onEnter();
      }}
    />
  );
});

/** 접은 글 칸(포스팅 본문만) — 쓰는 동안은 늘 펼쳐 보여요. [접기 풀기]는 안의 글을 그대로 남기고 칸만 없애요 */
export function FoldNodeView({ node, updateAttributes, editor, getPos, selected }: ReactNodeViewProps) {
  const id = useId();
  const saved = typeof node.attrs.title === "string" ? node.attrs.title : "";
  const [first] = useState(saved);
  const box = useRef<HTMLInputElement>(null);
  const last = useRef(saved);
  // 되돌리기처럼 바깥에서 제목이 바뀌면 따라가요 — 치고 있는 동안(초점이 있을 때)은 건드리지 않고, 나갈 때 맞춰요
  const follow = useCallback(() => {
    const el = box.current;
    if (el && el.value !== last.current) el.value = last.current;
  }, []);
  useEffect(() => {
    last.current = saved;
    if (box.current !== document.activeElement) follow();
  }, [saved, follow]);
  const onText = useCallback(
    (v: string) => {
      last.current = v;
      updateAttributes({ title: v });
    },
    [updateAttributes],
  );
  const open = node.attrs.open === true;
  const intoBody = useCallback(() => {
    const pos = getPos();
    if (typeof pos === "number") editor.chain().focus().setTextSelection(pos + 2).run();
  }, [editor, getPos]);
  return (
    <NodeViewWrapper className={styles.foldEdit} data-selected={selected ? "1" : "0"} data-testid="editor-fold">
      <div className={styles.foldEditHead} contentEditable={false}>
        <Icon name="chevronDown" size={18} />
        <FoldTitle first={first} box={box} onText={onText} onEnter={intoBody} onLeave={follow} />
        <label className={styles.foldOpen} htmlFor={id}>
          <input id={id} type="checkbox" checked={open} onChange={(e) => updateAttributes({ open: e.target.checked })} />
          {FOLD.openLabel}
        </label>
        <button
          type="button"
          className={styles.ytPlay}
          onClick={() => {
            const pos = getPos();
            if (typeof pos !== "number") return;
            editor
              .chain()
              .command(({ tr, dispatch }) => {
                if (dispatch) tr.replaceWith(pos, pos + node.nodeSize, node.content);
                return true;
              })
              .focus()
              .run();
          }}
        >
          {FOLD.unwrap}
        </button>
      </div>
      <NodeViewContent className={styles.foldEditBody} />
    </NodeViewWrapper>
  );
}
