import { expect, test, type Locator, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 세계형 W8-③-가 화면 시험(진짜 서버 + 흉내 실시간 서버) — 페어 신청 · 수락 · 거절 · 취소 · 해제(다른 사람에게는 신청이 안 보임) · 페어 칸 · 회복 "페어만" ·
 * 전투의 협동 스킬(고르기 · 상대에게만 "함께 쓰기 대기" · 발동 · 불발 · 세 명) · 세계 설정 › 페어 · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w28-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-pai-${String(++n).padStart(16, "0")}`] : args;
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
const chipOf = async (page: Page, name: string) => {
  const inBar = page.getByTestId("entry-bar").locator('[data-testid="entry-chip"]:visible').filter({ hasText: name });
  if (await inBar.count()) return inBar.first();
  await page.getByTestId("entry-all").click();
  return page.getByTestId("entry-list").getByTestId("entry-chip").filter({ hasText: name }).first();
};
const pressChip = async (page: Page, name: string) => (await chipOf(page, name)).click();
const act = (page: Page) => page.getByTestId("battle-bar");
/** 폰에서는 상태 탭으로 */
const status = async (page: Page) => {
  const t = page.getByTestId("play-tab-status");
  if (await t.isVisible()) await t.click();
};
const row = (page: Page, name: string) => page.getByTestId("members").getByTestId("member").filter({ has: page.locator("b", { hasText: name }) });
/** 프로필 창 — 페어 신청 · 신청 취소 · 해제는 여기서(확정 2026-12-28) */
const pop = async (page: Page, name: string) => {
  await row(page, name).getByRole("button", { name: `${name}`, exact: false }).first().click();
  await expect(page.getByTestId("char-pop")).toBeVisible();
  return page.getByTestId("char-pop");
};
const shut = async (page: Page) => {
  await page.getByTestId("char-pop").getByRole("button", { name: "닫기", exact: true }).last().click();
  await expect(page.getByTestId("char-pop")).toBeHidden();
};
const clean = (...l: { w: { errors: string[]; csp: string[] } }[]) => { for (const x of l) expect([...x.w.errors, ...x.w.csp]).toEqual([]); };
/** 이슬 · 새벽(M2) · 노을(CO) — 유대를 정해 둬요: 효과 진입으로 다 같이 오르게 */
const bondUp = async (page: Page, times: number) => { for (let i = 0; i < times; i++) { await pressChip(page, "모닥불 앞에서 이야기한다"); await page.waitForTimeout(500); } };

test("준비: 세계 · 세 캐릭터 · 방 · 연습실", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("짝꿍 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "등대섬", one: "안개 낀 섬의 등대" }])).id;
  const d = await door<{ approve: string; spec: string; per_char: number }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" }, per_char: { from: d.per_char, to: 2 } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  await door(c.page, "w_char_make", [world, null, char("노을")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "등대 아래", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"], id["노을"]] }])).id;
  await door(g.page, "w_lab", [hall, "places", null]);
  await door(g.page, "w_lab", [hall, "blocks", null]);
  const pv = await door<{ list: { id: string; name: string }[]; room: { place: string | null } }>(g.page, "w_places", [world, hall], false);
  await door(g.page, "w_move", [hall, pv.list.find((p) => p.name === "쉼터")!.id, pv.room.place, "gm"]);
});

test("페어: 신청 · 취소 · 해제는 프로필 창 · 수락 · 거절은 멤버 목록 · 신청은 두 사람에게만 · 맺으면 모두에게 · 해제는 한 번 물어요(PC · 폰)", async ({ browser }) => {
  const [m, c, o, g] = [await person(browser, M2), await person(browser, CO, phone), await person(browser, OWNER), await person(browser, GM)];
  await open(m.page);
  await open(c.page);
  await open(o.page);
  await open(g.page);
  await status(c.page);
  await expect(m.page.getByTestId("pair-head")).toContainText("이슬의 페어 0 / 2");
  // 멤버 목록에는 신청 단추가 없어요 · 구경꾼과 GM 모드는 프로필 창에도 없어요
  for (const p of [m.page, c.page, o.page, g.page]) await expect(p.getByTestId("pair-ask")).toHaveCount(0);
  for (const p of [o.page, g.page]) {
    await expect((await pop(p, "새벽")).getByTestId("pair-pop")).toHaveCount(0);
    await shut(p);
  }
  // 내 프로필에는 없어요
  await expect((await pop(m.page, "이슬")).getByTestId("pair-pop")).toHaveCount(0);
  await shut(m.page);
  let w = await pop(m.page, "새벽");
  await shot(m.page, "01-pop-pc");
  await w.getByTestId("pair-ask").click();
  await expect(w.getByTestId("pair-pop")).toContainText("페어 신청 보냄");
  await expect(w.getByTestId("pair-cancel")).toBeVisible();
  await shut(m.page);
  await expect(row(m.page, "새벽")).toContainText("페어 신청 보냄");
  await expect(m.page.getByTestId("pair-head")).toContainText("보낸 신청 1");
  // 받은 사람의 화면에 바로 — 그 사람에게만 · 수락 · 거절은 멤버 목록에
  await expect(row(c.page, "이슬")).toContainText("페어 신청 도착");
  await shot(c.page, "01-got-phone");
  expect(await fits(c.page)).toBe(true);
  for (const p of [o, g]) expect(p.w.bodies.join("")).not.toContain(`"from":"${id["이슬"]}"`);
  await row(c.page, "이슬").getByTestId("pair-no").click();
  w = await pop(m.page, "새벽");
  await w.getByTestId("pair-ask").click();
  await w.getByTestId("pair-cancel").click();
  await expect(w.getByTestId("pair-ask")).toBeEnabled();
  await expect(row(c.page, "이슬").getByTestId("pair-yes")).toHaveCount(0);
  await w.getByTestId("pair-ask").click();
  await row(c.page, "이슬").getByTestId("pair-yes").click();
  // 창을 열어 둔 채로도 바로 바뀌어요
  await expect(w.getByTestId("pair-end")).toHaveText("페어 해제");
  await shut(m.page);
  // 맺은 페어는 모두가 봐요
  for (const p of [m.page, o.page, g.page]) await expect(row(p, "새벽")).toContainText("이슬의 페어");
  await expect(m.page.getByTestId("pair-head")).toContainText("이슬의 페어 1 / 2");
  // 내 캐릭터끼리는 누르면 바로(폰)
  w = await pop(c.page, "노을");
  await w.getByTestId("pair-ask").click();
  await expect(w.getByTestId("pair-end")).toBeVisible();
  await shot(c.page, "02-pop-phone");
  expect(await fits(c.page)).toBe(true);
  expect(await small(w.getByTestId("pair-pop"))).toEqual([]);
  // 해제 — 한 번 물어요
  await w.getByTestId("pair-end").click();
  await shot(c.page, "03-end-ask");
  await expect(c.page.getByTestId("pair-end-box")).toContainText("새벽과 노을의 페어 해제");
  await c.page.keyboard.press("Escape");
  await expect(w.getByTestId("pair-end")).toBeVisible();
  await shut(c.page);
  await expect(c.page.getByTestId("pair-head")).toContainText("새벽의 페어 2 / 2");
  await expect(c.page.getByTestId("pair-head")).toContainText("페어 칸 가득 참");
  await shot(m.page, "02-pair-pc");
  w = await pop(c.page, "노을");
  await w.getByTestId("pair-end").click();
  await c.page.getByTestId("pair-end-yes").click();
  await expect(w.getByRole("button", { name: /페어 맺기/ })).toBeEnabled();
  await shut(c.page);
  // 유대창 — 페어 표시
  await m.page.locator('[data-testid="play-ltab-sys"]:visible, [data-testid="play-tab-sys"]:visible').first().click();
  await m.page.getByTestId("sys-go-bond").filter({ visible: true }).click();
  const pane = m.page.getByTestId("bond-pane").filter({ visible: true });
  await pane.getByTestId("bond-tab-bond").click();
  await pane.getByTestId("bond-name").selectOption({ label: "새벽" });
  await expect(pane.getByTestId("bond-pair")).toHaveText("페어");
  await shot(m.page, "04-bond");
  clean(m, c, o, g);
});

test("회복 \"페어만\": 나 자신도 못 고르고 페어만 나와요", async ({ browser }) => {
  const [g, m] = [await person(browser, GM), await person(browser, M2)];
  await g.page.goto(`/b/${board}/${world}/edit?sec=sys&sub=heal`);
  await g.page.getByTestId("set-heal-who").getByRole("button", { name: "페어만" }).click();
  await shot(g.page, "05-set-heal");
  await g.page.getByTestId("world-save").click();
  await expect(g.page.getByTestId("world-save")).toBeDisabled();
  await open(m.page);
  await m.page.getByTestId("more").click();
  await m.page.getByTestId("heal-open").click();
  const who = m.page.getByTestId("heal-who");
  await expect(who.getByRole("button")).toHaveText(["새벽"]);
  await shot(m.page, "06-heal");
  clean(g, m);
});

test("협동 스킬: 고르면 상대에게만 대기가 보이고 · [함께 쓰기]로 발동 · 불발 · 세 명(PC · 폰)", async ({ browser }) => {
  test.setTimeout(300_000);
  const [g, m, c] = [await person(browser, GM), await person(browser, M2), await person(browser, CO, phone)];
  await g.page.goto("/");
  await open(m.page);
  await open(c.page);
  await bondUp(m.page, 5);
  await expect(log(m.page)).toContainText('협동 스킬 "겹친 숨" 해금');
  // "페어끼리만"인 세계 — 이슬과 새벽만 두 명짜리를 쓸 수 있어요
  await pressChip(m.page, "전투 · 좀비 둘");
  await act(m.page).getByTestId("battle-tab-skill").click();
  await act(m.page).getByTestId("battle-coop").getByRole("button", { name: /^겹친 숨/ }).click();
  await expect(act(m.page).getByTestId("battle-coop-with")).toContainText("새벽");
  await shot(m.page, "07-coop-pick");
  await act(m.page).getByTestId("battle-send").click();
  await expect(act(m.page).getByTestId("battle-sent")).toContainText("협동 스킬 · 겹친 숨 · 새벽");
  const me = (p: Page, name: string) => act(p).getByTestId("battle-me").getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await me(c.page, "새벽");
  await expect(act(c.page).getByTestId("battle-call")).toContainText('이슬 — "겹친 숨" 함께 쓰기 대기');
  await shot(c.page, "08-call-phone");
  expect(await fits(c.page)).toBe(true);
  expect(await small(act(c.page))).toEqual([]);
  await me(c.page, "노을");
  await expect(act(c.page).getByTestId("battle-call")).toHaveCount(0);
  await me(c.page, "새벽");
  await act(c.page).getByTestId("battle-join").click();
  await expect(act(c.page).getByTestId("battle-sent")).toContainText("협동 스킬 · 겹친 숨 · 이슬");
  await me(c.page, "노을");
  await act(c.page).getByTestId("battle-send").click();
  await expect(log(m.page)).toContainText('이슬 · 새벽 — 협동 스킬 "겹친 숨" · ');
  await shot(m.page, "09-coop-done");
  // 전투가 아직이면 강제로 끝내고(좀비가 다 쓰러졌을 수도 있어요) 누구나 쓰는 세계로 바꿔서 세 명
  await door(g.page, "w_run_end", [hall]).catch(() => undefined);
  await door(g.page, "w_save", [world, { pairSet: { from: { n: 2, coop: "pair" }, to: { n: 2, coop: "all" } } }]);
  await open(m.page);
  await open(c.page);
  await pressChip(m.page, "전투 · 좀비 둘");
  await act(m.page).getByTestId("battle-tab-skill").click();
  await act(m.page).getByTestId("battle-coop").getByRole("button", { name: /^둥글게 모여/ }).click();
  await expect(act(m.page).getByTestId("battle-coop-with")).toContainText("새벽 · 노을");
  await act(m.page).getByTestId("battle-send").click();
  await me(c.page, "새벽");
  await act(c.page).getByTestId("battle-join").click();
  // 노을은 다른 것을 골라요 → 불발
  await me(c.page, "노을");
  await expect(act(c.page).getByTestId("battle-call")).toContainText('이슬 · 새벽 — "둥글게 모여" 함께 쓰기 대기');
  await act(c.page).getByTestId("battle-send").click();
  await expect(log(m.page)).toContainText('이슬 · 새벽 — 협동 스킬 "둥글게 모여" 불발 (노을 미선택)');
  await shot(c.page, "10-fizzle-phone");
  await door(g.page, "w_run_end", [hall]);
  clean(g, m, c);
});

test("세계 설정 › 페어 · 테마 넷에서 멤버 목록과 행동 줄(PC · 폰)", async ({ browser }) => {
  test.setTimeout(420_000);
  const [g, m, c] = [await person(browser, GM), await person(browser, M2), await person(browser, CO, phone)];
  await g.page.goto(`/b/${board}/${world}/edit?sec=sys&sub=pair`);
  await expect(g.page.getByTestId("set-pair-coop").getByRole("button", { name: "누구나" })).toHaveAttribute("aria-pressed", "true");
  await g.page.getByTestId("set-pair-n").getByRole("button").last().click();
  await expect(g.page.getByTestId("set-pair-n")).toContainText("명");
  await shot(g.page, "11-set-pair");
  await g.page.getByTestId("world-save").click();
  await expect(g.page.getByTestId("world-save")).toBeDisabled();
  for (const [style, pal] of LOOKS) {
    const d = await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false);
    await door(g.page, "w_save", [world, { style: { from: d.design.style, to: style }, pal: { from: d.design.pal, to: pal } }]);
    await open(m.page);
    await open(c.page);
    if (style === "modern") {
      await (await pop(m.page, "노을")).getByTestId("pair-ask").click();
      await expect(m.page.getByTestId("pair-cancel")).toBeVisible();
      await shut(m.page);
    }
    await status(c.page);
    for (const [p, where] of [[m.page, "pc"], [c.page, "phone"]] as const) {
      await p.getByTestId("members").scrollIntoViewIfNeeded();
      await expect(p.getByTestId("pair-head")).toContainText("/ 3");
      await shot(p, `12-${style}-${where}-members`);
      expect(await small(p.getByTestId("members")), `${style} ${where}`).toEqual([]);
      expect(await fits(p), `${style} ${where}`).toBe(true);
      const w = await pop(p, where === "pc" ? "노을" : "이슬");
      await expect(w.getByTestId("pair-pop")).toBeVisible();
      await shot(p, `12-${style}-${where}-pop`);
      expect(await small(w.getByTestId("pair-pop")), `${style} ${where} 프로필 창`).toEqual([]);
      expect(await fits(p), `${style} ${where} 프로필 창`).toBe(true);
      await shut(p);
    }
    await pressChip(m.page, "전투 · 좀비 둘");
    await act(m.page).getByTestId("battle-tab-skill").click();
    await act(m.page).getByTestId("battle-coop").getByRole("button", { name: /^등 맞대기/ }).click();
    await act(m.page).getByTestId("battle-coop-pick").getByRole("button", { name: "새벽" }).click();
    await act(m.page).getByTestId("battle-send").click();
    await open(c.page);
    await act(c.page).getByTestId("battle-me").getByRole("button", { name: /^새벽/ }).click();
    await expect(act(c.page).getByTestId("battle-call")).toBeVisible();
    await act(c.page).getByTestId("battle-tab-skill").click();
    await act(m.page).getByTestId("battle-again").click();
    await act(m.page).getByTestId("battle-tab-skill").click();
    await act(m.page).getByTestId("battle-coop").getByRole("button", { name: /^둥글게/ }).click();
    for (const [p, where] of [[m.page, "pc"], [c.page, "phone"]] as const) {
      await shot(p, `13-${style}-${where}-coop`);
      expect(await small(act(p)), `${style} ${where} 행동 줄`).toEqual([]);
      expect(await fits(p), `${style} ${where} 행동 줄`).toBe(true);
    }
    await door(g.page, "w_run_end", [hall]);
  }
  clean(g, m, c);
});
