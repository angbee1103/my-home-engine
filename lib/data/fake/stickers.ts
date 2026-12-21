/**
 * 가짜 문 — 붙인 스티커(F19 · 스티커 보관함 위젯 · 시안 8-15 · 8-16 · D3 6장 · D4 5-4 · D5 5-2).
 *
 * 붙인 스티커는 **테마마다** 바탕화면에 붙인 보관함 스티커 한 장이에요(자리 · 크기 · 돌린 각 · 뒤집기 · 겹치는 차례).
 * 스티커 그림 자체는 그 테마의 스티커 보관함(stickers 표 · 테마마다 따로 — D10-B12 190 · calendar.ts의 sticker_add · sticker_delete).
 *
 * 누가 볼 수 있나 / 못 보나
 * - 읽기(placed_sticker_list) = 홈을 보는 **누구나**(D3 6장 "꺼낸 위젯 · 붙인 스티커는 누구나") —
 *   단 앨범 글 사진으로 만든 스티커는 그 글을 읽을 수 있는 사람에게만(못 읽으면 그 장이 통째로 빠져요 · 번호도 안 감).
 * - 붙이기 · 옮기기 · 크기 · 돌리기 · 뒤집기 · 맨 앞 / 맨 뒤 · 떼기 · 모두 떼기 = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(sticker.manage).
 *   그 밖의 사람(손님 · 승인 대기 · 세계 전용 멤버 · 멤버 · 안 맡은 공동 작성자)이 부르면 "권한 없음".
 * - 붙일 수 있는 스티커 = **그 테마의 보관함**에 있고 **붙이는 사람이 읽을 수 있는** 것만(못 읽는 앨범 스티커 · 다른 테마의 보관함 번호를
 *   끼워 넣지 못하게).
 * - 값은 문이 다시 봐요: 자리는 0 ~ POS_MAX · 크기 STICKER_PLACE.w · 돌리기 STICKER_PLACE.rot · 정수만 · 모르는 칸 거절
 *   (서버 문과 같은 검사 — lib/data/stickerInput.ts의 checkPlacePatch).
 *
 * 떼기는 "지우기가 아닌 것"(D4 3-1 — 묻지 않음 · 보관함에는 그대로). 모두 떼기는 화면이 묻고 알림이 사라질 때 이 문을 불러요(D4 3-1 나).
 */

import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { STICKER_PLACE } from "@/lib/config/limits";
import { STICKER_ORDER } from "@/lib/config/keys";
import { checkPlacePatch } from "../stickerInput";
import type { Fail, FakeDb, PlacedStickerItem, PlacedStickerRow, Result } from "../types";
import { readableFile } from "./files";
import { FORBIDDEN, NOT_FOUND } from "./read";
import { getDb, mutate } from "./store";
import { currentViewer } from "./targets";

const done = <T>(data: T): Result<T> => ({ ok: true, data: structuredClone(data) });
const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const P = STICKER_PLACE;

function newId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `ps-${crypto.randomUUID()}`;
  } catch {
    /* 예비 길로 */
  }
  return `ps-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const manager = (v: Viewer) => isOk(can(v, "sticker.manage"));

/** 이 사람이 그 보관함 스티커를 읽을 수 있나(앨범 글 스티커는 그 글을 읽을 수 있을 때만) */
function readableSticker(d: FakeDb, v: Viewer, stickerId: string) {
  const s = d.stickers.find((x) => x.id === stickerId);
  return s && readableFile(d, v, s.img) ? s : null;
}

function item(d: FakeDb, v: Viewer, r: PlacedStickerRow): PlacedStickerItem | null {
  const s = readableSticker(d, v, r.sticker_id);
  if (!s) return null;
  return { id: r.id, sticker_id: r.sticker_id, x: r.x, y: r.y, w: r.w, rot: r.rot, flip: r.flip, z: r.z, img: s.img };
}

/* ── 읽기 ───────────────────────────────────────────── */

/** 그 테마에 붙인 스티커(겹치는 차례대로 — 뒤의 것이 위) — 누구나 */
export async function placed_sticker_list(themeId: unknown): Promise<Result<PlacedStickerItem[]>> {
  const d = getDb();
  if (typeof themeId !== "string" || !d.themes.some((t) => t.id === themeId)) return NOT_FOUND;
  const v = currentViewer(d);
  const list = d.placed_stickers
    .filter((r) => r.theme_id === themeId)
    .sort((a, b) => a.z - b.z || a.id.localeCompare(b.id))
    .map((r) => item(d, v, r))
    .filter((x): x is PlacedStickerItem => !!x);
  return done(list);
}

/* ── 바꾸기(주인 쪽) ─────────────────────────────────── */

/** 보관함 스티커를 바탕화면에 붙여요 — 맨 위에 */
export async function placed_sticker_add(themeId: unknown, input: unknown): Promise<Result<PlacedStickerItem>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!manager(v)) return FORBIDDEN;
  if (typeof themeId !== "string" || !d.themes.some((t) => t.id === themeId)) return NOT_FOUND;
  if (!input || typeof input !== "object" || Array.isArray(input)) return invalid("input");
  const { sticker_id, ...rest } = input as Record<string, unknown>;
  const s = typeof sticker_id === "string" ? readableSticker(d, v, sticker_id) : null;
  if (!s || s.theme_id !== themeId) return invalid("sticker");
  const p = checkPlacePatch(rest, ["x", "y", "w", "rot"]);
  if (!p) return invalid("place");
  if (d.placed_stickers.filter((r) => r.theme_id === themeId).length >= P.max) return { ok: false, error: "blocked", reason: "placed_full" };
  const z = Math.max(0, ...d.placed_stickers.filter((r) => r.theme_id === themeId).map((r) => r.z)) + 1;
  const row: PlacedStickerRow = { id: newId(), theme_id: themeId, sticker_id: s.id, x: p.x!, y: p.y!, w: p.w!, rot: p.rot!, flip: p.flip ?? false, z, created_at: new Date().toISOString() };
  mutate((db) => {
    db.placed_stickers.push(row);
  });
  return done(item(getDb(), v, row)!);
}

/** 옮기기 · 크기 · 돌리기 · 뒤집기(보낸 칸만) */
export async function placed_sticker_update(id: unknown, patch: unknown): Promise<Result<PlacedStickerItem>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!manager(v)) return FORBIDDEN;
  const r = typeof id === "string" ? d.placed_stickers.find((x) => x.id === id) : undefined;
  if (!r || !readableSticker(d, v, r.sticker_id)) return NOT_FOUND;
  const p = checkPlacePatch(patch);
  if (!p || !Object.keys(p).length) return invalid("place");
  const saved = mutate((db) => {
    const row = db.placed_stickers.find((x) => x.id === r.id)!;
    Object.assign(row, p);
    return { ...row };
  });
  return done(item(getDb(), v, saved)!);
}

/** 맨 앞 · 맨 뒤 */
export async function placed_sticker_order(id: unknown, to: unknown): Promise<Result<{ id: string; z: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!manager(v)) return FORBIDDEN;
  const r = typeof id === "string" ? d.placed_stickers.find((x) => x.id === id) : undefined;
  if (!r || !readableSticker(d, v, r.sticker_id)) return NOT_FOUND;
  if (typeof to !== "string" || !(STICKER_ORDER as readonly string[]).includes(to)) return invalid("to");
  const same = d.placed_stickers.filter((x) => x.theme_id === r.theme_id);
  const z = to === "front" ? Math.max(0, ...same.map((x) => x.z)) + 1 : Math.min(1, ...same.map((x) => x.z)) - 1;
  mutate((db) => {
    const row = db.placed_stickers.find((x) => x.id === r.id);
    if (row) row.z = z;
  });
  return done({ id: r.id, z });
}

/** 떼기(한 장 · 보관함에는 그대로) */
export async function placed_sticker_remove(id: unknown): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!manager(v)) return FORBIDDEN;
  const r = typeof id === "string" ? d.placed_stickers.find((x) => x.id === id) : undefined;
  if (!r || !readableSticker(d, v, r.sticker_id)) return NOT_FOUND;
  mutate((db) => {
    db.placed_stickers = db.placed_stickers.filter((x) => x.id !== r.id);
  });
  return done({ id: r.id });
}

/**
 * [붙인 스티커 모두 떼기] — 그 테마에 붙인 것 전부(보관함에는 그대로).
 * 붙이는 사람이 못 읽는 스티커(주인이 고른 앨범 사진 스티커 등)도 같이 떼어요 — 맡은 공동 작성자의 바탕화면에서 안 보이던 것이 남지 않게.
 */
export async function placed_sticker_clear(themeId: unknown): Promise<Result<{ count: number }>> {
  const d = getDb();
  if (!manager(currentViewer(d))) return FORBIDDEN;
  if (typeof themeId !== "string" || !d.themes.some((t) => t.id === themeId)) return NOT_FOUND;
  const count = d.placed_stickers.filter((r) => r.theme_id === themeId).length;
  mutate((db) => {
    db.placed_stickers = db.placed_stickers.filter((r) => r.theme_id !== themeId);
  });
  return done({ count });
}
