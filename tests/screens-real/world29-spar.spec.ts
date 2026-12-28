import { expect, test, type Locator, type Page } from "@playwright/test";
import { findInBag, person } from "./helpers";

/**
 * 세계형 W8-③-나 화면 시험(진짜 서버 + 흉내 실시간 서버) — 대련 신청(거절 · 취소 · 걸기) · 수락 창 · 대련 카드와 행동 줄 · 항복 · 가방의 잠김 ·
 * 구경하는 사람 · GM의 일시정지와 강제로 끝내기 · 세계 설정 › 대련 · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

const OWNER = "pinecone";
const GM = "chestnut";
const M2 = "ginkgo";
const CO = "acorn";
const phone = { width: 390, height: 844 };
const LOOKS = [["modern", "light"], ["sf", "teal"], ["gothic", "wine"], ["retro", "beige"]] as const;
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS}/w29-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-spa-${String(++n).padStart(16, "0")}`] : args;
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
/** 누르는 자리 44px보다 작은 단추 */
const small = (box: Locator) => box.evaluate((el) => [...el.querySelectorAll("button")].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.textContent));
const quiet = (page: Page) => page.route(/youtube(-nocookie)?\.com|ytimg\.com/, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
const open = async (page: Page, room = hall) => {
  await quiet(page);
  await page.goto(`/b/${board}/${world}/play?r=${room}`);
  await expect(page.getByTestId("play")).toBeVisible();
  await expect(page.getByTestId("typing")).toBeAttached();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
};
const log = (page: Page) => page.getByTestId("log");
const act = (page: Page) => page.getByTestId("battle-bar");
const ask = (page: Page) => log(page).getByTestId("spar-card").last();
const card = (page: Page) => log(page).getByTestId("battle-card").last();
const status = async (page: Page) => {
  const t = page.getByTestId("play-tab-status");
  if (await t.isVisible()) await t.click();
};
const pop = async (page: Page) => {
  await page.getByTestId("more").click();
  await page.getByTestId("spar-open").click();
  const box = page.getByTestId("spar-box");
  await expect(box).toBeVisible();
  await expect(box.getByTestId("spar-coin").or(box.getByTestId("spar-dare-off"))).toBeVisible();
  return box;
};
const more = (box: Locator, what: string, times = 1) => (async () => { for (let i = 0; i < times; i++) await box.getByTestId(what).getByRole("button").last().click(); })();
const clean = (...l: { w: { errors: string[]; csp: string[] } }[]) => { for (const x of l) expect([...x.w.errors, ...x.w.csp]).toEqual([]); };

test("준비: 세계 · 세 캐릭터 · 방 · 연습 물건", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("겨루기 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "모래톱", one: "바람 부는 모래톱의 훈련장" }])).id;
  const d = await door<{ approve: string; spec: string; per_char: number }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" }, per_char: { from: d.per_char, to: 2 } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  await door(c.page, "w_char_make", [world, null, char("노을")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "모래 마당", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"], id["노을"]] }])).id;
  await door(g.page, "w_lab", [hall, "give", null]);
  await door(g.page, "w_lab", [hall, "places", null]);
  await door(g.page, "w_lab", [hall, "blocks", null]);
  const pv = await door<{ list: { id: string; name: string }[]; room: { place: string | null } }>(g.page, "w_places", [world, hall], false);
  await door(g.page, "w_move", [hall, pv.list.find((p) => p.name === "쉼터")!.id, pv.room.place, "gm"]);
});

test("신청 창 · 거절 · 신청 취소 · 걸면 가방에서 잠김(PC · 폰)", async ({ browser }) => {
  const [m, c, o, g] = [await person(browser, M2), await person(browser, CO, phone), await person(browser, OWNER), await person(browser, GM)];
  for (const p of [m, c, o, g]) await open(p.page);
  // GM 모드 · 구경하는 사람의 메뉴에는 없어요
  await g.page.getByTestId("more").click();
  await expect(g.page.getByTestId("spar-open")).toHaveCount(0);
  let box = await pop(m.page);
  await expect(box.getByTestId("spar-to").locator("option")).toHaveText(["새벽", "노을"]);
  await expect(box.getByTestId("spar-hp-note")).toContainText("둘 다 100에서 시작");
  await expect(box.getByTestId("spar-max").getByRole("textbox").or(box.getByTestId("spar-max").getByRole("spinbutton"))).toHaveValue("3");
  await box.getByTestId("spar-memo").fill("지는 쪽이 설거지");
  await shot(m.page, "01-ask-pc");
  await box.getByTestId("spar-go").click();
  await expect(box).toBeHidden();
  await expect(ask(c.page)).toContainText("[대련 신청] 이슬 → 새벽");
  await expect(ask(c.page)).toContainText("지는 쪽이 설거지");
  await expect(ask(c.page).getByTestId("spar-tag")).toHaveText("수락 대기");
  await shot(c.page, "02-got-phone");
  expect(await fits(c.page)).toBe(true);
  expect(await small(ask(c.page))).toEqual([]);
  // 구경하는 사람 · GM · 신청한 사람에게는 [수락]이 없어요
  for (const p of [m, o, g]) await expect(ask(p.page).getByTestId("spar-yes")).toHaveCount(0);
  for (const p of [o, g]) await expect(ask(p.page).getByTestId("spar-drop")).toHaveCount(0);
  await ask(c.page).getByTestId("spar-no").click();
  await expect(ask(m.page).getByTestId("spar-tag")).toHaveText("거절");
  // 걸고 신청 → 가방에서 잠김 → 취소하면 풀려요
  box = await pop(m.page);
  await box.getByTestId("spar-item").getByRole("combobox").fill("붕");
  await box.getByTestId("spar-item").getByRole("option", { name: /^붕대/ }).first().click();
  await more(box, "spar-coin", 2);
  await shot(m.page, "03-bet-pc");
  await box.getByTestId("spar-go").click();
  await expect(ask(m.page).getByTestId("spar-rows")).toContainText("붕대");
  await expect(ask(m.page).getByTestId("spar-rows")).toContainText("10");
  await expect(ask(o.page).getByTestId("spar-rows")).toContainText("수락할 때 선택");
  await status(m.page);
  await expect(m.page.getByTestId("money-dare")).toContainText("대련에 건 돈 10");
  const cell = m.page.getByTestId("bag").getByRole("button", { name: /붕대/ }).first();
  await findInBag(m.page, cell);
  await cell.click();
  await expect(m.page.getByTestId("held")).toContainText("1개는 대련에 건 것 — 잠김");
  await expect(m.page.getByTestId("held-cancel")).toHaveCount(0);
  await shot(m.page, "04-lock-pc");
  await ask(m.page).getByTestId("spar-drop").click();
  await expect(ask(c.page).getByTestId("spar-tag")).toHaveText("신청 취소");
  await expect(m.page.getByTestId("money-dare")).toHaveCount(0);
  clean(m, c, o, g);
});

test("대련: 수락 창에서 걸기 · 두 사람이 내면 바로 결과 · 구경 · GM 일시정지 · 항복 · 건 것은 이긴 쪽에(PC · 폰)", async ({ browser }) => {
  test.setTimeout(240_000);
  const [m, c, o, g] = [await person(browser, M2), await person(browser, CO, phone), await person(browser, OWNER), await person(browser, GM)];
  for (const p of [m, c, o, g]) await open(p.page);
  const box = await pop(m.page);
  await more(box, "spar-coin", 1);
  await box.getByTestId("spar-go").click();
  await ask(c.page).getByTestId("spar-yes").click();
  const take = c.page.getByTestId("spar-take");
  await expect(take.getByTestId("spar-coin")).toBeVisible();
  await more(take, "spar-coin", 3);
  await shot(c.page, "05-take-phone");
  expect(await fits(c.page)).toBe(true);
  expect(await small(take)).toEqual([]);
  await take.getByTestId("spar-take-go").click();
  for (const p of [m, c, o, g]) await expect(card(p.page)).toContainText("[대련] 이슬 vs 새벽 · 1 / 3턴");
  await expect(card(o.page).getByTestId("spar-bets")).toContainText("이슬 — 5");
  await expect(card(o.page).getByTestId("spar-bets")).toContainText("새벽 — 15");
  // 진짜 체력이 아니라 가상 체력 · 적 칸은 없어요
  await expect(card(o.page).getByTestId(`spar-dealt-${id["이슬"]}`)).toHaveText("준 피해 0");
  await expect(card(o.page).locator('[data-testid^="battle-foe-"]')).toHaveCount(0);
  for (const p of [o, g]) await expect(act(p.page)).toHaveCount(0);
  await expect(act(m.page).getByTestId("battle-tab-flee")).toHaveCount(0);
  await expect(act(m.page).getByTestId("battle-tab-item")).toHaveCount(0);
  await expect(act(m.page).getByTestId("spar-virt-note")).toBeVisible();
  await shot(m.page, "06-round-pc");
  await shot(c.page, "06-round-phone");
  expect(await fits(c.page)).toBe(true);
  expect(await small(act(c.page))).toEqual([]);
  // GM: 일시정지 · 재개
  await g.page.getByTestId("battle-pause").click();
  await expect(log(m.page)).toContainText("[대련 일시정지] 1턴");
  await expect(act(m.page)).toContainText("일시정지");
  await g.page.getByTestId("battle-pause").click();
  await expect(log(m.page)).toContainText("[대련 재개]");
  // 낸 행동은 나에게만
  await act(m.page).getByTestId("battle-send").click();
  await expect(act(m.page).getByTestId("battle-sent")).toContainText("상대 새벽");
  await expect(card(c.page).getByTestId(`battle-ally-${id["이슬"]}`)).toContainText("선택 완료");
  for (const p of [c, o, g]) expect(p.w.bodies.join("")).not.toContain('"act":{"t":"hit"');
  await act(c.page).getByTestId("battle-send").click();
  await expect(card(o.page)).toContainText("2 / 3턴");
  await expect(card(o.page).getByTestId("battle-prev")).toContainText("이슬 → 새벽");
  await expect(card(o.page).getByTestId("battle-prev")).toContainText("새벽 → 이슬");
  await shot(o.page, "07-second-pc");
  // 항복 — 한 사람만 내도 그 자리에서 끝나나는 두 사람이 다 냈을 때(또는 시간이 끝났을 때)
  await act(c.page).getByTestId("battle-tab-yield").click();
  await expect(act(c.page).getByTestId("spar-yield-say")).toContainText("상대 승리");
  await shot(c.page, "08-yield-phone");
  await act(c.page).getByTestId("battle-send").click();
  if (await act(m.page).getByTestId("battle-send").isVisible().catch(() => false)) await act(m.page).getByTestId("battle-send").click();
  await expect(card(o.page).getByTestId("battle-tag")).toContainText("이슬 승리");
  await expect(card(m.page)).toContainText("걸린 것 획득");
  await expect(ask(o.page).getByTestId("spar-tag")).toHaveText("종료 · 이슬 승리");
  await shot(m.page, "09-end-pc");
  await shot(c.page, "09-end-phone");
  expect(await fits(c.page)).toBe(true);
  await expect(m.page.getByTestId("money-dare")).toHaveCount(0);
  // 진짜 체력은 그대로
  const p = await door<{ room: { chars: { id: string; bars?: { k: string; v: number }[] }[] } | null }>(o.page, "w_play", [world], false);
  expect(JSON.stringify(p)).not.toContain('"dareC"');
  clean(m, c, o, g);
});

test("실제 상태 · 턴 없음 · GM이 강제로 끝내면 결과 없이", async ({ browser }) => {
  const [m, c, g] = [await person(browser, M2), await person(browser, CO, phone), await person(browser, GM)];
  for (const p of [m, c, g]) await open(p.page);
  const box = await pop(m.page);
  await box.getByTestId("spar-to").selectOption({ label: "노을" });
  await box.getByTestId("spar-hp").getByRole("button", { name: "실제 상태" }).click();
  await expect(box.getByTestId("spar-hp-note")).toContainText("기절 (체력 1)");
  await box.getByTestId("spar-turn").getByRole("button", { name: "턴 없음" }).click();
  await expect(box.getByTestId("spar-max")).toHaveCount(0);
  await more(box, "spar-coin", 1);
  await box.getByTestId("spar-go").click();
  await ask(c.page).getByTestId("spar-yes").click();
  await c.page.getByTestId("spar-take-go").click();
  await expect(card(m.page)).toContainText("[대련] 이슬 vs 노을 · 1턴");
  await expect(card(m.page).getByTestId("spar-sub")).toContainText("실제 상태");
  // 실제 상태에서는 아이템 · 회복 탭도
  await expect(act(m.page).getByTestId("battle-tab-item")).toBeVisible();
  await act(m.page).getByTestId("battle-tab-item").click();
  await shot(m.page, "10-real-pc");
  await door(g.page, "w_run_end", [hall]);
  await expect(card(m.page).getByTestId("battle-tag")).toHaveText("중단");
  await expect(ask(m.page).getByTestId("spar-tag")).toHaveText("중단");
  await expect(m.page.getByTestId("money-dare")).toHaveCount(0);
  await shot(m.page, "11-void-pc");
  clean(m, c, g);
});

test("세계 설정 › 대련 · 막은 것은 신청 창에도(실제 상태 · 걸기) · 대련을 끄면 메뉴에 없음", async ({ browser }) => {
  const [g, m, c] = [await person(browser, GM), await person(browser, M2), await person(browser, CO, phone)];
  await g.page.goto(`/b/${board}/${world}/edit?sec=sys&sub=spar`);
  const sec = g.page;
  await expect(sec.getByTestId("set-spar-real")).toBeVisible();
  await shot(g.page, "12-set-pc");
  await sec.getByTestId("set-spar-real").click();
  await sec.getByTestId("set-spar-dare").click();
  await sec.getByTestId("set-spar-day").getByRole("button").last().click();
  await g.page.getByTestId("world-save").click();
  await expect(g.page.getByTestId("world-save")).toBeDisabled();
  await open(m.page);
  await open(c.page);
  const box = await pop(m.page);
  await expect(box.getByTestId("spar-hp").getByRole("button", { name: "실제 상태" })).toBeDisabled();
  await expect(box.getByTestId("spar-dare-off")).toHaveText("걸기를 막은 세계");
  await expect(box.getByTestId("spar-cost")).toHaveText("하루 1번까지");
  await shot(m.page, "13-closed-pc");
  await box.getByTestId("spar-go").click();
  // 걸기를 막은 세계면 창 없이 바로 시작
  await ask(c.page).getByTestId("spar-yes").click();
  await expect(card(m.page)).toContainText("1 / 3턴");
  await door(g.page, "w_run_end", [hall]);
  // 하루 1번을 썼어요
  const b2 = await pop(m.page);
  await b2.getByTestId("spar-go").click();
  await expect(m.page.getByTestId("toast").last()).toContainText("오늘");
  await shot(m.page, "14-day-pc");
  await g.page.goto(`/b/${board}/${world}/edit?sec=sys`);
  const d = (await door<{ gm_side: { sys: Record<string, boolean> } }>(g.page, "w_get", [world], false)).gm_side;
  await door(g.page, "w_save", [world, { sys: { from: d.sys, to: { ...d.sys, spar: false } } }]);
  await open(m.page);
  await m.page.getByTestId("more").click();
  await expect(m.page.getByTestId("spar-open")).toHaveCount(0);
  await door(g.page, "w_save", [world, { sys: { from: { ...d.sys, spar: false }, to: d.sys } }]);
  const x = (await door<{ gm_side: { sparSet: Record<string, unknown> } }>(g.page, "w_get", [world], false)).gm_side;
  await door(g.page, "w_save", [world, { sparSet: { from: x.sparSet, to: { ...x.sparSet, real: true, dare: true, day: 0 } } }]);
  clean(g, m, c);
});

test("테마 넷에서 신청 창 · 신청 카드 · 대련 카드 · 행동 줄(PC · 폰)", async ({ browser }) => {
  test.setTimeout(420_000);
  const [g, m, c] = [await person(browser, GM), await person(browser, M2), await person(browser, CO, phone)];
  await g.page.goto("/");
  for (const [style, pal] of LOOKS) {
    const d = await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false);
    await door(g.page, "w_save", [world, { style: { from: d.design.style, to: style }, pal: { from: d.design.pal, to: pal } }]);
    await open(m.page);
    await open(c.page);
    for (const [p, where] of [[c.page, "phone"], [m.page, "pc"]] as const) {
      const box = await pop(p);
      await shot(p, `15-${style}-${where}-box`);
      expect(await small(box), `${style} ${where} 신청 창`).toEqual([]);
      expect(await fits(p), `${style} ${where} 신청 창`).toBe(true);
      if (where === "phone") await box.getByRole("button", { name: "그만두기" }).click();
      else {
        await more(box, "spar-coin", 1);
        await box.getByTestId("spar-memo").fill("모래톱 한 바퀴 내기");
        await box.getByTestId("spar-go").click();
      }
    }
    await expect(ask(c.page).getByTestId("spar-yes")).toBeVisible();
    for (const [p, where] of [[m.page, "pc"], [c.page, "phone"]] as const) await shot(p, `16-${style}-${where}-ask`);
    expect(await small(ask(c.page)), `${style} 신청 카드`).toEqual([]);
    expect(await small(ask(m.page)), `${style} 신청 카드`).toEqual([]);
    await ask(c.page).getByTestId("spar-yes").click();
    await expect(c.page.getByTestId("spar-take").getByTestId("spar-coin")).toBeVisible();
    await shot(c.page, `17-${style}-phone-take`);
    await c.page.getByTestId("spar-take-go").click();
    await expect(act(c.page)).toBeVisible();
    await act(c.page).getByTestId("battle-send").click();
    await act(m.page).getByTestId("battle-send").click();
    await expect(card(m.page)).toContainText("2 / 3턴");
    for (const [p, where] of [[m.page, "pc"], [c.page, "phone"]] as const) {
      await act(p).getByTestId("battle-tab-yield").click();
      await shot(p, `18-${style}-${where}-round`);
      expect(await small(act(p)), `${style} ${where} 행동 줄`).toEqual([]);
      expect(await fits(p), `${style} ${where} 행동 줄`).toBe(true);
    }
    await door(g.page, "w_run_end", [hall]);
  }
  clean(g, m, c);
});
