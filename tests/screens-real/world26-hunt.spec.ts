import { expect, test, type Page } from "@playwright/test";
import { findInBag, person } from "./helpers";

/**
 * 세계형 W8-②-가 화면 시험(진짜 서버 + 흉내 실시간 서버) — 드롭(결과 카드의 줄 · 가방) · 도주 판정 카드(내 캐릭터의 단추만 · 구경하는 GM에게는 없음 · 결과 · 갈래) ·
 * GM의 〈추적자〉 창(멈추기 · 나타날 추적자 — 참여자의 메뉴에는 없음) · 위험 지역에 저절로 나타남 · 굴림 줄은 GM에게만 · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w26-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-hun-${String(++n).padStart(16, "0")}`] : args;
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
const act = (page: Page) => page.getByTestId("battle-bar");
const cards = (page: Page) => log(page).getByTestId("battle-card");
const hunts = (page: Page) => log(page).getByTestId("hunt-card");
const rollBtn = (page: Page) => hunts(page).last().getByTestId("hunt-roll");
const tag = (page: Page) => hunts(page).last().getByTestId("hunt-tag");
type Places = { list: { id: string; name: string }[]; room: { place: string | null } | null };
const places = (page: Page) => door<Places>(page, "w_places", [world, hall], false);
/** 이 방을 그 장소로 — gm = 연결과 상관없는 비상구(추적자를 안 굴려요) */
const goTo = async (page: Page, name: string, gm: boolean) => {
  const v = await places(page);
  await door(page, "w_move", [hall, v.list.find((p) => p.name === name)!.id, v.room!.place, ...(gm ? ["gm"] : [])]);
};

/** 이 방을 마당으로(이미 마당이면 그대로) */
const toYard = async (page: Page) => {
  const v = await places(page);
  if (v.list.find((p) => p.id === v.room!.place)?.name !== "실험 마당") await goTo(page, "실험 마당", true);
};

test("준비: 세계 · 두 캐릭터 · 방 · 연습실 · 드롭 재료", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("추적 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "발소리 골목", one: "뒤를 돌아보지 않는 곳" }])).id;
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
});

test("드롭: 이기면 결과 카드에 사람마다 한 줄 · 가방에 들어와요", async ({ browser }) => {
  test.setTimeout(240_000);
  const [m, c] = [await person(browser, M2), await person(browser, CO)];
  await open(m.page);
  await open(c.page);
  await pressChip(m.page, "드롭 · 배낭 멘 좀비");
  await expect(act(m.page)).toBeVisible();
  await expect(act(c.page)).toBeVisible();
  // 맨손으로 끝날 때까지(주사위는 진짜 — 라운드 수는 그때그때)
  for (let i = 1; i <= 12; i++) {
    for (const p of [m.page, c.page]) await act(p).getByTestId("battle-send").click();
    // 라운드가 넘어가는 사이에는 단추가 잠깐 없어요 — 끝난 것은 결과 줄(획득)로만 봐요
    const over = async () => /획득/.test((await cards(m.page).last().textContent()) ?? "");
    await expect.poll(async () => (await over()) || ((await cards(m.page).count()) > i && (await act(m.page).count()) > 0), { timeout: 20_000 }).toBe(true);
    if (await over()) break;
    await expect(act(c.page)).toBeVisible();
  }
  for (const p of [m.page, c.page]) {
    await expect(cards(p).last()).toContainText(/이슬 — .*압박 붕대 ×[12].* 획득/);
    await expect(cards(p).last()).toContainText(/새벽 — .*압박 붕대 ×[12].* 획득/);
  }
  await cards(m.page).last().scrollIntoViewIfNeeded();
  await shot(m.page, "01-drop");
  await findInBag(m.page, m.page.getByTestId("bag").getByRole("button", { name: /^압박 붕대,/ }).first());
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("도주 판정: 단추는 내 캐릭터에게만 · 한 명씩 결과 · 다 굴리면 갈래", async ({ browser }) => {
  const [m, c, g] = [await person(browser, M2), await person(browser, CO, phone), await person(browser, GM)];
  for (const x of [m, c, g]) await open(x.page);
  await pressChip(m.page, "추적자 · 도주만(실패하면 피해)");
  for (const p of [m.page, c.page, g.page]) {
    await expect(hunts(p)).toHaveCount(1);
    await expect(hunts(p)).toContainText("[추적자] 따라오는 발소리");
    await expect(tag(p)).toContainText("판정 완료 0/2");
    await expect(hunts(p)).toContainText("실패 시 피해");
  }
  await expect(rollBtn(m.page)).toHaveText("도주 판정 · 이슬");
  await expect(rollBtn(c.page)).toHaveText("도주 판정 · 새벽");
  await expect(rollBtn(g.page)).toHaveCount(0);
  await shot(m.page, "02-hunt");
  await shot(c.page, "02-hunt-phone");
  expect(await fits(c.page)).toBe(true);
  await rollBtn(m.page).click();
  for (const p of [m.page, c.page, g.page]) {
    await expect(tag(p)).toContainText("판정 완료 1/2");
    await expect(hunts(p).getByTestId(`hunt-ally-${id["이슬"]}`)).toContainText(/도주 (성공|실패)/);
    await expect(hunts(p).getByTestId(`hunt-ally-${id["새벽"]}`)).toContainText("판정 전");
  }
  await expect(rollBtn(m.page)).toHaveCount(0);
  await rollBtn(c.page).click();
  for (const p of [m.page, c.page, g.page]) {
    await expect(tag(p)).toHaveText(/^도주 (성공|실패)$/);
    await expect(log(p)).toContainText(/도주하면 갈래예요|지면 갈래예요/);
  }
  await shot(m.page, "03-done");
  // 따라붙음 · 확률은 참여자가 받은 어디에도 없어요
  for (const x of [m, c]) expect(x.w.bodies.join("")).not.toMatch(/따라붙음|추적자 굴림|"pct"|"fDmg"/);
  for (const x of [m, c, g]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("GM의 〈추적자〉 창 · 위험 지역에 저절로 · 굴림 줄은 GM에게만", async ({ browser }) => {
  test.setTimeout(240_000);
  const [m, c, g] = [await person(browser, M2), await person(browser, CO), await person(browser, GM)];
  for (const x of [m, c, g]) await open(x.page);
  // 참여자의 + 메뉴에는 없어요
  await m.page.getByTestId("more").click();
  await expect(m.page.getByTestId("heal-open")).toBeVisible();
  await expect(m.page.getByTestId("track-open")).toHaveCount(0);
  await m.page.keyboard.press("Escape");
  // GM: 멈추기 → 위험 지역에 가도 안 나타남
  const before = await hunts(m.page).count();
  await g.page.getByTestId("more").click();
  await g.page.getByTestId("track-open").click();
  const box = g.page.getByTestId("track-box");
  await expect(box).toContainText("이 방에서는 나타날 추적자가 없어요");
  await box.getByTestId("track-off").getByRole("button").first().click();
  await expect(box.getByTestId("track-off").getByRole("button").first()).toHaveAttribute("aria-pressed", "true");
  await expect(g.page.getByText("추적자 멈춤")).toBeVisible();
  await shot(g.page, "04-track-box");
  await g.page.keyboard.press("Escape");
  // 멈춰 둔 채로 플래그를 켜요(앞 시험에서 따라붙은 추적자가 끼어들지 않게)
  await pressChip(m.page, "추적자 · 저절로 나타나기 켜고 끄기");
  await expect(log(m.page)).toContainText("위험 지역에 들어가거나 머물면 나타나요");
  await goTo(m.page, "유독 늪", false);
  await expect(log(m.page)).toContainText("유독 늪");
  await m.page.waitForTimeout(800);
  await expect(hunts(m.page)).toHaveCount(before);
  // 다시 켜면 — 마당으로 돌아갔다가 다시 들어가면 나타나요(방금 끝난 뒤의 쉬는 굴림이 남아 있으면 한 번 더)
  await g.page.getByTestId("more").click();
  await g.page.getByTestId("track-open").click();
  await expect(box.getByTestId("track-here")).toContainText("따라오는 발소리 · 100%");
  await box.getByTestId("track-off").getByRole("button").nth(1).click();
  await expect(g.page.getByText("추적자 다시 등장")).toBeVisible();
  await shot(g.page, "05-track-here");
  await g.page.keyboard.press("Escape");
  for (let i = 0; i < 3; i++) {
    await goTo(g.page, "실험 마당", true);
    await goTo(m.page, "유독 늪", false);
    const up = await expect.poll(async () => hunts(m.page).count(), { timeout: 6_000 }).toBe(before + 1).then(() => true, () => false);
    if (up) break;
  }
  await expect(hunts(m.page)).toHaveCount(before + 1);
  await expect(log(g.page)).toContainText(/추적자 굴림 \d+ → 따라오는 발소리/);
  await expect(log(m.page)).not.toContainText("추적자 굴림");
  await shot(m.page, "06-auto");
  await expect(g.page.getByTestId("run-face")).toContainText("저절로 등장 · 도주 판정을 기다리는 중");
  await shot(g.page, "06-auto-gm");
  await rollBtn(m.page).click();
  await rollBtn(c.page).click();
  await expect(tag(m.page)).toHaveText(/^도주 (성공|실패)$/);
  for (const x of [m, c, g]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("방이 잇따라 두 번 옮겨져도 소식이 끊기지 않아요(붙는 사이에 채널이 또 바뀜 · 고침 2026-12-26)", async ({ browser }) => {
  test.setTimeout(240_000);
  const [m, c, g] = [await person(browser, M2), await person(browser, CO), await person(browser, GM)];
  await toYard(g.page);
  await open(m.page);
  // 채널에 붙는 데 1.5초 걸리는 날 — 첫 이동의 소식을 듣고 다시 붙는 동안에 두 번째 이동이 들어가요
  const slow = (ms: number) => fetch(`${RT}/slow?ms=${ms}`, { method: "POST" });
  await slow(1500);
  try {
    let k = 0;
    for (const gap of [300, 800, 1300]) {
      await goTo(g.page, "장터", true);
      await g.page.waitForTimeout(gap);
      await goTo(g.page, "실험 마당", true);
      await m.page.waitForTimeout(5000);
      const text = `들리나요 ${++k}`;
      await door(c.page, "w_msg_send", [hall, { t: "char", id: id["새벽"] }, text, {}]);
      await expect(log(m.page), `두 번째 이동까지 ${gap}ms`).toContainText(text, { timeout: 6_000 });
      await expect(m.page.getByTestId("room-place"), "머리줄의 장소").toContainText("실험 마당");
    }
  } finally {
    await slow(0);
  }
  for (const x of [m, c, g]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("테마 넷(PC · 폰): 도주 판정 카드 · 넘침 0 · 누르는 자리", async ({ browser }) => {
  test.setTimeout(300_000);
  const [m, c, g] = [await person(browser, M2), await person(browser, CO, phone), await person(browser, GM)];
  await toYard(g.page);
  await open(m.page);
  await pressChip(m.page, "추적자 · 도주만(실패하면 격리실로)");
  await rollBtn(m.page).click();
  await expect(tag(m.page)).toContainText("판정 완료 1/2");
  for (const [style, pal] of LOOKS) {
    const s = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (s.style !== style) await door(g.page, "w_save", [world, { style: { from: s.style, to: style }, pal: { from: s.pal, to: pal } }]);
    for (const [p, where] of [[m.page, "pc"], [c.page, "phone"]] as const) {
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await hunts(p).last().scrollIntoViewIfNeeded();
      await shot(p, `07-${style}-${where}`);
      expect(await fits(p), `${style} ${where}`).toBe(true);
      const bad = await p.evaluate(() => {
        const all = [...document.querySelectorAll<HTMLElement>('[data-testid="hunt-card"] *')].filter((e) => e.offsetParent);
        return [...all.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map((e) => `넘침 ${e.textContent?.slice(0, 20)}`), ...all.filter((e) => e.tagName === "BUTTON" && e.getBoundingClientRect().height < 43.5).map((e) => `작음 ${e.textContent?.slice(0, 20)}`)];
      });
      expect(bad, `${style} ${where}`).toEqual([]);
    }
  }
  // 끌려감: 실패한 사람만 격리실의 새 방으로(주사위는 진짜 — 실패가 없으면 그대로)
  await rollBtn(c.page).click();
  await expect(tag(c.page)).toHaveText(/^도주 (성공|실패)$/);
  for (const x of [m, c, g]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});
