/**
 * 리플레이북 쪽 나누기(F15 · 시안 9-7 paginate를 코드로).
 *
 * 원칙(확정 2026-11-26 — 시안 9-7 고침): 여백을 뺀 칸은 설정(판형 · 여백 · 글꼴 · 글자 크기 · 줄 간격)대로 글로 끝까지 채우고,
 * 쪽 아래가 비는 건 **그 장이 끝나고 다음 장을 새 쪽에서 시작할 때뿐**(나눌 수 없는 주사위 카드 한 장 높이만큼은 예외).
 * 긴 글은 남은 줄만큼 잘라 다음 쪽으로 이어져요(글이 빠지지 않아요).
 *
 * 글자 너비는 고른 글꼴로 실제로 재요(measure — 화면에서는 캔버스) · 줄은 띄어쓰기에서만 바꾸고 긴 낱말만 글자 단위로(본문 keep-all).
 * 결과는 쪽마다 그릴 것 목록(Op) — 미리보기와 PDF가 같은 목록을 그려요(types.ts).
 *
 * 확정(2026-12-04):
 * - 줄 사이: 같은 종류 덩어리가 이어지면 "같은 종류 줄 사이"(s.same · 2026-12-08) · 종류가 바뀌면 "다른 종류 줄 사이"(s.gap — 줄 간격과 같은 단위).
 *   글줄은 줄 높이 안에 위아래 반 줄씩 틈(lead)을 품고 있어서 그만큼 빼고 띄워요 → 글줄끼리는 바닥선 사이 = 값 × 글자 크기.
 * - 정렬(s.align): 양쪽 맞춤(마지막 줄 왼쪽 · 처음 값) · 왼쪽 · 가운데 · 오른쪽 — 대사 · 나레이션 · 잡담 · 자료 글에.
 *   양쪽 맞춤은 낱말을 하나씩 놓아 줄 끝을 맞춰요(PDF 글꼴의 낱말 사이 값은 한글 글꼴에 안 먹어서).
 * - 글꼴: 쪽 번호 · 목차 · 주사위 카드까지 모두 고른 본문 글꼴.
 * - 목차 모양 넷(s.toc_style): 점선(처음 값) · 클래식 · 아카이브 · 미니멀(세계형 책 시안 10-19의 목차 모양).
 */

import type { Block, Chapter } from "./content";
import { diceHeight, diceOps, type DiceInk } from "./dice";
import { gradeColors } from "@/lib/log/colors";
import { pageSize, type BookSettings } from "./settings";
import type { BookPage, Fam, Measure, Op } from "./types";
import { blankOps, copyOps, titleOps, tocOps } from "./front";

/** 앞부분 쪽(속표지 · 판권 · 목차)은 front.ts에(한 파일 500줄 안팎 — F23 가-10) */
export { blankOps, copyLines } from "./front";

export const PT = 0.3528; // 1pt = 0.3528mm

/** 주사위 카드의 처음 색(처음 테마 포인트 · 테마 색 판정 — 로그 보기의 처음 모습과 같아요) */
const DICE_INK_0: DiceInk = { ...gradeColors("theme", "#c4553f", "#ffffff"), ac: "#c4553f" };

export const INK = { text: "#161513", narr: "#2b2926", muted: "#777777", soft: "#555555", chat: "#6a6760", docBg: "#f6f5f2", docLine: "#888888", stat: "#aaaaaa" } as const;

export type BookMeta = {
  title: string;
  sub: string;
  author: string;
  date: string;
  /** 판권지 "원본" 줄 */
  from: string;
  /** 판권지 "글꼴" 줄 */
  fontName: string;
  /** 권을 나눴을 때 "1권" — 속표지에 */
  vol: string | null;
  /** 주사위 카드 색(로그 보기와 같은 판정 색 · 포인트) — 없으면 처음 테마 색으로 */
  diceInk?: DiceInk;
};

export type Layout = {
  pages: BookPage[];
  bodyStart: number;
  /** 장마다 시작 쪽 번호 */
  chapStart: number[];
  tocPages: number;
  /** 장을 오른쪽에서 시작해서 생긴 백지 수 */
  blanks: number;
  /** 첫 주사위 줄이 있는 쪽(미리보기 "본문") */
  diceAt: number | null;
};

/* ── 재기 · 줄 바꾸기 ─────────────────────────────────── */

export function wrapper(measure: Measure) {
  const width = (t: string, size: number, fam: Fam, bold: boolean) => measure(t, fam, bold) * size;

  /** 줄 나누기 — avail(mm)에 들어가게 · first = 첫 줄 앞에 이미 쓴 너비(mm) · last[i] = 문단의 마지막 줄인가(양쪽 맞춤이 안 늘려요) */
  function wrapInfo(text: string, avail: number, size: number, fam: Fam, bold = false, first = 0): { lines: string[]; last: boolean[] } {
    const out: string[] = [];
    const last: boolean[] = [];
    const max = avail * 0.995;
    const sp = width(" ", size, fam, bold);
    let firstLine = true;
    for (const para of text.split("\n")) {
      let line = "";
      let x = firstLine ? first : 0;
      const room = () => max - (out.length === 0 && firstLine ? first : 0);
      const push = () => {
        out.push(line);
        last.push(false);
        line = "";
        x = 0;
        firstLine = false;
      };
      const words = para.split(" ");
      for (let wi = 0; wi < words.length; wi++) {
        const word = words[wi]!;
        if (!word) {
          if (line) {
            line += " ";
            x += sp;
          }
          continue;
        }
        const ww = width(word, size, fam, bold);
        const lead = line ? sp : 0;
        if (x + lead + ww <= max) {
          line += (line ? " " : "") + word;
          x += lead + ww;
          continue;
        }
        if (line) push();
        if (ww <= room()) {
          line = word;
          x = ww;
          continue;
        }
        // 한 줄보다 긴 낱말 — 글자 단위로
        for (const ch of word) {
          const cw = width(ch, size, fam, bold);
          if (x + cw > room() && line) push();
          line += ch;
          x += cw;
        }
      }
      out.push(line.replace(/ +$/, ""));
      last.push(true);
      line = "";
      x = 0;
      firstLine = false;
    }
    return out.length ? { lines: out, last } : { lines: [""], last: [true] };
  }

  function wrap(text: string, avail: number, size: number, fam: Fam, bold = false, first = 0): string[] {
    return wrapInfo(text, avail, size, fam, bold, first).lines;
  }

  /** 칸에 안 들어가면 뒤를 "…"로 */
  function fit(text: string, maxW: number, size: number, fam: Fam, bold = false): string {
    if (width(text, size, fam, bold) <= maxW) return text;
    const chars = [...text];
    while (chars.length && width(chars.join("") + "…", size, fam, bold) > maxW) chars.pop();
    return chars.join("") + "…";
  }

  return { wrap, wrapInfo, fit, width };
}

type Align = BookSettings["align"];
type TextOp = Extract<Op, { t: "text" }>;

/**
 * 글줄 한 줄을 정렬대로 — x0부터 avail(mm) 칸 안에. 양쪽 맞춤은 마지막 줄이 아니면 낱말 사이를 늘려 칸 끝에 맞춰요
 * (낱말이 하나뿐인 줄 = 긴 낱말을 글자로 자른 줄은 글자 사이를 조금만 — 너무 벌어지면 왼쪽 그대로).
 */
export function alignLine(W: ReturnType<typeof wrapper>, base: Omit<TextOp, "x" | "s">, x0: number, avail: number, text: string, align: Align, last: boolean): Op[] {
  if (!text) return [];
  const one = (x: number, more: Partial<TextOp> = {}): Op[] => [{ ...base, x, s: text, ...more }];
  if (align === "center") return one(x0 + avail / 2, { anchor: "middle" });
  if (align === "right") return one(x0 + avail, { anchor: "end" });
  if (align === "left" || last) return one(x0);
  const words = text.split(" ").filter(Boolean);
  const bold = !!base.bold;
  const parts = words.length >= 2 ? words : [...text];
  if (parts.length < 2) return one(x0);
  const ws = parts.map((w) => W.width(w, base.size, base.fam, bold));
  const total = ws.reduce((a, b) => a + b, 0);
  const g = (avail - total) / (parts.length - 1);
  if (g < 0 || (words.length < 2 && g > 0.3 * base.size)) return one(x0);
  const ops: Op[] = [];
  let x = x0;
  parts.forEach((w, i) => {
    ops.push({ ...base, x, s: w });
    x += ws[i]! + g;
  });
  return ops;
}

/** 글줄 칸(top · 높이) 안 바탕선 — 미리보기 · PDF가 같은 식을 써요 */
export const baseline = (top: number, lineH: number, size: number) => top + lineH / 2 + size * 0.35;

/* ── 본문 덩어리 → 흐름 ──────────────────────────────── */

type Flow = {
  /** 덩어리 종류 — 같은 종류가 이어지면 줄 간격 · 다르면 "다른 종류 줄 사이" */
  kind: Block["k"];
  n: number;
  lineH: number;
  padTop: number;
  padBot: number;
  minH: number;
  /** 덩어리 위아래에 이미 품은 틈(글줄 = 반 줄 · 네모 = 0) */
  lead: number;
  split: boolean;
  /** 줄 from ~ to를 y0(덩어리 위)부터 그려요 */
  draw: (from: number, to: number, y0: number) => Op[];
};

type Ctx = {
  s: BookSettings;
  fs: number;
  L: number;
  tw: number;
  bw: boolean;
  W: ReturnType<typeof wrapper>;
  quotes: [string, string];
  ink: DiceInk;
};

function flowOf(b: Block, c: Ctx): Flow {
  const { fs, L, tw, W, bw, s } = c;
  const T = (x: number, y: number, str: string, size: number, color: string, more: Partial<Extract<Op, { t: "text" }>> = {}): Op => ({ t: "text", x, y, s: str, size, fam: "body", color, ...more });
  /** 정렬한 글줄 */
  const A = (x0: number, avail: number, y: number, str: string, size: number, color: string, last: boolean) => alignLine(W, { t: "text", y, size, fam: "body", color }, x0, avail, str, s.align, last);
  const base = { kind: b.k, padTop: 0, padBot: 0, minH: 0, lead: (L - fs) / 2, split: true };

  if (b.k === "say" && s.read === "script") {
    const nameSize = 0.78 * fs;
    const col = 4.6 * fs;
    const ind = 5.1 * fs;
    const { lines, last } = W.wrapInfo(b.text, tw - ind, fs, "body");
    const name = W.fit(b.who, col, nameSize, "body", true);
    return {
      ...base,
      n: lines.length,
      lineH: L,
      minH: nameSize * 1.5 + 0.25 * fs,
      draw: (from, to, y0) => {
        const ops: Op[] = [];
        if (from === 0 && name) ops.push(T(0, baseline(y0, L, fs), name, nameSize, bw ? "#111111" : b.color, { bold: true }));
        for (let i = from; i < to; i++) ops.push(...A(ind, tw - ind, baseline(y0 + (i - from) * L, L, fs), lines[i]!, fs, INK.text, last[i]!));
        return ops;
      },
    };
  }
  if (b.k === "say") {
    // 소설형 — 이름을 작게 앞에 · 대사는 따옴표
    const nameSize = 0.7 * fs;
    const nameW = b.who ? W.width(b.who, nameSize, "body", true) + 0.5 * fs : 0;
    const text = `${c.quotes[0]}${b.text}${c.quotes[1]}`;
    const { lines, last } = W.wrapInfo(text, tw, fs, "body", false, nameW);
    return {
      ...base,
      n: lines.length,
      lineH: L,
      draw: (from, to, y0) => {
        const ops: Op[] = [];
        for (let i = from; i < to; i++) {
          const y = baseline(y0 + (i - from) * L, L, fs);
          if (i === 0 && b.who) ops.push(T(0, y, b.who, nameSize, bw ? "#111111" : b.color, { bold: true }));
          const x0 = i === 0 ? nameW : 0;
          ops.push(...A(x0, tw - x0, y, lines[i]!, fs, INK.text, last[i]!));
        }
        return ops;
      },
    };
  }
  if (b.k === "chat") {
    const size = 0.8 * fs;
    const lh = size * 1.55;
    const nameW = b.who ? W.width(b.who, size, "body", true) + 0.4 * size : 0;
    const { lines, last } = W.wrapInfo(b.text, tw, size, "body", false, nameW);
    return {
      ...base,
      n: lines.length,
      lineH: lh,
      lead: (lh - size) / 2,
      draw: (from, to, y0) => {
        const ops: Op[] = [];
        for (let i = from; i < to; i++) {
          const y = baseline(y0 + (i - from) * lh, lh, size);
          if (i === 0 && b.who) ops.push(T(0, y, b.who, size, bw ? "#111111" : b.color, { bold: true }));
          const x0 = i === 0 ? nameW : 0;
          ops.push(...A(x0, tw - x0, y, lines[i]!, size, INK.chat, last[i]!));
        }
        return ops;
      },
    };
  }
  if (b.k === "doc") {
    const size = 0.88 * fs;
    const lh = size * s.lh;
    const pv = 0.4 * size;
    const ph = 0.7 * size;
    const { lines, last } = W.wrapInfo(b.text, tw - 2 * ph, size, "body");
    return {
      ...base,
      n: lines.length,
      lineH: lh,
      padTop: pv,
      padBot: pv,
      lead: 0,
      draw: (from, to, y0) => {
        const h = (to - from) * lh + 2 * pv;
        const ops: Op[] = [{ t: "rect", x: 0, y: y0, w: tw, h, fill: INK.docBg, stroke: bw ? "#111111" : INK.docLine, sw: 0.06 * size }];
        for (let i = from; i < to; i++) ops.push(...A(ph, tw - 2 * ph, baseline(y0 + pv + (i - from) * lh, lh, size), lines[i]!, size, INK.text, last[i]!));
        return ops;
      },
    };
  }
  if (b.k === "stat") {
    const size = 0.76 * fs;
    const h = size * 1.5 + 0.2 * size;
    const w = Math.min(tw, W.width(b.text, size, "body", false) + 1.8 * size);
    const text = W.fit(b.text, tw - 1.8 * size, size, "body");
    return {
      ...base,
      n: 0,
      lineH: 0,
      minH: h,
      lead: 0,
      split: false,
      draw: (_f, _t, y0) => [
        { t: "rect", x: (tw - w) / 2, y: y0, w, h, stroke: bw ? "#111111" : INK.stat, sw: 0.05 * size, r: h / 2 },
        T(tw / 2, baseline(y0, h, size), text, size, INK.soft, { anchor: "middle" }),
      ],
    };
  }
  if (b.k === "sep" && !b.text) {
    // 장면 나눔 — 가운데 작은 별 셋(✷ — 글꼴에 기대지 않게 선으로 그려요)
    return {
      ...base,
      n: 0,
      lineH: 0,
      minH: L,
      split: false,
      draw: (_f, _t, y0) => {
        const cy = y0 + L / 2;
        const r = 0.26 * fs;
        const col = "#999999";
        const sw = 0.05 * fs;
        return [-1.6 * fs, 0, 1.6 * fs].flatMap((dx) =>
          [0, 45, 90, 135].map((deg): Op => {
            const a = (deg * Math.PI) / 180;
            const cx = tw / 2 + dx;
            return { t: "line", x1: cx - r * Math.cos(a), y1: cy - r * Math.sin(a), x2: cx + r * Math.cos(a), y2: cy + r * Math.sin(a), color: col, sw };
          }),
        );
      },
    };
  }
  if (b.k === "sep" || b.k === "end") {
    const end = b.k === "end";
    const size = end ? fs : 0.8 * fs;
    const lh = end ? L : size * 1.6;
    const lines = W.wrap(b.text, tw * 0.9, size, "body");
    return {
      ...base,
      n: lines.length,
      lineH: lh,
      lead: (lh - size) / 2,
      draw: (from, to, y0) => {
        const ops: Op[] = [];
        for (let i = from; i < to; i++) ops.push(T(tw / 2, baseline(y0 + (i - from) * lh, lh, size), lines[i]!, size, end ? INK.text : INK.muted, { anchor: "middle", skew: end ? 10 : undefined }));
        return ops;
      },
    };
  }
  if (b.k === "dice") {
    const h = diceHeight(b, s.dice, fs, tw, W);
    return { ...base, n: 0, lineH: 0, minH: h, lead: 0, split: false, draw: (_f, _t, y0) => diceOps(b, s.dice, fs, tw, y0, bw, W, c.ink) };
  }
  // 나레이션
  const { lines, last } = W.wrapInfo(b.text, tw, fs, "body");
  return {
    ...base,
    n: lines.length,
    lineH: L,
    draw: (from, to, y0) => {
      const ops: Op[] = [];
      for (let i = from; i < to; i++) ops.push(...A(0, tw, baseline(y0 + (i - from) * L, L, fs), lines[i]!, fs, INK.narr, last[i]!));
      return ops;
    },
  };
}

/** 장 머리 — "제 N 장" + 장 제목 + 짧은 선 */
function chapHead(ch: Chapter, c: Ctx): { h: number; draw: (y0: number) => Op[] } {
  const { fs, tw, W } = c;
  const lab = 0.72 * fs;
  const ts = 1.65 * fs;
  const label = `제 ${ch.no} 장`;
  const titleLines = ch.title ? W.wrap(ch.title, tw * 0.9, ts, "body", true) : [label];
  const top = 0.3 * fs;
  const labH = ch.title ? lab * 1.6 + 0.3 * fs : 0;
  const tH = titleLines.length * ts * 1.3;
  const h = top + labH + tH + 0.7 * fs + 0.06 * fs;
  return {
    h,
    draw: (y0) => {
      const ops: Op[] = [];
      let y = y0 + top;
      if (ch.title) {
        ops.push({ t: "text", x: tw / 2, y: baseline(y, lab * 1.6, lab), s: label, size: lab, fam: "body", color: INK.muted, anchor: "middle" });
        y += labH;
      }
      titleLines.forEach((t, i) => ops.push({ t: "text", x: tw / 2, y: baseline(y + i * ts * 1.3, ts * 1.3, ts), s: t, size: ts, fam: "body", bold: true, color: INK.text, anchor: "middle" }));
      y += tH + 0.7 * fs;
      ops.push({ t: "line", x1: tw / 2 - 1.2 * fs, y1: y, x2: tw / 2 + 1.2 * fs, y2: y, color: "#333333", sw: 0.06 * fs });
      return ops;
    },
  };
}

/* ── 쪽 나누기 ────────────────────────────────────────── */

type RawPage = { ops: Op[]; chap: number; blank?: boolean };

export function geometry(s: BookSettings) {
  const { W, H } = pageSize(s);
  const tw = W - s.m_in - s.m_out;
  const th = H - s.m_top - s.m_bot;
  return { W, H, tw, th, fs: s.pt * PT };
}

/** 오른쪽 쪽(홀수)은 안쪽 여백이 왼쪽 · 왼쪽 쪽(짝수)은 오른쪽 */
export const sideOf = (n: number): "r" | "v" => (n % 2 === 1 ? "r" : "v");
export const marginsOf = (s: BookSettings, side: "r" | "v") => (side === "r" ? { ml: s.m_in, mr: s.m_out } : { ml: s.m_out, mr: s.m_in });

const shift = (ops: Op[], dx: number, dy: number): Op[] =>
  ops.map((o) => {
    if (o.t === "line") return { ...o, x1: o.x1 + dx, x2: o.x2 + dx, y1: o.y1 + dy, y2: o.y2 + dy };
    if (o.t === "circle") return { ...o, cx: o.cx + dx, cy: o.cy + dy };
    return { ...o, x: o.x + dx, y: o.y + dy };
  });

/**
 * 목차 한 쪽에 들어갈 줄 수 — 모양마다 줄 높이와 첫 쪽 머리 높이가 달라요(그리는 tocOps와 같은 식).
 * dots = 가운데 "목 차" + 점선 · classic = 굵은 위아래 선 · 큰 제목 · 목록은 아래쪽 오른편 · 줄마다 밑줄 ·
 * archive = 작은 머리 줄 · 번호 · 가는 선 · 목록이 아래쪽 · minimal = 가장자리 세로 제목 · A B C · 넓은 여백.
 */
export function tocRows(s: BookSettings) {
  const { th, fs } = geometry(s);
  const st = s.toc_style;
  if (st === "classic") {
    const rowH = fs * s.lh + 1.2 * fs;
    const headH = 2.6 * fs + 3 * fs * 1.2 + 2 * fs;
    return { rowH, headH, first: Math.max(1, Math.floor((th - headH - 0.6 * fs) / rowH)), next: Math.max(1, Math.floor((th - 1.2 * fs) / rowH)) };
  }
  if (st === "archive") {
    const rowH = fs * s.lh + 1.1 * fs;
    const headH = 0.75 * fs * 1.6 + 3 * fs;
    return { rowH, headH, first: Math.max(1, Math.floor((th - headH) / rowH)), next: Math.max(1, Math.floor((th - headH) / rowH)) };
  }
  if (st === "minimal") {
    const ts = 0.86 * fs;
    const rowH = ts * s.lh + 0.72 * fs * 1.5 + 1.4 * fs;
    const headH = th * 0.2;
    return { rowH, headH, first: Math.max(1, Math.floor((th - headH) / rowH)), next: Math.max(1, Math.floor((th - fs) / rowH)) };
  }
  const rowH = 0.95 * fs * s.lh + 0.55 * fs;
  const headH = 1.15 * fs * 1.6 + fs;
  return { rowH, headH, first: Math.max(1, Math.floor((th - headH) / rowH)), next: Math.max(1, Math.floor(th / rowH)) };
}

export function tocPageCount(s: BookSettings, nChap: number): number {
  if (!s.toc || nChap === 0) return 0;
  const r = tocRows(s);
  return nChap <= r.first ? 1 : 1 + Math.ceil((nChap - r.first) / r.next);
}

export function layoutBook(chapters: Chapter[], s: BookSettings, meta: BookMeta, measure: Measure, quotes: [string, string] = ["“", "”"]): Layout {
  const { W: pw, H: ph, tw, th, fs } = geometry(s);
  const L = fs * s.lh;
  const bw = s.color === "bw";
  const W = wrapper(measure);
  const c: Ctx = { s, fs, L, tw, bw, W, quotes, ink: meta.diceInk ?? DICE_INK_0 };

  const tocP = tocPageCount(s, chapters.length);
  const front = (s.title_pg ? 1 : 0) + (s.copy_pg ? 1 : 0) + tocP;
  let bodyStart = front + 1;
  if (s.chap_right && bodyStart % 2 === 0) bodyStart++;

  // 본문
  const raw: RawPage[] = [];
  let cur: RawPage = { ops: [], chap: 0 };
  let y = 0;
  /** 바로 위 덩어리(쪽이 바뀌면 없음) — "chap"이면 장 머리 바로 뒤 */
  let prev: Flow | "chap" | null = null;
  let blanks = 0;
  let diceAt: number | null = null;
  const chapStartIdx: number[] = [];
  const newPage = () => {
    cur = { ops: [], chap: cur.chap };
    raw.push(cur);
    y = 0;
    prev = null;
  };
  raw.push(cur);
  const empty = () => cur.ops.length === 0;
  /** 덩어리 사이 — 같은 종류 = s.same(2026-12-08 · 줄 간격보다 작으면 줄 간격) · 다른 종류 = s.gap(둘 다 바닥선 → 바닥선 · 품은 틈은 빼요) · 장 머리 뒤는 정해진 값 */
  const gapFor = (f: Flow) => {
    if (empty() || prev === null) return 0;
    if (prev === "chap") return 1.6 * fs;
    const pitch = prev.kind === f.kind ? Math.max(s.lh, s.same) : s.gap;
    return Math.max(0, (pitch - 1) * fs - prev.lead - f.lead);
  };

  chapters.forEach((ch, ci) => {
    if (s.chap_new && !empty()) newPage();
    if (s.chap_new && s.chap_right && sideOf(bodyStart + raw.length - 1) === "v") {
      cur.blank = true;
      blanks++;
      newPage();
    }
    cur.chap = ci;
    const head = chapHead(ch, c);
    const headGap = () => (empty() || prev === null || prev === "chap" ? 0 : Math.max(0.3 * fs, (s.gap - 1) * fs - prev.lead));
    if (!empty() && y + headGap() + head.h > th) newPage();
    chapStartIdx[ci] = raw.length - 1;
    const hy = y + headGap();
    cur.ops.push(...head.draw(hy));
    y = hy + head.h;
    prev = "chap";

    ch.blocks.forEach((b) => {
      const f = flowOf(b, c);
      if (b.k === "dice" && diceAt === null) diceAt = -1; // 놓을 때 쪽을 적어요
      let from = 0;
      for (let guard = 0; guard < 100000; guard++) {
        const g = gapFor(f);
        const rest = f.n - from;
        const need = Math.max(from === 0 ? f.minH : 0, f.padTop + rest * f.lineH + f.padBot);
        if (y + g + need <= th + 0.01) {
          cur.ops.push(...f.draw(from, f.n, y + g));
          y += g + need;
          prev = f;
          break;
        }
        if (f.split && f.lineH > 0) {
          const k = Math.floor((th - y - g - f.padTop - f.padBot + 0.01) / f.lineH);
          if (k >= 1 && k < rest && !(from === 0 && f.minH > f.padTop + k * f.lineH + f.padBot)) {
            cur.ops.push(...f.draw(from, from + k, y + g));
            from += k;
            newPage();
            continue;
          }
        }
        if (empty()) {
          // 빈 쪽에도 안 들어가는 덩어리(아주 작은 판형) — 그대로 놓고 다음으로
          cur.ops.push(...f.draw(from, f.n, y));
          y += need;
          prev = f;
          break;
        }
        newPage();
      }
      if (diceAt === -1) diceAt = bodyStart + raw.length - 1;
    });
  });
  if (raw.length > 1 && raw[raw.length - 1]!.ops.length === 0 && !raw[raw.length - 1]!.blank) raw.pop();

  const chapStart = chapStartIdx.map((i) => bodyStart + i);
  const pages: BookPage[] = [];
  const body = (n: number, p: RawPage): BookPage => {
    const side = sideOf(n);
    const { ml } = marginsOf(s, side);
    const ops = shift(p.ops, ml, s.m_top);
    if (p.blank) return { n, side, kind: "blank", ops: blankOps(pw, ph) };
    if (s.head) {
      const hs = 0.72 * fs;
      const hy = s.m_top * 0.42 + hs * 0.35;
      const ch = chapters[p.chap];
      const text = side === "r" ? ch?.title || `제 ${(ch?.no ?? 1)} 장` : meta.title;
      const t = W.fit(text, tw, hs, "body");
      ops.push(side === "r" ? { t: "text", x: pw - marginsOf(s, side).mr, y: hy, s: t, size: hs, fam: "body", color: INK.muted, anchor: "end" } : { t: "text", x: ml, y: hy, s: t, size: hs, fam: "body", color: INK.muted });
    }
    if (s.pno !== "none") {
      const ns = 0.76 * fs;
      const ny = ph - s.m_bot * 0.36 - ns * 0.15;
      if (s.pno === "center") ops.push({ t: "text", x: pw / 2, y: ny, s: String(n), size: ns, fam: "body", color: INK.soft, anchor: "middle" });
      else ops.push(side === "r" ? { t: "text", x: pw - marginsOf(s, side).mr, y: ny, s: String(n), size: ns, fam: "body", color: INK.soft, anchor: "end" } : { t: "text", x: ml, y: ny, s: String(n), size: ns, fam: "body", color: INK.soft });
    }
    return { n, side, kind: "body", ops, chap: p.chap };
  };

  // 앞부분
  let n = 1;
  if (s.title_pg) pages.push({ n, side: sideOf(n), kind: "title", ops: titleOps(meta, s, W, n++) });
  if (s.copy_pg) pages.push({ n, side: sideOf(n), kind: "copy", ops: copyOps(meta, s, W, n++) });
  for (let k = 0; k < tocP; k++) pages.push({ n, side: sideOf(n), kind: "toc", ops: tocOps(chapters, chapStart, s, W, k, n++, meta) });
  for (; n < bodyStart; n++) pages.push({ n, side: sideOf(n), kind: "blank", ops: blankOps(pw, ph) });
  raw.forEach((p) => pages.push(body(n++, p)));
  return { pages, bodyStart, chapStart, tocPages: tocP, blanks, diceAt };
}

export const SIZE_NAME: Record<string, string> = { a5: "A5", b6: "B6", shin: "신국판", p46: "46판", custom: "직접" };
export const round1 = (v: number) => Math.round(v * 10) / 10;
