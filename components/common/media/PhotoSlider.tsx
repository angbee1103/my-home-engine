"use client";

/**
 * 사진 묶음 — 한 칸 안에서 ‹ ›로 넘겨 보는 사진(포스팅 본문 · 2026-12-16).
 *
 * - 넘기기: 양옆 ‹ › 단추 · 옆으로 밀기(마우스 · 손가락 · 펜 공용) · 칸에 초점이 있으면 ← → 자판. 처음과 끝에서는 멈춰요.
 * - 꺽쇠는 사진 바깥 양옆에 있고(사진을 안 가려요), 묶음 겉에는 테두리 · 바탕색이 없어요. 사진을 누르면 크게 봐요(onOpen).
 * - 칸의 높이는 묶음에서 가장 긴 사진에 맞춰요(넘길 때마다 아래 글이 오르내리지 않게 · 화면 높이의 80%까지). 사진은 자르지 않아요.
 * - 사진은 지금 보는 것과 바로 옆만 불러와요(묶음이 커도 처음부터 다 받지 않게 — 24 문서). 못 보는 사진은 빈칸이에요.
 * - 기기의 "동작 줄이기" · 홈의 "모션 끄기"면 미끄러지지 않고 바로 바뀌어요(CSS).
 */

import { useCallback, useEffect, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/icons/Icon";
import { refKey, type ImageRef } from "@/lib/media/refs";
import { useSwipe } from "@/lib/shell/useSwipe";
import { SLIDER } from "@/lib/text/media";
import { useImageUrl } from "./useImageUrl";
import styles from "./slider.module.css";

type Size = { w: number; h: number };

function Slide({ img, near, shown, no, total, onSize }: { img: ImageRef; near: boolean; shown: boolean; no: number; total: number; onSize: (no: number, s: Size) => void }) {
  const st = useImageUrl(img);
  const [seen, setSeen] = useState(near);
  if (near && !seen) setSeen(true);
  const ok = st.status === "ok" ? st.image : null;
  // 크기는 주소와 같이 와요(사진을 안 받아도 알아요)
  const w = ok ? Math.max(1, ok.w) : 0;
  const h = ok ? Math.max(1, ok.h) : 0;
  useEffect(() => {
    if (w && h) onSize(no, { w, h });
  }, [no, w, h, onSize]);
  return (
    <div className={styles.slide} aria-hidden={shown ? undefined : true} data-shown={shown ? "1" : "0"}>
      {ok && seen ? (
        // eslint-disable-next-line @next/next/no-img-element -- 잠깐 쓰는 주소라 Next 그림 최적화를 쓰지 않아요
        <img src={ok.url} alt={SLIDER.alt(no, total)} className={styles.img} decoding="async" draggable={false} />
      ) : (
        <span className={styles.none} data-state={st.status}>
          {st.status === "none" ? SLIDER.none : null}
        </span>
      )}
    </div>
  );
}

export function PhotoSlider({ imgs, onOpen }: { imgs: readonly ImageRef[]; onOpen?: (i: number) => void }) {
  const n = imgs.length;
  const [at, setAt] = useState(0);
  const cur = Math.min(at, n - 1);
  const [sizes, setSizes] = useState<Record<number, Size>>({});
  const onSize = useCallback((no: number, s: Size) => setSizes((x) => ({ ...x, [no]: s })), []);
  const go = (d: number) => setAt((x) => Math.max(0, Math.min(n - 1, Math.min(x, n - 1) + d)));
  const swipe = useSwipe((d) => go(d));
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" && e.target === e.currentTarget && onOpen) return onOpen(cur);
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    go(e.key === "ArrowLeft" ? -1 : 1);
  };
  const known = Object.values(sizes);
  const ratio = known.length ? Math.min(...known.map((s) => s.w / s.h)) : 4 / 3;
  // 사진이 제 크기보다(또는 화면 높이의 80%보다) 커지지 않는 폭 — 꺽쇠가 사진 바로 옆에 붙게
  const all = known.length === n;
  const fit = all ? { ["--slide-w" as string]: `${Math.max(...known.map((s) => s.w))}px`, ["--slide-r" as string]: String(Math.max(...known.map((s) => s.w / s.h))) } : undefined;

  return (
    <div className={styles.slider} style={fit} data-fit={all ? "1" : "0"} role="group" aria-roledescription={SLIDER.role} aria-label={SLIDER.label(n)} tabIndex={0} onKeyDown={onKey} data-testid="photo-slider">
      <button type="button" className={styles.nav} aria-label={SLIDER.prev} disabled={cur === 0} onClick={() => go(-1)}>
        <Icon name="chevronLeft" size={28} />
      </button>
      <div className={styles.stage} style={{ aspectRatio: String(ratio) }} data-open={onOpen ? "1" : "0"} {...swipe.handlers} onClick={onOpen && swipe.guard(() => onOpen(cur))} data-testid="photo-slider-stage">
        <div className={styles.track} style={{ transform: `translateX(-${cur * 100}%)` }}>
          {imgs.map((img, i) => (
            <Slide key={`${i}-${refKey(img)}`} img={img} near={Math.abs(i - cur) <= 1} shown={i === cur} no={i + 1} total={n} onSize={onSize} />
          ))}
        </div>
        <span className={styles.no} aria-live="polite" data-testid="photo-slider-no">
          {cur + 1} / {n}
        </span>
      </div>
      <button type="button" className={styles.nav} aria-label={SLIDER.next} disabled={cur === n - 1} onClick={() => go(1)}>
        <Icon name="chevronRight" size={28} />
      </button>
    </div>
  );
}
