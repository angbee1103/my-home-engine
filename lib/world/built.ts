/**
 * 세계형 화면을 그릴 빌드인가 — 세계형은 진짜 서버에만 있어요(가짜 자료의 문이 없음 · D11-W1-1).
 * 값은 빌드할 때 박혀서, 가짜 자료로 도는 화면(개발 · 홈의 화면 시험)에는 세계형 칸 · 요청이 하나도 안 생겨요.
 */
export const WORLD_UI = process.env.NEXT_PUBLIC_DATA_SOURCE === "server";
