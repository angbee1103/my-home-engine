"use client";

/**
 * [되돌리기]의 기준 = 편집을 시작할 때(= 마지막 [완료]) 모습(고침 2026-12-03 — 처음 쓴 글이 아니라).
 *
 * - 편집을 시작하면 hold(글 번호, 그때 모습) — 이미 들고 있으면 그대로(페어틀 편집 ↔ 바로 편집을 오가도 같은 기준).
 * - [완료]로 편집을 마치면 drop — 다음 [편집]은 그때 모습이 새 기준이에요.
 * - [완료] 없이 화면을 떠났다면 기준은 남아요(그 뒤에 고친 것도 마지막 [완료]로 되돌릴 수 있게).
 * - sessionStorage(LOCAL_KEYS.editBase · personal — 브라우저를 닫거나 로그아웃하면 사라짐). 못 쓰는 기기면 이 화면 안에서만 들고 있어요.
 */

import { LOCAL_KEYS } from "@/lib/config/keys";

const KEY = LOCAL_KEYS.editBase.name;
// sessionStorage를 못 쓰는 기기(사생활 보호 모드 등)용 — 이 탭 안에서만
const mem = new Map<string, unknown>();

function readAll(): Record<string, unknown> {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    const v: unknown = raw ? JSON.parse(raw) : {};
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return Object.fromEntries(mem);
  }
}

function writeAll(all: Record<string, unknown>) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // 못 쓰면 이 탭 안에서만
    mem.clear();
    for (const [k, v] of Object.entries(all)) mem.set(k, v);
  }
}

/** 기준을 붙잡아요(이미 있으면 그대로) */
export function holdBase(id: string, value: unknown): void {
  if (typeof window === "undefined") return;
  const all = readAll();
  if (id in all) return;
  writeAll({ ...all, [id]: value });
}

/** 붙잡은 기준(없으면 null) */
export function baseOf<T>(id: string): T | null {
  if (typeof window === "undefined") return null;
  const v = readAll()[id];
  return v === undefined ? null : (v as T);
}

/** [완료] — 기준을 놓아요 */
export function dropBase(id: string): void {
  if (typeof window === "undefined") return;
  const all = readAll();
  if (!(id in all)) return;
  delete all[id];
  writeAll(all);
}

/** 페어 글의 기준 이름 */
export const pairBaseId = (postId: string) => `pair:${postId}`;
