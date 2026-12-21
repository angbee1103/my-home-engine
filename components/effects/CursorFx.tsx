"use client";

/**
 * 커서 이펙트 그리기(F19 ② · 시안 8-23 · 8-24) — 커서 모양 · 따라다니는 효과 · 누를 때 효과를 따로 켜고 꺼요.
 *
 * - 커서 모양(평소 / 버튼 위 / 누를 때): 켜면 진짜 커서를 숨기고 그림이 마우스를 따라와요(내 그림 GIF도 움직여요).
 *   글 칸 위 · 가운데 창이 열려 있을 때는 진짜 커서로 돌아가요(Claude가 정함 — 글자 자리가 보이게 · 그림이 창 뒤에 깔리지 않게).
 * - 따라다니는 효과는 마우스에서만. 손가락 · 펜은 **누를 때 효과만**(시안 8-24 "모바일은 누를 때만").
 * - 기기의 "동작 줄이기"면 따라다니는 효과 · 누를 때 효과는 안 나와요(커서 모양은 움직임이 아니라 그대로).
 *   홈의 "모션 끄기"는 따르지 않아요(R4-55 ①).
 * - area가 있으면 그 칸 안에서만(설정 화면의 미리보기 판) — 없으면 화면 전체.
 */

import { useEffect, useRef, type RefObject } from "react";
import { useReducedMotion } from "@/lib/shell/motion";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { CURSOR_STATES, type CursorState } from "@/lib/config/keys";
import { FX_ENGINE } from "@/lib/config/limits";
import { mineHotOf, type CursorCfg } from "@/lib/effects/config";
import { CursorEngine } from "@/lib/effects/cursorEngine";
import { imageFor } from "@/lib/effects/draw";
import { CURSOR_HOT, cursorSvg, svgUrl } from "@/lib/effects/shapes";
import type { FxColors } from "./ScreenFx";
import styles from "./cursorFx.module.css";

type Props = { cfg: CursorCfg | null; colors: FxColors; area?: RefObject<HTMLElement | null> };

/** 버튼 위로 치는 것 */
const HOT_TARGET = 'a[href], button:not(:disabled), [role="button"], [role="menuitem"], [role="tab"], [role="option"], label, select, summary, input[type="checkbox"], input[type="radio"], input[type="range"], input[type="color"], input[type="file"]';
/** 진짜 글 커서로 돌아가는 곳 */
const TEXT_TARGET = 'input:not([type="button"],[type="submit"],[type="checkbox"],[type="radio"],[type="range"],[type="color"],[type="file"]), textarea, [contenteditable="true"], [contenteditable=""]';

export function CursorFx({ cfg, colors, area }: Props) {
  const reduced = useReducedMotion();
  if (!cfg) return null;
  const any = cfg.shape_on || (!reduced && (cfg.trail_on || cfg.click_on));
  if (!any) return null;
  return <CursorLayer cfg={cfg} colors={colors} area={area} reduced={reduced} />;
}

/** 내 그림 하나(주소 · 원래 가로 · 세로) */
export type MinePic = { url: string; w: number; h: number };

function useStateImages(cfg: CursorCfg): Record<CursorState, MinePic | null> {
  const n = useImageUrl(cfg.shape_on && cfg.sh.n === "mine" ? cfg.mine.n : null);
  const h = useImageUrl(cfg.shape_on && cfg.sh.h === "mine" ? cfg.mine.h : null);
  const p = useImageUrl(cfg.shape_on && cfg.sh.p === "mine" ? cfg.mine.p : null);
  const u = (s: ReturnType<typeof useImageUrl>): MinePic | null => (s.status === "ok" ? { url: s.image.url, w: s.image.w, h: s.image.h } : null);
  return { n: u(n), h: u(h), p: u(p) };
}

/** 커서 그림 한 벌: CSS background-image 값 · 누르는 점(비율) · 가로 ÷ 세로 */
export type CursorLook = { bg: string; hot: [number, number]; ar: number };

/**
 * 그 때의 커서 그림 · 누르는 점 — 내 그림은 **원래 비율 그대로**(정사각형 칸에 줄여 넣으면 빈 곳이 생겨 누르는 점이 어긋나요)와
 * 설정의 누르는 점(mine_hot — 처음 값 왼쪽 위 · 윈도우 커서 파일은 파일에 적힌 점). B10 뒤 커서 고침(25-B10 기록 9장).
 */
export function cursorLook(cfg: CursorCfg, colors: FxColors, state: CursorState, mine: MinePic | null): CursorLook {
  const k = cfg.sh[state];
  if (k === "mine" && mine) {
    const ar = mine.w > 0 && mine.h > 0 ? mine.w / mine.h : 1;
    return { bg: `url("${mine.url.replace(/["\\\n]/g, "")}")`, hot: mineHotOf(cfg, state), ar };
  }
  const shape = k === "mine" ? "sys" : k;
  return { bg: svgUrl(cursorSvg(shape, colors)), hot: CURSOR_HOT[shape], ar: 1 };
}

/** 커서 칸의 가로 · 세로(px) — 긴 변이 크기 칸(csz) */
export const cursorBox = (sz: number, ar: number): [number, number] => (ar >= 1 ? [sz, Math.max(1, Math.round(sz / ar))] : [Math.max(1, Math.round(sz * ar)), sz]);

function CursorLayer({ cfg, colors, area, reduced }: { cfg: CursorCfg; colors: FxColors; area?: RefObject<HTMLElement | null>; reduced: boolean }) {
  const cv = useRef<HTMLCanvasElement | null>(null);
  const cur = useRef<HTMLDivElement | null>(null);
  const engine = useRef(new CursorEngine());
  const live = useRef({ cfg, colors, reduced, looks: {} as Record<CursorState, CursorLook> });
  const mines = useStateImages(cfg);
  const trailMine = useImageUrl(cfg.trail_on && cfg.tr === "mine" ? cfg.tr_mine : null);
  const trailUrl = trailMine.status === "ok" ? trailMine.image.url : null;
  const inArea = !!area;

  useEffect(() => {
    const looks = {} as Record<CursorState, CursorLook>;
    for (const s of CURSOR_STATES) looks[s] = cursorLook(cfg, colors, s, mines[s]);
    live.current = { cfg, colors, reduced, looks };
  }, [cfg, colors, reduced, mines]);

  useEffect(() => {
    engine.current.img = imageFor(trailUrl);
  }, [trailUrl]);

  useEffect(() => {
    const root = document.documentElement;
    const target: HTMLElement | Window = area?.current ?? window;
    const eng = engine.current;
    let raf = 0;
    let pressed = false;
    let shown = "";
    let hiddenSys = false;

    const setSys = (hide: boolean) => {
      if (inArea || hide === hiddenSys) return;
      hiddenSys = hide;
      if (hide) root.setAttribute("data-fx-cursor", "1");
      else root.removeAttribute("data-fx-cursor");
    };

    const local = (e: PointerEvent): [number, number] => {
      if (!area?.current) return [e.clientX, e.clientY];
      const r = area.current.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };

    const loop = () => {
      const c = cv.current;
      if (!c) return;
      const W = c.clientWidth;
      const H = c.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, FX_ENGINE.dprMax);
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
        c.width = Math.round(W * dpr);
        c.height = Math.round(H * dpr);
      }
      const ctx = c.getContext("2d");
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        eng.frame(ctx, performance.now(), W, H);
      }
      raf = eng.busy ? requestAnimationFrame(loop) : 0;
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(loop);
    };

    const hideShape = () => {
      const el = cur.current;
      if (el) el.removeAttribute("data-on");
    };

    const drawShape = (e: PointerEvent, x: number, y: number) => {
      const { cfg: c } = live.current;
      const el = cur.current;
      if (!el) return;
      const t = e.target instanceof Element ? e.target : null;
      const modal = !inArea && document.querySelector("dialog[open]:modal");
      const own = !inArea && t?.closest("[data-fx-own]");
      if (!c.shape_on || e.pointerType !== "mouse" || modal || own || t?.closest(TEXT_TARGET)) {
        hideShape();
        setSys(false);
        return;
      }
      setSys(true);
      const state: CursorState = pressed ? "p" : t?.closest(HOT_TARGET) ? "h" : "n";
      const look = live.current.looks[state];
      if (!look) return;
      const [bw, bh] = cursorBox(c.csz, look.ar);
      const key = `${state}|${look.bg}|${bw}|${bh}|${look.hot.join(",")}`;
      if (key !== shown) {
        shown = key;
        el.style.backgroundImage = look.bg;
        el.style.width = `${bw}px`;
        el.style.height = `${bh}px`;
        el.style.transformOrigin = `${look.hot[0] * 100}% ${look.hot[1] * 100}%`;
        el.dataset.state = state;
      }
      el.style.transform = `translate(${x - bw * look.hot[0]}px, ${y - bh * look.hot[1]}px)${pressed ? " scale(.88)" : ""}`;
      el.setAttribute("data-on", "1");
    };

    const onMove = (ev: Event) => {
      const e = ev as PointerEvent;
      const [x, y] = local(e);
      drawShape(e, x, y);
      const { cfg: c, colors: col, reduced: red } = live.current;
      if (e.pointerType !== "mouse" || red || !c.trail_on) return;
      if (eng.move(c, col.ac, x, y, performance.now())) kick();
    };
    const onDown = (ev: Event) => {
      const e = ev as PointerEvent;
      pressed = true;
      const [x, y] = local(e);
      drawShape(e, x, y);
      const { cfg: c, colors: col, reduced: red } = live.current;
      if (red || !c.click_on) return;
      eng.press(c, col.ac, x, y, performance.now());
      kick();
    };
    const onUp = (ev: Event) => {
      const e = ev as PointerEvent;
      pressed = false;
      const [x, y] = local(e);
      drawShape(e, x, y);
    };
    const onLeave = () => {
      hideShape();
      eng.lift();
    };
    const onOut = (ev: Event) => {
      const e = ev as PointerEvent;
      if (!e.relatedTarget) onLeave();
    };

    target.addEventListener("pointermove", onMove, { passive: true });
    target.addEventListener("pointerdown", onDown, { passive: true });
    target.addEventListener("pointerup", onUp, { passive: true });
    if (inArea) target.addEventListener("pointerleave", onLeave);
    else document.addEventListener("pointerout", onOut);
    return () => {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerdown", onDown);
      target.removeEventListener("pointerup", onUp);
      target.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("pointerout", onOut);
      cancelAnimationFrame(raf);
      eng.reset();
      setSys(false);
      hideShape();
    };
  }, [area, inArea]);

  return (
    <>
      <div className={styles.layer} data-area={inArea ? "1" : undefined} aria-hidden="true" data-testid="cursor-fx">
        <canvas ref={cv} className={styles.canvas} />
      </div>
      <div ref={cur} className={styles.cur} data-area={inArea ? "1" : undefined} aria-hidden="true" data-testid="cursor-shape" />
    </>
  );
}
