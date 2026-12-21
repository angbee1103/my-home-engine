/**
 * 리플레이북 점검표(F15 · 시안 9-7 오른쪽 "점검표") — ✓ 괜찮음 · i 안내 · ! 확인 · × 오류, "고쳐 줘" 단추가 있는 줄은 눌러서 설정이 바뀌어요.
 * 오류(×)가 있으면 [PDF 내보내기]가 "먼저 확인해 주세요" 창을 띄워요(D4 4-7 — [그래도 만들기]).
 */

import { BOOK_CHECK, BOOK_TEMPLATES } from "@/lib/config/limits";
import { pieceBox, type CoverGeo } from "./cover";
import type { BookPlan } from "./plan";
import type { BookSettings, CoverPiece, CoverState, PieceKey } from "./settings";
import { CHECK, FONT_LABEL, PAPER_LABEL, PIECE_NAME, TEMPLATE_LABEL } from "@/lib/text/book";

export type CheckFix = { label: string; set?: Partial<BookSettings>; piece?: { k: PieceKey; patch: Partial<CoverPiece> } };
export type CheckRow = { cls: "ok" | "info" | "warn" | "err"; t: string; d: string; fix: CheckFix | null };

const round1 = (v: number) => Math.round(v * 10) / 10;

export function checkBook(s: BookSettings, plan: BookPlan, cover: CoverState, g: CoverGeo, opt: { customFont: string | null; empty: boolean }): CheckRow[] {
  const out: CheckRow[] = [];
  const add = (cls: CheckRow["cls"], t: string, d = "", fix: CheckFix | null = null) => out.push({ cls, t, d, fix });

  if (opt.empty) add("err", CHECK.empty.t, CHECK.empty.d);

  const needIn = s.bind === "saddle" ? BOOK_CHECK.innerSaddle : BOOK_CHECK.innerPerfect;
  if (s.m_in < needIn) add("err", CHECK.inner.t(s.m_in), CHECK.inner.d(s.bind === "saddle", needIn), { label: CHECK.inner.fix(needIn), set: { m_in: needIn } });
  else add("ok", CHECK.innerOk(s.m_in), CHECK.innerOkD);
  if (Math.min(s.m_out, s.m_top, s.m_bot) < BOOK_CHECK.sideMin) add("warn", CHECK.side.t, CHECK.side.d);

  if (s.pt < BOOK_CHECK.ptMin) add("warn", CHECK.pt.t(s.pt), CHECK.pt.d);
  else add("ok", CHECK.ptOk(s.pt, s.lh));

  if (s.bleed === 0) add("warn", CHECK.bleed.t, CHECK.bleed.d, { label: CHECK.bleed.fix, set: { bleed: 3 } });
  else add("ok", CHECK.bleedOk(s.bleed));

  if (s.font === "custom") {
    if (!opt.customFont) add("err", CHECK.fontMissing.t, CHECK.fontMissing.d, { label: CHECK.fontFix, set: { font: "gowun-batang" } });
    else add("warn", CHECK.fontCustom.t, CHECK.fontCustom.d, { label: CHECK.fontFix, set: { font: "gowun-batang" } });
  } else add("ok", CHECK.fontOk(FONT_LABEL[s.font]), CHECK.fontOkD);

  if (plan.dropped > 0) add("info", CHECK.dropped.t(plan.dropped), CHECK.dropped.d);

  const v0 = plan.volumes[0]!;
  const pad = plan.volumes.reduce((a, v) => a + v.pad, 0);
  if (pad > 0) add("info", CHECK.pad.t(pad), CHECK.pad.d(s.bind === "saddle", v0.total - v0.pad, v0.total));
  else add("ok", CHECK.pages.t(v0.total), s.bind === "saddle" ? CHECK.pages.saddle : CHECK.pages.perfect);
  const blanks = plan.volumes.reduce((a, v) => a + v.layout.blanks, 0);
  if (blanks > 0) add("info", CHECK.blanks.t(blanks), CHECK.blanks.d);

  if (s.bind === "saddle" && plan.maxPages > BOOK_CHECK.saddleMax) add("warn", CHECK.saddle.t, CHECK.saddle.d, { label: CHECK.saddle.fix, set: { split: true, max_p: 60 } });
  if (s.bind === "perfect" && s.cov_mode === "sep") {
    if (plan.spine < BOOK_CHECK.spineMin) add("warn", CHECK.spineThin.t(round1(plan.spine)), CHECK.spineThin.d);
    else add("ok", CHECK.spineOk.t(round1(plan.spine)), CHECK.spineOk.d(PAPER_LABEL[s.paper], plan.maxPages));
  }

  if (s.tmpl_on) {
    const t = BOOK_TEMPLATES[s.tmpl];
    if (t.bleed !== s.bleed) add("warn", CHECK.tmpl.t(TEMPLATE_LABEL[s.tmpl], t.bleed), CHECK.tmpl.d(s.bleed), { label: CHECK.tmpl.fix(t.bleed), set: { bleed: t.bleed } });
    else add("ok", CHECK.tmplOk(TEMPLATE_LABEL[s.tmpl]));
  }

  if (s.color === "bw") add("ok", CHECK.bw.t, CHECK.bw.d);
  else add("info", CHECK.rgb.t, CHECK.rgb.d);

  // 표지 사진 — 실제 크기로 dpi를 셈해요
  {
    const spread = s.cov_mode === "sep" && s.cov_shape === "spread";
    (["f", "b", "s", "w"] as const).forEach((k) => {
      const p = cover.pieces[k];
      if (!p.img || (!spread && (k === "s" || k === "w"))) return;
      const box = pieceBox(k, cover, g, 0, spread);
      const mmPerPx = Math.max(box.w / p.img.w, box.h / p.img.h) / (p.zoom / 100);
      const dpi = Math.round(25.4 / mmPerPx);
      const need = Math.ceil((box.w / 25.4) * BOOK_CHECK.dpiGood * (p.zoom / 100));
      const nm = PIECE_NAME[k];
      if (dpi >= BOOK_CHECK.dpiGood) add("ok", CHECK.dpiGood(nm, dpi), CHECK.dpiGoodD);
      else if (dpi >= BOOK_CHECK.dpiOk) add("info", CHECK.dpiOk(nm, dpi), CHECK.dpiOkD(need));
      else add("warn", CHECK.dpiLow(nm, dpi), CHECK.dpiLowD(need), p.zoom > 100 ? { label: CHECK.zoomFix, piece: { k, patch: { zoom: 100 } } } : null);
      const full = k === "s" || k === "w" || p.place !== "box";
      if (full && s.bleed === 0) add("warn", CHECK.edge.t(nm), CHECK.edge.d, { label: CHECK.bleed.fix, set: { bleed: 3 } });
    });
    if (spread && cover.pieces.s.img && plan.spine < BOOK_CHECK.spineMin) add("warn", CHECK.spineImg.t(round1(plan.spine)), CHECK.spineImg.d);
  }
  return out;
}

export const countOf = (rows: CheckRow[], cls: CheckRow["cls"]) => rows.filter((r) => r.cls === cls).length;
