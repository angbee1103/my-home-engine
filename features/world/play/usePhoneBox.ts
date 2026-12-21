"use client";
/**
 * 폰에서 플레이 화면을 "보이는 만큼"에 꼭 맞춰요(시안 10-10) — 자판이 올라오면 입력 칸이 자판 바로 위에 오게.
 * 안드로이드는 화면이 줄고 아이폰은 보이는 화면만 줄어서, 둘 다 visualViewport의 높이와 위치로 맞춰요. 손가락으로 키워 보는 동안은 그대로 둬요.
 */
import { useEffect, type RefObject } from "react";

export function usePhoneBox(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const vv = window.visualViewport;
    const el = ref.current;
    if (!vv || !el) return;
    const fit = () => {
      if (vv.scale > 1.01) return;
      el.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
      el.style.setProperty("--vvt", `${Math.max(0, Math.round(vv.offsetTop))}px`);
    };
    fit();
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => {
      vv.removeEventListener("resize", fit);
      vv.removeEventListener("scroll", fit);
    };
  }, [ref]);
}
