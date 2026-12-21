"use client";

/**
 * 고른 사진들(시안 3-3 왼쪽 칸 "N장 · 끌어서 순서 바꾸기" · 3-4 아래 줄 "N / M · 눌러서 다른 사진 맞추기").
 *
 * - 누르면 그 사진을 맞춰요(오른쪽 · 위 칸). 번호는 올라가는 차례예요(묶음이면 그 안의 차례).
 * - 순서 바꾸기: 끌어서(마우스 · 펜 · 손가락 공용 — 넓은 화면) + 지금 사진의 [앞으로] [뒤로] 버튼(00 문서 규칙 18 · 모든 화면).
 *   폰 줄에서는 끌기를 끄고(줄을 손가락으로 밀어 보는 것과 겹쳐서) 버튼만 써요.
 * - × = 이 사진 빼기(아직 안 올렸으니 묻지 않아요 — D4 3-1 "빼기").
 */

import { useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { UPLOAD } from "@/lib/text/album";
import type { LocalPhoto } from "./useLocalPhotos";
import styles from "./upload.module.css";

type Props = {
  photos: LocalPhoto[];
  current: number;
  onSelect: (i: number) => void;
  onRemove?: (key: string) => void;
  onMove: (from: number, to: number) => void;
  /** 끌어서 순서 바꾸기(넓은 화면) */
  draggable: boolean;
  look: "grid" | "row";
};

const START = 6;

export function PhotoStrip({ photos, current, onSelect, onRemove, onMove, draggable, look }: Props) {
  const drag = useRef<{ from: number; x: number; y: number; id: number; on: boolean } | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const justDragged = useRef(false);

  const indexAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-strip-index]");
    return el ? Number(el.dataset.stripIndex) : null;
  };

  const cur = photos[current];
  return (
    <div className={styles.strip} data-look={look}>
      <ol className={look === "grid" ? styles.stripGrid : styles.stripRow} data-testid="upload-strip">
        {photos.map((p, i) => (
          <li key={p.key} className={styles.stripItem} data-strip-index={i} data-over={over === i && dragging !== null && dragging !== i ? "1" : "0"} data-dragging={dragging === i ? "1" : "0"}>
            <button
              type="button"
              className={styles.stripThumb}
              aria-current={i === current ? "true" : undefined}
              aria-label={UPLOAD.select(UPLOAD.label(i + 1))}
              style={{ touchAction: draggable ? "none" : undefined }}
              onPointerDown={(e) => {
                if (!draggable || e.button !== 0) return;
                drag.current = { from: i, x: e.clientX, y: e.clientY, id: e.pointerId, on: false };
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!d || d.id !== e.pointerId) return;
                if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) >= START) {
                  d.on = true;
                  setDragging(d.from);
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    /* 이미 끝난 포인터 */
                  }
                }
                if (d.on) setOver(indexAt(e.clientX, e.clientY));
              }}
              onPointerUp={(e) => {
                const d = drag.current;
                drag.current = null;
                setDragging(null);
                setOver(null);
                if (!d || d.id !== e.pointerId || !d.on) return;
                justDragged.current = true; // 끌기가 끝난 뒤 따라오는 누르기는 무시
                const to = indexAt(e.clientX, e.clientY);
                if (to !== null && to !== d.from) {
                  onMove(d.from, to);
                  onSelect(to);
                }
              }}
              onPointerCancel={() => {
                drag.current = null;
                setDragging(null);
                setOver(null);
              }}
              onClick={() => {
                if (justDragged.current) {
                  justDragged.current = false;
                  return;
                }
                onSelect(i);
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- 이 기기 안의 미리보기(아직 안 올림) */}
              <img src={p.url} alt="" className={styles.stripImg} draggable={false} />
              <span className={styles.stripNo} aria-hidden="true">
                {i + 1}
              </span>
              {look === "grid" && <span className={styles.stripTags}>{p.tags.length ? p.tags.map((t) => `#${t}`).join(" ") : UPLOAD.noTag}</span>}
            </button>
            {onRemove && (
              <button type="button" className={styles.stripRemove} aria-label={UPLOAD.remove(UPLOAD.label(i + 1))} onClick={() => onRemove(p.key)}>
                <span className={styles.stripRemoveFace}>
                  <Icon name="close" size={14} />
                </span>
              </button>
            )}
          </li>
        ))}
      </ol>
      {cur && photos.length > 1 && (
        <div className={styles.order} role="group" aria-label={`${UPLOAD.label(current + 1)} ${UPLOAD.order}`}>
          <span className={styles.orderLabel}>
            {UPLOAD.label(current + 1)} {UPLOAD.order}
          </span>
          <button
            type="button"
            className={styles.orderBtn}
            disabled={current === 0}
            onClick={() => {
              onMove(current, current - 1);
              onSelect(current - 1);
            }}
          >
            <Icon name="arrowLeft" size={16} />
            {UPLOAD.moveBack}
          </button>
          <button
            type="button"
            className={styles.orderBtn}
            disabled={current === photos.length - 1}
            onClick={() => {
              onMove(current, current + 1);
              onSelect(current + 1);
            }}
          >
            {UPLOAD.moveFwd}
            <Icon name="arrowRight" size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
