import { expect, test, type Page } from "@playwright/test";
import { solidPng } from "../screens/png";
import { person } from "./helpers";

/**
 * 세계형 W5-③-나 화면 시험(진짜 서버 + 흉내 실시간 서버) — 지도 탭의 작은 지도 · 크게 보기(확대 · 옮기기 · 핀 누르기 · 지금 방 · 1:1) ·
 * 자동 지도의 선 · "?" 핀 · 지도 그림 올리기 / 빼기 · 종류 기본 핀 · 이름표 줄이기(큰 세계 300곳) · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w13-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-map-${String(++n).padStart(16, "0")}`] : args;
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
const mapTab = async (page: Page, isPhone = false) => {
  if (isPhone) await page.getByTestId("play-tab-map").click();
  else await page.getByTestId("play-ltab-map").click();
  await expect(page.getByTestId("map")).toBeVisible();
};
const big = (page: Page) => page.getByTestId("map-big");
const artTransform = (page: Page) => big(page).getByTestId("map-art").evaluate((e) => getComputedStyle(e).transform);

test("준비: 세계 · 두 캐릭터 · 방 · 장소 연습실(핀 자리가 같이 놓여요)", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("지도 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "핀이 꽂힌 들판", one: "지도를 펼쳐 보는 곳" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "들판 방", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "places", null]);
});

test("작은 지도 → 크게 보기: 자동 지도의 선 · \"?\" 핀 · 핀을 누르면 장소 카드 · 확대 · 옮기기 · 지금 방 · 1:1", async ({ browser }) => {
  const m = await person(browser, M2);
  await open(m.page);
  await mapTab(m.page);
  const thumb = m.page.getByTestId("map-thumb");
  await expect(thumb).toBeVisible();
  // 연습실 장소 가운데 이 방에서 보이는 핀(해금 전 "?" 둘 포함 · 핀 없는 곳 · 핀 조건 전은 없음)
  await expect(thumb.getByTestId("map-dot")).not.toHaveCount(0);
  await expect(thumb.locator('[data-testid="map-dot"][data-q="1"]')).toHaveCount(2);
  await expect(thumb.locator('[data-testid="map-dot"][data-cur="1"]')).toHaveCount(1);
  await expect(thumb.getByTestId("map-line")).not.toHaveCount(0);
  await shot(m.page, "01-thumb");
  await thumb.click();
  await expect(big(m.page)).toBeVisible();
  await expect(big(m.page).getByTestId("map-zoom")).toHaveText("100%");
  // 이름표 — 핀이 24개 이하라 다 보여요 · "?"는 이름 없이
  const pins = big(m.page).getByTestId("map-pin");
  await expect(pins.filter({ hasText: "실험 마당" })).toHaveCount(1);
  await expect(pins.filter({ hasText: "비밀 연구실" })).toHaveCount(0);
  await expect(big(m.page).locator('[data-testid="map-pin"][data-q="1"]').first()).toHaveAttribute("aria-label", /아직 모르는 장소/);
  // 처음 고른 장소 = 지금 방의 장소
  await expect(big(m.page).getByTestId("map-side").getByTestId("place-card")).toContainText("실험 마당");
  await shot(m.page, "02-big");
  // 핀을 누르면 옆 칸에 그 장소 카드
  await pins.filter({ hasText: "유독 늪" }).click();
  await expect(big(m.page).getByTestId("map-side").getByTestId("place-card")).toContainText("유독 늪");
  await expect(pins.filter({ hasText: "유독 늪" })).toHaveAttribute("aria-pressed", "true");
  // 1배에서는 끌어도 안 움직여요
  const t0 = await artTransform(m.page);
  const vp = big(m.page).getByTestId("map-vp");
  const box = (await vp.boundingBox())!;
  await m.page.mouse.move(box.x + 30, box.y + box.height - 30);
  await m.page.mouse.down();
  await m.page.mouse.move(box.x + 130, box.y + box.height - 80, { steps: 5 });
  await m.page.mouse.up();
  expect(await artTransform(m.page)).toBe(t0);
  // 키우고 끌면 움직여요 · 핀 크기는 그대로
  const pinW = async () => (await pins.filter({ hasText: "실험 마당" }).locator("i").first().boundingBox())!.width;
  const w0 = await pinW();
  await big(m.page).getByTestId("map-in-z").click();
  await big(m.page).getByTestId("map-in-z").click();
  await expect(big(m.page).getByTestId("map-zoom")).toHaveText("196%");
  expect(Math.abs((await pinW()) - w0)).toBeLessThan(1.5);
  const t1 = await artTransform(m.page);
  await m.page.mouse.move(box.x + 30, box.y + box.height - 30);
  await m.page.mouse.down();
  await m.page.mouse.move(box.x + 90, box.y + box.height - 60, { steps: 5 });
  await m.page.mouse.up();
  expect(await artTransform(m.page)).not.toBe(t1);
  await shot(m.page, "03-zoom");
  await big(m.page).getByTestId("map-here-z").click();
  await expect(big(m.page).getByTestId("map-side").getByTestId("place-card")).toContainText("실험 마당");
  await big(m.page).getByTestId("map-reset-z").click();
  await expect(big(m.page).getByTestId("map-zoom")).toHaveText("100%");
  await expect(big(m.page).getByTestId("map-out-z")).toBeDisabled();
  for (let i = 0; i < 6; i++) if (await big(m.page).getByTestId("map-in-z").isEnabled()) await big(m.page).getByTestId("map-in-z").click();
  await expect(big(m.page).getByTestId("map-zoom")).toHaveText("400%");
  await expect(big(m.page).getByTestId("map-in-z")).toBeDisabled();
  // 핀 위에서 누르기는 끌기가 아니에요 — 크게 보기에서 [옮기기] 확인 창이 그 위에 떠요
  await big(m.page).getByTestId("map-reset-z").click();
  await pins.filter({ hasText: "약초밭" }).click();
  await big(m.page).getByTestId("map-side").getByTestId("place-move").click();
  await expect(m.page.getByTestId("move-ask")).toBeVisible();
  await m.page.getByTestId("move-ask").getByRole("button", { name: "취소" }).click();
  await m.page.keyboard.press("Escape");
  await expect(big(m.page)).toHaveCount(0);
  expect([...m.w.errors, ...m.w.csp]).toEqual([]);
});

test("세계 설정 › 시스템 › 지도: 지도 그림을 올리면 그림 위 핀(선 없음) · 빼면 자동 지도 · 종류 기본 핀", async ({ browser }) => {
  const g = await person(browser, GM);
  await quiet(g.page);
  await g.page.goto(`/b/${board}/${world}/edit?sec=sys&sub=map`);
  const pins = g.page.getByTestId("set-map-pins");
  await expect(pins.getByTestId("set-pin-s-normal")).toHaveValue("circle");
  await expect(pins.getByTestId("set-pin-s-camp")).toHaveValue("square");
  await expect(pins.getByTestId("set-pin-s-danger")).toHaveValue("diamond");
  await pins.getByTestId("set-pin-s-normal").selectOption("cross");
  await g.page.getByTestId("set-map-pic").getByRole("button", { name: "그림 고르기" }).click();
  await g.page.locator("dialog[open] input[type=file]").setInputFiles({ name: "field.png", mimeType: "image/png", buffer: solidPng(900, 600, [150, 170, 120]) });
  await g.page.locator("dialog[open]").getByRole("button", { name: "넣기", exact: true }).click();
  await shot(g.page, "04-set-map");
  await g.page.getByTestId("world-save").click();
  await expect(g.page.getByTestId("toast")).toContainText("저장했어요");
  const m = await person(browser, M2);
  await open(m.page);
  await mapTab(m.page);
  const thumb = m.page.getByTestId("map-thumb");
  await expect(thumb.getByTestId("map-art")).toHaveCSS("background-image", /url\(/);
  await expect(thumb.getByTestId("map-line")).toHaveCount(0);
  // 일반 장소(실험 마당)는 십자 동그라미로
  await expect(thumb.locator('[data-testid="map-dot"][data-cur="1"] > i').first()).toHaveAttribute("data-s", "cross");
  await thumb.click();
  await expect(big(m.page).getByTestId("map-art")).toHaveCSS("background-image", /url\(/);
  // 그림 비율(3 : 2) 그대로
  const art = (await big(m.page).getByTestId("map-art").boundingBox())!;
  expect(Math.abs(art.width / art.height - 1.5)).toBeLessThan(0.02);
  await shot(m.page, "05-big-pic");
  await m.page.keyboard.press("Escape");
  // 빼면 자동 지도
  await g.page.getByTestId("set-map-pic").getByRole("button", { name: "빼기" }).click();
  await g.page.getByTestId("set-map-pins").getByRole("button", { name: "처음 색 · 모양으로" }).click();
  await g.page.getByTestId("world-save").click();
  await expect(g.page.getByTestId("toast")).toContainText("저장했어요");
  await open(m.page);
  await mapTab(m.page);
  await expect(m.page.getByTestId("map-thumb").getByTestId("map-art")).toHaveAttribute("data-auto", "1");
  await expect(m.page.getByTestId("map-thumb").getByTestId("map-line")).not.toHaveCount(0);
  for (const p of [g, m]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

test("테마 넷 · PC · 폰: 작은 지도 · 크게 보기 · 넘침 없음 · 레트로는 그림자 0", async ({ browser }) => {
  const [g, a, p2] = [await person(browser, GM), await person(browser, M2), await person(browser, M2, phone)];
  await open(g.page);
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [p2.page, "phone"]] as const) {
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await mapTab(p, where === "phone");
      await expect(p.getByTestId("map-thumb")).toBeVisible();
      await shot(p, `06-${style}-${where}-thumb`);
      expect(await fits(p), `${style} ${where}`).toBe(true);
      await p.getByTestId("map-thumb").click();
      await expect(big(p)).toBeVisible();
      await big(p).getByTestId("map-pin").filter({ hasText: "쉼터" }).click();
      await expect(big(p).getByTestId("map-side").getByTestId("place-card")).toContainText("쉼터");
      await shot(p, `07-${style}-${where}-big`);
      expect(await fits(p), `${style} ${where} 크게`).toBe(true);
      // 누르는 칸은 손가락 크기
      const small = await big(p).getByTestId("map-pin").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.width < 43.5 || r.height < 43.5).length);
      expect(small, `${style} ${where} 누르는 칸`).toBe(0);
      if (style === "retro") expect(await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="map-big"] *, [data-testid="map-thumb"] *')].filter((e) => getComputedStyle(e).boxShadow !== "none").length), "레트로 그림자 0").toBe(0);
      await p.keyboard.press("Escape");
    }
  }
  for (const p of [g, a, p2]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

test("큰 세계 300곳: 크게 보기 첫 화면은 지금 장소 근처로 확대 · 핀이 많으면 이름표를 줄이고 확대하면 늘어요", async ({ browser }) => {
  const g = await person(browser, GM);
  await open(g.page);
  // 새 세계 하나를 따로 만들어요(이 세계에는 연습실 장소가 있어서 300곳이 다 안 들어가요 — 바깥 장소를 줄여 놓아요)
  const made = await door<{ n: number }>(g.page, "w_lab", [hall, "bigworld", "s300"]);
  expect(made.n).toBeLessThanOrEqual(300);
  const rooms = (await door<{ rooms: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).rooms;
  const r1 = rooms.find((r) => r.name === "큰 세계 방 1")!;
  await open(g.page, r1.id);
  await mapTab(g.page);
  await g.page.getByTestId("map-thumb").click();
  await expect(big(g.page)).toBeVisible();
  await expect(big(g.page).getByTestId("map-zoom")).not.toHaveText("100%");
  await shot(g.page, "08-big-300-first");
  await big(g.page).getByTestId("map-reset-z").click();
  await expect(big(g.page)).toContainText("이름표는 지금 방 · 고른 핀 · 내 방이 있는 곳만");
  const labels = () => big(g.page).locator('[data-testid="map-pin"] [data-k="chip"]').count();
  const few = await labels();
  expect(few).toBeLessThan(10);
  await shot(g.page, "09-big-300-all");
  for (let i = 0; i < 4; i++) await big(g.page).getByTestId("map-in-z").click();
  await big(g.page).getByTestId("map-here-z").click();
  expect(await labels()).toBeGreaterThan(few);
  await shot(g.page, "10-big-300-zoom");
  await g.page.keyboard.press("Escape");
  await door(g.page, "w_lab", [hall, "bigworld", null]);
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});
