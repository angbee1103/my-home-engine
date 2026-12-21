/**
 * 리플레이북 앞부분 쪽 — 백지 · 속표지 · 판권 · 목차(F15 · 시안 9-7). 쪽 나누기(layout.ts)가 불러 써요.
 * F23 가-10에서 layout.ts를 나눴어요.
 */

import { type BookSettings } from "./settings";
import type { Chapter } from "./content";
import type { Op } from "./types";
import { INK, SIZE_NAME, baseline, geometry, marginsOf, round1, sideOf, tocRows, wrapper, type BookMeta } from "./layout";

/* ── 앞부분 쪽 ────────────────────────────────────────── */

export function blankOps(pw: number, ph: number): Op[] {
  return [{ t: "text", x: pw / 2, y: ph * 0.48, s: "백지", size: 3, fam: "sans", color: "#bbbbbb", anchor: "middle", po: true }];
}

export function bodyBox(s: BookSettings, n: number) {
  const { tw, th } = geometry(s);
  const { ml } = marginsOf(s, sideOf(n));
  return { x: ml, y: s.m_top, tw, th };
}

export function titleOps(meta: BookMeta, s: BookSettings, W: ReturnType<typeof wrapper>, n: number): Op[] {
  const { fs } = geometry(s);
  const b = bodyBox(s, n);
  const ts = 2 * fs;
  const lines = W.wrap(meta.title || " ", b.tw, ts, "body", true);
  const ops: Op[] = [];
  let y = b.y + b.th * 0.28;
  for (const t of lines) {
    ops.push({ t: "text", x: b.x + b.tw / 2, y: baseline(y, ts * 1.35, ts), s: t, size: ts, fam: "body", bold: true, color: INK.text, anchor: "middle" });
    y += ts * 1.35;
  }
  const ss = 0.9 * fs;
  for (const t of [meta.sub, meta.vol].filter((x): x is string => !!x)) {
    y += fs * (t === meta.vol ? 0.6 : 1);
    for (const l of W.wrap(t, b.tw, ss, "body")) {
      ops.push({ t: "text", x: b.x + b.tw / 2, y: baseline(y, ss * 1.6, ss), s: l, size: ss, fam: "body", color: INK.soft, anchor: "middle" });
      y += ss * 1.6;
    }
  }
  return ops;
}

export function copyLines(meta: BookMeta, sizeText: string): string[] {
  return [
    "발행  개인 소장용 · 비매품",
    ...(meta.author.trim() ? [`글  ${meta.author.trim()}`] : []),
    ...(meta.date.trim() ? [`발행일  ${meta.date.trim()}`] : []),
    `원본  ${meta.from}`,
    `글꼴  ${meta.fontName}`,
    `판형  ${sizeText}`,
  ];
}

export function copyOps(meta: BookMeta, s: BookSettings, W: ReturnType<typeof wrapper>, n: number): Op[] {
  const { fs, W: pw, H: ph } = geometry(s);
  const b = bodyBox(s, n);
  const size = 0.74 * fs;
  const lh = size * 1.9;
  const sizeText = `${s.size === "custom" ? "직접" : SIZE_NAME[s.size]} ${round1(pw)}×${round1(ph)}mm`;
  const lines = copyLines(meta, sizeText).flatMap((l) => W.wrap(l, b.tw, size, "body"));
  const top = b.y + b.th - lines.length * lh;
  return lines.map((t, i) => ({ t: "text", x: b.x, y: baseline(top + i * lh, lh, size), s: t, size, fam: "body", color: INK.soft }));
}

/** 작은 별(✦ 자리 — 글꼴에 기대지 않게 선 넷으로) */
export function starOps(cx: number, cy: number, r: number, color: string, sw: number): Op[] {
  return [0, 45, 90, 135].map((deg): Op => {
    const a = (deg * Math.PI) / 180;
    const k = deg % 90 === 0 ? 1 : 0.5;
    return { t: "line", x1: cx - r * k * Math.cos(a), y1: cy - r * k * Math.sin(a), x2: cx + r * k * Math.cos(a), y2: cy + r * k * Math.sin(a), color, sw };
  });
}

const two = (n: number) => String(n).padStart(2, "0");

export function tocOps(chapters: Chapter[], chapStart: number[], s: BookSettings, W: ReturnType<typeof wrapper>, k: number, n: number, meta: BookMeta): Op[] {
  const { fs } = geometry(s);
  const b = bodyBox(s, n);
  const r = tocRows(s);
  const ops: Op[] = [];
  const from = k === 0 ? 0 : r.first + (k - 1) * r.next;
  const count = k === 0 ? r.first : r.next;
  const rows = chapters.slice(from, from + count).map((ch, j) => ({ ch, i: from + j, pno: String(chapStart[from + j] ?? "") }));
  const st = s.toc_style;
  const text = (x: number, y: number, str: string, size: number, color: string, more: Partial<Extract<Op, { t: "text" }>> = {}): Op => ({ t: "text", x, y, s: str, size, fam: "body", color, ...more });

  if (st === "classic") {
    // 굵은 위아래 선 · 오른쪽 위 별 · 큰 제목(첫 쪽) · 목록은 아래쪽, 왼쪽 30%를 비우고 · 줄마다 밑줄(마지막 줄은 없음)
    const sw = 0.12 * fs;
    ops.push({ t: "line", x1: b.x, y1: b.y, x2: b.x + b.tw, y2: b.y, color: INK.text, sw });
    ops.push({ t: "line", x1: b.x, y1: b.y + b.th, x2: b.x + b.tw, y2: b.y + b.th, color: INK.text, sw });
    ops.push(...starOps(b.x + b.tw - 0.6 * fs, b.y + 1.4 * fs, 0.45 * fs, INK.text, 0.06 * fs));
    if (k === 0) {
      const ts = 3 * fs;
      ops.push(text(b.x, baseline(b.y + 2.6 * fs, ts * 1.2, ts), W.fit("목차", b.tw * 0.8, ts, "body"), ts, INK.text));
    }
    const lx = b.x + b.tw * 0.3;
    const lw = b.tw * 0.7;
    const size = fs;
    let y = b.y + b.th - 0.6 * fs - rows.length * r.rowH;
    rows.forEach((row, j) => {
      const pw = W.width(row.pno, size, "body", true);
      const label = W.fit(row.ch.title || `제 ${row.ch.no} 장`, lw - pw - 1.2 * size, size, "body", true);
      const by = baseline(y, r.rowH, size);
      ops.push(text(lx + 0.3 * size, by, label, size, INK.text, { bold: true }));
      ops.push(text(lx + lw - 0.3 * size, by, row.pno, size, INK.text, { bold: true, anchor: "end" }));
      if (j < rows.length - 1) ops.push({ t: "line", x1: lx, y1: y + r.rowH, x2: lx + lw, y2: y + r.rowH, color: INK.stat, sw: 0.05 * fs });
      y += r.rowH;
    });
    return ops;
  }

  if (st === "archive") {
    // 작은 머리 줄(번호 · 목차 — 책 제목) · 목록은 아래쪽에 · 줄마다 위에 가는 선 · 번호 01 · 제목 굵게 · 쪽 번호
    const hs = 0.75 * fs;
    const hy = baseline(b.y, hs * 1.6, hs);
    ops.push(text(b.x, hy, k === 0 ? "00.0" : `00.${k}`, hs, INK.muted));
    ops.push(text(b.x + 4 * fs, hy, W.fit(`목차 — ${meta.title}`, b.tw - 4 * fs, hs, "body"), hs, INK.muted));
    const size = 0.95 * fs;
    const nw = 2.4 * size;
    let y = b.y + b.th - rows.length * r.rowH;
    rows.forEach((row) => {
      const pw = W.width(row.pno, 0.85 * size, "body", false);
      const by = baseline(y, r.rowH, size);
      ops.push({ t: "line", x1: b.x, y1: y, x2: b.x + b.tw, y2: y, color: INK.stat, sw: 0.05 * fs });
      ops.push(text(b.x, by, two(row.ch.no), size, INK.text));
      ops.push(text(b.x + nw, by, W.fit(row.ch.title || `제 ${row.ch.no} 장`, b.tw - nw - pw - 1.2 * size, size, "body", true), size, INK.text, { bold: true }));
      ops.push(text(b.x + b.tw, by, row.pno, 0.85 * size, INK.text, { anchor: "end" }));
      y += r.rowH;
    });
    return ops;
  }

  if (st === "minimal") {
    // 가장자리(바깥쪽)에 세로 제목 · 목록은 위에서 20% 아래부터 · 넓은 여백 · A B C · 제목 굵게 + "N쪽"
    const vs = 0.7 * fs;
    const outer = sideOf(n) === "r" ? b.x + b.tw - vs * 0.6 : b.x + vs * 0.6;
    const side = [...`${meta.title} · 목차`];
    const room = Math.max(1, Math.floor(b.th / (vs * 1.08)));
    ops.push(text(outer, b.y, (side.length > room ? [...side.slice(0, room - 1), "…"] : side).join(""), vs, INK.muted, { vertical: true }));
    const lx = b.x + b.tw * 0.12;
    const lw = b.tw * 0.66;
    const ts = 0.86 * fs;
    const ss = 0.72 * fs;
    let y = b.y + (k === 0 ? r.headH : fs);
    rows.forEach((row) => {
      const by = baseline(y, ts * s.lh, ts);
      ops.push(text(lx, by, String.fromCharCode(65 + (row.i % 26)), ss, INK.muted));
      ops.push(text(lx + 2 * fs, by, W.fit(row.ch.title || `제 ${row.ch.no} 장`, lw - 2 * fs, ts, "body", true), ts, INK.text, { bold: true }));
      ops.push(text(lx + 2 * fs, baseline(y + ts * s.lh, ss * 1.5, ss), `${row.pno}쪽`, ss, INK.muted));
      y += r.rowH;
    });
    return ops;
  }

  // 점선(처음 모양)
  let y = b.y;
  if (k === 0) {
    const hs = 1.15 * fs;
    ops.push(text(b.x + b.tw / 2, baseline(y, hs * 1.6, hs), "목 차", hs, INK.text, { bold: true, anchor: "middle" }));
    y += r.headH;
  }
  const size = 0.95 * fs;
  rows.forEach((row) => {
    const label = `제 ${row.ch.no} 장${row.ch.title ? ` · ${row.ch.title}` : ""}`;
    const pw = W.width(row.pno, size, "body", false);
    const t = W.fit(label, b.tw - pw - 4 * size, size, "body");
    const lw = W.width(t, size, "body", false);
    const by = baseline(y, size * s.lh, size);
    ops.push(text(b.x, by, t, size, INK.text));
    ops.push({ t: "line", x1: b.x + lw + 0.5 * size, y1: by - 0.2 * size, x2: b.x + b.tw - pw - 0.5 * size, y2: by - 0.2 * size, color: INK.stat, sw: 0.06 * size, dash: [0.1 * size, 0.35 * size] });
    ops.push(text(b.x + b.tw, by, row.pno, size, INK.text, { anchor: "end" }));
    y += r.rowH;
  });
  return ops;
}
