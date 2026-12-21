/**
 * 윈도우 커서 파일(.cur · 움직이는 .ani)을 PNG로 바꿔요 — 브라우저가 올리기 **전에** 해요(B10 뒤 커서 고침 · 확정 2026-12-12 · 25-B10 기록 9장).
 *
 * - 브라우저는 .cur · .ani를 그림으로 못 보여 줘요(.ani는 어느 브라우저도). 그래서 그림(PNG)으로 바꾼 뒤 보통 그림처럼 올려요.
 *   서버는 지금처럼 그림 네 형식(IMG_TYPES)만 받아요 — 받는 문을 넓히지 않아요(보안 칸이 그대로).
 * - 움직이는 커서(.ani)는 움직이는 PNG(APNG)로 — 장마다 보여 주는 시간 · 차례(seq)를 그대로 옮겨요.
 * - 파일 안의 "누르는 점"(hotspot)도 읽어서 돌려줘요(그림 가로 · 세로에 대한 비율 0 ~ 1) — 설정의 누르는 점을 맞추는 데 써요.
 * - 한 파일에 크기가 여럿이면 가장 큰 것(같으면 색이 더 많은 것)을 골라요.
 * - 안에 든 그림이 PNG이면 그 바이트를 그대로 써요(움직이는 커서면 장들의 머리가 같아야 해요 — 다르면 못 읽음으로).
 *
 * 라이브러리 없이 바이트만 보는 순수한 계산이에요(압축만 브라우저 · Node에 다 있는 CompressionStream). 단위 시험: tests/unit/cursor-file.test.ts
 */

import { CURSOR_FILE } from "@/lib/config/limits";
import { crc32 } from "./zip";

export type CursorFail = "not_cursor" | "broken" | "too_big" | "unsupported";
export type CursorPng = {
  png: Uint8Array;
  w: number;
  h: number;
  /** 누르는 점(가로 · 세로에 대한 비율 — 0 ~ 1) */
  hot: [number, number];
  /** 장 수(1 = 멈춘 그림) */
  steps: number;
};

const u16 = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8);
const u32 = (b: Uint8Array, i: number) => (b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16)) + ((b[i + 3]! << 24) >>> 0);
const i32 = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16) | (b[i + 3]! << 24);
const u32be = (b: Uint8Array, i: number) => ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!;
const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const isPng = (b: Uint8Array) => b.length >= 8 && PNG_SIG.every((x, k) => b[k] === x);

class Bad extends Error {
  constructor(readonly why: CursorFail) {
    super(why);
  }
}
const bad = (why: CursorFail): never => {
  throw new Bad(why);
};

/** 파일 이름 · 앞 바이트로 커서 파일인가(고르는 칸이 바꿀지 정하려고) */
export function looksLikeCursor(name: string, head: Uint8Array): boolean {
  const lower = name.toLowerCase();
  if (CURSOR_FILE.exts.some((e) => lower.endsWith(e))) return true;
  if (head.length >= 12 && ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 4) === "ACON") return true;
  return head.length >= 4 && head[0] === 0 && head[1] === 0 && head[2] === 2 && head[3] === 0;
}

/* ── 그림 한 장(.cur · .ico 안의 한 크기) ─────────────────── */

type Frame =
  | { kind: "rgba"; w: number; h: number; data: Uint8Array }
  | { kind: "png"; w: number; h: number; bytes: Uint8Array };

type Icon = { frame: Frame; hot: [number, number] | null };

/** .cur · .ico 한 파일 → 가장 큰 그림 하나 + 누르는 점(px) */
function readIcon(b: Uint8Array): Icon {
  if (b.length < 6 || u16(b, 0) !== 0) bad("not_cursor");
  const type = u16(b, 2);
  if (type !== 1 && type !== 2) bad("not_cursor");
  const n = u16(b, 4);
  if (n < 1 || 6 + n * 16 > b.length) bad("broken");
  let best: { i: number; area: number; depth: number } | null = null;
  for (let i = 0; i < n; i++) {
    const at = 6 + i * 16;
    const size = u32(b, at + 8);
    const off = u32(b, at + 12);
    if (off + size > b.length || size < 8) bad("broken");
    const data = b.subarray(off, off + size);
    let w: number;
    let h: number;
    let depth: number;
    if (isPng(data)) {
      if (data.length < 26) bad("broken");
      w = u32be(data, 16);
      h = u32be(data, 20);
      depth = data[24]! * 4;
    } else {
      if (data.length < 40) bad("broken");
      w = i32(data, 4);
      h = b[at + 1] || 256;
      depth = u16(data, 14);
    }
    const area = w * h;
    if (!best || area > best.area || (area === best.area && depth > best.depth)) best = { i, area, depth };
  }
  const at = 6 + best!.i * 16;
  const data = b.subarray(u32(b, at + 12), u32(b, at + 12) + u32(b, at + 8));
  const frame = isPng(data) ? pngFrame(data) : dibFrame(data, b[at + 1] || 256);
  const hot: [number, number] | null = type === 2 ? [Math.min(u16(b, at + 4), frame.w - 1), Math.min(u16(b, at + 6), frame.h - 1)] : null;
  return { frame, hot };
}

function sideOk(w: number, h: number) {
  if (w < 1 || h < 1) bad("broken");
  if (w > CURSOR_FILE.side || h > CURSOR_FILE.side) bad("too_big");
}

function pngFrame(data: Uint8Array): Frame {
  if (data.length < 33 || ascii(data, 12, 4) !== "IHDR") bad("broken");
  const w = u32be(data, 16);
  const h = u32be(data, 20);
  sideOk(w, h);
  return { kind: "png", w, h, bytes: data };
}

/** BMP(머리 없는 DIB) 그림 → RGBA. 아래 줄부터 · 그 뒤에 투명 가림판(AND, 1비트)이 붙어요 */
function dibFrame(d: Uint8Array, dirH: number): Frame {
  const hs = u32(d, 0);
  if (hs < 40 || hs > d.length) bad("broken");
  const w = i32(d, 4);
  const rawH = i32(d, 8);
  const bpp = u16(d, 14);
  const comp = u32(d, 16);
  const clrUsed = u32(d, 32);
  const half = Math.abs(rawH) >> 1;
  const h = half > 0 ? half : dirH;
  sideOk(w, h);
  if (comp !== 0) bad("unsupported");
  if (![1, 4, 8, 16, 24, 32].includes(bpp)) bad("unsupported");
  const topDown = rawH < 0;
  let at = hs;
  const pal: number[][] = [];
  if (bpp <= 8) {
    const count = clrUsed || 1 << bpp;
    if (at + count * 4 > d.length) bad("broken");
    for (let k = 0; k < count; k++) pal.push([d[at + k * 4 + 2]!, d[at + k * 4 + 1]!, d[at + k * 4]!]);
    at += count * 4;
  }
  const stride = ((w * bpp + 31) >> 5) * 4;
  const xorAt = at;
  if (xorAt + stride * h > d.length) bad("broken");
  const maskStride = ((w + 31) >> 5) * 4;
  const maskAt = xorAt + stride * h;
  const hasMask = maskAt + maskStride * h <= d.length;
  const out = new Uint8Array(w * h * 4);
  let anyAlpha = false;
  if (bpp === 32) {
    for (let r = 0; r < h && !anyAlpha; r++) for (let x = 0; x < w; x++) if (d[xorAt + r * stride + x * 4 + 3]) anyAlpha = true;
  }
  for (let r = 0; r < h; r++) {
    const y = topDown ? r : h - 1 - r;
    const row = xorAt + r * stride;
    for (let x = 0; x < w; x++) {
      let R = 0;
      let G = 0;
      let B = 0;
      let A = 255;
      let index = -1;
      if (bpp === 32) {
        B = d[row + x * 4]!;
        G = d[row + x * 4 + 1]!;
        R = d[row + x * 4 + 2]!;
        if (anyAlpha) A = d[row + x * 4 + 3]!;
      } else if (bpp === 24) {
        B = d[row + x * 3]!;
        G = d[row + x * 3 + 1]!;
        R = d[row + x * 3 + 2]!;
      } else if (bpp === 16) {
        const v = u16(d, row + x * 2);
        R = (((v >> 10) & 31) * 255) / 31;
        G = (((v >> 5) & 31) * 255) / 31;
        B = ((v & 31) * 255) / 31;
      } else {
        const bit = x * bpp;
        const byte = d[row + (bit >> 3)]!;
        index = (byte >> (8 - bpp - (bit & 7))) & ((1 << bpp) - 1);
        const c = pal[index] ?? [0, 0, 0];
        R = c[0]!;
        G = c[1]!;
        B = c[2]!;
      }
      if (!(bpp === 32 && anyAlpha) && hasMask) {
        const m = (d[maskAt + r * maskStride + (x >> 3)]! >> (7 - (x & 7))) & 1;
        if (m) {
          // 가림판 1 + 색 0 = 투명 · 가림판 1 + 색 있음 = 윈도우에서 "바탕 뒤집기" — 브라우저는 못 해서 검은 점으로
          const lit = index >= 0 ? index !== 0 : R | G | B;
          if (lit) {
            R = 0;
            G = 0;
            B = 0;
          } else A = 0;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = R;
      out[o + 1] = G;
      out[o + 2] = B;
      out[o + 3] = A;
    }
  }
  return { kind: "rgba", w, h, data: out };
}

/* ── 움직이는 커서(.ani — RIFF ACON) ─────────────────────── */

type Ani = { icons: Icon[]; steps: { frame: number; jiffies: number }[] };

function readAni(b: Uint8Array): Ani {
  const end = Math.min(b.length, 8 + u32(b, 4));
  let rate = 0;
  let nSteps = 0;
  let flags = 0;
  let rates: number[] | null = null;
  let seq: number[] | null = null;
  let sawHead = false;
  const icons: Icon[] = [];
  const walk = (from: number, to: number, inFram: boolean) => {
    let i = from;
    while (i + 8 <= to) {
      const id = ascii(b, i, 4);
      const len = u32(b, i + 4);
      const body = i + 8;
      if (body + len > to) bad("broken");
      if (inFram) {
        if (id === "icon") {
          if (icons.length >= CURSOR_FILE.steps) bad("too_big");
          icons.push(readIcon(b.subarray(body, body + len)));
        }
      } else if (id === "anih") {
        if (len < 36) bad("broken");
        nSteps = u32(b, body + 8);
        rate = u32(b, body + 28);
        flags = u32(b, body + 32);
        sawHead = true;
      } else if (id === "rate" || id === "seq ") {
        const list: number[] = [];
        for (let k = 0; k + 4 <= len; k += 4) list.push(u32(b, body + k));
        if (id === "rate") rates = list;
        else seq = list;
      } else if (id === "LIST" && len >= 4 && ascii(b, body, 4) === "fram") {
        walk(body + 4, body + len, true);
      }
      i = body + len + (len & 1);
    }
  };
  walk(12, end, false);
  if (!sawHead) bad("broken");
  if (!(flags & 1)) bad("unsupported"); // 그림이 .ico 모양이 아닌 옛 방식
  if (icons.length === 0) bad("broken");
  const count = seq ? (seq as number[]).length : nSteps || icons.length;
  if (count < 1) bad("broken");
  if (count > CURSOR_FILE.steps) bad("too_big");
  const steps: Ani["steps"] = [];
  for (let k = 0; k < count; k++) {
    const frame = seq ? (seq as number[])[k]! : k;
    if (frame >= icons.length) bad("broken");
    const j = (rates as number[] | null)?.[k] ?? rate;
    steps.push({ frame, jiffies: Math.max(CURSOR_FILE.jiffyMin, Math.min(0xffff, j || 0)) });
  }
  return { icons, steps };
}

/* ── PNG 만들기 ─────────────────────────────────────────── */

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let k = 0; k < 4; k++) out[4 + k] = type.charCodeAt(k);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function rgbaIhdr(w: number, h: number): Uint8Array {
  const d = new Uint8Array(13);
  const dv = new DataView(d.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  d[8] = 8; // 8비트
  d[9] = 6; // RGBA
  return d;
}

async function rgbaIdat(f: { w: number; h: number; data: Uint8Array }): Promise<Uint8Array> {
  const row = f.w * 4;
  const raw = new Uint8Array((row + 1) * f.h);
  for (let y = 0; y < f.h; y++) raw.set(f.data.subarray(y * row, (y + 1) * row), y * (row + 1) + 1);
  return deflate(raw);
}

/** PNG 바이트 → 머리(IHDR 내용) · 그림 칸(IDAT 내용을 이어 붙인 것). 색판(PLTE) 같은 칸이 있으면 null(장끼리 못 섞어요) */
function pngParts(b: Uint8Array): { ihdr: Uint8Array; idat: Uint8Array } | null {
  let i = 8;
  let ihdr: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  while (i + 12 <= b.length) {
    const len = u32be(b, i);
    const type = ascii(b, i + 4, 4);
    if (i + 12 + len > b.length) return null;
    const body = b.subarray(i + 8, i + 8 + len);
    if (type === "IHDR") ihdr = body;
    else if (type === "IDAT") idat.push(body);
    else if (type === "PLTE" || type === "tRNS" || type === "acTL") return null;
    if (type === "IEND") break;
    i += 12 + len;
  }
  return ihdr && idat.length ? { ihdr, idat: concat(idat) } : null;
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, k) => x === b[k]);

async function stillPng(f: Frame): Promise<Uint8Array> {
  if (f.kind === "png") return f.bytes;
  return concat([Uint8Array.from(PNG_SIG), chunk("IHDR", rgbaIhdr(f.w, f.h)), chunk("IDAT", await rgbaIdat(f)), chunk("IEND", new Uint8Array(0))]);
}

/** 장마다 머리 · 그림 칸 → 움직이는 PNG(APNG) */
async function animPng(ani: Ani): Promise<{ png: Uint8Array; w: number; h: number }> {
  const frames = ani.icons.map((x) => x.frame);
  const w = frames[0]!.w;
  const h = frames[0]!.h;
  if (frames.some((f) => f.w !== w || f.h !== h)) bad("unsupported");
  if (ani.steps.length * w * h > CURSOR_FILE.work) bad("too_big");
  const allRgba = frames.every((f) => f.kind === "rgba");
  const allPng = frames.every((f) => f.kind === "png");
  if (!allRgba && !allPng) bad("unsupported");
  let ihdr: Uint8Array;
  const data: Uint8Array[] = [];
  if (allRgba) {
    ihdr = rgbaIhdr(w, h);
    for (const f of frames) data.push(await rgbaIdat(f as Extract<Frame, { kind: "rgba" }>));
  } else {
    const parts = frames.map((f) => pngParts((f as Extract<Frame, { kind: "png" }>).bytes));
    if (parts.some((p) => !p) || parts.some((p) => !sameBytes(p!.ihdr, parts[0]!.ihdr))) bad("unsupported");
    ihdr = parts[0]!.ihdr;
    for (const p of parts) data.push(p!.idat);
  }
  const out: Uint8Array[] = [Uint8Array.from(PNG_SIG), chunk("IHDR", ihdr)];
  const actl = new Uint8Array(8);
  new DataView(actl.buffer).setUint32(0, ani.steps.length); // 장 수 · 되풀이 0 = 끝없이
  out.push(chunk("acTL", actl));
  let sn = 0;
  ani.steps.forEach((s, k) => {
    const fc = new Uint8Array(26);
    const dv = new DataView(fc.buffer);
    dv.setUint32(0, sn++);
    dv.setUint32(4, w);
    dv.setUint32(8, h);
    dv.setUint16(20, s.jiffies);
    dv.setUint16(22, 60);
    fc[24] = 1; // 다음 장 전에 비우기
    fc[25] = 0; // 덮어 그리기
    out.push(chunk("fcTL", fc));
    const body = data[s.frame]!;
    if (k === 0) out.push(chunk("IDAT", body));
    else {
      const fd = new Uint8Array(4 + body.length);
      new DataView(fd.buffer).setUint32(0, sn++);
      fd.set(body, 4);
      out.push(chunk("fdAT", fd));
    }
  });
  out.push(chunk("IEND", new Uint8Array(0)));
  return { png: concat(out), w, h };
}

const ratio = (hot: [number, number] | null, w: number, h: number): [number, number] =>
  hot ? [Math.round((hot[0] / w) * 1000) / 1000, Math.round((hot[1] / h) * 1000) / 1000] : [0, 0];

/** .cur · .ani 바이트 → PNG(움직이면 APNG) + 누르는 점 */
export async function cursorToPng(bytes: Uint8Array): Promise<{ ok: true; value: CursorPng } | { ok: false; why: CursorFail }> {
  try {
    if (bytes.length > CURSOR_FILE.maxBytes) bad("too_big");
    if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "ACON") {
      const ani = readAni(bytes);
      const first = ani.icons[ani.steps[0]!.frame]!;
      if (ani.steps.length === 1) {
        const f = first.frame;
        return { ok: true, value: { png: await stillPng(f), w: f.w, h: f.h, hot: ratio(first.hot, f.w, f.h), steps: 1 } };
      }
      const { png, w, h } = await animPng(ani);
      return { ok: true, value: { png, w, h, hot: ratio(first.hot, w, h), steps: ani.steps.length } };
    }
    const icon = readIcon(bytes);
    const f = icon.frame;
    return { ok: true, value: { png: await stillPng(f), w: f.w, h: f.h, hot: ratio(icon.hot, f.w, f.h), steps: 1 } };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, why: e.why };
    return { ok: false, why: "broken" };
  }
}
