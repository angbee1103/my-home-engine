/** 대화에 올린 사진 · 영상의 칸(저장하는 모양 = [{ t, file, w, h }]) — 모르는 모양 · 넘치는 수는 읽을 때 걸러요(옛 줄 · 남의 백업도 이 문을 지나요) */
import { MEDIA_KINDS } from "./keys";
import { MSG_PHOTOS } from "./limits";
import type { LineMedia } from "./types";

const size = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.min(Math.round(v), 100_000) : 0);
export function readMedia(raw: unknown): LineMedia[] {
  if (!Array.isArray(raw)) return [];
  const list = raw.flatMap((x): LineMedia[] => {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const t = MEDIA_KINDS.find((k) => k === o.t);
    return t && typeof o.file === "string" && o.file.length > 0 && o.file.length <= 120 ? [{ t, file: o.file, w: size(o.w), h: size(o.h) }] : [];
  });
  const video = list.find((m) => m.t === "video");
  return video ? [video] : list.slice(0, MSG_PHOTOS);
}
