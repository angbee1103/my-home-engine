import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 세계형 W2-② 화면 시험(진짜 서버 + 흉내 실시간 서버) — 새 글이 저절로 · 쓰는 중 · 끊겼다 다시 이어지기 · 사라진 글 채우기 · 방에서 빠짐 · [실시간 확인].
 * 누가 붙고 보내나는 진짜 DB 규칙이 정해요(fakeRealtime.mjs). 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });
/** 시험마다 연 브라우저 창을 닫아요 — 안 닫으면 실시간에 붙은 창이 쌓여서 뒤의 시험이 느려져요 */
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

const OWNER = "pinecone";
const GM = "chestnut";
const M2 = "ginkgo";
const CO = "acorn";
const phone = { width: 390, height: 844 };
const RT = `http://127.0.0.1:${process.env.FAKE_RT_PORT ?? 54399}`;
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/l-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-liv-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
const rt = async (what: string) => void (await fetch(`${RT}/${what}`, { method: "POST" }));
const char = (name: string) => ({ name, pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } });
let board = "";
let world = "";
let open = "";
let shut = "";
const id: Record<string, string> = {};
const url = (r = open) => `/b/${board}/${world}/play?r=${r}`;
const msgs = (page: Page) => page.getByTestId("msg");
/** 실시간으로 이어질 때까지(이어지면 [새 글 보기]가 없고 · 쓰는 중 자리가 있어요) */
const linked = async (page: Page) => {
  await expect(page.getByTestId("typing")).toBeAttached();
  await expect.poll(async () => (await (await fetch(RT)).json() as { socks: number }).socks).toBeGreaterThan(0);
  await expect(page.getByTestId("room-fresh")).toHaveCount(0);
  // 붙은 뒤의 "놓친 글 한 번"까지 끝나게 — 문을 부르는 것이 멎을 때까지
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
};
/** 이 화면이 부른 문을 세요(묶어 부른 것은 풀어서) */
const doors = (page: Page): string[] => {
  const out: string[] = [];
  page.on("request", (r) => {
    const at = r.url().split("/api/door/")[1];
    if (at) out.push(...(at === "_batch" ? (r.postDataJSON() as { args: [string][] }).args.map(([x]) => x) : [at]));
  });
  return out;
};
const send = async (page: Page, text: string) => {
  await page.getByTestId("say").fill(text);
  await page.getByTestId("say").press("Enter");
};

test("준비: 세계 · 캐릭터 셋 · 모두 방과 참여자만 방", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("등대 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "안개 낀 등대", one: "불이 꺼지지 않는 등대" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("해무")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("소금")]);
  await door(c.page, "w_char_make", [world, null, char("등불")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  open = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "나선 계단", mode: "all", hidden: false, chars: [id["해무"], id["소금"], id["등불"]] }])).id;
  shut = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "잠긴 다락", mode: "members", hidden: false, chars: [id["해무"], id["소금"]] }])).id;
});

test("새 글이 저절로 떠요(참여자 · 폰의 손님) · 보는 쪽은 서버를 한 번도 안 부르고 · 보낸 쪽은 한 번만", async ({ browser }) => {
  const [a, b, g] = [await person(browser, M2), await person(browser, CO), await person(browser, null, phone)];
  for (const p of [a, b, g]) await p.page.goto(url()).then(() => linked(p.page));
  const [ca, cb, cg] = [doors(a.page), doors(b.page), doors(g.page)];
  await send(b.page, "발소리가 들려.");
  for (const p of [a, b, g]) await expect(msgs(p.page)).toHaveText([/발소리가 들려\./]);
  await send(a.page, "위쪽이야.");
  for (const p of [a, b, g]) await expect(msgs(p.page).last()).toContainText("위쪽이야.");
  for (let i = 0; i < 12; i++) await send(a.page, `계단 ${i}`);
  for (const p of [a, b, g]) await expect(msgs(p.page)).toHaveCount(14);
  for (const p of [a, b, g]) expect((await msgs(p.page).allInnerTexts()).slice(2).map((t) => /계단 \d+/.exec(t)![0])).toEqual(Array.from({ length: 12 }, (_, i) => `계단 ${i}`));
  expect(cg).toEqual([]);
  expect(cb).toEqual(["w_msg_send"]);
  expect(ca).toEqual(Array.from({ length: 13 }, () => "w_msg_send"));
  await shot(a.page, "01-live");
  for (const p of [a, b, g]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

test("쓰는 중: 맨 아래 줄에 이름 · 대화가 안 흔들리고 · 쉬거나 보내면 사라지고 · 자기 것은 안 보여요", async ({ browser }) => {
  const [a, b, g] = [await person(browser, M2), await person(browser, CO), await person(browser, null, phone)];
  for (const p of [a, b, g]) {
    await p.page.goto(url());
    await expect(msgs(p.page)).toHaveCount(14);
    await linked(p.page);
  }
  const y = (await msgs(a.page).last().boundingBox())!.y;
  await b.page.getByTestId("say").pressSequentially("음", { delay: 50 });
  for (const p of [a, g]) await expect(p.page.getByTestId("typing")).toHaveText("소금이 쓰는 중…");
  await expect(b.page.getByTestId("typing")).toHaveText("");
  expect((await msgs(a.page).last().boundingBox())!.y).toBe(y);
  await shot(a.page, "02-typing");
  await shot(g.page, "03-typing-phone");
  await a.page.getByTestId("say").pressSequentially("나도");
  await expect(g.page.getByTestId("typing")).toHaveText("소금, 해무가 쓰는 중…");
  await b.page.getByTestId("say").press("Enter");
  await expect(g.page.getByTestId("typing")).toHaveText("해무가 쓰는 중…");
  await a.page.getByTestId("say").fill("");
  await expect(g.page.getByTestId("typing")).toHaveText("", { timeout: 1500 });
  await a.page.getByTestId("say").pressSequentially("쉬는 중");
  await expect(g.page.getByTestId("typing")).toHaveText("해무가 쓰는 중…");
  await expect(g.page.getByTestId("typing")).toHaveText("", { timeout: 12_000 });
  expect(await g.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("끊기면 [새 글 보기]가 나오고 · 다시 이어지면 그사이의 글이 채워져요 / 실려 오다 사라진 글은 다음 글이 오면 채워요", async ({ browser }) => {
  const [a, b] = [await person(browser, M2), await person(browser, CO)];
  for (const p of [a, b]) await p.page.goto(url()).then(() => linked(p.page));
  await rt("down?on=1");
  await rt("drop");
  await send(b.page, "끊긴 사이의 글");
  await expect(a.page.getByTestId("room-fresh")).toBeVisible({ timeout: 8000 });
  await expect(msgs(a.page).last()).not.toContainText("끊긴 사이의 글");
  await shot(a.page, "04-lost");
  await rt("down?on=0");
  await expect(msgs(a.page).last()).toContainText("끊긴 사이의 글", { timeout: 40_000 });
  await expect(a.page.getByTestId("room-fresh")).toHaveCount(0);
  await expect(b.page.getByTestId("room-fresh")).toHaveCount(0, { timeout: 40_000 });

  await rt("deaf?on=1");
  await send(b.page, "사라진 글");
  await expect(msgs(b.page).last()).toContainText("사라진 글");
  await b.page.waitForTimeout(500);
  await rt("deaf?on=0");
  await send(b.page, "그다음 글");
  await expect(msgs(a.page).last()).toContainText("그다음 글");
  await expect(msgs(a.page).filter({ hasText: "사라진 글" })).toHaveCount(1);
  expect((await msgs(a.page).allInnerTexts()).slice(-2).map((t) => /사라진 글|그다음 글/.exec(t)?.[0])).toEqual(["사라진 글", "그다음 글"]);
});

test("올려 보는 중에 새 글이 저절로 와도 보던 줄이 그 자리에", async ({ browser }) => {
  const [a, b] = [await person(browser, M2, phone), await person(browser, CO)];
  for (const p of [a, b]) await p.page.goto(url()).then(() => linked(p.page));
  await a.page.getByTestId("log").evaluate((el) => (el.scrollTop = -300));
  await a.page.waitForTimeout(300);
  const spot = msgs(a.page).filter({ hasText: "계단 7" });
  const y = (await spot.boundingBox())!.y;
  await send(b.page, "아래에 붙는 글");
  await expect(msgs(a.page).last()).toContainText("아래에 붙는 글");
  expect(Math.abs((await spot.boundingBox())!.y - y)).toBeLessThan(3);
});

test("방에서 빠지면 보던 화면이 바로 바뀌고 · 그 뒤의 글은 채널로도 안 와요 / 남은 사람은 이어서 받아요", async ({ browser }) => {
  const [a, b, g] = [await person(browser, M2), await person(browser, CO), await person(browser, GM)];
  const frames: string[] = [];
  b.page.on("websocket", (s) => s.on("framereceived", (f) => void frames.push(String(f.payload))));
  for (const p of [a, b, g]) await p.page.goto(url(shut)).then(() => linked(p.page));
  await send(a.page, "다락의 글");
  await expect(msgs(b.page).last()).toContainText("다락의 글");
  await door(a.page, "w_room_chars", [shut, { remove: [id["소금"]] }]);
  await expect(b.page.getByTestId("room-name")).toHaveText("나선 계단");
  await expect(b.page.getByTestId("room-locked")).toHaveCount(1);
  await send(a.page, "빠진 뒤의 비밀");
  for (const p of [a, g]) await expect(msgs(p.page).last()).toContainText("빠진 뒤의 비밀");
  await b.page.waitForTimeout(800);
  expect(frames.join("")).toContain("다락의 글");
  expect(frames.join("") + b.w.bodies.join("")).not.toContain("빠진 뒤의 비밀");
  // 다시 넣으면 목록에 나타나요(다음에 새로 받을 때) · 이름 바꾸기와 완료는 보던 사람에게 바로
  await door(a.page, "w_room_name", [open, "꼭대기 방"]);
  await expect(b.page.getByTestId("room-name")).toHaveText("꼭대기 방");
  await door(a.page, "w_room_done", [open, true]);
  await expect(b.page.getByTestId("closed")).toContainText("완료된 대화방이에요");
  await expect(b.page.getByTestId("room-fresh")).toBeVisible();
  await door(a.page, "w_room_done", [open, false]);
});

test("제어판의 [실시간 확인]: 모두 됨 · 폰에서도 · 시험이 남긴 줄 0", async ({ browser }) => {
  const { page, w } = await person(browser, OWNER, phone);
  await page.goto("/admin/members?tab=world");
  await page.getByTestId("live-check").click();
  await expect(page.getByTestId("live-result")).toContainText("모두 맞아요", { timeout: 60_000 });
  await page.getByTestId("live-card").scrollIntoViewIfNeeded();
  await shot(page, "05-check");
  await expect(page.locator('[data-testid^="live-"][data-ok]')).toHaveCount(10);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(w.csp).toEqual([]);
});

test("열쇠 만들기 화면: 한 줄이 나오고 어디로도 안 보내요", async ({ browser }) => {
  const { page, w } = await person(browser, null);
  await page.goto("/tools/realtime-key.html");
  const sent: string[] = [];
  page.on("request", (r) => sent.push(r.url()));
  await page.getByRole("button", { name: "열쇠 만들기" }).click();
  await expect(page.getByLabel("열쇠(한 줄)")).toHaveValue(/^\{"kty":"EC","kid":"[0-9a-f-]{36}".*\}$/);
  expect(sent).toEqual([]);
  expect([...w.errors, ...w.csp]).toEqual([]);
});
