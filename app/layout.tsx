import type { Metadata, Viewport } from "next";
import { homeSearchOpen, robotsMeta } from "@/lib/shell/robots";
import type { ReactNode } from "react";
import { Providers } from "./providers";
import { galmuri } from "./fonts";
// 기본 글꼴(F5 · app/fonts.ts) — 글자 범위마다 나뉜 파일이라 화면에 쓰인 글자의 파일만 받아요
import "@fontsource/noto-sans-kr/400.css";
import "@fontsource/noto-sans-kr/500.css";
import "@fontsource/noto-sans-kr/700.css";
import "@fontsource/gowun-batang/400.css";
import "@fontsource/gowun-batang/700.css";
import "@fontsource/gaegu/400.css";
import "@fontsource/gaegu/700.css";
import "./globals.css";

/**
 * 맨 바깥 틀 — 모든 화면이 이 안에 들어가요.
 * 메뉴줄 · 브금 플레이어(하나) · 테마 입히기는 app/providers.tsx에 있어요(화면을 옮겨도 안 끊기게 — F5).
 * 페이지 제목: 서버가 그릴 때는 비어 있고, 화면이 열리면 홈 이름(자료)으로 정해요(lib/shell/title.ts — X1-05).
 */
export async function generateMetadata(): Promise<Metadata> {
  // 제목은 여기서 박지 않아요 — 화면이 열리면 "그 화면 · 홈 이름"으로 정해요(lib/shell/title.ts · X1-05).
  // (여기 적으면 Next가 늦게 다시 써서 홈 이름을 덮어써요)
  // robots = 검색 로봇 표시(처음 값 막음 · 홈 정보의 스위치를 따라요 — 24 문서 8장 ② · B14 · lib/shell/robots.ts)
  return {
    robots: robotsMeta(await homeSearchOpen()),
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // 자판이 뜨면 화면 자체를 줄여요(2026-12-15). 그냥 두면 안드로이드 크롬이 "보이는 높이"에서 자판에 가려 이미 숨은
  // 브라우저 아래 메뉴줄까지 빼서 알려 줘서, 자판 위에 붙일 줄이 그만큼 떠요. 아이폰은 이 값을 안 봐요(useKeyboardBar가 잼)
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko" className={galmuri.variable}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
