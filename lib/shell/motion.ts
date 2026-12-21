"use client";

/**
 * 움직임을 멈춰야 하나 — 한 곳에서만 봐요(F23 가-11).
 *
 * 두 가지 답이 있어요.
 * - **기기의 "동작 줄이기"**만(`useReducedMotion`): 바탕 사진 넘김 · 커서 · 화면 효과처럼 홈 설정에 따로 끄는 칸이 있는 곳.
 * - **기기의 "동작 줄이기" 또는 홈의 "모션 끄기"**(html[data-motion="off"] · F5)(`useStill` · `stillNow`):
 *   끌기 뒤의 관성 · 체크한 줄이 빠지는 움직임 · 부드러운 굴리기처럼 코드로 움직이는 곳.
 * CSS 쪽은 globals.css의 전체 규칙이 막아요. 슬라이드 배너의 "저절로 넘김"은 움직임이 아니라 기능이라 멈추지 않아요
 * (넘어갈 때 미끄러지는 움직임만 없어짐 — 결정 2026-12-08 · F23 가-03).
 */

import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

function deviceReduced(): boolean {
  try {
    return window.matchMedia(QUERY).matches;
  } catch {
    return false;
  }
}

/** 지금 멈춰야 하나(기기 동작 줄이기 또는 홈 모션 끄기) — 누를 때 한 번 볼 때 */
export function stillNow(): boolean {
  if (typeof window === "undefined") return true;
  return deviceReduced() || document.documentElement.dataset.motion === "off";
}

/** 굴리기 방식 — 멈춰야 하면 바로("auto") */
export function scrollMotion(): ScrollBehavior {
  return stillNow() ? "auto" : "smooth";
}

function subscribeDevice(fn: () => void): () => void {
  const m = window.matchMedia(QUERY);
  m.addEventListener("change", fn);
  return () => m.removeEventListener("change", fn);
}

function subscribeBoth(fn: () => void): () => void {
  const off = subscribeDevice(fn);
  const obs = new MutationObserver(fn);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
  return () => {
    off();
    obs.disconnect();
  };
}

/** 기기의 "동작 줄이기"만 — 바뀌면 다시 그려요 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeDevice, deviceReduced, () => false);
}

/** 기기의 "동작 줄이기" 또는 홈의 "모션 끄기" — 바뀌면 다시 그려요 */
export function useStill(): boolean {
  return useSyncExternalStore(subscribeBoth, stillNow, () => false);
}
