import { defineConfig } from "@playwright/test";

/**
 * 세계형 봇 시연(5단계 끝 · 28 문서 "더함" ①) — **이미 올라간 시험용 홈**에 진짜 브라우저 여럿을 같이 붙여요(이 컴퓨터에서 서버를 띄우지 않아요).
 * 돌리는 법(자동 시험 일 `.github/workflows/bot-demo.yml`의 kind = world가 하는 것과 같아요):
 *   BOT_URL=https://시험용-홈-주소 BOT_GM_ID=… BOT_GM_PW=… BOT_MEMBER_ID=… BOT_MEMBER_PW=… npx playwright test -c playwright.botworld.config.ts
 * 고르는 값: BOT_PEOPLE(참여자 브라우저 2 ~ 5 · 4) · BOT_MINUTES(같이 쓰는 분 · 8) · BOT_GAP_MS(한 사람이 쉬는 평균 · 4000 — Actions에서는 BOT_GAP_S 초)
 *   · BOT_OFF_SEC(연결 끊김 · 20) · BOT_HIDE_SEC(탭 뒤로 · 40) · BOT_BIG(300곳 큰 세계 · 1) · BOT_PRESS_N(해금 누르기를 이어서 · 10)
 * 진짜 홈(Production)에는 못 돌아요 — 미리보기 주소여야 해요(이 컴퓨터에서 미리 돌릴 때만 BOT_ALLOW_ANY=1 · 게시판이 없으면 BOT_MAKE_BOARD=1).
 */
export default defineConfig({
  testDir: "./tests/bot-world",
  outputDir: "test-results-botworld",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60 * 60 * 1000,
  reporter: [["list"]],
  use: {
    baseURL: process.env.BOT_URL,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    viewport: { width: 1440, height: 900 },
    launchOptions: process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {},
  },
});
