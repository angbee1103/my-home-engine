import { expect, test, type Page } from "@playwright/test";
import { findInBag, person } from "./helpers";

/**
 * 세계형 W8-① 화면 시험(진짜 서버 + 흉내 실시간 서버) — 총 · 탄환 설명과 총기 칸 · 라운드 카드 · 위 막대 · 행동 줄(쏘기 · 탄환 고르기 · 대상 · 다시 고르기 · 아이템 · 회복 · 도주) ·
 * 결과가 나기 전에는 "냈어요"만 · GM의 일시정지 · 전투 밖 회복 창 · 전멸하면 깨어남 · 세계 설정 두 칸 · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w24-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-bat-${String(++n).padStart(16, "0")}`] : args;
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
const slot = (page: Page, name: string) => page.getByTestId("bag").getByRole("button", { name: new RegExp(`^${name},`) }).first();
const act = (page: Page) => page.getByTestId("battle-bar");
const top = (page: Page) => page.getByTestId("battle-top");
const cards = (page: Page) => log(page).getByTestId("battle-card");
/** 이 라운드의 마지막 사람 — 내면 바로 결과가 나고 다음 라운드(기다림 글이 없어요) */
const sendLast = (page: Page) => act(page).getByTestId("battle-send").click();
const send = async (page: Page) => {
  await act(page).getByTestId("battle-send").click();
  await expect(act(page).getByTestId("battle-sent")).toBeVisible();
};

test("준비: 세계 · 두 캐릭터 · 방 · 연습실 · 총과 탄환 받기", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("전투 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "지하 통로", one: "발소리가 울리는 곳" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "통로 방", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "places", null]);
  await door(g.page, "w_lab", [hall, "give", null]);
  await door(g.page, "w_lab", [hall, "blocks", null]);
  // 주사위가 잘 나오면 라운드 1에 둘 다 쓰러져서(체력 25) 라운드 2를 못 봐요 — 한 번에는 안 쓰러지게
  const foe = (await door<{ rows: { id: string }[] }>(g.page, "w_list_rows", [world, { kind: "enemy", q: "비틀거리는 좀비", flt: "all", cat: "", page: 1, per: 8 }], false)).rows[0]!.id;
  const was = await door<{ d: object }>(g.page, "w_list_open", [world, foe], false);
  await door(g.page, "w_list_save", [world, { items: [{ ...was, d: { ...was.d, hp: 60 } }], cfg: {} }]);
  await open(m.page);
  await pressChip(m.page, "전투 준비");
  await expect(log(m.page)).toContainText("연습 권총");
});

test("총 · 탄환: 설명 · 총기 칸에 장착 · 탄환만으로는 못 씀", async ({ browser }) => {
  const m = await person(browser, M2);
  await open(m.page);
  await findInBag(m.page, slot(m.page, "권총 탄환"));
  await slot(m.page, "권총 탄환").click();
  const picked = m.page.getByTestId("picked");
  await expect(picked.getByTestId("arms")).toContainText("10 + 1D30 (11 ~ 40)");
  await expect(picked.getByTestId("arms")).toContainText("연습 권총");
  await expect(picked).toContainText("탄환만으로는 사용 불가");
  await expect(picked.getByTestId("item-go")).toHaveCount(0);
  await shot(m.page, "01-ammo");
  await findInBag(m.page, slot(m.page, "연습 권총"));
  await slot(m.page, "연습 권총").click();
  await expect(picked.getByTestId("arms")).toContainText("권총 탄환 · 관통탄 (지금 8발)");
  await expect(picked.getByTestId("arms")).toContainText("2 + 1D4 · 탄환이 없을 때");
  await expect(picked.getByTestId("item-go")).toHaveText("총기 칸에 장착");
  await shot(m.page, "02-gun");
  await picked.getByTestId("item-go").click();
  const gun = m.page.getByTestId("gear-slot").filter({ hasText: "총기" });
  await expect(gun).toContainText("연습 권총");
  await expect(gun).toContainText("맞는 탄환 8발");
  await shot(m.page, "03-gear");
  for (const x of [m]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("전투: 카드 · 막대 · 행동 줄 — 쏘기 · 대상 · 다시 고르기 · 결과 전에는 냈어요만 · 일시정지 · 다음 라운드", async ({ browser }) => {
  const [m, c, g] = [await person(browser, M2), await person(browser, CO), await person(browser, GM)];
  await open(m.page);
  await open(c.page);
  await open(g.page);
  await pressChip(m.page, "전투 · 좀비 둘");
  for (const p of [m.page, c.page, g.page]) {
    await expect(cards(p)).toHaveCount(1);
    await expect(top(p)).toContainText("[전투] 라운드 1");
    await expect(top(p).getByTestId("battle-left")).toContainText("선택 완료 0/2");
  }
  // GM에게는 행동 줄이 없고(원래 진입 버튼 줄) · 싸우는 두 사람에게는 진입 버튼 줄 대신 행동 줄
  await expect(act(g.page)).toHaveCount(0);
  await expect(act(m.page)).toBeVisible();
  await expect(act(c.page)).toBeVisible();
  await expect(bar(m.page)).toHaveCount(0);
  // 이슬: 총을 꼈으니 쏘기가 먼저 — 탄환을 관통탄으로 · 카드의 적을 눌러 대상
  await expect(act(m.page).getByTestId("battle-how").getByRole("button", { pressed: true })).toContainText("연습 권총 사격");
  await expect(act(m.page).getByTestId("battle-how")).toContainText("탄환 8발 보유");
  await act(m.page).getByTestId("battle-ammo").getByRole("button", { name: /관통탄/ }).click();
  await expect(act(m.page).getByTestId("battle-say")).toContainText("피해 25 + 1D10 (26 ~ 35) · 스탯 미적용 · 사격 시 관통탄 2 → 1발");
  const foe = cards(m.page).locator('button[data-k="bfo"]').first();
  await foe.click();
  await expect(foe).toHaveAttribute("aria-pressed", "true");
  await expect(act(m.page).getByTestId("battle-aim").getByRole("button", { pressed: true })).toContainText("비틀거리는 좀비 1");
  // 옆 사람 화면의 카드에는 이슬이 누구를 골랐는지 안 보여요
  await expect(cards(c.page).locator('[aria-pressed="true"]')).toHaveCount(0);
  await shot(m.page, "04-fight");
  await send(m.page);
  await expect(act(m.page).getByTestId("battle-sent")).toContainText("관통탄 · 대상 비틀거리는 좀비 1");
  for (const p of [m.page, c.page, g.page]) await expect(cards(p).getByTestId(`battle-ally-${id["이슬"]}`)).toContainText("선택 완료");
  await expect(top(g.page).getByTestId("battle-left")).toContainText("선택 완료 1/2");
  await shot(m.page, "05-sent");
  // 결과가 나기 전 — 새벽 · GM이 받은 어디에도 이슬의 행동(고른 탄환)은 없어요
  for (const x of [c, g]) expect(x.w.bodies.join("")).not.toContain('"t":"gun"');
  // 다시 고르기 → 권총 탄환
  await act(m.page).getByTestId("battle-again").click();
  await expect(act(m.page).getByTestId("battle-ammo").getByRole("button", { pressed: true })).toContainText("관통탄 2발"); // 고른 것이 그대로
  await act(m.page).getByTestId("battle-ammo").getByRole("button", { name: /권총 탄환/ }).click();
  await send(m.page);
  await expect(act(m.page).getByTestId("battle-sent")).toContainText("권총 탄환");
  // GM이 멈춤 → 둘 다 멈춘 글 · 다시 시작
  await expect(top(m.page).getByTestId("battle-pause")).toHaveCount(0);
  await top(g.page).getByTestId("battle-pause").click();
  await expect(log(c.page)).toContainText("[전투 일시정지]");
  await expect(top(c.page)).toContainText("일시정지");
  await expect(act(c.page)).toContainText("전투 일시정지 중");
  await shot(g.page, "06-pause");
  await top(g.page).getByTestId("battle-pause").click();
  await expect(act(c.page).getByTestId("battle-send")).toBeVisible();
  // 새벽: 맨손 공격 → 라운드 1 결과가 라운드 2 카드의 "지난 라운드"로 · 이슬의 탄환이 한 발 줄어요
  await sendLast(c.page);
  for (const p of [m.page, c.page, g.page]) {
    await expect(cards(p)).toHaveCount(2);
    await expect(cards(p).last().getByTestId("battle-prev")).toContainText(/이슬 → 비틀거리는 좀비 1 · 연습 권총 사격/);
    await expect(top(p)).toContainText("라운드 2");
  }
  await expect(act(m.page).getByTestId("battle-ammo").getByRole("button", { name: /권총 탄환/ })).toContainText("5발");
  // 이슬만 한 발 쐈어요 — 새벽이 받은 어디에도 이슬에게 남은 탄환 수(7발)는 없어요
  await expect(m.page.getByTestId("gear-slot").filter({ hasText: "총기" })).toContainText("맞는 탄환 7발");
  expect(m.w.bodies.join("")).toContain('"have":7');
  expect(c.w.bodies.join("")).not.toContain('"have":7');
  await expect(cards(m.page).first().locator('[data-k="bfo"]')).toHaveCount(0); // 지난 카드는 접혀요
  await shot(m.page, "07-round2");
  for (const x of [m, c, g]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("행동 줄의 아이템 · 회복 · 도주, 가방 · 회복 창은 전투 중에 막혀요 → 끝날 때까지", async ({ browser }) => {
  test.setTimeout(240_000);
  const [m, c] = [await person(browser, M2, phone), await person(browser, CO)];
  await open(m.page);
  await open(c.page);
  await act(m.page).getByTestId("battle-tab-item").click();
  // ▾를 누르면 가진 것이 전부 — 아래가 모자라면 위로 펼쳐져서 화면 안에서 스크롤(확인 2026-12-31)
  await act(m.page).getByTestId("battle-item").getByRole("button").click();
  const list = m.page.getByRole("listbox");
  await expect(list.getByRole("option").first()).toBeVisible();
  await shot(m.page, "08-item-list");
  expect(await list.evaluate((ul) => { const r = ul.getBoundingClientRect(); const x = ul.lastElementChild!.getBoundingClientRect(); const on = document.elementFromPoint(r.left + r.width / 2, r.bottom - 12); return [r.top >= 0, r.bottom <= window.innerHeight, ul.contains(on), ul.scrollHeight > ul.clientHeight + 1 || x.bottom <= r.bottom + 1]; }), "행동 줄의 틀에 안 잘려요").toEqual([true, true, true, true]);
  await act(m.page).getByTestId("battle-item").getByRole("combobox").fill("압박");
  await m.page.getByRole("option").first().click();
  await expect(act(m.page).getByTestId("battle-to")).toContainText("이슬 (나)");
  await act(m.page).getByTestId("battle-to").getByRole("button", { name: "새벽" }).click();
  await shot(m.page, "08-item-phone");
  expect(await fits(m.page)).toBe(true);
  await send(m.page);
  await expect(act(m.page).getByTestId("battle-sent")).toContainText("압박 붕대 · 새벽");
  await act(c.page).getByTestId("battle-tab-heal").click();
  await act(c.page).getByTestId("battle-heal-lv").getByRole("button").nth(1).click();
  await shot(c.page, "09-heal");
  // 전투 밖 회복 창은 까닭과 함께 막혀요
  await c.page.getByTestId("more").click();
  await c.page.getByTestId("heal-open").click();
  await expect(c.page.getByTestId("heal-box")).toContainText("행동 줄에서 회복");
  await expect(c.page.getByTestId("heal-go")).toBeDisabled();
  await c.page.keyboard.press("Escape");
  await sendLast(c.page);
  await expect(top(c.page)).toContainText("라운드 3");
  // 이제 끝날 때까지 — 이슬은 쏘고 새벽은 공격(도주 탭의 글은 보고만)
  await act(c.page).getByTestId("battle-tab-flee").click();
  await expect(act(c.page)).toContainText("≥ 9이면 도주 성공");
  await act(c.page).getByTestId("battle-tab-hit").click();
  for (let i = 0; i < 20 && (await top(m.page).count()); i++) {
    const was = await cards(m.page).count();
    for (const p of [m.page, c.page]) {
      const go = act(p).getByTestId("battle-send");
      if (await go.isVisible().catch(() => false)) await go.click().catch(() => undefined);
    }
    await expect.poll(async () => (await cards(m.page).count()) > was || (await top(m.page).count()) === 0, { timeout: 20_000 }).toBe(true);
    await m.page.waitForTimeout(700);
  }
  await expect(top(m.page)).toHaveCount(0);
  await expect(cards(m.page).last().getByTestId("battle-res")).toBeVisible();
  await expect(cards(m.page).last().getByTestId("battle-tag")).toContainText("[전투 끝]");
  await expect(log(m.page)).toContainText(/갈래예요/);
  await shot(m.page, "10-end-phone");
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("세계 설정 › 시스템 › 전투 · 회복, 판정의 전투 크리티컬 — 저장하면 그대로 남아요(PC · 폰)", async ({ browser }) => {
  const [g, gp] = [await person(browser, GM), await person(browser, GM, phone)];
  await quiet(g.page);
  await g.page.goto(`/b/${board}/${world}/edit?sec=sys&sub=battle`);
  await g.page.getByTestId("set-battle-wipe").getByRole("button", { name: "정한 장소에서 깨어남" }).click();
  const to = g.page.getByTestId("set-battle-to").getByRole("combobox");
  await to.fill("장터");
  await g.page.getByRole("option").first().click();
  await g.page.getByTestId("set-battle-log").getByRole("button", { name: "결과만" }).click();
  await shot(g.page, "11-set-battle");
  await g.page.getByTestId("set-sub-heal").click();
  await g.page.getByTestId("set-heal-where").getByRole("button", { name: "전투 밖에서만" }).click();
  await shot(g.page, "12-set-heal");
  await g.page.getByTestId("world-save").click();
  await expect(g.page.getByTestId("world-changes")).toBeDisabled();
  for (const sub of ["sys&sub=battle", "sys&sub=heal", "dice&sub=crit"]) {
    await gp.page.goto(`/b/${board}/${world}/edit?sec=${sub}`);
    await expect(gp.page.getByTestId("world-settings")).toBeVisible();
    await gp.page.waitForLoadState("networkidle");
    if (sub.endsWith("battle")) await expect(gp.page.getByTestId("set-battle-wipe").getByRole("button", { pressed: true })).toHaveText("정한 장소에서 깨어남");
    if (sub.endsWith("heal")) await expect(gp.page.getByTestId("set-heal-where").getByRole("button", { pressed: true })).toHaveText("전투 밖에서만");
    await shot(gp.page, `13-set-${sub.slice(-6)}`);
    expect(await fits(gp.page), sub).toBe(true);
  }
  for (const x of [g, gp]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("꼭 지는 전투 → 정한 장소에서 둘이 같이 깨어남 · 전투 밖 회복 창으로 회복", async ({ browser }) => {
  const [m, c] = [await person(browser, M2), await person(browser, CO)];
  await open(m.page);
  await open(c.page);
  await pressChip(m.page, "전투 · 꼭 짐");
  await expect(act(m.page)).toBeVisible();
  await expect(act(c.page)).toBeVisible();
  // 체력 회복은 "전투 밖에서만"으로 바꿨어요 — 행동 줄의 회복에는 오염도 · 정신력만
  await act(m.page).getByTestId("battle-tab-heal").click();
  await expect(act(m.page).getByTestId("battle-heal-what")).toContainText("오염도");
  await expect(act(m.page).getByTestId("battle-heal-what")).not.toContainText("체력");
  await act(m.page).getByTestId("battle-tab-hit").click();
  for (let i = 0; i < 4 && (await top(m.page).count()); i++) {
    const was = await cards(m.page).count();
    for (const p of [m.page, c.page]) {
      const go = act(p).getByTestId("battle-send");
      if (await go.isVisible().catch(() => false)) await go.click().catch(() => undefined);
    }
    await expect.poll(async () => (await cards(m.page).count()) > was || (await top(m.page).count()) === 0, { timeout: 20_000 }).toBe(true);
  }
  await expect(log(m.page)).toContainText("장터에서 의식 회복");
  await expect(log(c.page)).toContainText("전투 다음 글이에요.");
  await shot(m.page, "14-wake");
  await m.page.getByTestId("more").click();
  await m.page.getByTestId("heal-open").click();
  const b = m.page.getByTestId("heal-box");
  await b.getByTestId("heal-who").getByRole("button", { name: "새벽" }).click();
  await b.getByTestId("heal-lv").getByRole("button").nth(2).click();
  await expect(b.getByTestId("heal-say")).toContainText("지금 체력");
  await shot(m.page, "15-heal-box");
  await b.getByTestId("heal-go").click();
  await expect(log(c.page)).toContainText(/\[회복\] 이슬 → 새벽 · 체력 3단계/);
  await expect(b).toHaveCount(0);
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("테마 넷: 카드 · 막대 · 행동 줄이 PC와 폰에서 안 넘치고 누르는 자리는 44px", async ({ browser }) => {
  test.setTimeout(300_000);
  const [g, a, p2] = [await person(browser, GM), await person(browser, M2), await person(browser, CO, phone)];
  await open(a.page);
  await pressChip(a.page, "전투 · 센 적");
  await expect(act(a.page)).toBeVisible();
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [p2.page, "phone"]] as const) {
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await top(p).getByTestId("battle-go").click();
      await cards(p).last().locator('button[data-k="bfo"]').first().click();
      await shot(p, `16-${style}-${where}`);
      expect(await fits(p), `${style} ${where}`).toBe(true);
      const bad = await p.evaluate(() => {
        const all = [...document.querySelectorAll<HTMLElement>('[data-testid="battle-card"]:last-of-type *, [data-testid="battle-top"] *, [data-testid="battle-bar"] *')].filter((e) => e.offsetParent);
        return [...all.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map((e) => `넘침 ${e.textContent?.slice(0, 20)}`), ...all.filter((e) => e.tagName === "BUTTON" && e.getBoundingClientRect().height < 43.5).map((e) => `작음 ${e.textContent?.slice(0, 20)}`)];
      });
      expect(bad, `${style} ${where}`).toEqual([]);
    }
  }
  for (const p of [g, a, p2]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});
