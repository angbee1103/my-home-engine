import { expect, test, type Page } from "@playwright/test";
import { findInBag, person } from "./helpers";

/**
 * 세계형 W8-①-나 화면 시험(진짜 서버 + 흉내 실시간 서버) — 상태 칸의 상태이상(이름 · 겹 · 효과는 모두 · 푸는 아이템은 가진 사람만) · 멤버 목록의 표시 · 아이템으로 풀기 ·
 * 전투의 [스킬] 탭(여러 마리 고르기 · 도발) · 사망과 [부활하기] · [부활시키기] · 세계 설정 "사망 · 부활" · 저절로 회복 · 펫 참여 · 스킬 붙이기 창의 "쓰는 때"(PC · 폰). 이름과 글은 지어낸 것이에요.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w25-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-bod-${String(++n).padStart(16, "0")}`] : args;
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
const open = async (page: Page, room = hall) => {
  await quiet(page);
  await page.goto(`/b/${board}/${world}/play?r=${room}`);
  await expect(page.getByTestId("play")).toBeVisible();
  await expect(page.getByTestId("typing")).toBeAttached();
  await expect.poll(async () => ((await (await fetch(RT)).json()) as { socks: number }).socks).toBeGreaterThan(0);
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
const slot = (page: Page, name: string) => page.getByTestId("bag").getByRole("button", { name: new RegExp(`^${name},`) }).first();
const act = (page: Page) => page.getByTestId("battle-bar");
const top = (page: Page) => page.getByTestId("battle-top");
const cards = (page: Page) => log(page).getByTestId("battle-card");
const ails = (page: Page) => page.getByTestId("status").getByTestId("ails");
const clean = (...l: { w: { errors: string[]; csp: string[] } }[]) => { for (const x of l) expect([...x.w.errors, ...x.w.csp]).toEqual([]); };

test("준비: 세계 · 두 캐릭터 · 방 · 연습실", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("몸 상태 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "폐공장", one: "녹슨 철근이 늘어선 곳" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "철근 방", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  // 스킬 글을 적은 캐릭터는 GM이 하나를 붙인 뒤에 연습 스킬도 붙어요
  for (const c of ["이슬", "새벽"]) await door(g.page, "w_skill_set", [id[c], null, { n: "매듭 붕대", eff: [{ k: "hp", pick: "", tg: "pick", parts: [{ sign: 1, kind: "num", v: 5 }], min: null, max: null, unit: "n", dur: "now", cond: "none" }], cnt: "day", cntN: 2, cost: "none", costB: "hp", costI: "", costA: "explore", costN: 1, use: "any", stack: 5 }]);
  await door(g.page, "w_lab", [hall, "places", null]);
  await door(g.page, "w_lab", [hall, "give", null]);
  await door(g.page, "w_lab", [hall, "blocks", null]);
});

test("상태이상: 상태 칸 · 멤버 목록의 표시 · 겹 · 푸는 아이템은 가진 사람에게만 · 아이템으로 풀기", async ({ browser }) => {
  const [m, c] = [await person(browser, M2), await person(browser, CO)];
  await open(m.page);
  await open(c.page);
  await pressChip(m.page, "몸 상태 · 출혈과 골절");
  await expect(ails(m.page)).toContainText("출혈");
  await expect(ails(m.page)).toContainText("골절");
  await expect(ails(m.page)).toContainText("상처를 누르고 붕대를 감는다");
  // 옆 사람의 화면 — 멤버 목록에 표시가 바로 붙어요
  await expect(c.page.getByTestId("members").getByRole("img", { name: /상태이상: .*출혈/ })).toBeVisible();
  // 붕대가 없으니 푸는 아이템 이름은 안 나와요 → 받으면 나와요(가진 사람에게만)
  await expect(ails(m.page)).not.toContainText("압박 붕대");
  await shot(m.page, "01-ails");
  await pressChip(m.page, "몸 상태 · 약과 폭탄 받기");
  await expect(ails(m.page)).toContainText("압박 붕대");
  await pressChip(m.page, "몸 상태 · 출혈과 골절");
  await expect(ails(m.page)).toContainText(/출혈.*2/);
  await expect(ails(m.page).getByRole("listitem")).toHaveCount(2); // 골절은 안 겹쳐요
  await findInBag(m.page, slot(m.page, "압박 붕대"));
  await slot(m.page, "압박 붕대").click();
  await m.page.getByTestId("picked").getByTestId("item-go").click();
  await m.page.getByTestId("picked").getByRole("button", { name: "이슬 (나)" }).click();
  await expect(ails(m.page).getByRole("listitem")).toHaveCount(1);
  await expect(ails(m.page)).not.toContainText("출혈");
  await shot(m.page, "02-cured");
  clean(m, c);
});

test("전투의 [스킬] 탭: 고르기 · 여러 마리 · 도발 · 낸 뒤에는 냈어요만(PC · 폰)", async ({ browser }) => {
  test.setTimeout(240_000);
  const [m, c] = [await person(browser, M2), await person(browser, CO, phone)];
  await open(m.page);
  await open(c.page);
  await pressChip(m.page, "전투 · 좀비 둘");
  await expect(act(m.page)).toBeVisible();
  await expect(act(c.page)).toBeVisible();
  const pick = (p: Page, name: string) => act(p).getByTestId("battle-skill").getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await act(m.page).getByTestId("battle-tab-skill").click();
  await pick(m.page, "돌팔매");
  await expect(act(m.page).getByTestId("battle-send")).toBeDisabled(); // 맞을 적을 고르기 전
  for (const b of await act(m.page).getByTestId("battle-foes").getByRole("button").all()) await b.click();
  await expect(act(m.page).getByTestId("battle-skill-say")).toContainText("하루 3회");
  await shot(m.page, "03-skill");
  // 시스템 › 스킬 창 — 전투 중에는 버튼이 처음부터 막히고 까닭이 보여요
  await m.page.locator('[data-testid="play-ltab-sys"]:visible, [data-testid="play-tab-sys"]:visible').first().click();
  await m.page.getByTestId("sys-go-bond").filter({ visible: true }).click();
  const pane = m.page.getByTestId("bond-pane").filter({ visible: true });
  await pane.getByTestId("skill-row").filter({ hasText: "돌팔매" }).getByRole("button").first().click();
  await expect(pane.getByTestId("skill-why").first()).toHaveText("전투 중 — 입력창 위 행동 줄에서 사용");
  for (const b of await pane.getByTestId("skill-use").all()) await expect(b).toBeDisabled();
  await shot(m.page, "03b-sys-skill");
  await act(m.page).getByTestId("battle-send").click();
  await expect(act(m.page).getByTestId("battle-sent")).toContainText("스킬 · 돌팔매 · 비틀거리는 좀비 1 · 비틀거리는 좀비 2");
  // 결과가 나기 전 — 새벽이 받은 어디에도 이슬이 낸 스킬은 없어요
  await expect(cards(c.page).getByTestId(`battle-ally-${id["이슬"]}`)).toContainText("선택 완료");
  expect(c.w.bodies.join("")).not.toContain('"t":"skill"');
  await act(c.page).getByTestId("battle-tab-skill").click();
  await pick(c.page, "도발");
  await shot(c.page, "04-skill-phone");
  expect(await fits(c.page)).toBe(true);
  await act(c.page).getByTestId("battle-send").click();
  for (const p of [m.page, c.page]) {
    const prev = cards(p).last().locator('[data-testid="battle-prev"], [data-testid="battle-res"]');
    await expect(prev).toContainText('스킬 "돌팔매"');
    await expect(prev).toContainText('스킬 "도발"');
    // 연출은 전투 밖에서 쓸 때와 같은 카드로 — 결과가 든 라운드 카드보다 위에
    await expect(log(p).getByTestId("skill-line")).toHaveCount(2);
    const order = await log(p).locator('[data-testid="skill-line"], [data-testid="battle-card"]').evaluateAll((l) => l.map((e) => (e as HTMLElement).dataset.testid));
    expect(order.slice(-3)).toEqual(["skill-line", "skill-line", "battle-card"]);
    await log(p).getByTestId("skill-line").first().scrollIntoViewIfNeeded();
    await p.waitForTimeout(300);
    await shot(p, p === m.page ? "05b-cards" : "05b-cards-phone");
  }
  await shot(c.page, "05-after-phone");
  // 끝날 때까지 — 도발은 전투당 한 번이라 까닭과 함께 막혀요
  if (await top(c.page).count()) {
    await act(c.page).getByTestId("battle-tab-skill").click();
    await pick(c.page, "도발");
    await expect(act(c.page).getByTestId("battle-send")).toBeDisabled();
    for (const p of [m.page, c.page]) await act(p).getByTestId("battle-tab-hit").click().catch(() => undefined);
  }
  for (let i = 0; i < 25 && (await top(m.page).count()); i++) {
    const was = await cards(m.page).count();
    for (const p of [m.page, c.page]) {
      const go = act(p).getByTestId("battle-send");
      if (await go.isVisible().catch(() => false)) await go.click().catch(() => undefined);
    }
    await expect.poll(async () => (await cards(m.page).count()) > was || (await top(m.page).count()) === 0, { timeout: 20_000 }).toBe(true);
    await m.page.waitForTimeout(500);
  }
  await expect(top(m.page)).toHaveCount(0);
  clean(m, c);
});

test("사망 → [부활하기](본인) · 한 번 물어요 · 다른 화면에도 바로 / GM 모드의 [부활시키기]", async ({ browser }) => {
  const [m, c, g] = [await person(browser, M2), await person(browser, CO), await person(browser, GM)];
  await open(m.page);
  await open(c.page);
  await open(g.page);
  await pressChip(c.page, "몸 상태 · 쓰러지기(사망)");
  await expect(log(m.page)).toContainText(/\[사망\] 새벽/);
  const box = c.page.getByTestId("status").getByTestId("revive");
  await expect(box.getByTestId("revive-open")).toBeVisible();
  await shot(c.page, "06-dead");
  await box.getByTestId("revive-open").click();
  await expect(c.page.getByTestId("revive-ask")).toBeVisible();
  await shot(c.page, "07-ask");
  await c.page.getByTestId("revive-go").click();
  await expect(box).toHaveCount(0);
  await expect(log(m.page)).toContainText(/새벽 — 부활/);
  // 이제 "GM만" — 본인에게는 버튼 대신 까닭
  await g.page.goto(`/b/${board}/${world}/edit?sec=chr&sub=dead`);
  await g.page.getByTestId("rule-revive").getByRole("button").nth(1).click();
  await g.page.getByTestId("world-save").click();
  await expect(g.page.getByTestId("world-changes")).toBeDisabled();
  await open(c.page);
  await pressChip(c.page, "몸 상태 · 쓰러지기(사망)");
  await expect(box).toBeVisible();
  await expect(box.getByTestId("revive-open")).toHaveCount(0);
  await shot(c.page, "08-dead-gm-only");
  // 부활약은 GM만인 세계에서도 — 가방에서 사망한 사람만 고를 수 있어요
  await findInBag(m.page, slot(m.page, "부활약"));
  await slot(m.page, "부활약").click();
  const picked = m.page.getByTestId("picked");
  await picked.getByTestId("item-go").click();
  await expect(picked.getByRole("button", { name: "이슬 (나)" })).toHaveCount(0);
  await shot(m.page, "08b-syringe");
  await picked.getByRole("button", { name: "새벽" }).click();
  await expect(box).toHaveCount(0);
  clean(m, c, g);
});

test("세계 설정: 사망 · 부활 · 저절로 회복 · 펫 참여가 저장되고 폰에서 안 넘쳐요", async ({ browser }) => {
  const [g, gp] = [await person(browser, GM), await person(browser, GM, phone)];
  await quiet(g.page);
  await g.page.goto(`/b/${board}/${world}/edit?sec=chr&sub=dead`);
  await g.page.getByTestId("rule-revive").getByRole("button").nth(2).click();
  await shot(g.page, "09-set-dead");
  await g.page.getByTestId("world-save").click();
  await expect(g.page.getByTestId("world-changes")).toBeDisabled();
  for (const sub of ["chr&sub=dead", "chr&sub=bar", "sys&sub=battle"]) {
    await gp.page.goto(`/b/${board}/${world}/edit?sec=${sub}`);
    await expect(gp.page.getByTestId("world-settings")).toBeVisible();
    await gp.page.waitForLoadState("networkidle");
    if (sub.endsWith("dead")) await expect(gp.page.getByTestId("rule-revive").getByRole("button", { pressed: true })).toHaveText(await g.page.getByTestId("rule-revive").getByRole("button").nth(2).innerText());
    if (sub.endsWith("bar")) await expect(gp.page.getByTestId("rule-bar-regen")).toBeVisible();
    if (sub.endsWith("battle")) await expect(gp.page.getByTestId("set-battle-pet")).toBeVisible();
    await shot(gp.page, `10-set-${sub.slice(-6)}`);
    expect(await fits(gp.page), sub).toBe(true);
  }
  clean(g, gp);
});

test("스킬 붙이기 창: 전투 효과와 '쓰는 때' · 테마 넷에서 상태 칸과 스킬 탭이 안 넘쳐요", async ({ browser }) => {
  test.setTimeout(300_000);
  const [g, a, p2] = [await person(browser, GM), await person(browser, M2), await person(browser, M2, phone)];
  await quiet(g.page);
  await g.page.goto(`/b/${board}/${world}/char?c=${id["이슬"]}`);
  await g.page.getByTestId("char-tab-skill").click();
  await g.page.getByTestId("skill-set-open").first().click();
  const d = g.page.getByTestId("skill-set");
  await d.getByTestId("skill-set-n").fill("버티기");
  await d.getByTestId("skill-use-when").selectOption("bat");
  await shot(g.page, "11-skill-set");
  await g.page.keyboard.press("Escape");
  await open(a.page);
  await pressChip(a.page, "몸 상태 · 출혈과 골절");
  await expect(ails(a.page)).toContainText("출혈");
  await pressChip(a.page, "전투 · 센 적");
  await expect(act(a.page)).toBeVisible();
  for (const [style, pal] of LOOKS) {
    const s = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (s.style !== style) await door(g.page, "w_save", [world, { style: { from: s.style, to: style }, pal: { from: s.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [p2.page, "phone"]] as const) {
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await act(p).getByTestId("battle-tab-skill").click();
      await act(p).getByTestId("battle-skill").getByRole("button").nth(4).click();
      await shot(p, `12-${style}-${where}`);
      expect(await fits(p), `${style} ${where}`).toBe(true);
      const bad = await p.evaluate(() => {
        const all = [...document.querySelectorAll<HTMLElement>('[data-testid="battle-card"]:last-of-type *, [data-testid="battle-bar"] *, [data-testid="ails"] *, [data-testid="revive"] *')].filter((e) => e.offsetParent);
        return [...all.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map((e) => `넘침 ${e.textContent?.slice(0, 20)}`), ...all.filter((e) => e.tagName === "BUTTON" && e.getBoundingClientRect().height < 43.5).map((e) => `작음 ${e.textContent?.slice(0, 20)}`)];
      });
      expect(bad, `${style} ${where}`).toEqual([]);
    }
  }
  clean(g, a, p2);
});
