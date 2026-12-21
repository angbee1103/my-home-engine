"use client";

/**
 * 페어틀의 그림 칸 하나(시안 5-3 ~ 5-8의 `.ph` + 편집 중 `.ef` ✎).
 * - 보기: 그림이 있으면 누르면 원본 보기(D4 4-4 "그림 → 원본 보기") · 없으면 무늬 빈칸(누를 수 없음).
 * - 편집 중(쓴 사람): 칸 전체가 그림 넣기 · 자르기 단추(오른쪽 위 ✎ 딱지).
 * - fill: 칸을 꽉 채워 잘라요(화면 가득 그림 — 맞춘 비율의 그림을 칸보다 작아지지 않게 가운데에 놓음).
 */

import type { CSSProperties, ReactNode } from "react";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { Icon } from "@/components/icons/Icon";
import type { Crop, ImageRef } from "@/lib/media/refs";
import { FRAME_PIC } from "@/lib/text/pairFrames";
import styles from "./frame.module.css";

type Props = {
  img: ImageRef | null | undefined;
  ratio: number | null;
  crop?: Crop;
  label: string;
  editing: boolean;
  onEdit?: () => void;
  onView?: () => void;
  /** 칸을 꽉 채워 자름(화면 가득) */
  fill?: boolean;
  /** 빈칸에 보일 글(편집 중에만 — 보는 사람에게는 무늬만) */
  emptyText?: string;
  className?: string;
  style?: CSSProperties;
  /** 그림 위에 얹을 것(이름 딱지 등) */
  children?: ReactNode;
  testId?: string;
};

export function FramePic({
  img,
  ratio,
  crop,
  label,
  editing,
  onEdit,
  onView,
  fill,
  emptyText,
  className,
  style,
  children,
  testId,
}: Props) {
  const inner = img ? (
    fill && ratio ? (
      <span
        className={styles.fill}
        style={{ ["--r" as string]: String(ratio) }}
      >
        <CroppedImage img={img} ratio={ratio} crop={crop} />
      </span>
    ) : (
      <CroppedImage
        img={img}
        ratio={ratio}
        crop={crop}
        className={styles.picImg}
      />
    )
  ) : (
    <span className={styles.picEmpty}>{editing ? emptyText : null}</span>
  );
  const cls = [styles.pic, className].filter(Boolean).join(" ");
  if (editing && onEdit) {
    return (
      <button
        type="button"
        className={cls}
        style={style}
        data-edit="1"
        data-empty={img ? "0" : "1"}
        aria-label={FRAME_PIC.edit(label)}
        onClick={onEdit}
        data-testid={testId}
      >
        {inner}
        {children}
        <span className={styles.picChip} aria-hidden="true" data-noshot="">
          <Icon name="image" size={14} />
        </span>
      </button>
    );
  }
  if (img && onView) {
    return (
      <button
        type="button"
        className={cls}
        style={style}
        data-view="1"
        aria-label={FRAME_PIC.view(label)}
        onClick={onView}
        data-testid={testId}
      >
        {inner}
        {children}
      </button>
    );
  }
  return (
    <span
      className={cls}
      style={style}
      data-empty={img ? "0" : "1"}
      data-testid={testId}
    >
      {inner}
      {children}
    </span>
  );
}
