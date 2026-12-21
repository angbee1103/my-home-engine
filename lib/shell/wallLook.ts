/**
 * 바탕 사진 맞추기(F20 ② 고침 · 2026-12-07 "바탕화면 사진 올리기에 어떻게 보일지 조정하는 게 없어").
 *
 * - 사진마다 PC · 폰 따로: 맞춤(화면 채우기 / 사진 전체 보이기) · 확대 · 좌우 · 위아래.
 *   셈은 그림 넣기 창과 같아요(lib/media/crop.ts — 확대 100 = 화면을 꽉 채운 크기 · 좌우 · 위아래는 남는 만큼의 %).
 * - 테마의 `wall.look`에 `{ img, pc, mob }` 줄로 적어요. 그림 가리키기(`img`)를 칸 안에 두어서
 *   테마 팩으로 내보낼 때 파일 번호가 저절로 팩 번호로 바뀌어요(mapRefs).
 * - 읽기(readWallLook)는 너그럽게(모르는 값 = 처음 값 · 바탕 사진에 없는 줄은 버림), 문의 검사(checkWallLook)는 엄하게.
 */

import { WALL_FITS, type WallFit } from "@/lib/config/keys";
import { WALL_ADJ } from "@/lib/config/limits";
import { refKey, toImageRef, type Crop, type ImageRef } from "@/lib/media/refs";

export type WallAdj = { fit: WallFit; zoom: number; x: number; y: number };
export type WallLookItem = { img: ImageRef; pc: WallAdj; mob: WallAdj };
export type WallDevice = "pc" | "mob";

export const WALL_ADJ_0: WallAdj = { fit: "cover", zoom: WALL_ADJ.zoom.default, x: 50, y: 50 };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(clamp(v, lo, hi) * 10) / 10 : d);

/** 너그럽게 읽기 — 모르는 값은 처음 값으로 */
export function readWallAdj(raw: unknown): WallAdj {
  if (!isObj(raw)) return { ...WALL_ADJ_0 };
  return {
    fit: (WALL_FITS as readonly string[]).includes(raw.fit as string) ? (raw.fit as WallFit) : "cover",
    zoom: num(raw.zoom, WALL_ADJ.zoom.min, WALL_ADJ.zoom.max, WALL_ADJ.zoom.default),
    x: num(raw.x, 0, 100, 50),
    y: num(raw.y, 0, 100, 50),
  };
}

/** 엄하게 보기(문) — 칸이 넷 그대로 · 범위 안 · 소수 한 자리까지 */
export function checkWallAdj(raw: unknown): WallAdj | null {
  if (!isObj(raw)) return null;
  const keys = Object.keys(raw).sort().join(",");
  if (keys !== "fit,x,y,zoom") return null;
  if (!(WALL_FITS as readonly string[]).includes(raw.fit as string)) return null;
  // 소수 한 자리까지(셈에서 생기는 아주 작은 끝수는 봐 줘요)
  const okNum = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi && Math.abs(Math.round(v * 10) - v * 10) < 1e-6;
  if (!okNum(raw.zoom, WALL_ADJ.zoom.min, WALL_ADJ.zoom.max) || !okNum(raw.x, 0, 100) || !okNum(raw.y, 0, 100)) return null;
  const r = (v: unknown) => Math.round((v as number) * 10) / 10;
  return { fit: raw.fit as WallFit, zoom: r(raw.zoom), x: r(raw.x), y: r(raw.y) };
}

/** 너그럽게 읽기 — 지금 바탕 사진에 있는 것만 · 같은 사진은 처음 줄만 */
export function readWallLook(raw: unknown, photos: ImageRef[]): WallLookItem[] {
  if (!Array.isArray(raw)) return [];
  const have = new Set(photos.map(refKey));
  const seen = new Set<string>();
  const out: WallLookItem[] = [];
  for (const it of raw) {
    if (!isObj(it)) continue;
    const img = toImageRef(it.img);
    if (!img || !("file" in img)) continue;
    const k = refKey(img);
    if (!have.has(k) || seen.has(k)) continue;
    seen.add(k);
    out.push({ img, pc: readWallAdj(it.pc), mob: readWallAdj(it.mob) });
  }
  return out;
}

/**
 * 엄하게 보기(문) — 줄마다 `{ img, pc, mob }` 그대로 · 그림은 지금(또는 같이 보낸) 바탕 사진 중 하나 · 같은 사진 두 번 안 됨.
 * 틀리면 null(아무것도 안 바꿔요).
 */
export function checkWallLook(raw: unknown, photos: ImageRef[]): WallLookItem[] | null {
  if (!Array.isArray(raw) || raw.length > photos.length) return null;
  const have = new Set(photos.map(refKey));
  const seen = new Set<string>();
  const out: WallLookItem[] = [];
  for (const it of raw) {
    if (!isObj(it) || Object.keys(it).sort().join(",") !== "img,mob,pc") return null;
    const img = toImageRef(it.img);
    if (!img) return null;
    const k = refKey(img);
    if (!have.has(k) || seen.has(k)) return null;
    seen.add(k);
    const pc = checkWallAdj(it.pc);
    const mob = checkWallAdj(it.mob);
    if (!pc || !mob) return null;
    out.push({ img, pc, mob });
  }
  return out;
}

/** 바탕 사진이 바뀌면 빠진 사진의 줄은 버려요 */
export function pruneWallLook(look: WallLookItem[] | undefined, photos: ImageRef[]): WallLookItem[] {
  const have = new Set(photos.map(refKey));
  return (look ?? []).filter((x) => have.has(refKey(x.img)));
}

/** 이 사진 · 이 화면의 맞춤(없으면 처음 값 — 화면 가운데를 꽉 채움) */
export function adjOf(look: WallLookItem[] | undefined, img: ImageRef, device: WallDevice): WallAdj {
  const k = refKey(img);
  const it = (look ?? []).find((x) => refKey(x.img) === k);
  return it ? it[device] : { ...WALL_ADJ_0 };
}

/** 이 사진 · 이 화면의 맞춤을 바꾼 새 목록(처음 값과 같아진 줄은 빼서 짧게) */
export function setAdj(look: WallLookItem[] | undefined, img: ImageRef, device: WallDevice, adj: WallAdj): WallLookItem[] {
  const k = refKey(img);
  const list = [...(look ?? [])];
  const i = list.findIndex((x) => refKey(x.img) === k);
  const cur = i >= 0 ? list[i]! : { img, pc: { ...WALL_ADJ_0 }, mob: { ...WALL_ADJ_0 } };
  const next = { ...cur, [device]: readWallAdj(adj) };
  const plain = (a: WallAdj) => a.fit === WALL_ADJ_0.fit && a.zoom === WALL_ADJ_0.zoom && a.x === WALL_ADJ_0.x && a.y === WALL_ADJ_0.y;
  if (plain(next.pc) && plain(next.mob)) {
    if (i >= 0) list.splice(i, 1);
    return list;
  }
  if (i >= 0) list[i] = next;
  else list.push(next);
  return list;
}

export const cropOf = (a: WallAdj): Crop => ({ zoom: a.zoom, x: a.x, y: a.y });
