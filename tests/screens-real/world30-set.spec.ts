import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { person } from "./helpers";

/**
 * 세계형 W9-① 화면 시험(진짜 서버 + 흉내 실시간 서버) — 세계 설정의 배경 그림 · 덮는 정도 · 칸 투명도 · 화면 효과 · 다크 컬러칩 · 알림 기본값 · 권한표 /
 * 플레이 화면의 배경 · 라이트 / 다크 버튼(PC · 폰 · 손님) · 효과가 칸 앞이어도 눌림 · 효과 끄기 · 테마 넷 × 라이트 · 다크. 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

const OWNER = "pinecone";
const GM = "chestnut";
const M2 = "ginkgo";
const phone = { width: 390, height: 844 };
const LOOKS = [["modern", "light", "teal"], ["sf", "rose", "teal"], ["gothic", "beige", "wine"], ["retro", "beige", "forest"]] as const;
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${process.env.SHOTS}/w30-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-set-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
let board = "";
let world = "";
let hall = "";
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const quiet = (page: Page) => page.route(/youtube(-nocookie)?\.com|ytimg\.com/, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
const open = async (page: Page) => {
  await quiet(page);
  await page.goto(`/b/${board}/${world}/play?r=${hall}`);
  await expect(page.getByTestId("play")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
};
const edit = async (page: Page, sec: string, sub: string) => {
  await quiet(page);
  await page.goto(`/b/${board}/${world}/edit?sec=${sec}&sub=${sub}`);
  await expect(page.getByTestId("world-settings")).toBeVisible();
};
const saveNow = async (page: Page) => {
  await page.getByTestId("world-save").click();
  await expect(page.getByTestId("toast")).toContainText("저장했어요");
};
/** 여러 색이 섞인 그림(덮는 정도 · 비침이 눈에 보이게) */
const art = () => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1c4f72"/><stop offset="0.5" stop-color="#d98a4a"/><stop offset="1" stop-color="#5b2a6e"/></linearGradient></defs><rect width="1600" height="1000" fill="url(#g)"/>${Array.from({ length: 12 }, (_, i) => `<circle cx="${70 + i * 140}" cy="${i % 2 ? 260 : 700}" r="90" fill="${i % 3 ? "#f7e7b0" : "#0e2b2a"}"/>`).join("")}</svg>`)).png().toBuffer();
type Got = { design: Record<string, unknown>; gm_side: { al: Record<string, boolean> } };
const get = (page: Page) => door<Got>(page, "w_get", [world], false);
const set = async (page: Page, to: Record<string, unknown>) => {
  const d = (await get(page)).design;
  await door(page, "w_save", [world, Object.fromEntries(Object.entries(to).map(([k, v]) => [k, { from: d[k], to: v }]))]);
};
const css = (page: Page, sel: string, prop: string) => page.locator(sel).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
const clean = (...l: { w: { errors: string[]; csp: string[] } }[]) => { for (const x of l) expect([...x.w.errors, ...x.w.csp]).toEqual([]); };

test("준비: 세계 · 캐릭터 · 방 · 글 몇 줄", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("꾸미는 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "해 질 녘 역", one: "노을이 지지 않는 간이역" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, { name: "이슬", pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } }]);
  const c = (await door<{ chars: { id: string }[] }>(g.page, "w_play", [world], false)).chars[0]!.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "대합실", mode: "all", hidden: false, chars: [c] }])).id;
  await door(g.page, "w_lab", [hall, "places", null]);
  await door(g.page, "w_lab", [hall, "blocks", null]);
  const pv = await door<{ list: { id: string; name: string }[]; room: { place: string | null } }>(g.page, "w_places", [world, hall], false);
  await door(g.page, "w_move", [hall, pv.list.find((x) => x.name === "쉼터")!.id, pv.room.place, "gm"]);
  for (const t of ["문틈으로 바람이 들어와요.", "의자 밑에 두고 간 우산이 하나 있어요. 손잡이에 이름표가 달려 있는데 글씨는 다 지워졌어요."]) await door(m.page, "w_msg_send", [hall, { t: "char", id: c }, t]);
  await door(g.page, "w_msg_send", [hall, { t: "acct" }, "막차가 떠난 지 오래된 역이에요."]);
});

test("처음 세계: 배경 · 효과 · 라이트 / 다크 버튼이 없어요", async ({ browser }) => {
  const m = await person(browser, M2);
  await open(m.page);
  await expect(m.page.getByTestId("world-backdrop")).toHaveCount(0);
  await expect(m.page.getByTestId("world-tint")).toHaveCount(0);
  expect(await css(m.page, '[data-testid="room-list"]', "background-color")).toBe("rgb(255, 255, 255)");
  clean(m);
});

test("세계 설정 › 디자인 › 배경 · 효과: 올리기 · 덮는 정도 · 투명도 · 효과 · 미리보기 · 저장 · 되돌리기", async ({ browser }) => {
  const g = await person(browser, GM);
  await edit(g.page, "design", "back");
  // 덮는 정도는 그림이 있을 때만
  await expect(g.page.getByTestId("set-bg-dim")).toHaveCount(0);
  await g.page.getByTestId("set-bg").getByRole("button", { name: "그림 고르기" }).click();
  await g.page.locator("dialog[open] input[type=file]").setInputFiles({ name: "dusk.png", mimeType: "image/png", buffer: await art() });
  await g.page.locator("dialog[open]").getByRole("button", { name: "넣기", exact: true }).click();
  await expect(g.page.getByTestId("preview-light").getByTestId("world-backdrop")).toHaveAttribute("data-img", "1");
  await expect(g.page.getByTestId("set-bg-dim").getByRole("textbox").or(g.page.getByTestId("set-bg-dim").getByRole("spinbutton"))).toHaveValue("35");
  await g.page.getByRole("button", { name: "배경 덮는 정도 늘리기" }).click();
  for (let i = 0; i < 4; i++) await g.page.getByRole("button", { name: "칸 투명도 늘리기" }).click();
  await g.page.getByTestId("fx-particles").getByRole("button", { name: "꽃잎", exact: true }).click();
  await g.page.getByTestId("set-fx-tabs").getByRole("button").last().click();
  await expect(g.page.getByTestId("fx-layer").getByRole("button")).toHaveText(["칸 뒤", "칸 앞"]);
  await g.page.getByTestId("fx-layer").getByRole("button", { name: "칸 앞" }).click();
  await shot(g.page, "01-set-back");
  await saveNow(g.page);
  await expect.poll(async () => (await get(g.page)).design).toMatchObject({ bg: { file: expect.any(String) }, bgDim: 40, bgTr: 20, fx: { p: "petal", layer: "front" }, dark: null });
  // 입자를 끄면 설정 탭이 사라지고 바뀐 것 하나 · 다시 고르면 방금 고른 자리 그대로라 바뀐 것 0
  await g.page.getByTestId("set-fx-tabs").getByRole("button").first().click();
  await g.page.getByTestId("fx-no-particle").getByRole("button").click();
  await expect(g.page.getByTestId("set-fx-tabs")).toHaveCount(0);
  await expect(g.page.getByText("바뀐 것 1개")).toBeVisible();
  await g.page.getByTestId("fx-particles").getByRole("button", { name: "꽃잎", exact: true }).click();
  await expect(g.page.getByText("바뀐 것이 없어요")).toBeVisible();
  clean(g);
});

test("세계 설정 › 테마 · 색: 다크 컬러칩 / 알림 기본값 / 권한표(PC · 폰)", async ({ browser }) => {
  const g = await person(browser, GM);
  await edit(g.page, "design", "theme");
  await expect(g.page.getByTestId("set-dark-pal")).toHaveCount(0);
  await g.page.getByTestId("set-dark").click();
  await expect(g.page.getByTestId("preview-dark")).toBeVisible();
  await g.page.getByTestId("set-dark-pal").getByRole("button").first().click();
  await shot(g.page, "02-set-dark");
  await saveNow(g.page);
  await g.page.getByTestId("set-sec-alert").click();
  await expect(g.page.getByTestId("set-al-msg")).toBeVisible();
  await g.page.getByTestId("set-al-vote").click();
  await shot(g.page, "03-set-al");
  await saveNow(g.page);
  await expect.poll(async () => (await get(g.page)).gm_side.al).toMatchObject({ msg: true, vote: false });
  await g.page.getByTestId("set-sub-perm").click();
  await expect(g.page.getByTestId("set-perm").getByRole("row")).toHaveCount(12);
  await expect(g.page.getByTestId("set-perm")).toContainText("손님도 공개 방");
  await shot(g.page, "04-set-perm");
  const p = await person(browser, GM, phone);
  for (const [sec, sub] of [["design", "back"], ["design", "theme"], ["alert", "al"], ["alert", "perm"]] as const) {
    await edit(p.page, sec, sub);
    expect(await fits(p.page), `${sec} ${sub}`).toBe(true);
    await shot(p.page, `05-phone-${sub}`);
  }
  clean(g, p);
});

test("플레이 화면(PC): 배경 · 비치는 칸 · 효과가 칸 앞이어도 눌림 · 다크로 바꾸고 새로 열어도 그대로", async ({ browser }) => {
  const m = await person(browser, M2);
  await open(m.page);
  const play = m.page.getByTestId("play");
  await expect(m.page.getByTestId("world-backdrop")).toHaveAttribute("data-img", "1");
  await expect(play.locator('[data-where="page"][data-layer="front"] canvas')).toBeVisible();
  expect(await css(m.page, '[data-testid="status"]', "background-color")).toMatch(/0\.8\)?$/);
  // 평소 바탕이 없는 진입 버튼 줄도 그림 위에서는 칸처럼
  expect(await css(m.page, '[data-testid="entry-bar"]', "background-color")).toMatch(/0\.8\)?$/);
  await expect(play).toHaveAttribute("data-tone", "light");
  await shot(m.page, "10-pc-light");
  // 효과가 칸 앞이어도 글을 쓰고 보내고 메뉴를 열어요
  await m.page.getByTestId("composer").getByRole("textbox").fill("꽃잎 사이로 보내는 글");
  await m.page.getByTestId("composer").getByRole("button", { name: "보내기" }).click();
  await expect(m.page.getByTestId("log")).toContainText("꽃잎 사이로 보내는 글");
  await m.page.getByTestId("more").click();
  await shot(m.page, "11-pc-menu");
  await m.page.keyboard.press("Escape");
  const btn = m.page.getByTestId("world-tint");
  await expect(btn).toHaveAccessibleName("다크로 보기");
  await btn.click();
  await expect(play).toHaveAttribute("data-tone", "dark");
  await expect(btn).toHaveAccessibleName("라이트로 보기");
  await shot(m.page, "12-pc-dark");
  // 지도의 핀 · 이름표도 다크에서
  await m.page.getByTestId("play-ltab-map").click();
  await expect(m.page.getByTestId("map-thumb")).toBeVisible();
  await shot(m.page, "13-pc-dark-map");
  // 새로 열 때 라이트가 잠깐도 안 보여요 — 플레이 화면이 처음 생긴 순간의 색
  await m.page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { tones: string[] }).tones = seen;
    new MutationObserver(() => {
      const t = document.querySelector('[data-testid="play"]')?.getAttribute("data-tone");
      if (t && seen.at(-1) !== t) seen.push(t);
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  await open(m.page);
  expect(await m.page.evaluate(() => (window as unknown as { tones: string[] }).tones)).toEqual(["dark"]);
  // 플레이 화면 밖은 라이트 그대로
  await m.page.goto(`/b/${board}?w=${world}`);
  await expect(m.page.getByTestId("world-intro")).toBeVisible();
  expect((await m.page.getByTestId("world-intro").evaluate((e) => getComputedStyle(e).getPropertyValue("--w-bg"))).trim()).toBe("#eef0f3");
  // 이 기기에서 화면 효과를 끄면 세계에서도 안 보여요 · 배경은 그대로
  await m.page.evaluate(() => localStorage.setItem("v2.fxOff", "1"));
  await open(m.page);
  await expect(m.page.getByTestId("world-backdrop")).toHaveAttribute("data-img", "1");
  await expect(play.locator('[data-where="page"] canvas')).toHaveCount(0);
  clean(m);
});

test("플레이 화면(폰): 라이트 / 다크는 톱니바퀴 창 · 손님은 머리줄 · 동작 줄이기면 효과 0", async ({ browser }) => {
  const m = await person(browser, M2, phone);
  await open(m.page);
  await expect(m.page.getByTestId("world-tint")).toHaveCount(0);
  await m.page.getByTestId("world-gear").click();
  await expect(m.page.getByTestId("pref-w_vote")).toBeVisible();
  // GM이 끈 투표 알림이 꺼진 채로 보여요
  await expect(m.page.getByTestId("pref-w_vote").getByRole("button").last()).toHaveAttribute("aria-pressed", "true");
  await m.page.getByTestId("pref-tint").getByRole("button", { name: "다크" }).click();
  await shot(m.page, "20-phone-gear");
  await expect(m.page.getByTestId("play")).toHaveAttribute("data-tone", "dark");
  await m.page.keyboard.press("Escape");
  await shot(m.page, "21-phone-dark");
  await m.page.getByRole("button", { name: "대화목록 열기" }).click();
  await shot(m.page, "22-phone-list");
  expect(await fits(m.page)).toBe(true);
  const o = await person(browser, null, phone);
  await o.page.emulateMedia({ reducedMotion: "reduce" });
  await open(o.page);
  await expect(o.page.getByTestId("world-tint")).toBeVisible();
  await expect(o.page.getByTestId("play").locator('[data-where="page"]')).toHaveCount(0);
  await o.page.getByTestId("world-tint").click();
  await expect(o.page.getByTestId("play")).toHaveAttribute("data-tone", "dark");
  expect(await fits(o.page)).toBe(true);
  await shot(o.page, "23-phone-guest");
  clean(m, o);
});

test("테마 넷 × 라이트 · 다크(PC · 폰) — 넘침 0", async ({ browser }) => {
  const [g, m, p] = [await person(browser, GM), await person(browser, M2), await person(browser, M2, phone)];
  await set(g.page, { bgTr: 40, bgDim: 35 });
  for (const [style, pal, dark] of LOOKS) {
    await set(g.page, { style, pal, dark: { pal: dark, cust: null } });
    for (const tone of ["light", "dark"] as const)
      for (const [who, name] of [[m, "pc"], [p, "phone"]] as const) {
        await who.page.evaluate((d) => (d ? localStorage.setItem("v2.world.dark", "1") : localStorage.removeItem("v2.world.dark")), tone === "dark");
        await open(who.page);
        await expect(who.page.getByTestId("play")).toHaveAttribute("data-tone", tone);
        await expect(who.page.getByTestId("world-backdrop")).toHaveAttribute("data-img", "1");
        expect(await fits(who.page), `${style} ${tone} ${name}`).toBe(true);
        await shot(who.page, `30-${style}-${tone}-${name}`);
      }
  }
  clean(g, m, p);
});

test("평소 바탕이 없는 줄(전투 행동 줄)도 배경 그림 위에서는 칸처럼 · 접은 진입 줄은 자국이 없어요 — 테마 넷(PC · 폰)", async ({ browser }) => {
  const [g, m, p] = [await person(browser, GM), await person(browser, M2), await person(browser, M2, phone)];
  await open(p.page);
  await p.page.getByTestId("entry-bar").getByTestId("entry-fold").click();
  expect(await css(p.page, '[data-testid="entry-bar"]', "background-color")).toBe("rgba(0, 0, 0, 0)");
  await shot(p.page, "40-phone-fold");
  await p.page.getByTestId("entry-bar").getByTestId("entry-fold").click();
  const me = (await door<{ chars: { id: string }[] }>(g.page, "w_play", [world], false)).chars[0]!.id;
  const chips = (await door<{ chips: Record<string, { id: string; name: string }[]> }>(m.page, "w_entries", [hall], false)).chips[me]!;
  await door(m.page, "w_press", [hall, chips.find((c) => c.name === "전투 · 좀비 둘")!.id, me]);
  for (const [style, pal, dark] of LOOKS) {
    await set(g.page, { style, pal, dark: { pal: dark, cust: null } });
    for (const [who, name] of [[m, "pc"], [p, "phone"]] as const) {
      await open(who.page);
      await expect(who.page.getByTestId("battle-bar")).toBeVisible();
      if (style !== "sf" || name === "phone") expect(await css(who.page, '[data-testid="battle-bar"]', "background-color"), `${style} ${name}`).toMatch(/0\.6\)?$/);
      expect(await fits(who.page), `${style} ${name}`).toBe(true);
      await shot(who.page, `41-battle-${style}-${name}`);
    }
  }
  clean(g, m, p);
});

test("다 빼면 처음 모습으로 · 다크를 비우면 버튼도 없고 라이트로", async ({ browser }) => {
  const g = await person(browser, GM);
  await edit(g.page, "design", "back");
  await g.page.getByTestId("set-bg").getByRole("button", { name: "빼기" }).click();
  await g.page.getByTestId("fx-no-particle").getByRole("button").click();
  await g.page.getByTestId("set-sub-theme").click();
  await g.page.getByTestId("set-dark").click();
  await saveNow(g.page);
  const m = await person(browser, M2);
  await m.page.evaluate(() => localStorage.setItem("v2.world.dark", "1"));
  await open(m.page);
  await expect(m.page.getByTestId("world-tint")).toHaveCount(0);
  await expect(m.page.getByTestId("play")).toHaveAttribute("data-tone", "light");
  await expect(m.page.getByTestId("world-backdrop")).toHaveCount(0);
  clean(g, m);
});
