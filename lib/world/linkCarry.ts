/**
 * 세계 초대 링크 값을 화면 사이에 나르는 곳(링크 화면 → 로그인 · 가입 신청 → 다시 링크 화면) — 주소에는 안 남겨요(X1-81).
 * 링크는 `/invite#<값>` 모양이에요: # 뒤는 서버로 안 가서 서버 기록에 안 남고, 화면이 열리면 주소에서도 바로 떼요.
 * 이 탭에만 있고(sessionStorage) 탭을 닫거나 · 초대를 받거나 · 신청하거나 · 로그아웃하면 지워져요. 저장이 막힌 브라우저에서는 메모리에만 있어요.
 */
import { LOCAL_KEYS } from "@/lib/config/keys";

const KEY = LOCAL_KEYS.worldLink.name;
const SHAPE = /^[A-Za-z0-9_-]{32}$/;
let held = "";

export function carryLink(token: string): void {
  held = token;
  try {
    if (token) sessionStorage.setItem(KEY, token);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* 저장이 막힌 브라우저 — 메모리에만 */
  }
}
export const dropLink = (): void => carryLink("");

/** 나르던 값(없으면 빈 글자) */
export function peekLink(): string {
  if (held) return held;
  try {
    const t = sessionStorage.getItem(KEY) ?? "";
    return SHAPE.test(t) ? t : "";
  } catch {
    return "";
  }
}

/** 주소의 # 뒤에 온 값 — 모양이 틀려도 "있었다"는 것은 알려요(틀린 링크 화면을 그리게). 없으면 null */
export function linkInHash(hash: string): string | null {
  const raw = hash.replace(/^#/, "");
  return raw ? raw.slice(0, 64) : null;
}

/** 복사할 주소 */
export const linkUrl = (origin: string, token: string): string => `${origin}/invite#${token}`;
