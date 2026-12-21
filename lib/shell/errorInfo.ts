/**
 * 오류 정보 복사(D8 7-4) — 홈 주인에게 보내거나 문의할 때 붙여 넣는 글.
 *
 * 넣는 것: 엔진 버전 · 때 · 어느 종류의 화면이었나(번호를 뺀 틀) · 오류의 종류 이름 · 브라우저 종류.
 * **안 넣는 것**: 키 · 비밀번호 · 아이디 · 닉네임 · 홈 주소 · 글 번호 · 제목 · 내용 · 오류 글(message — 내용이 섞일 수 있어서) ·
 * 주소의 ?뒤(검색어) · 로그인 정보 · 접속한 곳.
 */

import { ENGINE_NAME, ENGINE_VERSION } from "@/lib/config/keys";

/** 첫 마디 뒤에 와도 번호가 아닌 낱말(주소 표 — lib/routes.ts) */
const WORDS = new Set(["write", "edit", "me", "wait"]);
const TOP = new Set(["b", "admin", "login", "join", "reset", "dev"]);

/** "/b/b-diary/p-1/edit?x=1" → "/b/[번호]/[번호]/edit" · 모르는 첫 마디 → "/[주소]" */
export function routePattern(pathname: string): string {
  const path = pathname.split(/[?#]/)[0] ?? "/";
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 0) return "/";
  const [top, ...rest] = parts;
  if (!top || !TOP.has(top)) return "/[주소]";
  return "/" + [top, ...rest.map((p) => (WORDS.has(p) ? p : "[번호]"))].join("/");
}

/** 브라우저 종류만(판 번호 · 기기 이름은 빼요) */
export function browserKind(ua: string): string {
  const mobile = /Mobi|Android|iPhone|iPad/i.test(ua) ? "모바일" : "PC";
  const name = /SamsungBrowser/i.test(ua)
    ? "삼성 인터넷"
    : /Edg\//i.test(ua)
      ? "Edge"
      : /Firefox|FxiOS/i.test(ua)
        ? "Firefox"
        : /Chrome|CriOS/i.test(ua)
          ? "Chrome"
          : /Safari/i.test(ua)
            ? "Safari"
            : "기타";
  return `${name} · ${mobile}`;
}

/** 오류의 종류 이름 — 영어 글자 · 숫자로 된 이름만(아니면 "Error") */
export function errorKind(e: unknown): string {
  const name = e instanceof Error ? e.name : typeof e;
  return /^[A-Za-z][A-Za-z0-9]{0,40}$/.test(name) ? name : "Error";
}

export function errorInfoText(input: { error: unknown; pathname: string; ua: string; now?: Date; digest?: string }): string {
  const when = (input.now ?? new Date()).toISOString().replace(/\.\d+Z$/, "Z");
  const lines = [
    `엔진: ${ENGINE_NAME} ${ENGINE_VERSION}`,
    `때: ${when}`,
    `화면: ${routePattern(input.pathname)}`,
    `오류: ${errorKind(input.error)}`,
    `브라우저: ${browserKind(input.ua)}`,
  ];
  // 서버가 붙여 주는 오류 번호(내용 없는 짧은 표시)만 — 영어 · 숫자일 때만
  if (input.digest && /^[A-Za-z0-9]{1,40}$/.test(input.digest)) lines.push(`오류 번호: ${input.digest}`);
  return lines.join("\n");
}
