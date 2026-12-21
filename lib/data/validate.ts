/**
 * 값 검사 — 문이 쓰기 전에 "값이 올바른가"를 봐요(D3 2장 2번 · D7 L5 · X1-16).
 * 화면도 같은 함수로 미리 알려 줄 수 있지만, 진짜 검사는 늘 문(서버)에서 한 번 더 해요.
 * 숫자는 limits.ts에서만 와요.
 */

import { BODY_MAX, COMMENT_MAX, GUEST_NAME_MAX, HOME_NAME_MAX, ID_LEN, JOIN_ANS_MAX, NICK_LEN, POSTPW_MIN, PW_MIN, TAG_MAX, TITLE_MAX, URL_RULE } from "@/lib/config/limits";
import { VISIBILITY, type Visibility } from "@/lib/config/keys";
import { cleanName } from "@/lib/text/names";
import type { Fail } from "./types";

/** 검사 결과 — 틀렸으면 어느 칸인지. 글자 수 · 개수를 넘어서 틀렸으면 long(빈 칸 · 모양이 틀린 것과 따로 — D9 3장 12번) */
export type Check<T> = { ok: true; value: T } | { ok: false; field: string; long?: true };

/**
 * 틀린 칸들 → 문의 거절 답. 너무 길어서 틀린 칸은 `long`에도 적어요(가짜 문 · 서버 문이 같이 써요 — 백엔드 B6).
 * 화면은 `long`에 그 칸이 있으면 "○자까지예요", 없으면 "써 주세요"를 띄워요.
 */
export function invalidOf(...bad: ({ field: string; long?: true } | null | undefined | false)[]): Fail {
  const list = bad.filter((b): b is { field: string; long?: true } => !!b);
  const long = list.filter((b) => b.long).map((b) => b.field);
  return { ok: false, error: "invalid", fields: list.map((b) => b.field), ...(long.length ? { long } : {}) };
}

/** 검사 결과 여럿에서 틀린 것만 */
export const failsOf = (...checks: Check<unknown>[]) => checks.flatMap((c) => (c.ok ? [] : [c]));

const len = (s: string) => [...s].length; // 한글 · 그림 글자도 한 글자로 셈

export function checkTitle(raw: unknown): Check<string> {
  if (typeof raw !== "string") return { ok: false, field: "title" };
  const v = raw.trim();
  if (v.length === 0) return { ok: false, field: "title" };
  return len(v) <= TITLE_MAX ? { ok: true, value: v } : { ok: false, field: "title", long: true };
}

export function checkText(raw: unknown, max: number, field: string, required = false): Check<string> {
  if (raw === undefined && !required) return { ok: true, value: "" };
  if (typeof raw !== "string") return { ok: false, field };
  if (required && raw.trim().length === 0) return { ok: false, field };
  return len(raw) <= max ? { ok: true, value: raw } : { ok: false, field, long: true };
}

export const checkBody = (raw: unknown) => checkText(raw, BODY_MAX, "body");
export const checkComment = (raw: unknown) => checkText(raw, COMMENT_MAX, "body", true);

/** 손님 이름: 정리한 모양(X1-79 — 안 보이는 글자 · 방향 바꾸기 글자를 뺌)으로 GUEST_NAME_MAX */
export function checkGuestName(raw: unknown): Check<string> {
  if (typeof raw !== "string") return { ok: false, field: "guest_name" };
  const v = cleanName(raw);
  if (v.length === 0) return { ok: false, field: "guest_name" };
  return len(v) <= GUEST_NAME_MAX ? { ok: true, value: v } : { ok: false, field: "guest_name", long: true };
}

export function checkTags(raw: unknown): Check<string[]> {
  if (raw === undefined) return { ok: true, value: [] };
  if (!Array.isArray(raw)) return { ok: false, field: "tags" };
  const out: string[] = [];
  for (const t of raw) {
    if (typeof t !== "string") return { ok: false, field: "tags" };
    const v = t.trim().replace(/^#/, "");
    if (!v) continue;
    if (len(v) > TAG_MAX.length) return { ok: false, field: "tags", long: true };
    if (!out.includes(v)) out.push(v);
  }
  return out.length <= TAG_MAX.perPost ? { ok: true, value: out } : { ok: false, field: "tags", long: true };
}

export function checkVis(raw: unknown): Check<Visibility> {
  return typeof raw === "string" && (VISIBILITY as readonly string[]).includes(raw) ? { ok: true, value: raw as Visibility } : { ok: false, field: "vis" };
}

export function checkPostPassword(raw: unknown): Check<string> {
  return typeof raw === "string" && len(raw) >= POSTPW_MIN && len(raw) <= 64 ? { ok: true, value: raw } : { ok: false, field: "password" };
}

/** 바깥 링크: https만(URL_RULE) */
export function checkLink(raw: unknown): Check<string> {
  if (typeof raw !== "string") return { ok: false, field: "url" };
  try {
    const u = new URL(raw.trim());
    return u.protocol === URL_RULE.linkProtocol ? { ok: true, value: u.toString() } : { ok: false, field: "url" };
  } catch {
    return { ok: false, field: "url" };
  }
}

/** 로그인 뒤 "오려던 곳"은 같은 홈 안의 경로만(D4 15장 D · D7 A15) */
export function safeNext(raw: unknown): string {
  if (typeof raw !== "string") return "/";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return "/";
  try {
    const u = new URL(raw, "http://home.invalid");
    return u.origin === "http://home.invalid" ? `${u.pathname}${u.search}${u.hash}` : "/";
  } catch {
    return "/";
  }
}

/* ── 계정(F6 · D2 2-2) ─────────────────────────────────── */

/** 아이디: 소문자로 바꿔 받아요 · 영어 소문자 + 숫자 ID_LEN */
export function checkLoginId(raw: unknown): Check<string> {
  if (typeof raw !== "string") return { ok: false, field: "login_id" };
  const v = raw.trim().toLowerCase();
  return v.length >= ID_LEN.min && v.length <= ID_LEN.max && ID_LEN.pattern.test(v) ? { ok: true, value: v } : { ok: false, field: "login_id" };
}

/** 닉네임: 정리한 모양(X1-79)으로 NICK_LEN · 안 보이는 글자만으로 된 이름은 안 받아요 */
export function checkNickname(raw: unknown): Check<string> {
  if (typeof raw !== "string") return { ok: false, field: "nickname" };
  const v = cleanName(raw);
  return len(v) >= NICK_LEN.min && len(v) <= NICK_LEN.max ? { ok: true, value: v } : { ok: false, field: "nickname" };
}

/** 계정 비밀번호: PW_MIN 이상(글자 수는 그대로 셈 — 앞뒤 빈칸도 비밀번호의 일부) */
export function checkAccountPassword(raw: unknown, field = "password"): Check<string> {
  return typeof raw === "string" && len(raw) >= PW_MIN ? { ok: true, value: raw } : { ok: false, field };
}

export function checkJoinAnswer(raw: unknown): Check<string> {
  return checkText(raw ?? "", JOIN_ANS_MAX, "answer");
}

export function checkHomeName(raw: unknown): Check<string> {
  if (typeof raw !== "string") return { ok: false, field: "home_name" };
  const v = cleanName(raw);
  return v.length > 0 && len(v) <= HOME_NAME_MAX ? { ok: true, value: v } : { ok: false, field: "home_name" };
}
