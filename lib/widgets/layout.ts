/**
 * 위젯 배치 셈(F16) — 서랍을 연 동안 고치는 "배치 초안"과 빈자리 찾기 · 줄 맞추기.
 * 화면 코드 없이 숫자만 다뤄요(단위 시험이 이 파일을 봐요).
 *
 * - 배치 한 칸 = WidgetPlace(꺼냄 · 자리 · 폭 · 겹침 · 모바일 홈). 이름 · 색 · 레이아웃은 배치가 아니에요(누르는 때 바로 저장).
 * - 바탕화면 자리는 바탕화면 왼쪽 위에서 잰 px예요. 폴더 줄(왼쪽 24 ~ 112px) 오른쪽부터 놓아요.
 */

import type { WidgetItem, WidgetPlace } from "@/lib/data/types";
import { clampWidth, KINDS } from "./kinds";

/** 폴더 줄 오른쪽 · 바탕화면 위 · 위젯 사이(시안 8-27 tidy · spot의 값을 폴더 줄에 맞춰 옮김) */
export const DESK = { left: 150, top: 24, gap: 28, grid: 28, rowH: 130, quoteRowH: 160, guessH: 160 } as const;

export function placeOf(w: Pick<WidgetItem, "id" | "out" | "x" | "y" | "w" | "z" | "on_mobile" | "mobile_ord">): WidgetPlace {
  return { id: w.id, out: w.out, x: w.x, y: w.y, w: w.w, z: w.z, on_mobile: w.on_mobile, mobile_ord: w.mobile_ord };
}

export function placesOf(ws: readonly WidgetItem[]): WidgetPlace[] {
  return ws.map(placeOf).sort((a, b) => a.id.localeCompare(b.id));
}

/** 두 배치가 같은가(차례와 상관없이) — "바뀐 게 있나"(닫을 때 묻기) */
export function samePlaces(a: readonly WidgetPlace[], b: readonly WidgetPlace[]): boolean {
  if (a.length !== b.length) return false;
  const m = new Map(b.map((p) => [p.id, p]));
  return a.every((p) => {
    const q = m.get(p.id);
    return !!q && q.out === p.out && q.x === p.x && q.y === p.y && q.w === p.w && q.z === p.z && q.on_mobile === p.on_mobile && q.mobile_ord === p.mobile_ord;
  });
}

/**
 * 서버의 위젯 목록이 바뀌었을 때(새 위젯 · 복제 · 지움) 초안을 맞춰요:
 * 초안에 없는 위젯은 서버 자리 그대로 더하고, 서버에 없는(지운) 위젯은 초안에서 빼요.
 */
export function mergePlaces(draft: readonly WidgetPlace[], server: readonly WidgetItem[]): WidgetPlace[] {
  const ids = new Set(server.map((w) => w.id));
  const kept = draft.filter((p) => ids.has(p.id));
  const have = new Set(kept.map((p) => p.id));
  return [...kept, ...server.filter((w) => !have.has(w.id)).map(placeOf)].sort((a, b) => a.id.localeCompare(b.id));
}

/** 위젯 목록에 배치를 입혀요(그리기용) */
export function withPlaces(ws: readonly WidgetItem[], places: readonly WidgetPlace[] | null): WidgetItem[] {
  if (!places) return [...ws];
  const m = new Map(places.map((p) => [p.id, p]));
  return ws.map((w) => {
    const p = m.get(w.id);
    return p ? { ...w, ...p } : w;
  });
}

export function patchPlace(places: readonly WidgetPlace[], id: string, p: Partial<Omit<WidgetPlace, "id">>): WidgetPlace[] {
  return places.map((x) => (x.id === id ? { ...x, ...p } : x));
}

export function topZ(places: readonly WidgetPlace[]): number {
  return Math.max(0, ...places.map((p) => p.z)) + 1;
}

type Box = { x: number; y: number; w: number; h: number };

function overlaps(a: Box, b: Box, pad: number): boolean {
  return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
}

/**
 * 빈자리 찾기(시안 8-27 spot) — 꺼낸 위젯과 겹치지 않는 가장 위 · 가장 왼쪽 자리.
 * 높이는 그려진 높이(heights)를 알면 그것으로, 모르면 DESK.guessH로 어림해요.
 */
export function findSpot(outs: readonly Box[], w: number, deskW: number, h = DESK.guessH): { x: number; y: number } {
  const maxX = Math.max(DESK.left, deskW - w - 16);
  for (let y = DESK.top; y < DESK.top + 4000; y += 40) {
    for (let x = DESK.left; x <= maxX; x += 40) {
      const box = { x, y, w, h };
      if (!outs.some((o) => overlaps(box, o, 16))) return { x, y };
    }
  }
  return { x: DESK.left, y: DESK.top + outs.length * 30 };
}

/** 줄 맞추기(시안 8-27 tidy) — 꺼낸 위젯을 겹침 차례대로 모눈(28px)에 맞춰 줄지어 놓아요 */
export function tidy(places: readonly WidgetPlace[], kinds: ReadonlyMap<string, WidgetItem["kind"]>, deskW: number, heights: ReadonlyMap<string, number> = new Map()): WidgetPlace[] {
  const W = Math.max(DESK.left + 200, deskW - 24);
  let x = DESK.left;
  let y = DESK.top;
  let rowH = 0;
  const out = [...places].filter((p) => p.out).sort((a, b) => a.z - b.z);
  const next = new Map<string, { x: number; y: number }>();
  for (const p of out) {
    const k = kinds.get(p.id);
    if (x + p.w > W && x > DESK.left) {
      x = DESK.left;
      y += rowH + DESK.gap;
      rowH = 0;
    }
    next.set(p.id, { x, y });
    x += Math.ceil((p.w + DESK.gap) / DESK.grid) * DESK.grid;
    const guess = k && KINDS[k].frameless ? DESK.quoteRowH : DESK.rowH;
    rowH = Math.max(rowH, heights.get(p.id) ?? guess);
  }
  return places.map((p) => (next.has(p.id) ? { ...p, ...next.get(p.id)! } : p));
}

/** 폭 바꾸기(종류마다의 끝 안에서) */
export function resizePlace(places: readonly WidgetPlace[], id: string, kind: WidgetItem["kind"], w: number): WidgetPlace[] {
  return patchPlace(places, id, { w: clampWidth(kind, w) });
}

/** 모바일 홈 차례에서 한 칸 위 / 아래로(꺼낸 위젯 가운데 · 차례 번호를 1부터 다시 매김) */
export function moveMobile(places: readonly WidgetPlace[], id: string, dir: -1 | 1): WidgetPlace[] {
  const outs = places.filter((p) => p.out).sort((a, b) => a.mobile_ord - b.mobile_ord || a.id.localeCompare(b.id));
  const i = outs.findIndex((p) => p.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= outs.length) return [...places];
  const order = [...outs];
  [order[i], order[j]] = [order[j]!, order[i]!];
  const ord = new Map(order.map((p, k) => [p.id, k + 1]));
  return places.map((p) => (ord.has(p.id) ? { ...p, mobile_ord: ord.get(p.id)! } : p));
}
