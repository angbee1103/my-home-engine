"use client";

/**
 * 바탕화면 무늬(시안 1-1 · D5 5-3 바탕) — 모눈 / 점 / 단색 / 사진.
 *
 * - 사진이 여러 장이면 WALL_SLIDE마다 다음 사진으로 겹쳐 바뀌어요.
 *   기기의 "동작 줄이기"를 켠 사람에게는 넘기지 않고 첫 사진만, 홈의 "모션 끄기"면 겹치지 않고 바로 바뀌어요(app/globals.css).
 * - 사진은 문(file_url)으로 받아요 — 테마의 바탕 사진은 꾸밈 그림이라 누구나 받아요(진짜는 공개 통 — D8 3-1).
 *   못 받은 사진은 건너뛰고, 한 장도 없으면 단색이에요.
 * - 색은 테마 색에서 섞어요(모눈 · 점 선 = 글씨 색을 바탕에 조금 — 시안 1-3).
 * - 사진은 화면(뷰포트) 크기 판에 붙어 있어요(.wallStage — 화면에 붙어서 따라옴).
 *   위젯을 아래로 끌면 홈 판이 길어지는데, 그때 사진이 늘어나거나 밀려 보이지 않게(확인 2026-12-06 — 테이프 공지를 끌 때 바탕이 같이 움직임).
 * - 사진마다 PC · 폰 맞춤(F20 ② 고침 · lib/shell/wallLook.ts): 화면 채우기(확대 · 위치 — 그림 넣기 창과 같은 셈) / 사진 전체 보이기(남는 곳은 바탕색).
 *   판 크기를 재서 그 비율로 셈해요. 제어판 미리보기도 이 그림을 그대로 써요(`preview` — 정해진 크기 판 · 고른 사진 한 장).
 */

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { WALL_SLIDE } from "@/lib/config/limits";
import { file_url } from "@/lib/data";
import type { ImageUrl, ThemeRow } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { cropBackground } from "@/lib/media/crop";
import { refKey, type ImageRef } from "@/lib/media/refs";
import { useNarrow } from "@/lib/shell/useNarrow";
import { adjOf, cropOf, type WallAdj, type WallDevice } from "@/lib/shell/wallLook";
import styles from "./home.module.css";
import { useReducedMotion } from "@/lib/shell/motion";

type Wall = ThemeRow["wall"];
/** 제어판 미리보기: 어느 화면 기준 · 몇 번째 사진(넘기지 않음) */
export type WallPreviewOpts = { device: WallDevice; index: number };

export function Wallpaper({ wall, preview }: { wall: Wall | null; preview?: WallPreviewOpts }) {
  const kind = wall?.kind ?? "grid";
  if (kind === "photo" && wall && wall.photos.length) return <PhotoWall wall={wall} preview={preview} />;
  return <div className={styles.wall} data-wall={kind === "photo" ? "plain" : kind} data-testid={preview ? undefined : "wallpaper"} data-fx-skip="" aria-hidden="true" />;
}

function PhotoWall({ wall, preview }: { wall: Wall; preview?: WallPreviewOpts }) {
  const reduced = useReducedMotion();
  const narrow = useNarrow();
  const [index, setIndex] = useState(0);
  const photos = wall.photos;
  const count = photos.length;
  const stageRef = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(0);

  useEffect(() => {
    if (preview || reduced || count < 2) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % count), WALL_SLIDE.sec * 1000);
    return () => window.clearInterval(id);
  }, [preview, reduced, count]);

  // 판 크기를 재요(화면 채우기 셈은 판의 가로 ÷ 세로가 있어야 해요)
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setRatio(el.clientHeight > 0 ? el.clientWidth / el.clientHeight : 0);
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  const device: WallDevice = preview ? preview.device : narrow ? "mob" : "pc";
  const shown = preview ? Math.min(Math.max(0, preview.index), count - 1) : reduced ? 0 : index % Math.max(1, count);
  return (
    <div className={styles.wall} data-wall="photo" data-testid={preview ? undefined : "wallpaper"} data-slide={shown} data-fx-skip="" aria-hidden="true">
      <div ref={stageRef} className={preview ? styles.wallStagePv : styles.wallStage}>
        {photos.map((ref, i) =>
          preview && i !== shown ? null : <WallPhoto key={refKey(ref)} ref_={ref} on={i === shown} adj={adjOf(wall.look, ref, device)} ratio={ratio} still={!!preview} />,
        )}
      </div>
    </div>
  );
}

/** 사진 한 장을 맞춤대로 그리는 CSS(바탕 · 미리보기 · 맞추기 창이 같이 써요) */
export function wallPhotoStyle(img: ImageUrl, adj: WallAdj, ratio: number): CSSProperties {
  const bg = `url("${img.url.replace(/["\\\n]/g, "")}")`;
  if (adj.fit === "contain" || ratio <= 0) return { backgroundImage: bg, backgroundSize: adj.fit === "contain" ? "contain" : "cover", backgroundPosition: "center" };
  return { backgroundImage: bg, ...cropBackground(img.w, img.h, ratio, cropOf(adj)) };
}

function WallPhoto({ ref_, on, adj, ratio, still }: { ref_: ImageRef; on: boolean; adj: WallAdj; ratio: number; still: boolean }) {
  const q = useDoor<ImageUrl>("file_url", [refKey(ref_)], () => file_url(ref_));
  const img = q.data?.ok ? q.data.data : null;
  if (!img) return null;
  return (
    <div
      className={styles.wallPhoto}
      data-on={on ? "1" : "0"}
      data-fit={adj.fit}
      style={{ ...wallPhotoStyle(img, adj, ratio), transitionDuration: still ? "0s" : `${WALL_SLIDE.fadeSec}s` }}
    />
  );
}
