"use client";

/**
 * 페어틀의 ⋯ 메뉴(시안 5-5 · 5-7 PC는 누른 단추 아래 작은 창 · 5-4 · 5-6 · 5-8 폰은 아래에서 올라오는 창).
 * 칸: [자료로 보기 (기본형)](이 화면에서만 기본형 모양으로 — 페어의 페어틀 테마는 그대로) · [원본 한 번에 받기] · [이미지로 저장] ·
 *     [모션 끄기 / 켜기](틀이 원할 때) · [밝게 / 어둡게 보기](기본형 폰) · [닫기](폰).
 */

import Link from "@/components/common/Link";
import type { ReactNode } from "react";
import { Dialog } from "@/components/common/Dialog";
import { FRAME_TOP } from "@/lib/text/pairFrames";
import type { FrameTools } from "./types";
import styles from "./frame.module.css";

type Props = {
  open: boolean;
  anchor: HTMLElement | null;
  onClose: () => void;
  tools: FrameTools;
  /** 자료로 보기(기본형) 주소 — 기본형에서는 없음 */
  asDataHref?: string | null;
  motion?: boolean;
  /** 맨 앞에 더할 칸(기본형 폰의 밝게 / 어둡게) */
  first?: ReactNode;
  narrow: boolean;
};

export function FrameMenu({
  open,
  anchor,
  onClose,
  tools,
  asDataHref,
  motion,
  first,
  narrow,
}: Props) {
  const run = (fn: () => void) => () => {
    onClose();
    fn();
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={narrow ? FRAME_TOP.more : FRAME_TOP.menu}
      anchor={anchor}
      testId="pair-frame-menu"
    >
      <div className={styles.menu} style={{ position: "static" }} role="menu">
        {first}
        {asDataHref && (
          <Link
            role="menuitem"
            className={styles.menuItem}
            href={asDataHref}
            onClick={onClose}
          >
            {FRAME_TOP.asData}
          </Link>
        )}
        <button
          type="button"
          role="menuitem"
          className={styles.menuItem}
          onClick={run(tools.dl)}
          aria-disabled={tools.busy}
        >
          {FRAME_TOP.dl}
        </button>
        <button
          type="button"
          role="menuitem"
          className={styles.menuItem}
          onClick={run(tools.shot)}
          aria-disabled={tools.busy}
        >
          {FRAME_TOP.saveImg}
        </button>
        {motion && (
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={run(tools.toggleMotion)}
          >
            {tools.motionOff ? FRAME_TOP.motionOn : FRAME_TOP.motionOff}
          </button>
        )}
        {narrow && (
          <button
            type="button"
            role="menuitem"
            className={styles.menuItem}
            onClick={onClose}
          >
            {FRAME_TOP.close}
          </button>
        )}
      </div>
    </Dialog>
  );
}
