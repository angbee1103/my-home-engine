"use client";

/**
 * 메모 낱장의 사진(시안 4-1 · F9 고칠 것 — 크기는 그대로, 모양은 그림의 비율 그대로).
 * - 칸의 긴 쪽 = 지금까지의 4:3 칸 너비(한 장 300px · 여러 장 257px — CSS `--mp`) · 자르지 않아요(댓글 사진과 같은 생각 · F7).
 * - 누르면 원본 보기 창(F4 OriginalViewer · ‹ ›로 그 낱장의 사진끼리 넘김) — 원본 주소는 문이 그 타래를 읽는 사람에게만 줘요.
 * - 못 읽는 그림(앨범에서 고른 사진이 좁게 열린 경우) · 불러오는 중이면 같은 크기의 빈 네모(D4 3-11).
 */

import { useState } from "react";
import { OriginalViewer } from "@/components/common/media/OriginalViewer";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { refKey, type ImageRef } from "@/lib/media/refs";
import { THREAD } from "@/lib/text/memo";
import styles from "./memo.module.css";

function EntryPhoto({ img, onOpen }: { img: ImageRef; onOpen: () => void }) {
  const st = useImageUrl(img);
  if (st.status !== "ok") return <span className={styles.picBtn} data-shape="square" data-testid="memo-photo" aria-hidden="true" />;
  const { url, w, h } = st.image;
  return (
    <button
      type="button"
      className={styles.picBtn}
      data-shape={w >= h ? "wide" : "tall"}
      style={{ aspectRatio: `${Math.max(1, w)} / ${Math.max(1, h)}` }}
      aria-label={THREAD.photoOpen}
      onClick={onOpen}
      data-testid="memo-photo"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- 이 홈의 그림 주소(가짜는 blob:)라 next/image를 거치지 않아요 */}
      <img src={url} alt={THREAD.photoAlt} className={styles.picImg} draggable={false} />
    </button>
  );
}

export function EntryPhotos({ photos }: { photos: ImageRef[] }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <div className={styles.pics} data-n={Math.min(photos.length, 2)}>
        {photos.map((p, i) => (
          <EntryPhoto key={refKey(p)} img={p} onOpen={() => setOpen(i)} />
        ))}
      </div>
      <OriginalViewer open={open !== null} onClose={() => setOpen(null)} images={photos.map((img) => ({ img, label: THREAD.photoAlt }))} start={open ?? 0} />
    </>
  );
}
