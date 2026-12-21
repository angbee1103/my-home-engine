/**
 * 리플레이북 글꼴(F15) — 화면(미리보기 · 글자 재기)과 PDF가 **같은 글꼴 파일**을 써요.
 *
 * - 책 글꼴 다섯은 모두 이 홈이 직접 내려주는 파일(@fontsource · OFL)이에요 — 구글 서버에 묻지 않아요.
 *   한국어 글꼴은 글자 범위마다 나뉜 파일이라, 화면에 걸린 @font-face 규칙(글자 범위 · 파일 주소)을 읽어서
 *   PDF에도 쓰인 글자의 파일만 넣어요(woff 파일을 풀어 넣음 — pdf.ts).
 * - 내가 올린 글꼴은 이 기기 안에서만 써요(FontFace로 화면에 걸고, PDF에는 그 파일을 그대로).
 * - 글꼴에 없는 글자는 본고딕에서 찾고, 거기에도 없으면 책에서 빼요(content.ts — 화면과 PDF가 같은 글자만 그리게).
 */

import type { BookFont } from "./settings";
import type { Fam, Measure } from "./types";

/** 책 글꼴 → 화면 글꼴 이름 */
export const BOOK_FAMILY: Record<Exclude<BookFont, "custom">, string> = {
  "gowun-batang": "Gowun Batang",
  "noto-serif-kr": "Noto Serif KR",
  "nanum-myeongjo": "Nanum Myeongjo",
  "gowun-dodum": "Gowun Dodum",
  "noto-sans-kr": "Noto Sans KR",
};
export const SANS_FAMILY = "Noto Sans KR";
/** 올린 글꼴을 화면에 걸 때의 이름(사용자가 쓴 이름은 CSS에 안 들어가요) */
export const CUSTOM_FAMILY = "Book Upload";

export type Range = [number, number];
export type FaceRule = { family: string; weight: number; ranges: Range[]; woff: string | null; woff2: string | null };

/** "U+AC00-D7A3, U+0041" → 범위들 · 범위가 없으면 전부 */
export function parseRanges(css: string): Range[] {
  const out: Range[] = [];
  for (const m of css.matchAll(/U\+([0-9A-Fa-f?]+)(?:-([0-9A-Fa-f]+))?/g)) {
    const a = m[1]!;
    if (a.includes("?")) out.push([parseInt(a.replace(/\?/g, "0"), 16), parseInt(a.replace(/\?/g, "F"), 16)]);
    else out.push([parseInt(a, 16), parseInt(m[2] ?? a, 16)]);
  }
  return out.length ? out : [[0, 0x10ffff]];
}

export const inRanges = (rs: Range[], cp: number) => rs.some(([a, b]) => cp >= a && cp <= b);

const unquote = (s: string) => s.trim().replace(/^["']|["']$/g, "");

/** 화면에 걸린 @font-face 규칙 가운데 그 글꼴의 것(같은 홈의 스타일 파일만 읽혀요) */
export function faceRules(family: string): FaceRule[] {
  if (typeof document === "undefined") return [];
  const out: FaceRule[] = [];
  const walk = (rules: CSSRuleList, base: string) => {
    for (const r of Array.from(rules)) {
      if (typeof CSSFontFaceRule !== "undefined" && r instanceof CSSFontFaceRule) {
        if (unquote(r.style.getPropertyValue("font-family")) !== family) continue;
        const src = r.style.getPropertyValue("src");
        const url = (fmt: string) => {
          const m = new RegExp(`url\\(["']?([^"')]+)["']?\\)\\s*format\\(["']?${fmt}["']?\\)`).exec(src);
          if (!m) return null;
          try {
            return new URL(m[1]!, base).href; // 스타일 파일 기준 주소를 쪽 주소로
          } catch {
            return null;
          }
        };
        const w = parseInt(r.style.getPropertyValue("font-weight") || "400", 10) || 400;
        out.push({ family, weight: w, ranges: parseRanges(r.style.getPropertyValue("unicode-range")), woff: url("woff"), woff2: url("woff2") });
      } else if ("cssRules" in r && (r as CSSGroupingRule).cssRules) walk((r as CSSGroupingRule).cssRules, base);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      walk(sheet.cssRules, sheet.href ?? location.href);
    } catch {
      /* 다른 곳의 스타일 파일 — 읽지 않아요 */
    }
  }
  return out;
}

/** 굵기에 맞는 규칙들(없으면 가장 가까운 굵기 — 고운돋움은 400 하나뿐) */
export function rulesFor(rules: FaceRule[], bold: boolean): FaceRule[] {
  const want = bold ? 700 : 400;
  const weights = [...new Set(rules.map((r) => r.weight))];
  if (!weights.length) return [];
  const w = weights.includes(want) ? want : weights.sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0]!;
  return rules.filter((r) => r.weight === w);
}

/** 그 글꼴로 그릴 수 있는 글자인가(보통 굵기 기준) */
export function coverageOf(rules: FaceRule[]): (cp: number) => boolean {
  const rs = rulesFor(rules, false).flatMap((r) => r.ranges);
  return (cp) => inRanges(rs, cp);
}

/** 책 글꼴의 화면 글꼴 이름들(본고딕을 뒤에 — 없는 글자를 거기서 찾게) */
export function cssStack(font: BookFont): { body: string; sans: string } {
  const main = font === "custom" ? CUSTOM_FAMILY : BOOK_FAMILY[font];
  return { body: `"${main}", "${SANS_FAMILY}"`, sans: `"${SANS_FAMILY}"` };
}

/** 쓰는 글자들의 파일을 미리 받아 둬요(재기 전에 — 늦게 오면 다른 글꼴로 잰 너비가 남아요) */
export async function loadFonts(font: BookFont, text: string): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const chars = [...new Set(text)].join("") || "가";
  const fams = [font === "custom" ? CUSTOM_FAMILY : BOOK_FAMILY[font], SANS_FAMILY];
  await Promise.all(fams.flatMap((f) => [400, 700].map((w) => document.fonts.load(`${w} 16px "${f}"`, chars).catch(() => []))));
}

/** 캔버스로 글자 너비 재기(em) — 같은 글과 글꼴은 한 번만 재요 */
export function canvasMeasure(font: BookFont): Measure {
  const stack = cssStack(font);
  const cache = new Map<string, number>();
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = document.createElement("canvas").getContext("2d");
  } catch {
    ctx = null;
  }
  return (text: string, fam: Fam, bold: boolean) => {
    const key = `${fam}${bold ? "b" : "n"}${text}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    let w: number;
    if (ctx) {
      ctx.font = `${bold ? 700 : 400} 100px ${stack[fam]}`;
      w = ctx.measureText(text).width / 100;
    } else w = [...text].reduce((a, ch) => a + (/[ᄀ-￿]/.test(ch) ? 1 : 0.55), 0);
    cache.set(key, w);
    return w;
  };
}

/* ── 올린 글꼴 ────────────────────────────────────────── */

export type CustomFont = { name: string; bytes: Uint8Array; has: (cp: number) => boolean };

const sig = (b: Uint8Array) => String.fromCharCode(b[0] ?? 0, b[1] ?? 0, b[2] ?? 0, b[3] ?? 0);
/** 파일 앞부분으로 글꼴 모양을 봐요(이름표 · 확장자는 안 믿어요) — woff2는 PDF에 못 넣어서 받지 않아요 */
export function fontKind(b: Uint8Array): "ttf" | "otf" | "woff" | null {
  const s = sig(b);
  if (s === "\u0000\u0001\u0000\u0000" || s === "true") return "ttf";
  if (s === "OTTO") return "otf";
  if (s === "wOFF") return "woff";
  return null;
}
