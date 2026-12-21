"use client";

/**
 * 이 편집기가 화면(페이지)과 같이 굴러가나 — 따라 내려오는 도구 줄이 붙을 자리를 정해요(2026-12-16).
 *
 * - 페이지와 같이 굴러가면 화면 맨 위에는 홈 메뉴줄이 먼저 붙어 있어요. 도구 줄은 그 바로 아래에 붙어야 안 가려요
 *   (전에는 맨 위 0에 붙어서 메뉴줄에 위쪽 2/3가 가려졌어요).
 * - 안에서 따로 굴러가는 칸(창 · 메모 잇는 칸 …) 안이면 그 칸의 맨 위에 붙어요 — 거기에는 메뉴줄이 없어요.
 */

import { useEffect, type RefObject } from "react";

/** 편집기 겉에 data-page="1"을 걸거나 떼요(CSS가 도구 줄의 자리를 정함) — 창 크기가 바뀌면 다시 봐요(폰 폭에서만 따로 굴러가는 칸이 있어서) */
export function useOnPage(root: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const box = root.current;
    if (!box) return;
    const look = () => {
      let el: HTMLElement | null = box.parentElement;
      while (el && el !== document.body && el !== document.documentElement) {
        if (/auto|scroll|hidden/.test(getComputedStyle(el).overflowY)) {
          box.removeAttribute("data-page");
          return;
        }
        el = el.parentElement;
      }
      box.setAttribute("data-page", "1");
    };
    look();
    window.addEventListener("resize", look);
    return () => window.removeEventListener("resize", look);
  }, [root]);
}
