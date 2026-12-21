"use client";

/**
 * 본문의 사진 한 줄 — 한 장이거나 나란히 2 ~ 4장(편집기 · 글 보기가 같은 모양으로 그려요 · 2026-12-16).
 *
 * - 나란히 놓은 사진은 저마다 비율대로 줄어서 높이가 똑같아요(폭을 비율만큼씩 나눠 가짐 · 자르지 않음).
 * - 폭(w)은 본문 폭의 %예요. 없으면 한 장은 원래 크기(본문 폭까지), 나란히는 본문 폭 가득이에요.
 */

import type { CSSProperties } from "react";
import type { ImageRef } from "@/lib/media/refs";
import { PHOTO_VIEW } from "@/lib/text/media";
import { CroppedImage } from "./CroppedImage";
import { useImageUrl } from "./useImageUrl";
import styles from "./photoLine.module.css";

/** 줄의 폭(CSS) — 한 장이고 크기를 안 정했으면 사진의 원래 폭까지만 */
export function usePhotoLineWidth(imgs: readonly ImageRef[], w: number | undefined): string {
  const one = imgs.length === 1 ? imgs[0] : null;
  const st = useImageUrl(one);
  if (w) return `${w}%`;
  return st.status === "ok" ? `min(100%, ${Math.max(1, st.image.w)}px)` : "100%";
}

/** 나란히 놓인 칸이 차지할 몫 — 비율(가로 ÷ 세로)만큼 */
export function usePhotoShare(img: ImageRef): CSSProperties {
  const st = useImageUrl(img);
  const ratio = st.status === "ok" ? Math.max(1, st.image.w) / Math.max(1, st.image.h) : 4 / 3;
  return { flexGrow: ratio };
}

export function PhotoPicture({ img, alt = "", emptyText }: { img: ImageRef; alt?: string; emptyText?: string }) {
  return <CroppedImage img={img} ratio={null} alt={alt} emptyText={emptyText} className={styles.pic} />;
}

function ViewCell({ img, no, onOpen }: { img: ImageRef; no: number; onOpen?: (no: number) => void }) {
  const share = usePhotoShare(img);
  const st = useImageUrl(img);
  if (!onOpen || st.status !== "ok")
    return (
      <span className={styles.cell} style={share}>
        <PhotoPicture img={img} />
      </span>
    );
  return (
    <button type="button" className={[styles.cell, styles.open].join(" ")} style={share} aria-label={PHOTO_VIEW.open(no + 1)} onClick={() => onOpen(no)}>
      <PhotoPicture img={img} />
    </button>
  );
}

/** 글 보기의 사진 한 줄. first = 이 줄의 첫 사진이 글에서 몇 번째인지(누르면 그 번호로 크게 보기) */
export function PhotoLine({ imgs, w, first = 0, onOpen }: { imgs: readonly ImageRef[]; w?: number; first?: number; onOpen?: (no: number) => void }) {
  const width = usePhotoLineWidth(imgs, w);
  return (
    <div className={styles.line} style={{ width }} data-sized={w ? "1" : undefined} data-testid="photo-line" data-count={imgs.length}>
      {imgs.map((img, i) => (
        <ViewCell key={i} img={img} no={first + i} onOpen={onOpen} />
      ))}
    </div>
  );
}
