/**
 * 리플레이북 표지(F15 · 시안 9-7 [3 장 · 표지]).
 *
 * - 펼침면(뒤 · 책등 · 앞 한 장 — 책등 = 쪽 수 ÷ 2 × 종이 두께) / 낱장(앞 · 뒤 따로) / 내지에 합치기(앞 · 뒤 낱장이 내지 맨 앞 · 맨 뒤).
 * - 사진 조각 넷: 앞표지 · 뒷표지 · 책등 · 펼침 전체(펼침면일 때만 책등 · 펼침 전체). 펼침 전체 위에 앞 · 뒤 · 책등 사진을 올리면 그 부분만 덮어요.
 * - 놓는 방식: 앞표지 칸 안에 / 위쪽 크게 / 가득 · 뒷표지 칸 안에 / 가득(바코드 자리는 아래에 남겨요) · 책등 · 펼침은 가득.
 * - 가득이면 글자 흰 / 검정 + 덮는 정도 · 흑백이면 사진 · 바탕색도 흑백(같은 밝기의 회색).
 * 좌표는 재단선 기준 mm — 펼침면은 뒷표지 왼쪽 끝이 0 · 재단 여백(bleed)만큼 바깥으로 나가요.
 */

import { BOOK_COVER } from "@/lib/config/limits";
import { baseline, PT, wrapper } from "./layout";
import type { CoverState, PieceKey } from "./settings";
import type { Measure, Op } from "./types";

export type CoverGeo = { W: number; H: number; spine: number; bleed: number; bw: boolean; accent: string; tsz: number; pos: "top" | "mid" | "low" };

const POS_TOP = { top: 0.1, mid: 0.36, low: 0.58 } as const;

/** 시안의 밝기 셈(글자색을 바탕에 맞춰 고를 때) */
export function lum(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0.5;
  const n = parseInt(m[1]!, 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
export const grayOf = (hex: string) => `#${Math.round(lum(hex) * 255).toString(16).padStart(2, "0").repeat(3)}`;
export const coverBg = (cover: CoverState, g: Pick<CoverGeo, "accent" | "bw">) => {
  const c = cover.bg ?? g.accent;
  return g.bw ? grayOf(c) : c;
};
export const coverFg = (bg: string) => (lum(bg) > 0.6 ? "#1d1b18" : "#ffffff");
const txColor = (tx: "white" | "dark") => (tx === "dark" ? "#1d1b18" : "#ffffff");

/** 조각마다 사진이 놓일 칸(mm — 점검표의 dpi 셈도 이 칸을 써요) */
export function pieceBox(k: PieceKey, cover: CoverState, g: CoverGeo, x0: number, spread: boolean): { x: number; y: number; w: number; h: number } {
  const { W, H, bleed: b, spine } = g;
  const p = cover.pieces[k];
  const outL = spread ? 0 : b; // 펼침면 안쪽(책등 쪽)에는 재단 여백이 없어요
  if (k === "f") {
    if (p.place === "box") return { x: x0 + 14, y: H - 14 - H * 0.5, w: W - 28, h: H * 0.5 };
    if (p.place === "top") return { x: x0 - outL, y: -b, w: W + b + outL, h: (H + 2 * b) * 0.6 };
    return { x: x0 - outL, y: -b, w: W + b + outL, h: H + 2 * b };
  }
  if (k === "b") {
    if (p.place === "box") return { x: x0 + 14, y: 14, w: W - 28, h: H * 0.4 };
    return { x: x0 - b, y: -b, w: W + b + (spread ? 0 : b), h: H + 2 * b };
  }
  if (k === "s") return { x: W, y: -b, w: spine, h: H + 2 * b };
  return { x: -b, y: -b, w: 2 * W + spine + 2 * b, h: H + 2 * b };
}

function imageWithDim(k: PieceKey, cover: CoverState, g: CoverGeo, box: { x: number; y: number; w: number; h: number }, full: boolean): Op[] {
  const p = cover.pieces[k];
  if (!p.img) return [];
  const ops: Op[] = [{ t: "image", key: k, ...box, zoom: p.zoom, px: p.x, py: p.y, gray: g.bw }];
  if (full && p.dim > 0) ops.push({ t: "rect", ...box, fill: p.tx === "dark" ? "#ffffff" : "#000000", fillOpacity: p.dim / 100 });
  if (!full) ops.push({ t: "rect", ...box, stroke: "#ffffff", strokeOpacity: 0.4, sw: 0.25 });
  return ops;
}

function frontText(cover: CoverState, g: CoverGeo, x0: number, measure: Measure, color: string, top: number, height: number): Op[] {
  const W = wrapper(measure);
  const fs = BOOK_COVER.basePt * PT;
  const ts = fs * 2.1 * (g.tsz / 100);
  const tl = W.wrap(cover.title || " ", g.W - 16, ts, "body", true);
  const sl = cover.sub.trim() ? W.wrap(cover.sub, g.W - 16, fs, "body") : [];
  const al = cover.author.trim() ? W.wrap(cover.author, g.W - 16, 0.8 * fs, "body") : [];
  const total = tl.length * ts * 1.3 + (sl.length ? 0.8 * fs + sl.length * fs * 1.5 : 0) + (al.length ? 0.5 * 0.8 * fs + al.length * 0.8 * fs * 1.5 : 0);
  let y = top + Math.max(0, (height - total) / 2);
  const cx = x0 + g.W / 2;
  const ops: Op[] = [];
  for (const t of tl) {
    ops.push({ t: "text", x: cx, y: baseline(y, ts * 1.3, ts), s: t, size: ts, fam: "body", bold: true, color, anchor: "middle" });
    y += ts * 1.3;
  }
  if (sl.length) y += 0.8 * fs;
  for (const t of sl) {
    ops.push({ t: "text", x: cx, y: baseline(y, fs * 1.5, fs), s: t, size: fs, fam: "body", color, anchor: "middle", opacity: 0.85 });
    y += fs * 1.5;
  }
  if (al.length) y += 0.4 * fs;
  for (const t of al) {
    ops.push({ t: "text", x: cx, y: baseline(y, 0.8 * fs * 1.5, 0.8 * fs), s: t, size: 0.8 * fs, fam: "body", color, anchor: "middle", opacity: 0.8 });
    y += 0.8 * fs * 1.5;
  }
  return ops;
}

/** 앞표지 한 면(x0 = 앞표지 왼쪽 끝) */
function frontOps(cover: CoverState, g: CoverGeo, x0: number, measure: Measure, spread: boolean, wrapShown: boolean): Op[] {
  const p = cover.pieces.f;
  const bg = coverBg(cover, g);
  const ops: Op[] = [];
  const box = pieceBox("f", cover, g, x0, spread);
  ops.push(...imageWithDim("f", cover, g, box, p.place === "full"));
  let color = coverFg(bg);
  let top = 22;
  let height = g.H * 0.36;
  const H2 = g.H + 2 * g.bleed;
  if (p.img && p.place === "full") {
    color = txColor(p.tx);
    top = -g.bleed + H2 * POS_TOP[g.pos];
    height = H2 * 0.34;
  } else if (p.img && p.place === "top") {
    top = box.y + box.h + 6;
    height = H2 * 0.34;
  } else if (!p.img && wrapShown) {
    color = txColor(cover.pieces.w.tx);
    top = -g.bleed + H2 * POS_TOP[g.pos];
    height = H2 * 0.34;
  }
  ops.push(...frontText(cover, g, x0, measure, color, top, height));
  if (!p.img && !wrapShown) {
    ops.push({ t: "rect", x: x0 + 14, y: g.H - 14 - g.H * 0.36, w: g.W - 28, h: g.H * 0.36, stroke: color, strokeOpacity: 0.8, sw: 0.25, dash: [1, 1], po: true });
    ops.push({ t: "text", x: x0 + g.W / 2, y: g.H - 14 - g.H * 0.18, s: "[표지 그림]", size: 3, fam: "sans", color, anchor: "middle", po: true });
  }
  return ops;
}

function backOps(cover: CoverState, g: CoverGeo, x0: number, measure: Measure, spread: boolean, wrapShown: boolean): Op[] {
  const p = cover.pieces.b;
  const bg = coverBg(cover, g);
  const ops: Op[] = [];
  const box = pieceBox("b", cover, g, x0, spread);
  ops.push(...imageWithDim("b", cover, g, box, p.place === "full"));
  const color = p.img && p.place === "full" ? txColor(p.tx) : !p.img && wrapShown ? txColor(cover.pieces.w.tx) : coverFg(bg);
  const fs = BOOK_COVER.basePt * PT * 0.9;
  const W = wrapper(measure);
  const lines = cover.back.trim() ? W.wrap(cover.back, g.W - 28, fs, "body") : [];
  let y = p.img && p.place === "box" ? box.y + box.h + 8 : 24;
  for (const t of lines) {
    if (y + fs * 1.8 > g.H - 40) break; // 바코드 자리 위까지만
    ops.push({ t: "text", x: x0 + 14, y: baseline(y, fs * 1.8, fs), s: t, size: fs, fam: "body", color, opacity: 0.9 });
    y += fs * 1.8;
  }
  ops.push({ t: "rect", x: x0 + g.W - 12 - 40, y: g.H - 12 - 22, w: 40, h: 22, stroke: color, strokeOpacity: 0.7, sw: 0.25, dash: [1, 1], po: true });
  ops.push({ t: "text", x: x0 + g.W - 12 - 20, y: g.H - 12 - 10, s: "바코드 자리", size: 2.4, fam: "sans", color, anchor: "middle", po: true });
  return ops;
}

/** 펼침면 한 장(뒤 · 책등 · 앞) */
export function spreadCoverOps(cover: CoverState, g: CoverGeo, measure: Measure): Op[] {
  const covW = 2 * g.W + g.spine;
  const bg = coverBg(cover, g);
  const ops: Op[] = [{ t: "rect", x: -g.bleed, y: -g.bleed, w: covW + 2 * g.bleed, h: g.H + 2 * g.bleed, fill: bg }];
  const wrapShown = !!cover.pieces.w.img;
  ops.push(...imageWithDim("w", cover, g, pieceBox("w", cover, g, 0, true), true));
  ops.push(...backOps(cover, g, 0, measure, true, wrapShown));
  // 책등
  if (g.spine > 0) {
    ops.push(...imageWithDim("s", cover, g, pieceBox("s", cover, g, 0, true), true));
    ops.push({ t: "line", x1: g.W, y1: -g.bleed, x2: g.W, y2: g.H + g.bleed, color: "#888888", sw: 0.2, po: true });
    ops.push({ t: "line", x1: g.W + g.spine, y1: -g.bleed, x2: g.W + g.spine, y2: g.H + g.bleed, color: "#888888", sw: 0.2, po: true });
    if (g.spine >= 5) {
      const color = cover.pieces.s.img ? txColor(cover.pieces.s.tx) : wrapShown ? txColor(cover.pieces.w.tx) : coverFg(bg);
      const size = Math.min(BOOK_COVER.basePt * PT * 1.2, g.spine * 0.55);
      ops.push({ t: "text", x: g.W + g.spine / 2, y: g.H * 0.12, s: cover.title || " ", size, fam: "body", bold: true, color, anchor: "middle", vertical: true });
    }
  }
  ops.push(...frontOps(cover, g, g.W + g.spine, measure, true, wrapShown));
  return ops;
}

/** 낱장 앞표지 / 뒷표지(내지에 합칠 때도 이것) */
export function singleCoverOps(which: "front" | "back", cover: CoverState, g: CoverGeo, measure: Measure): Op[] {
  const bg = coverBg(cover, g);
  const ops: Op[] = [{ t: "rect", x: -g.bleed, y: -g.bleed, w: g.W + 2 * g.bleed, h: g.H + 2 * g.bleed, fill: bg }];
  ops.push(...(which === "front" ? frontOps(cover, g, 0, measure, false, false) : backOps(cover, g, 0, measure, false, false)));
  return ops;
}

/** 세로쓰기 글자의 자리(책등) — 글자마다 아래로 · 미리보기 · PDF가 같이 써요 */
export function verticalChars(s: string, x: number, y: number, size: number): { ch: string; x: number; y: number }[] {
  const out: { ch: string; x: number; y: number }[] = [];
  let yy = y;
  for (const ch of s) {
    if (ch === " ") {
      yy += size * 0.5;
      continue;
    }
    out.push({ ch, x, y: yy + size * 0.88 });
    yy += size * 1.08;
  }
  return out;
}

/** 재단선 — 판형 네 모서리 바깥(재단 여백 + 조금)에 짧은 선 여덟 개 */
export function cropMarks(x: number, y: number, w: number, h: number, bleed: number, offsetMin: number, len: number): Op[] {
  const off = Math.max(bleed, offsetMin);
  const sw = 0.15;
  const c = "#000000";
  const L = (x1: number, y1: number, x2: number, y2: number): Op => ({ t: "line", x1, y1, x2, y2, color: c, sw });
  return [
    L(x - off - len, y, x - off, y),
    L(x, y - off - len, x, y - off),
    L(x + w + off, y, x + w + off + len, y),
    L(x + w, y - off - len, x + w, y - off),
    L(x - off - len, y + h, x - off, y + h),
    L(x, y + h + off, x, y + h + off + len),
    L(x + w + off, y + h, x + w + off + len, y + h),
    L(x + w, y + h + off, x + w, y + h + off + len),
  ];
}
