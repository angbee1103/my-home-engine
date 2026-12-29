import { expect, test, type Locator, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 세계형 W7-⑦ 화면 시험(진짜 서버 + 흉내 실시간 서버) — 효과 창과 조합: 말이 안 되는 것은 고르는 칸에 처음부터 없음 · 빼기는 스탯까지 같이 · 고른 여러 명(붙이기 · 쓰기) ·
 * 아직 안 되는 효과의 까닭 · 겹 묶음(〈힘 +4 · 기합 ×2〉)이 다른 사람 화면에도. 이름과 글은 지어낸 것이에요.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w23-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-fxw-${String(++n).padStart(16, "0")}`] : args;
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
const effects = (page: Page) => page.getByTestId("effects").filter({ visible: true });
const goBond = async (page: Page) => {
  await page.locator('[data-testid="play-ltab-sys"]:visible, [data-testid="play-tab-sys"]:visible').first().click();
  await page.getByTestId("sys-go-bond").filter({ visible: true }).click();
  await expect(page.getByTestId("bond-pane").filter({ visible: true })).toBeVisible();
};

test("준비: 세계 · 두 캐릭터 · 방", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("둥근 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "둘러앉은 밤", one: "불가에 모인 사람들" }])).id;
  const d = await door<{ approve: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "불가", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
});

const LOOKS = [["modern", "light"], ["sf", "teal"], ["gothic", "wine"], ["retro", "beige"]] as const;
const opts = (l: Locator, id: string) => l.getByTestId(id).locator("option").evaluateAll((x) => x.map((o) => (o as HTMLOptionElement).value));
const goSet = async (page: Page, who: string) => {
  await page.goto(`/b/${board}/${world}/char?c=${id[who]}`);
  await page.getByTestId("char-tab-skill").click();
  await page.getByTestId("skill-set-open").click();
  return page.getByTestId("skill-set");
};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const over = (page: Page, sel: string) => page.evaluate((s) => [...document.querySelectorAll<HTMLElement>(`${s} *`)].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1 && !["SELECT", "INPUT", "TEXTAREA"].includes(e.tagName)).map((e) => e.textContent?.slice(0, 20)), sel);
const small = (page: Page, sel: string) => page.evaluate((s) => [...document.querySelectorAll<HTMLElement>(`${s} button, ${s} select`)].filter((b) => b.offsetParent && b.offsetHeight < 36).map((b) => `${b.textContent?.slice(0, 12)} ${b.offsetHeight}`), sel);

test("GM 창: 말이 안 되는 것은 고르는 칸에 없어요 — %와 적 · 빼기 · 계속 · 주사위 · 말하기", async ({ browser }) => {
  const g = await person(browser, GM);
  await quiet(g.page);
  const d = await goSet(g.page, "이슬");
  await expect(d.getByTestId("skill-cnt"), "횟수의 처음 값은 무제한").toHaveValue("inf");
  const k = d.getByTestId("eff-k");
  // 판정 보너스 — % 칸이 없고 적에게 못 걸어요
  await k.selectOption("roll_search");
  await expect(d.getByTestId("eff-unit")).toHaveCount(0);
  expect(await opts(d, "eff-tg")).toEqual(["me", "pick", "picks", "room"]);
  await d.getByTestId("eff-dur").selectOption("turn");
  await expect(d.getByTestId("eff-turn-say")).toContainText("1턴 =");
  // 제작 성공률 — 빼기가 없어요 · 전투당 1회로 두면 알려 줘요(막지는 않음)
  await k.selectOption("craft_rate");
  expect([await opts(d, "eff-sign"), await opts(d, "eff-tg")]).toEqual([["1"], ["me", "pick", "picks", "room"]]);
  await d.getByTestId("eff-v").fill("20");
  await d.getByTestId("skill-set-n").fill("손재주");
  await expect(d.getByTestId("skill-set-nobat")).toHaveCount(0);
  await d.getByTestId("skill-cnt").selectOption("bat");
  await expect(d.getByTestId("skill-set-nobat")).toContainText("전투 중에는 쓸 일이 없는 효과");
  await expect(d.getByTestId("skill-set-go")).toBeEnabled();
  await d.getByTestId("skill-cnt").selectOption("inf");
  // 덜 깎이기 — 빼기가 돼요 / 스탯 — "계속"이 없어요 · 늘 붙으면 주사위가 없어요 / 행동 못 함 — "말하기"가 없어요
  await k.selectOption("stat");
  expect(await opts(d, "eff-dur")).not.toContain("perm");
  await d.getByTestId("eff-kind").selectOption("dice");
  await d.getByTestId("eff-dur").selectOption("always");
  expect(await opts(d, "eff-kind")).toEqual(["num", "stat", "bar", "dmg", "bond", "foes"]);
  await k.selectOption("stun");
  expect(await opts(d, "eff-pick")).toEqual(["all", "battle", "move", "item"]);
  // 적에게만 되는 효과 — 적만 · 전투의 행동 줄에서 써요(W8-①-나)
  await k.selectOption("aoe");
  expect(await opts(d, "eff-tg")).toEqual(["foe1", "foeN", "foes"]);
  await d.getByTestId("eff-v").fill("5");
  await expect(d.getByTestId("skill-set-kind")).toContainText("전투의 행동 줄에서 쓰는 스킬");
  // 빼기 + 스탯 조각(W9-②의 큰 효과 창 — 더한 조각은 처음 조각과 같은 부호로 시작)
  await k.selectOption("hp");
  await d.getByTestId("eff-sign").selectOption("-1");
  await d.getByTestId("eff-kind").selectOption("dice");
  await d.getByTestId("eff-v").fill("1");
  await d.getByTestId("eff-part-add").click();
  await expect(d.getByTestId("eff2-stat")).toHaveValue("s1");
  await expect(d.getByTestId("skill-sum")).toHaveText("적용 결과: 체력 −1d6 − 힘 · 고른 한 명");
  await shot(g.page, "01-minus");
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("GM 창(폰): 고른 여러 명 — 몇 명까지 · 한 명과 못 섞음 → 붙이고 다시 열면 그대로", async ({ browser }) => {
  const g = await person(browser, GM, phone);
  await quiet(g.page);
  const d = await goSet(g.page, "이슬");
  await d.getByTestId("skill-set-n").fill("둘러앉기");
  await d.getByTestId("eff-k").selectOption("hp");
  await d.getByTestId("eff-v").fill("5");
  await d.getByTestId("eff-tg").selectOption("picks");
  await expect(d.getByTestId("eff-tgn")).toHaveValue("3");
  await d.getByTestId("eff-tgn").fill("1");
  await expect(d.getByTestId("skill-set-why")).toContainText("여러 명은 2명부터");
  await d.getByTestId("eff-tgn").fill("2");
  await d.getByTestId("eff-add").click();
  const two = d.getByTestId("skill-eff-1");
  await two.getByTestId("eff-k").selectOption("stat");
  await two.getByTestId("eff-v").fill("2");
  await two.getByTestId("eff-durn").fill("3");
  await two.getByTestId("eff-tg").selectOption("pick");
  await expect(d.getByTestId("skill-set-why")).toContainText("섞을 수 없고");
  await expect(d.getByTestId("skill-set-go")).toBeDisabled();
  await two.getByTestId("eff-tg").selectOption("picks");
  await expect(d.getByTestId("skill-set-why"), "수가 달라도 안 돼요").toContainText("수를 똑같이");
  await two.getByTestId("eff-tgn").fill("2");
  await expect(d.getByTestId("skill-set-why")).toHaveCount(0);
  await expect(d.getByTestId("skill-sum")).toHaveText("적용 결과: 체력 +5 · 고른 여러 명 (2명까지) + 힘 +2 · 3턴 동안 · 고른 여러 명 (2명까지)");
  await two.getByTestId("eff-tgn").scrollIntoViewIfNeeded();
  await shot(g.page, "02-many-phone");
  expect([await fits(g.page), await over(g.page, '[data-testid="skill-set"]'), await small(g.page, '[data-testid="skill-set"]')]).toEqual([true, [], []]);
  await d.getByTestId("skill-set-go").click();
  await expect(g.page.getByTestId("skill-view")).toContainText("고른 여러 명 (2명까지)");
  await g.page.getByTestId("skill-edit").click();
  await expect(g.page.getByTestId("skill-set").getByTestId("eff-tgn").first()).toHaveValue("2");
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
  // 아직 안 되는 효과가 든 스킬 하나(펫을 고르는 줄)
  await door(g.page, "w_skill_set", [id["이슬"], null, { n: "해독 시도", eff: [{ k: "hp", pick: "", tg: "pet", parts: [{ sign: 1, kind: "num", v: 5 }], min: null, max: null, unit: "n", dur: "now", cond: "none" }], cnt: "inf", cntN: 1, cost: "none", costB: "hp", costI: "", costA: "explore", costN: 1, stack: 5 }]);
});

test("GM 창: 전에 붙인 '− 숫자 + 스탯'은 조각마다 부호째 보이고 고치거나 뺄 수 있어요 · 이제 못 고르는 값은 보여 주고 까닭을 알려요", async ({ browser }) => {
  const g = await person(browser, GM);
  await quiet(g.page);
  const sk = { n: "옛 저주", cnt: "inf", cntN: 1, cost: "none", costB: "hp", costI: "", costA: "explore", costN: 1, stack: 5 };
  const e = { k: "hp", pick: "", tg: "pick", parts: [{ sign: -1, kind: "num", v: 9 }, { sign: 1, kind: "stat", v: "s1", mul: 1, who: "me" }], min: null, max: null, unit: "n", dur: "now", cond: "none" };
  const made = await door<{ id: string }>(g.page, "w_skill_set", [id["새벽"], null, { ...sk, eff: [e] }]);
  await g.page.goto(`/b/${board}/${world}/char?c=${id["새벽"]}`);
  await g.page.getByTestId("char-tab-skill").click();
  await g.page.getByTestId("skill-edit").click();
  const d = g.page.getByTestId("skill-set");
  await expect(d.getByTestId("eff-v")).toHaveValue("9");
  expect([await d.getByTestId("eff-sign").inputValue(), await d.getByTestId("eff2-sign").inputValue(), await d.getByTestId("eff2-stat").inputValue()]).toEqual(["-1", "1", "s1"]);
  await expect(d.getByTestId("skill-sum")).toContainText("체력 −9 + 힘");
  await d.getByTestId("eff2-part-del").click();
  await expect(d.getByTestId("skill-sum")).toHaveText("적용 결과: 체력 −9 · 고른 한 명");
  await d.getByTestId("eff-part-add").click();
  await expect(d.getByTestId("skill-sum")).toContainText("체력 −9 − 힘");
  await shot(g.page, "03-rest");
  await d.getByTestId("skill-set-go").click();
  await expect(d).toHaveCount(0);
  await door(g.page, "w_skill_del", [id["새벽"], made.id]);
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("쓰는 창: 이름을 눌러 두 명까지 골라 써요 · 한 명만 골라도 돼요 · 겹치면 한 줄에 ×2로, 다른 사람 화면에도", async ({ browser }) => {
  const [m, c] = [await person(browser, M2), await person(browser, CO, phone)];
  await open(m.page);
  await open(c.page);
  await goBond(m.page);
  const p = m.page.getByTestId("bond-pane").filter({ visible: true });
  await expect(p.getByTestId("skill-row")).toHaveCount(2);
  const names = p.getByTestId("skill-to-one");
  await expect(names).toHaveCount(2);
  await expect(p.getByTestId("skill-to-n")).toHaveText("사용 대상 — 2명까지 · 지금 0명");
  await expect(p.getByTestId("skill-use")).toBeDisabled();
  await names.filter({ hasText: "새벽" }).click();
  await names.filter({ hasText: "이슬" }).click();
  await expect(p.getByTestId("skill-to-n")).toHaveText("사용 대상 — 2명까지 · 지금 2명");
  await shot(m.page, "04-pick");
  await p.getByTestId("skill-use").click();
  await expect(log(m.page).getByTestId("skill-line")).toHaveCount(1);
  await expect(log(m.page).getByTestId("skill-line").last()).toContainText("이슬 힘 +2 · 3턴 동안");
  await expect(log(m.page).getByTestId("skill-line").last()).toContainText("새벽 힘 +2 · 3턴 동안");
  // 이슬을 빼고 새벽 한 명만
  await names.filter({ hasText: "이슬" }).click();
  await expect(p.getByTestId("skill-to-n")).toHaveText("사용 대상 — 2명까지 · 지금 1명");
  await p.getByTestId("skill-use").click();
  await expect(log(m.page).getByTestId("skill-line")).toHaveCount(2);
  await expect(effects(m.page)).toHaveText("힘 +2 · 둘러앉기 · 3턴");
  // 새벽의 화면(폰) — 실시간으로 묶인 한 줄
  await c.page.locator('[data-testid="play-tab-status"]:visible').click();
  await expect(effects(c.page)).toHaveText("힘 +4 · 둘러앉기 ×2 · 3턴");
  await shot(c.page, "05-layer-phone");
  await c.page.reload();
  await c.page.locator('[data-testid="play-tab-status"]:visible').click();
  await expect(effects(c.page), "새로 열어도 같아요").toHaveText("힘 +4 · 둘러앉기 ×2 · 3턴");
  // 아직 안 되는 효과가 든 스킬 — [쓰기]가 없고 까닭이 보여요
  await p.getByTestId("skill-row-head").filter({ hasText: "해독 시도" }).click();
  await expect(p.getByTestId("skill-why")).toContainText("아직 지원하지 않는 효과");
  await expect(p.getByTestId("skill-use")).toHaveCount(0);
  await shot(m.page, "06-later");
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("테마 넷: 여러 명 고르기 칸이 PC와 폰에서 안 넘쳐요", async ({ browser }) => {
  test.setTimeout(300_000);
  const [g, a, b] = [await person(browser, GM), await person(browser, M2), await person(browser, M2, phone)];
  await quiet(g.page);
  await g.page.goto("/");
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: unknown } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [b.page, "phone"]] as const) {
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await goBond(p);
      const pane = p.getByTestId("bond-pane").filter({ visible: true });
      await pane.getByTestId("skill-to-one").first().click();
      await pane.getByTestId("skill-to-many").scrollIntoViewIfNeeded();
      await shot(p, `10-${style}-${where}`);
      expect([await over(p, '[data-testid="bond-pane"]'), await small(p, '[data-testid="bond-pane"]'), await fits(p)], `${style} ${where}`).toEqual([[], [], true]);
    }
  }
  for (const x of [g, a, b]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});
