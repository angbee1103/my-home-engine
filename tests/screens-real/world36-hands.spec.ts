import { expect, test, type Locator, type Page } from "@playwright/test";
import { person, worldBoard } from "./helpers";

/**
 * 세계형 W9-④ 확인 고침(2027-01-01) — 블록 칸에서 바로 고치기(끌기 · ↑ ↓ · 아래에 넣기 · 복사 · 지우기 / 순서 목록 · 흐름도 · PC · 폰) ·
 * 조건 더하기 · 폰에서 창이 뜸 · 늘 보이는 버튼 줄. 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

const OWNER = "pinecone";
const GM = "chestnut";
const phone = { width: 390, height: 844 };
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${process.env.SHOTS}/w36h-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-beh-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
let board = "";
let world = "";
const NAME = "얼어붙은 분수대";
const desk = async (page: Page, name?: string) => {
  await page.route(/youtube(-nocookie)?\.com|ytimg\.com/, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
  await page.goto(`/b/${board}/${world}/blocks`);
  await expect(page.getByTestId("entry-group").first()).toBeVisible();
  if (!name) return;
  await page.getByTestId("entry-item").filter({ hasText: name }).first().click();
  await expect(page.getByTestId("entry-pane")).toBeVisible();
};
const rows = (page: Page) => page.getByTestId("block-row");
/** 화면에 보이는 차례대로의 블록 종류 */
const kinds = (page: Page, id = "block-row") => page.getByTestId(id).evaluateAll((l) => l.map((e) => e.getAttribute("data-t")).join(" "));
const row = (page: Page, t: string) => page.locator(`[data-testid="block-row"][data-t="${t}"]`);
const node = (page: Page, t: string) => page.locator(`[data-testid="block-node"][data-t="${t}"]`);
const card = (l: Locator) => l.locator("xpath=ancestor::*[@data-bid][1]");
const add = async (page: Page, where: Locator, t: string) => {
  await where.click();
  await page.getByTestId(`pick-${t}`).click();
  await expect(page.getByTestId("block-pick")).toBeHidden();
  if (await page.getByTestId("block-close").isVisible()) await page.getByTestId("block-close").click();
};
const undo = (page: Page) => page.getByTestId("block-undo").click();
const save = async (page: Page) => {
  await page.getByTestId("block-save").click();
  await expect(page.getByTestId("block-changes")).toBeDisabled();
};
type Spot = { x: number; y: number };
const at = async (l: Locator, part = 0.5): Promise<Spot> => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height * part };
};
/** 마우스로 끌기 — 놓기 전까지(놓기는 부르는 쪽이) */
const pull = async (page: Page, from: Spot, to: Spot) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + 12, { steps: 3 });
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.waitForTimeout(80);
};
/** 손가락으로 끌기 */
const finger = async (page: Page, from: Spot, to: Spot, hold = 0) => {
  const c = await page.context().newCDPSession(page);
  const p = (s: Spot) => [{ x: s.x, y: s.y }];
  await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: p(from) });
  for (let i = 1; i <= 10; i++) {
    await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: p({ x: from.x + ((to.x - from.x) * i) / 10, y: from.y + ((to.y - from.y) * i) / 10 }) });
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(80 + hold);
  return async () => {
    await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(60);
  };
};

test("준비: 세계 · 진입 하나(글 · 잠깐 멈춤 · 선택지 · 끝)", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  board = await worldBoard(o.page, "이야기를 짜는 세계");
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "멈춘 시계탑 마을", one: "종이 울리지 않는다" }])).id;
  const p = g.page;
  await desk(p);
  await p.getByTestId("entry-add").first().click();
  await p.getByTestId("entry-n").fill(NAME);
  await p.getByTestId("entry-set").click();
  const end = p.getByTestId("block-rows").getByTestId("block-add-here").last();
  await add(p, end, "text");
  await add(p, end, "pause");
  await add(p, end, "choice");
  expect(await kinds(p)).toBe("text pause choice end");
  await row(p, "text").click();
  await p.getByTestId("bf-body").fill("물줄기가 그대로 얼어 있다.");
  await row(p, "choice").click();
  await p.getByTestId("lf-q").fill("무엇을 할까?");
  await save(p);
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("조건 더하기 — 저장된 진입에서도 줄이 생기고, 안 고르면 저장이 막히고, 빼면 안 바뀐 것", async ({ browser }) => {
  const g = await person(browser, GM);
  const p = g.page;
  await desk(p, NAME);
  await p.getByTestId("entry-set").click();
  await p.getByTestId("entry-conds-add").click();
  await expect(p.getByTestId("entry-conds-row")).toHaveCount(1);
  await expect(p.getByTestId("block-save")).toBeDisabled();
  await p.getByTestId("entry-conds-add").click();
  await expect(p.getByTestId("entry-conds-row")).toHaveCount(2);
  await shot(p, "00-conds");
  for (let i = 0; i < 2; i++) await p.getByTestId("entry-conds-row").first().getByRole("button", { name: /빼기|지우기/ }).click();
  await expect(p.getByTestId("entry-conds-row")).toHaveCount(0);
  await expect(p.getByTestId("block-changes")).toBeDisabled();
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("PC · 순서 목록: 블록의 단추 · 끌어서 옮기기 · 갈래 안팎 · 자기 안 · Esc · 한 번에 되돌리기", async ({ browser }) => {
  test.setTimeout(120_000);
  const g = await person(browser, GM);
  const p = g.page;
  await desk(p, NAME);
  const tool = (t: string, how: string) => card(row(p, t).first()).getByTestId(`row-${how}`);
  // 위 · 아래 — 이어서 누를 수 있게 그 단추에 머물러요
  await expect(tool("text", "up")).toBeDisabled();
  await tool("text", "down").click();
  expect(await kinds(p)).toBe("pause text choice end");
  await expect(tool("text", "down")).toBeFocused();
  await p.keyboard.press("Enter");
  expect(await kinds(p)).toBe("pause choice text end");
  await undo(p);
  await undo(p);
  await expect(p.getByTestId("block-changes")).toBeDisabled();
  // 아래에 넣기 — 바로 아래에 새 블록
  await tool("text", "after").click();
  await expect(p.getByTestId("block-pick")).toContainText('"글" 바로 아래에 넣기');
  await p.getByTestId("pick-flag").click();
  expect(await kinds(p)).toBe("text flag pause choice end");
  // 지우기 — 안에 든 것이 없으면 바로
  await tool("flag", "del").click();
  expect(await kinds(p)).toBe("text pause choice end");
  // 복사 → 갈래에 붙여넣기
  await tool("text", "copy").click();
  await expect(p.getByTestId("block-clip")).toContainText("복사한 것");
  await p.getByTestId("block-fork").first().getByTestId("block-paste").click();
  expect(await kinds(p)).toBe("text pause choice text end");
  await p.getByTestId("block-clip").getByRole("button").click();
  await p.getByTestId("block-changes").click();
  await p.getByTestId("block-changes-dialog").getByRole("button", { name: "모두 되돌리기" }).click();
  await expect(p.getByTestId("block-changes")).toBeDisabled();
  // 끌기 — 몸통을 잡고 둘째 블록의 아래 반쪽에
  await pull(p, await at(row(p, "text")), await at(card(row(p, "pause")), 0.8));
  await expect(p.getByTestId("block-ghost")).toContainText('"잠깐 멈춤" 아래로');
  await shot(p, "01-drag-list");
  await p.mouse.up();
  await expect(p.getByTestId("block-ghost")).toHaveCount(0);
  expect(await kinds(p)).toBe("pause text choice end");
  await expect(p.getByTestId("block-panel")).toHaveCount(0); // 놓았다고 열리지 않아요
  await undo(p);
  await expect(p.getByTestId("block-changes")).toBeDisabled();
  // 손잡이로 — 빈 갈래 안으로, 다시 밖으로
  await pull(p, await at(card(row(p, "text")).getByTestId("block-grip")), await at(p.getByTestId("block-fork").nth(1).getByTestId("block-add-here")));
  await expect(p.getByTestId("block-ghost")).toContainText("안으로");
  await shot(p, "02-drag-fork");
  await p.mouse.up();
  expect(await kinds(p)).toBe("pause choice text end");
  await expect(p.getByTestId("block-fork").nth(1).getByTestId("block-row")).toHaveCount(1);
  await pull(p, await at(row(p, "text")), await at(card(row(p, "pause")), 0.2));
  await p.mouse.up();
  expect(await kinds(p)).toBe("text pause choice end");
  // 저장된 모양과 같아졌으니 바뀐 것이 없어요
  await expect(p.getByTestId("block-changes")).toBeDisabled();
  // 자기 갈래 안 · Esc · 끝 뒤(끝 앞으로)
  await pull(p, await at(row(p, "choice")), await at(p.getByTestId("block-fork").first().getByTestId("block-add-here")));
  await expect(p.getByTestId("block-ghost")).toContainText("놓을 자리로 끌기");
  await p.mouse.up();
  await pull(p, await at(row(p, "text")), await at(card(row(p, "pause")), 0.8));
  await p.keyboard.press("Escape");
  await expect(p.getByTestId("block-ghost")).toHaveCount(0);
  await p.mouse.up();
  await expect(p.getByTestId("block-changes")).toBeDisabled();
  await p.getByTestId("block-rows").evaluate((e) => e.scrollTo(0, 9999));
  await pull(p, await at(row(p, "choice")), await at(p.getByTestId("block-rows").getByTestId("block-add-here").last()));
  await p.mouse.up();
  await expect(p.getByTestId("block-changes")).toBeDisabled(); // 선택지는 이미 끝의 바로 앞
  // 누르기는 그대로 칸을 열어요
  await row(p, "pause").click();
  await expect(p.getByTestId("block-panel")).toContainText("잠깐 멈춤");
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("PC · 흐름도: 갈래에 넣기 · 맨 끝에 넣기 · 단추 · 끌어서 빈 갈래로", async ({ browser }) => {
  test.setTimeout(120_000);
  const g = await person(browser, GM);
  const p = g.page;
  await desk(p, NAME);
  await p.getByTestId("view-flow").click();
  const view = p.getByTestId("block-flow");
  await p.getByTestId("flow-fork").first().click();
  await p.getByTestId("pick-flag").click();
  expect(await kinds(p, "block-node")).toBe("text pause choice flag end");
  await view.evaluate((e) => e.scrollTo(e.scrollLeft, 9999));
  await p.getByTestId("flow-add").click();
  await p.getByTestId("pick-effect").click();
  expect((await kinds(p, "block-node")).split(" ").slice(-2).join(" ")).toBe("effect end");
  await card(node(p, "effect")).getByTestId("row-del").click();
  await expect(node(p, "effect")).toHaveCount(0);
  await p.getByRole("button", { name: "작게" }).click();
  await view.evaluate((e) => e.scrollTo(e.scrollLeft, 0));
  // 빈 갈래(둘째)의 이름표로
  await pull(p, await at(node(p, "text")), await at(p.getByTestId("flow-fork").nth(1)));
  await expect(p.getByTestId("block-ghost")).toContainText("안으로");
  await shot(p, "10-drag-flow");
  await p.mouse.up();
  await p.getByTestId("view-list").click();
  await expect(p.getByTestId("block-fork").nth(1).getByTestId("block-row")).toHaveCount(1);
  await p.getByTestId("view-flow").click();
  // 상자의 아래 반쪽 → 그 아래
  await pull(p, await at(node(p, "text")), await at(card(node(p, "pause")), 0.8));
  await shot(p, "11-drag-flow-after");
  await p.mouse.up();
  await p.getByTestId("view-list").click();
  expect(await kinds(p)).toBe("pause text choice flag end");
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

/** 블록을 아주 많이(순서 목록이 길어지게) — 문으로 바로 */
const many = async (p: Page, name: string, count: number) => {
  await desk(p);
  await p.getByTestId("entry-add").first().click();
  await p.getByTestId("entry-n").fill(name);
  const end = p.getByTestId("block-rows").getByTestId("block-add-here").last();
  await add(p, end, "pause");
  await card(row(p, "pause").first()).getByTestId("row-copy").click();
  for (let i = 1; i < count; i++) await p.getByTestId("block-rows").getByTestId("block-paste").last().click();
  await expect(row(p, "pause")).toHaveCount(count);
  if (await p.getByTestId("block-close").isVisible()) await p.getByTestId("block-close").click();
};
const seen = (l: Locator) => l.evaluate((e) => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest("[data-testid]") === e || e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); });

test("PC · 길어지면 칸 안에서 넘어가고 버튼 줄은 늘 보임 · 끌면서 저절로 넘어감 · 왼쪽 머리 고정", async ({ browser }) => {
  test.setTimeout(120_000);
  const g = await person(browser, GM);
  const p = g.page;
  await many(p, "끝없는 계단", 24);
  const box = p.getByTestId("block-rows");
  await box.evaluate((e) => e.scrollTo(0, 9999));
  for (const t of ["view-list", "view-flow"]) expect(await seen(p.getByTestId(t)), t).toBe(true);
  await expect(p.getByTestId("block-clip")).toBeInViewport();
  await shot(p, "20-long");
  // 설정을 접으면 블록 칸이 남은 높이에 꼭 맞아요
  await p.getByTestId("entry-set").click();
  expect(await p.getByTestId("block-deck").evaluate((e) => e.parentElement!.scrollHeight - e.parentElement!.clientHeight)).toBeLessThanOrEqual(1);
  // 끝을 집어서 위 가장자리에 대고 있으면 맨 위까지
  await p.getByTestId("block-clip").getByRole("button").click();
  await box.evaluate((e) => e.scrollTo(0, 9999));
  const b = (await box.boundingBox())!;
  await pull(p, await at(row(p, "end")), { x: b.x + b.width / 2, y: b.y + 10 });
  await expect.poll(() => box.evaluate((e) => e.scrollTop), { timeout: 10_000 }).toBe(0);
  await p.mouse.move(b.x + b.width / 2, b.y + 14);
  await p.waitForTimeout(100);
  await expect(p.getByTestId("block-ghost")).toContainText("맨 앞으로");
  await p.mouse.up();
  expect((await kinds(p)).startsWith("end pause")).toBe(true);
  await undo(p);
  expect((await kinds(p)).endsWith("pause end")).toBe(true);
  // 왼쪽
  for (let i = 0; i < 12; i++) await p.getByTestId("entry-add").first().click();
  const nav = p.getByRole("region", { name: "장소 · 진입" });
  await nav.evaluate((e) => e.scrollTo(0, 9999));
  for (const t of ["entry-q", "flags-open", "place-stub"]) expect(await seen(p.getByTestId(t)), t).toBe(true);
  await shot(p, "21-tree");
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("폰: 블록 넣기 창이 뜸 · 블록의 단추 · 손잡이로 끌기 · 몸통을 밀면 넘기기 · 버튼 줄과 머리 고정 · 흐름도", async ({ browser }) => {
  test.setTimeout(180_000);
  const g = await person(browser, GM, phone);
  const p = g.page;
  await desk(p, NAME);
  await shot(p, "30-phone");
  // [여기에 블록 넣기] — 창이 보이고, 고르면 들어가요
  await p.getByTestId("block-fork").first().getByTestId("block-add-here").tap();
  await expect(p.getByTestId("block-pick")).toBeVisible();
  await shot(p, "31-phone-pick");
  await p.getByTestId("pick-flag").tap();
  await expect(p.getByTestId("block-pick")).toBeHidden();
  await p.getByTestId("block-close").tap();
  expect(await kinds(p)).toBe("text pause choice flag end");
  // 나머지 창도(안에 든 것이 있는 블록 지우기 · 플래그 · 새 장소)
  await card(row(p, "choice")).getByTestId("row-del").tap();
  await expect(p.getByTestId("block-ask")).toBeVisible();
  await p.getByTestId("block-ask").getByRole("button", { name: "그만두기" }).tap();
  // 단추
  await card(row(p, "text")).getByTestId("row-down").tap();
  expect(await kinds(p)).toBe("pause text choice flag end");
  await undo(p);
  await card(row(p, "text")).getByTestId("row-after").tap();
  await expect(p.getByTestId("block-pick")).toBeVisible();
  await p.keyboard.press("Escape");
  // 손잡이로 끌기
  await p.getByTestId("block-deck").evaluate((e) => e.scrollIntoView());
  const to = await at(card(row(p, "pause")), 0.8);
  let drop = await finger(p, await at(card(row(p, "text")).getByTestId("block-grip")), to);
  await expect(p.getByTestId("block-ghost")).toBeVisible();
  await shot(p, "32-phone-drag");
  await drop();
  expect(await kinds(p)).toBe("pause text choice flag end");
  await expect(p.getByTestId("block-panel")).toHaveCount(0);
  await undo(p);
  // 몸통을 밀면 넘겨 보기만
  const was = await kinds(p);
  const mid = await at(row(p, "pause"));
  drop = await finger(p, mid, { x: mid.x, y: mid.y - 160 });
  await expect(p.getByTestId("block-ghost")).toHaveCount(0);
  await drop();
  expect(await kinds(p)).toBe(was);
  // 흐름도
  await p.getByTestId("view-flow").tap();
  await shot(p, "33-phone-flow");
  const fork = p.getByTestId("flow-fork").nth(1);
  await fork.scrollIntoViewIfNeeded();
  await fork.tap();
  await p.getByTestId("pick-effect").tap();
  await p.getByTestId("block-close").tap();
  await expect(node(p, "effect")).toHaveCount(1);
  await card(node(p, "effect")).getByTestId("row-del").tap();
  await expect(node(p, "effect")).toHaveCount(0);
  await p.getByTestId("block-flow").evaluate((e) => e.scrollTo(e.scrollLeft, 0));
  drop = await finger(p, await at(card(node(p, "text")).getByTestId("block-grip")), await at(card(node(p, "pause")), 0.8));
  await shot(p, "34-phone-flow-drag");
  await drop();
  expect((await kinds(p, "block-node")).startsWith("pause text")).toBe(true);
  // 목록으로 — 창 둘
  await p.getByRole("button", { name: "목록으로" }).first().tap();
  await p.getByTestId("flags-open").tap();
  await expect(p.locator("dialog[open]")).toBeVisible();
  await shot(p, "35-phone-flags");
  await p.keyboard.press("Escape");
  await p.getByTestId("place-stub").tap();
  await expect(p.getByTestId("place-ask")).toBeVisible();
  await p.keyboard.press("Escape");
  for (let i = 0; i < 12; i++) {
    await p.getByTestId("entry-add").first().tap();
    await p.getByRole("button", { name: "목록으로" }).first().tap();
  }
  await p.getByTestId("tree-head").evaluate((e) => { let x: HTMLElement | null = e as HTMLElement; while (x && !(x.scrollHeight > x.clientHeight + 1 && getComputedStyle(x).overflowY === "auto")) x = x.parentElement; x?.scrollTo(0, 9999); });
  for (const t of ["entry-q", "flags-open", "place-stub"]) expect(await seen(p.getByTestId(t)), t).toBe(true);
  await shot(p, "36-phone-tree");
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("폰: 긴 순서 목록 — 버튼 줄이 늘 보이고 칸 안에서 넘어감", async ({ browser }) => {
  test.setTimeout(120_000);
  const g = await person(browser, GM, phone);
  const p = g.page;
  await many(p, "끝없는 복도", 16);
  await p.getByTestId("entry-set").tap();
  const box = p.getByTestId("block-rows");
  await box.evaluate((e) => (e.scrollIntoView({ block: "end" }), e.scrollTo(0, 9999)));
  await shot(p, "40-phone-long");
  expect(await box.evaluate((e) => e.scrollTop)).toBeGreaterThan(200);
  for (const t of ["view-list", "view-flow"]) expect(await seen(p.getByTestId(t)), t).toBe(true);
  expect(await rows(p).last().evaluate((e) => e.getBoundingClientRect().bottom <= window.innerHeight)).toBe(true);
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("폰: 다른 GM 화면의 창도 뜸(장소 · 지도에서 고치다가 나가기) · 장소 이름 줄의 [이 장소의 진입 · 블록 쓰기]", async ({ browser }) => {
  const g = await person(browser, GM, phone);
  const p = g.page;
  await p.goto(`/b/${board}/${world}/places`);
  await p.getByTestId("place-add").first().tap();
  await p.getByTestId("lf-n").fill("종탑 아래");
  await p.getByTestId("place-draft-on").tap(); // 비운 칸이 있어도 저장되게
  await p.getByTestId("place-save").tap();
  const link = p.getByRole("link", { name: "이 장소의 진입 · 블록 쓰기" });
  await expect(link).toBeVisible(); // 어느 탭에서나 — 이름 아래 버튼 줄
  await shot(p, "50-phone-place");
  await p.getByTestId("lf-n").fill("종탑 꼭대기");
  await link.tap();
  await expect(p.getByTestId("world-leave")).toBeVisible();
  await p.getByTestId("world-leave").getByRole("button").first().tap();
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});
