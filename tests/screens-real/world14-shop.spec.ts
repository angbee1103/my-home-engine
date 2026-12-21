import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 세계형 W6-① 화면 시험(진짜 서버 + 흉내 실시간 서버) — 대화창의 MPC 카드 · MPC 창(대화 · 사기 · 팔기 · 선물) · 호감도 막대 ·
 * 호감도 줄은 그 캐릭터의 주인에게만 · 세계 설정 › 시스템 › 상점 두 칸 · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w14-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-shp-${String(++n).padStart(16, "0")}`] : args;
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
/** 이름이 꼭 그것인 줄(연습 물건에 "할머니의 사탕"처럼 겹치는 이름이 있어요) */
const rowOf = (list: ReturnType<Page["getByTestId"]>, name: string) => list.locator("li").filter({ has: list.page().locator("b").getByText(name, { exact: true }) });

test("준비: 세계 · 두 캐릭터 · 방 · 장소 연습실 · 연습 물건 · 방을 장터로", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("장터 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "모퉁이 장터", one: "흥정하는 소리가 나는 곳" }])).id;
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

test("놀이: MPC 진입 → 카드 · 창이 바로 열림 · 사기(개수 − +) · 팔기 · 선물 · 호감도 막대 · 다른 사람에게는 호감도 0", async ({ browser }) => {
  const m = await person(browser, M2);
  await open(m.page);
  await pressChip(m.page, "상인 할머니");
  await expect(log(m.page)).toContainText("[상점] 상인 할머니의 상점");
  // 누른 사람의 화면에서는 창이 바로 열려요(사기 탭)
  const b = box(m.page);
  await expect(b).toBeVisible();
  await expect(b.getByTestId("mpc-tab-buy")).toHaveAttribute("aria-pressed", "true");
  await expect(b.getByTestId("mpc-who")).toContainText("이슬 · 100코인");
  await expect(b.getByTestId("mpc-aff")).toContainText("이슬 호감도 0 · 낯섦");
  // 사기 — [사기] → 개수 + → 합계 → [2개 사기]
  const row = rowOf(b.getByTestId("mpc-buy"), "깨끗한 붕대");
  await row.getByTestId("mpc-buy-open").click();
  await row.getByRole("button", { name: "하나 늘리기" }).click();
  await expect(row.getByTestId("mpc-buy-n")).toHaveText("2개");
  await expect(row).toContainText("합계 30코인");
  await shot(m.page, "01-buy");
  await row.getByTestId("mpc-buy-go").click();
  await expect(m.page.getByTestId("toast")).toContainText("깨끗한 붕대 ×2 — 샀어요");
  await expect(b.getByTestId("mpc-who")).toContainText("이슬 · 70코인");
  await expect(log(m.page)).toContainText("이슬이 상인 할머니에게서 깨끗한 붕대 ×2를 샀어요. (−30코인)");
  // 사탕을 사서 선물(좋아하는 물건) — 호감도 막대 · 줄은 이슬에게만
  const candy = rowOf(b.getByTestId("mpc-buy"), "사탕");
  await candy.getByTestId("mpc-buy-open").click();
  await candy.getByTestId("mpc-buy-go").click();
  await b.getByTestId("mpc-tab-gift").click();
  await expect(b).toContainText("물건을 주면 호감도가 올라요");
  await rowOf(b.getByTestId("mpc-gift"), "사탕").getByRole("button").click();
  await expect(b.getByTestId("mpc-aff")).toContainText("이슬 호감도 10 · 낯섦");
  await expect(log(m.page)).toContainText("좋아하는 물건 · 상인 할머니 호감도 +10 (10) · 이슬");
  await shot(m.page, "02-gift");
  // 팔기
  await b.getByTestId("mpc-tab-sell").click();
  await rowOf(b.getByTestId("mpc-sell"), "깨끗한 붕대").getByRole("button").click();
  await expect(b.getByTestId("mpc-who")).toContainText("이슬 · 72코인");
  // 대화 탭 — 다른 이야기
  await b.getByTestId("mpc-tab-talk").click();
  await expect(b.getByTestId("mpc-line")).not.toBeEmpty();
  await m.page.keyboard.press("Escape");
  await expect(b).toHaveCount(0);
  // 카드의 [상점 열기]로 다시
  await log(m.page).getByTestId("mpc-open").last().click();
  await expect(box(m.page)).toBeVisible();
  await m.page.keyboard.press("Escape");
  // 같은 방의 다른 사람: 카드는 보이고 · 호감도 줄 0 · 창에는 자기 몫(호감도 0)
  const c = await person(browser, CO);
  await open(c.page);
  await expect(log(c.page)).toContainText("[상점] 상인 할머니의 상점");
  await expect(log(c.page)).toContainText("이슬이 상인 할머니에게 사탕을 선물했어요.");
  await expect(log(c.page)).not.toContainText("호감도");
  await log(c.page).getByTestId("mpc-open").last().click();
  await expect(box(c.page).getByTestId("mpc-aff")).toContainText("새벽 호감도 0");
  await c.page.keyboard.press("Escape");
  for (const p of [m, c]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

test("세계 설정 › 시스템 › 상점: 화폐 이름 · MPC 호감도 쓰기 — 끄면 창에서 호감도 · 선물 탭이 사라져요", async ({ browser }) => {
  const g = await person(browser, GM);
  await quiet(g.page);
  await g.page.goto(`/b/${board}/${world}/edit?sec=sys&sub=shop`);
  const coin = g.page.getByTestId("set-shop-coin");
  await expect(coin).toHaveValue("코인");
  await coin.fill("금화");
  await g.page.getByTestId("set-shop-love").click();
  await shot(g.page, "03-set-shop");
  await g.page.getByTestId("world-save").click();
  await expect(g.page.getByTestId("world-changes")).toBeDisabled();
  const m = await person(browser, M2);
  await open(m.page);
  await log(m.page).getByTestId("mpc-open").last().click();
  const b = box(m.page);
  await expect(b.getByTestId("mpc-who")).toContainText("금화");
  await expect(b.getByTestId("mpc-aff")).toHaveCount(0);
  await expect(b.getByTestId("mpc-tab-gift")).toHaveCount(0);
  await m.page.keyboard.press("Escape");
  // 되돌려 둬요
  await g.page.getByTestId("set-shop-love").click();
  await coin.fill("코인");
  await g.page.getByTestId("world-save").click();
  await expect(g.page.getByTestId("world-changes")).toBeDisabled();
  for (const p of [g, m]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

test("테마 넷: MPC 카드 · 창이 PC와 폰에서 안 넘쳐요", async ({ browser }) => {
  test.setTimeout(300_000);
  const [g, a, p2] = [await person(browser, GM), await person(browser, M2), await person(browser, M2, phone)];
  await open(g.page);
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [p2.page, "phone"]] as const) {
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await log(p).getByTestId("mpc-open").last().click();
      await expect(box(p).getByTestId("mpc-buy")).toBeVisible();
      await box(p).getByTestId("mpc-buy").locator("li").first().getByTestId("mpc-buy-open").click();
      await shot(p, `04-${style}-${where}`);
      expect(await fits(p), `${style} ${where}`).toBe(true);
      const over = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="mpc-box"] *, [data-testid="mpc-card"] *')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent?.slice(0, 20)));
      expect(over, `${style} ${where} 넘침`).toEqual([]);
      await p.keyboard.press("Escape");
    }
  }
  for (const p of [g, a, p2]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});
