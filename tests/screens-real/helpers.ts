import { expect, type Browser, type Page } from "@playwright/test";

/** 진짜 서버 화면 시험이 같이 쓰는 것 — 시험 자료(tests/seed)의 지어낸 계정 · 막힌 것 모으기 */
export const PW = "practice1234";

export async function watch(page: Page): Promise<{ csp: string[]; errors: string[]; bodies: string[] }> {
  const out = { csp: [] as string[], errors: [] as string[], bodies: [] as string[] };
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    if (/Content Security Policy|Refused to/i.test(t)) out.csp.push(t);
    else if (!/Failed to load resource: the server responded with a status of (401|403|404|409)/.test(t)) out.errors.push(t);
  });
  page.on("pageerror", (e) => out.errors.push(String(e)));
  page.on("response", async (r) => {
    if (r.url().includes("/api/door/")) out.bodies.push(await r.text().catch(() => ""));
  });
  return out;
}

export async function loginAs(page: Page, id: string) {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(id);
  await page.getByLabel("비밀번호", { exact: true }).fill(PW);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByTestId("toast")).toContainText("로그인했어요");
}

/**
 * 한 곳에서 10분에 로그인할 수 있는 횟수(LOGIN_IP_LOCK — 맞게 친 것도 셈)가 정해져 있어요. 시험은 모두 이 컴퓨터 하나에서 오니까
 * 묶음이 늘면 여기에 걸려요. 사람마다 다른 곳에서 온 것처럼 로그인할 때만 접속한 곳을 적어요(문서용으로 비워 둔 주소 198.18.0.0/15).
 */
let places = 0;
async function loginFromNewPlace(page: Page, id: string) {
  places += 1;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `198.18.${process.pid % 250}.${places % 250}` });
  await loginAs(page, id);
  await page.setExtraHTTPHeaders({});
}

export async function person(browser: Browser, id: string | null, size = { width: 1440, height: 900 }): Promise<{ page: Page; w: Awaited<ReturnType<typeof watch>> }> {
  const ctx = await browser.newContext({ locale: "ko-KR", timezoneId: "Asia/Seoul", viewport: size, hasTouch: size.width < 700 });
  const page = await ctx.newPage();
  const w = await watch(page);
  if (id) await loginFromNewPlace(page, id);
  return { page, w };
}
