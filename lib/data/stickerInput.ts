/**
 * 스티커 보관함 · 붙인 스티커 · 배너창의 값 검사 — 가짜 문(lib/data/fake/stickers.ts · calendar.ts · links.ts)과
 * 서버 문(lib/server/doors/stickers.ts · links.ts)이 같이 써요(25 문서 7장 1번 "규칙을 두 번 쓰지 않아요" · 25 문서 6장 B12).
 *
 * 누가 볼 수 있나 / 못 보나는 문이 정해요(여기는 값의 모양만):
 * - 붙인 스티커의 자리 · 크기 · 돌린 각 · 뒤집기는 보낸 칸만 · 모르는 칸 · 범위 밖은 거절(STICKER_PLACE · POS_MAX).
 * - 배너 목록의 차례 = 차례 번호(ord) → 번호. 문이 주는 배너 한 줄에는 만든 때가 없어요.
 */

import { STICKER_PLACE } from "@/lib/config/limits";
import type { LinkBannerItem, LinkBannerRow, PlacedStickerRow } from "./types";
import { POS_MAX } from "./widgetInput";

const P = STICKER_PLACE;
const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;

/** 한 장의 값(옮기기 · 크기 · 돌리기 · 뒤집기) */
export type PlacePatch = Partial<Pick<PlacedStickerRow, "x" | "y" | "w" | "rot" | "flip">>;
const PLACE_KEYS = ["x", "y", "w", "rot", "flip"] as const;

/** 보낸 칸만 · 모르는 칸 · 범위 밖은 거절(null). need = 꼭 있어야 하는 칸(붙이기는 자리 · 크기 · 돌린 각) */
export function checkPlacePatch(raw: unknown, need: readonly (keyof PlacePatch)[] = []): PlacePatch | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (Object.keys(o).some((k) => !(PLACE_KEYS as readonly string[]).includes(k))) return null;
  for (const k of need) if (o[k] === undefined) return null;
  const out: PlacePatch = {};
  if (o.x !== undefined) {
    if (!isInt(o.x, 0, POS_MAX)) return null;
    out.x = o.x;
  }
  if (o.y !== undefined) {
    if (!isInt(o.y, 0, POS_MAX)) return null;
    out.y = o.y;
  }
  if (o.w !== undefined) {
    if (!isInt(o.w, P.w.min, P.w.max)) return null;
    out.w = o.w;
  }
  if (o.rot !== undefined) {
    if (!isInt(o.rot, P.rot.min, P.rot.max)) return null;
    out.rot = o.rot;
  }
  if (o.flip !== undefined) {
    if (typeof o.flip !== "boolean") return null;
    out.flip = o.flip;
  }
  return out;
}

/** 새 스티커의 이름(보관함에 있는 수 + 1 — 가짜 문과 같은 이름) */
export const stickerName = (count: number): string => `내 스티커 ${count + 1}`;

/** 배너 목록의 차례(차례 번호 → 번호) */
export const byBannerOrd = (a: Pick<LinkBannerRow, "ord" | "id">, b: Pick<LinkBannerRow, "ord" | "id">): number => a.ord - b.ord || a.id.localeCompare(b.id);

/** 문이 주는 배너 한 줄(만든 때는 빼요) */
export const bannerItem = (b: LinkBannerRow | LinkBannerItem): LinkBannerItem => ({ id: b.id, img: b.img, name: b.name, url: b.url, bc: b.bc, ord: b.ord });

/** 한 칸 위 · 아래로 옮긴 차례(번호 목록) — 맨 끝이면 그대로(null) */
export function movedOrder(ids: readonly string[], id: string, dir: "up" | "down"): string[] | null {
  const i = ids.indexOf(id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= ids.length) return null;
  const out = [...ids];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}

/** 내 배너 그림이 붙은 자리의 표시(files.link_banner_id — 배너 번호 대신) */
export const MY_BANNER_FILE = "my";

/**
 * 보관함 스티커를 뺄 때(보관함에서 빼기 · 테마 지우기) 그 그림 파일을 어떻게 할지 — 테마를 복사하면 두 테마의 스티커가 **같은 그림 파일**을
 * 같이 가리켜요(D10-B12 191). 남은 스티커가 그 파일을 쓰면 그 스티커로 옮겨 적고 남겨요(keep: 파일 → 스티커), 아무도 안 쓰면 지워요(drop).
 */
export function stickerFilesAfterDelete(fileIds: readonly string[], remaining: readonly { id: string; img: { file: string } | { album_post: string } }[]): { keep: Map<string, string>; drop: string[] } {
  const users = new Map<string, string>();
  for (const s of remaining) if ("file" in s.img && !users.has(s.img.file)) users.set(s.img.file, s.id);
  const keep = new Map<string, string>();
  const drop: string[] = [];
  for (const id of fileIds) {
    const u = users.get(id);
    if (u) keep.set(id, u);
    else drop.push(id);
  }
  return { keep, drop };
}

/** 보관함 차례(ord → 번호 — 글자 단위 비교라 가짜 문 · 서버 문이 같은 차례) */
export function byStickerOrd(a: { ord: number; id: string }, b: { ord: number; id: string }): number {
  return a.ord - b.ord || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
