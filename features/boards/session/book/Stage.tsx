"use client";

/**
 * 가운데 미리보기(F15 · 시안 9-7 .stage) — 장 시작 / 본문 / 표지 · 맞춤 / 크게 · ‹ 쪽 › · 바로 가기(속표지 · 판권지 · 목차 · N장 · 마지막) ·
 * 권이 여럿이면 권 고르기 · 폰은 위에 붙어 따라오고(맞춤일 때) [▴ 접기]로 숨겨요.
 */

import { useEffect, useState } from "react";
import { spreadCoverOps, singleCoverOps, type CoverGeo } from "@/lib/book/cover";
import { cssStack } from "@/lib/book/fonts";
import type { BookPlan } from "@/lib/book/plan";
import type { BookSettings, CoverState } from "@/lib/book/settings";
import { pageOps } from "@/lib/book/sheets";
import type { BookPage, Measure, Op } from "@/lib/book/types";
import { BOOK_TEMPLATES } from "@/lib/config/limits";
import { BOOK, STAGE, TEMPLATE_INFO } from "@/lib/text/book";
import { Seg } from "./controls";
import { SheetSvg, type SheetPart } from "./PageSvg";
import type { BookApi } from "./useBook";
import s from "./book.module.css";

const f1 = (v: number) => String(Math.round(v * 10) / 10);

/** 미리보기 칸의 크기 — 칸이 생기면 재고 크기가 바뀌면 다시 재요 */
function useBoxSize(): [(el: HTMLDivElement | null) => void, { w: number; h: number }] {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 600, h: 600 });
  useEffect(() => {
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, size];
}

export function Stage(p: { api: BookApi; plan: BookPlan; s: BookSettings; cover: CoverState; geo: CoverGeo; measure: Measure; ready: boolean; narrow: boolean; fold: boolean; onFold: () => void }) {
  const { api, plan, s: st, cover, geo, measure } = p;
  const [boxRef, box] = useBoxSize();
  const fonts = cssStack(st.font);
  const vol = plan.volumes[Math.min(api.vol, plan.volumes.length - 1)]!;
  const pages = vol.pages;
  const total = pages.length;
  const idxOfN = (n: number) => Math.max(0, pages.findIndex((x) => x.n === n && x.kind !== "inside" && !x.kind.startsWith("cover")));
  const def = api.view === "body" ? idxOfN(vol.layout.diceAt ?? vol.layout.bodyStart + 1) : idxOfN(vol.layout.bodyStart);
  const cur = Math.max(0, Math.min(total - 1, api.pv ?? def));
  const spread = st.out === "spread";
  const pair: (number | null)[] = !spread ? [cur] : cur === 0 ? [null, 0] : cur % 2 === 1 ? [cur, cur + 1 < total ? cur + 1 : null] : [cur - 1, cur];
  const shown = pair.filter((x): x is number => x !== null);
  const big = api.zoom === "big";
  const avail = Math.max(260, box.w - 24);
  const images = cover.pieces ? { f: cover.pieces.f.img, b: cover.pieces.b.img, s: cover.pieces.s.img, w: cover.pieces.w.img } : {};
  const isCover = api.view === "cover";
  const spreadCover = st.cov_mode === "sep" && st.cov_shape === "spread";

  const pad = Math.max(st.bleed, 2) + 7;
  const sheetW = isCover ? (spreadCover ? plan.covW : 2 * plan.W + 12) : (spread ? 2 : 1) * plan.W;
  const maxH = p.narrow ? (big ? 520 : 200) : Math.max(320, box.h - 24);
  let scale = Math.min(avail / (sheetW + 2 * pad), maxH / (plan.H + 2 * pad), 4);
  if (big) scale *= 1.9;

  const go = (i: number) => {
    api.setPv(Math.max(0, Math.min(total - 1, i)));
    if (isCover) api.setView("body");
  };
  const step = spread ? 2 : 1;

  // 바로 가기
  const jumps: { l: string; i: number }[] = [];
  const firstOf = (k: BookPage["kind"]) => pages.findIndex((x) => x.kind === k);
  if (firstOf("title") >= 0) jumps.push({ l: STAGE.title, i: firstOf("title") });
  if (firstOf("copy") >= 0) jumps.push({ l: STAGE.copy, i: firstOf("copy") });
  if (firstOf("toc") >= 0) jumps.push({ l: STAGE.toc, i: firstOf("toc") });
  vol.layout.chapStart.forEach((n, k) => jumps.push({ l: STAGE.chap(k + 1), i: idxOfN(n) }));
  jumps.push({ l: STAGE.last, i: total - 1 });

  const partOf = (i: number, dx: number): SheetPart => {
    const pg = pages[i]!;
    const body = pg.kind === "body";
    const ml = pg.side === "r" ? st.m_in : st.m_out;
    return {
      dx,
      ops: pageOps(pg, cover, geo, measure),
      paper: true,
      safe: body && st.safe ? { x: ml, y: st.m_top, w: plan.W - st.m_in - st.m_out, h: plan.H - st.m_top - st.m_bot } : null,
    };
  };

  let sheet: React.ReactNode = null;
  if (!p.ready) sheet = <p className={s.loading}>{BOOK.loading}</p>;
  else if (!isCover) {
    const parts: SheetPart[] = pair.map((i, k) => (i === null ? { dx: k * plan.W, ops: [], paper: false } : partOf(i, k * plan.W)));
    sheet = <SheetSvg w={sheetW} h={plan.H} parts={parts} scale={scale} bleed={st.bleed} marks={st.marks} fonts={fonts} images={images} label={STAGE.pageAria(shown.map((i) => i + 1).join("·"))} testId="book-page" />;
  } else {
    const t = BOOK_TEMPLATES[st.tmpl];
    const overlay: Op[] = [];
    const pieces = spreadCover ? [{ x: 0, w: plan.covW }] : [{ x: 0, w: plan.W }, { x: plan.W + 12, w: plan.W }];
    if (st.tmpl_on) {
      for (const pc of pieces) {
        overlay.push({ t: "rect", x: pc.x - t.bleed, y: -t.bleed, w: pc.w + 2 * t.bleed, h: plan.H + 2 * t.bleed, stroke: "#c01b8e", sw: 0.3, dash: [1.2, 0.8], po: true });
        overlay.push({ t: "rect", x: pc.x + t.safe, y: t.safe, w: pc.w - 2 * t.safe, h: plan.H - 2 * t.safe, stroke: "#1b9e5b", sw: 0.3, dash: [0.5, 0.5], po: true });
      }
      if (spreadCover) {
        overlay.push({ t: "line", x1: plan.W, y1: -t.bleed, x2: plan.W, y2: plan.H + t.bleed, color: "#c01b8e", sw: 0.3, po: true });
        overlay.push({ t: "line", x1: plan.W + plan.spine, y1: -t.bleed, x2: plan.W + plan.spine, y2: plan.H + t.bleed, color: "#c01b8e", sw: 0.3, po: true });
        overlay.push({ t: "text", x: plan.W + 1, y: plan.H + t.bleed + 3.2, s: `책등 ${f1(plan.spine)}mm`, size: 2.6, fam: "sans", color: "#c01b8e", po: true });
      }
      overlay.push({ t: "text", x: 1, y: -t.bleed - 1.2, s: TEMPLATE_INFO[st.tmpl], size: 2.6, fam: "sans", color: "#c01b8e", po: true });
    }
    const parts: SheetPart[] = spreadCover
      ? [{ dx: 0, ops: spreadCoverOps(cover, geo, measure), paper: false }]
      : [
          { dx: 0, ops: singleCoverOps("back", cover, geo, measure), paper: false },
          { dx: plan.W + 12, ops: singleCoverOps("front", cover, geo, measure), paper: false },
        ];
    const ov = st.tmpl_on && api.tmplImg ? { url: api.tmplImg.url, x: -st.bleed, y: -st.bleed, w: sheetW + 2 * st.bleed, h: plan.H + 2 * st.bleed } : null;
    sheet = (
      <SheetSvg
        w={sheetW}
        h={plan.H}
        parts={parts}
        scale={scale}
        bleed={st.bleed}
        marks={st.marks && spreadCover}
        fonts={fonts}
        images={images}
        overlay={overlay}
        overlayImg={ov}
        label={STAGE.coverAria}
        testId="book-cover"
      />
    );
  }

  const spineTxt = st.bind === "saddle" ? "없음 (중철)" : `${f1(plan.spine)}mm`;
  const note = isCover
    ? st.cov_mode === "merge"
      ? STAGE.noteMerge(plan.W + 2 * st.bleed, plan.H + 2 * st.bleed)
      : spreadCover
        ? STAGE.noteSpread(plan.covW + 2 * st.bleed, plan.H + 2 * st.bleed, spineTxt)
        : STAGE.noteSingle(plan.W + 2 * st.bleed, plan.H + 2 * st.bleed, spineTxt)
    : STAGE.noteBody(spread, shown.map((i) => i + 1).join("·"), total);

  return (
    <section className={s.stage} data-stick={(p.narrow && !big) || undefined} aria-label={STAGE.preview} data-testid="book-stage">
      <div className={s.tb}>
        <Seg value={api.view} options={(["open", "body", "cover"] as const).map((k) => [k, STAGE.views[k]] as const)} onPick={(k) => {
          api.setView(k);
          api.setPv(null);
        }} />
        <Seg value={api.zoom} options={(["fit", "big"] as const).map((k) => [k, STAGE.zooms[k]] as const)} onPick={api.setZoom} />
        {plan.volumes.length > 1 && (
          <Seg value={api.vol} options={plan.volumes.map((v, i) => [i, v.name] as const)} onPick={(i) => {
            api.setVol(i);
            api.setPv(null);
          }} />
        )}
        {p.narrow && (
          <button type="button" className={s.pb} onClick={p.onFold} aria-expanded={!p.fold}>
            {p.fold ? STAGE.unfold : STAGE.fold}
          </button>
        )}
      </div>
      {!p.fold && (
        <>
          {!isCover && (
            <div className={s.nav}>
              <button type="button" className={s.navB} aria-label={STAGE.prev} disabled={cur <= 0} onClick={() => go(cur - step)}>
                ‹
              </button>
              <span className={s.pageLbl} data-testid="book-page-label">
                {STAGE.page(shown.map((i) => i + 1).join("·"), total)}
              </span>
              <button type="button" className={s.navB} aria-label={STAGE.next} disabled={cur >= total - 1} onClick={() => go(cur + step)}>
                ›
              </button>
              <div className={s.jumps} role="group" aria-label={STAGE.jumps}>
                {jumps.map((j) => (
                  <button key={j.l} type="button" className={s.chip} aria-pressed={shown.includes(j.i)} onClick={() => go(j.i)}>
                    {j.l}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className={s.cvs} ref={boxRef}>
            <div className={s.sheet}>{sheet}</div>
          </div>
          <p className={s.nt}>{note}</p>
        </>
      )}
    </section>
  );
}
