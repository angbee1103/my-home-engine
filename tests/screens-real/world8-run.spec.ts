import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 세계형 W4-① 화면 시험(진짜 서버 + 흉내 실시간 서버) — 진입 버튼 줄 · 선택지 카드 · 판정 카드 · GM의 "진행 중"과 [강제로 끝내기] ·
 * 세계 설정 › 판정 · 주사위 · 블록 연습실 · 테마 넷. 이름과 글은 지어낸 것이에요. 블록 연습실은 이 시험의 서버에서만 열려요(WORLD_LAB).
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
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS}/w8-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-run-${String(++n).padStart(16, "0")}`] : args;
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
const bar = (page: Page) => page.getByTestId("entry-bar");
const toast = (page: Page) => page.getByTestId("toast");
/** 진입 버튼 하나 — 줄에 있으면 거기서(옆으로 밀려 있어도 Playwright가 보이게 굴려요) · 없으면 [≡ 전체 목록]에서 */
/** force = 흐린 버튼(진행 중 · 잠김 — aria-disabled)도 눌러 까닭을 보기 */
const pressChip = async (page: Page, name: string, force = false) => {
  // 전체 목록 창도 버튼 줄 안에 있어서(닫혀 있으면 안 보임) 보이는 것만
  const inBar = bar(page).locator('[data-testid="entry-chip"]:visible').filter({ hasText: name });
  if (await inBar.count()) return inBar.first().click({ force });
  await page.getByTestId("entry-all").click();
  await page.getByTestId("entry-list").getByTestId("entry-chip").filter({ hasText: name }).first().click({ force });
};
const log = (page: Page) => page.getByTestId("log");

test("준비: 세계 · 두 캐릭터 · 방 · 블록 연습실", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("갈림길 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "안개 낀 역", one: "기차가 오지 않는 역" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "대합실", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "give", null]);
});

test("블록 연습실: GM의 연습 단추로 열면 입력 칸 위에 연습 진입이 떠요 · 접기 · 전체 목록", async ({ browser }) => {
  const g = await person(browser, GM);
  await open(g.page);
  // 연습 단추를 화면에서 눌러요 — 새로 고치지 않아도 GM의 버튼 줄이 바로 차야 해요(시험용 홈에서 찾은 것 · 2026-12-18)
  await expect(bar(g.page)).toContainText("지금 이 방에서 선택 가능한 것 없음");
  await g.page.getByTestId("lab").scrollIntoViewIfNeeded();
  await g.page.getByTestId("lab-blocks").click();
  await expect(toast(g.page)).toContainText("블록 연습실을 열었어요");
  await expect(bar(g.page).locator('[data-testid="entry-chip"]:visible').first()).toBeVisible();
  const c = await person(browser, CO);
  await open(c.page);
  await expect(bar(c.page)).toBeVisible();
  // 한 줄 — 머리글 · 누구로 고르는 줄이 없고, 버튼은 옆으로 밀어서 · 오른쪽 끝의 [≡]와 안 겹쳐요(고침 2026-12-18)
  await expect(bar(c.page)).not.toContainText("할 수 있는 것");
  await expect(c.page.locator('[data-testid^="entry-as-"]')).toHaveCount(0);
  const row = c.page.getByTestId("entry-row");
  await expect(row.getByTestId("entry-chip")).toHaveCount(79); // W10-①-가의 5 + 연습 진입 가운데 숨김 하나를 뺀 것(W8-②-나의 5 + W4-①의 22 + W4-②의 16 + W4-③의 15 + W7-⑥의 1 + W8-①의 4 + W8-①-나의 6 + W8-②-가의 5)
  const geo = await row.evaluate((e) => {
    const r = e.getBoundingClientRect();
    const all = document.querySelector('[data-testid="entry-all"]')!.getBoundingClientRect();
    const tops = [...e.querySelectorAll("button")].map((b) => b.getBoundingClientRect().top);
    return { scrolls: e.scrollWidth > e.clientWidth, oneLine: new Set(tops.map(Math.round)).size === 1, clear: all.left >= r.right - 0.5, bar: e.scrollHeight <= 52 };
  });
  expect(geo).toEqual({ scrolls: true, oneLine: true, clear: true, bar: true });
  // PC 마우스 휠로도 옆으로
  await row.hover();
  await c.page.mouse.wheel(0, 300);
  await expect.poll(() => row.evaluate((e) => e.scrollLeft)).toBeGreaterThan(0);
  await expect(bar(c.page).getByTestId("entry-all")).toBeVisible();
  await shot(c.page, "01-bar");
  await c.page.getByTestId("entry-all").click();
  await expect(c.page.getByTestId("entry-list")).toBeVisible();
  await expect(c.page.getByTestId("entry-list").getByTestId("entry-chip").filter({ hasText: "숨김 진입" })).toHaveCount(0);
  await expect(c.page.getByTestId("entry-list").getByTestId("entry-chip").filter({ hasText: "잠긴 진입" })).toHaveAttribute("data-lock", "1");
  await shot(c.page, "02-list");
  await c.page.keyboard.press("Escape");
  // 접으면 줄이 아예 없어지고 [펼치기]만 — 새로 열어도 접힌 채(이 기기)
  await c.page.getByTestId("entry-fold").click();
  await expect(c.page.getByTestId("entry-row")).toHaveCount(0);
  await expect(bar(c.page).locator('[data-testid="entry-chip"]:visible')).toHaveCount(0);
  await open(c.page);
  await expect(c.page.getByTestId("entry-row")).toHaveCount(0);
  await c.page.getByTestId("entry-fold").click();
  await expect(c.page.getByTestId("entry-row")).toBeVisible();
  expect([...c.w.errors, ...c.w.csp, ...g.w.errors]).toEqual([]);
});

test("누르기 · 글 · 선택지 카드: 누른 줄 · 굵게와 색 · 잠긴 선택지 · 고르면 그 갈래 · 남의 카드는 흐림", async ({ browser }) => {
  const [c, m] = [await person(browser, CO), await person(browser, M2)];
  await open(c.page);
  await open(m.page);
  await pressChip(c.page, "글 · 모두 · 누른 사람만");
  await expect(log(c.page)).toContainText('새벽 — "글 · 모두 · 누른 사람만" 선택');
  await expect(log(c.page).locator('[data-b="1"][data-c="point"]').last()).toHaveText("당신만");
  await expect(log(m.page)).toContainText("바람이 창문을 두드려요.");
  await expect(log(m.page)).not.toContainText("당신만 들리게");
  await pressChip(c.page, "선택지 · 누른 사람(잠김 하나)");
  const card = (p: Page) => log(p).getByTestId("choice-card").last();
  await expect(card(c.page)).toBeVisible();
  await expect(card(c.page).getByTestId("choice-opt-2")).toBeDisabled();
  await expect(card(c.page).getByTestId("choice-opt-2")).toContainText("연습 플래그를 켜면 열려요");
  await expect(card(m.page).getByTestId("choice-opt-0")).toBeDisabled();
  await shot(c.page, "03-choice");
  // 진행 중인 방에서 다른 진입을 누르면 시안 문구
  await pressChip(m.page, "판정 · 꼭 성공", true);
  await m.page.keyboard.press("Escape");
  await expect(m.page.getByTestId("toast")).toContainText("진행 중 — 종료 후 선택 가능");
  await card(c.page).getByTestId("choice-opt-1").click();
  await expect(log(c.page)).toContainText("오른쪽 계단을 내려갔어요.");
  await expect(card(m.page).getByTestId("choice-st")).toHaveText("결정 완료");
  expect([...c.w.errors, ...m.w.errors, ...c.w.csp]).toEqual([]);
});

test("판정 카드: 꼭 성공 · 전원 각자(내 [굴리기]) · 숨긴 판정은 감춘 문구 · GM은 숫자", async ({ browser }) => {
  const [c, m, g] = [await person(browser, CO), await person(browser, M2), await person(browser, GM)];
  for (const p of [c, m, g]) await open(p.page);
  const judge = (p: Page) => log(p).getByTestId("judge-card").last();
  await pressChip(c.page, "판정 · 꼭 성공");
  await expect(judge(c.page).getByTestId("judge-res")).toHaveText("성공");
  await expect(judge(c.page).getByTestId("judge-roll")).toHaveCount(1);
  await pressChip(c.page, "판정 · 전원 각자(절반 넘게)");
  await expect(judge(c.page).getByTestId("judge-roll-btn")).toBeVisible();
  await judge(c.page).getByTestId("judge-roll-btn").click();
  await judge(m.page).getByTestId("judge-roll-btn").click();
  await expect(judge(c.page).getByTestId("judge-res")).toBeVisible();
  await shot(c.page, "04-judge");
  await pressChip(c.page, "판정 · 숨김");
  await expect(log(c.page)).toContainText("어딘가 이상한 기분이 들어요.");
  await expect(judge(m.page).getByTestId("judge-hidden")).toContainText("결과 숨김");
  await expect(log(m.page)).not.toContainText("어딘가 이상한 기분이 들어요.");
  await g.page.reload();
  await linked(g.page);
  await expect(judge(g.page).getByTestId("judge-gm")).toBeVisible();
  await shot(g.page, "05-judge-gm");
  expect([...c.w.errors, ...m.w.errors, ...g.w.errors]).toEqual([]);
});

test("GM: 진행 중 표시 · [강제로 끝내기] · GM으로 누르기", async ({ browser }) => {
  const [c, g] = [await person(browser, CO), await person(browser, GM)];
  await open(c.page);
  await open(g.page);
  await pressChip(c.page, "선택지 · 다수결 20초(숨김 하나)");
  await expect(g.page.getByTestId("run-face")).toContainText("진행 중 · 선택지 · 다수결 20초(숨김 하나)");
  await expect(c.page.getByTestId("run-face")).toHaveCount(0);
  await shot(g.page, "06-run-face");
  await g.page.getByTestId("run-end").click();
  await g.page.getByTestId("run-end-yes").click();
  await expect(log(c.page)).toContainText('GM — 진행 중이던 "선택지 · 다수결 20초(숨김 하나)" 종료');
  await expect(log(c.page).getByTestId("choice-card").last().getByTestId("choice-st")).toHaveText("종료된 진행");
  await pressChip(g.page, "확률 50 · 30 · 나머지");
  await expect(log(g.page)).toContainText("확률");
  await expect(log(c.page)).not.toContainText("확률 ");
  expect([...c.w.errors, ...g.w.errors]).toEqual([]);
});

test("한 흐름이 한꺼번에 낸 줄은 1초씩 차례로 · 말하는 이로 눌러요(고침 2026-12-18)", async ({ browser }) => {
  const c = await person(browser, CO);
  await open(c.page);
  await pressChip(c.page, "갈래 안의 끝 · 합류");
  // 누른 줄 → 1초 → 카드(같은 거래의 줄이라 차례로 와요)
  const card = log(c.page).getByTestId("choice-card").filter({ hasText: "여기서 멈출까요?" }).last();
  await expect(card).toBeVisible();
  await card.getByTestId("choice-opt-1").click();
  await expect(log(c.page)).toContainText("계속 가요.");
  // "계속 가요." 바로 뒤에는 아직 없고, 조금 뒤에 붙어요
  await expect(log(c.page)).not.toContainText("합류했어요.", { timeout: 300 });
  await expect(log(c.page)).toContainText("합류했어요.", { timeout: 4000 });
  const order = await log(c.page).innerText();
  expect(order.lastIndexOf("계속 가요.")).toBeLessThan(order.lastIndexOf("합류했어요."));
  // 누른 줄의 이름 = 입력 칸의 말하는 이
  await expect(c.page.getByTestId("speaker")).toHaveAccessibleName(/새벽/);
  await expect(log(c.page)).toContainText('새벽 — "갈래 안의 끝 · 합류" 선택');
  // 다른 방에 있는 동안 생긴 줄은 돌아왔을 때 기다리지 않고 한 번에
  const m = await person(browser, M2);
  const side = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "매표소", mode: "all", hidden: false, chars: [id["이슬"]] }])).id;
  await open(m.page);
  await m.page.getByTestId("room").filter({ hasText: "매표소" }).click();
  await expect(m.page).toHaveURL(new RegExp(`r=${side}`));
  await pressChip(c.page, "글 · 모두 · 누른 사람만");
  await expect(log(c.page)).toContainText("바람이 창문을 두드려요.", { timeout: 4000 });
  await m.page.getByTestId("room").filter({ hasText: "대합실" }).click();
  await expect(log(m.page)).toContainText('새벽 — "글 · 모두 · 누른 사람만" 선택');
  await expect(log(m.page).getByText("바람이 창문을 두드려요.").last()).toBeVisible({ timeout: 300 });
  expect([...c.w.errors, ...c.w.csp, ...m.w.errors]).toEqual([]);
});

test("세계 설정 › 판정 · 주사위: 저장하면 다음 판정부터 · 대성공의 끝은 주사위 안", async ({ browser }) => {
  const g = await person(browser, GM);
  await g.page.goto(`/b/${board}/${world}/edit?sec=dice&sub=die`);
  await expect(g.page.getByTestId("dice-n")).toBeVisible();
  await g.page.getByTestId("dice-n").getByRole("button", { name: "주사위 개수 늘리기" }).click();
  await g.page.getByTestId("dice-show").getByRole("button", { name: "결과만" }).click();
  await shot(g.page, "07-dice");
  await g.page.getByTestId("set-sub-crit").click();
  await g.page.getByTestId("dice-crit").click();
  await expect(g.page.getByTestId("dice-hi")).toBeVisible();
  await g.page.getByTestId("set-sub-kind").click();
  await expect(g.page.getByTestId("dice-kind-search")).toBeVisible();
  await g.page.getByRole("button", { name: "저장", exact: true }).first().click();
  await expect.poll(async () => (await door<{ gm_side: { roll: { dieN: number; show: string; critOn: boolean } } }>(g.page, "w_get", [world], false)).gm_side.roll).toMatchObject({ dieN: 2, show: "res", critOn: true });
  expect(g.w.errors).toEqual([]);
});

const LOOKS = [["modern", "light"], ["sf", "teal"], ["gothic", "wine"], ["retro", "beige"]] as const;
test("테마 넷: 진입 버튼 줄 · 선택지 · 판정 카드의 모양이 서로 다르고 · PC와 폰에서 안 넘치고 · 누르는 자리 44px", async ({ browser }) => {
  test.setTimeout(300_000);
  const [g, a, p2] = [await person(browser, GM), await person(browser, CO), await person(browser, CO, phone)];
  await open(a.page);
  await pressChip(a.page, "선택지 · 누른 사람(잠김 하나)");
  const seen = new Set<string>();
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [p2.page, "phone"]] as const) {
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await expect(bar(p)).toBeVisible();
      await log(p).getByTestId("choice-card").last().scrollIntoViewIfNeeded();
      await shot(p, `10-${style}-${where}`);
      expect(await fits(p), `${style} ${where}`).toBe(true);
      const over = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-k="rcard"], [data-k="rcard"] *, [data-k~="ebar"] *')].filter((e) => e.offsetParent && !e.closest('[data-scroll="x"]') && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent?.slice(0, 20)));
      expect(over, `${style} ${where} 넘침`).toEqual([]);
      const small = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-k="rcard"] button, [data-k~="ebar"] button')].filter((e) => e.offsetParent).map((e) => [e.textContent, e.getBoundingClientRect()] as const).filter(([, r]) => Math.min(r.width, r.height) < 43.5).map(([t]) => t));
      expect(small, `${style} ${where} 누르는 자리`).toEqual([]);
    }
    seen.add(await a.page.evaluate(() => ["rcard", "chip"].map((k) => { const s = getComputedStyle(document.querySelector(`[data-k="${k}"]`)!); return [s.border, s.borderRadius, s.clipPath, s.boxShadow].join(); }).join("|")));
  }
  expect(seen.size, "네 테마의 모양이 모두 달라요").toBe(LOOKS.length);
  for (const p of [g, a, p2]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});
