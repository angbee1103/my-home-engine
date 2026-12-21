/**
 * 가짜 자료 — 테마마다 화면 효과 · 커서 이펙트 예시(F19 ② · 시안 8-23 · 8-25의 세 테마 값을 가짜 테마 셋에 옮김).
 *
 * - 종이(대표): 화면 효과 없음 · 커서 = 테마 색 화살표 + 반짝 별 + 동그란 물결 · 홈만(시안 "기본").
 * - 밤 산책: 깊이 있는 눈 + 필름 노이즈(위젯 앞) · 커서 = 동그라미 + 눈송이 + 별 팡 · 어디서나(시안 "웅얼 300일" — 시안의 진짜 눈 사진 대신 Canvas 눈).
 * - 봄 나들이: 하트가 위로 + 트래킹 박스 · 모바일은 끔 · 커서 = 손가락(버튼 위) + 하트 + 하트 팡(시안 "백하 봄날" — 시안의 고양이 GIF는 저장소에 그림을 넣지 않아서 그린 모양으로).
 * 그림 칸은 모두 비워 둬요(저장소에 그림을 넣지 않아요 — 23 문서 7장 4번).
 */

import { CURSOR_0, SCREEN_FX_0, type CursorCfg, type ScreenFxCfg } from "@/lib/effects/config";

const IDS = { paper: "t-paper", night: "t-night", spring: "t-spring" } as const;

export function seedScreenFx(themeId: string): ScreenFxCfg {
  if (themeId === IDS.night) return { ...SCREEN_FX_0, p: "snowreal", f: "noise", col: "grad", c1: "#ffffff", c2: "#aab4d4", amt: 6, size: 10, speed: 4, sway: 6, layer: "front" };
  if (themeId === IDS.spring) return { ...SCREEN_FX_0, p: "heart", f: "track", col: "grad", c1: "#ff8fb5", c2: "#8a6fd1", amt: 4, size: 14, speed: 3, sway: 4, dir: "up", mouse: "avoid", mob: false };
  return { ...SCREEN_FX_0 };
}

export function seedCursor(themeId: string): CursorCfg {
  const base = { ...CURSOR_0, mine: { ...CURSOR_0.mine } };
  if (themeId === IDS.paper) return { ...base, shape_on: true, sh: { n: "tak", h: "hand", p: "tak" }, trail_on: true, tr: "star4", click_on: true, ck: "ripple", size: 18, amt: 6, life: 10, scope: "home" };
  if (themeId === IDS.night) return { ...base, shape_on: true, sh: { n: "ring", h: "ring", p: "ring" }, csz: 28, trail_on: true, tr: "snow", click_on: true, ck: "star", col: "grad", c1: "#ffffff", c2: "#6f7ba0", size: 16, amt: 6, life: 14, scope: "all" };
  if (themeId === IDS.spring) return { ...base, shape_on: true, sh: { n: "tak", h: "hand", p: "cross" }, csz: 30, trail_on: true, tr: "heart", click_on: true, ck: "heart", col: "grad", c1: "#ff8fb5", c2: "#8a6fd1", size: 15, amt: 5, life: 11, dir: "up", scope: "home" };
  return base;
}
