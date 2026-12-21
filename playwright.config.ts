import { defineConfig, devices } from "@playwright/test";

/**
 * 화면 찍어 보기 · 화면 점검 도구.
 * PC(1440) · 모바일(390)로 화면을 열어 가로 넘침 · 작은 버튼 · 콘솔 오류 · 이름 없는 버튼을 봐요.
 * 찍은 화면은 test-results/ 에 남아요(저장소에는 안 올림).
 *
 * 브라우저: 기본은 Playwright가 받은 크로뮴. 이미 깔린 크롬을 쓰려면 PW_CHROME=크롬 경로.
 */
const port = Number(process.env.PORT ?? 3100);
const executablePath = process.env.PW_CHROME || undefined;

export default defineConfig({
  testDir: "tests/screens",
  outputDir: "test-results",
  fullyParallel: true,
  // 자동 시험(CPU 둘)은 기본이 하나씩이라 31분이 걸렸어요 → 둘씩(2026-12-17 · Actions 시간 줄이기 ②).
  // 시험마다 브라우저 자리가 따로라 서로 안 건드려요. 진짜 서버 시험(playwright.real.config.ts)은 DB를 같이 써서 그대로 하나씩.
  workers: process.env.CI ? 2 : undefined,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    launchOptions: { executablePath },
  },
  projects: [
    {
      name: "pc",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "mobile",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: `npm run build && npm run start -- -p ${port}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
