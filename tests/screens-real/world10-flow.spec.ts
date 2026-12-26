import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 세계형 W4-③ 화면 시험(진짜 서버 + 흉내 실시간 서버) — 투표 · 퍼즐 · 제한시간 카드 · 머리줄 칩 · [제한시간 멈추기] · 일차 띠와 머리줄 칩 ·
 * 엔딩 카드 · 잠깐 멈춤의 "…" · 세계 설정 › 시간 · 시스템 › 켜기 · 알림 설정 창의 새 종류 · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w10-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-flw-${String(++n).padStart(16, "0")}`] : args;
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
const open = async (page: Page) => {
  await quiet(page);
  await page.goto(`/b/${board}/${world}/play?r=${hall}`);
  await expect(page.getByTestId("play")).toBeVisible();
  await linked(page);
};
const bar = (page: Page) => page.getByTestId("entry-bar");
const log = (page: Page) => page.getByTestId("log");
const card = (page: Page, t: string) => log(page).getByTestId(t).last();
const pressChip = async (page: Page, name: string) => {
  const inBar = bar(page).locator('[data-testid="entry-chip"]:visible').filter({ hasText: name });
  if (await inBar.count()) return inBar.first().click();
  await page.getByTestId("entry-all").click();
  await page.getByTestId("entry-list").getByTestId("entry-chip").filter({ hasText: name }).first().click();
};
const endRun = async (g: Page) => {
  const btn = g.getByTestId("run-end");
  if (await btn.isVisible()) {
    await btn.click();
    await g.getByTestId("run-end-yes").click();
    await expect(g.getByTestId("run-end")).toHaveCount(0);
  }
};

test("준비: 세계 · 두 캐릭터 · 방 · 블록 연습실(투표 · 제한시간 · 퍼즐이 켜져요)", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("흐름 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "멈춘 열차", one: "선로 위의 사흘" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "객실", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "blocks", null]);
});

test("세계 설정 › 시간 · 시스템 › 켜기: 표기 미리보기 · N 없는 표기는 고칠 것 · 대련은 전투가 켜져야 · 저장하면 머리줄 칩", async ({ browser }) => {
  const g = await person(browser, GM);
  await quiet(g.page);
  await g.page.goto(`/b/${board}/${world}/edit?sec=time&sub=day`);
  await expect(g.page.getByTestId("set-day-sample")).toHaveText("3일차");
  await g.page.getByTestId("set-day-fmt").getByRole("button", { name: "직접" }).click();
  const own = g.page.getByTestId("set-day-own");
  await own.fill("제막");
  await expect(own).toHaveAttribute("aria-invalid", "true");
  await expect(g.page.getByText("직접 쓴 일차 표기에 N을 넣어 주세요")).toBeVisible();
  await own.fill("제N칸");
  await expect(g.page.getByTestId("set-day-sample")).toHaveText("제3칸");
  await shot(g.page, "01-set-time");
  await g.page.getByTestId("set-sec-sys").click();
  await expect(g.page.getByTestId("set-sys-grp")).toContainText("기본 놀이 · 6/6");
  await g.page.getByTestId("set-sys-battle").click();
  await expect(g.page.getByTestId("set-sys-spar")).toBeDisabled();
  await expect(g.page.getByTestId("set-sys-spar")).toHaveAttribute("aria-checked", "false");
  await expect(g.page.getByTestId("set-sys-spar")).toContainText("전투를 먼저 켜야 해요");
  await g.page.getByTestId("set-sys-battle").click();
  await g.page.getByTestId("set-sys-grp").getByRole("button", { name: /더 하기/ }).click();
  await expect(g.page.getByTestId("set-sys-timer")).toHaveAttribute("aria-checked", "true");
  await expect(g.page.getByTestId("set-sys-madness")).toHaveAttribute("aria-checked", "true"); // 연습실이 정신력과 같이 켜요(W8-②-나) — 정신력을 끈 세계에서 못 켜는 것은 world27이 봐요
  await g.page.getByTestId("set-sys-gauge").click();
  await shot(g.page, "02-set-sys");
  await g.page.getByRole("button", { name: "저장", exact: true }).first().click();
  await expect.poll(async () => (await door<{ gm_side: { sys: Record<string, boolean>; time: { dayFmt: string; dayOwn: string } } }>(g.page, "w_get", [world], false)).gm_side.time).toMatchObject({ dayOn: true, dayFmt: "own", dayOwn: "제N칸" });
  expect((await door<{ gm_side: { sys: Record<string, boolean> } }>(g.page, "w_get", [world], false)).gm_side.sys.gauge).toBe(true);
  await open(g.page);
  await expect(g.page.getByTestId("play-day")).toHaveText("제1칸");
  expect(g.w.errors).toEqual([]);
});

test("투표: 익명은 개수만 · 모두 내면 결과 · 알림 설정 창에 투표 · 스토리 진행", async ({ browser }) => {
  const [c, m, g] = [await person(browser, CO), await person(browser, M2), await person(browser, GM)];
  await open(c.page);
  await open(m.page);
  await open(g.page);
  await pressChip(c.page, "투표 · 익명 · 모두 내면");
  await expect(card(m.page, "vote-card")).toBeVisible();
  await expect(card(m.page, "vote-card")).toContainText("[투표] 어디로 갈까요?");
  await card(c.page, "vote-card").getByTestId("vote-opt-1").click();
  await expect(card(m.page, "vote-card").getByTestId("vote-count")).toContainText("1 / 2명 투표 완료");
  await expect(card(g.page, "vote-card")).not.toContainText("새벽");
  await expect(card(c.page, "vote-card").getByTestId("vote-opt-1")).toHaveAttribute("aria-pressed", "true");
  await shot(m.page, "03-vote-wait");
  await card(m.page, "vote-card").getByTestId("vote-opt-1").click();
  await expect(card(g.page, "vote-card").getByTestId("vote-result")).toHaveText("결과: 옥상 (2표) → 결과 갈래로 진행");
  await expect(log(c.page)).toContainText("옥상으로 가기로 했어요.");
  await shot(c.page, "04-vote-done");
  // 알림 설정 창의 새 종류(W4-③)
  await m.page.getByTestId("world-gear").click();
  await expect(m.page.getByTestId("pref-w_vote")).toBeVisible();
  await expect(m.page.getByTestId("pref-w_story")).toBeVisible();
  expect([...c.w.errors, ...m.w.errors, ...g.w.errors, ...c.w.csp]).toEqual([]);
});

test("퍼즐: GM에게만 정답 · 틀린 답 줄 · 힌트 · 맞히면 갈래", async ({ browser }) => {
  const [c, m, g] = [await person(browser, CO), await person(browser, M2), await person(browser, GM)];
  await open(c.page);
  await open(m.page);
  await open(g.page);
  await pressChip(c.page, "퍼즐 · 기회 3번 · 힌트");
  await expect(card(g.page, "puzzle-card").getByTestId("puzzle-gm")).toContainText("정답: 365 · 삼백육십오");
  await expect(card(m.page, "puzzle-card").getByTestId("puzzle-gm")).toHaveCount(0);
  await expect(card(m.page, "puzzle-card").getByTestId("puzzle-tag")).toHaveText("남은 기회 3번 (방이 같이)");
  await card(c.page, "puzzle-card").getByTestId("puzzle-input").fill("100");
  await card(c.page, "puzzle-card").getByTestId("puzzle-send").click();
  await expect(log(m.page)).toContainText('새벽: "100" — 오답 (남은 2번)');
  await card(m.page, "puzzle-card").getByTestId("puzzle-hint-btn").click();
  await expect(card(m.page, "puzzle-card").getByTestId("puzzle-hint")).toHaveText("1년은 며칠일까요?");
  await shot(m.page, "05-puzzle");
  await card(m.page, "puzzle-card").getByTestId("puzzle-input").fill(" 3 6 5 ");
  await card(m.page, "puzzle-card").getByTestId("puzzle-send").click();
  await expect(log(c.page)).toContainText("이슬 — 정답!");
  await expect(log(c.page)).toContainText("자물쇠가 풀렸어요.");
  await expect(card(c.page, "puzzle-card").getByTestId("puzzle-tag")).toHaveText("해결 완료");
  expect([...c.w.errors, ...m.w.errors, ...g.w.errors]).toEqual([]);
});

test("제한시간: 머리줄 칩 · 10초 전 줄 · 0초에 끝나면 갈래 / GM의 [제한시간 멈추기]", async ({ browser }) => {
  const [c, m, g] = [await person(browser, CO), await person(browser, M2), await person(browser, GM)];
  await open(c.page);
  await open(m.page);
  await open(g.page);
  await pressChip(c.page, "제한시간 · 숨김 10초");
  await expect(m.page.getByTestId("timer-chip")).toContainText(/제한시간 00:\d\d/);
  await expect(m.page.getByTestId("timer-warn")).toHaveText("제한시간 10초 남음.");
  await expect(card(m.page, "timer-card").getByTestId("timer-tag")).toHaveText("도는 중");
  await shot(m.page, "06-timer");
  // 0초 → 화면이 [시간 끝]을 보내고 끝나면 갈래가 돌아요
  await expect(log(m.page)).toContainText("어디선가 종이 울렸어요.", { timeout: 20_000 });
  await expect(m.page.getByTestId("timer-chip")).toHaveCount(0);
  await expect(card(c.page, "timer-card").getByTestId("timer-tag")).toHaveText("끝남");
  // GM 멈추기 — 참여자에게는 단추가 없어요
  await pressChip(c.page, "제한시간 · 2분 · 플래그로 멈춤");
  await expect(g.page.getByTestId("timer-chip")).toBeVisible();
  await expect(c.page.getByTestId("timer-stop")).toHaveCount(0);
  await expect(card(g.page, "timer-card").getByTestId("timer-gm")).toContainText("멈추는 플래그: 연습 플래그");
  await expect(card(c.page, "timer-card").getByTestId("timer-gm")).toHaveCount(0);
  await g.page.getByTestId("timer-stop").click();
  await g.page.getByTestId("timer-stop-yes").click();
  await expect(log(c.page)).toContainText('GM — 제한시간 "해독" 중단.');
  await expect(c.page.getByTestId("timer-chip")).toHaveCount(0);
  expect([...c.w.errors, ...m.w.errors, ...g.w.errors]).toEqual([]);
});

test("일차 · 엔딩 · 잠깐 멈춤: 일차 띠와 머리줄 칩이 바로 · 엔딩 카드 · \"…\" 뒤 다음 줄", async ({ browser }) => {
  const [c, m] = [await person(browser, CO), await person(browser, M2)];
  await open(c.page);
  await open(m.page);
  await expect(m.page.getByTestId("play-day")).toHaveText("제1칸");
  await pressChip(c.page, "시간 · 다음 일차(문구)");
  await expect(log(m.page).getByTestId("day-band").last()).toHaveText("제2칸");
  await expect(log(m.page).getByTestId("day-line").last()).toHaveText("제2칸의 아침이 밝았어요.");
  await expect(m.page.getByTestId("play-day")).toHaveText("제2칸");
  await pressChip(c.page, "엔딩 · 누른 사람");
  await expect(card(m.page, "ending-card")).toContainText("[엔딩] 연습 엔딩");
  await expect(card(m.page, "ending-card")).toContainText("연습실의 문이 열리고, 모두 밖으로 나왔어요.");
  await expect(card(m.page, "ending-card").getByTestId("ending-to")).toHaveText("받는 사람: 새벽");
  await shot(m.page, "07-day-ending");
  await pressChip(c.page, "잠깐 멈춤 · 3초");
  await expect(log(m.page)).toContainText("발소리가 다가와요…");
  await expect(m.page.getByTestId("pause-dots")).toBeVisible();
  await expect(log(m.page)).not.toContainText("문이 벌컥 열렸어요!");
  await expect(log(m.page)).toContainText("문이 벌컥 열렸어요!", { timeout: 8_000 });
  await expect(m.page.getByTestId("pause-dots")).toHaveCount(0);
  expect([...c.w.errors, ...m.w.errors]).toEqual([]);
});

test("다른 앱에 갔다 돌아오면 그동안 생긴 줄 · 기다리던 줄이 한 번에(확인 12-19 고침)", async ({ browser }) => {
  const [c, m] = [await person(browser, CO), await person(browser, M2)];
  await open(c.page);
  await open(m.page);
  const flip = (p: Page, st: "hidden" | "visible") =>
    p.evaluate((v) => {
      Object.defineProperty(document, "visibilityState", { value: v, configurable: true });
      Object.defineProperty(document, "hidden", { value: v === "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    }, st);
  // ① 다른 앱에 있는 동안 생긴 줄
  await flip(m.page, "hidden");
  await pressChip(c.page, "잠깐 멈춤 · 3초");
  await expect(log(c.page)).toContainText("문이 벌컥 열렸어요!", { timeout: 8000 });
  await m.page.waitForTimeout(3500);
  await flip(m.page, "visible");
  await expect(log(m.page).getByText("문이 벌컥 열렸어요!").last()).toBeVisible({ timeout: 2500 });
  // ② 보는 동안 차례로 나오던 줄이 기다리는 중에 다른 앱으로 갔다 오면 남은 줄을 한 번에
  const before = await log(m.page).getByText("문이 벌컥 열렸어요!").count();
  await pressChip(c.page, "잠깐 멈춤 · 3초");
  await expect(m.page.getByTestId("pause-dots")).toBeVisible();
  await flip(m.page, "hidden");
  await flip(m.page, "visible");
  await expect(m.page.getByTestId("pause-dots")).toHaveCount(0, { timeout: 500 });
  await expect(log(m.page).getByText("문이 벌컥 열렸어요!")).toHaveCount(before + 1, { timeout: 500 });
  expect([...c.w.errors, ...m.w.errors]).toEqual([]);
});

const LOOKS = [["modern", "light"], ["sf", "teal"], ["gothic", "wine"], ["retro", "beige"]] as const;
test("테마 넷: 투표 · 퍼즐 · 제한시간 카드와 머리줄의 모양이 서로 다르고 · PC와 폰에서 안 넘치고 · 누르는 자리 44px", async ({ browser }) => {
  test.setTimeout(300_000);
  const [g, a, p2] = [await person(browser, GM), await person(browser, CO), await person(browser, CO, phone)];
  await open(g.page);
  await endRun(g.page);
  await open(a.page);
  await pressChip(a.page, "제한시간 · 2분 · 플래그로 멈춤");
  await pressChip(a.page, "투표 · 공개 · 1분 · 동점 GM");
  await expect(card(a.page, "vote-card")).toHaveAttribute("data-st", "wait");
  const seen = new Set<string>();
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [p2.page, "phone"]] as const) {
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await card(p, "vote-card").scrollIntoViewIfNeeded();
      await shot(p, `10-${style}-${where}`);
      expect(await fits(p), `${style} ${where}`).toBe(true);
      const over = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="vote-card"] *, [data-testid="puzzle-card"] *, [data-testid="timer-card"] *, [data-testid="ending-card"] *, [data-testid="timer-head"] *')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent?.slice(0, 20)));
      expect(over, `${style} ${where} 넘침`).toEqual([]);
      const small = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="vote-card"] button, [data-testid="puzzle-card"] button, [data-testid="puzzle-card"] input, [data-testid="timer-head"] button')].filter((e) => e.offsetParent).map((e) => [e.textContent || e.getAttribute("aria-label"), e.getBoundingClientRect()] as const).filter(([, r]) => Math.min(r.width, r.height) < 43.5).map(([t]) => t));
      expect(small, `${style} ${where} 누르는 자리`).toEqual([]);
    }
    seen.add(await a.page.evaluate(() => { const s = getComputedStyle(document.querySelector('[data-testid="vote-card"]')!); return [s.border, s.borderRadius, s.clipPath, s.boxShadow, s.backgroundColor].join(); }));
  }
  expect(seen.size, "네 테마의 모양이 모두 달라요").toBe(LOOKS.length);
  for (const p of [g, a, p2]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});
