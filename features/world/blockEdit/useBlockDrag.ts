"use client";
/**
 * 블록을 끌어서 옮기기 — 순서 목록과 흐름도가 같이 써요(마우스 · 손가락 · 펜).
 * - 집는 곳: 손잡이(`data-grip` — 손가락은 여기만. 나머지를 밀면 화면이 넘어가요) · 마우스는 블록 몸통도.
 * - 놓는 곳: `data-drop`이 붙은 것 — "half"는 위 반쪽이면 그 앞, 아래 반쪽이면 그 뒤 · "at"은 적힌 차례 그대로.
 * - 칸의 가장자리로 끌면 저절로 넘어가요. Esc나 놓을 수 없는 곳에서 놓으면 제자리. 끌지 않고 옮기는 길은 ↑ ↓와 [옮기기].
 */
import { useEffect, useEffectEvent, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from "react";
import { landAt, type EBlock, type Slot } from "@/lib/world/blockEdit/form";

export type Over = { s: Slot; i: number };
type Hold = { id: string; pid: number; x0: number; y0: number; x: number; y: number; on: boolean };
/** 이만큼 움직여야 끌기(누르기와 가르기) · 가장자리 두께 · 한 번에 넘기는 만큼(px) */
const START = 6;
const EDGE = 52;
const STEP = 16;
const same = (a: Over | null, b: Over | null) => a === b || (!!a && !!b && a.i === b.i && a.s.in === b.s.in && a.s.k === b.s.k);
/** 그 줄의 그 차례가 지금 놓을 자리인가 */
export const isOver = (o: Over | null, s: Slot, i: number): boolean => !!o && o.i === i && o.s.in === s.in && o.s.k === s.k;

function scrollers(el: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (let x: HTMLElement | null = el; x; x = x.parentElement) if (["auto", "scroll"].includes(getComputedStyle(x).overflowY)) out.push(x);
  return out;
}
const push = (at: number, from: number, to: number) => (at < from + EDGE ? -Math.min(1, (from + EDGE - at) / EDGE) : at > to - EDGE ? Math.min(1, (at - to + EDGE) / EDGE) : 0);
/** 가장자리면 조금 넘겨요 — 안쪽 칸부터, 더 못 넘기면 바깥 칸 */
function nudge(list: readonly HTMLElement[], x: number, y: number) {
  const box = list[0];
  if (box) {
    const r = box.getBoundingClientRect();
    box.scrollLeft += push(x, Math.max(0, r.left), Math.min(window.innerWidth, r.right)) * STEP;
  }
  for (const el of list) {
    const r = el.getBoundingClientRect();
    const by = push(y, Math.max(0, r.top), Math.min(window.innerHeight, r.bottom)) * STEP;
    const was = el.scrollTop;
    if (by) el.scrollTop += by;
    if (el.scrollTop !== was) return;
  }
}

export function useBlockDrag(box: RefObject<HTMLElement | null>, ghost: RefObject<HTMLElement | null>, list: readonly EBlock[], drop: (id: string, o: Over) => void) {
  const hold = useRef<Hold | null>(null);
  const skip = useRef(false);
  const [drag, setDrag] = useState<{ id: string; over: Over | null } | null>(null);
  const id = drag?.id ?? "";

  const hit = (x: number, y: number): Over | null | undefined => {
    const at = document.elementFromPoint(x, y);
    if (!at || !box.current?.contains(at)) return null;
    const el = at.closest<HTMLElement>("[data-drop]");
    if (!el) return undefined; // 줄과 줄 사이 — 조금 전 자리 그대로
    const s = { in: el.dataset.in ?? "", k: el.dataset.k ?? "" };
    const r = el.getBoundingClientRect();
    const i = landAt(list, id, s, Number(el.dataset.i) + (el.dataset.drop === "half" && y > r.top + r.height / 2 ? 1 : 0));
    return i === null ? null : { s, i };
  };
  const stop = () => {
    hold.current = null;
    setDrag(null);
  };
  const frame = useEffectEvent((l: readonly HTMLElement[]) => {
    const h = hold.current;
    if (!h) return;
    if (ghost.current) ghost.current.style.transform = `translate(${Math.min(h.x + 14, window.innerWidth - ghost.current.offsetWidth - 8)}px, ${h.y + 18}px)`;
    nudge(l, h.x, h.y);
    const o = hit(h.x, h.y);
    if (o !== undefined) setDrag((d) => (d && !same(d.over, o) ? { ...d, over: o } : d));
  });
  useEffect(() => {
    if (!id || !box.current) return;
    const l = scrollers(box.current);
    let raf = requestAnimationFrame(function tick() {
      frame(l);
      raf = requestAnimationFrame(tick);
    });
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      stop();
    };
    window.addEventListener("keydown", esc, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", esc, true);
    };
  }, [id, box]);

  const on = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      const t = e.target as Element;
      const card = t.closest<HTMLElement>("[data-bid]");
      if (e.button !== 0 || hold.current || !card || !(t.closest("[data-grip]") || (e.pointerType === "mouse" && !t.closest("[data-tool]")))) return;
      hold.current = { id: card.dataset.bid!, pid: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, on: false };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const h = hold.current;
      if (!h || h.pid !== e.pointerId) return;
      if (!h.on && e.pointerType === "mouse" && !e.buttons) return stop();
      Object.assign(h, { x: e.clientX, y: e.clientY });
      if (h.on || Math.hypot(h.x - h.x0, h.y - h.y0) < START) return;
      h.on = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ id: h.id, over: null });
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      const h = hold.current;
      if (!h || h.pid !== e.pointerId) return;
      if (h.on) {
        // 놓은 뒤에 오는 누르기가 그 블록을 열지 않게
        skip.current = true;
        setTimeout(() => (skip.current = false));
        const now = hit(e.clientX, e.clientY);
        const o = now === undefined ? drag?.over : now;
        if (o) drop(h.id, o);
      }
      stop();
    },
    onPointerCancel: stop,
    onClickCapture: (e: MouseEvent<HTMLElement>) => {
      if (!skip.current) return;
      e.preventDefault();
      e.stopPropagation();
    },
  };
  return { id, over: drag?.over ?? null, on };
}
