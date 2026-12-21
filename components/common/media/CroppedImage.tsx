"use client";

/**
 * 넣은 그림을 칸에 맞춰 보여 주기 — 그림 넣기 창과 **같은 셈**(lib/media/crop.ts)을 써요.
 * - ratio(가로 ÷ 세로)를 주면 그 비율의 칸에 맞춤(crop)대로. null이면 원본 비율 그대로.
 * - 못 읽는 그림 · 지워진 그림은 빈칸이에요(D4 3-11 — 무엇이었는지 글로 알리지 않아요).
 */

import type { CSSProperties } from "react";
import { cropBackground } from "@/lib/media/crop";
import { DEFAULT_CROP, type Crop, type ImageRef } from "@/lib/media/refs";
import { useImageUrl } from "./useImageUrl";
import styles from "./media.module.css";

type Props = {
  img: ImageRef | null | undefined;
  ratio: number | null;
  crop?: Crop;
  /** 그림 설명(화면 읽기 도구) — 꾸밈 그림이면 비워요 */
  alt?: string;
  className?: string;
  /** 빈칸에 보일 글(없으면 무늬만) */
  emptyText?: string;
};

export function CroppedImage({ img, ratio, crop = DEFAULT_CROP, alt = "", className, emptyText }: Props) {
  const st = useImageUrl(img);
  const box: CSSProperties = ratio ? { aspectRatio: String(ratio) } : {};
  if (st.status !== "ok") {
    return (
      <span className={[styles.slotEmpty, className].filter(Boolean).join(" ")} style={{ ...box, ...(ratio ? {} : { aspectRatio: "4 / 3" }) }} data-state={st.status} aria-hidden={emptyText ? undefined : true}>
        {st.status === "loading" ? null : emptyText}
      </span>
    );
  }
  const { url, w, h } = st.image;
  if (!ratio) {
    // eslint-disable-next-line @next/next/no-img-element -- 잠깐 쓰는 주소 · 바뀌는 그림이라 Next 그림 최적화를 쓰지 않아요
    return <img src={url} alt={alt} width={w} height={h} className={[styles.slotImg, className].filter(Boolean).join(" ")} loading="lazy" decoding="async" draggable={false} />;
  }
  const bg = cropBackground(w, h, ratio, crop);
  return (
    <span
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
      className={[styles.slotCrop, className].filter(Boolean).join(" ")}
      style={{ ...box, backgroundImage: `url("${url.replace(/"/g, "%22")}")`, ...bg }}
    />
  );
}
