/** 서식 글 편집기 · 화면 효과 칸의 화면 이름(시안 2-5 · 6-5 · 8-25). 열쇠 이름(keys.ts)은 그대로 두고 한글 이름만 여기서 바꿔요 */

import type { BaseFont, FxFilter, FxMode, FxParticle, TextThemeColor } from "@/lib/config/keys";

export const FONT_LABEL: Record<BaseFont, string> = { sans: "고딕", serif: "명조", hand: "손글씨", dot: "도트" };

export const THEME_COLOR_LABEL: Record<TextThemeColor, string> = { tx: "글씨 색", ac: "포인트 색", sf: "면 색", bg: "바탕 색" };

/** 화면 효과 칸 — 시안 2-5 "테마 기본 따라가기 / 끄기 (읽기 편하게) / 직접 고르기" */
export const FX_MODE_LABEL: Record<FxMode, string> = { theme: "테마 기본 따라가기", off: "끄기 (읽기 편하게)", custom: "직접 고르기" };

/** 화면 효과 칸 · 직접 고르기 안의 말(2026-12-07 — 글마다 양 · 속도 · 색) */
export const FX_CUSTOM = {
  particle: "입자",
  particleAria: "입자 효과",
  filter: "화면 필터",
  amt: "양",
  speed: "속도",
  col: "색",
  colLabel: { theme: "테마 색", grad: "두 색 그라데이션" },
  c1: "첫째 색",
  c2: "둘째 색",
  help: "입자 하나 + 필터 하나까지 겹쳐요. 양 · 속도 · 색은 이 글만 따로예요. 크기 · 흔들림 · 방향은 보는 테마의 설정을 따라가요.",
  /* 필터 상세(2026-12-08) */
  detail: "필터 상세",
  detailHelp: "바꾸지 않은 칸은 보는 테마의 값을 따라가요. 글을 쓰는 동안에는 필터가 쉬고, 올린 뒤 글을 볼 때 나와요.",
  sigHint: "길이만큼 화면이 끊겼다가 돌아와요. 얼마마다는 대략이에요(조금씩 섞여요).",
  tbMouse: "따라가기",
} as const;

/** 입자 — 시안 2-5 · 8-25의 목록 순서 그대로 */
export const FX_PARTICLE_LABEL: Record<FxParticle, string> = {
  none: "없음",
  snowdot: "동그란 눈",
  snowflake: "눈송이",
  snowreal: "깊이 있는 눈",
  rain: "빗줄기 일자",
  rainslant: "빗줄기 사선",
  heart: "꽉 찬 하트",
  heartdot: "도트 하트",
  heartline: "선 하트",
  star5: "오각 별",
  star6: "육각 별",
  star4: "반짝 별",
  petal: "꽃잎",
  ginkgo: "은행잎",
  maple: "단풍잎",
  bubble: "비눗방울",
  rise: "올라가는 작은 입자",
  meteor: "유성우",
  paw: "발바닥",
  mine: "내 그림",
  night: "밤하늘 별",
  firefly: "반딧불",
  overlay: "진짜 눈 (눈 영상·사진)",
};

/** 화면 필터 — 시안 2-5 · 8-25 */
export const FX_FILTER_LABEL: Record<FxFilter, string> = {
  none: "없음",
  noise: "필름 노이즈",
  scan: "브라운관 줄무늬",
  crt: "CRT 모니터",
  glitch: "가끔 글리치",
  sig: "글리치 2 · 신호 끊김",
  vhs: "VHS 띠",
  track: "트래킹 박스",
};

/** 유튜브 주소가 아닐 때(D4 6장 "유튜브 주소를 써 주세요") */
export const YOUTUBE_BAD = "유튜브 주소를 써 주세요";
/** 링크 주소가 아닐 때(D4 8장 "https:// 로 시작하는 주소를 써 주세요" + 홈 안의 주소) */
export const LINK_BAD = "https:// 로 시작하는 주소나 이 홈 안의 주소(/로 시작)를 써 주세요";
