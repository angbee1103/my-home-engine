import { expect, test, type Page } from "@playwright/test";
import { person, worldBoard } from "./helpers";

/**
 * 세계형 W9-⑤-나 화면 시험(진짜 서버) — 시험 플레이: 준비 중인 세계 · 설정 · 진입 누르기와 카드 · 매번 고르기 · 조건 무시 · 전투 · 시간 보내기 · 옆 칸 · 지나온 블록 ·
 * 블록 편집기의 저장 안 한 모습 · 진짜 세계에는 흔적 없음 · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

const [OWNER, GM, M2, CO] = ["pinecone", "chestnut", "ginkgo", "acorn"];
const phone = { width: 390, height: 844 };
const LOOKS = [["modern", "light"], ["sf", "teal"], ["gothic", "wine"], ["retro", "beige"]] as const;
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS}/w38-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-try-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
const char = (name: string) => ({ name, pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } });
let [board, world, hall] = ["", "", ""];
const id: Record<string, string> = {};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const wide = (page: Page) => page.locator("main").evaluate((root) => [...root.querySelectorAll<HTMLElement>("*")].flatMap((e) => {
  const r = e.getBoundingClientRect();
  if (!r.width || getComputedStyle(e).visibility === "hidden") return [];
  const side = ["auto", "scroll"].includes(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1;
  return r.right > window.innerWidth + 1 || side ? [`${e.tagName} ${(e.textContent || "").slice(0, 20)}`] : [];
}).slice(0, 5));
const small = (page: Page) => page.locator("main").evaluate((root) => [...root.querySelectorAll("button, select, input")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && !["checkbox", "file"].includes(e.getAttribute("type") ?? "") && (r.height < 40 || r.width < 24); }).map((e) => (e.textContent || e.getAttribute("aria-label") || e.tagName).slice(0, 20)));
const open = async (page: Page, path: string) => {
  await page.route(/youtube(-nocookie)?\.com|ytimg\.com/, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
  await page.goto(`/b/${board}/${world}/${path}`);
};
const tool = async (page: Page) => {
  await open(page, "tool?s=try");
  await expect(page.getByTestId("try-start")).toBeVisible();
};
const pick = async (page: Page, box: string, name: string) => {
  const at = page.getByTestId(box).getByRole("combobox");
  if ((await at.inputValue()) === name) return; // 이미 고른 것
  await at.fill(name);
  await page.getByRole("option", { name: new RegExp(`^${name}`) }).first().click();
};
const tab = (page: Page, box: string, name: string) => page.getByTestId(box).getByRole("button", { name, exact: true }).click();
/** 설정에서 장소 없이 진입 하나를 골라 시작 */
const begin = async (page: Page, entry: string, judge = "") => {
  await pick(page, "try-place", "장소 없이");
  if (entry) await pick(page, "try-entry", entry);
  if (judge) await page.getByTestId("try-judge").getByRole("button", { name: judge }).click();
  await page.getByTestId("try-start").click();
  await expect(page.getByTestId("try-run")).toBeVisible();
};
const log = (page: Page) => page.getByTestId("try-log");
const ent = async (page: Page, name: string) => {
  await page.getByTestId("try-run").getByRole("searchbox").fill(name);
  return page.getByTestId("try-ent").filter({ hasText: name }).first();
};
const press = async (page: Page, name: string) => (await ent(page, name)).getByTestId("try-press").click();
const clean = (...l: { w: { errors: string[]; csp: string[] } }[]) => { for (const x of l) expect([...x.w.errors, ...x.w.csp]).toEqual([]); };
/** 문을 부른 것 가운데 시험 중에 가면 안 되는 것 */
const calls = (page: Page): string[] => {
  const got: string[] = [];
  page.on("request", (r) => { const m = /\/api\/door\/(w_\w+)/.exec(r.url()); if (m) got.push(m[1]!); });
  return got;
};

test("준비: 세계", async ({ browser }) => {
  const o = await person(browser, OWNER!);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  board = await worldBoard(o.page, "시험 세계");
  const g = await person(browser, GM!);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "안개 부두", one: "안개가 걷히지 않는 곳" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
});

test("준비 중인 세계: 처음 칸이 시험 플레이 · 막힌 칸에는 [시험 플레이로] · 빈 세계도 시작됨", async ({ browser }) => {
  const g = await person(browser, GM!);
  await open(g.page, "tool");
  await expect(g.page.getByTestId("try-banner")).toContainText("기록 없음");
  await tab(g.page, "try-tabs", "시험 캐릭터");
  await expect(g.page.getByTestId("try-who").getByRole("button", { name: "참여 캐릭터 복사" })).toBeDisabled();
  await g.page.getByTestId("tool-sec-chr").click();
  await expect(g.page.getByTestId("tool-shut")).toContainText("준비 중인 세계");
  await g.page.getByTestId("tool-to-try").click();
  await g.page.getByTestId("try-start").click();
  await expect(log(g.page)).toContainText("시험 시작");
  await shot(g.page, "01-prep");
  clean(g);
});

test("시작: 캐릭터 · 방 · 연습 블록", async ({ browser }) => {
  const g = await person(browser, GM!);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2!);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO!);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "부두 방", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  for (const k of ["places", "give", "blocks"]) await door(g.page, "w_lab", [hall, k, null]);
});

test("누르기 · 카드 · 되돌리기 · 처음부터 — 시험 중에는 서버를 안 불러요", async ({ browser }) => {
  const g = await person(browser, GM!);
  await tool(g.page);
  await expect(g.page.getByTestId("try-pre")).toContainText("고른 진입 없음");
  const got = calls(g.page);
  await begin(g.page, "선택지 · 누른 사람");
  await log(g.page).getByRole("button", { name: "왼쪽" }).click();
  await expect(log(g.page)).toContainText("왼쪽 복도로 들어섰어요.");
  await g.page.getByTestId("try-undo").click();
  await expect(log(g.page)).not.toContainText("왼쪽 복도로 들어섰어요.");
  await log(g.page).getByRole("button", { name: "오른쪽" }).click();
  await expect(log(g.page)).toContainText("오른쪽 계단을 내려갔어요.");
  // 지나온 블록 — 새 탭의 블록 편집기에서 그 블록이 열린 채로
  await tab(g.page, "try-side-tabs", "지나온 블록");
  await expect(g.page.getByTestId("try-trail")).toHaveCount(2);
  await shot(g.page, "02-trail");
  const [ed] = await Promise.all([g.page.waitForEvent("popup"), g.page.getByTestId("try-trail").last().getByRole("link").click()]);
  await expect(ed.getByTestId("block-panel")).toBeVisible();
  await expect(ed.getByTestId("lf-q")).toHaveValue("어느 쪽으로 갈까요?");
  await ed.close();
  await g.page.getByTestId("try-again").click();
  await expect(log(g.page)).not.toContainText("오른쪽 계단을 내려갔어요.");
  await expect(log(g.page).getByTestId("choice-card")).toBeVisible();
  expect(got).toEqual([]);
  clean(g);
});

test("매번 고르기 · 늘 성공 · 동료 몫 · 조건 무시하고 누르기", async ({ browser }) => {
  const g = await person(browser, GM!);
  await tool(g.page);
  await tab(g.page, "try-tabs", "시험 캐릭터");
  await g.page.getByTestId("try-mates").getByRole("button", { name: "시험 동료 늘리기" }).click();
  await g.page.getByTestId("try-mates").getByRole("button", { name: "시험 동료 늘리기" }).click();
  await tab(g.page, "try-tabs", "시작");
  await begin(g.page, "판정 · 전원 각자", "매번 고르기");
  for (const [i, k] of (["ask-ok", "ask-fail", "ask-ok"] as const).entries()) {
    await log(g.page).getByTestId("judge-roll-btn").first().click();
    await expect(g.page.getByTestId("try-ask")).toContainText("성공수치");
    if (!i) await shot(g.page, "03-ask");
    await g.page.getByTestId(k).click();
    await expect(g.page.getByTestId("try-ask")).toBeHidden();
  }
  await expect(log(g.page).getByTestId("judge-card").last()).toContainText("실패");
  await expect(g.page.getByTestId("try-busy")).toBeHidden();
  // 잠긴 진입 — 까닭이 보이고, 조건을 무시하고 눌러져요
  const r = await ent(g.page, "잠긴 진입");
  await expect(r).toHaveAttribute("data-st", "lock");
  await expect(r.getByTestId("try-why")).toContainText("연습 플래그");
  await shot(g.page, "04-lock");
  await r.getByTestId("try-press").click();
  await expect(log(g.page)).toContainText("잠금이 풀렸어요.");
  await expect(await ent(g.page, "숨김 진입")).toHaveAttribute("data-st", "hide");
  // 플래그를 켜면 열림으로
  await tab(g.page, "try-side-tabs", "플래그 · 세계");
  await g.page.getByTestId("put-flag").filter({ hasText: "연습 플래그" }).first().getByRole("switch").click();
  await expect(await ent(g.page, "숨김 진입")).toHaveAttribute("data-st", "open");
  // 시험 중에 판정 방식을 바꿔도 돼요
  await tab(g.page, "try-acts", "시간 · 판정");
  await g.page.getByTestId("try-judge").getByRole("button", { name: "늘 성공" }).click();
  await g.page.getByTestId("try-luck").getByRole("button", { name: "매번 고르기" }).click();
  await shot(g.page, "05-time");
  await tab(g.page, "try-acts", "진입");
  await press(g.page, "판정 · 꼭 실패");
  await log(g.page).getByTestId("judge-roll-btn").first().click().catch(() => undefined);
  await expect(g.page.getByTestId("try-note").filter({ hasText: "주사위로는 안 나오는 결과" }).or(log(g.page).getByText("주사위로는 안 나오는 결과"))).toBeVisible();
  await press(g.page, "확률 50");
  await expect(g.page.getByTestId("ask-opt")).toHaveCount(3);
  await g.page.getByTestId("ask-opt").last().click();
  await expect(g.page.getByTestId("try-ask")).toBeHidden();
  clean(g);
});

test("시계는 멈춰 있고 [시간 보내기]로만 흘러요 · 제한시간 · 다수결의 시간 끝", async ({ browser }) => {
  const g = await person(browser, GM!);
  await tool(g.page);
  await begin(g.page, "제한시간 · 30초");
  await expect(g.page.getByTestId("timer-chip")).toContainText("00:30");
  await g.page.waitForTimeout(2500);
  await expect(g.page.getByTestId("timer-chip")).toContainText("00:30");
  await tab(g.page, "try-acts", "시간 · 판정");
  await expect(g.page.getByTestId("try-due")).toContainText("제한시간 끝까지 · 30초");
  await shot(g.page, "06-timer");
  await g.page.getByTestId("try-due").click();
  await expect(log(g.page)).toContainText("천장이 무너졌어요!");
  await g.page.getByTestId("try-undo").click();
  await expect(g.page.getByTestId("timer-chip")).toContainText("00:30");
  await g.page.getByTestId("timer-stop").click();
  await g.page.getByTestId("timer-stop-yes").click();
  await expect(g.page.getByTestId("timer-chip")).toBeHidden();
  clean(g);
});

test("전투 — 플레이 화면의 카드와 행동 줄 그대로 · 늘 성공으로 도주", async ({ browser }) => {
  const g = await person(browser, GM!);
  await tool(g.page);
  await begin(g.page, "전투 준비", "늘 성공");
  await press(g.page, "전투 · 좀비 둘");
  await expect(g.page.getByTestId("battle-top")).toBeVisible();
  await expect(g.page.getByTestId("battle-bar")).toBeVisible();
  await shot(g.page, "07-battle");
  const bar = g.page.getByTestId("battle-bar");
  await bar.getByRole("tab", { name: "도주" }).click();
  await g.page.getByTestId("battle-send").click();
  await expect(g.page.getByTestId("battle-top")).toBeHidden();
  await shot(g.page, "08-flee");
  // 덤비고 — 턴이 끝나게 시간을 보내요
  await g.page.getByTestId("try-undo").click();
  await expect(bar).toBeVisible();
  await tab(g.page, "try-acts", "시간 · 판정");
  await g.page.getByTestId("try-due").click();
  await expect(g.page.getByTestId("battle-top")).toContainText("2");
  clean(g);
});

test("장소 옮기기 — 막힌 까닭 · 조건 무시 · 창은 열린다는 줄까지", async ({ browser }) => {
  const g = await person(browser, GM!);
  await tool(g.page);
  await expect(g.page.getByTestId("try-place").getByRole("combobox")).toHaveValue("실험 마당");
  await g.page.getByTestId("try-start").click();
  await expect(g.page.getByTestId("try-at")).toContainText("실험 마당");
  await tab(g.page, "try-acts", "이동");
  await pick(g.page, "try-to", "비밀 연구실");
  await expect(g.page.getByTestId("try-move-why")).toContainText("연구실 해금");
  await shot(g.page, "09-move");
  await g.page.getByTestId("try-move").click();
  await expect(g.page.getByTestId("try-at")).toContainText("비밀 연구실");
  await expect(log(g.page)).toContainText("먼지 쌓인 기계");
  await g.page.getByTestId("try-undo").click();
  await expect(g.page.getByTestId("try-at")).toContainText("실험 마당");
  clean(g);
});

test("참여 캐릭터 복사 · 가방에서 쓰기 · 옆 칸에서 바꾸기 — 진짜 캐릭터와 대화방은 그대로", async ({ browser }) => {
  const g = await person(browser, GM!);
  await open(g.page, "tool?s=try");
  const real = async () => JSON.stringify([await door(g.page, "w_tool_char", [world, id["이슬"]], false), await door(g.page, "w_tool_world", [world], false), await door(g.page, "w_tool_log", [world, { flt: "all", q: "", page: 1, per: 10 }], false), (await door<{ lines: unknown[] }>(g.page, "w_msgs", [hall, null], false)).lines.length]);
  const before = await real();
  await tool(g.page);
  await pick(g.page, "try-place", "장소 없이");
  await tab(g.page, "try-tabs", "시험 캐릭터");
  await g.page.getByTestId("try-who").getByRole("button", { name: "참여 캐릭터 복사" }).click();
  await pick(g.page, "try-copy", "이슬");
  await shot(g.page, "13-copy");
  await g.page.getByTestId("try-start").click();
  await expect(log(g.page)).toContainText("시험 시작");
  const side = g.page.getByTestId("try-side");
  const hp = side.getByTestId("put-bar").filter({ hasText: "체력" }).getByRole("textbox");
  await expect(hp).toHaveValue("100");
  await hp.fill("40");
  await hp.blur();
  await tab(g.page, "tool-tabs", "아이템 · 화폐");
  await pick(g.page, "tool-give", "깨끗한 붕대");
  await side.getByTestId("tool-give-go").click();
  await tab(g.page, "try-acts", "아이템");
  await g.page.getByTestId("try-run").getByRole("searchbox").fill("깨끗한 붕대");
  await shot(g.page, "14-bag");
  const item = g.page.getByTestId("try-item").filter({ hasText: "깨끗한 붕대" }).first();
  await item.getByTestId("try-use").click();
  if (await item.getByRole("group").isVisible()) await item.getByTestId("try-use").click();
  await expect(log(g.page)).toContainText("깨끗한 붕대");
  await tab(g.page, "tool-tabs", "상태");
  await expect(hp).toHaveValue("50");
  await g.page.getByTestId("try-stop").click();
  await expect(g.page.getByTestId("try-start")).toBeVisible();
  expect(await real()).toBe(before);
  clean(g);
});

test("블록 편집기의 [시험 플레이] — 저장 안 한 모습 그대로 · 지나온 블록을 누르면 편집기의 그 블록 · 고치던 것은 그대로", async ({ browser }) => {
  const g = await person(browser, GM!);
  await open(g.page, "blocks");
  await g.page.getByTestId("entry-q").fill("캐릭터마다 1번");
  await g.page.getByTestId("entry-item").filter({ hasText: "캐릭터마다 1번" }).first().click();
  await g.page.locator('[data-testid="block-row"][data-t="text"]').first().click();
  await g.page.getByTestId("bf-body").fill("아직 저장 안 한 글.");
  await expect(g.page.getByTestId("block-changes")).toBeEnabled();
  await shot(g.page, "15-desk");
  await g.page.getByTestId("block-try").click();
  await expect(g.page.getByTestId("try-banner")).toContainText("저장 전 블록 그대로");
  await expect(g.page.getByTestId("try-entry").getByRole("combobox")).toHaveValue("캐릭터마다 1번");
  await g.page.getByTestId("try-start").click();
  await expect(log(g.page)).toContainText("아직 저장 안 한 글.");
  await shot(g.page, "16-desk-run");
  await tab(g.page, "try-side-tabs", "지나온 블록");
  await g.page.getByTestId("try-trail").first().getByRole("button").click();
  await expect(g.page.getByTestId("bf-body")).toContainText("아직 저장 안 한 글.");
  await expect(g.page.getByTestId("block-changes")).toBeEnabled();
  await g.page.getByTestId("bf-body").fill("한 번 더 고친 글.");
  await g.page.getByTestId("block-try").click();
  await expect(g.page.getByTestId("try-stale")).toBeVisible();
  await g.page.getByTestId("try-again").click();
  await expect(log(g.page)).toContainText("한 번 더 고친 글.");
  await expect(g.page.getByTestId("try-stale")).toBeHidden();
  await g.page.getByTestId("try-back").click();
  await expect(g.page.getByTestId("block-changes")).toBeEnabled();
  // 세계에는 안 걸렸어요
  const now = await door<{ entries: { n: string; blocks: unknown }[] }>(g.page, "w_block_base", [world], false);
  expect(JSON.stringify(now.entries.find((e) => e.n === "캐릭터마다 1번"))).toContain("캐릭터마다 한 번이에요.");
  clean(g);
});

test("[잃기] · [얻기]의 행동 횟수 — 편집기의 칸 · 시험 플레이에서 2/2 → 1/2 → 0/2(막힘) → 1/2 · PC와 폰", async ({ browser }) => {
  const g = await person(browser, GM!);
  const p = g.page;
  await open(p, "blocks");
  await p.getByTestId("entry-q").fill("가파른 비탈");
  await p.getByTestId("entry-item").filter({ hasText: "가파른 비탈" }).first().click();
  const row = p.locator('[data-testid="block-row"][data-t="lose"]').first();
  await expect(row).toContainText("행동 횟수 · 탐색 1");
  await row.click();
  const panel = p.getByTestId("block-panel");
  await expect(panel.getByRole("combobox", { name: "어느 행동 횟수" })).toHaveValue("explore");
  await expect(panel).toContainText("3 / 3 → 2 / 3");
  await shot(p, "17-lose-act");
  // 종류를 바꾸면 앞에서 고른 것이 안 남고, 하루 횟수를 안 정한 종류는 알려 줘요
  await panel.getByRole("button", { name: "화폐", exact: true }).click();
  await panel.getByRole("button", { name: "행동 횟수", exact: true }).click();
  await expect(panel.getByRole("combobox", { name: "어느 행동 횟수" })).toHaveValue("");
  await panel.getByRole("combobox", { name: "어느 행동 횟수" }).selectOption("search");
  await expect(panel.getByTestId("block-soft")).toContainText("하루 횟수를 정하지 않은 세계");
  await panel.getByRole("combobox", { name: "어느 행동 횟수" }).selectOption("explore");
  await expect(panel.getByTestId("block-soft")).toHaveCount(0);
  await p.setViewportSize(phone);
  await shot(p, "17-lose-act-phone");
  expect([await fits(p), await wide(p), await small(p)]).toEqual([true, [], []]);
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.getByTestId("block-try").click();
  await p.getByTestId("try-start").click();
  const go = async (opt: string, want: string) => {
    await log(p).getByRole("button", { name: opt }).last().click();
    await expect(log(p)).toContainText(want);
  };
  await go("단숨에 오른다", "행동 횟수(탐색) 1 잃음 · 남은 횟수 1 / 2");
  await press(p, "가파른 비탈");
  await go("단숨에 오른다", "행동 횟수(탐색) 1 잃음 · 남은 횟수 0 / 2");
  await expect((await ent(p, "잔해 뒤지기")).getByTestId("try-press")).toHaveText("조건 무시하고 누르기");
  await press(p, "가파른 비탈");
  await go("잠깐 쉰다", "행동 횟수(탐색) 1 회복 · 남은 횟수 1 / 2");
  await expect((await ent(p, "잔해 뒤지기")).getByTestId("try-press")).toHaveText("누르기");
  await shot(p, "18-lose-act-run");
  clean(g);
});

test("덜 채운 항목 — GM에게 한 줄 · 누르면 그 항목으로", async ({ browser }) => {
  const g = await person(browser, GM!);
  await open(g.page, "blocks");
  await g.page.getByTestId("entry-q").fill("얻기 · 화폐 20");
  await g.page.getByTestId("entry-item").filter({ hasText: "얻기 · 화폐 20" }).first().click();
  await g.page.getByTestId("block-rows").getByTestId("block-add-here").last().click();
  await g.page.getByTestId("pick-move").click();
  const p = g.page.getByTestId("block-panel");
  await p.getByRole("combobox").first().fill("아직 없는 곳");
  await p.getByRole("button", { name: /아직 없는 곳/ }).first().click();
  await expect(g.page.getByTestId("toast").first()).toBeVisible();
  await g.page.getByTestId("block-try").click();
  await g.page.getByTestId("try-start").click();
  const note = g.page.getByTestId("try-note").filter({ hasText: "덜 채운 항목" });
  await expect(note).toContainText("아직 없는 곳");
  await shot(g.page, "17-stub");
  const [to] = await Promise.all([g.page.waitForEvent("popup"), note.getByRole("link", { name: "채우러 가기" }).click()]);
  await expect(to).toHaveURL(/places\?it=/);
  await to.close();
  clean(g);
});

test("큰 세계 — 아직 안 받은 진입은 누를 때 받아서 돌아요 · 목록은 나눠서 이어 받아요", async ({ browser }) => {
  const g = await person(browser, GM!);
  const got = calls(g.page);
  // 답을 "큰 세계"처럼: 진입 하나는 블록 없이 · 목록은 반만
  let rest: unknown[] = [];
  await g.page.route(/\/api\/door\/w_try_base/, async (r) => {
    const res = await r.fetch();
    const j = (await res.json()) as { data: { entries: { n: string; blocks: unknown[]; lazy?: true }[]; list: unknown[]; next: number | null } };
    for (const e of j.data.entries) if (e.n.startsWith("선택지 · 누른 사람")) Object.assign(e, { blocks: [], lazy: true });
    rest = j.data.list.splice(10);
    j.data.next = 10;
    await r.fulfill({ response: res, json: j });
  });
  await g.page.route(/\/api\/door\/w_try_more/, (r) => r.fulfill({ json: { ok: true, data: { list: rest, next: null } } }));
  await tool(g.page);
  await begin(g.page, "선택지 · 누른 사람");
  await expect(log(g.page).getByTestId("choice-card")).toBeVisible();
  expect(got.filter((x) => x === "w_try_more")).toHaveLength(1);
  expect(got.filter((x) => x === "w_block_open")).toHaveLength(1);
  // 한 번 받은 뒤에는 처음부터 다시 해도 안 받아요
  await g.page.getByTestId("try-again").click();
  await expect(log(g.page).getByTestId("choice-card")).toBeVisible();
  expect(got.filter((x) => x === "w_block_open")).toHaveLength(1);
  clean(g);
});

test("폰: 설정 · 진행 · 시험 상태를 오가며 눌러요", async ({ browser }) => {
  const p = await person(browser, GM!, phone);
  await tool(p.page);
  await begin(p.page, "선택지 · 누른 사람");
  await log(p.page).getByRole("button", { name: "왼쪽" }).tap().catch(() => log(p.page).getByRole("button", { name: "왼쪽" }).click());
  await expect(log(p.page)).toContainText("왼쪽 복도로 들어섰어요.");
  await shot(p.page, "18-phone-run");
  await p.page.getByTestId("gm-side-pv").click();
  await p.page.getByTestId("put-bar").filter({ hasText: "체력" }).getByRole("button", { name: "체력 줄이기" }).click();
  await shot(p.page, "19-phone-side");
  await p.page.getByTestId("gm-side-ed").click();
  await press(p.page, "전투 · 좀비 둘");
  await expect(p.page.getByTestId("battle-bar")).toBeVisible();
  await shot(p.page, "20-phone-battle");
  expect([await fits(p.page), await wide(p.page)]).toEqual([true, []]);
  await open(p.page, "blocks");
  await p.page.getByTestId("block-try").click();
  await expect(p.page.getByTestId("try-start")).toBeVisible();
  await shot(p.page, "21-phone-desk");
  clean(p);
});

test("테마 넷 × PC · 폰 — 넘치는 것 · 작은 단추 없음", async ({ browser }) => {
  const g = await person(browser, GM!);
  const p = await person(browser, GM!, phone);
  for (const [style, pal] of LOOKS) {
    await open(g.page, "tool?s=try");
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [who, x] of [["pc", g], ["phone", p]] as const) {
      await tool(x.page);
      await shot(x.page, `10-${style}-${who}-set`);
      expect([await fits(x.page), await wide(x.page), await small(x.page)], `${style} ${who} 설정`).toEqual([true, [], []]);
      await begin(x.page, "선택지 · 누른 사람");
      await shot(x.page, `11-${style}-${who}-run`);
      expect([await fits(x.page), await wide(x.page), await small(x.page)], `${style} ${who} 진행`).toEqual([true, [], []]);
      if (who === "phone") await x.page.getByTestId("gm-side-pv").click();
      await tab(x.page, "try-side-tabs", "플래그 · 세계");
      await shot(x.page, `12-${style}-${who}-side`);
      expect([await fits(x.page), await wide(x.page), await small(x.page)], `${style} ${who} 옆 칸`).toEqual([true, [], []]);
    }
  }
  clean(g, p);
});
