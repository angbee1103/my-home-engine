/**
 * 테마 입히기의 셈(F5) — 테마 한 벌 → 화면 전체가 따르는 CSS 변수.
 *
 * - 테마 색은 넷뿐이에요(바탕 · 면 · 글씨 · 포인트 — D1 4-6). 그 밖의 색은 넷에서 섞거나 정해요(새 색을 고르게 하지 않음).
 * - 포인트 위의 글자 · 경고 색은 사람이 고르는 색이 아니라 밝기로 정해요(시안 13-1 · 12-1의 규칙 · app/globals.css).
 * - 글꼴: 기본 글꼴 넷(sans · serif · hand · dot)은 엔진에 들어 있는 글꼴이에요(app/fonts.css · CREDITS.md).
 *   구글 폰트 이름 · 올린 글꼴 파일도 고를 수 있어요(F20 제어판 › 색 · 글꼴) — 글꼴은 ThemeProvider가 불러요(useFontFaces).
 *   CSS에는 엔진이 만든 값만 들어가요(구글 이름은 영어 글자 · 숫자 · 빈칸만 · 올린 글꼴은 파일 번호로 만든 안쪽 이름 — X1-78).
 * 값은 테마 표에서 왔더라도 한 번 더 걸러요(색 코드 · 정해진 열쇠만 — 직접 쓰는 CSS 칸은 없어요: CLAUDE.md 1장).
 */

import { BASE_FONTS, SHADOWS, type BaseFont, type Shadow } from "@/lib/config/keys";
import type { ThemeFont, ThemeRow } from "@/lib/data/types";

const HEX = /^#[0-9a-fA-F]{6}$/;

/** 글꼴 열쇠 → CSS 변수(app/globals.css에 실제 글꼴이 있어요) */
export const BASE_FONT_VAR: Record<BaseFont, string> = {
  sans: "var(--font-sans)",
  serif: "var(--font-serif)",
  hand: "var(--font-hand)",
  dot: "var(--font-dot)",
};

/** 처음 모습(테마를 아직 못 받았을 때) — app/globals.css의 :root 값과 같아요 */
export const FALLBACK_COLORS = { bg: "#ebe6dd", sf: "#fffdf8", tx: "#1d1b18", ac: "#c4553f" } as const;

export function safeHex(v: unknown, fallback: string): string {
  return typeof v === "string" && HEX.test(v) ? v.toLowerCase() : fallback;
}

/** 상대 밝기(0 ~ 1 · WCAG 셈) */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** 포인트 위의 글자: 흰색과 검정 가운데 대비가 큰 쪽 */
export function onAccent(ac: string): string {
  return contrast(ac, "#ffffff") >= contrast(ac, "#111111") ? "#ffffff" : "#111111";
}

/** 바탕이 어두운가(경고 색 · 색 모드를 고를 때) */
export function isDark(bg: string): boolean {
  return luminance(bg) < 0.2;
}

/** 경고 색(되돌릴 수 없는 일 · 고칠 곳): 바탕이 밝으면 #b3261e, 어두우면 #ff8a7a */
export function warnColor(bg: string): string {
  return isDark(bg) ? "#ff8a7a" : "#b3261e";
}

/** 올린 글꼴의 안쪽 글꼴 이름(파일 번호에서 만든 글자 — 사람이 쓴 글자가 CSS에 들어가지 않게 · lib/media/fonts.ts도 이것을 써요) */
export const fileFamily = (fileId: string) => `pf-${fileId.replace(/[^A-Za-z0-9-]/g, "")}`;

const GOOGLE_NAME = /^[A-Za-z0-9 ]{1,60}$/;

/** 테마 글꼴 → CSS font-family 값(기본 넷 · 구글 폰트 · 올린 글꼴 — 모르는 값은 처음 글꼴) */
export function fontValue(f: ThemeFont | undefined, fallback: BaseFont): string {
  if (typeof f === "string") return (BASE_FONTS as readonly string[]).includes(f) ? BASE_FONT_VAR[f] : BASE_FONT_VAR[fallback];
  if (f && typeof f === "object") {
    if ("google" in f && typeof f.google === "string" && GOOGLE_NAME.test(f.google.trim())) return `'${f.google.trim()}', ${BASE_FONT_VAR[fallback]}`;
    if ("file" in f && typeof f.file === "string" && f.file) return `'${fileFamily(f.file)}', ${BASE_FONT_VAR[fallback]}`;
  }
  return BASE_FONT_VAR[fallback];
}

export function shadowPx(s: Shadow | undefined): string {
  return `${(SHADOWS as readonly string[]).includes(s ?? "") ? s : "4"}px`;
}

/** 테마 한 벌 → html에 거는 CSS 변수 */
export function themeVars(t: Pick<ThemeRow, "colors" | "font" | "shadow"> | null): Record<string, string> {
  const c = t?.colors ?? FALLBACK_COLORS;
  const bg = safeHex(c.bg, FALLBACK_COLORS.bg);
  const sf = safeHex(c.sf, FALLBACK_COLORS.sf);
  const tx = safeHex(c.tx, FALLBACK_COLORS.tx);
  const ac = safeHex(c.ac, FALLBACK_COLORS.ac);
  return {
    "--c-bg": bg,
    "--c-sf": sf,
    "--c-tx": tx,
    "--c-ac": ac,
    "--c-on-ac": onAccent(ac),
    "--c-warn": warnColor(bg),
    "--shadow-step": shadowPx(t?.shadow),
    "--font-body": fontValue(t?.font.body, "sans"),
    "--font-title": fontValue(t?.font.title, "serif"),
  };
}

/** 색 모드(브라우저의 입력칸 · 스크롤 막대 색) */
export function colorScheme(t: Pick<ThemeRow, "colors"> | null): "light" | "dark" {
  return isDark(safeHex(t?.colors.bg, FALLBACK_COLORS.bg)) ? "dark" : "light";
}
