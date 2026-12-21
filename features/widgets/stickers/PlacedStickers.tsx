"use client";

/**
 * 바탕화면에 붙인 스티커(F19 · 시안 8-15 · D4 5-4 · CLAUDE.md 6장) — PC 바탕화면 판 위에만 그려요(모바일은 숨김).
 *
 * - 누구나 봐요(문이 못 읽는 앨범 스티커는 빼고 줘요). 위젯 창 위에도 붙어요(시안 — 늘 위젯보다 위).
 * - **위젯과 똑같이 누구나 만져요**(확정 2026-12-06): 손님 · 멤버 · 서랍을 닫은 주인도 끌어 옮기고 · 돌리고 · 키우고 ·
 *   [맨 앞] [맨 뒤] [뒤집기] [떼기] — **내 화면에서만**(새로고침하면 원래대로 · usePlaced의 내 화면 길).
 *   꾸미는 사람(주인 · "테마 · 꾸미기"를 맡은 공동 작성자)이 **위젯 서랍을 연 동안**은 저장돼요(처음 들어온 사람이 보는 모습).
 * - 손잡이(위 동그라미 = 돌리기 · 오른쪽 아래 네모 = 크기 · 도구 줄)는 **스티커를 눌렀을 때만** 보여요 — 그냥 끌면 옮기기만.
 *   바탕화면의 다른 곳을 누르면 사라져요. 키보드: Tab으로 가서 Enter · Space = 손잡이 · 화살표 8px(Shift 40px) · Esc = 끝.
 * - 보관함 창 위로 끌어다 놓으면 떼어져요(시안).
 * - 보관함에서 끌어 오는 동안의 그림(ghost)도 여기서 그려요(화면 좌표 · body에 붙임).
 * - 크게 보기로 위젯을 연 동안은 스티커를 숨겨요(위젯을 가리지 않게).
 */

import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent as RPointerEvent } from "react";
import { createPortal } from "react-dom";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import type { PlacedStickerItem } from "@/lib/data/types";
import { STICKER_PLACE } from "@/lib/config/limits";
import { STICKER_W } from "@/lib/text/widgetF19";
import { useWidgetView } from "../viewState";
import { clampDeskY } from "../deskBounds";
import { stickerBus, useStickerBus, type Ghost } from "./stickerBus";
import { normRot, usePlaced, useStickerOps, useStickerSave, type StickerOps } from "./usePlaced";
import styles from "./stickers.module.css";

/** 그 자리(화면 좌표)가 스티커 보관함 창 위인가 — 붙인 스티커를 끌어다 놓으면 떼어져요 */
export function overStickerBox(cx: number, cy: number): boolean {
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('[data-widget-id][data-kind="stickers"]'))) {
    const r = el.getBoundingClientRect();
    if (r.width && cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) return true;
  }
  return false;
}

/** 스티커 한 장의 그림 · 가로 : 세로(그림 크기에서 — 못 읽으면 1) */
export function useStickerPic(img: PlacedStickerItem["img"]): { url: string | null; ar: number } {
  const st = useImageUrl(img);
  if (st.status !== "ok") return { url: null, ar: 1 };
  return { url: st.image.url, ar: st.image.w > 0 && st.image.h > 0 ? st.image.w / st.image.h : 1 };
}

export function PlacedStickers({ themeId }: { themeId: string | null }) {
  const save = useStickerSave();
  const { list } = usePlaced(themeId, !save);
  const bus = useStickerBus();
  const view = useWidgetView();
  const ops = useStickerOps(themeId, save);

  // 바탕화면의 다른 곳을 누르면 고르기 끝(설정 패널 · 붙인 스티커 안은 그대로)
  useEffect(() => {
    if (!bus.sel) return;
    const fn = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t || t.closest("[data-placed]") || t.closest("[data-sticker-keep]")) return;
      stickerBus.select(null);
    };
    document.addEventListener("pointerdown", fn);
    return () => document.removeEventListener("pointerdown", fn);
  }, [bus.sel]);

  return (
    <>
      {!view.max && (
        <div className={styles.layer} data-save={save ? "1" : undefined} data-testid="placed-stickers">
          {list.map((p, i) => (
            <Placed key={p.id} p={p} n={i + 1} z={i + 1} sel={bus.sel === p.id} ops={ops} />
          ))}
        </div>
      )}
      {bus.ghost && typeof document !== "undefined" && createPortal(<GhostPic g={bus.ghost} />, document.body)}
    </>
  );
}

function GhostPic({ g }: { g: Ghost }) {
  const { url } = useStickerPic(g.img);
  const h = Math.round(g.w / g.ar);
  return (
    <div className={styles.ghost} style={{ left: g.cx, top: g.cy, width: g.w, height: h }} aria-hidden="true" data-testid="sticker-ghost">
      {url && <i style={{ backgroundImage: `url(${JSON.stringify(url)})` }} />}
    </div>
  );
}

function Placed({ p, n, z, sel, ops }: { p: PlacedStickerItem; n: number; z: number; sel: boolean; ops: StickerOps }) {
  const { url, ar } = useStickerPic(p.img);
  const h = Math.max(1, Math.round(p.w / ar));
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (sel) ref.current?.focus({ preventScroll: true });
  }, [sel]);

  /** 옮기기 · 돌리기 · 크기 — 포인터 공용(끄는 동안 화면만 · 손을 떼면 저장) */
  const start = (e: RPointerEvent<HTMLElement>, mode: "move" | "rot" | "rs") => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* 합성 포인터는 못 잡을 수 있어요 */
    }
    const box = ref.current?.getBoundingClientRect();
    const cx = box ? box.left + box.width / 2 : e.clientX;
    const cy = box ? box.top + box.height / 2 : e.clientY;
    const sx = e.clientX;
    const sy = e.clientY;
    const a0 = Math.atan2(sy - cy, sx - cx);
    const d0 = Math.hypot(sx - cx, sy - cy) || 1;
    const dcx = p.x + p.w / 2;
    const dcy = p.y + h / 2;
    let moved = false;
    let last = { x: sx, y: sy };
    const mv = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return;
      moved = true;
      last = { x: ev.clientX, y: ev.clientY };
      if (mode === "move") ops.live(p.id, { x: Math.max(0, Math.round(p.x + ev.clientX - sx)), y: clampDeskY(p.y + ev.clientY - sy, h) });
      else if (mode === "rot") ops.live(p.id, { rot: Math.round(normRot(p.rot + ((Math.atan2(ev.clientY - cy, ev.clientX - cx) - a0) * 180) / Math.PI)) });
      else {
        const nw = Math.round(Math.max(STICKER_PLACE.w.min, Math.min(STICKER_PLACE.w.max, (p.w * Math.hypot(ev.clientX - cx, ev.clientY - cy)) / d0)));
        ops.live(p.id, { w: nw, x: Math.max(0, Math.round(dcx - nw / 2)), y: clampDeskY(dcy - nw / ar / 2, nw / ar) });
      }
    };
    const up = () => {
      el.removeEventListener("pointermove", mv);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      // 그냥 누른 것(옮기지 않음) = 손잡이 보이기 / 감추기 — 끌기만 할 때는 손잡이가 안 나와요
      if (!moved) {
        if (mode === "move") stickerBus.select(sel ? null : p.id);
        return;
      }
      if (mode === "move" && overStickerBox(last.x, last.y)) {
        void ops.remove(p.id, STICKER_W.backIn);
        return;
      }
      ops.commit(p.id);
    };
    el.addEventListener("pointermove", mv);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Escape") {
      stickerBus.select(null);
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      stickerBus.select(sel ? null : p.id);
      return;
    }
    const step = e.shiftKey ? STICKER_PLACE.keyMoveBig : STICKER_PLACE.keyMove;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    stickerBus.select(p.id);
    ops.patch(p.id, { x: Math.max(0, p.x + d[0]!), y: clampDeskY(p.y + d[1]!, h) }, 300);
  };

  const keep = (e: RPointerEvent<HTMLElement>) => e.stopPropagation();
  // 바탕화면 판 아래 끝을 넘으면 안쪽으로 당겨 그려요(저장된 자리는 그대로 — deskBounds)
  const style: CSSProperties = { left: p.x, top: clampDeskY(p.y, h), width: p.w, height: h, transform: `rotate(${p.rot}deg)`, zIndex: z };

  return (
    <div
      ref={ref}
      className={styles.ps}
      style={style}
      data-placed={p.id}
      data-sel={sel ? "1" : undefined}
      role="button"
      tabIndex={0}
      aria-label={STICKER_W.placedAria(n)}
      aria-pressed={sel}
      onPointerDown={(e) => start(e, "move")}
      onKeyDown={keys}
      data-testid="placed-sticker"
    >
      <div className={styles.wrap} data-flip={p.flip ? "1" : undefined}>
        {url && <i className={styles.pic} style={{ backgroundImage: `url(${JSON.stringify(url)})` }} />}
      </div>
      {sel && (
        <>
          <span className={`${styles.h} ${styles.rot}`} title={STICKER_W.rot} aria-hidden="true" onPointerDown={(e) => start(e, "rot")} data-testid="sticker-rot" />
          <span className={`${styles.h} ${styles.rs}`} title={STICKER_W.resize} aria-hidden="true" onPointerDown={(e) => start(e, "rs")} data-testid="sticker-rs" />
          <span className={styles.tb} onPointerDown={keep}>
            <button type="button" onClick={() => void ops.order(p.id, "front")}>
              {STICKER_W.front}
            </button>
            <button type="button" onClick={() => void ops.order(p.id, "back")}>
              {STICKER_W.back}
            </button>
            <button type="button" onClick={() => ops.patch(p.id, { flip: !p.flip }, 0)}>
              {STICKER_W.flip}
            </button>
            <button type="button" onClick={() => void ops.remove(p.id)}>
              {STICKER_W.remove}
            </button>
          </span>
        </>
      )}
    </div>
  );
}
