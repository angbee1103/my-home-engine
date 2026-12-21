import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 세계형 W5-③-가 화면 시험(진짜 서버 + 흉내 실시간 서버) — 세계 설정 › 시간 › 시간대 · 캐릭터 규칙 › 행동 횟수 · 위치 줄의 시간대 ·
 * [쉬기](다음 시간대) · 밤에만 보이는 진입 · 진입 줄의 행동 횟수 꼬리표 · 상태 칸의 남은 수 · GM [모든 캐릭터 행동 횟수 채우기] · 장소 카드의 장소 효과 ·
 * 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

const OWNER = "pinecone";
const GM = "chestnut";
const M2 = "ginkgo";
const CO = "acorn";
const phone = { width: 390, height: 844 };
const RT = `http://127.0.0.1:${process.env.FAKE_RT_PORT ?? 54399}`;
const LOOKS = [["modern", "light"], ["sf", "teal"], ["gothic", "wine"], ["retro", "beige"]] as const;
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS}/w12-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-tim-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
const char = (name: string) => ({ name, pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } });
let board = "";
let world = "";
let hall = "";
const id: Record<string, string> = {};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const quiet = (page: Page) => page.route(/youtube(-nocookie)?\.com|ytimg\.com/, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
const linked = async (page: Page) => {
  await expect(page.getByTestId("typing")).toBeAttached();
  await expect.poll(async () => ((await (await fetch(RT)).json()) as { socks: number }).socks).toBeGreaterThan(0);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
};
const open = async (page: Page, room = hall) => {
  await quiet(page);
  await page.goto(`/b/${board}/${world}/play?r=${room}`);
  await expect(page.getByTestId("play")).toBeVisible();
  await linked(page);
};
const bar = (page: Page) => page.getByTestId("entry-bar");
const log = (page: Page) => page.getByTestId("log");
const chipOf = async (page: Page, name: string) => {
  const inBar = bar(page).locator('[data-testid="entry-chip"]:visible').filter({ hasText: name });
  if (await inBar.count()) return inBar.first();
  await page.getByTestId("entry-all").click();
  return page.getByTestId("entry-list").getByTestId("entry-chip").filter({ hasText: name }).first();
};
const pressChip = async (page: Page, name: string) => (await chipOf(page, name)).click();
const closeList = async (page: Page) => {
  if (await page.getByTestId("entry-list").isVisible()) await page.keyboard.press("Escape");
};
const mapTab = async (page: Page, isPhone = false) => {
  if (isPhone) await page.getByTestId("play-tab-map").click();
  else await page.getByTestId("play-ltab-map").click();
  await expect(page.getByTestId("map")).toBeVisible();
};
const openRow = async (page: Page, name: string) => {
  const r = page.getByTestId("place-row").filter({ hasText: name }).first();
  // 장소가 많아 쪽이 나뉘어요 — 처음 쪽부터 그 장소가 나올 때까지 넘겨요
  const pager = page.getByTestId("map").getByTestId("pager");
  if (!(await r.count()) && (await pager.count())) {
    await pager.getByRole("button", { name: "1쪽", exact: true }).click();
    for (let i = 0; i < 6 && !(await r.count()); i++) await pager.getByRole("button", { name: "다음 쪽" }).click();
  }
  if ((await r.getByRole("button").first().getAttribute("aria-expanded")) !== "true") await r.getByRole("button").first().click();
  await expect(r.getByTestId("place-card")).toBeVisible();
  return r.getByTestId("place-card");
};

test("준비: 세계 · 두 캐릭터 · 방 · 장소 연습실(시간대 낮 · 밤 · 탐색 하루 2번이 같이 놓여요)", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("시간 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "낮과 밤의 마당", one: "시간이 흐르는 곳" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "마당 방", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "places", null]);
});

test("세계 설정: 시간대는 캐릭터가 있어 켜기 · 개수가 잠기고 이름만 · 행동 횟수는 탐색 하루 2번", async ({ browser }) => {
  const g = await person(browser, GM);
  await quiet(g.page);
  await g.page.goto(`/b/${board}/${world}/edit?sec=time&sub=tz`);
  await expect(g.page.getByTestId("set-tz-on")).toHaveAttribute("aria-checked", "true");
  await expect(g.page.getByTestId("set-tz-on")).toBeDisabled();
  await expect(g.page.getByTestId("set-tz-lock")).toContainText("진행 중에는 시간대를 켜고 끄거나 개수를 바꿀 수 없어요");
  await expect(g.page.getByTestId("set-tz-count")).toHaveCount(0);
  const names = g.page.getByTestId("set-tz-names").locator("input");
  await expect(names).toHaveCount(2);
  await expect(names.nth(1)).toHaveValue("밤");
  await shot(g.page, "01-set-tz");
  await g.page.goto(`/b/${board}/${world}/edit?sec=chr&sub=act`);
  await expect(g.page.getByTestId("set-act-explore").locator("input")).toHaveValue("2");
  await expect(g.page.getByTestId("set-act-refill").getByRole("button", { name: "둘 다" })).toHaveAttribute("aria-pressed", "true");
  await expect(g.page.getByTestId("set-act-hour").locator("option:checked")).toHaveText("새벽 5시");
  // GM만 채움이면 채우는 시각 · 기준이 사라져요
  await g.page.getByTestId("set-act-refill").getByRole("button", { name: "GM이 채움" }).click();
  await expect(g.page.getByTestId("set-act-hour")).toHaveCount(0);
  await shot(g.page, "02-set-act");
  expect(g.w.errors).toEqual([]);
});

test("놀이: 위치 줄의 시간대 · [쉬기] → 밤 · 밤에만 보이는 진입 · 행동 횟수 꼬리표와 남은 수 · 다 쓰면 막힘 · GM 채우기(+ 메뉴)", async ({ browser }) => {
  const m = await person(browser, M2);
  await open(m.page);
  await expect(m.page.getByTestId("room-tz")).toHaveText("낮");
  // 밤에만 보이는 진입은 아직 없어요
  await m.page.getByTestId("entry-all").click();
  await expect(m.page.getByTestId("entry-list")).not.toContainText("별자리를 본다");
  await closeList(m.page);
  await pressChip(m.page, "쉬기");
  await expect(log(m.page)).toContainText("밤이 되었다.");
  await expect(m.page.getByTestId("room-tz")).toHaveText("밤");
  // 같은 방의 다른 사람에게도 바로
  const c = await person(browser, CO);
  await open(c.page);
  await expect(c.page.getByTestId("room-tz")).toHaveText("밤");
  await expect(await chipOf(m.page, "별자리를 본다")).toBeVisible();
  await closeList(m.page);
  // 행동 횟수 — 꼬리표 · 상태 칸 · 쓴 뒤 줄(누른 사람에게만)
  const dig = await chipOf(m.page, "잔해 뒤지기");
  await expect(dig.getByTestId("entry-act")).toHaveText("행동 횟수(탐색) 1");
  await closeList(m.page);
  await expect(m.page.getByTestId("acts")).toContainText("탐색 2 / 2");
  await pressChip(m.page, "잔해 뒤지기");
  await expect(log(m.page)).toContainText("행동 횟수(탐색) 1 썼어요 · 남은 1 / 2");
  await expect(m.page.getByTestId("acts")).toContainText("탐색 1 / 2");
  await expect(log(c.page)).not.toContainText("썼어요 · 남은");
  await pressChip(m.page, "잔해 뒤지기");
  await expect(m.page.getByTestId("acts")).toContainText("탐색 0 / 2");
  await shot(m.page, "03-acts-pc");
  // 다 쓴 진입은 잠김 표시(누르면 까닭 — 잠긴 칩은 aria-disabled라 힘으로 눌러요)
  const done = await chipOf(m.page, "잔해 뒤지기");
  await expect(done).toHaveAttribute("data-lock", "1");
  await done.click({ force: true });
  await expect(m.page.getByTestId("toast")).toContainText("행동 횟수(탐색)가 없어요");
  await closeList(m.page);
  // GM이 채워요 — GM 모드(말하는 이 = 시스템)의 대화창 + 메뉴 › [행동 횟수 채우기](D11-W5-3 14장) · 상태 칸에는 버튼이 없어요
  const g = await person(browser, GM);
  await open(g.page);
  await expect(g.page.getByTestId("act-fill")).toHaveCount(0);
  await g.page.getByTestId("more").click();
  await g.page.getByTestId("act-fill-open").click();
  const box = g.page.getByTestId("act-fill");
  await expect(box).toBeVisible();
  // 이 방의 캐릭터와 남은 수 · 처음 값은 종류마다 가득
  await expect(box.getByTestId("act-fill-chars")).toContainText("탐색 0 / 2");
  await expect(box.getByTestId("act-fill-full-explore")).toHaveAttribute("aria-pressed", "true");
  // 아무도 안 고르면 까닭
  await box.getByTestId("act-fill-go").click();
  await expect(box.getByRole("alert")).toHaveText("채울 캐릭터를 골라 주세요");
  // 한 번만 채워요(가득 끄고 1번)
  await box.getByTestId("act-fill-full-explore").click();
  await expect(box.getByTestId("act-fill-step-explore").locator("input")).toHaveValue("1");
  await box.getByTestId("act-fill-chars").getByRole("button", { name: /^이슬/ }).click();
  await shot(g.page, "03b-act-fill");
  await box.getByTestId("act-fill-go").click();
  await expect(g.page.getByTestId("toast")).toContainText("1명의 행동 횟수를 채웠어요");
  await expect(m.page.getByTestId("acts")).toContainText("탐색 1 / 2");
  await expect(log(m.page)).toContainText("GM이 이슬의 행동 횟수를 채웠어요.");
  // 세계의 모든 캐릭터 · 가득
  await g.page.getByTestId("more").click();
  await g.page.getByTestId("act-fill-open").click();
  await box.getByTestId("act-fill-all").click();
  await box.getByTestId("act-fill-go").click();
  await expect(log(m.page)).toContainText("GM이 모든 캐릭터의 행동 횟수를 채웠어요.");
  await expect(m.page.getByTestId("acts")).toContainText("탐색 2 / 2");
  // 참여자의 + 메뉴에는 없어요
  await m.page.getByTestId("more").click();
  await expect(m.page.getByTestId("photo-open")).toBeVisible();
  await expect(m.page.getByTestId("act-fill-open")).toHaveCount(0);
  await m.page.keyboard.press("Escape");
  for (const p of [m, c, g]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

test("장소 카드: 장소 효과 줄 · 이동 비용 '행동 횟수'", async ({ browser }) => {
  const m = await person(browser, M2);
  await open(m.page);
  await mapTab(m.page);
  await expect(await openRow(m.page, "유독 늪")).toContainText("턴마다 · 체력 −3");
  await expect(await openRow(m.page, "방사능 구역")).toContainText("실제 1시간마다 · 체력 −1");
  await expect(await openRow(m.page, "쉼터")).toContainText("머무는 동안");
  await expect(await openRow(m.page, "창고 뒤편")).toContainText("행동 횟수(탐색) 1");
  await shot(m.page, "04-place-fx");
  expect([...m.w.errors, ...m.w.csp]).toEqual([]);
});

test("테마 넷: 위치 줄 · 상태 칸의 행동 횟수 · 장소 카드가 PC와 폰에서 안 넘쳐요", async ({ browser }) => {
  test.setTimeout(300_000);
  const [g, a, p2] = [await person(browser, GM), await person(browser, M2), await person(browser, M2, phone)];
  await open(g.page);
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [p2.page, "phone"]] as const) {
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await expect(p.getByTestId("room-tz")).toBeVisible();
      if (where === "phone") await p.getByTestId("play-tab-status").click();
      await expect(p.getByTestId("acts")).toBeVisible();
      await shot(p, `05-${style}-${where}-acts`);
      expect(await fits(p), `${style} ${where}`).toBe(true);
      await mapTab(p, where === "phone");
      await openRow(p, "유독 늪");
      await shot(p, `06-${style}-${where}-fx`);
      expect(await fits(p), `${style} ${where} 지도`).toBe(true);
      const over = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="place-fx"] *, [data-testid="acts"] *, [data-testid="room-tz"]')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent?.slice(0, 20)));
      expect(over, `${style} ${where} 넘침`).toEqual([]);
    }
  }
  for (const p of [g, a, p2]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});
