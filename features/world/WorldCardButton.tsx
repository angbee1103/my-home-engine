"use client";
/** 세계 카드 한 장(시안 10-5 .wc) — 대표 그림이 있으면 그림 위에 글씨(밝기에 따라 막의 색) · 없으면 그 세계의 색 */
import { useImageUrl } from "@/components/common/media/useImageUrl";
import type { Viewer } from "@/lib/auth/types";
import type { BoardView } from "@/lib/config/keys";
import { WT } from "@/lib/world/text";
import type { WorldCard } from "@/lib/world/types";
import { tagsOf } from "@/lib/world/view";
import { CoverLayer } from "./CoverLayer";
import { Tags } from "./Tags";
import { themedStyle } from "./themed";
import styles from "./world.module.css";

export function WorldCardButton({ card: w, viewer, view, on, onPick }: { card: WorldCard; viewer: Viewer; view: BoardView; on: boolean; onPick: () => void }) {
  const img = useImageUrl(w.pic);
  const pic = img.status === "ok" ? img.image.url : null;
  return (
    <button
      type="button"
      className={`${styles.card} ${styles.themed}`}
      style={themedStyle(w.design)}
      data-pic={pic ? (w.bright === "light" ? "light" : "dark") : undefined}
      aria-pressed={on}
      onClick={onPick}
      data-testid="world-card"
    >
      {pic ? <CoverLayer url={pic} crop={w.pic_fit.card} /> : null}
      <span className={styles.cardText}>
        <b>{w.name}</b>
        {w.one ? <span className={styles.one}>{w.one}</span> : null}
        <Tags tags={tagsOf(viewer, w, view)} />
        <span className={styles.meta}>{WT.meta(w.gm, w.n, w.max)}</span>
      </span>
    </button>
  );
}
