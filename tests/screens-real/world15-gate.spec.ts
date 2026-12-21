import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 세계형 W6-① 확인에서 나온 고침(2026-12-22 · D11-W6-1 11장) — 같은 방 사람의 행동으로 장소 조건이 풀리면 지켜보던 사람의 지도도 바로.
 * 입김 검문(통행료 → 둘 다 입김 → 벙커 내부)을 두 브라우저로: 지켜보던 사람이 먼저 · 나중에 · 장소 줄을 펼치면 다시 받기. 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

const OWNER = "pinecone";
const GM = "chestnut";
const M2 = "ginkgo";
const CO = "acorn";
const RT = `http://127.0.0.1:${process.env.FAKE_RT_PORT ?? 54399}`;
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-gat-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, `${name} ${JSON.stringify(r)}`).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
const char = (name: string) => ({ name, pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } });
let board = "";
let world = "";
let hall = "";
const id: Record<string, string> = {};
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
const mapTab = async (page: Page) => {
  await page.getByTestId("play-ltab-map").click();
  await expect(page.getByTestId("map")).toBeVisible();
};
const openRow = async (page: Page, name: string) => {
  const r = page.getByTestId("place-row").filter({ hasText: name }).first();
  if ((await r.getByRole("button").first().getAttribute("aria-expanded")) !== "true") await r.getByRole("button").first().click();
  await expect(r.getByTestId("place-card")).toBeVisible();
  return r.getByTestId("place-card");
};

test("준비: 세계 · 두 캐릭터 · 방 · 장소 연습실 · 연습 물건 · 방을 검문소로", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("검문 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "검문 시가지", one: "벙커 앞 검문소" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "검문 방", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "places", null]);
  await door(g.page, "w_lab", [hall, "give", null]);
  const pv = await door<{ list: { id: string; name: string }[]; room: { place: string | null } | null }>(g.page, "w_places", [world, hall], false);
  const gate = pv.list.find((p) => p.name === "검문소")!.id;
  await door(g.page, "w_move", [hall, gate, pv.room!.place, "gm"]);
});

test("통행료 → 다른 사람 입김 → 지켜보던 사람이 마지막 입김: 새로 고치지 않아도 [옮기기]가 풀려요", async ({ browser }) => {
  const m = await person(browser, M2);
  await open(m.page);
  await mapTab(m.page);
  let bk = await openRow(m.page, "벙커 내부");
  await expect(bk.getByTestId("place-move")).toBeDisabled();
  await pressChip(m.page, "통행 허가를 받는다");
  await expect(log(m.page)).toContainText("통행료를 내고 허가를 받았다");
  const c = await person(browser, CO);
  await open(c.page);
  await pressChip(c.page, "입김을 보인다");
  await expect(log(c.page)).toContainText("입김 확인 도장");
  await m.page.waitForTimeout(4000);
  await pressChip(m.page, "입김을 보인다");
  await m.page.waitForTimeout(6000);
    bk = await openRow(m.page, "벙커 내부");
  await expect(bk.getByTestId("place-move")).toBeEnabled({ timeout: 8000 });
});

test("장소 줄을 펼치면 받은 지 오래된 지도를 한 번 더 받아요 · 방금 받았으면 안 받아요", async ({ browser }) => {
  const m = await person(browser, M2);
  await open(m.page);
  await mapTab(m.page);
  let asks = 0;
  m.page.on("request", (r) => {
    if (r.url().includes("/api/door/w_places")) asks++;
  });
  await m.page.waitForTimeout(2000);
  await openRow(m.page, "실험 마당");
  await expect.poll(() => asks).toBe(1);
  await m.page.getByTestId("place-row").filter({ hasText: "실험 마당" }).first().getByRole("button").first().click();
  await openRow(m.page, "실험 마당");
  await m.page.waitForTimeout(500);
  expect(asks, "방금 받았으면 다시 안 받아요").toBe(1);
  expect([...m.w.errors, ...m.w.csp]).toEqual([]);
});
