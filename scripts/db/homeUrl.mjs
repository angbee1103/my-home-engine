/**
 * 이 배포가 열리는 주소(1분 예약이 부를 곳) — Vercel이 빌드에 저절로 넣어 주는 값만 봐요: 진짜 홈은 그 프로젝트의 대표 주소, 그 밖의 배포(시험용 홈)는 그 가지의 주소.
 * 다른 곳에 설치한 홈은 WORLD_WAKE_URL에 직접 적을 수 있어요(없으면 꺼져 있어요)
 */
export function homeUrl(env) {
  if (env.WORLD_WAKE_URL) return env.WORLD_WAKE_URL.replace(/\/+$/, "");
  const host = env.VERCEL_ENV === "production" ? env.VERCEL_PROJECT_PRODUCTION_URL : env.VERCEL_BRANCH_URL;
  return host ? `https://${host}` : null;
}
