/**
 * Canvas 한 장에 입자 하나를 그려요(화면 효과 · 커서 이펙트가 같이 써요 — 시안 8-25의 draw 그대로).
 * 모양 열쇠: PATHS의 이름 · heartline · snowdot · bubble · dot · mine(그림).
 */

import { PATHS, STROKE_SHAPES } from "./shapes";

const cache = new Map<string, Path2D>();

function path(k: string): Path2D | null {
  const key = k === "heartline" ? "heart" : k;
  const d = (PATHS as Record<string, string>)[key];
  if (!d) return null;
  let p = cache.get(key);
  if (!p) {
    p = new Path2D(d);
    cache.set(key, p);
  }
  return p;
}

export type DrawOpts = { x: number; y: number; s: number; rot: number; color: string; alpha: number; img?: HTMLImageElement | null };

export function drawShape(ctx: CanvasRenderingContext2D, k: string, o: DrawOpts): void {
  ctx.globalAlpha = Math.max(0, Math.min(1, o.alpha));
  if (k === "dot" || k === "snowdot") {
    ctx.fillStyle = o.color;
    ctx.beginPath();
    ctx.arc(o.x, o.y, o.s / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (k === "bubble") {
    ctx.strokeStyle = o.color;
    ctx.lineWidth = 1.2;
    ctx.globalAlpha *= 0.85;
    ctx.beginPath();
    ctx.arc(o.x, o.y, o.s / 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(o.x, o.y, (o.s / 2) * 0.65, 3.6, 4.5);
    ctx.stroke();
    return;
  }
  if (k === "mine") {
    const im = o.img;
    if (!im || !im.complete || !im.naturalWidth) return;
    const w = o.s * 2.2;
    const h = (w * im.naturalHeight) / im.naturalWidth;
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot);
    ctx.drawImage(im, -w / 2, -h / 2, w, h);
    ctx.restore();
    return;
  }
  const p = path(k);
  if (!p) return;
  const vb = k === "heartdot" ? 9 : 20;
  const sc = (o.s * (k === "maple" || k === "ginkgo" ? 1.7 : 1)) / vb;
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate(o.rot);
  ctx.scale(sc, sc);
  ctx.translate(-vb / 2, -vb / 2);
  if (STROKE_SHAPES.has(k)) {
    ctx.strokeStyle = o.color;
    ctx.lineWidth = k === "heartline" ? 1.8 : 1.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(p);
  } else {
    ctx.fillStyle = o.color;
    ctx.fill(p);
  }
  ctx.restore();
}

/** 그림 하나를 미리 불러 둬요(주소마다 하나 — 못 불러오면 그리지 않아요) */
const images = new Map<string, HTMLImageElement>();
export function imageFor(url: string | null): HTMLImageElement | null {
  if (!url) return null;
  let im = images.get(url);
  if (!im) {
    im = new Image();
    im.decoding = "async";
    im.src = url;
    images.set(url, im);
    if (images.size > 40) images.delete(images.keys().next().value as string);
  }
  return im;
}
