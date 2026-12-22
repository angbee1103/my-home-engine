import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 세계형 W6-② 화면 시험(진짜 서버 + 흉내 실시간 서버) — 게시판 창 · 퀘스트창(PC 왼쪽 칸 · 폰 아래 탭) · 초대 딱지 · MPC 창의 교육 · 퀘스트 탭 ·
 * 가방의 퀘스트 잠금 글 · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w16-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-qst-${String(++n).padStart(16, "0")}`] : args;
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
const box = (page: Page) => page.getByTestId("mpc-box");
const boardBox = (page: Page) => page.getByTestId("board-box");
const pane = (page: Page) => page.getByTestId("quest-pane").filter({ visible: true });
/** 이름이 그것인 퀘스트 한 줄(펼쳐 둬요) */
const questOf = async (at: ReturnType<Page["getByTestId"]>, name: string) => {
  const it = at.getByTestId("quest").filter({ has: at.page().locator("b").getByText(name, { exact: true }) });
  const head = it.getByTestId("quest-head");
  await expect(head).toBeVisible();
  if ((await head.getAttribute("aria-expanded")) !== "true") await head.click();
  return it;
};
/** 시스템 탭 — PC는 왼쪽 칸 · 폰은 아래 탭 */
const sysTab = (page: Page) => page.locator('[data-testid="play-ltab-sys"]:visible, [data-testid="play-tab-sys"]:visible').first();
/** 시스템 탭 → (켠 시스템이 여럿이면 목록에서) 퀘스트 — W7-①부터 */
const goQuest = async (page: Page) => {
  await sysTab(page).click();
  const go = page.getByTestId("sys-go-quest").filter({ visible: true });
  await expect(pane(page).or(go).first()).toBeVisible();
  if (await go.count()) await go.click();
};

test("준비: 세계 · 두 캐릭터 · 방 · 장소 연습실 · 방을 장터로", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("퀘스트 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "부탁이 많은 장터", one: "쪽지가 가득 붙은 곳" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "장터 방", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "places", null]);
  await door(g.page, "w_lab", [hall, "give", null]);
  const pv = await door<{ list: { id: string; name: string }[]; room: { place: string | null } | null }>(g.page, "w_places", [world, hall], false);
  const market = pv.list.find((p) => p.name === "장터")!.id;
  await door(g.page, "w_move", [hall, market, pv.room!.place, "gm"]);
});

test("게시판 → 받기 → 퀘스트창(진행도 · 초대) → 다른 사람의 딱지 · 수락 → 포기", async ({ browser }) => {
  const m = await person(browser, M2);
  const c = await person(browser, CO);
  await open(c.page);
  await expect(c.page.getByTestId("sys-badge")).toHaveCount(0);
  await open(m.page);
  await pressChip(m.page, "장터 게시판");
  const b = boardBox(m.page);
  await expect(b).toBeVisible();
  // 받는 조건이 안 맞는 퀘스트는 안 보여요(단골만 아는 일)
  await expect(b).toContainText("쉼터 둘러보기");
  await expect(b).not.toContainText("단골만 아는 일");
  const q = await questOf(b, "쉼터 둘러보기");
  await expect(q.getByTestId("quest-rew")).toContainText("사탕 ×3");
  await shot(m.page, "01-board");
  await q.getByTestId("quest-take").click();
  await expect(m.page.getByTestId("toast")).toContainText("쉼터 둘러보기");
  await expect(q.getByTestId("quest-done")).toBeDisabled();
  await m.page.keyboard.press("Escape");
  await expect(b).toHaveCount(0);
  await expect(log(m.page).getByTestId("quest-card").last()).toContainText("쉼터 둘러보기");
  // 카드의 [퀘스트창에서 보기] → 왼쪽 칸의 시스템 탭
  await log(m.page).getByTestId("quest-see").last().click();
  const p = pane(m.page);
  const mine = await questOf(p, "쉼터 둘러보기");
  await expect(mine.getByTestId("quest-goal")).toContainText("0/1");
  await mine.getByTestId("quest-mate").filter({ hasText: "새벽" }).click();
  await mine.getByTestId("quest-invite").click();
  await expect(mine).toContainText("새벽");
  // 초대할 사람이 더 없으면 [초대하기]도 없어요
  await expect(mine.getByTestId("quest-invite")).toHaveCount(0);
  await shot(m.page, "02-pane");
  // 새벽의 주인(처음부터 열어 둔 화면): 새로 고침 없이 딱지 1 · 초대 탭 · 수락 / 이슬의 진행도는 어디에도 없어요
  await expect(c.page.getByTestId("sys-badge")).toHaveText("1");
  await goQuest(c.page);
  await expect(pane(c.page).getByTestId("quest-list")).toHaveCount(0);
  await pane(c.page).getByTestId("quest-tab-inv").click();
  await expect(pane(c.page).getByTestId("quest-inv")).toContainText("쉼터 둘러보기");
  await shot(c.page, "03-invite");
  await pane(c.page).getByTestId("quest-inv-yes").click();
  await expect(c.page.getByTestId("sys-badge")).toHaveCount(0);
  const got = await questOf(pane(c.page), "쉼터 둘러보기");
  // 초대받아 온 퀘스트는 다시 초대할 수 없어요 · 포기는 한 번 더 물어요
  await expect(got.getByTestId("quest-invite")).toHaveCount(0);
  await got.getByTestId("quest-quit").click();
  await got.getByTestId("quest-quit-go").click();
  await expect(pane(c.page).getByTestId("quest")).toHaveCount(0);
  // 포기 줄은 새벽에게만
  await expect(log(c.page)).toContainText("포기");
  await expect(log(m.page)).not.toContainText("포기");
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("떠돌이 의사: 퀘스트 탭이 바로 열림 · 붕대 배달(잠금 글 → 완료 → 호감도) · 교육 탭(단골이 되면 열려요)", async ({ browser }) => {
  const m = await person(browser, M2);
  await open(m.page);
  await pressChip(m.page, "떠돌이 의사");
  const b = box(m.page);
  await expect(b.getByTestId("mpc-tab-quest")).toHaveAttribute("aria-pressed", "true");
  const q = await questOf(b, "붕대 배달");
  await q.getByTestId("quest-take").click();
  await expect(q.getByTestId("quest-goal")).toContainText("/2");
  await shot(m.page, "04-mpc-quest");
  // 교육 탭 — 단골부터인 것은 까닭이 보이고 못 눌러요
  await b.getByTestId("mpc-tab-edu").click();
  const edu = (name: string) => b.getByTestId("mpc-edu").locator("li").filter({ hasText: name });
  await expect(edu("응급 처치 요령").getByTestId("edu-go")).toBeDisabled();
  await expect(edu("응급 처치 요령").getByTestId("edu-why")).not.toBeEmpty();
  await edu("체력 단련").getByTestId("edu-go").click();
  await expect(log(m.page)).toContainText("이슬이 떠돌이 의사에게 교육을 받았어요");
  await expect(edu("체력 단련")).toContainText("1");
  await shot(m.page, "05-mpc-edu");
  await m.page.keyboard.press("Escape");
  // 붕대를 상인 할머니에게서 사요 → 가방에 잠금 글
  await pressChip(m.page, "상인 할머니");
  const row = b.getByTestId("mpc-buy").locator("li").filter({ hasText: "깨끗한 붕대" });
  await row.getByTestId("mpc-buy-open").click();
  await row.getByRole("button", { name: "하나 늘리기" }).click();
  await row.getByTestId("mpc-buy-go").click();
  await expect(m.page.getByTestId("toast")).toContainText("샀어요");
  await m.page.keyboard.press("Escape");
  const slot = m.page.getByTestId("bag").getByRole("button", { name: /깨끗한 붕대/ });
  for (let i = 0; i < 5 && !(await slot.count()); i++) await m.page.getByTestId("bag-next").click();
  await slot.first().click();
  await expect(m.page.getByTestId("quest-lock")).toContainText("붕대 배달");
  await expect(m.page.getByTestId("item-go")).toBeEnabled();
  await shot(m.page, "06-lock");
  // 의사에게 돌아가 완료 — 보상 호감도 줄은 이슬에게만
  await log(m.page).getByTestId("mpc-open").filter({ hasText: /./ }).first().click();
  if (!(await b.getByTestId("mpc-tab-quest").count())) {
    await m.page.keyboard.press("Escape");
    await pressChip(m.page, "떠돌이 의사");
  }
  await b.getByTestId("mpc-tab-quest").click();
  const again = await questOf(b, "붕대 배달");
  await again.getByTestId("quest-done").click();
  await expect(log(m.page)).toContainText("떠돌이 의사 호감도 +20");
  await b.getByTestId("mpc-tab-edu").click();
  await expect(edu("응급 처치 요령").getByTestId("edu-why")).not.toContainText("단골");
  await m.page.keyboard.press("Escape");
  const c = await person(browser, CO);
  await open(c.page);
  await expect(log(c.page).getByTestId("quest-card").last()).toContainText("붕대 배달");
  await expect(log(c.page)).not.toContainText("호감도");
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("같이 하는 퀘스트: 따로 받은 뒤 초대 → 한 명이 장부를 주우면 둘 다 채워지고 · 한 명이 완료하면 둘 다 보상", async ({ browser }) => {
  const m = await person(browser, M2);
  const c = await person(browser, CO, phone);
  await open(c.page);
  await open(m.page);
  await pressChip(m.page, "할머니의 부탁을 듣는다");
  await expect(log(m.page).getByTestId("quest-card").last()).toContainText("할머니의 장부");
  await pressChip(c.page, "할머니의 부탁을 듣는다");
  await expect(log(c.page).getByTestId("quest-card").last()).toContainText("새벽");
  await goQuest(m.page);
  const mine = await questOf(pane(m.page), "할머니의 장부");
  await expect(mine.getByTestId("quest-mates")).toHaveCount(0);
  await mine.getByTestId("quest-mate").filter({ hasText: "새벽" }).click();
  await mine.getByTestId("quest-invite").click();
  await expect(c.page.getByTestId("sys-badge")).toHaveText("1");
  await goQuest(c.page);
  await pane(c.page).getByTestId("quest-tab-inv").click();
  await expect(pane(c.page).getByTestId("quest-inv")).toContainText("한 명이 완료하면 모두 보상");
  await shot(c.page, "10-team-invite-phone");
  await pane(c.page).getByTestId("quest-inv-yes").click();
  // 이슬의 화면(열어 둔 채)에도 같이 하는 사람이 떠요 · 새벽은 더 초대할 사람이 아니에요
  await expect(mine.getByTestId("quest-mates")).toHaveText("새벽");
  await expect(mine.getByTestId("quest-mate")).toHaveCount(0);
  await expect(mine.getByTestId("quest-goal")).toContainText("0/1");
  // 새벽이 장부를 주우면 이슬의 창에서도 채워져요
  await c.page.locator('[data-testid="play-tab-talk"]:visible').click();
  await pressChip(c.page, "낡은 장부를 줍는다");
  await expect(mine.getByTestId("quest-goal")).toContainText("1/1");
  await shot(m.page, "11-team-pane");
  await mine.getByTestId("quest-done").click();
  const card = (p: Page) => log(p).getByTestId("quest-card").last();
  for (const p of [m.page, c.page]) {
    await expect(card(p)).toContainText("이슬");
    await expect(card(p)).toContainText("새벽");
    await expect(card(p)).toContainText("에너지 바");
  }
  await shot(c.page, "12-team-done-phone");
  await goQuest(c.page);
  await pane(c.page).getByTestId("quest-tab-done").click();
  await expect(pane(c.page)).toContainText("할머니의 장부");
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("테마 넷: 게시판 창 · 퀘스트창 · 교육 탭이 PC와 폰에서 안 넘쳐요 · 폰 탭 넷", async ({ browser }) => {
  test.setTimeout(300_000);
  const [g, a, p2] = [await person(browser, GM), await person(browser, M2), await person(browser, M2, phone)];
  await open(g.page);
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [p2.page, "phone"]] as const) {
      const over = (sel: string) => p.evaluate((s) => [...document.querySelectorAll<HTMLElement>(`${s} *`)].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent?.slice(0, 30)), sel);
      const at = `${style} ${where}`;
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await log(p).getByTestId("board-open").last().click();
      await expect(boardBox(p).getByTestId("quest-list")).toBeVisible();
      await shot(p, `07-${style}-${where}-board`);
      expect(await over('[data-testid="board-box"]'), `${at} 게시판`).toEqual([]);
      await p.keyboard.press("Escape");
      await pressChip(p, "의사에게 배운다");
      await expect(box(p).getByTestId("mpc-edu")).toBeVisible();
      await shot(p, `08-${style}-${where}-edu`);
      expect(await over('[data-testid="mpc-box"]'), `${at} 교육`).toEqual([]);
      await p.keyboard.press("Escape");
      expect(await over('[data-testid="quest-card"]'), `${at} 카드`).toEqual([]);
      await goQuest(p);
      await questOf(pane(p), "쉼터 둘러보기");
      await shot(p, `09-${style}-${where}-pane`);
      expect(await over('[data-testid="quest-pane"]'), `${at} 퀘스트창`).toEqual([]);
      expect(await fits(p), at).toBe(true);
    }
  }
  for (const p of [g, a, p2]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});
