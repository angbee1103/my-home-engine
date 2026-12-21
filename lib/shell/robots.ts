import type { Metadata, MetadataRoute } from "next";

/**
 * 검색 로봇에게 보내는 말(24 문서 8장 ② · 백엔드 B14) — 처음 값은 막음(트래픽 · 홈 지키기 — R11).
 * 가짜 자료 빌드(main 주소 · 보통의 미리보기)는 늘 막음이에요(홈 설정이 브라우저 안에만 있어서 서버가 몰라요).
 * 진짜 서버는 홈 정보의 스위치(lib/server/searchOpen.ts)를 따라요.
 */
export async function homeSearchOpen(): Promise<boolean> {
  if (process.env.NEXT_PUBLIC_DATA_SOURCE !== "server") return false;
  try {
    const { searchOpen } = await import("@/lib/server/searchOpen");
    return await searchOpen();
  } catch {
    return false;
  }
}

/** 모든 페이지의 robots 표시 — 막음이면 "목록에 넣지 말고 따라가지도 마세요" */
export function robotsMeta(open: boolean): Metadata["robots"] {
  return open ? { index: true, follow: true } : { index: false, follow: false };
}

/** robots.txt — 막음이면 전부 막고, 열어도 제어판 · 로그인 · 서버 길 · 개발 화면은 막아요 */
export function robotsTxt(open: boolean): MetadataRoute.Robots {
  return open
    ? { rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/login", "/join", "/reset", "/invite", "/my-worlds", "/dev"] } }
    : { rules: { userAgent: "*", disallow: "/" } };
}
