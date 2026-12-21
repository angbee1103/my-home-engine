"use client";

/**
 * 스포일러 가림을 이 화면에서만 켜고 끄기(D4 4-7 "보는 사람이 자기 화면에서만" · 시안 9-1 정보창).
 *
 * - 세션마다 { 번호: true(가림) | false(보임) }를 sessionStorage(LOCAL_KEYS.sessionSpoil)에 둬요 — 탭을 닫으면 사라지고,
 *   사람마다 다른 것이라 로그아웃 · 보는 사람 바꾸기 때 지워요(personal — lib/data/session.ts).
 * - 적힌 값이 없으면 쓴 사람이 정한 값(data.spoiler).
 * - [스포일러 주의 · 그림 보기] = 이 세션을 false로.
 */

import { useCallback, useSyncExternalStore } from "react";
import { LOCAL_KEYS } from "@/lib/config/keys";

type Map = Record<string, boolean>;
const EVENT = "v2:session-spoil";
const KEY = LOCAL_KEYS.sessionSpoil.name;

function read(): string {
  try {
    return window.sessionStorage.getItem(KEY) ?? "{}";
  } catch {
    return "{}";
  }
}

function parse(raw: string): Map {
  try {
    const o = JSON.parse(raw) as unknown;
    if (!o || typeof o !== "object" || Array.isArray(o)) return {};
    return Object.fromEntries(Object.entries(o as Record<string, unknown>).filter(([, v]) => typeof v === "boolean")) as Map;
  } catch {
    return {};
  }
}

function subscribe(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", fn);
  };
}

export function useSpoil() {
  const raw = useSyncExternalStore(subscribe, read, () => "{}");
  const map = parse(raw);
  const set = useCallback((id: string, hide: boolean) => {
    const next = { ...parse(read()), [id]: hide };
    try {
      window.sessionStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* 못 쓰는 기기면 이 화면에서만(다시 그리면 사라져요) */
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  /** 가린 채 보이나 */
  const hidden = useCallback((id: string, spoiler: boolean) => (id in map ? map[id]! : spoiler), [map]);
  return { hidden, set };
}
