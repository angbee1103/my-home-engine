"use client";

/**
 * 댓글에 붙은 사진(F7 고칠 것).
 * - 크기는 정해져 있고(긴 쪽 = 댓글 사진 칸 크기 · PC 200 / 폰 160 — CSS) 모양은 그림의 비율 그대로예요(자르지 않음).
 * - 누르면 원본 보기 창(F4 OriginalViewer) — 원본 주소는 문(file_original)이 그 글을 읽을 수 있는 사람에게만 줘요.
 * - 못 읽는 그림 · 불러오는 중이면 같은 크기의 빈 칸.
 */

import { useState } from "react";
import { OriginalViewer } from "@/components/common/media/OriginalViewer";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import type { ImageRef } from "@/lib/media/refs";
import { COMMENT } from "@/lib/text/posting";
import styles from "./comments.module.css";

export function CommentPhoto({ img }: { img: ImageRef }) {
  const st = useImageUrl(img);
  const [open, setOpen] = useState(false);

  if (st.status !== "ok") return <span className={styles.photo} data-shape="square" data-testid="comment-photo" aria-hidden="true" />;
  const { url, w, h } = st.image;
  const shape = w >= h ? "wide" : "tall";
  return (
    <>
      <button
        type="button"
        className={styles.photo}
        data-shape={shape}
        style={{ aspectRatio: `${Math.max(1, w)} / ${Math.max(1, h)}` }}
        onClick={() => setOpen(true)}
        aria-label={COMMENT.photoOpen}
        data-testid="comment-photo"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- 이 홈의 그림 주소(가짜는 blob:)라 next/image를 거치지 않아요 */}
        <img src={url} alt={COMMENT.photoAlt} className={styles.photoImg} draggable={false} />
      </button>
      <OriginalViewer open={open} onClose={() => setOpen(false)} images={[{ img, label: COMMENT.photoAlt }]} />
    </>
  );
}
