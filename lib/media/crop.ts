/**
 * 맞춤 계산 — 그림 넣기 창의 맞추는 칸과, 넣은 그림을 보여 주는 칸이 **같은 셈**을 써요.
 * 그래서 창에서 본 모습과 글 · 목록에서 보이는 모습이 같아요.
 *
 * 셈: 그림을 칸에 꽉 채운 크기(cover) × 확대 → 남는 만큼을 좌우 · 위아래 %로 밀어요.
 * CSS의 background-size / background-position 퍼센트와 같은 뜻이에요.
 */

import type { Crop } from "./refs";

export type Box = { width: number; height: number; left: number; top: number };

/** 칸(fw × fh)에 그림(iw × ih)을 맞춘 자리(px) */
export function coverBox(iw: number, ih: number, fw: number, fh: number, crop: Crop): Box {
  if (iw <= 0 || ih <= 0 || fw <= 0 || fh <= 0) return { width: fw, height: fh, left: 0, top: 0 };
  const scale = Math.max(fw / iw, fh / ih) * (crop.zoom / 100);
  const width = iw * scale;
  const height = ih * scale;
  return { width, height, left: (fw - width) * (crop.x / 100), top: (fh - height) * (crop.y / 100) };
}

/** 끌어서 옮긴 만큼(px)을 좌우 · 위아래 %로 바꿔요(남는 곳이 없으면 그대로) */
export function dragCrop(crop: Crop, dx: number, dy: number, iw: number, ih: number, fw: number, fh: number): Crop {
  const b = coverBox(iw, ih, fw, fh, crop);
  const slackX = fw - b.width;
  const slackY = fh - b.height;
  const x = slackX < -0.5 ? crop.x + (dx / slackX) * 100 : crop.x;
  const y = slackY < -0.5 ? crop.y + (dy / slackY) * 100 : crop.y;
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  return { zoom: crop.zoom, x: Math.round(clamp(x) * 10) / 10, y: Math.round(clamp(y) * 10) / 10 };
}

/** 비율(가로:세로)을 담을 수 있는 가장 큰 칸 */
export function fitRatio(ratio: number, maxW: number, maxH: number): { width: number; height: number } {
  if (ratio <= 0) return { width: maxW, height: maxH };
  return maxW / maxH > ratio ? { width: Math.round(maxH * ratio), height: maxH } : { width: maxW, height: Math.round(maxW / ratio) };
}

/** 칸을 CSS 배경으로 그릴 때의 값(넣은 그림을 보여 주는 칸 — 칸 크기를 몰라도 돼요) */
export function cropBackground(iw: number, ih: number, ratio: number, crop: Crop): { backgroundSize: string; backgroundPosition: string } {
  const wider = iw / ih > ratio;
  // 그림이 칸보다 가로로 길면 세로를 꽉 채우고(가로 %는 비율로 셈), 아니면 가로를 꽉 채워요
  const sizeW = wider ? ((iw / ih) / ratio) * crop.zoom : crop.zoom;
  return { backgroundSize: `${Math.round(sizeW * 100) / 100}% auto`, backgroundPosition: `${crop.x}% ${crop.y}%` };
}
