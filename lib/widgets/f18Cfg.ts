/**
 * 위젯 안 설정(cfg) — 브금 플레이어 · 투두/위시 · 테마 (F18 ① · D5 6장 · 15장 D · 시안 8-9 · 8-10 · 7-3 · 7-4 · 8-21 · 8-22).
 *
 * - 열쇠 이름은 D5 15장 D 그대로예요 — 배포 뒤 바꾸지도 지우지도 않아요.
 *   bgm `{ disc: track | mine | none, disc_img, rpm, tx: { plName } }` · todo `{ board }` · theme `{ tx: { main, now, shared } }`.
 * - 플리 주소 · 뺀 곡 · 반복 · 처음 곡 · 소리 크기 · 곡마다 그림(covers)은 위젯이 아니라 **테마의 칸**이에요(theme.bgm — D5 5-3).
 * - 읽기(read*)는 너그럽게 · 검사(check*)는 엄하게(content.ts와 같은 약속).
 */

import { DECO_RANGE, THEMES_MAX } from "@/lib/config/limits";
import { toImageRef, type ImageRef } from "@/lib/media/refs";
import { checkTx, clampNum, FITS, ID, inRange, isObj, oneOf, onlyKeys, readTx, type Fit } from "./cfgParts";

/* ── 사진 한 칸의 보이는 모양(꽉 채우기 / 전체 보이기 · 확대 · 좌우 · 위아래) ── */

export type PicLook = { fit: Fit; zoom: number; x: number; y: number };
export type PicCfg = PicLook & { img: ImageRef };
export const LOOK_0: PicLook = { fit: "cover", zoom: 100, x: 50, y: 50 };

function readLook(raw: unknown, zoom: { min: number; max: number }): PicLook {
  const o = isObj(raw) ? raw : {};
  return {
    fit: oneOf(o.fit, FITS) ? o.fit : "cover",
    zoom: clampNum(o.zoom, zoom.min, zoom.max, LOOK_0.zoom),
    x: clampNum(o.x, 0, 100, 50),
    y: clampNum(o.y, 0, 100, 50),
  };
}
function checkLook(raw: unknown, zoom: { min: number; max: number }, extra: readonly string[] = []): PicLook | null {
  if (!isObj(raw) || !onlyKeys(raw, ["fit", "zoom", "x", "y", ...extra])) return null;
  if (!oneOf(raw.fit, FITS) || !inRange(raw.zoom, zoom.min, zoom.max) || !inRange(raw.x, 0, 100) || !inRange(raw.y, 0, 100)) return null;
  return { fit: raw.fit, zoom: raw.zoom as number, x: raw.x as number, y: raw.y as number };
}

/* ── 브금 플레이어 ───────────────────────────────────── */

export const BGM_DISCS = ["track", "mine", "none"] as const;
export type BgmDisc = (typeof BGM_DISCS)[number];
export const BGM_TX_KEYS = ["plName"] as const;
/** disc_look = 따로 올린 판 사진의 보이는 모양(F18 ① 확인으로 더한 칸 — F23에서 D5 15장 D에 적을 것) */
export type BgmCfg = { disc: BgmDisc; disc_img: ImageRef | null; disc_look: PicLook; rpm: number; tx: Partial<Record<(typeof BGM_TX_KEYS)[number], string>> };

const RPM = DECO_RANGE.bgm.rpm;
const DZ = DECO_RANGE.bgm.discZoomPct;
/** 처음 값: 판 위에는 지금 곡 그림 · 33 바퀴(보통 LP — 시안 8-9) */
export const BGM_0: BgmCfg = { disc: "track", disc_img: null, disc_look: LOOK_0, rpm: 33, tx: {} };

export function readBgm(raw: unknown): BgmCfg {
  const o = isObj(raw) ? raw : {};
  return {
    disc: oneOf(o.disc, BGM_DISCS) ? o.disc : BGM_0.disc,
    disc_img: toImageRef(o.disc_img),
    disc_look: readLook(o.disc_look, DZ),
    rpm: clampNum(o.rpm, RPM.min, RPM.max, BGM_0.rpm),
    tx: readTx(o.tx, BGM_TX_KEYS),
  };
}

export function checkBgm(raw: unknown): BgmCfg | null {
  if (!isObj(raw) || !onlyKeys(raw, ["disc", "disc_img", "disc_look", "rpm", "tx"])) return null;
  if (!oneOf(raw.disc, BGM_DISCS) || !inRange(raw.rpm, RPM.min, RPM.max)) return null;
  const img = raw.disc_img === null || raw.disc_img === undefined ? null : toImageRef(raw.disc_img);
  if (raw.disc_img !== null && raw.disc_img !== undefined && !img) return null;
  const look = raw.disc_look === undefined ? LOOK_0 : checkLook(raw.disc_look, DZ);
  if (!look) return null;
  const tx = checkTx(raw.tx ?? {}, BGM_TX_KEYS);
  if (!tx) return null;
  return { disc: raw.disc, disc_img: img, disc_look: look, rpm: raw.rpm as number, tx };
}

/* ── 투두 / 위시 ─────────────────────────────────────── */

/** 어느 게시판(투두 / 위시형) — 비면 홈의 첫 투두 게시판(누구에게나 같은 것) */
export type TodoWCfg = { board: string | null };
export const TODO_W_0: TodoWCfg = { board: null };

export function readTodoW(raw: unknown): TodoWCfg {
  const o = isObj(raw) ? raw : {};
  return { board: typeof o.board === "string" && ID.test(o.board) ? o.board : null };
}

export function checkTodoW(raw: unknown): TodoWCfg | null {
  if (!isObj(raw) || !onlyKeys(raw, ["board"])) return null;
  if (raw.board !== null && raw.board !== undefined && !(typeof raw.board === "string" && ID.test(raw.board))) return null;
  return { board: typeof raw.board === "string" ? raw.board : null };
}

/* ── 테마 ────────────────────────────────────────────── */

export const THEME_TX_KEYS = ["main", "now", "shared"] as const;
export type ThemeTxKey = (typeof THEME_TX_KEYS)[number];
/**
 * pics = 미리보기 카드 · 동그라미에 넣는 사진(테마마다 — { 테마 번호: 사진 + 보이는 모양 } · F18 ① 확인으로 더한 칸 ·
 * F23에서 D5 15장 D에 적을 것). 앨범 글 사진이면 못 읽는 사람에게는 문이 빼고 줘요(view.theme_pics).
 */
export type ThemeWCfg = { tx: Partial<Record<ThemeTxKey, string>>; pics: Record<string, PicCfg> };
const TZ = DECO_RANGE.theme.zoomPct;
/** 글자 세 곳의 처음 값(시안 8-21 — 대표 · 지금 · 모든 테마 같이 씀) */
export const THEME_TX_0: Record<ThemeTxKey, string> = { main: "대표", now: "지금", shared: "모든 테마 같이 씀" };

export function readThemePics(raw: unknown): Record<string, PicCfg> {
  const out: Record<string, PicCfg> = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!ID.test(k) || !isObj(v)) continue;
    const img = toImageRef(v.img);
    if (img) out[k] = { img, ...readLook(v, TZ) };
  }
  return out;
}

export function readThemeW(raw: unknown): ThemeWCfg {
  const o = isObj(raw) ? raw : {};
  return { tx: readTx(o.tx, THEME_TX_KEYS), pics: readThemePics(o.pics) };
}

export function checkThemeW(raw: unknown): ThemeWCfg | null {
  if (!isObj(raw) || !onlyKeys(raw, ["tx", "pics"])) return null;
  const tx = checkTx(raw.tx ?? {}, THEME_TX_KEYS);
  if (!tx) return null;
  const pics: Record<string, PicCfg> = {};
  if (raw.pics !== undefined) {
    if (!isObj(raw.pics) || Object.keys(raw.pics).length > THEMES_MAX) return null;
    for (const [k, v] of Object.entries(raw.pics)) {
      if (!ID.test(k) || !isObj(v)) return null;
      const img = toImageRef(v.img);
      const look = checkLook(v, TZ, ["img"]);
      if (!img || !look) return null;
      pics[k] = { img, ...look };
    }
  }
  return { tx, pics };
}

export function themeText(c: ThemeWCfg, k: ThemeTxKey): string {
  return c.tx[k]?.trim() || THEME_TX_0[k];
}
