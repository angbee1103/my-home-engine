/**
 * 색 견본 — 서식 글의 글자색 · 형광펜에서 고르는 색(시안 2-5 Write-v2 · 2-6 Write-v2-M · 6-5 Card-Write).
 * 숫자가 아니라 색이라 limits.ts가 아니라 여기에 둬요. 테마 색 넷은 견본이 아니라 테마에서 와요.
 * 시안의 색 값을 그대로 옮겼어요(시안의 예시 값 — 바꾸고 싶으면 여기 한 곳만).
 */

/** 글자색 "자유 색" 12개 */
export const FREE_COLORS = [
  "#b5523b", "#d98c3f", "#c9a227", "#5b7f5f", "#3d8a8a", "#3d6fb5",
  "#3d5a99", "#6d4c9a", "#a8475a", "#d46a8c", "#7a5c3e", "#2b2b2b",
] as const;

/** 형광펜 — 노랑 · 분홍 · 하늘(시안 2-6). "형광펜 없음"은 견본이 아니라 빼기 버튼 */
export const HIGHLIGHTS = [
  { hex: "#f3e7a6", name: "노랑" },
  { hex: "#f5d0dc", name: "분홍" },
  { hex: "#cfe3f2", name: "하늘" },
] as const;

/** 포스팅 글 배경 "단색"의 견본 다섯(시안 2-5 글 설정 · 글 배경 단색) — 직접 입력도 돼요 */
export const POST_BG_COLORS = ["#2b2b2b", "#e9dcd6", "#d9dfe8", "#e3e8d9", "#f1ead2"] as const;

/**
 * 메모 낱장의 바탕 여섯(시안 4-1 · 4-3 Board-Memo · Memo-Write "바탕"). 이 밖의 색은 받지 않아요(문이 검사).
 * 바탕을 고르지 않은 낱장은 테마의 면 색이에요. 글자 색은 바탕 밝기로 정해요(밝으면 검정 · 어두우면 흰색).
 */
export const MEMO_BG_COLORS = ["#ffffff", "#ebe6dd", "#f4dede", "#dde7f3", "#e1edd9", "#f5e8c6"] as const;
/** F9 처음 견본(너무 흐려서 2026-12-02 확인 뒤 한 단계 진하게) → 새 견본. 옛 자료를 읽을 때 바꿔요(가짜 자료 8 → 9) */
export const MEMO_BG_OLD: Readonly<Record<string, string>> = {
  "#f0efec": "#ebe6dd",
  "#f6ecec": "#f4dede",
  "#ebf0f6": "#dde7f3",
  "#edf3ea": "#e1edd9",
  "#f7f1e1": "#f5e8c6",
};

/**
 * 제어판 › 색 · 글꼴의 샘플 컬러칩 여덟(시안 12-1 CHIPS 값 그대로 · COLOR_CHIPS) — 누르면 테마 색 넷이 한 번에 바뀌어요.
 * 이름은 화면 글(열쇠가 아니라 저장하지 않아요 — 저장되는 것은 색 넷).
 */
export const THEME_CHIPS: { name: string; bg: string; sf: string; tx: string; ac: string }[] = [
  { name: "종이", bg: "#f4f3ef", sf: "#ffffff", tx: "#111111", ac: "#111111" },
  { name: "파랑 편지", bg: "#eef1f6", sf: "#fbfaf6", tx: "#2b3a55", ac: "#3d5a99" },
  { name: "장미", bg: "#f6efef", sf: "#ffffff", tx: "#4a2e2e", ac: "#a8475a" },
  { name: "숲", bg: "#eef2ec", sf: "#fbfcf9", tx: "#1f2d22", ac: "#5b7f5f" },
  { name: "분홍 크림", bg: "#fbeff0", sf: "#fffafa", tx: "#3a2a2e", ac: "#c94a6e" },
  { name: "베이지", bg: "#c8c5b6", sf: "#ebe8da", tx: "#171717", ac: "#1b4f9c" },
  { name: "밤", bg: "#1b2030", sf: "#242b3d", tx: "#ece8df", ac: "#e0a458" },
  { name: "보라 밤", bg: "#15111f", sf: "#211a33", tx: "#e6defa", ac: "#a98bff" },
];
