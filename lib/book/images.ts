/**
 * 표지 사진 → PDF에 넣을 그림(F15 · 이 기기 안에서만).
 * 칸에 보이는 부분만 잘라(확대 · 보이는 곳) 인쇄에 넉넉한 크기(400dpi)까지만 남기고, 흑백이면 흑백으로 바꿔 JPEG로 만들어요.
 * 투명한 부분은 표지 바탕색으로 채워요(표지 바탕 위에 놓이는 그림이라 보이는 모습이 같아요).
 */

import { BOOK_IMAGE_PX } from "@/lib/config/limits";
import type { CoverImage } from "./settings";

const MAX_DPI = 400;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const im = new Image();
    im.decoding = "async";
    im.onload = () => ok(im);
    im.onerror = () => fail(new Error("image"));
    im.src = url;
  });
}

/** 보이는 부분(원본 픽셀) — 미리보기의 SVG와 같은 셈(cover로 꽉 채우고 확대 · 보이는 곳 %) */
export function visibleRect(iw: number, ih: number, bw: number, bh: number, zoom: number, px: number, py: number) {
  const k = Math.max(bw / iw, bh / ih) * (zoom / 100); // mm / 원본 px
  const dw = iw * k;
  const dh = ih * k;
  const dx = (bw - dw) * (px / 100);
  const dy = (bh - dh) * (py / 100);
  return { k, dx, dy, dw, dh, sx: -dx / k, sy: -dy / k, sw: bw / k, sh: bh / k };
}

export async function cropForPdf(img: CoverImage, box: { w: number; h: number }, zoom: number, px: number, py: number, gray: boolean, bg: string): Promise<Uint8Array> {
  const im = await loadImage(img.url);
  const iw = im.naturalWidth || img.w;
  const ih = im.naturalHeight || img.h;
  const r = visibleRect(iw, ih, box.w, box.h, zoom, px, py);
  const maxW = Math.min(r.sw, (box.w / 25.4) * MAX_DPI, BOOK_IMAGE_PX);
  const scale = maxW / r.sw;
  const ow = Math.max(1, Math.round(r.sw * scale));
  const oh = Math.max(1, Math.min(BOOK_IMAGE_PX, Math.round(r.sh * scale)));
  const c = document.createElement("canvas");
  c.width = ow;
  c.height = oh;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, ow, oh);
  ctx.drawImage(im, r.sx, r.sy, r.sw, r.sh, 0, 0, ow, oh);
  if (gray) {
    const d = ctx.getImageData(0, 0, ow, oh);
    const a = d.data;
    for (let i = 0; i < a.length; i += 4) {
      const y = Math.round(0.299 * a[i]! + 0.587 * a[i + 1]! + 0.114 * a[i + 2]!);
      a[i] = a[i + 1] = a[i + 2] = y;
    }
    ctx.putImageData(d, 0, 0);
  }
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.92));
  if (!blob) throw new Error("encode");
  return new Uint8Array(await blob.arrayBuffer());
}

/** 이 기기에서 고른 사진 — 이름표가 아니라 내용으로 그림인지 보고, 크기를 읽어요 */
export async function deviceImage(file: File): Promise<CoverImage | null> {
  const url = URL.createObjectURL(file);
  try {
    const im = await loadImage(url);
    if (!im.naturalWidth || !im.naturalHeight) throw new Error("size");
    return { url, w: im.naturalWidth, h: im.naturalHeight, label: file.name, from: "device" };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}
