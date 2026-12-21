/**
 * 바탕화면 판의 끝(2026-12-07 — "위젯을 아래로 내리면 스크롤이 생기고 아래에 바탕이 안 채워진 흰 줄이 생겨요").
 *
 * PC 홈은 화면 높이에 맞춘 한 판이에요(home.module.css — 스크롤 없음). 위젯 · 붙인 스티커는 이 판 안에서만 움직여요:
 * - 끌기 · 화살표 키 · 크기 바꾸기 = 판 아래 끝을 넘지 않게(아래 끝 = 판 높이 − 제 높이).
 * - 그릴 때도 판 밖이면 안쪽으로 당겨 보여요(저장된 자리는 그대로 — 더 큰 화면에서 만든 배치도 작은 화면에서 다 보이게).
 */

/** 바탕화면 판(위젯 판 [data-desk])의 높이 — 아직 없으면 창 높이 */
export function deskHeight(): number {
  if (typeof document === "undefined") return 900;
  return document.querySelector<HTMLElement>("[data-desk]")?.clientHeight || window.innerHeight;
}

/** 위 끝 0 · 아래 끝 = 판 높이 − 제 높이(판보다 크면 0) */
export function clampDeskY(y: number, h: number, deskH = deskHeight()): number {
  return Math.round(Math.max(0, Math.min(y, deskH - h)));
}
