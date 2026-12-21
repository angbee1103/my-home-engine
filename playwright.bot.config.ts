import { defineConfig } from "@playwright/test";

/**
 * 봇 시연(백엔드 B16 · 24 문서 5-3) — **이미 올라간 시험용 홈**에 진짜 브라우저로 "많이 쓰는 날"을 흉내 내요.
 * 이 컴퓨터에서 서버를 띄우지 않아요(webServer 없음). 결과는 Supabase · Vercel 사용량 화면과 견주는 데 써요.
 *
 * 돌리는 법(자동 시험 일 `.github/workflows/bot-demo.yml`이 하는 것과 같아요):
 *   BOT_URL=https://시험용-홈-주소 BOT_MEMBER_ID=… BOT_MEMBER_PW=… npx playwright test -c playwright.bot.config.ts
 * 고르는 값: BOT_PEOPLE(멤버 흉내 수 · 3) · BOT_ENTRIES(한 사람이 홈을 여는 수 · 10) · BOT_SCREENS(한 번에 보는 화면 · 4)
 *   · BOT_GUESTS(손님이 여는 수 · 20) · BOT_WAIT_MS(화면 사이 쉬는 시간 · 1500) · BOT_BYPASS(Vercel 배포 보호를 지나는 값 — 있으면)
 * 진짜 홈(Production)에는 돌리지 마세요 — 시험이 주소를 보고 막아요(BOT_URL에 "vercel.app"이 있고 미리보기 주소여야 해요 · 아니면 BOT_ALLOW_ANY=1).
 */
const bypass = process.env.BOT_BYPASS;
export default defineConfig({
  testDir: "./tests/bot",
  outputDir: "test-results-bot",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 6 * 60 * 60 * 1000,
  reporter: [["list"]],
  use: {
    baseURL: process.env.BOT_URL,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: bypass ? { "x-vercel-protection-bypass": bypass, "x-vercel-set-bypass-cookie": "true" } : {},
    launchOptions: process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {},
  },
});
