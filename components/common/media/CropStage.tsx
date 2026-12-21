"use client";

/**
 * 맞추는 칸(시안 5-15 Pair-Edit "그림 넣기" 창: "끌어서 위치, 휠로 크기" + 확대 · 좌우 · 위아래 막대).
 *
 * - 끌기는 마우스 · 손가락 · 펜 공용(포인터 이벤트 — 00 문서 규칙 18). 두 손가락을 벌리면 확대.
 * - 휠 · 막대 · 키보드(화살표 = 옮기기, + / − = 확대)로도 똑같이 돼요. 칸 바깥은 어둡게 보여 줘요.
 * - 원본 비율 그대로(ratio = null)면 맞출 것이 없어서 그림만 보여 줘요.
 * - 셈은 lib/media/crop.ts — 넣은 뒤 보이는 모습(CroppedImage)과 같아요.
 */

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { CROP } from "@/lib/config/limits";
import type { ImageUrl } from "@/lib/data/types";
import { coverBox, dragCrop, fitRatio } from "@/lib/media/crop";
import type { Crop } from "@/lib/media/refs";
import { zoomText } from "@/lib/text/media";
import styles from "./media.module.css";

type Props = {
  image: ImageUrl;
  ratio: number | null;
  crop: Crop;
  onChange: (c: Crop) => void;
  zoom?: { min: number; max: number };
};

const PAD = 16;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function CropStage({ image, ratio, crop, onChange, zoom = CROP.zoomPct }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ crop: Crop; dist: number; x: number; y: number } | null>(null);
  const cropRef = useRef(crop);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    cropRef.current = crop;
    onChangeRef.current = onChange;
  }, [crop, onChange]);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  const r = ratio ?? image.w / image.h;
  const frame = fitRatio(r, Math.max(1, size.w - PAD * 2), Math.max(1, size.h - PAD * 2));
  const frameLeft = (size.w - frame.width) / 2;
  const frameTop = (size.h - frame.height) / 2;
  const box = ratio ? coverBox(image.w, image.h, frame.width, frame.height, crop) : { width: frame.width, height: frame.height, left: 0, top: 0 };
  const fixed = ratio === null;

  const setZoom = (z: number) => onChangeRef.current({ ...cropRef.current, zoom: Math.round(clamp(z, zoom.min, zoom.max)) });

  // 휠로 확대 — 화면이 같이 밀리지 않게 수동 리스너(passive: false)
  useEffect(() => {
    const el = stageRef.current;
    if (!el || fixed) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const c = cropRef.current;
      onChangeRef.current({ ...c, zoom: Math.round(clamp(c.zoom + (e.deltaY < 0 ? CROP.zoomStep : -CROP.zoomStep), zoom.min, zoom.max)) });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [fixed, zoom.min, zoom.max]);

  const distance = () => {
    const [a, b] = Array.from(pointers.current.values());
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  const begin = () => {
    const [p] = Array.from(pointers.current.values());
    start.current = { crop: cropRef.current, dist: distance(), x: p?.x ?? 0, y: p?.y ?? 0 };
  };

  const imgStyle: CSSProperties = { width: box.width, height: box.height, left: frameLeft + box.left, top: frameTop + box.top };

  return (
    <div className={styles.cropWrap}>
      <div
        ref={stageRef}
        className={styles.stage}
        data-fixed={fixed ? "1" : "0"}
        tabIndex={fixed ? -1 : 0}
        role={fixed ? undefined : "group"}
        aria-label={fixed ? undefined : "보일 부분 맞추기 · 끌어서 옮기고, 휠이나 두 손가락으로 크기를 바꿔요 · 화살표로도 옮겨요"}
        data-testid="crop-stage"
        onPointerDown={(e) => {
          if (fixed) return;
          try {
            e.currentTarget.setPointerCapture(e.pointerId); // 칸 밖으로 끌어도 놓치지 않게
          } catch {
            /* 이미 끝난 포인터 — 붙잡지 않아도 돼요 */
          }
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          begin();
        }}
        onPointerMove={(e) => {
          if (fixed || !pointers.current.has(e.pointerId) || !start.current) return;
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const s = start.current;
          if (pointers.current.size >= 2 && s.dist > 0) {
            setZoom(s.crop.zoom * (distance() / s.dist));
            return;
          }
          onChangeRef.current(dragCrop(s.crop, e.clientX - s.x, e.clientY - s.y, image.w, image.h, frame.width, frame.height));
        }}
        onPointerUp={(e) => {
          pointers.current.delete(e.pointerId);
          if (pointers.current.size > 0) begin();
          else start.current = null;
        }}
        onPointerCancel={(e) => {
          pointers.current.delete(e.pointerId);
          start.current = null;
        }}
        onKeyDown={(e) => {
          if (fixed) return;
          const c = cropRef.current;
          const step = CROP.posStep;
          const map: Record<string, Crop> = {
            ArrowLeft: { ...c, x: clamp(c.x - step, 0, 100) },
            ArrowRight: { ...c, x: clamp(c.x + step, 0, 100) },
            ArrowUp: { ...c, y: clamp(c.y - step, 0, 100) },
            ArrowDown: { ...c, y: clamp(c.y + step, 0, 100) },
          };
          if (map[e.key]) {
            e.preventDefault();
            onChangeRef.current(map[e.key]!);
          } else if (e.key === "+" || e.key === "=") {
            e.preventDefault();
            setZoom(c.zoom + CROP.zoomStep);
          } else if (e.key === "-") {
            e.preventDefault();
            setZoom(c.zoom - CROP.zoomStep);
          }
        }}
      >
        {size.w > 0 && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- 맞추는 동안의 원본 미리보기 */}
            <img src={image.url} alt="" className={styles.stageImg} style={imgStyle} draggable={false} />
            <span className={styles.frame} style={{ left: frameLeft, top: frameTop, width: frame.width, height: frame.height }} aria-hidden="true" />
          </>
        )}
      </div>
      {!fixed && (
        <div className={styles.sliders}>
          <label className={styles.slider}>
            <span>확대 {zoomText(crop.zoom)}</span>
            <input type="range" min={zoom.min} max={zoom.max} step={1} value={crop.zoom} onChange={(e) => setZoom(Number(e.target.value))} />
          </label>
          <label className={styles.slider}>
            <span>좌우</span>
            <input type="range" min={0} max={100} step={1} value={crop.x} onChange={(e) => onChange({ ...crop, x: Number(e.target.value) })} />
          </label>
          <label className={styles.slider}>
            <span>위아래</span>
            <input type="range" min={0} max={100} step={1} value={crop.y} onChange={(e) => onChange({ ...crop, y: Number(e.target.value) })} />
          </label>
        </div>
      )}
    </div>
  );
}
