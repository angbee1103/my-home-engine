import { expect, test, type Page } from "@playwright/test";
import { solidPng } from "../screens/png";
import { person } from "./helpers";

/**
 * 세계형 W3-① 화면 시험(진짜 서버 + 흉내 실시간 서버) — 상태 막대 · 가방 · 장비 · 걸린 효과 · 시스템 연습실 · 세계 설정의 새 칸 · 테마 넷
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
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/w6-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-sta-${String(++n).padStart(16, "0")}`] : args;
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
const status = (page: Page) => page.getByTestId("status");
const member = (page: Page, name: string) => page.getByTestId("member").filter({ has: page.locator("b", { hasText: new RegExp(`^${name}$`) }) });
/** 멤버 목록에서 골라 그 캐릭터의 상태를 봐요 */
const see = (page: Page, name: string) => member(page, name).getByTestId("member-go").click();
const bar = (page: Page, k: string) => status(page).getByTestId(`bar-${k}`);
const slot = (page: Page, name: string) => page.getByTestId("bag").getByRole("button", { name: new RegExp(`^${name},`) }).first();
/** 가방의 쪽을 넘기며 찾아서 골라요 */
const choose = async (page: Page, name: string) => {
  await expect(page.getByTestId("bag")).toBeVisible();
  for (let i = 0; i < 4 && !(await slot(page, name).count()); i++) await page.getByTestId("bag-next").click();
  await slot(page, name).click();
};
const toast = (page: Page) => page.getByTestId("toast");

test("준비: 세계 설정의 새 칸 — 상태 · 특성의 효과 · 소지 · 시작 화폐", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("안개 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "등대 아래 마을", one: "안개가 걷히지 않는 마을" }])).id;

  const p = g.page;
  await p.goto(`/b/${board}/${world}/edit?sec=chr&sub=bar`);
  await p.getByTestId("rule-bar").getByRole("button", { name: /오염도/ }).click();
  await p.getByTestId("rule-bar-on").click();
  await p.getByTestId("rule-bar-name").fill("안개");
  await shot(p, "01-set-bar");
  await p.getByTestId("set-sub-trait").click();
  await p.getByTestId("rule-t-effect").first().getByRole("combobox").fill("회피");
  await expect(p.getByRole("option")).toHaveCount(1);
  await shot(p, "02-set-trait");
  await p.getByRole("option").click();
  await p.getByTestId("set-sub-bag").click();
  await p.getByTestId("rule-eq-add").click();
  await p.getByTestId("rule-eq").nth(2).locator("input").first().fill("장신구");
  await p.getByTestId("rule-eq").nth(2).getByRole("button", { name: "그림형" }).click();
  await shot(p, "03-set-bag");
  await p.getByTestId("world-save").click();
  await expect(toast(p)).toContainText("저장");
  const d = await door<{ approve: string; spec: string; gm_side: { rules: { bars: { pol: object }; traits: { e: string; u: string }[]; eq: { n: string; k: string }[] } } }>(p, "w_get", [world], false);
  expect([d.gm_side.rules.bars.pol, d.gm_side.rules.traits[0], d.gm_side.rules.eq[2]]).toMatchObject([{ on: true, n: "안개" }, { e: "dodge", u: "p" }, { n: "장신구", k: "img" }]);
  // 폰에서도 안 넘쳐요
  const gp = await person(browser, GM, phone);
  for (const sub of ["bar", "trait", "bag", "pf"]) {
    await gp.page.goto(`/b/${board}/${world}/edit?sec=chr&sub=${sub}`);
    await expect(gp.page.getByTestId("world-settings")).toBeVisible();
    await gp.page.waitForLoadState("networkidle");
    expect(await fits(gp.page), sub).toBe(true);
    await shot(gp.page, `04-set-${sub}-phone`);
  }
  expect([...g.w.errors, ...g.w.csp, ...gp.w.errors, ...gp.w.csp]).toEqual([]);

  await door(p, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(p, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("물결")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("조약돌")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(p, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "등대 계단", mode: "all", hidden: false, chars: [id["물결"], id["조약돌"]] }])).id;
});

test("연습 물건을 받아서 쓰기 · 장착 · 해제 · 버리기 — 보던 사람의 막대도 바로 바뀌고 · 가방 속은 안 와요", async ({ browser }) => {
  test.setTimeout(240_000);
  const [g, a, b, v] = [await person(browser, GM), await person(browser, M2), await person(browser, CO), await person(browser, null)];
  for (const p of [g, a, b, v]) await open(p.page);
  await expect(a.page.getByTestId("lab")).toHaveCount(0);
  await expect(v.page.getByTestId("bag")).toHaveCount(0);
  await expect(a.page.getByTestId("bag-count")).toContainText("인벤토리 0 / 20");
  await g.page.getByTestId("lab").scrollIntoViewIfNeeded();
  await shot(g.page, "09-lab");
  await g.page.getByTestId("lab-give").click();
  await expect(toast(g.page)).toContainText("연습 물건을 줬어요");
  await expect(a.page.getByTestId("bag-count")).toContainText("인벤토리 23 / 40");
  await expect(slot(a.page, "붕대")).toBeVisible();
  await shot(a.page, "10-bag");

  // 썩은 만두 — 체력 −30 · 안개 +20. 보던 사람 모두의 막대가 바뀌어요
  await slot(a.page, "썩은 만두").click();
  await shot(a.page, "11-picked");
  await a.page.getByTestId("item-go").click();
  await expect(bar(a.page, "hp")).toHaveAttribute("aria-valuenow", "70");
  for (const p of [g, b, v]) {
    await see(p.page, "물결");
    await expect(bar(p.page, "hp")).toHaveAttribute("aria-valuenow", "70");
    await expect(bar(p.page, "pol")).toHaveAttribute("aria-valuenow", "20");
    await expect(p.page.getByTestId("log")).toContainText("물결이 썩은 만두를 사용했어요. 억지로 삼켰다 · 체력 −30 (70 / 100) · 안개 +20 (20 / 100)");
  }
  // 다른 사람에게 쓰기
  await b.page.evaluate(() => 0);
  await see(b.page, "조약돌");
  await slot(b.page, "구급상자").click();
  await b.page.getByTestId("item-go").click();
  await shot(b.page, "12-who");
  await b.page.getByTestId("picked").getByRole("button", { name: "물결", exact: true }).click();
  await expect(bar(a.page, "hp")).toHaveAttribute("aria-valuenow", "90");

  // 버프 — 구경꾼에게도 수치 · 남은 턴 · 올라간 스탯까지
  await slot(a.page, "힘의 물약").click();
  await a.page.getByTestId("item-go").click();
  await expect(a.page.getByTestId("effects")).toContainText("힘 +2 · 힘의 물약 · 3턴");
  for (const p of [a, g, v]) {
    await expect(p.page.getByTestId("effects")).toContainText("힘 +2 · 힘의 물약 · 3턴");
    await expect(p.page.getByTestId("stats").locator("li").first()).toHaveText(/^9\s*힘\s*\+2$/);
    await expect(member(p.page, "물결")).toContainText("힘 9");
  }

  // 장착 → 바꾸기 → 해제
  await slot(a.page, "쇠파이프").click();
  await a.page.getByTestId("item-go").click();
  await expect(a.page.getByTestId("gear-slot").first()).toContainText("쇠파이프");
  await expect(a.page.getByTestId("gear-slot").first()).toContainText("3턴 남음");
  await expect(v.page.getByTestId("gear-slot").first()).toContainText("쇠파이프");
  await expect(v.page.getByTestId("gear-slot").first()).not.toContainText("남음");
  await slot(a.page, "식칼").click();
  await expect(a.page.getByTestId("item-go")).toHaveText("장착 · 쇠파이프와 바꾸기");
  await a.page.getByTestId("item-go").click();
  await expect(a.page.getByTestId("gear-slot").first()).toContainText("식칼");
  await shot(a.page, "13-worn");
  // GM이 한 턴 보내면 남은 턴이 줄어요(보던 화면에서)
  await g.page.waitForTimeout(3200); // 내 행동 바로 뒤의 소식은 건너뛰니까
  await g.page.getByTestId("lab-turn").click();
  await expect(a.page.getByTestId("gear-slot").first()).toContainText("4턴 남음");
  await expect(a.page.getByTestId("effects")).toContainText("힘 +2 · 힘의 물약 · 2턴");
  await a.page.getByRole("button", { name: "식칼 해제" }).click();
  await expect(a.page.getByTestId("gear-slot").first()).toContainText("비어 있음");

  // 버리기 — 개수를 고르고 · 되묻고
  await a.page.getByTestId("bag").getByRole("button", { name: /^약초, 10개/ }).click();
  await expect(a.page.getByTestId("picked")).toContainText("직접 쓰지 않고");
  await expect(a.page.getByTestId("item-go")).toHaveCount(0);
  await a.page.getByTestId("item-drop").click();
  await a.page.getByRole("button", { name: "하나 늘리기" }).click();
  await shot(a.page, "14-drop");
  await a.page.getByTestId("drop-go").click();
  await expect(toast(a.page)).toContainText("약초 2개를 버렸어요");
  await expect(a.page.getByTestId("bag").getByRole("button", { name: /^약초, 8개/ })).toBeVisible();
  // 다음 쪽의 물건 · 못 버리는 물건
  await choose(a.page, "낡은 열쇠");
  await expect(a.page.getByTestId("picked")).toContainText("버릴 수 없어요");
  await expect(a.page.getByTestId("item-drop")).toHaveCount(0);
  await shot(a.page, "15-page2");
  // 아직 못 쓰는 것 — 물건은 그대로
  await choose(a.page, "응급처치 교본");
  await a.page.getByTestId("item-go").click();
  // 레시피가 아직 없는 세계라(장소 연습실을 안 엶) 배울 것이 없어요 — 책은 안 사라져요(W7-①)
  await expect(toast(a.page)).toContainText("바뀌는 것이 없어요");
  await expect(slot(a.page, "응급처치 교본")).toBeVisible();

  // 구경꾼에게 온 것 전부에 가방 속 · 돈 0
  const got = v.w.bodies.filter((x) => x.includes(id["물결"]!) || x.includes("조약돌")).join("");
  expect(got.length, "세계의 답은 왔어요").toBeGreaterThan(0);
  for (const no of ["약초", "낡은 열쇠", "\"money\":1", "\"used\":", "\"unit\":\"turn\""]) expect(got, no).not.toContain(no);
  await expect(v.page.getByTestId("log")).not.toContainText("약초");
  // GM의 막대 · 처음 상태로
  await g.page.getByTestId("lab-reset").click();
  await g.page.getByTestId("lab-reset-go").click();
  await expect(bar(a.page, "hp")).toHaveAttribute("aria-valuenow", "100");
  await expect(a.page.getByTestId("bag-count")).toContainText("인벤토리 0 / 40");
  for (const p of [g, a, b, v]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

test("프로필 창: 대화 · 상태 · 목록 · 방 관리의 사진을 누르면 그 자리에서 — 내 것은 바로 고치고 · 원본도 보고 · 닫으면 보던 자리", async ({ browser }) => {
  test.setTimeout(240_000);
  const [g, a, b, m] = [await person(browser, GM), await person(browser, M2), await person(browser, CO), await person(browser, M2, phone)];
  const { per_char } = await door<{ per_char: number }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { per_char: { from: per_char, to: 0 } }]);
  await door(a.page, "w_char_make", [world, null, char("갈매기")]);
  await door(g.page, "w_char_make", [world, null, char("파수꾼")]);
  for (const x of ["모래톱", "소금꽃", "물안개", "닻줄", "유리병"]) await door(b.page, "w_char_make", [world, null, char(x)]);
  for (const p of [a, b]) await open(p.page);
  const chat = a.page.getByTestId("play").locator("textarea").first();
  await chat.fill("계단 위에 누가 있어요");
  await chat.press("Enter");
  await expect(b.page.getByTestId("log")).toContainText("계단 위에 누가 있어요");
  const pop = (page: Page) => page.getByTestId("char-pop");
  const face = (page: Page, where: string, name: string) => page.getByTestId(where).getByRole("button", { name: `${name} 프로필 보기` });

  // 내 것 — 대화에서 바로 사진을 넣고 프로필을 고쳐요
  await face(a.page, "log", "물결").last().click();
  await expect(pop(a.page)).toContainText("물결");
  await pop(a.page).getByTestId("char-pic").click();
  const picker = a.page.locator("dialog[open]").last();
  await picker.locator("input[type=file]").setInputFiles({ name: "wave.png", mimeType: "image/png", buffer: solidPng(900, 1200, [70, 110, 140]) });
  await picker.getByRole("button", { name: "넣기", exact: true }).click();
  await expect(toast(a.page)).toContainText("사진을 바꿨어요");
  await expect(pop(a.page), "사진 창을 닫아도 프로필 창은 그대로").toBeVisible();
  await pop(a.page).getByTestId("char-edit").click();
  await pop(a.page).getByTestId("char-pf-p1").fill("169cm");
  // 쓰던 글이 있으면 바깥을 눌러도 안 닫혀요
  await a.page.mouse.click(5, 5);
  await expect(pop(a.page)).toBeVisible();
  await pop(a.page).getByTestId("char-edit-save").click();
  await expect(pop(a.page)).toContainText("169cm");
  await shot(a.page, "20-pop-mine");
  // 사진을 누르면 원본 — 닫으면 프로필 창으로
  await pop(a.page).getByRole("button", { name: "물결 사진 원본 보기" }).click();
  await expect(a.page.getByRole("link", { name: "이 그림 받기" })).toBeVisible();
  await shot(a.page, "21-original");
  await a.page.keyboard.press("Escape");
  await expect(a.page.getByRole("link", { name: "이 그림 받기" })).toHaveCount(0);
  await expect(pop(a.page)).toContainText("169cm");
  await a.page.keyboard.press("Escape");
  await expect(pop(a.page)).not.toBeVisible();
  await expect(a.page.getByTestId("log").getByRole("img", { name: "물결 사진" }).last()).toHaveAttribute("style", /background-image/);
  expect(new URL(a.page.url()).pathname).toContain("/play");

  // 위 탭은 내 캐릭터만(이 방에 없는 것도) · 남의 것은 목록에서
  await expect(a.page.getByTestId("my-chars").getByRole("button")).toHaveText(["물결", "갈매기"]);
  await a.page.getByTestId("my-chars").getByRole("button", { name: "갈매기" }).click();
  await expect(a.page.getByTestId("bag-count")).toContainText("인벤토리 0");
  // 남의 것 — 상태의 사진. 고치는 버튼이 없어요
  await see(a.page, "조약돌");
  await expect(status(a.page).locator("h2")).toHaveText("조약돌");
  await expect(a.page.getByTestId("bag")).toHaveCount(0);
  await face(a.page, "status", "조약돌").first().click();
  await expect(pop(a.page)).toContainText("조약돌");
  await expect(pop(a.page).getByTestId("char-edit")).toHaveCount(0);
  await expect(pop(a.page).getByTestId("char-pic")).toHaveCount(0);
  await pop(a.page).getByRole("button", { name: "닫기", exact: true }).click();
  await expect(status(a.page).locator("h2")).toHaveText("조약돌");

  // 방 관리 → 프로필 → 닫으면 방 관리
  await a.page.getByTestId("room-manage").click();
  await face(a.page, "room-mgr", "조약돌").click();
  await expect(pop(a.page)).toContainText("조약돌");
  await shot(a.page, "22-pop-from-mgr");
  await a.page.keyboard.press("Escape");
  await expect(pop(a.page)).not.toBeVisible();
  await expect(a.page.getByTestId("room-mgr")).toBeVisible();
  await a.page.keyboard.press("Escape");

  // 멤버 목록: 이 방 / 세계 전체 · 여섯씩 · 찾기 · 접기(새로 열어도 그대로)
  await expect(a.page.getByTestId("member")).toHaveCount(2);
  await a.page.getByTestId("members-world").click();
  await expect(a.page.getByTestId("members-world")).toHaveText("세계 전체 9");
  await expect(a.page.getByTestId("member")).toHaveCount(6);
  await a.page.getByTestId("members").scrollIntoViewIfNeeded();
  await shot(a.page, "23-members");
  await a.page.getByTestId("members").getByRole("button", { name: "2쪽" }).click();
  await expect(a.page.getByTestId("member")).toHaveCount(3);
  await a.page.getByLabel("멤버 이름으로 찾기").fill("소금");
  await expect(a.page.getByTestId("member")).toHaveCount(1);
  await a.page.getByTestId("members-fold").click();
  await expect(a.page.getByTestId("member")).toHaveCount(0);
  await open(a.page);
  await expect(a.page.getByTestId("members-fold")).toHaveAttribute("aria-expanded", "false");
  await a.page.getByTestId("members-fold").click();
  await expect(a.page.getByTestId("member")).toHaveCount(2);

  // GM도 위 탭은 자기 캐릭터만(하나뿐이라 탭이 없고 · 남을 보는 동안만 돌아올 길로)
  await open(g.page);
  await expect(status(g.page).locator("h2")).toHaveText("파수꾼");
  await expect(g.page.getByTestId("my-chars")).toHaveCount(0);
  await see(g.page, "물결");
  await expect(g.page.getByTestId("bag")).toBeVisible();
  await expect(g.page.getByTestId("my-chars").getByRole("button")).toHaveText(["파수꾼"]);

  // 폰: 상태 → 프로필 → 닫으면 상태 그대로 · 대화로도 바로
  await open(m.page);
  await m.page.getByTestId("play-tab-status").click();
  await face(m.page, "status", "물결").first().click();
  await expect(pop(m.page)).toContainText("169cm");
  expect(await fits(m.page)).toBe(true);
  await shot(m.page, "24-pop-phone");
  await pop(m.page).getByRole("button", { name: "닫기", exact: true }).click();
  await expect(m.page.getByTestId("bag-count")).toBeVisible();
  await m.page.getByTestId("play-tab-talk").click();
  await expect(m.page.getByTestId("log")).toContainText("계단 위에 누가 있어요");
  for (const p of [g, a, b, m]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

const LOOKS = [["modern", "light"], ["sf", "teal"], ["gothic", "wine"], ["retro", "beige"]] as const;
test("테마 넷: 상태 칸의 모양이 서로 다르고 · PC와 폰에서 안 넘치고 · 누르는 자리 44px", async ({ browser }) => {
  test.setTimeout(240_000);
  const [g, a, m] = [await person(browser, GM), await person(browser, M2), await person(browser, M2, phone)];
  await door(g.page, "w_lab", [hall, "give", null]);
  const bag = await door<{ bag: { id: string; n: string }[] }>(a.page, "w_bag", [id["물결"]], false);
  const row = (name: string) => bag.bag.find((x) => x.n === name)!.id;
  await door(a.page, "w_item_use", [hall, id["물결"], row("썩은 만두"), null]);
  await door(a.page, "w_item_use", [hall, id["물결"], row("힘의 물약"), null]);
  await door(a.page, "w_item_use", [hall, id["물결"], row("무거운 사슬"), null]);
  await door(a.page, "w_item_equip", [hall, id["물결"], row("쇠파이프"), null]);
  await door(a.page, "w_item_equip", [hall, id["물결"], row("은반지"), null]);
  const seen = new Set<string>();
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [m.page, "phone"]] as const) {
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      if (where === "phone") await p.getByRole("button", { name: "상태", exact: true }).click();
      await expect(p.getByTestId("bag")).toBeVisible();
      await shot(p, `30-${style}-${where}-top`);
      await slot(p, "붕대").click();
      await p.getByTestId("picked").scrollIntoViewIfNeeded();
      await shot(p, `31-${style}-${where}-bag`);
      await p.getByTestId("members-world").click();
      await p.getByTestId("members").getByTestId("pager").scrollIntoViewIfNeeded();
      await shot(p, `32-${style}-${where}-members`);
      expect(await fits(p), `${style} ${where}`).toBe(true);
      // 글이 칸 밖으로 안 나가요(가방의 긴 이름은 두 줄에서 …으로 줄여요)
      const over = await p.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[data-testid="status"] [data-k="bar"], [data-testid="status"] [data-k="chips"] li, [data-testid="status"] [data-k="eq"], [data-testid="status"] [data-k="eqt"], [data-testid="status"] [data-k="is"], [data-testid="status"] [data-k="pick"], [data-testid="status"] [data-k="mem"], [data-testid="status"] h3')]
          .filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1)
          .map((e) => `${e.dataset.k ?? e.tagName}:${e.textContent?.slice(0, 20)}`),
      );
      expect(over, `${style} ${where}`).toEqual([]);
      const small = await p.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[data-testid="status"] button')].filter((e) => e.offsetParent).map((e) => [e.getAttribute("aria-label") ?? e.textContent, e.getBoundingClientRect()] as const).filter(([, r]) => Math.min(r.width, r.height) < 43.5).map(([t, r]) => `${t} ${Math.round(r.width)}×${Math.round(r.height)}`),
      );
      expect(small, `${style} ${where}`).toEqual([]);
      // 프로필 창도 그 세계의 색으로 · 안 넘쳐요
      await status(p).getByTestId("face-open").first().click();
      await expect(p.getByTestId("char-pop")).toContainText("169cm");
      await p.waitForTimeout(400);
      await shot(p, `33-${style}-${where}-pop`);
      expect(await fits(p), `${style} ${where} 프로필 창`).toBe(true);
      await p.keyboard.press("Escape");
      await expect(p.getByTestId("char-pop")).not.toBeVisible();
    }
    seen.add(await a.page.evaluate(() => ["bt", "is", "eqt", "pick", "mem"].map((k) => { const s = getComputedStyle(document.querySelector(`[data-testid="status"] [data-k="${k}"]`)!); return [s.border, s.borderRadius, s.clipPath, s.boxShadow, s.backgroundImage].join(); }).join("|")));
  }
  expect(seen.size, "네 테마의 모양이 모두 달라요").toBe(LOOKS.length);
  for (const p of [g, a, m]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});
