import { expect, test, type Page } from "@playwright/test";
import { solidPng } from "../screens/png";
import { person, worldBoard } from "./helpers";

/**
 * 세계형 W9-③ 장소 · 지도 편집의 화면 시험(진짜 서버) — 목록 · 고치는 칸 · 핀 옮기기 · 지역 · 지도 · 공통 · 겹침 · 덜 채움 · 목록 관리에서 새 장소 /
 * 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

const OWNER = "pinecone";
const GM = "chestnut";
const M2 = "ginkgo";
const phone = { width: 390, height: 844 };
const LOOKS = [["modern", "light"], ["sf", "teal"], ["gothic", "wine"], ["retro", "beige"]] as const;
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS}/w35-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-ped-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
let board = "";
let world = "";
let hall = "";
const id: Record<string, string> = {};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const go = async (page: Page, to: string) => {
  await page.route(/youtube(-nocookie)?\.com|ytimg\.com/, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
  await page.goto(to);
  await page.waitForLoadState("networkidle");
};
type Open = { id: string; n: string; draft: boolean; d: Record<string, unknown> & { pin: { x: number; y: number; z: number }; links: { p: string; d: string }[]; area?: string } };
type Base = { places: Open[]; map: { start: string; linkOnly: boolean }; base: { flags: { n: string }[] } };
const base = (page: Page) => door<Base>(page, "w_place_base", [world], false);
const placeN = async (page: Page, name: string) => (await base(page)).places.find((p) => p.n === name)!;
const desk = async (page: Page, name?: string) => {
  await go(page, `/b/${board}/${world}/places`);
  await expect(page.getByTestId("place-rows")).toBeVisible();
  if (name) await pick(page, name);
};
const pick = async (page: Page, name: string) => {
  await page.getByTestId("place-q").fill(name);
  await page.getByTestId("place-item").filter({ hasText: name }).first().click();
};
const save = async (page: Page) => {
  await page.getByTestId("place-save").click();
  await expect(page.getByTestId("toast").filter({ hasText: "저장" }).first()).toBeVisible();
  await expect(page.getByTestId("place-changes")).toBeDisabled(); // 바뀐 것 0 = 저장이 끝남
};
const tab = (page: Page, k: string) => page.getByTestId(`place-tab-${k}`).click();

/** 화면 밖으로 나간 것 · 칸 안에서 옆으로 밀리는 것(틀이 넘침을 가려서 fits만으로는 안 보여요) */
const wide = (page: Page) => page.locator("main").evaluate((root) => [...root.querySelectorAll<HTMLElement>("*")].flatMap((e) => {
  const r = e.getBoundingClientRect();
  if (!r.width || getComputedStyle(e).visibility === "hidden") return [];
  const side = ["auto", "scroll"].includes(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1;
  return r.right > window.innerWidth + 1 || side ? [`${e.tagName} ${(e.textContent || "").slice(0, 20)}`] : [];
}).slice(0, 5));

const small = (page: Page, sel: string) => page.locator(sel).evaluate((root) => [...root.querySelectorAll("button, select, input")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height < 40; }).map((e) => (e.textContent || e.getAttribute("aria-label") || e.tagName).slice(0, 20)));

test("준비: 세계 · 캐릭터 · 방 · 장소 연습실", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  board = await worldBoard(o.page, "지도를 그리는 세계");
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "소금 내음 부두", one: "등대까지 걸어서 십 분" }])).id;
  await door(g.page, "w_save", [world, { approve: { from: "need", to: "auto" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, { name: "이슬", pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } }]);
  for (const c of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[c.name] = c.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "객실", mode: "all", hidden: false, chars: [id["이슬"]] }])).id;
  await door(g.page, "w_lab", [hall, "places", null]);
});

test("테마 넷 · PC · 폰: 목록 · 고치는 칸 · 지도 · 넘침 없음", async ({ browser }) => {
  test.setTimeout(240_000);
  const [g, p] = [await person(browser, GM), await person(browser, GM, phone)];
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    await desk(g.page, "격리실");
    await shot(g.page, `90-${style}-pc`);
    for (const t of ["in", "open", "move", "eff", "pin", "uses"]) {
      await tab(g.page, t);
      if (style === "modern") await shot(g.page, `91-tab-${t}`);
      expect([await fits(g.page), await wide(g.page), await small(g.page, '[data-testid="world-places"]')], `${style} ${t}`).toEqual([true, [], []]);
    }
    await g.page.getByTestId("place-cfg").click();
    await shot(g.page, `92-${style}-cfg`);
    await desk(p.page);
    await shot(p.page, `93-${style}-phone-list`);
    await pick(p.page, "격리실");
    await shot(p.page, `94-${style}-phone-edit`);
    await p.page.getByTestId("gm-side-pv").click();
    await shot(p.page, `95-${style}-phone-map`);
    expect([await fits(p.page), await wide(p.page), await small(p.page, '[data-testid="world-places"]')], `${style} phone`).toEqual([true, [], []]);
    await p.page.getByTestId("map-big-open").click();
    await shot(p.page, `96-${style}-phone-big`);
    expect([await fits(p.page), await small(p.page, "dialog[open]")], `${style} phone big`).toEqual([true, []]);
  }
  for (const x of [g, p]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("새 장소: 이름 · 지문 · 종류 · 연결(그 자리에서 새 장소) · 핀 옮기기 · 끌기 · 저장 → 참여자 지도 · 덜 채운 장소는 안 보임", async ({ browser }) => {
  const g = await person(browser, GM);
  const p = g.page;
  await desk(p);
  await p.getByTestId("place-add").click();
  await p.getByTestId("lf-n").fill("등대 전망대");
  await p.getByTestId("lf-kind").getByRole("button", { name: "베이스캠프" }).click();
  // 배경 그림
  await p.getByTestId("lf-bg").getByRole("button", { name: "그림 고르기" }).click();
  await p.locator("dialog[open] input[type=file]").setInputFiles({ name: "sea.png", mimeType: "image/png", buffer: solidPng(1200, 700, [70, 90, 120]) });
  await p.locator("dialog[open]").getByRole("button", { name: "넣기", exact: true }).click();
  await expect(p.getByTestId("lf-bg").getByRole("button", { name: "빼기" })).toBeVisible();
  await tab(p, "in");
  await p.getByTestId("lf-text").fill("바람이 유리창을 두드린다.");
  await tab(p, "move");
  await p.getByRole("button", { name: "+ 연결 더하기" }).click();
  const to = p.getByTestId("lf-links-row").first().getByRole("combobox").first();
  await to.fill("실험");
  await p.getByRole("option", { name: "실험 마당" }).click();
  await p.getByRole("button", { name: "+ 연결 더하기" }).click();
  await p.getByTestId("lf-links-row").nth(1).getByRole("combobox").first().fill("나선 계단");
  await p.getByTestId("pick-make").click();
  await expect(p.getByTestId("place-item").filter({ hasText: "등대 전망대" })).toContainText("새로"); // 새 장소가 있는 쪽으로 넘어가요
  await p.getByTestId("place-q").fill("나선");
  await expect(p.getByTestId("place-item").filter({ hasText: "나선 계단" })).toContainText("덜 채움");
  await p.getByTestId("place-q").fill("");
  await expect(p.getByTestId("place-reach")).toContainText("실험 마당 · 나선 계단");
  // 핀 옮기기 → 지도의 왼쪽 위를 눌러요
  await p.getByTestId("map-move").click();
  const vp = (await p.getByTestId("map-vp").boundingBox())!;
  const art = (await p.getByTestId("map-art").boundingBox())!;
  await p.mouse.click(art.x + art.width * 0.3, art.y + art.height * 0.8);
  await expect(p.getByTestId("map-at")).toContainText("가로 30% · 세로 80%");
  await p.getByTestId("mp-x+").click();
  await p.getByTestId("mp-z+").click();
  await expect(p.getByTestId("map-at")).toContainText("가로 31% · 세로 80% · 크기 110%");
  // 끌어 놓기
  const pin = p.getByTestId("map-pin").filter({ hasText: "등대 전망대" });
  const b = (await pin.boundingBox())!;
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width / 2 + art.width * 0.1, b.y + b.height / 2, { steps: 6 });
  await p.mouse.up();
  await expect(p.getByTestId("map-at")).toContainText("가로 41% · 세로 80%");
  expect(vp.width).toBeGreaterThan(300);
  await expect(p.getByTestId("place-changes")).toContainText("2");
  await shot(p, "01-new");
  await save(p);
  await expect(p.getByTestId("lf-links-row")).toHaveCount(2); // 새 번호로 바뀌어도 그 장소 · 그 탭 그대로
  const now = await placeN(p, "등대 전망대");
  expect([now.draft, now.d.kind, now.d.pin.x, now.d.pin.y, now.d.pin.z, now.d.links.length]).toEqual([false, "camp", 41, 80, 110, 2]);
  expect((await placeN(p, "나선 계단")).draft).toBe(true);
  // 참여자의 지도 — 새 장소는 보이고 덜 채운 장소는 없는 것처럼
  const m = await person(browser, M2);
  await go(m.page, `/b/${board}/${world}/play?r=${hall}`);
  await m.page.getByTestId("play-ltab-map").click();
  await m.page.getByTestId("map-thumb").click();
  await expect(m.page.getByTestId("map-big")).toContainText("등대 전망대");
  await expect(m.page.locator("body")).not.toContainText("나선 계단");
  await m.page.keyboard.press("Escape");
  // 그 장소로 옮기면 배경이 그 장소의 그림으로
  const yard = (await base(p)).places.find((x) => x.n === "실험 마당")!.id;
  await door(m.page, "w_move", [hall, now.id, yard, "char"]);
  await go(m.page, `/b/${board}/${world}/play?r=${hall}`);
  await expect(m.page.getByTestId("world-backdrop")).toHaveAttribute("data-img", "1");
  await shot(m.page, "02-back");
  await door(p, "w_move", [hall, yard, now.id, "gm"]);
  for (const x of [g, m]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("지역: 만들기 · 안쪽 지도에서 새 장소 · 처음 장소 · 저장 · 쓰는 곳이 있으면 지우기 막힘", async ({ browser }) => {
  const g = await person(browser, GM);
  const p = g.page;
  await desk(p);
  await p.getByTestId("place-add-area").click();
  await p.getByTestId("lf-n").fill("가라앉은 배");
  await expect(p.getByTestId("place-stuck")).toContainText("안쪽 장소가 없어");
  await p.getByTestId("map-into").click();
  await expect(p.getByTestId("place-map")).toContainText("바깥 지도 › 가라앉은 배");
  await p.getByTestId("place-add").click();
  await p.getByTestId("lf-n").fill("기관실");
  // 지문은 꼭 — 비어 있으면 그 탭이 붉게
  await expect(p.getByTestId("place-tab-in")).toHaveAttribute("data-bad", "1");
  await shot(p, "03-bad");
  await tab(p, "in");
  await p.getByTestId("lf-text").fill("멈춘 톱니마다 소금이 앉았다.");
  await tab(p, "base");
  await expect(p.getByTestId("lf-area").getByRole("combobox")).toHaveValue("가라앉은 배");
  // 처음 장소는 비워 두면 안쪽 첫 장소 — 고칠 것이 아니에요(확인 2026-12-31)
  await pick(p, "가라앉은 배");
  await expect(p.getByTestId("place-tab-base")).not.toHaveAttribute("data-bad", "1");
  await expect(p.getByTestId("place-card-pv")).toContainText("기관실");
  await expect(p.getByTestId("lf-area_start").getByRole("combobox")).toHaveAttribute("placeholder", "첫 장소");
  await p.getByTestId("lf-area_start").getByRole("combobox").fill("기관");
  await p.getByRole("option", { name: "기관실" }).click();
  await tab(p, "move");
  await p.getByRole("button", { name: "+ 연결 더하기" }).click();
  await p.getByTestId("lf-links-row").first().getByRole("combobox").first().fill("실험");
  await p.getByRole("option", { name: "실험 마당" }).click();
  await expect(p.getByTestId("place-stuck")).toContainText("바깥으로 나올 길이 없는");
  await pick(p, "기관실");
  await tab(p, "move");
  await p.getByTestId("lf-can_exit").getByRole("button", { name: "켬" }).click();
  await shot(p, "03-area");
  await save(p);
  const area = await placeN(p, "가라앉은 배");
  expect((await placeN(p, "기관실")).d.area).toBe(area.id);
  await pick(p, "실험 마당");
  await tab(p, "move");
  await p.getByTestId("place-reach").getByRole("button", { name: "가라앉은 배 (오가기)" }).click();
  await expect(p.getByTestId("lf-links-row")).toHaveCount(1);
  // 고른 지역의 핀을 한 번 더 누르면 안쪽 지도 · 끌어 놓은 것은 누름이 아니에요
  const pin = p.getByTestId("map-pin").filter({ hasText: "가라앉은 배" });
  const box = (await pin.boundingBox())!;
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 4 });
  await p.mouse.up();
  await expect(p.getByTestId("place-changes")).toBeEnabled();
  await expect(p.getByTestId("map-to-out")).toHaveCount(0);
  await pin.click();
  await expect(p.getByTestId("map-to-out")).toBeVisible();
  await p.getByTestId("map-to-out").click();
  await p.getByTestId("place-undo").click();
  await pick(p, "가라앉은 배");
  await expect(p.getByTestId("place-stuck")).toHaveCount(0);
  await p.getByTestId("place-del").click();
  await expect(p.getByTestId("place-stop")).toBeVisible();
  await expect(p.getByTestId("place-uses")).toContainText("안쪽 장소 · 기관실");
  await shot(p, "04-uses");
  // 안쪽 장소를 먼저 지우면 지울 수 있어요
  await pick(p, "기관실");
  await tab(p, "uses");
  await expect(p.getByTestId("place-uses")).toContainText("장소의 조건 · 가라앉은 배");
  await pick(p, "가라앉은 배");
  await tab(p, "base");
  await p.getByRole("button", { name: "처음 장소 비우기" }).click();
  await pick(p, "기관실");
  await p.getByTestId("place-del").click();
  await expect(p.getByTestId("place-item").filter({ hasText: "기관실" })).toContainText("지움");
  await pick(p, "가라앉은 배");
  await p.getByTestId("place-del").click();
  await expect(p.getByTestId("place-item").filter({ hasText: "가라앉은 배" }).first()).toContainText("지움");
  await save(p);
  expect((await base(p)).places.some((x) => ["가라앉은 배", "기관실"].includes(x.n))).toBe(false);
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("지역만 먼저 저장 → 안쪽 장소를 나중에 저장 → 노는 화면에서 그 지역으로 들어가기(확인 2026-12-31)", async ({ browser }) => {
  const g = await person(browser, GM);
  const p = g.page;
  await desk(p);
  await p.getByTestId("place-add-area").click();
  await p.getByTestId("lf-n").fill("소금 오두막");
  await tab(p, "move");
  await p.getByRole("button", { name: "+ 연결 더하기" }).click();
  await p.getByTestId("lf-links-row").first().getByRole("combobox").first().fill("실험");
  await p.getByRole("option", { name: "실험 마당" }).click();
  await save(p);
  const play = async () => {
    await go(p, `/b/${board}/${world}/play?r=${hall}`);
    await p.getByTestId("play-ltab-map").click();
    const row = p.getByTestId("place-row").filter({ hasText: "소금 오두막" }).first();
    await expect(p.getByTestId("place-row").first()).toBeVisible();
    for (let i = 0; i < 5 && !(await row.count()); i++) await p.getByTestId("map").getByRole("button", { name: "다음 쪽" }).click();
    await row.getByRole("button").first().click();
    return row.getByTestId("place-card");
  };
  let card = await play();
  await expect(card.getByTestId("place-move")).toBeDisabled();
  await expect(card.getByTestId("place-why")).toHaveText("아직 안에 들어갈 수 있는 장소가 없는 지역");
  await desk(p, "소금 오두막");
  await p.getByTestId("map-into").click();
  await p.getByTestId("place-add").click();
  await p.getByTestId("lf-n").fill("낮은 거실");
  await tab(p, "in");
  await p.getByTestId("lf-text").fill("난로 곁에 소금 자루가 쌓였다.");
  await save(p);
  expect((await placeN(p, "소금 오두막")).d.area_start).toBe("");
  card = await play();
  await expect(card).toContainText("들어가면 낮은 거실로");
  await shot(p, "08-into");
  await card.getByTestId("place-move").click();
  await p.getByTestId("move-go").click();
  await expect(p.getByTestId("room-place")).toHaveText(/낮은 거실/);
  await expect(p.getByTestId("log")).toContainText("난로 곁에 소금 자루가 쌓였다.");
  // 다음 시험을 위해 제자리로
  await door(p, "w_move", [hall, (await placeN(p, "실험 마당")).id, (await placeN(p, "낮은 거실")).id]);
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("해금 플래그를 이름만 적어 만들기 · 지도 · 공통(처음 장소 · 기본 핀 · 지도 그림) · 바뀐 것 · 겹침", async ({ browser }) => {
  const g = await person(browser, GM);
  const p = g.page;
  await desk(p, "등대 전망대");
  await tab(p, "open");
  await p.getByTestId("lf-unlock").getByRole("button", { name: "플래그가 켜지면" }).click();
  await p.getByTestId("lf-unlock_flag").getByRole("combobox").fill("등대 불빛");
  await p.getByTestId("pick-make").click();
  await expect(p.getByTestId("place-card-pv")).toContainText("플래그 \"등대 불빛\" 켜지면");
  await p.getByTestId("place-cfg").click();
  await p.getByTestId("cfg-start").getByRole("combobox").fill("검문소");
  await p.getByRole("option", { name: "검문소" }).click();
  await p.getByTestId("cfg-pin-s-normal").selectOption("cross");
  await p.getByTestId("cfg-pic").getByRole("button", { name: "그림 고르기" }).click();
  await p.locator("dialog[open] input[type=file]").setInputFiles({ name: "chart.png", mimeType: "image/png", buffer: solidPng(900, 600, [150, 170, 120]) });
  await p.locator("dialog[open]").getByRole("button", { name: "넣기", exact: true }).click();
  await expect(p.getByTestId("map-art")).toHaveCSS("background-image", /url\(/);
  await expect(p.getByTestId("map-line")).toHaveCount(0);
  await p.getByTestId("place-changes").click();
  await expect(p.getByTestId("place-changes-dialog")).toContainText("새 플래그 · 등대 불빛");
  await p.keyboard.press("Escape");
  // 그사이 다른 창이 처음 장소를 바꿈 → 고르는 창
  const b0 = await base(p);
  const camp = b0.places.find((x) => x.n === "약초밭")!.id;
  const g2 = await person(browser, GM);
  await door(g2.page, "w_place_save", [world, { items: [], map: { from: b0.map, to: { ...b0.map, start: camp } } }]);
  await p.getByTestId("place-save").click();
  await expect(p.getByTestId("place-clash")).toContainText("처음 장소: 약초밭");
  await shot(p, "05-clash");
  await p.getByTestId("place-clash").getByRole("button", { name: "내 값으로 덮기" }).click();
  await p.getByTestId("place-clash-go").click();
  await expect(p.getByTestId("place-changes")).toBeDisabled();
  await expect.poll(async () => (await base(p)).map.start).toBe(b0.places.find((x) => x.n === "검문소")!.id);
  expect((await base(p)).base.flags.map((f) => f.n)).toContain("등대 불빛");
  await p.getByTestId("map-big-open").click();
  await p.getByTestId("map-find").fill("약초");
  await p.getByTestId("map-finder").getByRole("button", { name: "약초밭" }).click();
  for (let i = 0; i < 6; i++) await p.getByTestId("map-more").click();
  await expect(p.getByTestId("map-z")).toHaveText("8배");
  await expect(p.getByTestId("map-more")).toBeDisabled();
  await p.getByTestId("map-all").click();
  await shot(p, "06-big");
  await p.keyboard.press("Escape");
  // 옛 처음 장소 · 그림으로 돌려놓고, 저장 안 한 채 나가면 물어요
  await p.getByTestId("place-cfg").click();
  await p.getByTestId("cfg-pic").getByRole("button", { name: "빼기" }).click();
  await p.getByTestId("gm-menu").getByRole("link", { name: "목록 관리" }).click();
  await expect(p.getByTestId("world-leave")).toBeVisible();
  await p.getByTestId("world-leave").getByRole("button").first().click();
  await save(p);
  for (const x of [g, g2]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

/** 펼친 목록 — 전부 담겨 있고, 여덟 줄 반까지만 보이고, 화면 안에 있어요 */
const popped = async (page: Page) => {
  const box = page.getByRole("listbox");
  await expect(box).toBeVisible();
  const o = await box.evaluate((ul) => {
    const r = ul.getBoundingClientRect();
    const rows = [...ul.querySelectorAll<HTMLElement>('[role="option"]')];
    return { all: rows.length, seen: rows.filter((x) => { const b = x.getBoundingClientRect(); return b.top >= r.top - 1 && b.bottom <= r.bottom + 1; }).length, scroll: ul.scrollHeight > ul.clientHeight + 1, inside: r.top >= 0 && r.bottom <= window.innerHeight, text: ul.textContent ?? "" };
  });
  expect(o.text).not.toMatch(/더 입력|더 써서/);
  return { box, ...o };
};
test("고르는 칸을 펼치면 전부 나오고 안에서 스크롤해요 · 글을 쓰면 해당되는 것만(확인 2026-12-31 — 장소 편집 · 세계 설정, PC · 폰)", async ({ browser }) => {
  for (const size of [null, phone]) {
    const g = await person(browser, GM);
    const p = g.page;
    if (size) await p.setViewportSize(size);
    const name = size ? "ph" : "pc";
    const outs = (await base(p)).places.filter((x) => !x.draft && !x.d.area && !("area_start" in x.d)).map((x) => x.n);
    expect(outs.length).toBeGreaterThan(9);
    // ① 장소 · 지도 › 지도 · 공통 › 처음 장소
    await go(p, `/b/${board}/${world}/places?it=cfg`);
    const start = p.getByTestId("cfg-start").getByRole("combobox");
    await start.click();
    const a = await popped(p);
    expect([a.all, a.scroll, a.inside], name).toEqual([outs.length, true, true]);
    expect(a.seen, name).toBeLessThanOrEqual(9);
    if (!size) expect(a.seen).toBeGreaterThanOrEqual(7);
    await shot(p, `09-pick-${name}`);
    await start.fill("검문");
    await expect(a.box.getByRole("option")).toHaveCount(1);
    await start.fill("");
    await expect(a.box.getByRole("option")).toHaveCount(outs.length);
    // 휠로 목록만 움직여요 · 맨 끝의 것을 눌러 고르기
    await a.box.hover();
    await p.mouse.wheel(0, 3000);
    await expect.poll(() => a.box.evaluate((ul) => ul.scrollTop + ul.clientHeight >= ul.scrollHeight - 2)).toBe(true);
    const last = (await a.box.getByRole("option").last().textContent())!;
    await a.box.getByRole("option").last().getByRole("button").click();
    await expect(start).toHaveValue(last);
    // 다시 펼치면 고른 것이 보여요
    await start.click();
    await expect(p.getByRole("listbox").getByRole("option", { selected: true })).toBeInViewport();
    await p.keyboard.press("Escape");
    await p.getByTestId("place-cfg-undo").click();
    // ② 세계 설정 › 캐릭터 규칙 › 특성스탯의 효과(▾)
    await go(p, `/b/${board}/${world}/edit?sec=chr&sub=trait`);
    const pick = p.getByTestId("rule-t-effect").first();
    const input = pick.getByRole("combobox");
    await pick.getByRole("button").click();
    const b = await popped(p);
    expect([b.all > 12, b.scroll, b.inside], name).toEqual([true, true, true]);
    await shot(p, `10-fx-${name}`);
    for (let i = 0; i < 30; i++) await p.keyboard.press("ArrowDown");
    await expect(b.box.locator('[data-at="1"]')).toBeInViewport();
    await input.fill("공");
    const names = await b.box.getByRole("option").allTextContents();
    expect(names.length).toBeGreaterThan(1);
    expect(names.every((x) => x.includes("공"))).toBe(true);
    await shot(p, `11-fx-q-${name}`);
    await p.keyboard.press("Escape");
    await expect(p.getByRole("listbox")).toHaveCount(0);
    expect([...g.w.errors, ...g.w.csp]).toEqual([]);
    await g.page.close();
  }
});

test("세계 설정 › 시스템 › 지도 = 여는 버튼 · 목록 관리의 장소 고르는 칸에서 새 장소 · 지도를 끈 세계의 표 · 참여자에게는 없는 주소", async ({ browser }) => {
  const g = await person(browser, GM);
  const p = g.page;
  await go(p, `/b/${board}/${world}/edit?sec=sys&sub=map`);
  await p.getByRole("link", { name: "장소 · 지도 열기" }).click();
  await expect(p.getByTestId("map-cfg")).toBeVisible();
  await go(p, `/b/${board}/${world}/lists?kind=mpc`);
  await p.getByTestId("list-add").click();
  await p.getByTestId("lf-place").getByRole("combobox").fill("소금 창고");
  await p.getByTestId("pick-make").click();
  await expect(p.getByTestId("toast").filter({ hasText: "소금 창고" })).toBeVisible();
  await expect(p.getByTestId("lf-place").getByRole("combobox")).toHaveValue("소금 창고");
  expect((await placeN(p, "소금 창고")).draft).toBe(true);
  const d = await door<{ gm_side: { sys: Record<string, boolean> } }>(p, "w_get", [world], false);
  await door(p, "w_save", [world, { sys: { from: d.gm_side.sys, to: { ...d.gm_side.sys, map: false } } }]);
  await p.goto("about:blank").catch(() => undefined);
  const q = await person(browser, GM);
  await desk(q.page, "실험 마당");
  await expect(q.page.getByTestId("place-table")).toContainText("지도를 끈 세계");
  await shot(q.page, "07-off");
  await door(q.page, "w_save", [world, { sys: { from: { ...d.gm_side.sys, map: false }, to: d.gm_side.sys } }]);
  const m = await person(browser, M2);
  await go(m.page, `/b/${board}/${world}/places`);
  await expect(m.page.getByTestId("world-places")).toHaveCount(0);
  for (const x of [q, m]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});
