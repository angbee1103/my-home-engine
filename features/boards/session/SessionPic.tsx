"use client";

/**
 * 세션카드 그림 — **자르지 않고 원본 비율 그대로**(시안 9-1). 칸을 그림 비율로 잡아서 그리면 꼭 맞고(cover),
 * 비율이 다른 칸에 넣으면 안에 맞춰 넣어요(contain — 넘치는 곳 없이).
 *
 * - 스포일러로 가린 세션은 흐리게 + 가운데 "스포일러 주의"(그림 자체는 받지만 보이지 않게 — 가림은 쓴 사람이 정한 꾸밈이라 비밀이 아니에요).
 * - 그림이 없거나 못 읽으면 빈 무늬 칸(무엇이었는지 글로 알리지 않아요 — D4 3-11).
 */

import type { CSSProperties } from "react";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import type { ImageRef } from "@/lib/media/refs";
import { SPOIL } from "@/lib/text/session";
import styles from "./session.module.css";

type Props = {
  img: ImageRef | null;
  /** cover = 칸이 그림 비율과 같을 때 · contain = 칸 안에 맞춰 넣기 */
  fit?: "cover" | "contain";
  hidden?: boolean;
  className?: string;
  style?: CSSProperties;
  /** 위쪽에 붙여 보이기(카드 상자 — 시안 `background-position: center top`) */
  top?: boolean;
  /** 가린 그림 위 "스포일러 주의" 글(작은 그림에서는 글 없이 흐리게만) */
  mark?: boolean;
};

export function SessionPic({ img, fit = "cover", hidden = false, className, style, top = false, mark = true }: Props) {
  const st = useImageUrl(img);
  const url = st.status === "ok" ? st.image.url : null;
  return (
    <span className={[styles.pic, className].filter(Boolean).join(" ")} style={style} data-spoil={hidden ? "1" : "0"} aria-hidden="true">
      <span
        className={styles.im}
        data-fit={fit}
        data-empty={url ? "0" : "1"}
        style={url ? { backgroundImage: `url("${url.replace(/"/g, "%22")}")`, backgroundPosition: top ? "center top" : "center" } : undefined}
      />
      {hidden && mark && (
        <span className={styles.spol}>
          <b>{SPOIL.cover}</b>
        </span>
      )}
    </span>
  );
}

/** 칸 하나에 원본 비율로 들어갈 크기(가로 mw · 세로 mh 안에서) */
export function fitBox(ar: number, mw: number, mh: number): { w: number; h: number } {
  let w = mw;
  let h = mw / ar;
  if (h > mh) {
    h = mh;
    w = mh * ar;
  }
  return { w: Math.round(w), h: Math.round(h) };
}
