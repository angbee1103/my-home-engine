/**
 * 로그 보기의 글 모양 → 글 칸의 CSS 변수(요청 2026-12-04).
 * 고른 값이 없으면(기본) 보기 방식마다 처음 값 — 대본형 15px · 1.85 · 다른 종류 3 / 소설형 17px · 2.05 · 다른 종류 3.2.
 * 폰은 같은 값에서 글자를 조금 작게 · 여백을 폰 값으로 바꿔 읽기 좋게 맞춰요(CSS의 640px 아래 줄이 `-m` 변수를 씀).
 * 값은 모두 정해진 목록 · 범위의 숫자 · 열쇠라 글자로 CSS를 끼워 넣을 수 없어요(readType이 걸러요).
 *
 * 줄 사이(확정 2026-12-04 · 고침 2026-12-08): 같은 종류 줄이 이어지면 "같은 종류 줄 사이" 값 · 종류가 바뀌는 자리(나레이션 ↔ 대사 ↔ 주사위 …)는
 * "다른 종류 줄 사이" 값(둘 다 줄 간격과 같은 단위 — 윗줄 바닥선 → 아랫줄 바닥선 = 값 × 글자 크기 · 줄 간격보다 작으면 틈 없음).
 * 한 줄이 길어 여러 줄로 접히는 곳은 줄 간격대로예요. CSS는 logView.module.css의 "줄 사이" 칸.
 */

import { LOG_TYPE } from "@/lib/config/limits";
import type { LogView, TextAlign } from "@/lib/data/log";
import { BASE_FONT_VAR } from "@/lib/shell/theme";

const MID = 2;

export function mobileSize(px: number): number {
  return Math.max(LOG_TYPE.mobileMin, px - (px >= 17 ? 2 : 1));
}

/** 정렬 → text-align · text-align-last(기본 = 양쪽 맞춤 + 마지막 줄 왼쪽) */
export const ALIGN_CSS: Record<TextAlign, { a: string; last: string }> = {
  justify: { a: "justify", last: "left" },
  left: { a: "left", last: "left" },
  center: { a: "center", last: "center" },
  right: { a: "right", last: "right" },
};

/** 실제로 쓰일 값(기본을 풀어 놓은 것) — 미리보기 글 · 시험이 같이 씀 */
export function resolvedType(view: LogView) {
  const d = LOG_TYPE[view.mode];
  const size = view.size ?? d.size;
  return {
    font: view.font ? BASE_FONT_VAR[view.font] : view.mode === "novel" ? "var(--font-serif)" : "var(--font-sans)",
    size,
    sizeM: mobileSize(size),
    lh: view.lh ?? d.lh,
    gap: view.gap ?? d.gap,
    same: view.same ?? d.same,
    width: LOG_TYPE.sidePc[view.side ?? MID]!,
    padM: LOG_TYPE.sideM[view.side ?? MID]!,
    align: view.align ?? "justify",
  };
}

export function logTypeVars(view: LogView): Record<string, string> {
  const r = resolvedType(view);
  const al = ALIGN_CSS[r.align];
  return {
    "--lt-font": r.font,
    "--lt-size": `${r.size}px`,
    "--lt-size-m": `${r.sizeM}px`,
    "--lt-lh": String(r.lh),
    "--lt-gap": String(r.gap),
    "--lt-same": String(r.same),
    "--lt-w": `${r.width}px`,
    "--lt-pad-m": `${r.padM}px`,
    "--lt-align": al.a,
    "--lt-align-last": al.last,
  };
}
