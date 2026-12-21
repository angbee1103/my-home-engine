/**
 * 책 한 벌의 짜임(F15) — 권 나누기 · 쪽 수 맞추기(백지) · 책등 · 내보낼 파일.
 *
 * - 쪽 수는 무선 = 짝수 · 중철 = 4의 배수로 맞춰요(맨 뒤에 백지 — 시안 점검표).
 * - 권 나누기: 장 사이에서만 나눠요 · 권마다 속표지 · 판권지 · 목차가 따로 생기고 쪽 번호도 1부터(시안 "권마다 속표지·목차가 따로 생겨요").
 * - 내지에 합치기: 앞표지 · 표지 안쪽(백지)을 맨 앞에, 표지 안쪽(백지) · 뒷표지를 맨 뒤에 붙여요(+4쪽) —
 *   오른쪽 · 왼쪽 쪽이 바뀌지 않게(시안은 +2쪽이었는데, 그러면 속표지가 왼쪽 쪽이 되어 "장은 오른쪽에서 시작"이 어긋나요).
 * - 책등 = 가장 두꺼운 권의 쪽 수 ÷ 2 × 종이 두께(중철 · 합치기는 책등 없음).
 */

import type { Chapter } from "./content";
import { blankOps, layoutBook, sideOf, type BookMeta, type Layout } from "./layout";
import { pageSize, paperMm, type BookSettings } from "./settings";
import type { BookPage, Measure } from "./types";

export type Volume = { no: number; name: string; range: string; layout: Layout; pages: BookPage[]; pad: number; total: number };
export type BookPlan = { volumes: Volume[]; spine: number; covW: number; W: number; H: number; maxPages: number; dropped: number };

const round1 = (v: number) => Math.round(v * 10) / 10;

function physical(layout: Layout, s: BookSettings, W: number, H: number): { pages: BookPage[]; pad: number } {
  const m = s.bind === "saddle" ? 4 : 2;
  const merge = s.cov_mode === "merge";
  const extra = merge ? 4 : 0;
  const count = layout.pages.length + extra;
  const pad = (m - (count % m)) % m;
  const pages: BookPage[] = [];
  if (merge) {
    pages.push({ n: 0, side: "r", kind: "cover-front", ops: [] });
    pages.push({ n: 0, side: "v", kind: "inside", ops: [] });
  }
  pages.push(...layout.pages);
  let n = (layout.pages.at(-1)?.n ?? 0) + 1;
  for (let i = 0; i < pad; i++, n++) pages.push({ n, side: sideOf(n), kind: "blank", ops: blankOps(W, H) });
  if (merge) {
    pages.push({ n: 0, side: "r", kind: "inside", ops: [] });
    pages.push({ n: 0, side: "v", kind: "cover-back", ops: [] });
  }
  return { pages, pad };
}

/** 장마다 차지하는 쪽 수(앞 장 시작 ~ 다음 장 시작) */
export function chapterSpans(l: Layout): number[] {
  const lastBody = l.pages.at(-1)?.n ?? l.bodyStart;
  return l.chapStart.map((a, k) => Math.max(1, (l.chapStart[k + 1] ?? lastBody + 1) - a));
}

export function planBook(chapters: Chapter[], s: BookSettings, meta: BookMeta, measure: Measure, dropped = 0): BookPlan {
  const { W, H } = pageSize(s);
  const whole = layoutBook(chapters, s, { ...meta, vol: null }, measure);
  let groups: Chapter[][] = [chapters];
  if (s.split && chapters.length > 1) {
    const front = whole.bodyStart - 1;
    const spans = chapterSpans(whole);
    groups = [];
    let cur: Chapter[] = [];
    let p = 0;
    chapters.forEach((ch, k) => {
      const n = spans[k] ?? 1;
      if (cur.length && p + n > s.max_p - front) {
        groups.push(cur);
        cur = [];
        p = 0;
      }
      cur.push(ch);
      p += n;
    });
    if (cur.length) groups.push(cur);
  }
  const many = groups.length > 1;
  const volumes: Volume[] = groups.map((g, i) => {
    const renum = g.map((c, j) => ({ ...c, no: many ? c.no : j + 1 }));
    const layout = many ? layoutBook(renum, s, { ...meta, vol: `${i + 1}권` }, measure) : whole;
    const ph = physical(layout, s, W, H);
    const a = g[0]!.no;
    const b = g[g.length - 1]!.no;
    return { no: i + 1, name: many ? `${i + 1}권` : "전체", range: a === b ? `${a}장` : `${a}~${b}장`, layout, pages: ph.pages, pad: ph.pad, total: ph.pages.length };
  });
  const maxPages = Math.max(...volumes.map((v) => v.total));
  const spine = s.bind === "saddle" || s.cov_mode === "merge" ? 0 : round1((maxPages / 2) * paperMm(s.paper));
  return { volumes, spine, covW: 2 * W + spine, W, H, maxPages, dropped };
}

/* ── 내보낼 파일 ──────────────────────────────────────── */

export type OutFile = { name: string; kind: "interior" | "cover" | "cover-front" | "cover-back" | "sample"; vol: number; pages: number };

/** 파일 이름 바탕 — 글자 · 숫자만 남기고 18자 + 판형(시안 base) */
export function fileBase(title: string, s: BookSettings, W: number, H: number): string {
  const t = title.replace(/[^가-힣A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 18) || "replay";
  const size = s.size === "custom" ? `${round1(W)}x${round1(H)}` : ({ a5: "A5", b6: "B6", shin: "신국판", p46: "46판" } as const)[s.size];
  return `${t}_${size}`;
}

export function outFiles(plan: BookPlan, s: BookSettings, title: string, sample: number | null): OutFile[] {
  const base = fileBase(title, s, plan.W, plan.H);
  if (sample !== null) return [{ name: `${base}_샘플${sample}쪽.pdf`, kind: "sample", vol: 1, pages: Math.min(sample, plan.volumes[0]!.layout.pages.length) }];
  const merge = s.cov_mode === "merge";
  const many = plan.volumes.length > 1;
  const out: OutFile[] = plan.volumes.map((v) => ({ name: `${base}${many ? `_${v.name}` : ""}${merge ? "_표지포함" : "_내지"}.pdf`, kind: "interior", vol: v.no, pages: v.total }));
  if (!merge) {
    if (s.cov_shape === "spread") out.push({ name: `${base}_표지.pdf`, kind: "cover", vol: 0, pages: 1 });
    else out.push({ name: `${base}_표지앞.pdf`, kind: "cover-front", vol: 0, pages: 1 }, { name: `${base}_표지뒤.pdf`, kind: "cover-back", vol: 0, pages: 1 });
  }
  return out;
}
