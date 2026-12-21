/**
 * 그림을 가리키는 모양(D5 15장 D · E) — 글 · 위젯 · 페어 · 프로필이 같이 써요.
 *
 * - `{ file }` = 직접 올린 파일(그 파일의 번호)
 * - `{ album_post }` = 앨범 글을 가리킴(복사하지 않음 — D3 5-5). 앨범에서 지우면 같이 빠지고,
 *   그 사진을 못 보는 사람에게는 그 칸이 비어요(D4 3-11).
 * 맞춤(crop)은 그림이 아니라 그림을 넣은 칸에 따로 적어요(원본은 그대로 보관 — 시안 5-15).
 */

import { CROP } from "@/lib/config/limits";

export type ImageRef = { file: string } | { album_post: string };

/** 칸에 맞춘 모양 — 확대(%) · 좌우(%) · 위아래(%). 확대 100 = 칸을 꽉 채운 크기 */
export type Crop = { zoom: number; x: number; y: number };

export const DEFAULT_CROP: Crop = { zoom: CROP.zoomPct.default, x: 50, y: 50 };

/** 번호 칸: 글자 · 숫자 · . _ : - 만(서버는 uuid · 가짜 자료는 한글 번호도 써서 글자를 넓게) */
const ID = /^[\p{L}\p{N}._:-]{1,80}$/u;

/** 그림 가리키기가 올바른 모양인가(문이 한 번 더 봐요 — 칸이 하나만 있어야 함) */
export function toImageRef(raw: unknown): ImageRef | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const keys = Object.keys(o);
  if (keys.length !== 1) return null;
  if (typeof o.file === "string" && ID.test(o.file)) return { file: o.file };
  if (typeof o.album_post === "string" && ID.test(o.album_post)) return { album_post: o.album_post };
  return null;
}

/** 자료 열쇠 · 비교용 글자 */
export function refKey(ref: ImageRef): string {
  return "file" in ref ? `f:${ref.file}` : `a:${ref.album_post}`;
}

export const sameRef = (a: ImageRef | null | undefined, b: ImageRef | null | undefined) => !!a && !!b && refKey(a) === refKey(b);

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** 맞춤 값 고르기(범위 밖이면 끝 값으로 · 숫자가 아니면 처음 값) */
export function toCrop(raw: unknown, zoom: { min: number; max: number } = CROP.zoomPct): Crop {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_CROP, zoom: clamp(DEFAULT_CROP.zoom, zoom.min, zoom.max) };
  const o = raw as Record<string, unknown>;
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  return {
    zoom: Math.round(clamp(num(o.zoom, DEFAULT_CROP.zoom), zoom.min, zoom.max)),
    x: Math.round(clamp(num(o.x, 50), 0, 100)),
    y: Math.round(clamp(num(o.y, 50), 0, 100)),
  };
}
