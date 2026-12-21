import localFont from "next/font/local";

/**
 * 기본 글꼴 넷(D5 15장 C — sans · serif · hand · dot)의 실제 글꼴(F5에서 정함 · 모두 OFL 1.1 · CREDITS.md).
 * - sans = Noto Sans KR · serif = Gowun Batang · hand = Gaegu: npm의 @fontsource 묶음(이 홈이 직접 내려줌 —
 *   구글 서버에 아무것도 묻지 않아요). 글자 범위마다 파일이 나뉘어 있어서 쓰는 글자의 파일만 받아요(app/layout.tsx에서 불러요).
 * - dot = Galmuri11: npm의 galmuri 묶음에서 woff2 두 개만 골라 내려줘요(나머지 크기 · 형식은 안 넣음).
 * 실제 글꼴 이름은 app/globals.css의 --font-sans · --font-serif · --font-hand · --font-dot에 있어요.
 */
export const galmuri = localFont({
  src: [
    { path: "../node_modules/galmuri/dist/Galmuri11.woff2", weight: "400", style: "normal" },
    { path: "../node_modules/galmuri/dist/Galmuri11-Bold.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-galmuri",
  display: "swap",
  preload: false,
  fallback: ["monospace"],
});
