"use client";

/**
 * 폰에서 화면 자판이 올라와 있는가 — 올라와 있는 동안 html에 `data-kb-open="1"`(2026-12-15).
 *
 * 왜: 안드로이드에서는 자판이 뜨면 화면 자체가 자판만큼 줄어요(app/layout.tsx의 interactiveWidget).
 *   그래서 화면 아래에 붙은 아래 탭이 자판 위로 따라 올라와요 — 쓰는 동안은 숨겨서 글 쓰는 자리를 넓게 둬요
 *   (app/globals.css가 `--bottom-bar`를 0으로 · components/shell/shell.module.css가 탭을 숨김).
 *
 * 재는 법: 글 칸에 초점이 있고 + 보이는 높이가 자판이 없을 때보다 `KEYBOARD_MIN` 넘게 줄었으면 "올라옴".
 * - 안드로이드(화면이 줄어듦) · 아이폰(보이는 화면만 줄어듦) 둘 다 visualViewport 높이가 줄어요.
 * - 손가락으로 키워 보는 중이면 보이는 높이가 줄어 보여요 — 키운 배율을 곱해 되돌려요.
 * - 주소 줄 · 브라우저 아래 메뉴줄이 나오고 들어가는 것은 KEYBOARD_MIN보다 작아요.
 */

import { useEffect } from "react";
import { KEYBOARD_MIN } from "@/lib/config/limits";

/** 글자를 치는 칸인가(고르는 칸 · 체크 칸은 자판이 안 떠요) */
export function isTypingTarget(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) {
    return !el.readOnly && !el.disabled && !["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"].includes(el.type);
  }
  return el instanceof HTMLElement && el.isContentEditable;
}

/** 자판이 없을 때 높이(base)와 지금 보이는 높이로 판단 */
export function keyboardUp(v: { typing: boolean; base: number; visible: number }): boolean {
  return v.typing && v.base - v.visible > KEYBOARD_MIN;
}

const visibleHeight = () => {
  const vv = window.visualViewport;
  return vv ? vv.height * vv.scale : window.innerHeight;
};

export function useKeyboardOpen(): void {
  useEffect(() => {
    const html = document.documentElement;
    const vv = window.visualViewport;
    let base = visibleHeight();
    let width = window.innerWidth;
    let timer = 0;
    const set = (up: boolean) => {
      if (up) html.dataset.kbOpen = "1";
      else delete html.dataset.kbOpen;
    };
    const check = () => {
      const visible = visibleHeight();
      if (window.innerWidth !== width) {
        width = window.innerWidth; // 화면을 돌림 — 처음부터 다시
        base = visible;
      }
      base = Math.max(base, visible);
      const typing = isTypingTarget(document.activeElement);
      // 초점은 떠났는데 자판이 아직 내려가는 중이면 그대로 둬요(탭이 자판 위에 번쩍 보이지 않게) — 마무리는 rest가
      if (!typing && html.dataset.kbOpen && base - visible > KEYBOARD_MIN) return;
      set(keyboardUp({ typing, base, visible }));
    };
    /** 초점이 떠난 뒤 자판이 다 내려갔을 때 — 화면 나누기처럼 높이가 정말 바뀐 것도 여기서 새 기준이 돼요 */
    const rest = () => {
      if (isTypingTarget(document.activeElement)) return;
      base = visibleHeight();
      set(false);
    };
    const onIn = () => {
      window.clearTimeout(timer);
      check();
    };
    const onOut = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(rest, 400);
    };
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    window.addEventListener("resize", check);
    vv?.addEventListener("resize", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
      window.removeEventListener("resize", check);
      vv?.removeEventListener("resize", check);
      set(false);
    };
  }, []);
}
