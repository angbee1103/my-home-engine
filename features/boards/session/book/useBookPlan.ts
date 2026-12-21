"use client";

/**
 * 설정 → 쪽 나누기 · 표지 · 점검표(F15). 글꼴 파일이 다 온 뒤에 재요(늦게 오면 다른 글꼴로 잰 너비가 남아서 — 시안 9-7 고침).
 * 설정을 바꾸는 동안 화면이 멈추지 않게 미뤄 둔 값(useDeferredValue)으로 계산해요.
 */

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useTheme } from "@/components/shell/ThemeProvider";
import { checkBook, countOf } from "@/lib/book/checks";
import { bookContent } from "@/lib/book/content";
import type { CoverGeo } from "@/lib/book/cover";
import { BOOK_FAMILY, canvasMeasure, coverageOf, faceRules, loadFonts, SANS_FAMILY, type CustomFont } from "@/lib/book/fonts";
import type { BookMeta } from "@/lib/book/layout";
import { planBook } from "@/lib/book/plan";
import type { BookSettings, CoverState } from "@/lib/book/settings";
import type { LogDetail } from "@/lib/data/types";
import { gradeColors } from "@/lib/log/colors";
import { FONT_LABEL } from "@/lib/text/book";

export function useBookPlan(log: LogDetail, s0: BookSettings, cover0: CoverState, custom: CustomFont | null, from: string) {
  const s = useDeferredValue(s0);
  const cover = useDeferredValue(cover0);
  const { colors } = useTheme();
  const accent = colors?.ac ?? "#c4553f";
  const fontKey = s.font === "custom" && !custom ? "gowun-batang" : s.font;
  const [ready, setReady] = useState<string | null>(null);
  const [fontVer, setFontVer] = useState(0);

  // 쓰는 글자의 글꼴 파일을 미리 받아요
  const allText = useMemo(() => log.lines.map((l) => `${l.who}${l.text}${l.chapter ?? ""}${l.dice ? `${l.dice.skill}${l.dice.result}${l.dice.expr}` : ""}`).join("") + "제장목차발행일글꼴판형원본백지바코드자리0123456789·…“”×≤→기준어려움극단피해굴림", [log.lines]);
  const coverText = `${cover.title}${cover.sub}${cover.author}${cover.date}${cover.back}`;
  const want = `${fontKey}|${custom?.name ?? ""}`;
  useEffect(() => {
    let alive = true;
    void loadFonts(fontKey, allText + coverText).then(() => {
      if (!alive) return;
      setReady(want);
      setFontVer((v) => v + 1);
    });
    return () => {
      alive = false;
    };
    // 표지 글은 바뀔 때마다 다시 받지 않아요(쓰는 동안) — 글꼴이 바뀔 때 같이 받아요
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, allText]);

  // 그릴 수 있는 글자(책 글꼴 + 본고딕) — 글꼴 규칙을 못 읽으면(시험 환경 등) 모두
  const keep = useMemo(() => {
    const sans = coverageOf(faceRules(SANS_FAMILY));
    const body = fontKey === "custom" && custom ? custom.has : coverageOf(faceRules(BOOK_FAMILY[fontKey as Exclude<typeof fontKey, "custom">]));
    const any = faceRules(SANS_FAMILY).length > 0;
    return (cp: number) => !any || body(cp) || sans(cp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontKey, custom, fontVer]);

  const measure = useMemo(() => canvasMeasure(fontKey),
    // 글꼴이 다 오면 다시 재요
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fontKey, fontVer, custom]);

  const content = useMemo(() => bookContent(log.lines, log.speakers, { chat: s.chat, stat: s.stat }, keep), [log, s.chat, s.stat, keep]);
  const meta: BookMeta = useMemo(
    () => ({
      title: cover.title.trim() || " ",
      sub: cover.sub.trim(),
      author: cover.author,
      date: cover.date,
      from,
      fontName: fontKey === "custom" ? (custom?.name ?? FONT_LABEL.custom) : FONT_LABEL[fontKey],
      vol: null,
      // 주사위 카드 색 = 로그 보기와 같은 판정 색(로그의 "판정 색" 설정 · 테마 포인트 · 바탕은 종이 흰색)
      diceInk: { ...gradeColors(log.view.dice_color, accent, "#ffffff"), ac: accent },
    }),
    [cover.title, cover.sub, cover.author, cover.date, from, fontKey, custom, log.view.dice_color, accent],
  );
  const settings = useMemo(() => ({ ...s, font: fontKey }), [s, fontKey]);
  const plan = useMemo(() => planBook(content.chapters, settings, meta, measure, content.dropped), [content, settings, meta, measure]);
  const geo: CoverGeo = useMemo(() => ({ W: plan.W, H: plan.H, spine: plan.spine, bleed: s.bleed, bw: s.color === "bw", accent, tsz: s.cov_tsz, pos: s.cov_pos }), [plan, s.bleed, s.color, accent, s.cov_tsz, s.cov_pos]);
  const checks = useMemo(() => checkBook(s, plan, cover, geo, { customFont: s.font === "custom" ? (custom?.name ?? null) : "", empty: content.chapters.length === 0 }), [s, plan, cover, geo, custom, content]);

  return {
    ready: ready === want,
    plan,
    content,
    measure,
    meta,
    geo,
    checks,
    nErr: countOf(checks, "err"),
    nWarn: countOf(checks, "warn"),
    settings,
    cover,
    stale: s !== s0 || cover !== cover0,
  };
}

export type BookPlanApi = ReturnType<typeof useBookPlan>;
