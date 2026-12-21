"use client";

/**
 * 리플레이북 화면의 손잡이(F15) — 설정 · 표지 · 올린 글꼴 · 템플릿 그림 · 보기 상태.
 * 이 화면에만 있어요(설정 묶음으로 저장한 것 말고는 나가면 사라져요 — 그래서 바꾼 게 있으면 나갈 때 한 번 물어요).
 * 이 기기에서 고른 사진 · 글꼴 · 템플릿은 이 브라우저 안(blob: 주소 · FontFace)에서만 쓰고 홈에 올리지 않아요.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CUSTOM_FAMILY, fontKind, type CustomFont } from "@/lib/book/fonts";
import { BOOK_DEFAULT, newPieces, type BookSettings, type CoverPiece, type CoverState, type PieceKey } from "@/lib/book/settings";
import { woffToSfnt } from "@/lib/book/woff";
import { BOOK_SAMPLE, UPLOAD_MAX } from "@/lib/config/limits";
import type { LogDetail } from "@/lib/data/types";
import { COVER, TEXT } from "@/lib/text/book";
import { listDate } from "@/lib/text/date";

export type View = "open" | "body" | "cover";
export type Tab = 1 | 2 | 3 | 4;

const today = () => listDate(new Date().toISOString());

/**
 * 처음 설정 — 시안 9-7의 처음 값 + **로그 보기의 처음 모습에서 읽는 모양 · 주사위 카드 · 잡담 · 정렬을 이어받아요**
 * (확정 2026-12-04 "처음 보일 모습에서 가져와"). 글꼴 · 글자 크기 · 줄 간격 · 다른 · 같은 종류 줄 사이는 인쇄용 처음 값
 * (9.5pt 고운바탕 · 1.7 · 2.8 · 2.2 — 화면과 책은 읽기 좋은 간격이 달라서).
 */
export function startSettings(log: LogDetail | null): BookSettings {
  if (!log) return BOOK_DEFAULT;
  return { ...BOOK_DEFAULT, read: log.view.mode, dice: log.view.dice, chat: log.view.chat === "show" ? "keep" : "drop", align: log.view.align ?? "justify" };
}

export function useBook(log: LogDetail, init: { title: string; sub: string }) {
  const base = useMemo(() => startSettings(log), [log]);
  const [s, setS] = useState<BookSettings>(base);
  const [cover, setCover] = useState<CoverState>(() => ({ title: init.title, sub: init.sub, author: "", date: today(), back: COVER.backDefault, bg: null, pieces: newPieces() }));
  const [custom, setCustom] = useState<CustomFont | null>(null);
  const [tmplImg, setTmplImg] = useState<{ url: string; w: number; h: number } | null>(null);
  const [tab, setTab] = useState<Tab>(1);
  const [view, setView] = useState<View>("open");
  const [zoom, setZoom] = useState<"fit" | "big">("fit");
  const [pv, setPv] = useState<number | null>(null);
  const [vol, setVol] = useState(0);
  const [piece, setPiece] = useState<PieceKey>("f");
  const [sampleN, setSampleN] = useState<number>(BOOK_SAMPLE.default);
  const [touched, setTouched] = useState(false);

  const set = useCallback((p: Partial<BookSettings>) => {
    setS((x) => ({ ...x, ...p }));
    setTouched(true);
  }, []);
  const setCov = useCallback((p: Partial<CoverState>) => {
    setCover((c) => ({ ...c, ...p }));
    setTouched(true);
  }, []);
  const setPieceVal = useCallback((k: PieceKey, p: Partial<CoverPiece>) => {
    setCover((c) => ({ ...c, pieces: { ...c.pieces, [k]: { ...c.pieces[k], ...p } } }));
    setTouched(true);
  }, []);

  // 이 화면에서 만든 blob: 주소는 나갈 때 돌려줘요
  const urls = useRef(new Set<string>());
  const keepUrl = (u: string) => urls.current.add(u);
  useEffect(() => {
    const set = urls.current;
    return () => set.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  /** 내 글꼴 올리기 — 내용으로 글꼴인지 보고(이름표는 안 믿어요) · 이 기기에서만 화면에 걸어요 */
  const addFont = useCallback(async (file: File): Promise<string> => {
    if (file.size > UPLOAD_MAX.fontBytes) return TEXT.upFontBig(Math.round(UPLOAD_MAX.fontBytes / 1024 / 1024));
    let bytes: Uint8Array = new Uint8Array(await file.arrayBuffer());
    const kind = fontKind(bytes);
    if (!kind) return TEXT.upFontBad;
    try {
      if (kind === "woff") bytes = await woffToSfnt(bytes);
      const fontkit = (await import("@pdf-lib/fontkit")).default;
      const f = fontkit.create(bytes as unknown as Buffer) as unknown as { hasGlyphForCodePoint: (cp: number) => boolean; numGlyphs: number };
      if (!f.numGlyphs) return TEXT.upFontBad;
      const face = new FontFace(CUSTOM_FAMILY, new Uint8Array(bytes).buffer);
      await face.load();
      document.fonts.add(face);
      const name = file.name.replace(/\.[^.]+$/, "").slice(0, 60) || "글꼴";
      setCustom({ name, bytes, has: (cp) => f.hasGlyphForCodePoint(cp) });
      setS((x) => ({ ...x, font: "custom" }));
      setTouched(true);
      return TEXT.upFontOk(name);
    } catch {
      return TEXT.upFontBad;
    }
  }, []);

  const reset = useCallback(() => {
    setS(base);
    setPv(null);
  }, [base]);

  return {
    s,
    set,
    replace: (v: BookSettings) => {
      setS(v);
      setTouched(true);
      setPv(null);
    },
    reset,
    cover,
    setCov,
    setPiece: setPieceVal,
    custom,
    addFont,
    tmplImg,
    setTmplImg: (v: { url: string; w: number; h: number } | null) => {
      if (v) keepUrl(v.url);
      setTmplImg(v);
    },
    keepUrl,
    tab,
    setTab,
    view,
    setView,
    zoom,
    setZoom,
    pv,
    setPv,
    vol,
    setVol,
    piece,
    selectPiece: setPiece,
    sampleN,
    setSampleN,
    touched,
  };
}

export type BookApi = ReturnType<typeof useBook>;
