/**
 * "보는 사람이 바뀌었다"를 알리는 곳 — 로그아웃 · 보는 사람 바꾸기 · (가짜) 자료를 손으로 바꿨을 때.
 *
 * 바뀌면:
 * - 자료 캐시(TanStack Query)를 통째로 비워요(app/providers.tsx가 듣고 있어요 — X1-80).
 * - 이 기기에 남긴 "사람마다 다른 것"(LOCAL_KEYS의 personal: true 가운데 로그인 표시 말고)을 지워요.
 * - 판 번호(version)가 올라가서 모든 자료 열쇠가 새것이 돼요 — 옛 사람의 자료를 다시 쓰는 일이 없어요.
 */

import { LOCAL_KEYS } from "@/lib/config/keys";

type Listener = () => void;
const listeners = new Set<Listener>();
let version = 0;

export function subscribeSession(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function sessionVersion(): number {
  return version;
}

/** 이 기기에 남긴 "사람마다 다른 것"을 지워요(로그인 표시 자체는 로그인 · 로그아웃 길이 정해요) */
export function clearPersonalStorage(): void {
  for (const k of Object.values(LOCAL_KEYS)) {
    if (!k.personal || k === LOCAL_KEYS.fakeSession) continue;
    try {
      window.sessionStorage.removeItem(k.name);
      window.localStorage.removeItem(k.name);
    } catch {
      /* 저장소가 막혀 있으면 지울 것도 없어요 */
    }
  }
}

/**
 * 보는 사람이 바뀌었어요.
 * @param personal true면 사람이 바뀐 것(로그아웃 · 바꾸기) — 이 기기에 남긴 사람마다의 것도 지워요.
 */
export function notifySessionChanged(personal = true): void {
  if (personal && typeof window !== "undefined") clearPersonalStorage();
  version++;
  for (const fn of [...listeners]) fn();
}
