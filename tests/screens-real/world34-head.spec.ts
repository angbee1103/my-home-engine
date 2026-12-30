import { expect, test, type Page } from "@playwright/test";
import { person, worldBoard } from "./helpers";

/**
 * 세계형 W9-③ 첫머리의 화면 시험(진짜 서버) — 세계의 마우스 커서(기본 / 이 세계 / 홈 그대로 · 커서가 둘 안 나옴 · 관리 화면 · 나갔다 돌아오기 · 끄기) /
 * 스킬 공개 · 비공개(남의 프로필에 탭이 없음 · 늘 붙어 있는 스킬의 이름). 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

const OWNER = "pinecone";
const GM = "chestnut";
const M2 = "ginkgo";
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS}/w34-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-head-${String(++n).padStart(15, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
let board = "";
let world = "";
let hall = "";
const id: Record<string, string> = {};
const go = async (page: Page, to: string) => {
  await page.route(/youtube(-nocookie)?\.com|ytimg\.com/, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
  await page.goto(to);
  await page.waitForLoadState("networkidle");
};
const play = async (page: Page) => {
  await go(page, `/b/${board}/${world}/play?r=${hall}`);
  await expect(page.getByTestId("play")).toBeVisible();
};
/** 마우스를 움직여 보고 — 그려지는 커서 층의 수 · 진짜 커서를 숨겼나 */
const cursor = async (page: Page): Promise<[number, boolean]> => {
  await page.mouse.move(300, 300);
  await page.mouse.move(340, 320, { steps: 4 });
  await page.waitForTimeout(150);
  return [await page.locator('[data-testid="cursor-shape"][data-on="1"]').count(), await page.evaluate(() => document.documentElement.hasAttribute("data-fx-cursor"))];
};
const setCur = async (g: Page, name: string) => {
  await go(g, `/b/${board}/${world}/edit?sec=design&sub=cur`);
  await g.getByTestId("set-cur").getByRole("button", { name, exact: true }).click();
  await g.getByTestId("world-save").click();
  await expect(g.getByTestId("toast")).toContainText("저장했어요");
};

test("준비: 홈의 커서를 어디서나로 · 세계 · 캐릭터 둘 · 스킬 둘", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  board = await worldBoard(o.page, "커서를 보는 세계");
  await go(o.page, "/admin/cursor");
  await o.page.getByTestId("cursor-shape-on").getByRole("button").first().click();
  await o.page.getByRole("button", { name: "색 · 크기" }).click();
  await o.page.getByTestId("cursor-scope").getByRole("button", { name: "어디서나" }).click();
  await o.page.waitForTimeout(1200);
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "등나무 정거장", one: "보라색 그늘 아래" }])).id;
  await door(g.page, "w_save", [world, { approve: { from: "need", to: "auto" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, { name: "이슬", pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } }]);
  await door(o.page, "w_char_make", [world, null, { name: "새벽", pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "휘파람", d: "멀리까지 들려요" } }]);
  for (const c of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[c.name] = c.id;
  hall = (await door<{ id: string }>(g.page, "w_room_make", [world, { name: "승강장", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "places", null]);
  const eff = [{ k: "stat", pick: "s1", tg: "me", parts: [{ sign: 1, kind: "num", v: 2 }], min: null, max: null, unit: "n", dur: "always", cond: "none" }];
  await door(g.page, "w_skill_set", [id["이슬"], null, { n: "단단한 매듭", eff, cnt: "inf", cntN: 1, cost: "none", costB: "", costI: "", costA: "", costN: 1, stack: 1, use: "any" }]);
});

test("홈 커서가 어디서나여도 처음 세계에는 기본 커서 · 나가면 홈 커서로 돌아와요", async ({ browser }) => {
  const m = await person(browser, M2);
  await go(m.page, `/b/${board}`);
  expect(await cursor(m.page), "게시판은 홈 커서").toEqual([1, true]);
  await play(m.page);
  expect(await cursor(m.page), "플레이 화면").toEqual([0, false]);
  await go(m.page, `/b/${board}/${world}/char?c=${id["이슬"]}`);
  expect(await cursor(m.page), "캐릭터 보기").toEqual([0, false]);
  await play(m.page);
  await m.page.getByRole("link", { name: "세계 소개" }).click();
  await expect(m.page.getByTestId("world-intro")).toBeVisible();
  expect(await cursor(m.page), "화면을 옮겨 나오면").toEqual([1, true]);
  const g = await person(browser, GM);
  for (const at of ["lists", "edit"]) {
    await go(g.page, `/b/${board}/${world}/${at}`);
    expect(await cursor(g.page), at).toEqual([0, false]);
  }
  for (const x of [m, g]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("세계 설정 › 디자인 › 커서: 이 세계 커서를 고르면 칸 넷과 미리보기 · 저장하면 플레이 화면에만 하나 · 관리 화면은 기본", async ({ browser }) => {
  const g = await person(browser, GM);
  await go(g.page, `/b/${board}/${world}/edit?sec=design&sub=cur`);
  await expect(g.page.getByTestId("set-cur-own")).toHaveCount(0);
  await g.page.getByTestId("set-cur").getByRole("button", { name: "이 세계 커서" }).click();
  const own = g.page.getByTestId("set-cur-own");
  await expect(own.getByTestId("cursor-shape-pick")).toBeVisible();
  await own.getByRole("button", { name: "누를 때", exact: true }).first().click();
  await own.getByTestId("cursor-click-on").getByRole("button").first().click();
  await own.getByRole("button", { name: "색 · 크기" }).click();
  await expect(own.getByTestId("cursor-scope")).toHaveCount(0);
  const pad = g.page.getByTestId("cursor-pad").first();
  const b = (await pad.boundingBox())!;
  await g.page.mouse.move(b.x + 40, b.y + 60);
  await g.page.mouse.move(b.x + 60, b.y + 70, { steps: 3 });
  await expect(pad.getByTestId("cursor-shape")).toHaveAttribute("data-on", "1");
  await shot(g.page, "01-set");
  await g.page.getByTestId("world-save").click();
  await expect(g.page.getByTestId("toast")).toContainText("저장했어요");
  expect(await cursor(g.page), "관리 화면은 기본 커서").toEqual([0, false]);
  const m = await person(browser, M2);
  await play(m.page);
  expect(await cursor(m.page), "플레이 화면에 하나만").toEqual([1, true]);
  await m.page.mouse.down();
  await expect(m.page.getByTestId("cursor-shape")).toHaveAttribute("data-state", "p");
  await m.page.mouse.up();
  // 글 칸 위에서는 원래 커서 · 창이 떠도
  await m.page.getByTestId("composer").getByRole("textbox").hover();
  await expect(m.page.getByTestId("cursor-shape")).not.toHaveAttribute("data-on", "1");
  await shot(m.page, "02-play");
  // 보는 사람이 [마우스 커서 효과]를 끄면 안 나와요
  await m.page.evaluate(() => localStorage.setItem("v2.cursorOff", "1"));
  await play(m.page);
  expect(await cursor(m.page), "끈 사람").toEqual([0, false]);
  // 폰에서는 옆으로 안 넘쳐요
  const p = await person(browser, GM, { width: 390, height: 844 });
  await go(p.page, `/b/${board}/${world}/edit?sec=design&sub=cur`);
  await expect(p.page.getByTestId("set-cur-own")).toBeVisible();
  expect(await p.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await shot(p.page, "03-phone");
  for (const x of [m, g, p]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("홈 커서 그대로를 고르면 플레이 화면과 관리 화면에 홈 커서 하나 · 기본 커서로 돌리면 다시 없어요", async ({ browser }) => {
  const g = await person(browser, GM);
  const m = await person(browser, M2);
  await setCur(g.page, "홈 커서 그대로");
  expect(await cursor(g.page), "관리 화면").toEqual([1, true]);
  await play(m.page);
  expect(await cursor(m.page), "플레이 화면").toEqual([1, true]);
  await go(m.page, `/b/${board}/${world}/char?c=${id["이슬"]}`);
  expect(await cursor(m.page), "캐릭터 보기").toEqual([1, true]);
  await setCur(g.page, "기본 커서");
  await play(m.page);
  expect(await cursor(m.page)).toEqual([0, false]);
});

test("스킬: 처음에는 주인과 GM만 · 남의 프로필에는 탭이 없고 상태 칸에는 〈스킬 효과〉 · 공개로 바꾸면 보여요", async ({ browser }) => {
  const [g, m, o] = [await person(browser, GM), await person(browser, M2), await person(browser, OWNER)];
  const view = `/b/${board}/${world}/char?c=${id["이슬"]}`;
  for (const [x, has] of [[g, true], [m, true], [o, false]] as const) {
    await go(x.page, view);
    await expect(x.page.getByTestId("char-view")).toBeVisible();
    await expect(x.page.getByTestId("char-tab-skill")).toHaveCount(has ? 1 : 0);
  }
  await play(o.page);
  expect(o.w.bodies.join("")).toContain("스킬 효과");
  expect(o.w.bodies.join("")).not.toMatch(/매듭|밧줄/);
  await go(g.page, `/b/${board}/${world}/edit?sec=chr&sub=make`);
  await expect(g.page.getByTestId("rule-skillopen")).toContainText("캐릭터 주인과 GM에게만 표시");
  await shot(g.page, "04-skill");
  await g.page.getByTestId("rule-skillopen").click();
  await expect(g.page.getByTestId("rule-skillopen")).toContainText("세계 안을 보는 모두에게 표시");
  await g.page.getByTestId("world-save").click();
  await expect(g.page.getByTestId("toast")).toContainText("저장했어요");
  await go(o.page, view);
  await o.page.getByTestId("char-tab-skill").click();
  await expect(o.page.getByTestId("skill-view")).toContainText("단단한 매듭");
  for (const x of [g, m, o]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("뒷정리: 홈의 커서를 끈 채로", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await go(o.page, "/admin/cursor");
  await o.page.getByTestId("cursor-shape-on").getByRole("button").last().click();
  await o.page.waitForTimeout(1200);
});
