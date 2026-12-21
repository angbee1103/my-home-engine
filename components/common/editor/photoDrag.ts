/**
 * 편집기에서 사진 잡아 옮기기(포스팅 본문 · 프로필 소개 · 2026-12-16) — 마우스 · 손가락 · 펜 공용(포인터 이벤트).
 *
 * - 마우스 · 펜: 사진을 누른 채 움직이면 바로 잡혀요. 손가락: 꾹 누르면 잡혀요(그냥 밀면 화면이 굴러가요).
 * - 놓일 자리에 줄이 보여요: 다른 사진 옆이면 세로줄(나란히), 글 사이면 가로줄(한 장만 따로).
 * - 화면 위 · 아래 끝에 가까이 가면 굴러가요. Esc · 손가락 취소면 제자리예요.
 * 어디에 놓일지 · 놓은 뒤의 글은 lib/richtext/photoMove.ts가 정해요.
 */

import type { Editor } from "@tiptap/react";
import { RICH_PHOTO } from "@/lib/config/limits";
import { canDrop, movePhoto, photosIn, pickDrop, type Drop, type LineBox, type PhotoAt } from "@/lib/richtext/photoMove";
import styles from "./editor.module.css";

const PHOTO = "[data-photo]";

/** 지금 화면에 있는 줄들의 네모(접은 글 안의 줄까지 · 위에서 아래로) */
function linesOf(editor: Editor): LineBox[] {
  const out: LineBox[] = [];
  const add = (pos: number, size: number, photos: boolean) => {
    const dom = editor.view.nodeDOM(pos);
    if (!(dom instanceof HTMLElement)) return;
    const cells = photos ? Array.from(dom.querySelectorAll<HTMLElement>(PHOTO)).map((x) => x.getBoundingClientRect()) : null;
    out.push({ pos, size, box: dom.getBoundingClientRect(), photos: cells });
  };
  editor.state.doc.forEach((node, offset) => {
    add(offset, node.nodeSize, photosIn(node).length > 0);
    if (node.type.name === "foldBlock") node.forEach((child, at) => add(offset + 1 + at, child.nodeSize, photosIn(child).length > 0));
  });
  return out;
}

function scrollerOf(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

type Start = { editor: Editor; from: PhotoAt; el: HTMLElement; event: PointerEvent; onFull: () => void };

/** 지금 손가락이 사진을 잡고 있는지 — 화면이 같이 굴러가지 않게 막을 때 봐요 */
let holding = false;
export const isHoldingPhoto = () => holding;

export function startPhotoDrag({ editor, from, el, event, onFull }: Start) {
  if (event.pointerType === "mouse" && event.button !== 0) return;
  const id = event.pointerId;
  const touch = event.pointerType === "touch";
  const beside = !!editor.schema.nodes.rowBlock;
  const doc0 = editor.state.doc;
  let x = event.clientX;
  let y = event.clientY;
  const x0 = x;
  const y0 = y;
  let on = false;
  let drop: Drop | null = null;
  let frame = 0;
  let ghost: HTMLElement | null = null;
  let mark: HTMLElement | null = null;
  let scroller: HTMLElement | null = null;
  const timer = touch ? window.setTimeout(() => begin(), RICH_PHOTO.hold) : 0;

  function begin() {
    on = true;
    holding = true;
    scroller = scrollerOf(editor.view.dom as HTMLElement);
    ghost = document.createElement("div");
    ghost.className = styles.dragGhost ?? "";
    const pic = el.querySelector("img");
    if (pic) {
      const copy = document.createElement("img");
      copy.src = pic.currentSrc || pic.src;
      copy.alt = "";
      ghost.append(copy);
    }
    mark = document.createElement("div");
    mark.className = styles.dropMark ?? "";
    mark.dataset.testid = "photo-drop";
    document.body.append(mark, ghost);
    el.dataset.dragging = "1";
    document.documentElement.style.cursor = "grabbing";
    tick();
  }

  function paint() {
    if (!ghost || !mark) return;
    ghost.style.transform = `translate(${x + 10}px, ${y + 10}px)`;
    const lines = linesOf(editor);
    drop = pickDrop(lines, x, y, beside);
    const can = drop ? canDrop(editor.state.doc, from, drop) : "same";
    const line = drop?.kind === "beside" ? lines.find((l) => l.pos === drop?.pos) : null;
    let box: { left: number; top: number; width: number; height: number } | null = null;
    if (drop?.kind === "beside" && line?.photos?.length) {
      const before = line.photos[drop.index - 1];
      const after = line.photos[drop.index];
      const at = before && after ? (before.right + after.left) / 2 : after ? after.left - 4 : before!.right + 4;
      const ref = after ?? before!;
      box = { left: at - 2, top: ref.top, width: 4, height: ref.bottom - ref.top };
    } else if (drop?.kind === "line") {
      const to = drop.pos;
      const below = lines.find((l) => l.pos === to);
      const above = lines.find((l) => l.pos + l.size === to);
      const ref = below ?? above;
      if (ref) {
        const at = below && above ? (above.box.bottom + below.box.top) / 2 : below ? below.box.top : above!.box.bottom;
        box = { left: ref.box.left, top: at - 2, width: ref.box.right - ref.box.left, height: 4 };
      }
    }
    mark.hidden = can === "same" || !box;
    mark.dataset.can = can;
    mark.dataset.kind = drop?.kind ?? "";
    if (box) Object.assign(mark.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  }

  function tick() {
    if (!on) return;
    const h = window.innerHeight;
    const push = y < RICH_PHOTO.edge ? y - RICH_PHOTO.edge : y > h - RICH_PHOTO.edge ? y - (h - RICH_PHOTO.edge) : 0;
    if (push && scroller) scroller.scrollTop += Math.round(push / 5);
    paint();
    frame = requestAnimationFrame(tick);
  }

  function end() {
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", cancel, true);
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("contextmenu", menu, true);
    ghost?.remove();
    mark?.remove();
    delete el.dataset.dragging;
    if (on) document.documentElement.style.cursor = "";
    on = false;
    holding = false;
  }

  function move(e: PointerEvent) {
    if (e.pointerId !== id) return;
    x = e.clientX;
    y = e.clientY;
    if (on) return e.preventDefault();
    if (Math.hypot(x - x0, y - y0) < RICH_PHOTO.drag) return;
    if (touch) end(); // 꾹 누르기 전에 움직였으면 화면 굴리기예요
    else begin();
  }
  function up(e: PointerEvent) {
    if (e.pointerId !== id) return;
    if (!on) return end();
    x = e.clientX;
    y = e.clientY;
    paint();
    const to = drop;
    end();
    e.preventDefault();
    // 끌고 난 뒤 따라오는 "누르기"는 한 번 삼켜요
    const eat = (c: MouseEvent) => {
      c.preventDefault();
      c.stopPropagation();
    };
    window.addEventListener("click", eat, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener("click", eat, true), 0);
    // 끄는 사이에 글이 바뀌었으면(되돌리기 등) 자리가 달라져서 아무것도 안 해요
    if (!to || editor.isDestroyed || editor.state.doc !== doc0) return;
    if (canDrop(editor.state.doc, from, to) === "full") return onFull();
    const tr = movePhoto(editor.state, from, to);
    if (!tr) return;
    editor.view.dispatch(tr);
    if (!touch) editor.view.focus();
  }
  function cancel(e: PointerEvent) {
    if (e.pointerId === id) end();
  }
  function key(e: KeyboardEvent) {
    if (e.key !== "Escape" || !on) return;
    e.preventDefault();
    e.stopPropagation();
    end();
  }
  function menu(e: Event) {
    if (touch) e.preventDefault(); // 꾹 누를 때 뜨는 그림 메뉴 막기
  }
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", cancel, true);
  window.addEventListener("keydown", key, true);
  window.addEventListener("contextmenu", menu, true);
}
