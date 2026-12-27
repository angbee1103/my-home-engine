import { expect, test, type Page } from "@playwright/test";
import { findInBag, person } from "./helpers";

/**
 * 세계형 W8-②-나 화면 시험(진짜 서버 + 흉내 실시간 서버) — 세계 설정의 "끝에 닿으면"(변이 이름 · 유예 · 효과 · 막히는 것) · 변이(상태 칸 · 이름표 · 구경꾼도 봄) · 광기 증상 · 도달 문구 ·
 * 변이를 늦추는 약과 푸는 약(변이한 캐릭터만 고름) · 변이 전투(신청 → 수락 · 거절 · 취소 · 전투 중에 풀기 · GM은 바로) · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w27-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-mut-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, `${name} ${JSON.stringify(r).slice(0, 200)}`).toMatchObject({ ok: true });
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
const open = async (page: Page) => {
  await quiet(page);
  await page.goto(`/b/${board}/${world}/play?r=${hall}`);
  await expect(page.getByTestId("play")).toBeVisible();
  await linked(page);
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
const fights = (page: Page) => log(page).getByTestId("battle-card");
const asks = (page: Page) => log(page).getByTestId("mut-card");
const tag = (page: Page) => asks(page).last().getByTestId("mut-tag");
const status = (page: Page) => page.getByTestId("status");
const box = (page: Page) => page.getByTestId("mut-box");
const reset = (page: Page, name: string) => door(page, "w_lab", [hall, "reset", id[name]]);
const openBox = async (page: Page) => {
  await page.getByTestId("more").click();
  await page.getByTestId("mut-open").click();
  await expect(box(page)).toBeVisible();
};
/** 새벽을 변이하게 */
const mutate = async (page: Page) => {
  await pressChip(page, "변이 · 오염도 100으로");
  await expect(status(page).getByTestId("mut")).toContainText("그림자 환자");
};

test("준비: 세계 · 두 캐릭터 · 방 · 연습실", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("변이 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "검은 물가", one: "물에 비친 얼굴이 웃는 곳" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "물가 방", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  // 정신력을 끈 세계에서는 광기 시스템을 못 켜요(연습실이 켜기 전에)
  await g.page.goto(`/b/${board}/${world}/edit?sec=sys&sub=on`);
  await g.page.getByTestId("set-sys-grp").getByRole("button", { name: /더 하기/ }).click();
  await expect(g.page.getByTestId("set-sys-madness")).toBeDisabled();
  await door(g.page, "w_lab", [hall, "give", null]);
  await door(g.page, "w_lab", [hall, "blocks", null]);
});

test("세계 설정: 끝에 닿으면 — 체력에는 '아무 일 없음'이 없음 · 변이 이름을 비우면 저장이 막힘 · 유예와 효과가 저장됨(PC · 폰)", async ({ browser }) => {
  const [g, gp, m] = [await person(browser, GM), await person(browser, GM, phone), await person(browser, M2)];
  const p = g.page;
  await p.goto(`/b/${board}/${world}/edit?sec=chr&sub=bar`);
  await expect(p.getByTestId("world-settings")).toBeVisible();
  const end = p.getByTestId("rule-bar-end");
  await expect(end.getByRole("button")).toHaveText(["사망", "변이"]);
  await p.getByTestId("rule-bar").getByRole("button", { name: /오염도/ }).click();
  await expect(end.getByRole("button")).toHaveText(["사망", "변이", "아무 일 없음"]);
  await expect(end.getByRole("button", { name: "변이" })).toHaveAttribute("aria-pressed", "true"); // 연습실이 켜 둔 것
  await p.getByTestId("rule-bar-mut").fill("");
  await expect(p.getByTestId("world-settings")).toContainText("오염도 — 변이 이름을 써 주세요");
  await p.getByTestId("rule-bar-mut").fill("그림자 환자");
  await expect(p.getByTestId("world-settings")).not.toContainText("변이 이름을 써 주세요");
  await p.getByTestId("rule-bar-grace").getByRole("textbox").fill("30");
  await p.getByTestId("rule-mut-add").click();
  await expect(p.getByTestId("rule-mut-eff-2")).toBeVisible();
  await shot(p, "01-set");
  await p.getByTestId("rule-mut-eff-2").getByTestId("rule-mut-del").click();
  await expect(p.getByTestId("rule-mut-eff-2")).toHaveCount(0);
  await p.getByTestId("world-save").click();
  await expect(p.getByTestId("world-changes")).toBeDisabled();
  const bars = (await door<{ gm_side: { rules: { bars: { pol: { grace: number; mut: string; mutE: unknown[] } } } } }>(p, "w_get", [world], false)).gm_side.rules.bars;
  expect([bars.pol.grace, bars.pol.mut, bars.pol.mutE.length]).toEqual([30, "그림자 환자", 2]);
  await gp.page.goto(`/b/${board}/${world}/edit?sec=chr&sub=bar`);
  await expect(gp.page.getByTestId("world-settings")).toBeVisible();
  await gp.page.getByTestId("rule-bar").getByRole("button", { name: /오염도/ }).click();
  await gp.page.getByTestId("rule-bar-end").scrollIntoViewIfNeeded();
  await shot(gp.page, "01-set-phone");
  await gp.page.getByTestId("rule-mut-eff-1").scrollIntoViewIfNeeded();
  await shot(gp.page, "01-set-phone-b");
  expect(await fits(gp.page)).toBe(true);
  // 참여자에게는 변이 이름이 안 가요
  await m.page.goto(`/b/${board}/${world}`);
  await open(m.page);
  expect(m.w.bodies.join("")).not.toContain("그림자 환자");
  for (const x of [g, gp, m]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("변이: 상태 칸 · 이름표 · 구경꾼도 봄 · 늦추는 약과 푸는 약은 변이한 캐릭터만 고름", async ({ browser }) => {
  test.setTimeout(240_000);
  const [m, c, w] = [await person(browser, M2), await person(browser, CO), await person(browser, null)];
  for (const x of [m, c]) await open(x.page);
  await pressChip(m.page, "변이 · 치료제와 억제제 받기");
  await mutate(c.page);
  await expect(log(m.page)).toContainText("[오염도 50] 새벽 — 손등의 핏줄이 검게 비쳐요.");
  await expect(status(c.page).getByTestId("mut")).toContainText("그림자 환자");
  await expect(status(c.page).getByTestId("mut-left")).toHaveText(/^남은 유예 (30시간|29시간 5\d분)$/);
  await shot(c.page, "02-mut");
  await expect(status(m.page)).toContainText("변이 · 그림자 환자");
  await quiet(w.page);
  await w.page.goto(`/b/${board}/${world}/play?r=${hall}`);
  await expect(w.page.getByTestId("status")).toContainText("변이 · 그림자 환자");
  // 억제제 — 고르는 사람은 새벽 하나뿐
  const slot = m.page.getByTestId("bag").getByRole("button", { name: /^변이 억제제,/ }).first();
  await findInBag(m.page, slot);
  await slot.click();
  await m.page.getByTestId("item-go").click();
  const picked = m.page.getByTestId("picked");
  await expect(picked).toContainText("변이한 캐릭터 선택");
  await expect(picked.getByRole("button", { name: "새벽" })).toBeVisible();
  await expect(picked.getByRole("button", { name: /이슬/ })).toHaveCount(0);
  await shot(m.page, "03-pick");
  await picked.getByRole("button", { name: "새벽" }).click();
  await expect(status(c.page).getByTestId("mut-left")).toHaveText(/^남은 유예 3[56]시간/);
  const cure = m.page.getByTestId("bag").getByRole("button", { name: /^변이 치료제,/ }).first();
  await findInBag(m.page, cure);
  await cure.click();
  await m.page.getByTestId("item-go").click();
  await picked.getByRole("button", { name: "새벽" }).click();
  await expect(log(c.page)).toContainText("그림자 환자 해제");
  await expect(status(c.page).getByTestId("mut")).toHaveCount(0);
  // 변이한 사람이 없으면 고를 사람이 없다고
  const slot2 = m.page.getByTestId("bag").getByRole("button", { name: /^변이 억제제,/ }).first();
  await findInBag(m.page, slot2);
  if (!(await m.page.getByTestId("item-go").count())) await slot2.click();
  await m.page.getByTestId("item-go").click();
  await expect(picked).toContainText("이 방에 변이한 캐릭터 없음");
  for (const x of [m, c, w]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("광기: 정신력이 30 이하로 내려가면 증상 · 정신력 50 문구는 한 번만 · 되돌리면 풀 때까지인 증상이 풀림", async ({ browser }) => {
  const [m, c, g] = [await person(browser, M2, phone), await person(browser, CO), await person(browser, GM)];
  await reset(g.page, "새벽");
  for (const x of [m, c]) await open(x.page);
  await pressChip(c.page, "광기 · 정신력 40 깎기");
  await expect(log(c.page)).toContainText("벽 너머에서 누가 웃어요");
  await expect(status(c.page).getByTestId("mads")).toHaveCount(0);
  await pressChip(c.page, "광기 · 정신력 40 깎기");
  for (const p of [m.page, c.page]) {
    await expect(log(p)).toContainText(/\[광기\] 새벽 — (환청|불면|공포|기억 흐림):/);
    await expect(log(p)).toContainText("[정신력 50] 새벽 — 벽의 무늬가 천천히 움직이는 것 같아요.");
  }
  await expect(status(c.page).getByTestId("mads").getByRole("listitem")).toHaveCount(1);
  await expect(status(c.page).getByTestId("mads")).toContainText(/턴 남음|시간.* 남음|정신력 회복 시 해제/);
  await status(c.page).getByTestId("mads").scrollIntoViewIfNeeded();
  await shot(c.page, "04-mad");
  await pressChip(c.page, "광기 · 정신력 40 깎기"); // 0 — 또 한 번
  await expect(log(c.page).getByText(/\[광기\] 새벽/)).toHaveCount(2);
  await expect(log(c.page).getByText(/\[정신력 50\] 새벽/)).toHaveCount(1);
  // 뽑는 표 · 문구 목록 · 닿은 수치는 참여자가 받은 어디에도 없어요
  for (const x of [m, c]) expect(x.w.bodies.join("")).not.toMatch(/"met"|"madness":\{|"bars_at"|옆구리가 결려요/);
  await pressChip(c.page, "수치 되돌리기");
  await reset(g.page, "새벽");
  await expect(status(c.page).getByTestId("mads")).toHaveCount(0);
  // 연습 칸에서 증상 고르기 → 한 번 누르면 그 증상만 → 한 시간 보내기로 줄고 사라짐
  await open(g.page);
  await status(g.page).getByTestId("lab-mad-echo").click();
  await expect(g.page.getByText("이제 〈환청 · 2시간〉만 나와요", { exact: false })).toBeVisible();
  await status(g.page).getByTestId("lab-mad-echo").scrollIntoViewIfNeeded();
  await shot(g.page, "04-mad-pick");
  await pressChip(c.page, "광기 · 정신력 40 깎기");
  await expect(status(c.page).getByTestId("mads")).toContainText(/환청.*(2시간|1시간 5\d분) 남음/s);
  await status(g.page).getByTestId("member").filter({ hasText: "새벽" }).getByTestId("member-go").click();
  await expect(status(g.page).getByTestId("lab-who")).toContainText("지금 보고 있는 새벽에게만");
  await status(g.page).getByTestId("lab-hour").click();
  await expect(g.page.getByText("새벽 — 한 시간이 지났어요")).toBeVisible();
  await expect(status(c.page).getByTestId("mads")).toContainText(/(1시간|5\d분) 남음/);
  await status(g.page).getByTestId("lab-mad-any").click();
  await expect(status(c.page).getByTestId("mads")).toHaveCount(0);
  await reset(g.page, "새벽");
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("변이 전투: 변이한 캐릭터의 + 메뉴에만 · 신청 → 취소 → 다시 신청 → 거절 → 수락 → 서로 공격 → 치료제로 끝", async ({ browser }) => {
  test.setTimeout(300_000);
  const [m, c, g] = [await person(browser, M2, phone), await person(browser, CO), await person(browser, GM)];
  await reset(g.page, "새벽");
  await reset(g.page, "이슬");
  for (const x of [m, c, g]) await open(x.page);
  await pressChip(c.page, "변이 · 치료제와 억제제 받기");
  await c.page.getByTestId("more").click();
  await expect(c.page.getByTestId("heal-open")).toBeVisible();
  await expect(c.page.getByTestId("mut-open")).toHaveCount(0);
  await c.page.keyboard.press("Escape");
  await mutate(c.page);
  await openBox(c.page);
  await expect(box(c.page)).toContainText("새벽 · 변이 · 그림자 환자");
  await expect(box(c.page).getByTestId("mut-to").getByRole("button", { name: "이슬" })).toHaveAttribute("aria-pressed", "true");
  await box(c.page).getByTestId("mut-to").getByRole("button", { name: "이슬" }).click();
  await expect(box(c.page).getByTestId("mut-go")).toBeDisabled();
  await box(c.page).getByTestId("mut-to").getByRole("button", { name: "이슬" }).click();
  await shot(c.page, "05-box");
  await box(c.page).getByTestId("mut-go").click();
  for (const p of [m.page, c.page, g.page]) {
    await expect(asks(p)).toHaveCount(1);
    await expect(tag(p)).toHaveText("수락 대기 · 대답 0/1");
  }
  await expect(m.page.getByTestId("mut-yes")).toHaveText("수락 · 이슬");
  await expect(c.page.getByTestId("mut-yes")).toHaveCount(0);
  await expect(g.page.getByTestId("mut-yes")).toHaveCount(0);
  await expect(m.page.getByTestId("mut-drop")).toHaveCount(0);
  await shot(m.page, "06-ask-phone");
  await shot(c.page, "06-ask");
  expect(await fits(m.page)).toBe(true);
  await c.page.getByTestId("mut-drop").click();
  for (const p of [m.page, c.page]) await expect(tag(p)).toHaveText("신청 취소");
  await openBox(c.page);
  await box(c.page).getByTestId("mut-go").click();
  await expect(asks(m.page)).toHaveCount(2);
  await m.page.getByTestId("mut-no").click();
  for (const p of [m.page, c.page]) await expect(tag(p)).toHaveText("수락한 캐릭터 없음");
  await openBox(c.page);
  await box(c.page).getByTestId("mut-go").click();
  await expect(asks(m.page)).toHaveCount(3);
  await m.page.getByTestId("mut-yes").click();
  for (const p of [m.page, c.page, g.page]) {
    await expect(tag(p)).toHaveText("전투 시작");
    await expect(fights(p)).toHaveCount(1);
    await expect(fights(p).last()).toContainText("변이 · 그림자 환자");
  }
  // 두 쪽 모두 자기 행동 줄(상대가 하나면 고르는 칸은 안 나와요 — 보통 전투와 같게)
  await expect(act(c.page)).toHaveAttribute("aria-label", "전투 행동 · 새벽");
  await expect(act(m.page)).toHaveAttribute("aria-label", "전투 행동 · 이슬");
  await shot(c.page, "07-fight");
  await shot(m.page, "07-fight-phone");
  // 낸 사람 수에 변이한 쪽도 들어가요
  await expect(m.page.getByTestId("play")).toContainText("선택 완료 0/2");
  await act(c.page).getByTestId("battle-send").click();
  await expect(m.page.getByTestId("play")).toContainText("선택 완료 1/2");
  await act(m.page).getByTestId("battle-send").click();
  await expect(fights(m.page)).toHaveCount(2);
  await expect(fights(m.page).last()).toContainText(/새벽 → 이슬/);
  // 이슬이 치료제를 — 고를 사람은 변이한 새벽뿐
  await act(c.page).getByTestId("battle-send").click();
  await act(m.page).getByTestId("battle-tab-item").click();
  await act(m.page).getByTestId("battle-item").getByRole("combobox").fill("치료제");
  await act(m.page).getByTestId("battle-item").getByRole("option", { name: /변이 치료제/ }).first().click();
  await expect(act(m.page).getByTestId("battle-mut-to")).toContainText("새벽");
  await shot(m.page, "08-cure-phone");
  await act(m.page).getByTestId("battle-send").click();
  for (const p of [m.page, c.page]) {
    await expect(fights(p).last()).toContainText("새벽 — 변이 해제, 전투에서 빠짐");
    await expect(act(p)).toHaveCount(0);
  }
  await expect(status(c.page).getByTestId("mut")).toHaveCount(0);
  await shot(c.page, "09-freed");
  // 고른 행동은 결과가 나기 전에 남에게 안 가요(카드에는 "제출"만)
  for (const x of [m, c, g]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("GM은 수락 없이 바로 · 테마 넷(PC · 폰): 신청 카드 · 라운드 카드 · 상태 칸 — 넘침 0 · 누르는 자리", async ({ browser }) => {
  test.setTimeout(420_000);
  const [m, c, g] = [await person(browser, M2, phone), await person(browser, CO), await person(browser, GM)];
  await reset(g.page, "새벽");
  await reset(g.page, "이슬");
  for (const x of [m, c, g]) await open(x.page);
  await mutate(c.page);
  await openBox(g.page);
  await expect(box(g.page).getByTestId("mut-who").getByRole("button")).toHaveText(["새벽"]);
  await expect(box(g.page)).toContainText("수락 없이 바로 시작");
  await shot(g.page, "10-gm-box");
  const had = await fights(m.page).count();
  await box(g.page).getByTestId("mut-go").click();
  await expect(fights(m.page)).toHaveCount(had + 1);
  for (const [style, pal] of LOOKS) {
    const s = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (s.style !== style) await door(g.page, "w_save", [world, { style: { from: s.style, to: style }, pal: { from: s.pal, to: pal } }]);
    for (const [p, where] of [[c.page, "pc"], [m.page, "phone"]] as const) {
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await fights(p).last().scrollIntoViewIfNeeded();
      await shot(p, `11-${style}-${where}`);
      expect(await fits(p), `${style} ${where}`).toBe(true);
      const bad = await p.evaluate(() => {
        const all = [...document.querySelectorAll<HTMLElement>('[data-testid="mut-card"] *, [data-testid="battle-card"]:last-of-type *, [data-testid="battle-bar"] *, [data-testid="mut"] *, [data-testid="mads"] *')].filter((e) => e.offsetParent);
        return [...all.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map((e) => `넘침 ${e.textContent?.slice(0, 20)}`), ...all.filter((e) => e.tagName === "BUTTON" && e.getBoundingClientRect().height < 43.5).map((e) => `낮은 버튼 ${e.textContent?.slice(0, 20)}`)];
      });
      expect(bad, `${style} ${where}`).toEqual([]);
    }
  }
  await door(g.page, "w_run_end", [hall]);
  await expect(act(c.page)).toHaveCount(0);
  for (const x of [m, c, g]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});
