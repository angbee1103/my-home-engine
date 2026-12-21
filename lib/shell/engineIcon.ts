/**
 * 엔진 기본 아이콘 — 탭 아이콘(app/icon.svg)과 같은 그림을 "홈 화면 앱" 아이콘 크기로 그릴 때 쓰는 값.
 *
 * 안드로이드(크롬 · 삼성 인터넷)는 웹 앱 설명서에 이름 · 192px과 512px 아이콘(PNG)이 있어야
 * "홈 화면에 추가"를 앱(툴바 없는 창)으로 만들어요. 아이콘은 코드로 그려요(저장소에 그림 파일을 두지 않음).
 * 백엔드 B13에서 홈 설정의 앱 이름 · 앱 아이콘으로 바뀌어요(25 문서 3장) — 그때까지 엔진 이름 · 엔진 아이콘.
 *
 * 색은 app/icon.svg와 같아요(시험이 둘을 견줘요).
 */
export const ENGINE_ICON = {
  paper: "#fffdf8",
  ink: "#1d1b18",
  accent: "#c4553f",
} as const;

/**
 * 그리는 아이콘 셋 — 이름이 주소가 돼요(/app-icon/<file>).
 * any = 그대로 씀 · maskable = 기기가 동그라미 · 둥근 네모로 잘라 씀(가운데 80% 안에 그림을 둬요).
 * pad = 그림 둘레의 여백 비율(maskable은 잘려도 그림이 안 잘리게 넓게).
 */
export const APP_ICONS = [
  { file: "192.png", size: 192, purpose: "any", pad: 0.12 },
  { file: "512.png", size: 512, purpose: "any", pad: 0.12 },
  { file: "maskable-512.png", size: 512, purpose: "maskable", pad: 0.24 },
] as const;

export type AppIcon = (typeof APP_ICONS)[number];

/**
 * 아이폰 · 아이패드의 홈 화면 아이콘(apple-touch-icon · 180px) — 진짜 서버에서는 이 주소의 PNG를 써요(/api/app-icon/apple-180.png).
 * 설치하면 올린 그림 대신 첫 글자가 떴어요(2026-12-20 확인) — 다른 주소의 보기용 사본(webp)을 아이폰이 아이콘으로 못 쓴 것으로 봐요 → 같은 주소의 PNG로.
 * 웹 앱 설명서(안드로이드)에는 안 실어요.
 */
export const APPLE_ICON = { file: "apple-180.png", size: 180, purpose: "apple", pad: 0 } as const;
/** 길이 그리는 아이콘 전부(설명서용 셋 + 아이폰용) */
export const ALL_ICONS = [...APP_ICONS, APPLE_ICON] as const;
/** 올린 그림 아이콘의 투명한 곳에 깔 색 — 기기가 투명한 곳을 검게 칠해서 늘 채워요(아이폰 · 안드로이드 모두 · 2026-12-20) */
export const APPLE_ICON_BG = "#ffffff";
