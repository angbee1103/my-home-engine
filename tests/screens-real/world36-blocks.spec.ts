import { expect, test, type Page } from "@playwright/test";
import { solidPng } from "../screens/png";
import { person, worldBoard } from "./helpers";

/**
 * 세계형 W9-④ 블록 편집기의 화면 시험(진짜 서버) — 진입 만들기 · 블록 넣기 · 갈래 · 복사 · 옮기기 · 되돌리기 · 흐름도 · 플래그 · 저장 → 참여자가 눌러 봄 · 겹침 · 덜 채움 · 27종 칸 /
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
  await page.screenshot({ path: `${process.env.SHOTS}/w36-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-bed-${String(++n).padStart(16, "0")}`] : args;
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
type Blk = { id: string; t: string; v: Record<string, unknown>; br: { k: string; ch: Blk[] }[] };
type Open = { id: string; n: string; kind: string; place: string | null; rev: number; draft: boolean; d: Record<string, unknown>; blocks: Blk[] };
const base = (page: Page) => door<{ entries: Open[]; flags: { id: string; n: string; scope: string }[] }>(page, "w_block_base", [world], false);
const entryN = async (page: Page, name: string) => (await base(page)).entries.find((e) => e.n === name)!;
const desk = async (page: Page, name?: string) => {
  await go(page, `/b/${board}/${world}/blocks`);
  await expect(page.getByTestId("entry-group").first()).toBeVisible();
  if (name) await pickE(page, name);
};
const pickE = async (page: Page, name: string) => {
  await page.getByTestId("entry-q").fill(name);
  await page.getByTestId("entry-item").filter({ hasText: name }).first().click();
  await expect(page.getByTestId("entry-pane")).toBeVisible();
};
const add = async (page: Page, t: string, where = page.getByTestId("block-rows").getByTestId("block-add-here").last()) => {
  await where.click();
  await page.getByTestId(`pick-${t}`).click();
  await expect(page.getByTestId("block-pick")).toBeHidden();
};
const row = (page: Page, t: string) => page.locator(`[data-testid="block-row"][data-t="${t}"]`);
const save = async (page: Page) => {
  await page.getByTestId("block-save").click();
  await expect(page.getByTestId("toast").filter({ hasText: "저장됨" }).first()).toBeVisible();
  await expect(page.getByTestId("block-changes")).toBeDisabled();
};
const shut = async (page: Page) => { if (await page.getByTestId("block-close").isVisible()) await page.getByTestId("block-close").click(); };
/** 화면 밖으로 나간 것 · 칸 안에서 옆으로 밀리는 것(흐름도는 옆으로 넘겨 보는 칸) */
const wide = (page: Page) => page.locator("main").evaluate((root) => [...root.querySelectorAll<HTMLElement>("*")].flatMap((e) => {
  if (e.closest('[data-testid="block-flow"]')) return [];
  const r = e.getBoundingClientRect();
  if (!r.width || getComputedStyle(e).visibility === "hidden") return [];
  const side = ["auto", "scroll"].includes(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1;
  return r.right > window.innerWidth + 1 || side ? [`${e.tagName} ${(e.textContent || "").slice(0, 20)}`] : [];
}).slice(0, 5));
const small = (page: Page, sel: string) => page.locator(sel).evaluate((root) => [...root.querySelectorAll("button, select, input")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && !["checkbox", "file"].includes(e.getAttribute("type") ?? "") && (r.height < 40 || r.width < 24); }).map((e) => (e.textContent || e.getAttribute("aria-label") || e.tagName).slice(0, 20)));
const MAIN = '[data-testid="world-blocks"]';

test("준비: 세계 · 캐릭터 · 방 · 블록 연습실 · 장소 연습실", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  board = await worldBoard(o.page, "이야기를 짜는 세계");
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "눈 쌓인 기차역", one: "마지막 열차는 오지 않는다" }])).id;
  await door(g.page, "w_save", [world, { approve: { from: "need", to: "auto" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, { name: "이슬", pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } }]);
  for (const c of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[c.name] = c.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "대합실", mode: "all", hidden: false, chars: [id["이슬"]] }])).id;
  await door(g.page, "w_lab", [hall, "blocks", null]);
  await door(g.page, "w_lab", [hall, "places", null]);
});

test("짧은 진입을 직접 짜기: 새 진입 · 글 · 선택지 · 갈래 · 플래그 만들기 · 그림 · 저장 → 참여자가 누르면 그대로 나옴", async ({ browser }) => {
  test.setTimeout(240_000);
  const g = await person(browser, GM);
  const p = g.page;
  await desk(p);
  await p.getByTestId("entry-add").first().click(); // 〈모든 대화방〉
  await p.getByTestId("entry-n").fill("낡은 사물함 열기");
  await p.getByTestId("entry-kind").getByRole("button", { name: "행동", exact: true }).click();
  await p.getByTestId("entry-set").click();
  // 글 — [끝] 앞에 들어가요
  await add(p, "text");
  await p.getByTestId("bf-body").fill("사물함 문이 덜컹거린다.");
  await p.getByTestId("bf-body").press("Control+Home");
  for (let i = 0; i < 3; i++) await p.getByTestId("bf-body").press("Shift+ArrowRight");
  await p.getByTestId("bf-bold").click();
  await expect(p.getByTestId("bf-see").locator("[data-b]")).toHaveText("사물함");
  expect(await p.getByTestId("block-row").evaluateAll((l) => l.map((e) => e.getAttribute("data-t")))).toEqual(["text", "end"]);
  await shot(p, "00-bold");
  // 그림
  await p.getByTestId("block-panel").getByRole("button", { name: "그림 고르기" }).click();
  await p.locator("dialog[open] input[type=file]").setInputFiles({ name: "locker.png", mimeType: "image/png", buffer: solidPng(900, 600, [90, 110, 120]) });
  await p.locator("dialog[open]").getByRole("button", { name: "넣기", exact: true }).click();
  await expect(p.getByTestId("block-panel").locator("img")).toBeVisible();
  await shot(p, "01-text");
  // 아래에 선택지
  await p.getByTestId("block-after").click();
  await p.getByTestId("pick-choice").click();
  await p.getByTestId("lf-q").fill("무엇을 할까?");
  await p.getByTestId("bf-opts-t").nth(0).fill("힘껏 당긴다");
  await p.getByTestId("bf-opts-t").nth(1).fill("그냥 둔다");
  // 첫 갈래에 플래그 켜기 — 그 자리에서 만들기(범위를 물어요)
  const forks = p.getByTestId("block-fork");
  await expect(forks).toHaveCount(2);
  await add(p, "flag", forks.nth(0).getByTestId("block-add-here"));
  await p.getByTestId("block-panel").getByRole("combobox").first().fill("사물함이 열림");
  await p.getByTestId("pick-make").click();
  await expect(p.getByTestId("flag-ask")).toBeVisible();
  await p.getByTestId("flag-new-scope").getByRole("button", { name: "대화방" }).click();
  await shot(p, "02-flag-scope");
  await p.getByTestId("flag-new-ok").click();
  await expect(p.getByTestId("block-panel").getByRole("combobox").first()).toHaveValue("사물함이 열림");
  await add(p, "text", forks.nth(0).getByTestId("block-add-here"));
  await p.getByTestId("bf-body").fill("문이 열리고 먼지가 쏟아진다.");
  await add(p, "text", forks.nth(1).getByTestId("block-add-here"));
  await p.getByTestId("bf-body").fill("손을 거둔다.");
  await shot(p, "03-list");
  // 흐름도
  await p.getByTestId("view-flow").click();
  await expect(p.getByTestId("block-node")).toHaveCount(6);
  await p.getByTestId("block-node").filter({ hasText: "선택지" }).click();
  await expect(p.getByTestId("lf-q")).toHaveValue("무엇을 할까?");
  await shot(p, "04-flow");
  await p.getByTestId("view-list").click();
  await save(p);
  const e = await entryN(p, "낡은 사물함 열기");
  expect(e).toMatchObject({ kind: "act", place: null, blocks: [{ t: "text" }, { t: "choice", br: [{ k: "0", ch: [{ t: "flag" }, { t: "text" }] }, { k: "1", ch: [{ t: "text" }] }] }, { t: "end" }] });
  expect((await base(p)).flags.find((f) => f.n === "사물함이 열림")?.scope).toBe("room");
  await expect(p).toHaveURL(new RegExp(`it=${e.id}`));
  // 참여자
  const m = await person(browser, M2);
  await go(m.page, `/b/${board}/${world}/play?room=${hall}`);
  await m.page.getByRole("button", { name: "낡은 사물함 열기" }).first().click();
  await expect(m.page.getByText("문이 덜컹거린다.").first()).toBeVisible();
  await m.page.getByRole("button", { name: "힘껏 당긴다" }).first().click();
  await expect(m.page.getByText("문이 열리고 먼지가 쏟아진다.").first()).toBeVisible();
  await expect(m.page.locator("img[src*='X-Amz'], img[src*='9000']").last()).toBeVisible();
  await shot(m.page, "05-played");
  for (const x of [g, m]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("고치기: 되돌리기 · 순서 · 복사 · 다른 진입으로 옮기기 · 갈래 지우기 물음 · 접기 · 바뀐 것", async ({ browser }) => {
  test.setTimeout(180_000);
  const g = await person(browser, GM);
  const p = g.page;
  await desk(p, "낡은 사물함 열기");
  // 순서
  await row(p, "choice").click();
  await p.getByTestId("block-up").click();
  expect(await p.getByTestId("block-row").first().getAttribute("data-t")).toBe("choice");
  await p.getByTestId("block-undo").click();
  expect(await p.getByTestId("block-row").first().getAttribute("data-t")).toBe("text");
  await expect(p.getByTestId("block-changes")).toBeDisabled();
  // 선택지 줄을 빼면 그 갈래의 블록 수를 물어요
  await row(p, "choice").click();
  await p.getByTestId("bf-opts-row").nth(1).getByRole("button", { name: /빼기|지우기/ }).click();
  await expect(p.getByTestId("block-ask")).toContainText("블록 1개");
  await p.getByTestId("block-ask-ok").click();
  await expect(p.getByTestId("block-fork")).toHaveCount(1);
  await p.getByTestId("block-undo").click();
  await expect(p.getByTestId("block-fork")).toHaveCount(2);
  // 접기
  await p.getByTestId("block-fold").click();
  await expect(p.getByTestId("block-fork")).toHaveCount(0);
  await p.getByTestId("block-fold").click();
  // 복사 → 같은 진입의 갈래 안
  await row(p, "text").first().click();
  await p.getByTestId("block-copy").click();
  await expect(p.getByTestId("block-clip")).toContainText("복사한 것");
  await p.getByTestId("block-fork").nth(1).getByTestId("block-paste").click();
  await expect(row(p, "text")).toHaveCount(4);
  await p.getByTestId("block-clip").getByRole("button").click();
  // 옮기기 → 새 진입으로
  await row(p, "choice").click();
  await p.getByTestId("block-move").click();
  await p.getByTestId("entry-q").fill("");
  await p.getByTestId("entry-add").first().click();
  await p.getByTestId("entry-n").fill("옮겨 온 갈림길");
  await p.getByTestId("block-rows").getByTestId("block-paste").last().click();
  await expect(row(p, "choice")).toHaveCount(1);
  await expect(p.getByTestId("block-clip")).toBeHidden();
  await pickE(p, "낡은 사물함 열기");
  await expect(row(p, "choice")).toHaveCount(0);
  await p.getByTestId("block-changes").click();
  await expect(p.getByTestId("block-changes-dialog").getByRole("listitem")).toHaveCount(2);
  await p.keyboard.press("Escape");
  await p.getByTestId("block-undo").click(); // 옮기기 한 번이 한 걸음
  await expect(row(p, "choice")).toHaveCount(1);
  // 자기 안으로는 못 옮겨요
  await row(p, "choice").click();
  await p.getByTestId("block-move").click();
  await p.getByTestId("block-fork").first().getByTestId("block-paste").first().click();
  await expect(p.getByTestId("toast").last()).toContainText("자기 안");
  // 다 되돌리기
  await p.getByTestId("block-changes").click();
  await p.getByTestId("block-changes-dialog").getByRole("button", { name: "모두 되돌리기" }).click();
  await expect(p.getByTestId("block-changes")).toBeDisabled();
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("장소의 진입 · 새 장소 · 진입 차례 · 복제 · 덜 채움 · 고칠 것은 저장이 안 됨", async ({ browser }) => {
  test.setTimeout(180_000);
  const [g, m] = [await person(browser, GM), await person(browser, M2)];
  const p = g.page;
  await go(p, `/b/${board}/${world}/places`);
  await p.getByTestId("place-q").fill("실험 마당");
  await p.getByTestId("place-item").filter({ hasText: "실험 마당" }).first().click();
  await p.getByTestId("place-tab-uses").click();
  await p.getByRole("link", { name: "이 장소의 진입 · 블록 쓰기" }).click();
  await expect(p.getByTestId("entry-group").first()).toContainText("실험 마당");
  await p.getByTestId("entry-group").first().getByTestId("entry-add").click();
  await p.getByTestId("entry-n").fill("빗자루 살피기");
  await expect(p.getByTestId("entry-place")).toContainText(/.*/);
  // 복제 → 바로 아래 · 차례
  await p.getByTestId("entry-copy").click();
  await expect(p.getByTestId("entry-n")).toHaveValue("빗자루 살피기 복사");
  await p.getByTestId("entry-up").click();
  const names = await p.getByTestId("entry-group").first().getByTestId("entry-item").allInnerTexts();
  expect(names.findIndex((x) => x.includes("복사"))).toBe(names.findIndex((x) => x.startsWith("빗자루 살피기\n")) - 1);
  // 덜 채움
  await p.getByTestId("entry-draft-on").click();
  await expect(p.getByTestId("entry-draft")).toBeVisible();
  // 틀린 값 → 저장이 막히고 [고칠 것]이 그 칸으로
  await add(p, "prob");
  await p.getByTestId("bf-rows-p").first().fill("70");
  await p.getByTestId("bf-rows-add").click();
  await p.getByTestId("bf-rows-p").nth(1).fill("60");
  await p.getByTestId("bf-rows-p").nth(1).blur();
  await expect(p.getByTestId("block-save")).toBeDisabled();
  await expect(p.getByTestId("block-fix")).toContainText("빗자루 살피기 복사");
  await pickE(p, "빗자루 살피기");
  await p.getByTestId("block-fix").click();
  await expect(p.getByTestId("block-panel")).toContainText("100%를 넘음");
  await shot(p, "10-fault");
  await p.getByTestId("bf-rows-p").nth(1).fill("30");
  await p.getByTestId("bf-rows-p").nth(1).blur();
  await save(p);
  await go(m.page, `/b/${board}/${world}/play?room=${hall}`);
  expect(await m.page.getByRole("button", { name: /빗자루 살피기 복사/ }).count()).toBe(0);
  // 새 장소는 이름만
  await p.getByTestId("place-stub").click();
  await p.getByTestId("place-ask-n").fill("물탱크 뒤");
  await p.getByTestId("place-ask-ok").click();
  await expect(p.getByTestId("toast").filter({ hasText: "물탱크 뒤" })).toBeVisible();
  await p.getByTestId("entry-q").fill("물탱크");
  await expect(p.getByTestId("entry-group").first()).toContainText("덜 채움");
  // 지우기
  await pickE(p, "빗자루 살피기 복사");
  await p.getByTestId("entry-del").click();
  await p.getByTestId("block-ask-ok").click();
  await expect(p.getByTestId("entry-pane")).toContainText("저장하면 삭제");
  await save(p);
  expect(await entryN(p, "빗자루 살피기 복사")).toBeUndefined();
  for (const x of [g, m]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("플래그 창: 켜는 곳 · 보는 곳 · 이름 바꾸기 · 쓰는 것은 못 지움 · 안 쓰는 것 지우기", async ({ browser }) => {
  const g = await person(browser, GM);
  const p = g.page;
  await desk(p);
  await p.getByTestId("flags-open").click();
  await p.getByTestId("flag-q").fill("사물함");
  await p.getByTestId("flag-row").first().getByRole("button").first().click();
  await expect(p.getByTestId("flag-one")).toContainText("진입 · 낡은 사물함 열기");
  await shot(p, "20-flags");
  await p.getByTestId("flag-del").click();
  await expect(p.getByTestId("flag-stop")).toBeVisible();
  await p.getByTestId("flag-n").fill("사물함 문이 열림");
  await p.getByTestId("flag-q").fill("");
  await p.getByTestId("flag-new").click();
  await p.getByTestId("flag-new-n").fill("버릴 플래그");
  await p.getByTestId("flag-new-ok").click();
  await p.getByTestId("flag-q").fill("버릴");
  await p.getByTestId("flag-row").first().getByRole("button").first().click();
  await expect(p.getByTestId("flag-del")).toBeHidden({ timeout: 100 }).catch(() => undefined);
  if (!(await p.getByTestId("flag-del").isVisible())) await p.getByTestId("flag-row").first().getByRole("button").first().click();
  await p.getByTestId("flag-del").click();
  await expect(p.getByTestId("flag-row")).toHaveCount(0);
  await p.getByTestId("flag-q").fill("사물함");
  await p.getByTestId("flag-row").first().getByRole("button").first().click();
  await p.getByTestId("flag-one").getByRole("button", { name: "진입 · 낡은 사물함 열기" }).first().click();
  await expect(p.getByTestId("entry-pane")).toContainText("낡은 사물함 열기");
  await save(p);
  expect((await base(p)).flags.map((f) => f.n)).toContain("사물함 문이 열림");
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("두 GM이 겹침: 지금 것 보기 · 내 것을 복제로 남기기 · 버리기", async ({ browser }) => {
  const [a, b] = [await person(browser, GM), await person(browser, GM)];
  await desk(a.page, "낡은 사물함 열기");
  const e = await entryN(b.page, "낡은 사물함 열기").catch(async () => (await go(b.page, "/"), entryN(b.page, "낡은 사물함 열기")));
  await door(b.page, "w_block_save", [world, { items: [{ ...e, n: "녹슨 사물함 열기" }], order: {}, flags: { add: [], name: [], del: [] } }]);
  const p = a.page;
  await row(p, "end").click();
  await p.getByTestId("block-after").click();
  await p.getByTestId("pick-pause").click();
  await p.getByTestId("block-save").click();
  const box = p.getByTestId("block-clash");
  await expect(box).toContainText("녹슨 사물함 열기");
  await box.getByRole("button", { name: "지금 저장된 값" }).click();
  await shot(p, "30-clash");
  await expect(p.getByTestId("clash-ok")).toBeDisabled();
  await p.getByTestId("clash-copy").click();
  await p.getByTestId("clash-ok").click();
  await expect(p.getByTestId("toast").filter({ hasText: "저장됨" }).first()).toBeVisible();
  const names = (await base(p)).entries.map((x) => x.n);
  expect(names).toEqual(expect.arrayContaining(["녹슨 사물함 열기", "낡은 사물함 열기 (내 것)"]));
  for (const x of [a, b]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("27종의 칸 — 넣고 열어도 오류 · 넘침 없음 · 확인할 것만 남고 저장됨", async ({ browser }) => {
  test.setTimeout(240_000);
  const g = await person(browser, GM);
  const p = g.page;
  await desk(p);
  await p.getByTestId("entry-add").first().click();
  await p.getByTestId("entry-n").fill("견본 모음");
  await p.getByTestId("entry-draft-on").click();
  await p.getByTestId("block-add-here").last().click();
  await shot(p, "40-pick");
  const all = await p.getByTestId("block-pick").locator('button[data-testid^="pick-"]').evaluateAll((l) => l.map((e) => [e.getAttribute("data-testid")!.slice(5), (e as HTMLButtonElement).disabled] as const));
  expect(all.length).toBe(27);
  await p.keyboard.press("Escape");
  const on = all.filter(([k, off]) => !off && k !== "end").map(([k]) => k);
  expect(on.length).toBeGreaterThan(18);
  for (const k of on) {
    await add(p, k);
    await expect(p.getByTestId("block-panel")).toBeVisible();
    expect([await fits(p), await wide(p), await small(p, '[data-testid="block-panel"]')], k).toEqual([true, [], []]);
    if (["roll", "battle", "effect", "gain", "letter", "vote", "timer", "cond"].includes(k)) await shot(p, `41-${k}`);
  }
  await p.getByTestId("block-issues").click();
  await expect(p.getByTestId("block-issue-list").getByRole("button").first()).toBeVisible();
  await p.getByTestId("view-flow").click();
  await shot(p, "42-flow-all");
  await expect(p.getByTestId("block-node")).toHaveCount(on.length + 1);
  await save(p);
  expect((await entryN(p, "견본 모음")).draft).toBe(true);
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("테마 넷 · PC · 좁은 PC · 폰: 나무 · 진입 · 칸 · 흐름도 · 넘침 없음 · 손가락 크기", async ({ browser }) => {
  test.setTimeout(300_000);
  const [g, t, p] = [await person(browser, GM), await person(browser, GM, { width: 1024, height: 768 }), await person(browser, GM, phone)];
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false).catch(async () => (await go(g.page, "/"), door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)))).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [who, x] of [["pc", g], ["mid", t], ["phone", p]] as const) {
      const pg = x.page;
      await desk(pg);
      await shot(pg, `50-${style}-${who}-tree`);
      expect([await fits(pg), await wide(pg), await small(pg, MAIN)], `${style} ${who} 나무`).toEqual([true, [], []]);
      await pickE(pg, "녹슨 사물함 열기");
      await shot(pg, `51-${style}-${who}-entry`);
      await pg.getByTestId("entry-set").click();
      await shot(pg, `52-${style}-${who}-set`);
      expect([await fits(pg), await wide(pg), await small(pg, MAIN)], `${style} ${who} 설정`).toEqual([true, [], []]);
      await pg.getByTestId("entry-set").click();
      await row(pg, "choice").click();
      await shot(pg, `53-${style}-${who}-panel`);
      expect([await fits(pg), await wide(pg), await small(pg, MAIN)], `${style} ${who} 칸`).toEqual([true, [], []]);
      await shut(pg);
      await pg.getByTestId("view-flow").click();
      await shot(pg, `54-${style}-${who}-flow`);
      expect([await fits(pg), await wide(pg)], `${style} ${who} 흐름도`).toEqual([true, []]);
      await pg.getByTestId("view-list").click();
    }
  }
  // 접으면 좁은 띠
  await g.page.getByTestId("tree-fold").click();
  await expect(g.page.getByTestId("tree-unfold")).toBeVisible();
  await shot(g.page, "55-slim");
  await g.page.getByTestId("tree-unfold").click();
  await expect(g.page.getByTestId("entry-q")).toBeVisible();
  for (const x of [g, t, p]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("GM이 아닌 사람 — 없는 화면 · 소개 칸의 [블록 편집기 열기]는 GM에게만", async ({ browser }) => {
  const [g, m] = [await person(browser, GM), await person(browser, M2)];
  await go(m.page, `/b/${board}/${world}/blocks`);
  await expect(m.page.getByTestId("world-blocks")).toHaveCount(0);
  await go(g.page, `/b/${board}?w=${world}&it=gm`);
  await g.page.getByRole("link", { name: "블록 편집기 열기" }).click();
  await expect(g.page.getByTestId("world-blocks")).toBeVisible();
});
