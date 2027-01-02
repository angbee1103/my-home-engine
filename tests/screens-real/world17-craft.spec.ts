import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 세계형 W7-① 화면 시험(진짜 서버 + 흉내 실시간 서버) — 시스템 목록 · 제작창 · 키우기창(PC 왼쪽 칸 · 폰 아래 탭) · 끝난 것의 딱지와 종 ·
 * 세계 설정의 제작 · 키우기 · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w17-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-crf-${String(++n).padStart(16, "0")}`] : args;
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
const pane = (page: Page, k: "craft" | "farm") => page.getByTestId(`${k}-pane`).filter({ visible: true });
const sysTab = (page: Page) => page.locator('[data-testid="play-ltab-sys"]:visible, [data-testid="play-tab-sys"]:visible').first();
/** 시스템 탭 → 목록 → 그 시스템 */
const goSys = async (page: Page, k: "craft" | "farm") => {
  await sysTab(page).click();
  const back = page.getByTestId("sys-back").filter({ visible: true });
  if (await back.count()) await back.click();
  await page.getByTestId(`sys-go-${k}`).filter({ visible: true }).click();
  await expect(pane(page, k)).toBeVisible();
};
const rowOf = async (at: ReturnType<Page["getByTestId"]>, kind: "recipe" | "plot", name: string) => {
  const it = at.getByTestId(kind).filter({ has: at.page().locator("b").getByText(name) }).first();
  const head = it.getByTestId(`${kind}-head`);
  await expect(head).toBeVisible();
  if ((await head.getAttribute("aria-expanded")) !== "true") await head.click();
  return it;
};
const names = (at: ReturnType<Page["getByTestId"]>) => at.getByTestId("recipe").locator("b").allTextContents();

test("준비: 세계 · 두 캐릭터 · 방 · 장소 연습실 · 방을 장터로", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("공방 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "솥이 끓는 공방", one: "늘 무언가 만드는 곳" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "공방 방", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "places", null]);
  await door(g.page, "w_lab", [hall, "give", null]);
  const pv = await door<{ list: { id: string; name: string }[]; room: { place: string | null } | null }>(g.page, "w_places", [world, hall], false);
  const market = pv.list.find((p) => p.name === "장터")!.id;
  await door(g.page, "w_move", [hall, market, pv.room!.place, "gm"]);
});

test("제작창: 목록 → 재료로 찾기 → 만들기(결과 글 · 방 줄) → 안 배운 레시피는 안 보이고 · 요리책을 펼치면 생겨요", async ({ browser }) => {
  const m = await person(browser, M2);
  const c = await person(browser, CO);
  await open(c.page);
  await open(m.page);
  await sysTab(m.page).click();
  await expect(m.page.getByTestId("sys-list").filter({ visible: true }).getByRole("listitem")).toHaveCount(10); // 유대 · 스킬 · 퀘스트 · 제작 · 키우기 · 거점 · 공동 창고(W7-②) · 편지 · 도감(W10-①-가) · 성장(W7-③)
  await shot(m.page, "01-sys-list");
  await goSys(m.page, "craft");
  const p = pane(m.page, "craft");
  // 재료가 없을 때 — 모자란 재료가 까닭으로
  await p.getByTestId("craft-tab-all").click();
  expect((await names(p)).sort()).toEqual(["만두 빚기", "버섯 말리기", "철판 두드리기", "칼날 갈기", "횃불 묶기"].sort());
  const dump = await rowOf(p, "recipe", "만두 빚기");
  await expect(dump.getByTestId("craft-why")).toContainText("밀가루 0/2");
  await expect(dump.getByTestId("craft-make")).toBeDisabled();
  await pressChip(m.page, "재료 꾸러미를 챙긴다");
  await expect(dump.getByTestId("craft-make")).toBeEnabled();
  await p.getByTestId("craft-find").fill("버섯");
  await expect(p.getByTestId("recipe")).toHaveCount(2);
  await shot(m.page, "02-craft-open");
  await dump.getByTestId("craft-make").click();
  await expect(dump.getByTestId("craft-res")).toContainText(/성공|실패/);
  await expect(dump).toContainText("밀가루 4/2");
  await expect(log(c.page)).toContainText(/이슬 — 만두 2개 제작 완료|이슬 — 제작 실패/);
  await shot(m.page, "03-craft-res");
  // 굴림의 셈은 누른 사람의 창에만
  await expect(log(c.page)).not.toContainText("1D10 (");
  await p.getByTestId("craft-find").fill("");
  await pressChip(m.page, "낡은 요리책을 펼친다");
  await expect(log(m.page)).toContainText('레시피 "버섯 수프 끓이기"');
  const soup = await rowOf(p, "recipe", "버섯 수프 끓이기");
  await expect(soup).toContainText("배워서 앎");
  await expect(soup).toContainText("특별한 맛");
  // 새벽은 배운 적이 없어요
  await goSys(c.page, "craft");
  await pane(c.page, "craft").getByTestId("craft-tab-all").click();
  expect(await names(pane(c.page, "craft"))).not.toContain("버섯 수프 끓이기");
  // 서버가 보낸 것에도 없어요(그 레시피에만 있는 등급 이름)
  expect(c.w.bodies.join("")).not.toContain("묽음");
  expect(m.w.bodies.join("")).toContain("묽음");
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("걸리는 제작: 만드는 중 → 다 되면 새로 고침 없이 딱지 → 받기 · 그 세계를 안 보고 있던 사람에게는 종", async ({ browser }) => {
  test.setTimeout(240_000);
  const m = await person(browser, M2);
  const c = await person(browser, CO, phone);
  await open(c.page);
  await pressChip(c.page, "재료 꾸러미를 챙긴다");
  await goSys(c.page, "craft");
  await (await rowOf(pane(c.page, "craft"), "recipe", "버섯 말리기")).getByTestId("craft-make").click();
  await expect(pane(c.page, "craft").getByTestId("craft-tab-job")).toContainText("1");
  await shot(c.page, "04-craft-phone");
  await c.page.goto("/");
  await open(m.page);
  await goSys(m.page, "craft");
  const p = pane(m.page, "craft");
  await (await rowOf(p, "recipe", "버섯 말리기")).getByTestId("craft-make").click();
  await p.getByTestId("craft-tab-job").click();
  await expect(p.getByTestId("craft-job")).toContainText("완성까지");
  await expect(p.getByTestId("craft-take")).toHaveCount(0);
  await shot(m.page, "05-craft-job");
  // 1분 — 서버가 다 됐다고 하면 저절로
  await expect(m.page.getByTestId("sys-badge")).toHaveText("1", { timeout: 90_000 });
  await expect(p.getByTestId("craft-take")).toBeEnabled({ timeout: 15_000 });
  await m.page.getByTestId("sys-back").click();
  await expect(m.page.getByTestId("sys-mark-craft")).toHaveText("완성 1");
  await shot(m.page, "06-sys-badge");
  await m.page.getByTestId("sys-go-craft").click();
  await pane(m.page, "craft").getByTestId("craft-tab-job").click();
  await pane(m.page, "craft").getByTestId("craft-take").click();
  await expect(m.page.getByTestId("sys-badge")).toHaveCount(0);
  await expect(log(m.page)).toContainText("이슬 — 말린 버섯 3개 수령");
  // 새벽의 주인에게 종 — 누군가 그 세계를 열 때(이슬의 화면을 새로 열어요 · 새벽이 그 세계를 보고 있던 표시가 사라질 만큼 지났어요)
  await expect
    .poll(
      async () => {
        await open(m.page);
        const r = await c.page.evaluate(async () => (await fetch("/api/door/notify_list", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: [] }) })).text());
        return r.includes("w_done");
      },
      { timeout: 90_000, intervals: [3_000] },
    )
    .toBe(true);
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("키우기창: 심기 → 돌보기 → (시간 당기기) → 거두기 → 다시 자람 → 비우기는 한 번 물어요 · 가축 칸", async ({ browser }) => {
  const m = await person(browser, M2);
  const g = await person(browser, GM);
  await open(m.page);
  await goSys(m.page, "farm");
  const p = pane(m.page, "farm");
  await expect(p.getByTestId("plot")).toHaveCount(3);
  const first = await rowOf(p, "plot", "1");
  await first.getByTestId("farm-seed").selectOption({ label: await first.getByTestId("farm-seed").locator("option").filter({ hasText: "감자" }).first().innerText() });
  await shot(m.page, "07-farm-empty");
  await first.getByTestId("farm-plant").click();
  await expect(log(m.page)).toContainText("이슬 — 감자 심음");
  const pot = await rowOf(p, "plot", "감자");
  await expect(pot.getByTestId("farm-reap")).toBeDisabled();
  await pot.getByTestId("farm-care").click();
  await expect(pot.getByTestId("farm-care")).toBeDisabled();
  await shot(m.page, "08-farm-grow");
  await p.getByTestId("farm-tab-ani").click();
  const pen = await rowOf(p, "plot", "1");
  await pen.getByTestId("farm-plant").click();
  await expect(log(m.page)).toContainText("이슬 — 가축 칸에 닭 넣음");
  await open(g.page);
  await door(g.page, "w_lab", [hall, "ripe", null]);
  await open(m.page);
  await expect(m.page.getByTestId("sys-badge")).toHaveText("2");
  await goSys(m.page, "farm");
  const ripe = await rowOf(p, "plot", "감자");
  await shot(m.page, "09-farm-ripe");
  await ripe.getByTestId("farm-reap").click();
  await expect(log(m.page)).toContainText(/이슬 — 감자 수확 · 감자 ×\d/);
  await expect(ripe.getByTestId("farm-reap")).toBeDisabled();
  await ripe.getByTestId("farm-clear").click();
  await expect(ripe.getByTestId("farm-clear-go")).toHaveText(/비우기/);
  await shot(m.page, "10-farm-clear");
  await ripe.getByTestId("farm-clear-go").click();
  await expect(p.getByTestId("farm-tab-crop")).toContainText("0");
  await p.getByTestId("farm-tab-ani").click();
  const hen = await rowOf(p, "plot", "닭");
  await hen.getByTestId("farm-reap").click();
  await expect(log(m.page)).toContainText("달걀");
  await expect(hen).toContainText("다음");
  await expect(m.page.getByTestId("sys-badge")).toHaveCount(0);
  await shot(m.page, "11-farm-hen");
  // GM 모드 — 보기만
  await goSys(g.page, "farm");
  await expect(pane(g.page, "farm").getByTestId("farm-tab-ani")).toBeVisible();
  for (const x of [m, g]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("세계 설정: 등급 수 · 이름 · 합 100이 아니면 저장이 막힘 · 점수 구간 · 키우기 칸 수 → 놀이에 바로", async ({ browser }) => {
  const g = await person(browser, GM);
  await quiet(g.page);
  await g.page.goto(`/b/${board}/${world}/edit?sec=sys&sub=craft`);
  const p = g.page;
  await expect(p.getByTestId("set-craft-names").locator("input")).toHaveCount(3);
  await p.getByTestId("set-craft-count").getByRole("button").last().click();
  await expect(p.getByTestId("set-craft-names").locator("input")).toHaveCount(4);
  await p.getByTestId("set-craft-names").locator("input").nth(3).fill("명품");
  await p.getByTestId("set-craft-p-3").getByRole("button").last().click();
  await expect(p.getByTestId("set-craft-sum")).toContainText("105");
  await shot(p, "12-set-craft");
  await p.getByTestId("set-craft-p-0").getByRole("button").first().click();
  await expect(p.getByTestId("set-craft-sum")).toContainText("100");
  await p.getByTestId("set-craft-how").getByRole("button").last().click();
  await expect(p.getByTestId("set-craft-s-3")).toBeVisible();
  await shot(p, "13-set-score");
  await p.getByTestId("set-craft-how").getByRole("button").first().click();
  await p.goto(`/b/${board}/${world}/edit?sec=sys&sub=farm`);
  await expect(p.getByTestId("set-farm-crop").locator("input")).toHaveValue("3");
  await shot(p, "14-set-farm");
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("테마 넷: 시스템 목록 · 제작창 · 키우기창이 PC와 폰에서 안 넘쳐요", async ({ browser }) => {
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
      await sysTab(p).click();
      await expect(p.getByTestId("sys-list").filter({ visible: true })).toBeVisible();
      await shot(p, `15-${style}-${where}-list`);
      expect(await over('[data-testid="sys-list"]'), `${at} 목록`).toEqual([]);
      await goSys(p, "craft");
      await pane(p, "craft").getByTestId("craft-tab-all").click();
      await rowOf(pane(p, "craft"), "recipe", "만두 빚기");
      await shot(p, `16-${style}-${where}-craft`);
      expect(await over('[data-testid="craft-pane"]'), `${at} 제작창`).toEqual([]);
      await goSys(p, "farm");
      await pane(p, "farm").getByTestId("farm-tab-ani").click();
      await rowOf(pane(p, "farm"), "plot", "닭");
      await shot(p, `17-${style}-${where}-farm`);
      expect(await over('[data-testid="farm-pane"]'), `${at} 키우기창`).toEqual([]);
      expect(await fits(p), at).toBe(true);
    }
  }
  for (const p of [g, a, p2]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});
