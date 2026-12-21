"use client";

/**
 * 위젯 안의 사진 한 칸(F17) — 꽉 채우기 / 전체 보이기 · 확대 · 좌우 · 위아래(시안 8-1 · 8-5의 "보이는 부분 맞추기" 그대로).
 * 주소는 문(file_url)이 권한을 보고 줘요 — 못 읽으면 빈 칸(빗금)이에요.
 */

import type { CSSProperties, ReactNode } from "react";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import type { ImageRef } from "@/lib/media/refs";
import type { Fit } from "@/lib/widgets/content";
import styles from "./content.module.css";

type Props = {
  img: ImageRef | null;
  fit?: Fit;
  zoom?: number;
  x?: number;
  y?: number;
  className?: string;
  /** 그림이 없을 때 칸 안 글 */
  empty?: ReactNode;
  /** 갤러리처럼 맞춤 없이 가운데 위쪽(시안 50% 30%) */
  plain?: boolean;
};

export function picStyle(url: string, fit: Fit, zoom: number, x: number, y: number): CSSProperties {
  return {
    backgroundImage: `url(${JSON.stringify(url)})`,
    backgroundSize: fit,
    backgroundPosition: `${x}% ${y}%`,
    scale: String(zoom / 100),
    transformOrigin: `${x}% ${y}%`,
  };
}

export function WidgetPic({ img, fit = "cover", zoom = 100, x = 50, y = 50, className, empty, plain }: Props) {
  const st = useImageUrl(img);
  const url = st.status === "ok" ? st.image.url : null;
  const style = url ? (plain ? { backgroundImage: `url(${JSON.stringify(url)})` } : picStyle(url, fit, zoom, x, y)) : undefined;
  return (
    <div className={`${styles.pic} ${plain ? styles.plain : ""} ${className ?? ""}`} data-empty={url ? undefined : "1"} style={style} data-testid="widget-pic">
      {!url && empty}
    </div>
  );
}
