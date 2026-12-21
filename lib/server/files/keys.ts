import "server-only";
import { SIGNED_URL_TTL, SIGNED_URL_WINDOW } from "@/lib/config/limits";
import type { BucketRole, Store } from "../storage";

/**
 * 저장소의 자리(키)와 주소(D8 18장 A · X1-02 · 실험 19 · R9).
 *
 * 자리는 **늘 서버가 다시 조립해요** — 파일 표 · 가져온 백업에 적힌 자리를 믿지 않아요(X1-02).
 *   비공개 통: f/<파일 번호>/<갈래>.<확장자>   (글 사진 · 안 붙은 사진 · 쓰던 글 · 디데이 · 얼굴)
 *   공개 통:   d/<파일 번호>/<갈래>.<확장자>   (꾸밈 그림만 — D8 3-1)
 *   임시 자리: tmp/<올리기 번호>              (비공개 통 · 올리기 주소만 — 읽는 주소는 어느 길로도 안 나가요)
 * 그 밖의 자리(자동 백업 · 세계 방 보관 — B15 · V2)는 이 파일의 길로 서명할 수 없어요.
 * 주소에는 홈 이름 · 글 번호 · 닉네임 같은 뜻 있는 글자가 없어요(파일 번호는 서버의 무작위 글자 — D8 3-3).
 */

export type Variant = "orig" | "view" | "thumb";
export type FileState = "uploading" | "temp" | "draft" | "post" | "decor" | "face" | "dday" | WorldFileState;
/** 세계형의 파일 상태(0018 · D11 4장 4번) — 전부 비공개 통. 세계의 겉 · 디자인 · 캐릭터 · 메시지 · 재료 */
export type WorldFileState = "w_world" | "w_design" | "w_char" | "w_msg" | "w_mat";

/** 파일 번호가 자리에 쓸 수 있는 모양인가(서버의 번호 · 가짜 자료의 처음 모습 번호) — 아니면 주소를 안 만들어요 */
const ID = /^[\p{L}\p{N}_-][\p{L}\p{N}_:-]{0,79}$/u;
export const keyableId = (id: string): boolean => ID.test(id);

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "font/woff2": "woff2",
  "font/ttf": "ttf",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "audio/mpeg": "mp3",
  "audio/ogg": "ogg",
};
export const extOf = (type: string): string | null => EXT[type] ?? null;

/** 그 상태의 파일이 놓이는 통 — 붙은 곳의 종류로만 정해져요(글의 공개 범위와 상관없음 · D8 14장 1번) */
export const bucketOf = (state: FileState): BucketRole => (state === "decor" ? "pub" : "priv");

/** 파일 한 갈래의 자리 — 올리는 중 · 모르는 종류 · 번호 모양이 아니면 null(서명 0 — D7 Z19) */
export function fileKey(f: { id: string; state: FileState; type: string }, variant: Variant, state: FileState = f.state): { bucket: BucketRole; key: string } | null {
  if (state === "uploading" || !keyableId(f.id)) return null;
  const ext = variant === "orig" ? extOf(f.type) : "webp";
  if (!ext) return null;
  const bucket = bucketOf(state);
  return { bucket, key: `${bucket === "pub" ? "d" : "f"}/${f.id}/${variant}.${ext}` };
}

/** 올리기의 임시 자리(비공개 통) — 올리기 주소 · 서버가 꺼낼 때만 */
export function tmpKey(uploadId: string): { bucket: BucketRole; key: string } | null {
  return keyableId(uploadId) ? { bucket: "priv", key: `tmp/${uploadId}` } : null;
}

/** 그 파일의 모든 갈래 자리(지울 때) */
export function allKeys(f: { id: string; state: FileState; type: string; variants: readonly string[] }, state: FileState = f.state): { bucket: BucketRole; key: string }[] {
  return (["orig", "view", "thumb"] as const).filter((v) => f.variants.includes(v)).flatMap((v) => fileKey(f, v, state) ?? []);
}

/** 시간 창의 처음(같은 창 안에서는 같은 서명 시각 → 같은 주소 — R9) */
export function windowStart(now: Date, minutes: number): Date {
  const ms = minutes * 60_000;
  return new Date(Math.floor(now.getTime() / ms) * ms);
}

export type Purpose = "view" | "thumb" | "download";

/**
 * 파일 한 장의 주소 — 문이 "그 사람이 읽을 수 있다"를 확인한 뒤에만 불러요.
 * - view = 보기용(없으면 원본) · thumb = 작은 그림(없으면 보기용 · 원본) · download = 원본(내려받기 · 원본 보기)
 * - 공개 통 + 고정 주소가 있으면 그 주소(끝나지 않음 — 꾸밈 그림), 아니면 잠깐 쓰는 주소(시간 창의 처음에 서명)
 */
export function fileUrl(store: Store, f: { id: string; state: FileState; type: string; variants: readonly string[] }, purpose: Purpose, now: Date): string | null {
  const has = (v: Variant) => f.variants.includes(v);
  const variant: Variant = purpose === "download" ? "orig" : purpose === "thumb" ? (has("thumb") ? "thumb" : has("view") ? "view" : "orig") : has("view") ? "view" : "orig";
  if (!has(variant)) return null;
  const at = fileKey(f, variant);
  if (!at) return null;
  if (at.bucket === "pub") {
    const fixed = store.publicUrl(at.key);
    if (fixed) return fixed;
  }
  const download = purpose === "download";
  const ttlMin = download ? SIGNED_URL_TTL.downloadMinutes : SIGNED_URL_TTL.viewMinutes;
  const winMin = download ? SIGNED_URL_WINDOW.downloadMinutes : SIGNED_URL_WINDOW.viewMinutes;
  return store.presignGet(at.bucket, at.key, { ttlSec: ttlMin * 60, date: windowStart(now, winMin) });
}

/** 원본을 내려받을 때의 이름(따옴표 · 줄바꿈 · 길 글자 없이 — RFC 5987) */
export function dispositionOf(name: string, type: string): string {
  const ext = extOf(type);
  const base = name.replace(/[\u0000-\u001f"\\/:*?<>|]+/g, " ").trim().slice(0, 100) || "file";
  const full = ext && !base.toLowerCase().endsWith(`.${ext}`) ? `${base}.${ext}` : base;
  const ascii = full.replace(/[^\x20-\x7e]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(full)}`;
}
