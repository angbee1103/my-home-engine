"use client";

/**
 * 고른 사진들의 작은 그림 줄 — 누르면 고르고 [앞으로] · [뒤로] · [빼기](여러 장 넣기 창 · 편집기의 사진 묶음 · 2026-12-16).
 * 끌기 대신 단추만 둬요(폰에서 작은 그림을 끌면 화면이 같이 밀려서).
 * onChange는 "새 차례 = 옛 번호의 목록"을 줘요(뺀 것은 빠짐).
 */

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { refKey, type ImageRef } from "@/lib/media/refs";
import { MULTI } from "@/lib/text/media";
import { CroppedImage } from "./CroppedImage";
import styles from "./media.module.css";

export function PhotoChips({ imgs, onChange }: { imgs: readonly ImageRef[]; onChange: (order: number[]) => void }) {
  const [sel, setSel] = useState<number | null>(null);
  const cur = sel !== null && sel < imgs.length ? sel : null;
  const move = (d: -1 | 1) => {
    if (cur === null) return;
    const j = cur + d;
    if (j < 0 || j >= imgs.length) return;
    setSel(j);
    onChange(imgs.map((_, i) => (i === cur ? j : i === j ? cur : i)));
  };
  return (
    <div className={styles.chips} data-testid="photo-chips">
      <div className={styles.chipGrid}>
        {imgs.map((img, i) => (
          <button key={`${i}-${refKey(img)}`} type="button" className={styles.chip} aria-pressed={cur === i} aria-label={MULTI.thumb(i + 1)} onClick={() => setSel(cur === i ? null : i)}>
            <CroppedImage img={img} ratio={1} />
            <span className={styles.chipNo} aria-hidden="true">
              {i + 1}
            </span>
          </button>
        ))}
      </div>
      {cur !== null && (
        <div className={styles.chipActs} role="group" aria-label={MULTI.thumb(cur + 1)}>
          <button type="button" className={styles.chipBtn} disabled={cur === 0} onClick={() => move(-1)}>
            <Icon name="chevronLeft" size={16} />
            {MULTI.front}
          </button>
          <button type="button" className={styles.chipBtn} disabled={cur === imgs.length - 1} onClick={() => move(1)}>
            {MULTI.back}
            <Icon name="chevronRight" size={16} />
          </button>
          <button
            type="button"
            className={styles.chipBtn}
            onClick={() => {
              setSel(null);
              onChange(imgs.map((_, i) => i).filter((i) => i !== cur));
            }}
          >
            <Icon name="close" size={16} />
            {MULTI.remove}
          </button>
        </div>
      )}
    </div>
  );
}
