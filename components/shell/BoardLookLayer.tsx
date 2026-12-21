"use client";

/**
 * 게시판 꾸밈 걸기(요청 2026-12-04) — 게시판 주소(목록 · 글 · 글쓰기 · 로그)에 있는 동안만.
 *
 * - BoardLookApply: 받은 게시판의 꾸밈을 lib/shell/boardLook.ts에 넣고, 게시판을 떠나면 비워요.
 *   색 넷은 테마 입히기(ThemeProvider)가 덮어써요.
 * - BoardBackLayer: 뒷배경(단색 · 사진)을 화면 맨 뒤 판에 깔아요(body에 붙여서 어떤 틀 안에서도 맨 뒤).
 *   사진은 PC · 폰 맞춤(back.pc · back.mob — 홈 바탕 사진과 같은 셈 · wallPhotoStyle)대로 그려요(B5 고침 2026-12-10).
 *   사진 위에는 바탕색을 dim%만큼 덮어 글을 읽기 쉽게 해요. GIF는 움직임 그대로예요 —
 *   단, 기기의 "동작 줄이기"나 홈의 "모션 끄기"가 켜져 있으면 첫 장면만 멈춘 그림으로 보여요(CLAUDE.md 6장).
 *   뒷배경이 있는 동안 html에 --board-paint: transparent를 걸어 바탕을 통째로 칠하는 화면(로그 보기 · 가져오기)이 뒷배경을 덮지 않게 해요.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { wallPhotoStyle } from "@/components/shell/home/Wallpaper";
import { readBoardLook } from "@/lib/data/boardLook";
import type { BoardItem } from "@/lib/data/types";
import { clearBoardLook, setBoardLook, useBoardLook } from "@/lib/shell/boardLook";
import { useNarrow } from "@/lib/shell/useNarrow";
import styles from "./boardLook.module.css";
import { useStill as useStillMotion } from "@/lib/shell/motion";

export function BoardLookApply({ board }: { board: BoardItem }) {
  const look = useMemo(() => (board.look ? readBoardLook(board.look) : null), [board.look]);
  useEffect(() => {
    setBoardLook(board.id, look);
  }, [board.id, look]);
  useEffect(() => () => clearBoardLook(board.id), [board.id]);
  return <BoardBackLayer />;
}

/** 움직이는 그림(GIF)을 첫 장면 한 장으로 — 멈춰야 할 때만 그려요 */
function useStill(url: string | null, still: boolean): string | null {
  const [frame, setFrame] = useState<{ src: string; still: string } | null>(null);
  useEffect(() => {
    if (!url || !still) return;
    let gone = false;
    const img = new Image();
    img.onload = () => {
      if (gone) return;
      try {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext("2d")?.drawImage(img, 0, 0);
        setFrame({ src: url, still: c.toDataURL("image/png") });
      } catch {
        setFrame({ src: url, still: "" });
      }
    };
    img.src = url;
    return () => {
      gone = true;
    };
  }, [url, still]);
  if (!url) return null;
  if (!still) return url;
  return frame && frame.src === url ? frame.still || null : null;
}

export function BoardBackLayer() {
  const look = useBoardLook();
  const back = look?.back ?? null;
  const on = !!back && back.mode !== "theme";
  const st = useImageUrl(back?.mode === "photo" ? back.img : null);
  const still = useStillMotion(); // 동작 줄이기(기기) · 모션 끄기(홈) — lib/shell/motion.ts
  const url = useStill(back?.mode === "photo" && st.status === "ok" ? st.image.url : null, still);
  const narrow = useNarrow();
  const adj = back ? (narrow ? back.mob : back.pc) : null;
  // 화면 판의 가로 ÷ 세로(화면 채우기 셈에 필요해요)
  const boxRef = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(0);
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => setRatio(el.clientHeight > 0 ? el.clientWidth / el.clientHeight : 0);
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [on]);

  useEffect(() => {
    const root = document.documentElement;
    if (on) root.style.setProperty("--board-paint", "transparent");
    else root.style.removeProperty("--board-paint");
    return () => {
      root.style.removeProperty("--board-paint");
    };
  }, [on]);

  if (!on || typeof document === "undefined") return null;
  return createPortal(
    <div ref={boxRef} className={styles.back} aria-hidden data-testid="board-back" data-mode={back.mode}>
      {back.mode === "color" ? <span className={styles.fill} style={{ background: back.color }} /> : null}
      {url && st.status === "ok" && adj ? (
        <span className={styles.photo} data-fit={adj.fit} style={wallPhotoStyle({ ...st.image, url }, adj, ratio)} />
      ) : null}
      {back.mode === "photo" ? <span className={styles.dim} style={{ "--dim": `${back.dim}%` } as CSSProperties} /> : null}
    </div>,
    document.body,
  );
}
