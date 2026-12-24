import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 세계형 W7-⑥ 화면 시험(진짜 서버 + 흉내 실시간 서버) — 효과 규칙: GM 창의 "다음 몇 번" · "최대 몇 겹" · 1턴 보너스가 그 진입의 판정에 붙음 ·
 * 함정의 1턴 기절 · 겹이 끝에서 바뀜 · "다음 스토리까지"가 일차를 넘기면 다른 사람 화면에서도 사라짐. 이름과 글은 지어낸 것이에요.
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
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS}/w22-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-fxs-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
const char = (name: string) => ({ name, pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "기합", d: "숨을 크게 들이쉬어요" } });
let board = "";
let world = "";
let hall = "";
const id: Record<string, string> = {};
const quiet = (page: Page) => page.route(/youtube(-nocookie)?\.com|ytimg\.com/, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
const open = async (page: Page) => {
  await quiet(page);
  await page.goto(`/b/${board}/${world}/play?r=${hall}`);
  await expect(page.getByTestId("play")).toBeVisible();
  await expect(page.getByTestId("typing")).toBeAttached();
  await expect.poll(async () => ((await (await fetch(RT)).json()) as { socks: number }).socks).toBeGreaterThan(0);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
};
const log = (page: Page) => page.getByTestId("log");
const pressChip = async (page: Page, name: string) => {
  const inBar = page.getByTestId("entry-bar").locator('[data-testid="entry-chip"]:visible').filter({ hasText: name });
  if (await inBar.count()) return inBar.first().click();
  await page.getByTestId("entry-all").click();
  await page.getByTestId("entry-list").getByTestId("entry-chip").filter({ hasText: name }).first().click();
};
const effects = (page: Page) => page.getByTestId("effects").filter({ visible: true });
const eat = async (page: Page, who: string, name: string) => {
  const bag = await door<{ bag: { id: string; n: string }[] }>(page, "w_bag", [id[who]], false);
  await door(page, "w_item_use", [hall, id[who], bag.bag.find((b) => b.n === name)!.id, null]);
};
const goBond = async (page: Page) => {
  await page.locator('[data-testid="play-ltab-sys"]:visible, [data-testid="play-tab-sys"]:visible').first().click();
  await page.getByTestId("sys-go-bond").filter({ visible: true }).click();
  await expect(page.getByTestId("bond-pane").filter({ visible: true })).toBeVisible();
};

test("준비: 세계 · 두 캐릭터 · 방 · 연습 물건 · 블록 연습실", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("숨결 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "숨을 고르며", one: "천천히 걷는 겨울" }])).id;
  const d = await door<{ approve: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "숨결방", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  for (const who of ["이슬", "새벽"]) await door(g.page, "w_lab", [hall, "give", id[who]]);
  await door(g.page, "w_lab", [hall, "places", null]);
  await door(g.page, "w_lab", [hall, "blocks", null]);
});

test("GM 창: 제작 효과에는 N턴이 없고 '다음 몇 번'이 있어요 · 이어지는 효과면 '최대 몇 겹'이 나오고 바뀌는 글이 보여요(폰에서도 안 넘쳐요)", async ({ browser }) => {
  const g = await person(browser, GM);
  await quiet(g.page);
  await g.page.setViewportSize(phone);
  await g.page.goto(`/b/${board}/${world}/char?c=${id["이슬"]}`);
  await g.page.getByTestId("char-tab-skill").click();
  await g.page.getByTestId("skill-set-open").click();
  const d = g.page.getByTestId("skill-set");
  await d.getByTestId("skill-set-n").fill("기합");
  await d.getByTestId("eff-k").selectOption("hp");
  await expect(d.getByTestId("skill-stack"), "한 번 바뀌는 효과에는 겹이 없어요").toHaveCount(0);
  await d.getByTestId("eff-k").selectOption("craft_rate");
  const durs = await d.getByTestId("eff-dur").locator("option").evaluateAll((l) => l.map((x) => (x as HTMLOptionElement).value));
  expect([durs.includes("next"), durs.includes("turn")]).toEqual([true, false]);
  await expect(d.getByTestId("eff-durn")).toHaveValue("1");
  await d.getByTestId("eff-durn").fill("3");
  await d.getByTestId("eff-v").fill("20");
  await expect(d.getByTestId("skill-sum")).toHaveText("이렇게 돼요: 제작 성공률 +20% · 다음 3번 · 나");
  // 이어지는 효과 두 줄(숫자 + 주사위) · 세 턴 · 두 겹
  await d.getByTestId("eff-k").selectOption("stat");
  await d.getByTestId("eff-durn").fill("3");
  await d.getByTestId("eff-v").fill("2");
  await d.getByTestId("eff-add").click();
  const two = d.getByTestId("skill-eff-1");
  await two.getByTestId("eff-k").selectOption("stat");
  await two.getByTestId("eff-durn").fill("3");
  await two.getByTestId("eff-v").fill("1");
  await d.getByTestId("skill-cnt").selectOption("inf");
  await expect(d.getByTestId("skill-stack")).toHaveValue("5");
  await d.getByTestId("skill-stack").fill("0");
  await expect(d.getByTestId("skill-set-go")).toBeDisabled();
  await d.getByTestId("skill-stack").fill("1");
  await expect(d.getByTestId("skill-stack-say")).toHaveText("또 써도 겹치지 않고 새것으로 바뀌어요.");
  await d.getByTestId("skill-stack").fill("2");
  await expect(d.getByTestId("skill-stack-say")).toContainText("2겹까지");
  await d.getByTestId("skill-stack").scrollIntoViewIfNeeded();
  await shot(g.page, "01-set-phone");
  expect(await g.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await d.getByTestId("skill-set-go").click();
  await expect(g.page.getByTestId("skill-view")).toContainText("힘 +2 · 3턴 동안");
  await g.page.getByTestId("skill-edit").click();
  await expect(g.page.getByTestId("skill-set").getByTestId("skill-stack")).toHaveValue("2");
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("스킬을 세 번 써도 두 겹까지 · 1턴 보너스는 그 판정에 붙고 사라져요 · 함정에 걸리면 다음 누름이 막혀요", async ({ browser }) => {
  const [m, c] = [await person(browser, M2), await person(browser, CO)];
  await open(m.page);
  await open(c.page);
  await goBond(m.page);
  const p = m.page.getByTestId("bond-pane").filter({ visible: true });
  for (let i = 1; i <= 3; i++) {
    await p.getByTestId("skill-use").click();
    await expect(log(m.page).getByTestId("skill-line")).toHaveCount(i);
  }
  await expect(log(m.page).getByTestId("skill-line").last(), "두 줄이 저마다 제 값으로").toContainText("힘 +2 · 3턴 동안 · 힘 +1 · 3턴 동안");
  const mine = async () => (await door<{ chars: { id: string; face: { fx: { from: string; left: number | null }[] } }[] }>(m.page, "w_play", [world], false)).chars.find((x) => x.id === id["이슬"])!.face.fx;
  expect((await mine()).map((f) => [f.from, f.left])).toEqual(Array(4).fill(["기합", 3]));
  // 새벽: 1턴 보너스를 먹고 판정 — 판정 카드에 +5, 그 뒤 칩이 없어요
  await eat(c.page, "새벽", "집중 사탕");
  await expect(effects(c.page)).toContainText("조사 판정 +5 · 집중 사탕 · 1턴");
  await shot(c.page, "02-one-turn");
  await pressChip(c.page, "판정 · 꼭 성공");
  await expect(log(c.page).getByTestId("judge-card").last()).toContainText("5");
  await expect(effects(c.page)).toHaveCount(0);
  await shot(c.page, "03-after");
  // 함정: 1턴 기절이 남아 있다가 다음 누름을 막고 풀려요
  await pressChip(c.page, "효과 · 함정 기절(1턴)");
  await expect(effects(c.page)).toContainText("행동 못 함 (모든 행동) · 효과 · 함정 기절(1턴) · 1턴");
  await pressChip(c.page, "판정 · 꼭 실패");
  await expect(c.page.getByTestId("toast")).toContainText("이번 턴은 그냥 지나갔어요");
  await expect(effects(c.page)).toHaveCount(0);
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("'다음 2번'은 남은 번이 보이고 · '다음 스토리까지'는 남이 일차를 넘기면 내 화면에서도 사라져요", async ({ browser }) => {
  const [m, c] = [await person(browser, M2), await person(browser, CO)];
  await open(c.page);
  await open(m.page);
  await eat(c.page, "새벽", "감각 연고");
  await eat(c.page, "새벽", "이야기 책갈피");
  await expect(effects(c.page)).toContainText("감각 연고 · 다음 2번");
  await expect(effects(c.page)).toContainText("이야기 책갈피 · 다음 일차까지");
  await shot(c.page, "04-next");
  await pressChip(m.page, "시간 · 다음 일차(문구)");
  await expect(effects(c.page)).not.toContainText("이야기 책갈피");
  await expect(effects(c.page)).toContainText("감각 연고 · 다음 2번");
  await shot(c.page, "05-day");
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});
