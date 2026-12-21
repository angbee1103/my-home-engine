import { readFileSync, writeFileSync } from "node:fs";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { PEOPLE } from "@/lib/data/fake/seed";
import { SEED_SESSION } from "@/lib/data/fake/seedSessions";
import { _resetAllForTests, clearPasses, setSession } from "@/lib/data/fake/store";
import { bookContent } from "@/lib/book/content";
import { parseRanges, rulesFor, inRanges, type FaceRule } from "@/lib/book/fonts";
import type { BookMeta } from "@/lib/book/layout";
import { makePdf } from "@/lib/book/pdf";
import { outFiles, planBook } from "@/lib/book/plan";
import { BOOK_DEFAULT, newPieces, type BookSettings, type CoverState } from "@/lib/book/settings";
import { sheetsFor } from "@/lib/book/sheets";
import type { Measure } from "@/lib/book/types";
import { woffToSfnt } from "@/lib/book/woff";

/**
 * F15 — 진짜 글꼴 파일(@fontsource woff)로 PDF를 끝까지 만들어 봐요: 쪽 수 · 판형 + 재단 여백 · TrimBox · 글꼴이 들어갔는지.
 * (화면에서는 캔버스로 재고, 여기서는 같은 글꼴 파일을 fontkit으로 재요.)
 * BOOK_PDF_OUT=경로 를 주면 만든 PDF를 그 경로에 써요(눈으로 볼 때).
 */

const MM = 72 / 25.4;
const FONT_DIR = (id: string) => `node_modules/@fontsource/${id}`;

/** fontsource 폴더 → 화면의 @font-face 규칙과 같은 모양 */
function rulesOf(id: string, family: string): FaceRule[] {
  const uni = JSON.parse(readFileSync(`${FONT_DIR(id)}/unicode.json`, "utf8")) as Record<string, string>;
  const meta = JSON.parse(readFileSync(`${FONT_DIR(id)}/metadata.json`, "utf8")) as { weights: number[] };
  return meta.weights
    .filter((w) => w === 400 || w === 700)
    .flatMap((w) => Object.entries(uni).map(([k, v]) => ({ family, weight: w, ranges: parseRanges(v), woff: `${FONT_DIR(id)}/files/${id}-${k.replace(/[[\]]/g, "")}-${w}-normal.woff`, woff2: null })));
}

type FK = { unitsPerEm: number; glyphForCodePoint: (cp: number) => { advanceWidth: number } };
const fkCache = new Map<string, FK>();
async function fk(path: string): Promise<FK> {
  let f = fkCache.get(path);
  if (!f) {
    f = fontkit.create((await woffToSfnt(new Uint8Array(readFileSync(path)))) as unknown as Buffer) as unknown as FK;
    fkCache.set(path, f);
  }
  return f;
}

const body = rulesOf("gowun-batang", "Gowun Batang");
const sans = rulesOf("noto-sans-kr", "Noto Sans KR");

/** fontkit으로 재기 — 글자마다 그 글자가 든 파일에서 */
async function fontkitMeasure(text: string): Promise<Measure> {
  const need = new Set<string>();
  for (const rules of [body, sans]) for (const bold of [false, true]) for (const ch of new Set(text)) {
    const r = rulesFor(rules, bold).find((x) => inRanges(x.ranges, ch.codePointAt(0)!));
    if (r?.woff) need.add(r.woff);
  }
  await Promise.all([...need].map(fk));
  return (t, fam, bold) => {
    let w = 0;
    for (const ch of t) {
      const cp = ch.codePointAt(0)!;
      const r = (fam === "body" ? [body, sans] : [sans]).map((rs) => rulesFor(rs, bold).find((x) => inRanges(x.ranges, cp))).find(Boolean);
      const f = r?.woff ? fkCache.get(r.woff) : undefined;
      w += f ? f.glyphForCodePoint(cp).advanceWidth / f.unitsPerEm : 0.5;
    }
    return w;
  };
}

const realFetch = globalThis.fetch;
beforeAll(() => {
  globalThis.fetch = (async (url: string) => new Response(readFileSync(url))) as unknown as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
});

describe("리플레이북 PDF (진짜 글꼴로 끝까지)", () => {
  it("내지 · 펼침 표지: 쪽 수 · 크기(판형 + 재단 여백 + 재단선 자리) · TrimBox · 글꼴", async () => {
    _resetAllForTests();
    setSession({ id: PEOPLE.member1, keepLogin: false });
    clearPasses();
    const r = await door.get_log(SEED_SESSION.open);
    if (!r.ok) throw new Error("no log");
    const s: BookSettings = { ...BOOK_DEFAULT, chat: "keep" };
    const has = (cp: number) => [body, sans].some((rs) => rulesFor(rs, false).some((x) => inRanges(x.ranges, cp)));
    const c = bookContent(r.data.lines, r.data.speakers, s, has);
    const text = JSON.stringify(c.chapters) + "제장목차발행일글꼴판형원본0123456789·백지";
    const measure = await fontkitMeasure(text);
    const meta: BookMeta = { title: "시험 리플레이북", sub: "CoC · 코코포리아 로그", author: "솔방울", date: "2026.12.04", from: "코코포리아 로그 출력", fontName: "고운바탕", vol: null };
    const plan = planBook(c.chapters, s, meta, measure, c.dropped);
    const cover: CoverState = { title: meta.title, sub: meta.sub, author: "솔방울", date: "", back: "뒷표지 글이에요.", bg: null, pieces: newPieces() };
    const g = { W: plan.W, H: plan.H, spine: plan.spine, bleed: s.bleed, bw: false, accent: "#c4553f", tsz: 100, pos: "low" as const };
    const files = outFiles(plan, s, meta.title, null);
    const fonts = { body: { rules: body }, sans: { rules: sans } };
    const interior = await makePdf({ sheets: sheetsFor(files[0]!, plan, s, cover, g, measure), bleed: s.bleed, marks: s.marks, title: meta.title, fonts, images: {} });
    const doc = await PDFDocument.load(interior);
    expect(doc.getPageCount()).toBe(plan.volumes[0]!.total);
    expect(doc.getPageCount() % 2).toBe(0);
    const p = doc.getPage(0);
    const e = Math.max(s.bleed, 2) + 5 + 1;
    expect(p.getWidth() / MM).toBeCloseTo(148 + 2 * e, 1);
    expect(p.getHeight() / MM).toBeCloseTo(210 + 2 * e, 1);
    expect(p.getTrimBox().width / MM).toBeCloseTo(148, 1);
    expect(p.getBleedBox().width / MM).toBeCloseTo(148 + 2 * s.bleed, 1);
    const objs = doc.context.enumerateIndirectObjects().map(([, o]) => o.toString().slice(0, 400));
    expect(objs.some((o) => o.includes("/FontFile2"))).toBe(true); // 글꼴 파일이 들어 있어요
    expect(objs.filter((o) => o.includes("/Type /Font")).length).toBeGreaterThan(2);
    if (process.env.BOOK_PDF_OUT) writeFileSync(`${process.env.BOOK_PDF_OUT}/interior.pdf`, interior);

    const cov = await makePdf({ sheets: sheetsFor(files.find((f) => f.kind === "cover")!, plan, s, cover, g, measure), bleed: s.bleed, marks: true, title: meta.title, fonts, images: {} });
    const cd = await PDFDocument.load(cov);
    expect(cd.getPageCount()).toBe(1);
    expect(cd.getPage(0).getTrimBox().width / MM).toBeCloseTo(plan.covW, 1);
    if (process.env.BOOK_PDF_OUT) writeFileSync(`${process.env.BOOK_PDF_OUT}/cover.pdf`, cov);
  }, 60000);
});
