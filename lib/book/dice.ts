/**
 * 리플레이북의 주사위 카드(F15 · 고침 2026-12-12 — 백업 로그에서 보는 카드와 같은 모양으로).
 *
 * 로그 보기의 카드(`features/boards/session/log/LogItems.tsx` DiceCard + `logView.module.css` .dc 넷 — 미니멀 · 한 줄 · HUD · 네온)를
 * 그대로 옮겨 그려요: 큰 숫자 · 기능 이름(굵게) + "이름 · 식"(흐리게) · 오른쪽 판정 글(판정 색) · 기준치 막대(극단 · 어려움 · 보통 · 실패 · 대실패 구간 + 나온 값 눈금) ·
 * "기준 · 어려움 · 극단" · 주사위 눈 네모 · 피해.
 * - 크기: 로그 보기의 1px = 본문 글자 크기 ÷ 15(로그 보기 대본형 글자 15px)라서 본문과 카드의 비율이 화면과 같아요.
 * - 색: 로그 보기와 같은 판정 색(`gradeColors` — 로그의 "판정 색" 설정 · 테마 포인트 색 · 바탕은 종이 흰색) · 실패 = 흐린 글씨 · 판정 없음 = 포인트 색.
 *   흑백 인쇄면 판정 색을 먹색 · 회색 단계로.
 * - 카드는 나누지 않아요(한 쪽에 통째로). 높이는 그 카드에 막대 · 눈 · 피해가 있는지에 따라 달라요(diceHeight).
 */

import type { GradeColors } from "@/lib/log/colors";
import type { RollGrade } from "@/lib/data/log";
import { VIEW } from "@/lib/text/log";
import type { Block } from "./content";
import type { DiceCard } from "./settings";
import type { Fam, Op } from "./types";

type W = { fit: (text: string, maxW: number, size: number, fam: Fam, bold?: boolean) => string; width: (t: string, size: number, fam: Fam, bold: boolean) => number };
type DiceBlock = Extract<Block, { k: "dice" }>;

/** 카드의 색 — 판정 색 넷 + 포인트(판정 없음) */
export type DiceInk = GradeColors & { ac: string };

/** 카드 글자도 고른 본문 글꼴을 따라가요(확정 2026-12-04 "글꼴은 전부 설정대로") */
const FONT: Fam = "body";
/** 종이 위의 글씨 · 흐린 글씨(글씨 60%) · 옅은 선(글씨 16%) · 막대의 실패 구간(글씨 18%) — 로그 보기의 --tx · --mu · --ln과 같은 섞음 */
const TX = "#161513";
const MU = "#737271";
const LN = "#dcdcdc";
const REST = "#d6d6d5";
/** 흑백 인쇄 */
const BW: DiceInk = { ex: "#111111", hd: "#3a3a3a", ok: "#5c5c5c", fb: "#000000", ac: "#111111" };

/** 로그 보기의 px → mm */
const unit = (fs: number) => fs / 15;


function gradeColor(g: RollGrade, ink: DiceInk): string {
  if (g === "crit" || g === "extreme") return ink.ex;
  if (g === "hard") return ink.hd;
  if (g === "success") return ink.ok;
  if (g === "fail") return MU;
  if (g === "fumble") return ink.fb;
  return ink.ac;
}

/** 카드 폭(로그 보기의 max-width) */
const MAXW: Record<DiceCard, number> = { min: 460, line: 520, hud: 240, neon: 460 };

/** 판정 글 · 머리 글(로그 보기와 같은 글) */
function texts(b: DiceBlock) {
  return {
    head: b.skill || b.expr || "굴림",
    sub: [b.who, b.expr].filter(Boolean).join(" · "),
    tg: b.target !== null && b.target > 0 ? [VIEW.target(b.target), VIEW.hard(Math.floor(b.target / 2)), VIEW.extreme(Math.floor(b.target / 5))] : null,
  };
}

/** 주사위 눈 네모가 몇 줄로 접히나 */
function diceRows(n: number, room: number, box: number, gap: number): number {
  if (!n) return 0;
  const per = Math.max(1, Math.floor((room + gap) / (box + gap)));
  return Math.ceil(n / per);
}

type Geo = { u: number; cw: number; colV: number; col2x: number; col2w: number; resW: number };

/** 미니멀 · 네온의 가로 칸(값 · 가운데 · 판정 글) */
function grid(b: DiceBlock, card: DiceCard, fs: number, tw: number, w: W): Geo {
  const u = unit(fs);
  const cw = Math.min(tw, MAXW[card] * u);
  const pad = 18 * u;
  if (card === "neon") {
    const colV = 64 * u;
    const col2x = pad + colV + 16 * u;
    return { u, cw, colV, col2x, col2w: Math.max(10 * u, cw - col2x - pad), resW: 0 };
  }
  const colV = Math.max(56 * u, w.width(b.value, 40 * u, FONT, true));
  const resW = b.result ? w.width(b.result, 13 * u, FONT, true) : 0;
  const col2x = pad + colV + 18 * u;
  const col2w = Math.max(10 * u, cw - col2x - pad - (b.result ? resW + 18 * u : 0));
  return { u, cw, colV, col2x, col2w, resW };
}

/** 줄 높이(로그 보기의 글줄 — 글자 크기 × 1.35) */
const LH = 1.35;

/** 가운데 칸의 줄들(위에서부터): 머리 · 막대 · 기준 · 눈 · 피해 — 높이와 그리기가 같은 값을 써요 */
function rowsOf(b: DiceBlock, g: Geo, hud = false, neon = false) {
  const { u } = g;
  const t = texts(b);
  const box = 22 * u;
  const rows: { k: "head" | "res" | "bar" | "tg" | "dice" | "dmg"; h: number }[] = [];
  if (!hud) rows.push({ k: "head", h: 14 * u * LH });
  // 네온은 판정 글이 가운데 칸의 둘째 줄(로그 보기 .col[data-dice="neon"] .res)
  if (neon && b.result) rows.push({ k: "res", h: 13 * u * LH });
  if (t.tg) rows.push({ k: "bar", h: 6 * u + 6 * u }, { k: "tg", h: 10.5 * u * LH });
  const n = diceRows(b.dice.length, hud ? g.cw - 36 * u : g.col2w, box, 5 * u);
  if (n) rows.push({ k: "dice", h: 4 * u + n * box + (n - 1) * 5 * u });
  if (b.dmg !== null) rows.push({ k: "dmg", h: 11.5 * u * LH });
  return rows;
}

/**
 * 미니멀 · 네온: 값(과 미니멀의 판정 글)이 가운데 칸의 앞 줄 몇 개에 걸쳐요(로그 보기의 grid-row: span 2 · 네온은 span 3).
 * 걸치는 줄 = 있는 줄 가운데 앞에서부터(막대가 없으면 눈 · 피해가 올라와요).
 */
function splitRows(b: DiceBlock, card: DiceCard, g: Geo) {
  const neon = card === "neon";
  const rows = rowsOf(b, g, false, neon);
  const n = neon ? 3 : 2;
  const gap = (neon ? 2 : 4) * g.u;
  const top = rows.slice(0, n);
  const rest = rows.slice(n);
  const topH = sum(top.map((r) => r.h), gap);
  const spanH = Math.max((neon ? 64 : 40) * g.u, topH);
  return { top, rest, gap, topH, spanH };
}

const sum = (xs: number[], gap: number) => (xs.length ? xs.reduce((a, x) => a + x, 0) + gap * (xs.length - 1) : 0);

/** 카드 높이(mm) — 줄 높이 계산과 그리기가 같은 값을 써요 */
export function diceHeight(b: DiceBlock, card: DiceCard, fs: number, tw: number, w: W): number {
  const u = unit(fs);
  if (card === "line") return lineGeo(b, fs, tw, w).h;
  if (card === "hud") return hudGeo(b, fs, tw, w).h;
  const g = grid(b, card, fs, tw, w);
  const { rest, gap, spanH } = splitRows(b, card, g);
  return 14 * u * 2 + spanH + (rest.length ? gap + sum(rest.map((r) => r.h), gap) : 0);
}

/** 글줄 하나의 바탕선(줄 위 + 줄 높이 가운데) */
const base = (top: number, h: number, size: number) => top + h / 2 + size * 0.35;

/** 카드를 글 칸 가운데로(로그 보기도 카드를 가운데에 둬요 — .rw) */
function shift(ops: Op[], dx: number): Op[] {
  if (!dx) return ops;
  return ops.map((o) => {
    if (o.t === "line") return { ...o, x1: o.x1 + dx, x2: o.x2 + dx };
    if (o.t === "circle") return { ...o, cx: o.cx + dx };
    return { ...o, x: o.x + dx };
  });
}

export function diceOps(b: DiceBlock, card: DiceCard, fs: number, tw: number, y0: number, bw: boolean, w: W, ink0: DiceInk): Op[] {
  const cw = Math.min(tw, MAXW[card] * unit(fs));
  return shift(cardOps(b, card, fs, tw, y0, bw, w, ink0), (tw - cw) / 2);
}

function cardOps(b: DiceBlock, card: DiceCard, fs: number, tw: number, y0: number, bw: boolean, w: W, ink0: DiceInk): Op[] {
  const ink = bw ? BW : ink0;
  const rc = bw && b.grade === "fail" ? "#8a8a8a" : gradeColor(b.grade, ink);
  const T = (x: number, y: number, s: string, size: number, color: string, bold = false, anchor?: "start" | "middle" | "end"): Op => ({ t: "text", x, y, s, size, fam: FONT, bold, color, anchor });
  const t = texts(b);
  if (card === "line") return lineOps(b, fs, tw, y0, w, rc, T);
  if (card === "hud") return hudOps(b, fs, tw, y0, w, rc, ink, bw, T);

  const g = grid(b, card, fs, tw, w);
  const { u, cw } = g;
  const h = diceHeight(b, card, fs, tw, w);
  const ops: Op[] = [];
  const { top: topRows, rest: restRows, gap: gapY, topH, spanH } = splitRows(b, card, g);

  // 테두리
  if (card === "min") {
    ops.push({ t: "line", x1: 0, y1: y0 + 0.5 * u, x2: cw, y2: y0 + 0.5 * u, color: LN, sw: u });
    ops.push({ t: "line", x1: 0, y1: y0 + h - 0.5 * u, x2: cw, y2: y0 + h - 0.5 * u, color: LN, sw: u });
    ops.push({ t: "rect", x: 0, y: y0, w: 3 * u, h, fill: rc });
  } else {
    // 네온: 둥근 테두리 + 빛(옅은 넓은 테두리)
    ops.push({ t: "rect", x: -2 * u, y: y0 - 2 * u, w: cw + 4 * u, h: h + 4 * u, r: 16 * u, stroke: rc, strokeOpacity: 0.18, sw: 4 * u });
    ops.push({ t: "rect", x: 0, y: y0, w: cw, h, r: 14 * u, stroke: rc, sw: u });
  }

  // 위 칸(값 · 판정 글과 나란한 줄들)
  const top0 = y0 + 14 * u;
  const pad = 18 * u;

  // 값
  if (card === "neon") {
    const r = 32 * u;
    const cx = pad + r;
    const cy = top0 + spanH / 2;
    // 빛 — 옅은 둘레(원은 투명도가 없어 종이와 섞은 옅은 색으로)
    ops.push({ t: "circle", cx, cy, r: r + 2.5 * u, stroke: mix(rc, 0.25), sw: 3 * u });
    ops.push({ t: "circle", cx, cy, r: r - u, stroke: rc, sw: 2 * u });
    ops.push(T(cx, cy + 26 * u * 0.35, w.fit(b.value, 2 * r - 8 * u, 26 * u, FONT, true), 26 * u, rc, true, "middle"));
  } else {
    ops.push(T(pad + g.colV / 2, top0 + spanH / 2 + 40 * u * 0.35, b.value, 40 * u, rc, true, "middle"));
    if (b.result) ops.push(T(cw - pad, top0 + spanH / 2 + 13 * u * 0.35, b.result, 13 * u, rc, true, "end"));
  }

  // 가운데 칸
  let y = top0 + (spanH - topH) / 2;
  const x = g.col2x;
  const cwid = g.col2w;
  const drawRow = (k: (typeof topRows)[number]["k"], rh: number) => {
    if (k === "head") ops.push(...headOps(t.head, t.sub, x, base(y, rh, 14 * u), cwid, u, w, T));
    else if (k === "res") ops.push(T(x, base(y, rh, 13 * u), w.fit(b.result, cwid, 13 * u, FONT, true), 13 * u, rc, true));
    else if (k === "bar") ops.push(...barOps(b, x, y + 6 * u, cwid, u, ink, bw));
    else if (k === "tg") ops.push(...tgOps(t.tg!, x, base(y, rh, 10.5 * u), u, w, T, "start", cwid));
    else if (k === "dice") ops.push(...diceBoxes(b.dice, x, y + 4 * u, cwid, u, w, T, "start"));
    else ops.push(...dmgOps(b.dmg!, x, base(y, rh, 11.5 * u), u, w, T, "start"));
  };
  for (const r of topRows) {
    drawRow(r.k, r.h);
    y += r.h + gapY;
  }
  y = top0 + spanH + gapY;
  for (const r of restRows) {
    drawRow(r.k, r.h);
    y += r.h + gapY;
  }
  return ops;
}

/** 색을 종이 흰색과 섞기(a = 색의 몫) */
function mix(hex: string, a: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * a + 255 * (1 - a)));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

type TFn = (x: number, y: number, s: string, size: number, color: string, bold?: boolean, anchor?: "start" | "middle" | "end") => Op;

/** 머리: 기능 이름(굵게 14) + 8 띄고 "이름 · 식"(흐리게 12 · 넘치면 …) */
function headOps(head: string, sub: string, x: number, y: number, room: number, u: number, w: W, T: TFn, anchor: "start" | "middle" = "start"): Op[] {
  const hs = 14 * u;
  const ss = 12 * u;
  const h = w.fit(head, room, hs, FONT, true);
  const hw = w.width(h, hs, FONT, true);
  const s = sub ? w.fit(sub, Math.max(0, room - hw - 8 * u), ss, FONT) : "";
  const sw = s ? w.width(s, ss, FONT, false) : 0;
  const total = hw + (s ? 8 * u + sw : 0);
  const x0 = anchor === "middle" ? x - total / 2 : x;
  const ops: Op[] = [T(x0, y, h, hs, TX, true)];
  if (s) ops.push(T(x0 + hw + 8 * u, y, s, ss, MU));
  return ops;
}

/** 기준치 막대(높이 6 · 구간 다섯) + 나온 값 눈금(폭 2 · 높이 14) */
function barOps(b: DiceBlock, x: number, y: number, bwid: number, u: number, ink: DiceInk, bw: boolean): Op[] {
  const t = b.target ?? 0;
  const stops: [number, number, string][] = [
    [0, Math.floor(t / 5), ink.ex],
    [Math.floor(t / 5), Math.floor(t / 2), ink.hd],
    [Math.floor(t / 2), t, ink.ok],
    [t, 95, bw ? "#cfcfcf" : REST],
    [95, 100, ink.fb],
  ];
  const ops: Op[] = [];
  for (const [a, z, c] of stops) if (z > a) ops.push({ t: "rect", x: x + (bwid * a) / 100, y, w: (bwid * (z - a)) / 100, h: 6 * u, fill: c });
  const pos = Math.min(100, Math.max(0, Number(b.value) || 0));
  ops.push({ t: "rect", x: x + (bwid * pos) / 100 - u, y: y - 4 * u, w: 2 * u, h: 14 * u, fill: TX });
  return ops;
}

/** 기준 · 어려움 · 극단(10.5 · 흐리게 · 10 띄고) */
function tgOps(tg: string[], x: number, y: number, u: number, w: W, T: TFn, anchor: "start" | "middle", room: number): Op[] {
  const size = 10.5 * u;
  const widths = tg.map((s) => w.width(s, size, FONT, false));
  const total = sum(widths, 10 * u);
  let cx = anchor === "middle" ? x - total / 2 : x;
  const ops: Op[] = [];
  tg.forEach((s, i) => {
    if (cx + widths[i]! <= (anchor === "middle" ? x + room / 2 : x + room) + 0.01) ops.push(T(cx, y, s, size, MU));
    cx += widths[i]! + 10 * u;
  });
  return ops;
}

/** 주사위 눈 네모(22 · 선 1.5 · 둥근 5 · 글 11) — 칸이 모자라면 다음 줄로 */
function diceBoxes(dice: number[], x: number, y: number, room: number, u: number, w: W, T: TFn, anchor: "start" | "middle", box = 22 * u, font = 11 * u): Op[] {
  const gap = 5 * u;
  const per = Math.max(1, Math.floor((room + gap) / (box + gap)));
  const ops: Op[] = [];
  dice.forEach((v, i) => {
    const row = Math.floor(i / per);
    const inRow = Math.min(per, dice.length - row * per);
    const col = i % per;
    const rowW = inRow * box + (inRow - 1) * gap;
    const x0 = anchor === "middle" ? x - rowW / 2 : x;
    const bx = x0 + col * (box + gap);
    const by = y + row * (box + gap);
    ops.push({ t: "rect", x: bx + 0.75 * u, y: by + 0.75 * u, w: box - 1.5 * u, h: box - 1.5 * u, r: 5 * u, stroke: TX, sw: 1.5 * u });
    ops.push(T(bx + box / 2, by + box / 2 + font * 0.35, w.fit(String(v), box - 3 * u, font, FONT, true), font, TX, true, "middle"));
  });
  return ops;
}

/** 피해(11.5 · 흐리게) + 값(진하게) */
function dmgOps(dmg: number, x: number, y: number, u: number, w: W, T: TFn, anchor: "start" | "middle"): Op[] {
  const size = 11.5 * u;
  const a = `${VIEW.dmg} `;
  const aw = w.width(a, size, FONT, false);
  const v = String(dmg);
  const vw = w.width(v, size, FONT, true);
  const x0 = anchor === "middle" ? x - (aw + vw) / 2 : x;
  return [T(x0, y, a, size, MU), T(x0 + aw, y, v, size, TX, true)];
}

/* ── 한 줄(장부처럼): 값 20 · 머리 · 오른쪽에 판정 글 12 · 눈 네모 18 · 피해 — 한 줄에 다 안 들어가면 오른쪽 묶음이 다음 줄로 · 아래 점선 ── */

/** 오른쪽 묶음(판정 글 · 눈 · 피해)의 너비 */
function lineRight(b: DiceBlock, u: number, w: W) {
  const parts: number[] = [];
  if (b.result) parts.push(w.width(b.result, 12 * u, FONT, true));
  const box = 18 * u;
  if (b.dice.length) parts.push(b.dice.length * box + (b.dice.length - 1) * 5 * u);
  if (b.dmg !== null) parts.push(w.width(`${VIEW.dmg} `, 11 * u, FONT, false) + w.width(String(b.dmg), 11 * u, FONT, true));
  return { parts, total: sum(parts, 10 * u) };
}

function lineGeo(b: DiceBlock, fs: number, tw: number, w: W) {
  const u = unit(fs);
  const cw = Math.min(tw, MAXW.line * u);
  const row1 = 20 * u * 1.2;
  const vw = w.width(b.value, 20 * u, FONT, true);
  const t = texts(b);
  const headW = w.width(t.head, 14 * u, FONT, true) + (t.sub ? 8 * u + Math.min(w.width(t.sub, 12 * u, FONT, false), 120 * u) : 0);
  const right = lineRight(b, u, w);
  // 값 + 머리(이름 · 식은 120까지 줄여 봄) + 오른쪽 묶음이 한 줄에 들어가나
  const one = vw + 10 * u + headW + (right.total ? 10 * u + right.total : 0) <= cw;
  // 눈이 아주 많아 오른쪽 묶음이 카드보다 넓으면 눈을 여러 줄로
  const nRows = right.total > cw ? diceRows(b.dice.length, cw, 18 * u, 5 * u) : 1;
  const row2 = one || !right.total ? 0 : nRows * 18 * u + (nRows - 1) * 5 * u;
  const h = 7 * u + row1 + (row2 ? 2 * u + row2 : 0) + 7 * u;
  return { u, cw, row1, row2, h, vw, right, one };
}

function lineOps(b: DiceBlock, fs: number, tw: number, y0: number, w: W, rc: string, T: TFn): Op[] {
  const { u, cw, row1, row2, h, vw, right, one } = lineGeo(b, fs, tw, w);
  const t = texts(b);
  const ops: Op[] = [];
  const y = base(y0 + 7 * u, row1, 14 * u);
  ops.push(T(0, y, b.value, 20 * u, rc, true));
  const wide = right.total > cw;
  const tail = wide ? [b.result, b.dmg !== null ? `${VIEW.dmg} ${b.dmg}` : ""].filter(Boolean).join("  ") : "";
  const tailW = tail ? w.width(tail, 12 * u, FONT, true) + 10 * u : 0;
  const headRoom = Math.max(0, cw - vw - 10 * u - (one && right.total ? right.total + 10 * u : 0) - tailW);
  ops.push(...headOps(t.head, t.sub, vw + 10 * u, y, headRoom, u, w, T));
  // 오른쪽 묶음 — 오른쪽 끝에 붙여요
  const rowTop = one ? y0 + 7 * u : y0 + 7 * u + row1 + 2 * u;
  const rowH = one ? row1 : row2;
  const yy = base(rowTop, rowH, 12 * u);
  if (wide) {
    // 눈이 아주 많을 때: 판정 글 · 피해는 첫 줄 오른쪽 · 눈은 다음 줄부터 여러 줄
    if (tail) ops.push(T(cw, y, tail, 12 * u, rc, true, "end"));
    ops.push(...diceBoxes(b.dice, 0, y0 + 7 * u + row1 + 2 * u, cw, u, w, T, "start", 18 * u, 10 * u));
  } else {
    let x = cw - right.total;
    let i = 0;
    if (b.result) {
      ops.push(T(x, yy, b.result, 12 * u, rc, true));
      x += right.parts[i++]! + 10 * u;
    }
    if (b.dice.length) {
      ops.push(...diceBoxes(b.dice, x, rowTop + (rowH - 18 * u) / 2, right.parts[i]!, u, w, T, "start", 18 * u, 10 * u));
      x += right.parts[i++]! + 10 * u;
    }
    if (b.dmg !== null) {
      const a = `${VIEW.dmg} `;
      const aw = w.width(a, 11 * u, FONT, false);
      ops.push(T(x, yy, a, 11 * u, MU), T(x + aw, yy, String(b.dmg), 11 * u, TX, true));
    }
  }
  ops.push({ t: "line", x1: 0, y1: y0 + h - 0.5 * u, x2: cw, y2: y0 + h - 0.5 * u, color: LN, sw: u, dash: [3 * u, 3 * u] });
  return ops;
}

/* ── HUD: 가운데로 세로 · 옅은 테두리 + 왼쪽 위 · 오른쪽 아래 괄호(판정 색) ── */

function hudGeo(b: DiceBlock, fs: number, tw: number, w: W) {
  const u = unit(fs);
  const cw = Math.min(tw, MAXW.hud * u);
  const g: Geo = { u, cw, colV: 0, col2x: 0, col2w: cw - 36 * u, resW: 0 };
  const t = texts(b);
  const subLines = t.sub ? wrapLines(t.sub, cw - 36 * u, 12 * u, w).length : 0;
  const items: number[] = [46 * u, 14 * u * LH + (subLines ? 2 * u + subLines * 12 * u * LH : 0)];
  if (b.result) items.push(13 * u * LH + 6 * u);
  for (const r of rowsOf(b, g, true)) items.push(r.h);
  const h = 18 * u * 2 + sum(items, 6 * u);
  return { u, cw, g, items, h, subLines };
}

function wrapLines(text: string, room: number, size: number, w: W): string[] {
  const out: string[] = [];
  let line = "";
  for (const ch of [...text]) {
    if (line && w.width(line + ch, size, FONT, false) > room) {
      out.push(line);
      line = ch.trim() ? ch : "";
    } else line += ch;
  }
  if (line) out.push(line);
  return out.slice(0, 3);
}

function hudOps(b: DiceBlock, fs: number, tw: number, y0: number, w: W, rc: string, ink: DiceInk, bw: boolean, T: TFn): Op[] {
  const { u, cw, g, h } = hudGeo(b, fs, tw, w);
  const t = texts(b);
  const ops: Op[] = [];
  const room = cw - 36 * u;
  const cx = cw / 2;
  ops.push({ t: "rect", x: 0.5 * u, y: y0 + 0.5 * u, w: cw - u, h: h - u, stroke: LN, sw: u });
  // 괄호(12 · 굵기 2)
  const c = 12 * u;
  const s = 2 * u;
  ops.push({ t: "rect", x: -u, y: y0 - u, w: c, h: s, fill: rc }, { t: "rect", x: -u, y: y0 - u, w: s, h: c, fill: rc });
  ops.push({ t: "rect", x: cw + u - c, y: y0 + h + u - s, w: c, h: s, fill: rc }, { t: "rect", x: cw + u - s, y: y0 + h + u - c, w: s, h: c, fill: rc });
  let y = y0 + 18 * u;
  // 값 46
  ops.push(T(cx, y + 46 * u * 0.85, b.value, 46 * u, rc, true, "middle"));
  y += 46 * u + 6 * u;
  // 머리 — 기능 이름 / 아래에 이름 · 식(줄 바꿈)
  ops.push(T(cx, base(y, 14 * u * LH, 14 * u), w.fit(t.head, room, 14 * u, FONT, true), 14 * u, TX, true, "middle"));
  y += 14 * u * LH;
  if (t.sub) {
    y += 2 * u;
    for (const line of wrapLines(t.sub, room, 12 * u, w)) {
      ops.push(T(cx, base(y, 12 * u * LH, 12 * u), line, 12 * u, MU, false, "middle"));
      y += 12 * u * LH;
    }
  }
  y += 6 * u;
  // 판정 글 — 테두리 상자(3 · 10)
  if (b.result) {
    const rs = 13 * u;
    const rw = w.width(b.result, rs, FONT, true) + 20 * u;
    const rh = 13 * u * LH + 6 * u;
    ops.push({ t: "rect", x: cx - rw / 2, y, w: rw, h: rh, stroke: rc, sw: u });
    ops.push(T(cx, base(y, rh, rs), b.result, rs, rc, true, "middle"));
    y += rh + 6 * u;
  }
  for (const r of rowsOf(b, g, true)) {
    if (r.k === "bar") ops.push(...barOps(b, 18 * u, y + 6 * u, room, u, ink, bw));
    else if (r.k === "tg") ops.push(...tgOps(t.tg!, cx, base(y, r.h, 10.5 * u), u, w, T, "middle", room));
    else if (r.k === "dice") ops.push(...diceBoxes(b.dice, cx, y + 4 * u, room, u, w, T, "middle"));
    else if (r.k === "dmg") ops.push(...dmgOps(b.dmg!, cx, base(y, r.h, 11.5 * u), u, w, T, "middle"));
    y += r.h + 6 * u;
  }
  return ops;
}
