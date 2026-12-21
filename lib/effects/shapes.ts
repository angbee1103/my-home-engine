/**
 * 화면 효과 · 커서 이펙트가 그리는 모양(F19 ② · 시안 8-23 · 8-25의 그림 값 그대로 — 그린 선 그림 · 이모지 없음).
 *
 * - PATHS: 입자 모양(Canvas Path2D로 그려요 · 20 × 20 판 — 도트 하트만 9 × 8).
 * - cursorSvg: 커서 모양(기본 화살표 · 테마 색 화살표 · 동그라미 · 십자 · 손가락) — 테마 색을 넣은 SVG 글자.
 *   색은 #rrggbb만 들어와요(테마 색은 문이 이미 검사 · 그래도 여기서 한 번 더 걸러요 — SVG 글자에 다른 글자가 끼지 않게).
 * - CURSOR_HOT: 커서의 누르는 점(그림 폭 · 높이에 대한 비율 — 시안 값).
 */

import type { CursorShape } from "@/lib/config/keys";

export const PATHS = {
  star5: "M10 1.2l2.6 5.6 6.1.7-4.5 4.2 1.2 6L10 14.8l-5.4 2.9 1.2-6L1.3 7.5l6.1-.7z",
  star6: "M10 1l2.6 4.5H18l-2.7 4.5 2.7 4.5h-5.4L10 19l-2.6-4.5H2l2.7-4.5L2 5.5h5.4z",
  star4: "M10 0C10.8 6.5 13.5 9.2 20 10 13.5 10.8 10.8 13.5 10 20 9.2 13.5 6.5 10.8 0 10 6.5 9.2 9.2 6.5 10 0z",
  heart: "M10 18S1.9 12.9 1.9 7.3A4.2 4.2 0 0 1 10 5.4a4.2 4.2 0 0 1 8.1 1.9C18.1 12.9 10 18 10 18z",
  heartdot: "M1 0h2v1H1zM6 0h2v1H6zM0 1h4v1H0zM5 1h4v1H5zM0 2h9v2H0zM1 4h7v1H1zM2 5h5v1H2zM3 6h3v1H3zM4 7h1v1H4z",
  petal: "M10 1C15 5 16 12 10 19 4 12 5 5 10 1z",
  ginkgo: "M10 11.8C5 11.8 .8 8.6 .8 3.8 3.4 2 6.6 1.6 9.2 3.4L10 6.2l.8-2.8C13.4 1.6 16.6 2 19.2 3.8 19.2 8.6 15 11.8 10 11.8zM9.4 11.2h1.2V19.5H9.4z",
  maple:
    "M10 1.5l1.4 3.9 2.4-1.3-.5 3.9 3.8-1.2-1.3 2.8 3.2 1-3.4 2 .9 2.5-3.9-.8-1.5 2.4-.7-1.2v4.8h-.8V15l-.7 1.2-1.5-2.4-3.9.8.9-2.5-3.4-2 3.2-1-1.3-2.8 3.8 1.2-.5-3.9 2.4 1.3z",
  paw: "M10 18.5a5 4.2 0 1 0 0-8.4 5 4.2 0 1 0 0 8.4zM4 10.6a2 2.6 0 1 0 0-5.2 2 2.6 0 1 0 0 5.2zM8 7.2a2 2.6 0 1 0 0-5.2 2 2.6 0 1 0 0 5.2zM12 7.2a2 2.6 0 1 0 0-5.2 2 2.6 0 1 0 0 5.2zM16 10.6a2 2.6 0 1 0 0-5.2 2 2.6 0 1 0 0 5.2z",
  snowflake: "M10 1v18M2.2 5.5l15.6 9M2.2 14.5l15.6-9M7.6 2.6L10 5l2.4-2.4M7.6 17.4L10 15l2.4 2.4",
} as const;

export type PathKey = keyof typeof PATHS;

/** 선으로만 그리는 모양 */
export const STROKE_SHAPES = new Set<string>(["heartline", "snowflake"]);

const HEX = /^#[0-9a-fA-F]{6}$/;
const safe = (c: string, d: string) => (HEX.test(c) ? c : d);

export function hexRgb(h: string): [number, number, number] {
  const n = safe(h, "#000000").slice(1);
  return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16)) as [number, number, number];
}

/** 두 색 사이의 색 하나(t = 0 ~ 1) — "#rrggbb" */
export function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexRgb(a);
  const [r2, g2, b2] = hexRgb(b);
  const ch = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, "0");
  return `#${ch(r1, r2)}${ch(g1, g2)}${ch(b1, b2)}`;
}

/** 밝기(0 ~ 255 — 시안의 셈) */
export const brightness = (h: string) => {
  const [r, g, b] = hexRgb(h);
  return r * 0.3 + g * 0.59 + b * 0.11;
};

/** 색의 색상각(0 ~ 359°) — CRT "테마 색"을 셀 때 */
export function hueOf(h: string): number {
  const [r0, g0, b0] = hexRgb(h);
  const r = r0 / 255;
  const g = g0 / 255;
  const b = b0 / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  if (!d) return 0;
  const x = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.round(x * 60 + 360) % 360;
}

/** 커서 모양 SVG 글자(내 그림은 여기 없음 — 그림 주소로 그려요) */
export function cursorSvg(shape: Exclude<CursorShape, "mine">, colors: { ac: string; tx: string; sf: string }): string {
  const ac = safe(colors.ac, "#c4553f");
  const tx = safe(colors.tx, "#111111");
  const sf = safe(colors.sf, "#ffffff");
  const S: Record<Exclude<CursorShape, "mine">, string> = {
    tak: `<path d="M3 2l17 9.5-7.4 1.6L9.4 20z" fill="${ac}" stroke="${tx}" stroke-width="1.6" stroke-linejoin="round"/>`,
    ring: `<circle cx="12" cy="12" r="9" fill="none" stroke="${ac}" stroke-width="2"/><circle cx="12" cy="12" r="2" fill="${tx}"/>`,
    cross: `<path d="M12 2v20M2 12h20" stroke="${tx}" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="${ac}"/>`,
    hand: `<path d="M8 11V4.5a1.5 1.5 0 0 1 3 0V10V8.5a1.5 1.5 0 0 1 3 0V10v-.5a1.5 1.5 0 0 1 3 0v1a1.5 1.5 0 0 1 3 0V15c0 4-2.5 7-6.5 7S7 20 5 16.5L3.4 13.6a1.5 1.5 0 0 1 2.6-1.5L8 15z" fill="${sf}" stroke="${tx}" stroke-width="1.5" stroke-linejoin="round"/>`,
    sys: `<path d="M4 2v17l4.5-4.2 3 6.7 2.8-1.2-3-6.6H17z" fill="#fff" stroke="#000" stroke-width="1.3" stroke-linejoin="round"/>`,
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${S[shape]}</svg>`;
}

export const svgUrl = (svg: string) => `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;

/** 누르는 점(그림에 대한 비율 — 시안 값) */
export const CURSOR_HOT: Record<CursorShape, [number, number]> = {
  sys: [0.17, 0.09],
  tak: [0.13, 0.09],
  hand: [0.4, 0.13],
  ring: [0.5, 0.5],
  cross: [0.5, 0.5],
  /** 쓰지 않아요 — 내 그림의 누르는 점은 설정 칸(mine_hot · mineHotOf)에서 와요(B10 뒤 커서 고침) */
  mine: [0, 0],
};

/** 따라다니는 효과 · 누를 때 효과의 모양(커서 열쇠 → 그리는 모양) */
export const TRAIL_SHAPE: Record<string, string> = {
  star6: "star6",
  star4: "star4",
  heart: "heart",
  heartdot: "heartdot",
  heartline: "heartline",
  line: "dot",
  bubble: "bubble",
  snow: "snowflake",
  petal: "petal",
  paw: "paw",
  mine: "mine",
};
