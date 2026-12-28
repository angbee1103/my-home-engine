/**
 * 이 기기에서만 정하는 것 — 브금 끄기 · 클릭 효과음 끄기(D4 6장 · D2 9장 ⑤) · 화면 효과 끄기 · 커서 효과 끄기(F19 ② · 2026-12-07).
 *
 * - 계정이 아니라 **이 브라우저에만** 남겨요(localStorage · LOCAL_KEYS.bgmOff · sfxOff). 서버에는 아무것도 안 보내요.
 * - 사람이 바뀌어도(로그아웃 · 보는 사람 바꾸기) 남아요 — 기기의 것이라서(LOCAL_KEYS의 personal: false).
 * - 저장소가 막힌 곳(사생활 보호 모드 등)에서는 이 탭이 열려 있는 동안만 기억해요. 읽기 · 쓰기는 늘 try/catch.
 */

import { useSyncExternalStore } from "react";
import { LOCAL_KEYS } from "@/lib/config/keys";

/** worldDark = 세계의 플레이 화면을 다크로(세계형 W9-①) · pushHintOff = 기기 알림 첫 안내 줄의 [나중에](F22 · D8 4-5 "그 기기에서 다시 안 떠요") */
export type DevicePref = "bgmOff" | "sfxOff" | "fxOff" | "cursorOff" | "pushHintOff" | "worldDark";

const PREFS: DevicePref[] = ["bgmOff", "sfxOff", "fxOff", "cursorOff", "pushHintOff", "worldDark"];
const memory: Record<DevicePref, boolean> = { bgmOff: false, sfxOff: false, fxOff: false, cursorOff: false, pushHintOff: false, worldDark: false };
const listeners = new Set<() => void>();

function read(k: DevicePref): boolean {
  try {
    const v = window.localStorage.getItem(LOCAL_KEYS[k].name);
    if (v !== null) return v === "1";
  } catch {
    /* 막혀 있으면 메모리 */
  }
  return memory[k];
}

export function getDevicePref(k: DevicePref): boolean {
  if (typeof window === "undefined") return false;
  return read(k);
}

export function setDevicePref(k: DevicePref, on: boolean): void {
  memory[k] = on;
  try {
    if (on) window.localStorage.setItem(LOCAL_KEYS[k].name, "1");
    else window.localStorage.removeItem(LOCAL_KEYS[k].name);
  } catch {
    /* 메모리에만 */
  }
  for (const fn of [...listeners]) fn();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  // 다른 탭에서 바꿨을 때도 따라가요
  const onStorage = (e: StorageEvent) => {
    if (PREFS.some((k) => LOCAL_KEYS[k].name === e.key)) fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

/** 화면에서 쓰는 손잡이 — 처음 그릴 때(서버)는 늘 "꺼지지 않음" */
export function useDevicePref(k: DevicePref): boolean {
  return useSyncExternalStore(subscribe, () => getDevicePref(k), () => false);
}
