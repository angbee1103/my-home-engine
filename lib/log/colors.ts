/**
 * 주사위 카드의 판정 색(F14 — 시안 9-3 "판정 색").
 * - 테마 색(theme): 테마의 포인트 색에서 **색상만 돌려** 네 색을 만들어요(섞어서 탁해지는 방식은 버림 — 00 문서 시안 1 고침).
 *   극단 = 포인트 그대로 · 어려움 = +38° · 보통 성공 = +150° · 대실패 = 같은 색을 어둡게.
 * - 구분 색(signal): 노랑 · 초록 · 파랑 · 빨강(밝은 바탕 / 어두운 바탕 따로 — 시안 값).
 * 실패는 늘 흐린 글씨 색(--mu)이라 여기서 안 만들어요.
 */

export type GradeColors = { ex: string; hd: string; ok: string; fb: string };

const SIGNAL_LIGHT: GradeColors = { ex: "#b07a10", hd: "#2f7d4d", ok: "#2f62a8", fb: "#b8322a" };
const SIGNAL_DARK: GradeColors = { ex: "#f0c35a", hd: "#6fd29a", ok: "#7fb1ff", fb: "#ff7a6b" };

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 밝기(0 ~ 1 · WCAG 상대 휘도) */
export function luminance(hex: string): number {
  const c = hexToRgb(hex);
  if (!c) return 1;
  const L = (v: number) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * L(c[0]) + 0.7152 * L(c[1]) + 0.0722 * L(c[2]);
}

function rgbToHsl([r, g, b]: [number, number, number]): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return `#${[f(0), f(8), f(4)].map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, "0")).join("")}`;
}

/** 판정 색 넷 — bg = 테마 바탕(어두운 바탕이면 밝게) */
export function gradeColors(mode: "theme" | "signal", accent: string, bg: string): GradeColors {
  const dark = luminance(bg) < 0.3;
  if (mode === "signal") return dark ? SIGNAL_DARK : SIGNAL_LIGHT;
  const rgb = hexToRgb(accent) ?? [196, 85, 63];
  const [h, s0, l0] = rgbToHsl(rgb);
  // 회색 포인트도 판정이 구분되게 채도를 조금 올려요 · 어두운 바탕이면 밝게
  const s = Math.max(0.45, s0);
  const l = dark ? Math.max(0.62, l0) : Math.min(0.46, Math.max(0.34, l0));
  return {
    ex: hslToHex(h, s, l),
    hd: hslToHex((h + 38) % 360, s, l),
    ok: hslToHex((h + 150) % 360, s, l),
    fb: hslToHex(h, s, Math.max(0.18, l - 0.14)),
  };
}
