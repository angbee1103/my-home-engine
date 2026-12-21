import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 세계형 W3-② 화면 시험(진짜 서버 + 흉내 실시간 서버) — 주기 · 교환 카드 · 교환 수락 창 · 잠긴 물건 · 받을 것 · 시스템 연습실의 새 단추 · 테마 넷
 * 이름과 글은 지어낸 것이에요. 시스템 연습실은 이 시험의 서버에서만 열려요(WORLD_LAB).
 */
test.describe.configure({ mode: "serial" });
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

const OWNER = "pinecone";
const GM = "chestnut";
const M2 = "ginkgo";
const CO = "acorn";
const phone = { width: 390, height: 844 };
const RT = `http://127.0.0.1:${process.env.FAKE_RT_PORT ?? 54399}`;
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400); // 창이 뜨는 움직임이 끝난 뒤
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/w7-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-trd-${String(++n).padStart(16, "0")}`] : args;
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
const linked = async (page: Page) => {
  await expect(page.getByTestId("typing")).toBeAttached();
  await expect.poll(async () => ((await (await fetch(RT)).json()) as { socks: number }).socks).toBeGreaterThan(0);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
};
const open = async (page: Page) => {
  await page.goto(`/b/${board}/${world}/play?r=${hall}`);
  await expect(page.getByTestId("play")).toBeVisible();
  await linked(page);
};
const slot = (page: Page, name: string) => page.getByTestId("bag").getByRole("button", { name: new RegExp(`^${name},`) }).first();
const choose = async (page: Page, name: string) => {
  await expect(page.getByTestId("bag")).toBeVisible();
  for (let i = 0; i < 4 && !(await slot(page, name).count()); i++) await page.getByTestId("bag-next").click();
  await slot(page, name).click();
};
const toast = (page: Page) => page.getByTestId("toast");
const count = async (page: Page, char: string, item: string) => (await door<{ bag: { n: string; c: number }[] }>(page, "w_bag", [id[char]], false)).bag.filter((x) => x.n === item).reduce((a, x) => a + x.c, 0);
const card = (page: Page) => page.getByTestId("log").getByTestId("trade-card").last();

test("준비: 세계 · 두 캐릭터 · 방 · 연습 물건", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("물물 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "장터 골목", one: "물건이 오가는 골목" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("물결")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("조약돌")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "장터 입구", mode: "all", hidden: false, chars: [id["물결"], id["조약돌"]] }])).id;
  await door(g.page, "w_lab", [hall, "give", null]);
});

test("주기: 고른 물건의 [주기] · [+] 메뉴의 주기 · 교환 — 받는 쪽 가방이 바로 늘고 방 모두에게 한 줄", async ({ browser }) => {
  test.setTimeout(240_000);
  const [a, b, v] = [await person(browser, M2), await person(browser, CO), await person(browser, null)];
  for (const p of [a, b, v]) await open(p.page);
  const before = await count(a.page, "물결", "붕대");
  await choose(b.page, "붕대");
  await b.page.getByTestId("item-give").click();
  await expect(b.page.getByTestId("give-form")).toBeVisible();
  await b.page.getByTestId("give-form").getByRole("button", { name: "하나 늘리기" }).click();
  await expect(b.page.getByTestId("give-n")).toContainText("2");
  await shot(b.page, "01-give-form");
  await b.page.getByTestId("give-go").click();
  await expect(toast(b.page)).toContainText("물결에게 붕대 2개를 건넸어요");
  for (const p of [a, b, v]) await expect(p.page.getByTestId("log")).toContainText("조약돌이 물결에게 붕대 2개를 건넸어요.");
  expect(await count(a.page, "물결", "붕대")).toBe(before + 2);
  // [+] › 주기 · 교환 — 가방 목록부터 · 주고받을 수 없는 물건은 못 골라요
  await b.page.getByTestId("more").click();
  await b.page.getByTestId("give-open").click();
  await expect(b.page.getByTestId("give-list")).toBeVisible();
  await shot(b.page, "02-give-list");
  const seal = b.page.getByTestId("give-list").locator("li", { hasText: "입김 확인 도장" });
  for (let i = 0; i < 4 && !(await seal.count()); i++) await b.page.getByTestId("give-box").getByRole("button", { name: "다음 쪽" }).click();
  await expect(seal).toContainText("주고받을 수 없는 물건이에요");
  await expect(seal.getByRole("button", { name: /주기$/ })).toBeDisabled();
  await b.page.keyboard.press("Escape");
  await expect(b.page.getByTestId("give-box")).not.toBeVisible();
  for (const p of [a, b, v]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

test("교환: 카드는 두 사람 · GM에게만 · 건 물건은 잠기고 · 수락 창에서 돌려줄 것을 골라 한 번에 바뀌어요", async ({ browser }) => {
  test.setTimeout(240_000);
  const [g, a, b, v] = [await person(browser, GM), await person(browser, M2), await person(browser, CO), await person(browser, null)];
  for (const p of [g, a, b, v]) await open(p.page);
  const [band0, water0] = [await count(b.page, "조약돌", "붕대"), await count(a.page, "물결", "맑은 물")];
  await choose(b.page, "붕대");
  await b.page.getByTestId("item-trade").click();
  await b.page.getByTestId("trade-want").fill("맑은 물 하나");
  await shot(b.page, "03-trade-form");
  await b.page.getByTestId("give-go").click();
  await expect(toast(b.page)).toContainText("물결에게 교환을 신청했어요");
  for (const p of [g, a, b]) await expect(card(p.page)).toContainText("맑은 물 하나");
  await expect(v.page.getByTestId("log").getByTestId("trade-card")).toHaveCount(0);
  await expect(card(g.page).getByRole("button")).toHaveCount(0);
  await expect(card(b.page).getByTestId("trade-cancel")).toBeVisible();
  await expect(card(b.page).getByTestId("trade-ok")).toHaveCount(0);
  await shot(a.page, "04-card-to");
  // 건 쪽의 가방: 잠긴 개수 · 취소 단추(고른 칸이 그대로 열려 있어요 — 다시 누르면 닫혀요)
  await expect(b.page.getByTestId("picked")).toBeVisible();
  await expect(b.page.getByTestId("held")).toContainText("1개는 교환을 기다리는 중이라 잠겨 있어요");
  await expect(b.page.getByTestId("held-cancel")).toContainText("물결");
  await shot(b.page, "05-held");
  // 수락 — 맑은 물 1개를 돌려줘요
  await card(a.page).getByTestId("trade-ok").click();
  await expect(a.page.getByTestId("trade-pick")).toBeVisible();
  await a.page.getByTestId("trade-pick-list").getByRole("radio", { name: /맑은 물/ }).click();
  await shot(a.page, "06-pick");
  await a.page.getByTestId("trade-pick-go").click();
  await expect(toast(a.page)).toContainText("교환했어요");
  for (const p of [g, a, b]) {
    await expect(card(p.page).getByTestId("trade-st")).toHaveText("교환 완료");
    await expect(p.page.getByTestId("log")).toContainText("교환 완료 — 조약돌의 붕대 1개 ↔ 물결의 맑은 물 1개");
  }
  await expect(v.page.getByTestId("log")).not.toContainText("교환 완료");
  expect([await count(b.page, "조약돌", "붕대"), await count(a.page, "물결", "맑은 물")]).toEqual([band0 - 1, water0 - 1]);
  await shot(b.page, "07-done");
  // 거절 · 취소
  await door(b.page, "w_trade_offer", [hall, id["조약돌"], (await door<{ bag: { id: string; n: string }[] }>(b.page, "w_bag", [id["조약돌"]], false)).bag.find((x) => x.n === "붕대")!.id, id["물결"], 1, ""]);
  await expect(card(a.page).getByTestId("trade-no")).toBeVisible();
  await card(a.page).getByTestId("trade-no").click();
  for (const p of [a, b]) await expect(card(p.page).getByTestId("trade-st")).toHaveText("거절됨");
  for (const p of [g, a, b, v]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

test("받을 것: 가방이 가득일 때 맡아 두고 · 자리를 비우면 [받기] · [버리기]는 묻고 지워요", async ({ browser }) => {
  test.setTimeout(240_000);
  const [g, a] = [await person(browser, GM), await person(browser, M2)];
  for (const p of [g, a]) await open(p.page);
  await g.page.getByTestId("member").filter({ hasText: "물결" }).getByTestId("member-go").click();
  await g.page.getByTestId("lab").scrollIntoViewIfNeeded();
  await g.page.getByTestId("lab-claim").click();
  await expect(toast(g.page)).toContainText("받을 것으로");
  await expect(a.page.getByTestId("log")).toContainText("받을 것에 맡아 뒀어요");
  await expect(g.page.getByTestId("claims-open")).toBeVisible();
  await expect(a.page.getByTestId("claims-open")).toContainText("받을 것");
  await a.page.getByTestId("claims-open").click();
  const row = (name: string) => a.page.getByTestId("claim-list").locator("li", { hasText: name });
  await expect(row("낡은 열쇠")).toBeVisible();
  await expect(row("돌멩이")).toContainText("3개");
  await shot(a.page, "08-claims");
  // 가득이라 못 받아요 → 돌멩이를 버려 자리를 만들고 받아요
  await row("낡은 열쇠").getByTestId("claim-take").click();
  await expect(toast(a.page)).toContainText("가방에 자리가 모자라요");
  await a.page.keyboard.press("Escape");
  const stones = (await door<{ bag: { id: string; n: string; c: number }[] }>(a.page, "w_bag", [id["물결"]], false)).bag.filter((x) => x.n === "돌멩이").slice(0, 2);
  for (const s of stones) await door(a.page, "w_item_drop", [hall, id["물결"], s.id, 1]);
  await open(a.page);
  await a.page.getByTestId("claims-open").click();
  await row("낡은 열쇠").getByTestId("claim-take").click();
  await expect(toast(a.page)).toContainText("낡은 열쇠 1개를 받았어요");
  await expect(row("낡은 열쇠")).toHaveCount(0);
  // 버리기는 묻고
  await row("돌멩이").getByRole("button", { name: /버리기/ }).click();
  await shot(a.page, "09-claim-drop");
  await a.page.getByTestId("claim-drop-go").click();
  await expect(toast(a.page)).toContainText("버렸어요");
  await expect(row("돌멩이")).toHaveCount(0);
  // GM 쪽은 보기만
  await open(g.page);
  await g.page.getByTestId("member").filter({ hasText: "물결" }).getByTestId("member-go").click();
  if (await g.page.getByTestId("claims-open").count()) {
    await g.page.getByTestId("claims-open").click();
    await expect(g.page.getByTestId("claim-take")).toHaveCount(0);
  }
  for (const p of [g, a]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

const LOOKS = [["modern", "light"], ["sf", "teal"], ["gothic", "wine"], ["retro", "beige"]] as const;
test("테마 넷: 교환 카드 · 주기 창 · 받을 것의 모양이 서로 다르고 · PC와 폰에서 안 넘치고 · 누르는 자리 44px", async ({ browser }) => {
  test.setTimeout(300_000);
  const [g, a, b, m] = [await person(browser, GM), await person(browser, M2), await person(browser, CO), await person(browser, M2, phone)];
  const bag = await door<{ bag: { id: string; n: string }[] }>(b.page, "w_bag", [id["조약돌"]], false);
  await door(b.page, "w_trade_offer", [hall, id["조약돌"], bag.bag.find((x) => x.n === "붕대")!.id, id["물결"], 1, "무엇이든"]);
  await door(g.page, "w_lab", [hall, "claim", id["물결"]]);
  const seen = new Set<string>();
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [m.page, "phone"]] as const) {
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await expect(card(p)).toBeVisible();
      await card(p).scrollIntoViewIfNeeded();
      await shot(p, `20-${style}-${where}-card`);
      expect(await fits(p), `${style} ${where} 카드`).toBe(true);
      const over = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-k="trade"], [data-k="trade"] *')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent?.slice(0, 20)));
      expect(over, `${style} ${where}`).toEqual([]);
      const small = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-k="trade"] button')].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect()).filter((r) => Math.min(r.width, r.height) < 43.5).length);
      expect(small, `${style} ${where} 카드 단추`).toBe(0);
      // 주기 · 교환 창
      await p.getByTestId("more").click();
      await p.getByTestId("give-open").click();
      await expect(p.getByTestId("give-list")).toBeVisible();
      await shot(p, `21-${style}-${where}-give`);
      expect(await fits(p), `${style} ${where} 주기 창`).toBe(true);
      const tiny = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="give-box"] button')].filter((e) => e.offsetParent).map((e) => [e.textContent, e.getBoundingClientRect()] as const).filter(([, r]) => Math.min(r.width, r.height) < 43.5).map(([t]) => t));
      expect(tiny, `${style} ${where} 주기 창 단추`).toEqual([]);
      await p.keyboard.press("Escape");
      // 받을 것
      if (where === "phone") await p.getByRole("button", { name: "상태", exact: true }).click();
      await p.getByTestId("claims-open").click();
      await expect(p.getByTestId("claim-list")).toBeVisible();
      await shot(p, `22-${style}-${where}-claims`);
      expect(await fits(p), `${style} ${where} 받을 것`).toBe(true);
      await p.keyboard.press("Escape");
    }
    seen.add(await a.page.evaluate(() => ["trade", "claims"].map((k) => { const s = getComputedStyle(document.querySelector(`[data-k="${k}"]`)!); return [s.border, s.borderRadius, s.clipPath, s.boxShadow].join(); }).join("|")));
    if (style === "retro") expect(await a.page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-k="trade"], [data-k="claims"]')].map((e) => getComputedStyle(e).boxShadow).filter((x) => x !== "none")), "레트로는 그림자 0").toEqual([]);
  }
  expect(seen.size, "네 테마의 모양이 모두 달라요").toBe(LOOKS.length);
  for (const p of [g, a, b, m]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});
