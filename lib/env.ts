/**
 * 자료를 어디서 받나.
 * - 프론트엔드 V1 동안에는 늘 가짜 자료(fake)예요.
 * - 백엔드가 붙으면 Vercel 환경 변수 `NEXT_PUBLIC_DATA_SOURCE=server`로 바꿔요.
 *
 * 만드는 동안만 쓰는 도구(보는 사람 바꾸기 · 확인용 화면)는 가짜 자료일 때만 들어가요.
 * 진짜 자료로 바꾼 홈에는 이 도구들이 나오지 않아요(23 문서 6장 ① — 확정 2026-12-01).
 */
export const DATA_SOURCE: "fake" | "server" =
  process.env.NEXT_PUBLIC_DATA_SOURCE === "server" ? "server" : "fake";

export const DEV_TOOLS = DATA_SOURCE === "fake";
