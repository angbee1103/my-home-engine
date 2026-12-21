"use client";

/**
 * 편집기 안의 사진 한 줄 — 한 장(imageBlock) 또는 나란히 놓은 2 ~ 4장(rowBlock)(2026-12-16).
 *
 * - 크기(포스팅 본문만): 고른 사진의 네 모퉁이를 끌면 비율을 지킨 채 폭이 바뀌어요(본문 폭의 %로 저장 — 폰에서도 같은 비율로 보이게).
 *   끄는 동안은 화면만 바뀌고 손을 떼면 한 번에 저장해요(되돌리기 한 번이면 돌아와요). 단추(작게 · 크게 · 원래 크기)로도 돼요.
 * - 옮기기: 사진을 잡아 다른 사진 옆에 놓으면 한 줄에 나란히, 글 사이에 놓으면 따로(photoDrag.ts). 손가락은 꾹 눌러 잡아요.
 *   단추로도 돼요: 한 줄 위로 · 아래로 · 앞 사진 옆에 놓기 · 따로 떼기 · 줄 안에서 앞으로 · 뒤로.
 * - [여백 없이 세로로 묶기](한 장짜리 줄): 바로 위 · 아래로 이어진 사진까지 웹툰처럼 이어 붙인 묶음으로 바꿔요.
 * - 빼는 것은 글에서 덜어 내는 것이라 묻지 않아요(되돌리기는 Ctrl+Z).
 */

import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import type { Transaction } from "@tiptap/pm/state";
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Icon } from "@/components/icons/Icon";
import { RICH_PHOTO } from "@/lib/config/limits";
import type { ImageRef } from "@/lib/media/refs";
import { photoWidth } from "@/lib/richtext/blocks";
import { besidePrev, dropFromRow, moveLine, movePhoto, photosIn, stripAround } from "@/lib/richtext/photoMove";
import { PHOTO_EDIT } from "@/lib/text/media";
import { PhotoPicture, usePhotoLineWidth, usePhotoShare } from "../media/PhotoLine";
import line from "../media/photoLine.module.css";
import { useToast } from "../toast/ToastProvider";
import { isHoldingPhoto, startPhotoDrag } from "./photoDrag";
import styles from "./editor.module.css";

const CORNERS = [
  ["nw", -1],
  ["ne", 1],
  ["sw", -1],
  ["se", 1],
] as const;

function Cell({ img, on, onDown, onPick }: { img: ImageRef; on: boolean; onDown: (e: RPointerEvent<HTMLElement>) => void; onPick: (touch: boolean) => void }) {
  const share = usePhotoShare(img);
  return (
    <span className={[line.cell, styles.photoCell].join(" ")} style={share} data-photo="" data-on={on ? "1" : "0"} onPointerDown={onDown} onClick={(e) => onPick((e.nativeEvent as PointerEvent).pointerType === "touch")} onDragStart={(e) => e.preventDefault()}>
      <PhotoPicture img={img} emptyText={PHOTO_EDIT.none} />
    </span>
  );
}

/** 모퉁이 손잡이 — 끄는 동안 onLive(본문 폭의 %), 손을 떼면 onDone */
function Corner({ name, dir, onLive, onDone }: { name: string; dir: -1 | 1; onLive: (pct: number) => void; onDone: (keep: boolean) => void }) {
  const grab = useRef<{ id: number; x: number; from: number; full: number } | null>(null);
  return (
    <span
      className={styles.corner}
      data-corner={name}
      title={PHOTO_EDIT.corner}
      aria-hidden="true"
      onPointerDown={(e) => {
        const el = e.currentTarget.parentElement;
        const full = el?.parentElement?.clientWidth ?? 0;
        if (!el || !full || (e.pointerType === "mouse" && e.button !== 0)) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        grab.current = { id: e.pointerId, x: e.clientX, from: el.offsetWidth, full };
      }}
      onPointerMove={(e) => {
        const g = grab.current;
        if (!g || g.id !== e.pointerId) return;
        // 사진은 가운데에 놓여서, 모퉁이가 손을 따라오려면 폭은 두 배로 바뀌어야 해요
        const pct = photoWidth(((g.from + dir * 2 * (e.clientX - g.x)) / g.full) * 100);
        if (pct) onLive(pct);
      }}
      onPointerUp={(e) => {
        if (grab.current?.id !== e.pointerId) return;
        grab.current = null;
        onDone(true);
      }}
      onPointerCancel={() => {
        grab.current = null;
        onDone(false);
      }}
    />
  );
}

export function PhotoNodeView({ node, selected, deleteNode, updateAttributes, editor, getPos }: ReactNodeViewProps) {
  const toast = useToast();
  const imgs = photosIn(node);
  const many = imgs.length > 1;
  const sizable = !!editor.schema.nodes.rowBlock; // 포스팅 본문만
  const saved = photoWidth(node.attrs.w);
  const [live, setLive] = useState<number | null>(null);
  const w = live ?? saved;
  const width = usePhotoLineWidth(imgs, w);
  const [picked, setPicked] = useState(0);
  const cur = Math.min(picked, imgs.length - 1);
  const box = useRef<HTMLDivElement>(null);

  // 사진을 꾹 눌러 잡은 동안 화면이 같이 굴러가지 않게(React의 touchmove로는 못 막아서 직접 걸어요) ·
  // 마우스로 잡은 것을 편집기가 "글 고르기"로 알고 화면을 굴리지 않게(고르기는 아래 pick이 해요)
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const stop = (e: TouchEvent) => {
      if (isHoldingPhoto() && e.cancelable) e.preventDefault();
    };
    const mine = (e: MouseEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
    };
    el.addEventListener("touchmove", stop, { passive: false });
    el.addEventListener("mousedown", mine);
    return () => {
      el.removeEventListener("touchmove", stop);
      el.removeEventListener("mousedown", mine);
    };
  }, []);

  const at = () => {
    const pos = getPos();
    return typeof pos === "number" ? pos : null;
  };
  const run = (make: (pos: number) => Transaction | null) => {
    const pos = at();
    const tr = pos === null ? null : make(pos);
    if (tr) editor.view.dispatch(tr);
  };
  const full = () => toast.show(PHOTO_EDIT.full(RICH_PHOTO.rowMax));
  const down = (index: number) => (e: RPointerEvent<HTMLElement>) => {
    const pos = at();
    if (pos !== null && editor.isEditable) startPhotoDrag({ editor, from: { pos, index }, el: e.currentTarget, event: e.nativeEvent, onFull: full });
  };
  const pick = (index: number, touch: boolean) => {
    setPicked(index);
    const pos = at();
    if (pos === null) return;
    if (!selected) editor.commands.setNodeSelection(pos);
    if (!touch) editor.view.focus(); // 자판의 지우기 · 되돌리기가 바로 듣게(폰에서는 자판이 올라오니까 안 해요)
  };
  /** 지금 보이는 폭(본문 폭의 %) */
  const shown = () => {
    const el = box.current;
    const full = el?.parentElement?.clientWidth ?? 0;
    return el && full ? (el.offsetWidth / full) * 100 : RICH_PHOTO.wPct.max;
  };
  const setW = (pct: number | null) => updateAttributes({ w: pct === null ? null : (photoWidth(pct) ?? null) });

  const resized = (keep: boolean) => {
    if (keep && live !== null && live !== saved) setW(live);
    setLive(null);
  };

  const pos = selected ? at() : null;
  const prev = pos !== null && !many && sizable ? besidePrev(editor.state.doc, pos) : null;

  return (
    <NodeViewWrapper className={styles.nodeBox} data-selected={selected && !sizable ? "1" : "0"} data-testid="editor-photo" data-count={imgs.length}>
      <div ref={box} className={[line.line, styles.photoLine].join(" ")} style={{ width }} contentEditable={false} data-active={selected ? "1" : "0"}>
        {imgs.length === 0 && <span className={styles.photoNone}>{PHOTO_EDIT.none}</span>}
        {imgs.map((img, i) => (
          <Cell key={i} img={img} on={selected && many && i === cur} onDown={down(i)} onPick={(touch) => pick(i, touch)} />
        ))}
        {editor.isEditable &&
          sizable &&
          CORNERS.map(([name, dir]) => <Corner key={name} name={name} dir={dir} onLive={setLive} onDone={resized} />)}
        {live !== null && <span className={styles.photoPct}>{live}%</span>}
      </div>
      {editor.isEditable && !many && (
        <button type="button" className={styles.nodeRemove} contentEditable={false} aria-label={PHOTO_EDIT.remove} onClick={() => deleteNode()}>
          <Icon name="close" size={18} />
        </button>
      )}
      {selected && editor.isEditable && sizable && (
        <div className={styles.photoTools} contentEditable={false} onMouseDown={(e) => e.preventDefault()} role="group" aria-label={PHOTO_EDIT.tools} data-testid="photo-tools">
          <button type="button" className={styles.photoBtn} onClick={() => setW(shown() - RICH_PHOTO.step)}>
            <Icon name="minus" size={16} />
            {PHOTO_EDIT.smaller}
          </button>
          <button type="button" className={styles.photoBtn} onClick={() => setW(shown() + RICH_PHOTO.step)}>
            <Icon name="plus" size={16} />
            {PHOTO_EDIT.bigger}
          </button>
          {saved !== undefined && (
            <button type="button" className={styles.photoBtn} onClick={() => setW(null)}>
              {PHOTO_EDIT.reset}
            </button>
          )}
          <button type="button" className={styles.photoBtn} aria-label={PHOTO_EDIT.up} title={PHOTO_EDIT.up} onClick={() => run((p) => moveLine(editor.state, p, -1))}>
            <Icon name="arrowUp" size={16} />
          </button>
          <button type="button" className={styles.photoBtn} aria-label={PHOTO_EDIT.down} title={PHOTO_EDIT.down} onClick={() => run((p) => moveLine(editor.state, p, 1))}>
            <Icon name="arrowDown" size={16} />
          </button>
          {prev && (
            <button
              type="button"
              className={styles.photoBtn}
              onClick={() =>
                run((p) => {
                  const to = besidePrev(editor.state.doc, p);
                  return to && movePhoto(editor.state, { pos: p, index: 0 }, to);
                })
              }
            >
              {PHOTO_EDIT.beside}
            </button>
          )}
          {!many && (
            <button type="button" className={styles.photoBtn} title={PHOTO_EDIT.stripHint} onClick={() => run((p) => stripAround(editor.state, p))}>
              {PHOTO_EDIT.strip}
            </button>
          )}
          {many && (
            <>
              <button
                type="button"
                className={styles.photoBtn}
                aria-label={PHOTO_EDIT.front}
                title={PHOTO_EDIT.front}
                disabled={cur === 0}
                onClick={() => {
                  run((p) => movePhoto(editor.state, { pos: p, index: cur }, { kind: "beside", pos: p, index: cur - 1 }));
                  setPicked(cur - 1);
                }}
              >
                <Icon name="arrowLeft" size={16} />
              </button>
              <button
                type="button"
                className={styles.photoBtn}
                aria-label={PHOTO_EDIT.back}
                title={PHOTO_EDIT.back}
                disabled={cur === imgs.length - 1}
                onClick={() => {
                  run((p) => movePhoto(editor.state, { pos: p, index: cur }, { kind: "beside", pos: p, index: cur + 2 }));
                  setPicked(cur + 1);
                }}
              >
                <Icon name="arrowRight" size={16} />
              </button>
              <button type="button" className={styles.photoBtn} onClick={() => run((p) => movePhoto(editor.state, { pos: p, index: cur }, { kind: "line", pos: p + node.nodeSize }))}>
                {PHOTO_EDIT.alone}
              </button>
              <button type="button" className={styles.photoBtn} onClick={() => run((p) => dropFromRow(editor.state, { pos: p, index: cur }))}>
                <Icon name="close" size={16} />
                {PHOTO_EDIT.remove}
              </button>
            </>
          )}
          <small className={styles.photoHint}>
            <span className={styles.forMouse}>{PHOTO_EDIT.hint}</span>
            <span className={styles.forTouch}>{PHOTO_EDIT.hintTouch}</span>
          </small>
        </div>
      )}
    </NodeViewWrapper>
  );
}
