/**
 * 그릴 것 목록(Op) → PDF 파일(F15 · pdf-lib + fontkit · 이 기기 안에서 만들어요 — 로그 · 사진을 어디에도 보내지 않아요).
 *
 * - 쪽 크기 = 판형 + 재단 여백(bleed) · 재단선을 넣으면 그 바깥에 재단선 자리를 더해요. TrimBox · BleedBox를 적어 둬요.
 * - 글꼴: 책 글꼴 · 본고딕의 쓰인 글자 범위 파일만 넣고(글자만 남겨 줄임 — subset), 내가 올린 글꼴은 그 파일을.
 * - 미리보기에만 쓰는 것(po — 백지 · 바코드 자리 · 안전영역)은 그리지 않아요.
 * 이 파일은 [PDF 내보내기]를 누를 때만 불러와요(무거워서 — BookPage의 import()).
 */

import fontkit from "@pdf-lib/fontkit";
import { clip, degrees, endPath, PDFDocument, popGraphicsState, pushGraphicsState, rectangle, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { BOOK_MARKS } from "@/lib/config/limits";
import { cropMarks, verticalChars } from "./cover";
import { inRanges, rulesFor, type CustomFont, type FaceRule } from "./fonts";
import type { Fam, Op } from "./types";
import { woffToSfnt } from "./woff";

const MM = 72 / 25.4;

/** 시트 하나 = PDF 한 쪽(낱장이면 한 쪽 · 스프레드 · 펼침 표지면 여러 쪽이 나란히) */
export type Sheet = {
  /** 판형 너비 · 높이(mm — 재단선 안) */
  w: number;
  h: number;
  /** 나란히 놓인 쪽들 — dx만큼 옮겨 그려요 */
  parts: { dx: number; ops: Op[] }[];
  /** 접는 선 자리(펼침 표지의 책등) — 재단선을 넣으면 위아래에 짧은 선 */
  folds?: number[];
};

export type PdfInput = {
  sheets: Sheet[];
  bleed: number;
  marks: boolean;
  title: string;
  fonts: FontSet;
  /** 표지 사진(키 → PNG / JPEG 바이트 · 이미 칸에 맞게 잘라 둠) */
  images: Record<string, { bytes: Uint8Array; png: boolean }>;
  onPage?: (done: number, total: number) => void;
  signal?: AbortSignal;
};

export type FontSet = { body: { rules: FaceRule[] } | { custom: CustomFont }; sans: { rules: FaceRule[] } };

/* ── 글꼴 ─────────────────────────────────────────────── */

const fileCache = new Map<string, Promise<Uint8Array>>();
function loadFile(url: string): Promise<Uint8Array> {
  let p = fileCache.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`font ${r.status}`);
        return r.arrayBuffer();
      })
      .then((b) => woffToSfnt(new Uint8Array(b)));
    fileCache.set(url, p);
    p.catch(() => fileCache.delete(url));
  }
  return p;
}

type Seg = { text: string; font: PDFFont };

class FontBank {
  private embedded = new Map<string, Promise<PDFFont>>();
  constructor(
    private doc: PDFDocument,
    private set: FontSet,
  ) {}

  private embed(key: string, bytes: () => Promise<Uint8Array>): Promise<PDFFont> {
    let p = this.embedded.get(key);
    if (!p) {
      p = bytes().then((b) => this.doc.embedFont(b, { subset: true }));
      this.embedded.set(key, p);
    }
    return p;
  }

  private ruleFont(rules: FaceRule[], bold: boolean, cp: number): { key: string; load: () => Promise<Uint8Array> } | null {
    const r = rulesFor(rules, bold).find((x) => inRanges(x.ranges, cp) && x.woff);
    return r ? { key: r.woff!, load: () => loadFile(r.woff!) } : null;
  }

  /** 글자마다 그릴 글꼴을 골라 같은 글꼴끼리 이어 붙여요 */
  async segments(text: string, fam: Fam, bold: boolean): Promise<Seg[]> {
    const out: { text: string; key: string; load: () => Promise<Uint8Array> }[] = [];
    for (const ch of text) {
      const cp = ch.codePointAt(0)!;
      let pick: { key: string; load: () => Promise<Uint8Array> } | null = null;
      if (fam === "body" && "custom" in this.set.body) {
        const c = this.set.body.custom;
        if (c.has(cp) || ch === " ") pick = { key: "custom", load: async () => c.bytes };
      } else if (fam === "body" && "rules" in this.set.body) pick = this.ruleFont(this.set.body.rules, bold, cp);
      if (!pick) pick = this.ruleFont(this.set.sans.rules, bold, cp);
      if (!pick && ch === " ") pick = out.at(-1) ?? null;
      if (!pick) continue; // 어느 글꼴에도 없는 글자는 빼요(content.ts가 먼저 걸러요)
      const last = out.at(-1);
      if (last && last.key === pick.key) last.text += ch;
      else out.push({ text: ch, key: pick.key, load: pick.load });
    }
    return Promise.all(out.map(async (s) => ({ text: s.text, font: await this.embed(s.key, s.load) })));
  }
}

/* ── 그리기 ───────────────────────────────────────────── */

function color(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  const n = m ? parseInt(m[1]!, 16) : 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

async function drawOps(page: PDFPage, ops: Op[], ox: number, oy: number, H: number, bank: FontBank, images: Map<string, PDFImage>) {
  const X = (x: number) => (ox + x) * MM;
  const Y = (y: number) => (H - (oy + y)) * MM;
  for (const o of ops) {
    if ("po" in o && o.po) continue;
    if (o.t === "rect") {
      const common = { x: X(o.x), y: Y(o.y + o.h), width: o.w * MM, height: o.h * MM };
      const border = o.stroke ? { borderColor: color(o.stroke), borderWidth: (o.sw ?? 0.2) * MM, borderOpacity: o.strokeOpacity ?? 1, borderDashArray: o.dash?.map((d) => d * MM) } : {};
      const fill = o.fill ? { color: color(o.fill), opacity: o.fillOpacity ?? 1 } : {};
      if (o.r && o.r > 0) {
        const r = Math.min(o.r, o.h / 2, o.w / 2) * MM;
        const w = o.w * MM;
        const h = o.h * MM;
        const path = `M ${r} 0 L ${w - r} 0 A ${r} ${r} 0 0 1 ${w} ${r} L ${w} ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h} L ${r} ${h} A ${r} ${r} 0 0 1 0 ${h - r} L 0 ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`;
        page.drawSvgPath(path, { x: X(o.x), y: Y(o.y), ...(o.fill ? { color: color(o.fill), opacity: o.fillOpacity ?? 1 } : {}), ...(o.stroke ? { borderColor: color(o.stroke), borderWidth: (o.sw ?? 0.2) * MM, borderOpacity: o.strokeOpacity ?? 1 } : {}) });
      } else page.drawRectangle({ ...common, ...fill, ...border });
      continue;
    }
    if (o.t === "line") {
      page.drawLine({ start: { x: X(o.x1), y: Y(o.y1) }, end: { x: X(o.x2), y: Y(o.y2) }, thickness: o.sw * MM, color: color(o.color), dashArray: o.dash?.map((d) => d * MM) });
      continue;
    }
    if (o.t === "circle") {
      page.drawCircle({ x: X(o.cx), y: Y(o.cy), size: o.r * MM, borderColor: color(o.stroke), borderWidth: o.sw * MM, borderDashArray: o.dash?.map((d) => d * MM) });
      continue;
    }
    if (o.t === "image") {
      const img = images.get(o.key);
      if (!img) continue;
      page.pushOperators(pushGraphicsState(), rectangle(X(o.x), Y(o.y + o.h), o.w * MM, o.h * MM), clip(), endPath());
      page.drawImage(img, { x: X(o.x), y: Y(o.y + o.h), width: o.w * MM, height: o.h * MM });
      page.pushOperators(popGraphicsState());
      continue;
    }
    // 글
    const size = o.size * MM;
    if (o.vertical) {
      for (const c of verticalChars(o.s, o.x, o.y, o.size)) {
        const segs = await bank.segments(c.ch, o.fam, !!o.bold);
        const w = segs.reduce((a, s) => a + s.font.widthOfTextAtSize(s.text, size), 0);
        let x = X(c.x) - w / 2;
        for (const s of segs) {
          page.drawText(s.text, { x, y: Y(c.y), size, font: s.font, color: color(o.color), opacity: o.opacity ?? 1 });
          x += s.font.widthOfTextAtSize(s.text, size);
        }
      }
      continue;
    }
    if (!o.s) continue;
    const segs = await bank.segments(o.s, o.fam, !!o.bold);
    const width = segs.reduce((a, s) => a + s.font.widthOfTextAtSize(s.text, size), 0);
    let x = X(o.x) - (o.anchor === "middle" ? width / 2 : o.anchor === "end" ? width : 0);
    const y = Y(o.y);
    for (const s of segs) {
      page.drawText(s.text, { x, y, size, font: s.font, color: color(o.color), opacity: o.opacity ?? 1, ...(o.skew ? { xSkew: degrees(o.skew) } : {}) });
      x += s.font.widthOfTextAtSize(s.text, size);
    }
  }
}

/** 시트들 → PDF 바이트 */
export async function makePdf(input: PdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(input.title);
  doc.setCreator("my-home");
  doc.setProducer("pdf-lib");
  const bank = new FontBank(doc, input.fonts);
  const images = new Map<string, PDFImage>();
  for (const [k, v] of Object.entries(input.images)) images.set(k, v.png ? await doc.embedPng(v.bytes) : await doc.embedJpg(v.bytes));

  const b = input.bleed;
  const e = input.marks ? Math.max(b, BOOK_MARKS.offsetMin) + BOOK_MARKS.len + BOOK_MARKS.slug : b;
  for (let i = 0; i < input.sheets.length; i++) {
    if (input.signal?.aborted) throw new DOMException("aborted", "AbortError");
    const sh = input.sheets[i]!;
    const Wm = sh.w + 2 * e;
    const Hm = sh.h + 2 * e;
    const page = doc.addPage([Wm * MM, Hm * MM]);
    page.setBleedBox((e - b) * MM, (e - b) * MM, (sh.w + 2 * b) * MM, (sh.h + 2 * b) * MM);
    page.setTrimBox(e * MM, e * MM, sh.w * MM, sh.h * MM);
    for (const part of sh.parts) await drawOps(page, part.ops, e + part.dx, e, Hm, bank, images);
    if (input.marks) {
      const marks = cropMarks(e, e, sh.w, sh.h, b, BOOK_MARKS.offsetMin, BOOK_MARKS.len);
      for (const x of sh.folds ?? []) {
        const off = Math.max(b, BOOK_MARKS.offsetMin);
        marks.push({ t: "line", x1: e + x, y1: e - off - BOOK_MARKS.len, x2: e + x, y2: e - off, color: "#000000", sw: 0.15, dash: [0.6, 0.4] });
        marks.push({ t: "line", x1: e + x, y1: e + sh.h + off, x2: e + x, y2: e + sh.h + off + BOOK_MARKS.len, color: "#000000", sw: 0.15, dash: [0.6, 0.4] });
      }
      await drawOps(page, marks, 0, 0, Hm, bank, images);
    }
    input.onPage?.(i + 1, input.sheets.length);
    if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0)); // 화면이 멈추지 않게 숨 돌리기
  }
  return doc.save();
}
