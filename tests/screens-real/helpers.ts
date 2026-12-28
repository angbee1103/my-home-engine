import { expect, type Browser, type Locator, type Page } from "@playwright/test";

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

/**
 * 가방의 쪽을 넘기며 물건 칸을 찾아요. 방금 얻은 것은 가방이 새로 올 때까지 조금 늦게 보여서, 끝 쪽이면 [다음 쪽]을 누르지 않고 올 때까지 다시 봐요
 * (끝 쪽에서 누르면 꺼진 버튼이 켜지기만 기다리다 떨어져요 — 확인 2026-12-24).
 */
export async function findInBag(page: Page, slot: Locator): Promise<void> {
  await expect(page.getByTestId("bag")).toBeVisible();
  const next = page.getByTestId("bag-next");
  await expect(async () => {
    if (await slot.count()) return;
    if ((await next.count()) && (await next.isEnabled())) await next.click({ timeout: 1_000 });
    expect(await slot.count()).toBeGreaterThan(0);
  }).toPass({ timeout: 15_000, intervals: [50, 100, 250, 500] });
}

/**
 * 세계를 만들 게시판 — 이미 있는, 누구나 보는 세계형 게시판을 같이 써요(없으면 주인이 하나 만들어요).
 * 시험 파일마다 새로 만들면 다 같이 돌릴 때 홈의 게시판 수 끝(40개)에 걸려요(확인 2026-12-29).
 */
export async function worldBoard(owner: Page, name: string): Promise<string> {
  const r = await owner.evaluate(async () => (await fetch("/api/door/list_boards", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: [] }) })).json());
  const had = ((r as { data?: { id: string; kind: string; view: string }[] }).data ?? []).find((b) => b.kind === "world" && b.view === "all");
  if (had) return had.id;
  await owner.goto("/admin/boards");
  await owner.getByTestId("board-add").click();
  await owner.getByTestId("board-new-name").fill(name);
  await owner.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await owner.getByTestId("board-new-ok").click();
  await expect(owner).toHaveURL(/board=/);
  return new URL(owner.url()).searchParams.get("board")!;
}
