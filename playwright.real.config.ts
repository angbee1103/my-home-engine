import { defineConfig, devices } from "@playwright/test";

/**
 * 진짜 서버로 도는 화면 시험(백엔드 B16) — tests/screens-real.
 *
 * 화면 시험(playwright.config.ts)은 가짜 자료 빌드로 돌아요. 이 시험은 **진짜 서버 빌드**로 중요한 길만 봐요:
 * 손님 화면 · 글쓰기(한 브라우저 → 다른 브라우저) · 사진 올리기 · 백업 → 바꾸기 → 되돌리기 · 연결 점검 · 막힌 CSP 0.
 *
 * 준비(자동 시험 backend.yml의 real-screens 일과 같아요 · 작업 공간에서는 손으로):
 *   1. 이 컴퓨터의 PostgreSQL에 빈 DB 하나 + db/support/local-shim.sql
 *   2. 그 DB에 변경 전부 + 시험 자료: TEST_DATABASE_URL=<그 DB> TEST_DATABASE_MODE=inplace npx vitest run --config vitest.db.config.mts tests/db/seed.test.ts
 *   3. S3 꼴 저장소(moto · MinIO)를 :9000에 띄우고 통 둘을 만들기
 *   4. 환경 값: NEXT_PUBLIC_DATA_SOURCE=server · POSTGRES_URL · R2_ENDPOINT=http://127.0.0.1:9000 · R2_REGION · R2_ACCESS_KEY_ID ·
 *      R2_SECRET_ACCESS_KEY · R2_BUCKET_PUBLIC · R2_BUCKET_PRIVATE (시험용 값 — 진짜 홈 · 시험용 홈의 값을 넣지 않아요)
 *   5. npx playwright test -c playwright.real.config.ts
 * 시험이 DB를 바꿔요(글 · 백업 · 되돌리기). 다시 돌리려면 1 ~ 2부터.
 */
const port = Number(process.env.REAL_PORT ?? 3200);

if (process.env.NEXT_PUBLIC_DATA_SOURCE !== "server" || !process.env.POSTGRES_URL) {
  throw new Error("진짜 서버 화면 시험은 NEXT_PUBLIC_DATA_SOURCE=server · POSTGRES_URL(이 컴퓨터의 시험 DB)이 있어야 해요 — 이 파일 맨 위의 준비 차례를 봐 주세요.");
}
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(process.env.POSTGRES_URL)) {
  throw new Error("진짜 서버 화면 시험은 이 컴퓨터(또는 자동 시험 안)의 DB에만 돌려요 — 시험이 글을 쓰고 홈을 되돌려요.");
}

export default defineConfig({
  testDir: "tests/screens-real",
  outputDir: "test-results-real",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  timeout: 120_000,
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    acceptDownloads: true,
    launchOptions: { executablePath: process.env.PW_CHROME || undefined },
  },
  projects: [{ name: "pc", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `npx next build && npx next start -p ${port}`,
    url: `http://127.0.0.1:${port}`,
    env: { NEXT_DIST_DIR: ".next-real" },
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
