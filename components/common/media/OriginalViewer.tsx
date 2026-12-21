"use client";

/**
 * 원본 보기 창(시안 5-3 Pair-Full "원본 보기": 그림 · ‹ N / M › · [이 그림 받기] · [닫기]).
 * - 여러 장이면 ‹ › 버튼 · 키보드 ← → · 옆으로 밀기(손가락 · 마우스 공용)로 넘겨요.
 * - [이 그림 받기]는 원본 받기 문(file_original)이 권한을 본 뒤 준 주소로만 받아요(진짜는 잠깐 쓰는 주소 — D8 3-3).
 * - big(포스팅 본문 사진 · 2026-12-16) = 창을 화면 가득 쓰고, 화면보다 큰 사진은 [원본 크기로](또는 사진 누르기)로 줄이지 않은 크기로 봐요.
 *   그때는 창 안에서 밀어서(마우스는 끌어서) 둘러봐요. 화면보다 작은 사진은 처음부터 원본 크기예요.
 * - 못 읽는 그림은 빈칸이고 받기 버튼도 없어요.
 */

import { useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { file_original } from "@/lib/data";
import type { ImageUrl } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { refKey, type ImageRef } from "@/lib/media/refs";
import { PHOTO_VIEW } from "@/lib/text/media";
import { Button } from "../Button";
import { Dialog } from "../Dialog";
import styles from "./media.module.css";

type Props = {
  open: boolean;
  onClose: () => void;
  images: { img: ImageRef; label: string }[];
  start?: number;
  big?: boolean;
};

const SWIPE = 48;
/** 이보다 덜 움직였으면 누르기 */
const TAP = 6;

export function OriginalViewer({ open, onClose, images, start = 0, big = false }: Props) {
  const [prevOpen, setPrevOpen] = useState(open);
  const [index, setIndex] = useState(start);
  /** 줄이지 않고 원본 크기로 보는 중 · 원본이 화면보다 큰가 */
  const [actual, setActual] = useState(false);
  const [larger, setLarger] = useState(false);
  if (open !== prevOpen) {
    setPrevOpen(open);
    setActual(false);
    setLarger(false);
    if (open) setIndex(Math.min(Math.max(0, start), Math.max(0, images.length - 1)));
  }
  const cur = images[index];
  const q = useDoor<ImageUrl>("file_original", [cur ? refKey(cur.img) : ""], () => file_original(cur?.img), open && !!cur);
  const image = q.data?.ok ? q.data.data : null;
  const down = useRef<{ x: number; y: number; id: number; left: number; top: number } | null>(null);
  const many = images.length > 1;
  const stage = useRef<HTMLDivElement>(null);
  const go = (d: number) => {
    setActual(false);
    setLarger(false);
    setIndex((i) => (images.length ? (i + d + images.length) % images.length : 0));
  };
  /** 줄여서 보이는 중인가(원본이 화면보다 큰가) */
  const measure = (el: HTMLImageElement | null) => {
    if (big && el?.naturalWidth && !actual) setLarger(el.naturalWidth > el.clientWidth + 1 || el.naturalHeight > el.clientHeight + 1);
  };
  const zoomable = big && larger;
  /** 누른 곳이 가운데 오게 원본 크기로 */
  const toggle = (px = 0.5, py = 0.5) => {
    const next = !actual;
    setActual(next);
    if (next)
      requestAnimationFrame(() => {
        const s = stage.current;
        s?.scrollTo(px * s.scrollWidth - s.clientWidth / 2, py * s.scrollHeight - s.clientHeight / 2);
      });
  };

  return (
    <Dialog open={open} onClose={onClose} title={cur ? `${cur.label} 원본` : "원본 보기"} className={[styles.viewer, big ? styles.viewerBig : ""].join(" ")} testId="original-viewer">
      <div
        ref={stage}
        className={styles.viewerStage}
        data-actual={actual ? "1" : "0"}
        data-zoom={zoomable ? "1" : "0"}
        tabIndex={0}
        role="group"
        aria-label={many ? "원본 그림 · 옆으로 밀거나 화살표로 넘겨요" : "원본 그림"}
        onKeyDown={(e) => {
          if (!many || actual) return; // 원본 크기일 때 화살표는 사진을 둘러보는 데 써요
          if (e.key === "ArrowLeft") go(-1);
          if (e.key === "ArrowRight") go(1);
        }}
        onPointerDown={(e) => {
          if (e.pointerType === "mouse" && e.button !== 0) return;
          const s = e.currentTarget;
          down.current = { x: e.clientX, y: e.clientY, id: e.pointerId, left: s.scrollLeft, top: s.scrollTop };
          if (actual && e.pointerType === "mouse") s.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = down.current;
          // 손가락은 브라우저가 굴려 주고, 마우스는 끌어서 둘러봐요
          if (!actual || !d || d.id !== e.pointerId || e.pointerType !== "mouse") return;
          e.currentTarget.scrollTo(d.left - (e.clientX - d.x), d.top - (e.clientY - d.y));
        }}
        onPointerUp={(e) => {
          const s = down.current;
          down.current = null;
          if (!s || s.id !== e.pointerId) return;
          const dx = e.clientX - s.x;
          const pic = e.currentTarget.querySelector("img")?.getBoundingClientRect();
          if (Math.hypot(dx, e.clientY - s.y) < TAP) {
            const on = pic && e.clientX >= pic.left && e.clientX <= pic.right && e.clientY >= pic.top && e.clientY <= pic.bottom;
            if (zoomable && on) toggle((e.clientX - pic.left) / pic.width, (e.clientY - pic.top) / pic.height);
          } else if (many && !actual && Math.abs(dx) >= SWIPE) go(dx < 0 ? 1 : -1);
        }}
        onPointerCancel={() => (down.current = null)}
      >
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- 원본 그대로 보여 줘요
          <img key={image.url} src={image.url} alt={cur?.label ?? ""} className={styles.viewerImg} draggable={false} onLoad={(e) => measure(e.currentTarget)} />
        ) : (
          <span className={styles.viewerEmpty}>{q.isPending ? "불러오는 중…" : "이 그림을 볼 수 없어요"}</span>
        )}
      </div>
      <div className={styles.viewerBar}>
        {many && (
          <button type="button" className={styles.iconBtn} aria-label="이전 그림" onClick={() => go(-1)}>
            <Icon name="chevronLeft" />
          </button>
        )}
        {many && (
          <span className={styles.viewerNo} aria-live="polite">
            {index + 1} / {images.length}
          </span>
        )}
        {many && (
          <button type="button" className={styles.iconBtn} aria-label="다음 그림" onClick={() => go(1)}>
            <Icon name="chevronRight" />
          </button>
        )}
        {image && zoomable && (
          <Button onClick={() => toggle()}>
            <Icon name={actual ? "zoomOut" : "zoomIn"} size={18} />
            {actual ? PHOTO_VIEW.fit : PHOTO_VIEW.actual}
          </Button>
        )}
        {image && (
          <a className={styles.viewerGet} href={image.url} download={image.name} rel="noopener">
            <Icon name="download" size={18} />이 그림 받기
          </a>
        )}
        <Button onClick={onClose}>닫기</Button>
      </div>
    </Dialog>
  );
}
