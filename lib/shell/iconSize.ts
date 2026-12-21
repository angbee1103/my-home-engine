/**
 * 바탕화면 아이콘 크기(F20 ② 고침 · 2026-12-07 — "아이콘 크기 한꺼번에 확대 · 축소").
 * 테마마다 % 하나(ICON_SIZE). 화면은 `--icon-s`(배수) 하나로 폴더 · 그림 · 이름 크기를 같이 바꿔요(home.module.css).
 */

import { ICON_SIZE } from "@/lib/config/limits";

/** 너그럽게 읽기 — 없거나 틀리면 100 */
export function readIconSize(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return ICON_SIZE.default;
  return Math.round(Math.min(ICON_SIZE.max, Math.max(ICON_SIZE.min, raw)));
}

/** 엄하게 보기(문) — 정수 · 범위 안 · 칸(step)에 맞는 값만 */
export function iconSizeOk(raw: unknown): raw is number {
  return typeof raw === "number" && Number.isInteger(raw) && raw >= ICON_SIZE.min && raw <= ICON_SIZE.max && (raw - ICON_SIZE.min) % ICON_SIZE.step === 0;
}

/** 폰은 4칸 격자라 좁은 범위만 따라가요 */
export function phoneIconScale(size: number): number {
  return Math.min(ICON_SIZE.phone.max, Math.max(ICON_SIZE.phone.min, size)) / 100;
}
