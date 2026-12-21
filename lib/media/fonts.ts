/**
 * 글에 고르는 글꼴 하나(페어 — D4 4-4 [글꼴] · D5 7-5 "틀마다 따로 저장하는 글꼴" · 시안 5-15 글꼴 창).
 *
 * 고를 수 있는 것은 세 가지예요.
 * - `{ base }` = 기본 글꼴 넷(이 홈이 직접 내려줘요 — F5)
 * - `{ google }` = 구글 폰트 이름. **글자(영어) · 숫자 · 빈칸만** 받아요(X1-78 — 직접 쓰는 CSS 칸을 없앤 뜻이 지켜지게).
 *   꾸밈에는 값으로만 넣어요(따옴표 안 이름 한 개 · 주소는 엔진이 만들어요). 보는 사람의 브라우저가 구글에서 받아 와요(확정 2026-12-02).
 * - `{ file, name }` = 올린 글꼴 파일(FONT_TYPES · UPLOAD_MAX.fontBytes). 글꼴 이름은 엔진이 붙인 안쪽 이름이라 글자를 그대로 쓰지 않아요.
 * null = 테마 글꼴(테마 기본).
 */

import { BASE_FONTS, type BaseFont } from "@/lib/config/keys";
import { PAIR_LIMITS } from "@/lib/config/limits";
import { BASE_FONT_VAR, fileFamily } from "@/lib/shell/theme";

export type FontPick = { base: BaseFont } | { google: string } | { file: string; name: string };

/** 구글 폰트 이름 — 영어 글자 · 숫자 · 빈칸만(X1-78) · 앞뒤 빈칸 · 겹친 빈칸은 하나로 */
const GOOGLE = /^[A-Za-z0-9 ]+$/;
const FILE_ID = /^[\p{L}\p{N}._:-]{1,80}$/u;

export function cleanGoogleName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.replace(/\s+/g, " ").trim();
  if (!t || t.length > PAIR_LIMITS.fontName || !GOOGLE.test(t)) return null;
  return t;
}

/** 올린 글꼴의 보일 이름 — 파일 이름에서 확장자를 빼고 글자 · 숫자 · 빈칸 · - _ 만(화면 글로만 써요) */
export function fontFileLabel(raw: unknown): string {
  const s = typeof raw === "string" ? raw.replace(/\.(woff2|ttf)$/i, "") : "";
  const t = s.replace(/[^\p{L}\p{N} _-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, PAIR_LIMITS.fontName);
  return t || "올린 글꼴";
}

/** 값 읽기(모르는 모양은 null = 테마 글꼴) */
export function toFontPick(raw: unknown): FontPick | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.base === "string" && (BASE_FONTS as readonly string[]).includes(o.base)) return { base: o.base as BaseFont };
  if (o.google !== undefined) {
    const g = cleanGoogleName(o.google);
    return g ? { google: g } : null;
  }
  if (typeof o.file === "string" && FILE_ID.test(o.file)) return { file: o.file, name: fontFileLabel(o.name) };
  return null;
}

/** 값이 틀렸나(문이 올리기 · 고치기에서 거절 — 읽기는 null로 고쳐 읽음) */
export function badFontPick(raw: unknown): boolean {
  return raw !== null && raw !== undefined && toFontPick(raw) === null;
}

export const sameFont = (a: FontPick | null | undefined, b: FontPick | null | undefined) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** 올린 글꼴의 안쪽 글꼴 이름(파일 번호에서 만든 글자 — 사람이 쓴 글자가 CSS에 들어가지 않게 · 셈은 lib/shell/theme.ts) */
export { fileFamily };

/** 테마 글꼴(ThemeFont) ↔ 고른 글꼴(FontPick) — 제어판 › 색 · 글꼴(F20)과 테마 입히기가 써요 */
export function themeFontPick(f: unknown): FontPick | null {
  if (typeof f === "string") return (BASE_FONTS as readonly string[]).includes(f) ? { base: f as BaseFont } : null;
  if (f && typeof f === "object" && "file" in f) return toFontPick({ file: (f as { file: unknown }).file, name: (f as { name?: unknown }).name });
  return toFontPick(f);
}
export function pickToThemeFont(p: FontPick): string | { google: string } | { file: string; name: string } {
  if ("base" in p) return p.base;
  if ("google" in p) return { google: p.google };
  return { file: p.file, name: p.name };
}

/** CSS의 font-family 값(null = 넘긴 처음 값) */
export function fontCss(pick: FontPick | null | undefined, fallback = "inherit"): string {
  if (!pick) return fallback;
  if ("base" in pick) return BASE_FONT_VAR[pick.base];
  if ("google" in pick) return `'${pick.google}', var(--font-sans)`;
  return `'${fileFamily(pick.file)}', var(--font-sans)`;
}

/** 구글 폰트를 받는 주소(이름은 cleanGoogleName을 지난 값만 — 엔진이 주소를 만들어요) */
export function googleCssUrl(name: string): string | null {
  const g = cleanGoogleName(name);
  return g ? `https://fonts.googleapis.com/css2?family=${encodeURIComponent(g).replace(/%20/g, "+")}&display=swap` : null;
}

/**
 * 시안 5-15의 글꼴 목록(테마 기본 다음 여덟) — 고딕 · 명조 · 손글씨는 이 홈의 기본 글꼴과 같은 글꼴이라 기본 글꼴로 써요
 * (구글에 묻지 않음). 나머지 다섯은 구글 폰트.
 */
export const FONT_PRESETS: { pick: FontPick; name: string; sub: string }[] = [
  { pick: { base: "sans" }, name: "Noto Sans KR", sub: "본고딕" },
  { pick: { google: "Hahmlet" }, name: "Hahmlet", sub: "함렛" },
  { pick: { google: "Black Han Sans" }, name: "Black Han Sans", sub: "검은고딕" },
  { pick: { google: "Do Hyeon" }, name: "Do Hyeon", sub: "도현" },
  { pick: { google: "Jua" }, name: "Jua", sub: "주아" },
  { pick: { base: "serif" }, name: "Gowun Batang", sub: "고운바탕" },
  { pick: { google: "Nanum Myeongjo" }, name: "Nanum Myeongjo", sub: "나눔명조" },
  { pick: { base: "hand" }, name: "Gaegu", sub: "개구" },
];

/** 고른 글꼴의 보일 이름 */
export function fontLabel(pick: FontPick | null | undefined): string {
  if (!pick) return "테마 기본";
  const preset = FONT_PRESETS.find((p) => sameFont(p.pick, pick));
  if (preset) return preset.sub;
  if ("base" in pick) return { sans: "고딕", serif: "명조", hand: "손글씨", dot: "도트" }[pick.base];
  if ("google" in pick) return pick.google;
  return pick.name;
}
