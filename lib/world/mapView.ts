/**
 * 지도 화면의 셈(W5-③-나 · 시안 World-Map 크게 보기 · World-Place "멤버 첫 화면" · D11-W5-3 15장).
 * DB · 화면 부품을 몰라요 — 크게 보기 창과 시험이 같이 써요.
 *
 * 자리 잡기: 그림(지도 그림 또는 자동 지도)은 보는 칸 안에 비율 그대로 들어가요(contain). 확대 z배 · 옮긴 만큼 (x, y)px.
 * 핀 자리는 그림 안의 %(가로 · 세로)라 그림 비율이 바뀌어도 그 자리에 있어요.
 */
import { MAP_VIEW } from "./limits";

export type MapZoom = { z: number; x: number; y: number };
export type Box = { w: number; h: number };
export type PinAt = { id: string; x: number; y: number };

export const ZOOM_1: MapZoom = { z: 1, x: 0, y: 0 };

/** 보는 칸(vp) 안에 비율 r(가로 ÷ 세로)인 그림이 비율 그대로 들어가는 크기 */
export function artBox(vp: Box, r: number): Box {
  if (!(vp.w > 0 && vp.h > 0 && r > 0)) return { w: 0, h: 0 };
  const w = Math.min(vp.w, vp.h * r);
  return { w, h: w / r };
}

/** 확대 · 옮김을 칸 밖으로 안 나가게(1배면 늘 가운데) */
/** max = 가장 크게(노는 화면은 4배 · 편집 화면은 8배 — W9-③) */
export function clampZoom(m: MapZoom, art: Box, vp: Box, max: number = MAP_VIEW.zoom.max): MapZoom {
  const z = Math.min(max, Math.max(MAP_VIEW.zoom.min, Number.isFinite(m.z) ? m.z : 1));
  const ax = Math.max(0, (art.w * z - vp.w) / 2);
  const ay = Math.max(0, (art.h * z - vp.h) / 2);
  const c = (v: number, a: number) => (a ? Math.max(-a, Math.min(a, Number.isFinite(v) ? v : 0)) : 0);
  return { z, x: c(m.x, ax), y: c(m.y, ay) };
}

/** z를 바꿔요 — 보는 칸의 가운데(또는 (px, py) — 칸 가운데에서 떨어진 px)가 그대로 있게 */
export function zoomTo(m: MapZoom, z: number, art: Box, vp: Box, at: { px: number; py: number } = { px: 0, py: 0 }, max: number = MAP_VIEW.zoom.max): MapZoom {
  const nz = Math.min(max, Math.max(MAP_VIEW.zoom.min, z));
  const k = nz / m.z;
  return clampZoom({ z: nz, x: at.px - (at.px - m.x) * k, y: at.py - (at.py - m.y) * k }, art, vp, max);
}

/** 그림 안의 (cx, cy)%가 보는 칸 가운데에 오게 z배로 */
export function viewTo(z: number, cx: number, cy: number, art: Box, vp: Box, max: number = MAP_VIEW.zoom.max): MapZoom {
  return clampZoom({ z, x: -((cx - 50) / 100) * art.w * z, y: -((cy - 50) / 100) * art.h * z }, art, vp, max);
}

/**
 * 크게 보기 첫 화면(시안 World-Place "멤버 첫 화면"): 핀이 fitAll개 이하면 전체.
 * 많으면 지금 장소 + 가까운 near곳(연결된 곳만 가는 세계는 지금 장소에서 갈 수 있는 곳 — 가까운 nearLink곳까지)이 들어오는 크기 · 최대 4배.
 * r = 그림 비율(가까움을 셀 때 세로 %를 가로 %와 같은 길이로 맞춰요)
 */
export function fitFor(pins: readonly PinAt[], here: string | null, r: number, linked: readonly string[] | null): { z: number; cx: number; cy: number } {
  const all = { z: 1, cx: 50, cy: 50 };
  const h = here ? pins.find((p) => p.id === here) : undefined;
  if (!h || pins.length <= MAP_VIEW.fitAll) return all;
  const d = (p: PinAt) => (p.x - h.x) ** 2 + ((p.y - h.y) / r) ** 2;
  const others = pins.filter((p) => p.id !== h.id).sort((a, b) => d(a) - d(b));
  let near = linked ? others.filter((p) => linked.includes(p.id)).slice(0, MAP_VIEW.nearLink) : [];
  if (!near.length) near = others.slice(0, MAP_VIEW.near);
  const xs = [h, ...near].map((p) => p.x);
  const ys = [h, ...near].map((p) => p.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const z = Math.max(MAP_VIEW.zoom.min, Math.min(MAP_VIEW.zoom.max, Math.floor((100 / Math.max(x1 - x0 + 24, y1 - y0 + 24)) * 10) / 10));
  return { z, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

/** 지금 보는 칸의 가운데가 그림 안의 어디인가(%) — 새 장소의 핀이 놓이는 자리(W9-③) */
export const centerOf = (m: MapZoom, art: Box): { x: number; y: number } => (art.w && art.h ? { x: 50 - (m.x / (art.w * m.z)) * 100, y: 50 - (m.y / (art.h * m.z)) * 100 } : { x: 50, y: 50 });

/** 지금 보는 칸 안에 든 핀 — 이름표를 줄일지 셀 때(그림 안의 % → 보는 칸의 px) */
export function pinsInView(pins: readonly PinAt[], m: MapZoom, art: Box, vp: Box): PinAt[] {
  return pins.filter((p) => {
    const sx = vp.w / 2 + m.x + ((p.x - 50) / 100) * art.w * m.z;
    const sy = vp.h / 2 + m.y + ((p.y - 50) / 100) * art.h * m.z;
    return sx >= 0 && sx <= vp.w && sy >= 0 && sy <= vp.h;
  });
}

/** 이름표를 다 보여 줄까(확정 2026-12-21 — 보는 칸 안 핀이 labels개를 넘으면 지금 방 · 고른 핀 · 내 방이 있는 곳만) */
export const allLabels = (inView: number): boolean => inView <= MAP_VIEW.labels;

/** 핀 지름(px) — 크기 50 ~ 300% */
export const pinPx = (z: number): number => Math.round((MAP_VIEW.pin * Math.max(50, Math.min(300, z))) / 100);

/**
 * 자동 지도의 선 한 줄 — 그림 안의 % 두 점을 칸의 비율(r)로 길이 · 각도로 바꿔요(시안 zpln: 왼쪽 위 = 첫 점 · 너비 = 길이 · 돌림 = 각도)
 * 길이는 가로 % 단위(그림 너비 = 100)
 */
export function lineOf(a: { x: number; y: number }, b: { x: number; y: number }, r: number): { left: number; top: number; len: number; deg: number } {
  const dx = b.x - a.x;
  const dy = (b.y - a.y) / r;
  return { left: a.x, top: a.y, len: Math.sqrt(dx * dx + dy * dy), deg: (Math.atan2(dy, dx) * 180) / Math.PI };
}
