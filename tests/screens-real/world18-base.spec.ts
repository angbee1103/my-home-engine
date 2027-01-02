import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 세계형 W7-② 화면 시험(진짜 서버 + 흉내 실시간 서버) — 거점창(짓기 · 올리기 · 조건 · 비용 내는 곳) · 시설 진입과 카드 · GM 승인 부탁 카드 ·
 * 공동 창고창(넣기 · 꺼내기 · 기록) · 키우기창의 베이스캠프 칸 · 세계 설정의 공동 창고 · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w18-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-bas-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
const char = (name: string) => ({ name, pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } });
let board = "";
let world = "";
let hall = "";
let side = "";
const id: Record<string, string> = {};
const place: Record<string, string> = {};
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
const log = (page: Page) => page.getByTestId("log");
const chipOf = async (page: Page, name: string) => {
  const inBar = page.getByTestId("entry-bar").locator('[data-testid="entry-chip"]:visible').filter({ hasText: name });
  if (await inBar.count()) return inBar.first();
  await page.getByTestId("entry-all").click();
  return page.getByTestId("entry-list").getByTestId("entry-chip").filter({ hasText: name }).first();
};
const pressChip = async (page: Page, name: string) => (await chipOf(page, name)).click();
type K = "base" | "storage" | "farm" | "craft";
const pane = (page: Page, k: K) => page.getByTestId(`${k === "storage" ? "store" : k}-pane`).filter({ visible: true });
const sysTab = (page: Page) => page.locator('[data-testid="play-ltab-sys"]:visible, [data-testid="play-tab-sys"]:visible').first();
const goSys = async (page: Page, k: K) => {
  await sysTab(page).click();
  const back = page.getByTestId("sys-back").filter({ visible: true });
  if (await back.count()) await back.click();
  await page.getByTestId(`sys-go-${k}`).filter({ visible: true }).click();
  await expect(pane(page, k)).toBeVisible();
};
const facOf = async (page: Page, name: string) => {
  const it = pane(page, "base").getByTestId("fac").filter({ has: page.locator("b").getByText(name) }).first();
  const head = it.getByTestId("fac-head");
  await expect(head).toBeVisible();
  if ((await head.getAttribute("aria-expanded")) !== "true") await head.click();
  return it;
};
const cell = (page: Page, name: string) => pane(page, "storage").getByTestId("store-cell").filter({ hasText: name }).first();
const go = async (page: Page, to: string) => {
  const pv = await door<{ room: { place: string | null } | null }>(page, "w_places", [world, hall], false);
  if (pv.room!.place !== place[to]) await door(page, "w_move", [hall, place[to], pv.room!.place, "gm"]);
};

test("준비: 세계 · 두 캐릭터 · 방 · 장소 연습실 · 방을 장터로", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("움막 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "움막을 짓는 밤", one: "불씨부터 지키는 곳" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "움막 방", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  side = (await door<{ id: string }>(c.page, "w_room_make", [world, { name: "움막 옆방", mode: "all", hidden: false, chars: [id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "places", null]);
  for (const p of (await door<{ list: { id: string; name: string }[] }>(g.page, "w_places", [world, hall], false)).list) place[p.name] = p.id;
  await go(g.page, "장터");
  await door(g.page, "w_move", [side, place["장터"], (await door<{ room: { place: string | null } | null }>(g.page, "w_places", [world, side], false)).room!.place, "gm"]);
});

test("거점창: 못 짓는 까닭 → 자재 챙기기 → 짓기(방 줄 · 새 진입) → 2레벨 → 시설 진입 카드로 제작창", async ({ browser }) => {
  const m = await person(browser, M2);
  const c = await person(browser, CO);
  await open(c.page);
  await open(m.page);
  await sysTab(m.page).click();
  await expect(m.page.getByTestId("sys-list").filter({ visible: true }).getByRole("listitem")).toHaveCount(10);
  await shot(m.page, "01-sys-list");
  await goSys(m.page, "base");
  await expect(pane(m.page, "base").getByTestId("base-place")).toHaveText("장터의 시설");
  await expect(pane(m.page, "base").getByTestId("fac")).toHaveCount(3);
  await expect(pane(m.page, "base")).not.toContainText("화로");
  let bench = await facOf(m.page, "작업대");
  await expect(bench.getByTestId("fac-why")).toHaveText("내 가방 — 고철 0/2 부족");
  await expect(bench.getByTestId("fac-build")).toBeDisabled();
  await expect(bench).toContainText("제작 성공률 +5%");
  await expect(bench).toContainText('새 진입 "작업대 앞에 앉는다"');
  await shot(m.page, "02-base-lack");
  // 안 지은 시설의 진입은 잠겨 있어요
  await expect(await chipOf(m.page, "작업대 앞에 앉는다")).toBeDisabled();
  await m.page.keyboard.press("Escape");
  await pressChip(m.page, "건축 자재를 챙긴다");
  await expect(bench.getByTestId("fac-build")).toBeEnabled();
  await bench.getByTestId("fac-build").click();
  await expect(log(c.page)).toContainText('이슬 — 작업대 건설 완료 · 제작 성공률 +5% · 새 진입 "작업대 앞에 앉는다" 해금');
  await expect(bench).toContainText("1 / 3레벨");
  await expect(bench.getByTestId("fac-build")).toHaveText("2레벨로 올리기");
  await bench.getByTestId("fac-build").click();
  await expect(bench).toContainText("2 / 3레벨");
  await shot(m.page, "03-base-lv2");
  // 의무실: 조건은 맞고(작업대 2레벨) 재료 부족 · 텃밭도 지을 수 있어요
  await expect(await facOf(m.page, "의무실")).toContainText("충족 · GM 승인");
  await (await facOf(m.page, "텃밭")).getByTestId("fac-build").click();
  await expect(log(c.page)).toContainText("이슬 — 텃밭 건설 완료");
  // 다른 사람의 창도 새로 고침 없이
  await goSys(c.page, "base");
  bench = await facOf(c.page, "작업대");
  await expect(bench).toContainText("2 / 3레벨");
  await expect(bench.getByTestId("fac-why")).toContainText("고철 0/3");
  // 시설 진입 → 시설 카드 → 제작창(그 시설의 것만)
  await pressChip(m.page, "작업대 앞에 앉는다");
  const card = log(m.page).getByTestId("base-card").last();
  await expect(card).toContainText("[시설] 작업대 · 2레벨");
  await shot(m.page, "04-fac-card");
  await card.getByTestId("base-open").click();
  await expect(pane(m.page, "craft")).toBeVisible();
  await expect(pane(m.page, "craft")).toContainText("작업대에서 만드는 것만 표시 중.");
  await shot(m.page, "05-craft-fac");
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("공동 창고: 넣기(개수) → 다른 사람이 새로 고침 없이 보고 꺼내기 → 기록 · 주고받을 수 없는 물건은 막힘 · 창고에서 비용 내기", async ({ browser }) => {
  const m = await person(browser, M2);
  const c = await person(browser, CO);
  await open(c.page);
  await open(m.page);
  await goSys(c.page, "storage");
  await expect(pane(c.page, "storage")).toContainText("창고 비어 있음.");
  await goSys(m.page, "storage");
  const p = pane(m.page, "storage");
  await p.getByTestId("store-tab-in").click();
  await cell(m.page, "이름표").click();
  await expect(p.getByTestId("store-why")).toHaveText("양도 불가 물건 — 넣기 불가");
  await expect(p.getByTestId("store-go")).toBeDisabled();
  await cell(m.page, "나무판자").click();
  await p.getByTestId("store-more").click();
  await expect(p.getByTestId("store-n")).toHaveText("2개");
  await p.getByTestId("store-go").click();
  await cell(m.page, "고철").click();
  await p.getByTestId("store-all").click();
  await shot(m.page, "06-store-in");
  await p.getByTestId("store-go").click();
  await expect(p.getByTestId("store-tab-out")).toHaveText("창고 2/50");
  // 줄은 넣은 사람에게만
  await expect(log(m.page)).toContainText("이슬 — 공동 창고에 나무판자 2개 넣음");
  await expect(pane(c.page, "storage").getByTestId("store-tab-out")).toHaveText("창고 2/50");
  await expect(log(c.page)).not.toContainText("공동 창고에");
  await cell(c.page, "나무판자").click();
  await pane(c.page, "storage").getByTestId("store-go").click();
  await expect(cell(c.page, "나무판자")).toContainText("×1");
  await expect(cell(m.page, "나무판자")).toContainText("×1", { timeout: 10_000 }).catch(async () => { await p.getByTestId("store-tab-out").click(); await expect(cell(m.page, "나무판자")).toContainText("×1"); });
  await pane(c.page, "storage").getByTestId("store-log-open").click();
  await expect(pane(c.page, "storage").getByTestId("store-log")).toContainText("이슬 · 고철 ×6 넣음");
  await expect(pane(c.page, "storage").getByTestId("store-log")).toContainText("새벽 · 나무판자 ×1 꺼냄");
  await shot(c.page, "07-store-log");
  // 창고에서 바로 버리기 — 한 칸의 일부 · 휴지통으로 골라서(2026-12-30)
  const box = pane(c.page, "storage");
  await cell(c.page, "고철").click();
  await box.getByTestId("store-drop").click();
  await expect(box.getByTestId("store-picked")).toContainText("되돌릴 수 없음");
  await box.getByTestId("store-drop").click();
  await expect(cell(c.page, "고철")).toContainText("×5");
  await expect(box.getByTestId("store-log")).toContainText("새벽 · 고철 ×1 버림");
  await box.getByTestId("store-find-bin").click();
  await shot(c.page, "07b-store-bin");
  await box.getByTestId("drop-many-close").click();
  // 비용 내는 곳을 공동 창고로 — 모자란 까닭도 창고 기준
  await goSys(m.page, "base");
  const bench = await facOf(m.page, "작업대");
  await bench.getByTestId("fac-pay-box").click();
  await expect(bench.getByTestId("fac-why")).toContainText("공동 창고 — 나무판자 1/2");
  await shot(m.page, "08-pay-box");
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("GM 승인: 부탁 카드 → GM에게 비용과 [승인] → 지어짐 / 창고 꺼내기 승인(세계 설정)은 두 쪽에게만 표시", async ({ browser }) => {
  const [g, m, c] = [await person(browser, GM), await person(browser, M2), await person(browser, CO)];
  // 의무실에 드는 천 조각
  await open(m.page);
  await pressChip(m.page, "재료 꾸러미를 챙긴다");
  await open(g.page);
  await open(c.page);
  await goSys(m.page, "base");
  const clinic = await facOf(m.page, "의무실");
  await expect(clinic.getByTestId("fac-build")).toHaveText("GM에게 요청하기");
  await clinic.getByTestId("fac-build").click();
  await expect(clinic.getByTestId("fac-why")).toHaveText("이슬의 요청 — GM 승인 대기 중");
  const mine = log(m.page).getByTestId("ask-card").last();
  await expect(mine).toContainText("[승인] 이슬 — 의무실 건설 요청");
  await expect(mine.getByTestId("ask-cancel")).toBeVisible();
  await expect(log(c.page).getByTestId("ask-card").last()).toBeVisible();
  await expect(log(c.page).getByTestId("ask-ok")).toHaveCount(0);
  await expect(mine.getByTestId("ask-gm")).toHaveCount(0);
  const card = log(g.page).getByTestId("ask-card").last();
  await expect(card.getByTestId("ask-gm")).toContainText("천 조각 ×1");
  await shot(g.page, "09-ask-gm");
  await shot(m.page, "10-ask-mine");
  // 같은 베이스캠프의 다른 방 — 지어지면 "숨김"이던 진입이 새로 고침 없이 떠요
  const c2 = await person(browser, CO);
  await open(c2.page, side);
  await goSys(c2.page, "base");
  await expect(c2.page.locator('[data-testid="entry-chip"]').filter({ hasText: "의무실에서 쉰다" })).toHaveCount(0);
  await card.getByTestId("ask-ok").click();
  await expect(card.getByTestId("ask-st")).toHaveText("승인됨");
  await expect(mine.getByTestId("ask-st")).toHaveText("승인됨");
  await expect(log(c.page)).toContainText("이슬 — 의무실 건설 완료");
  await expect(c2.page.locator('[data-testid="entry-chip"]').filter({ hasText: "의무실에서 쉰다" }).first()).toBeAttached();
  await expect(await facOf(c2.page, "의무실")).toContainText("1 / 1레벨");
  await expect(log(c2.page)).not.toContainText("의무실 건설 완료");
  // 세계 설정 › 시스템 › 공동 창고
  await g.page.goto(`/b/${board}/${world}/edit?sec=sys&sub=box`);
  await expect(g.page.getByTestId("set-box-n").locator("input")).toHaveValue("50");
  await g.page.getByTestId("set-box-take").getByRole("button").last().click();
  await expect(g.page.getByTestId("set-box-take").getByRole("button").last()).toHaveAttribute("aria-pressed", "true");
  await shot(g.page, "11-set-box");
  const r = await door<{ gm_side: { boxSet: unknown } }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { boxSet: { from: r.gm_side.boxSet, to: { n: 50, where: "any", take: "gm" } } }]);
  await open(m.page);
  await goSys(m.page, "storage");
  await cell(m.page, "고철").click();
  await expect(pane(m.page, "storage").getByTestId("store-go")).toHaveText("GM에게 요청하기");
  await pane(m.page, "storage").getByTestId("store-go").click();
  await expect(log(m.page).getByTestId("ask-card").last()).toContainText("[승인] 이슬 — 공동 창고에서 고철 ×1 꺼내기 요청");
  await log(m.page).getByTestId("ask-cancel").last().click();
  await expect(log(m.page).getByTestId("ask-card").last().getByTestId("ask-st")).toHaveText("취소함");
  await expect(log(c.page)).not.toContainText("꺼내기 요청");
  expect(c.w.bodies.join("")).not.toContain("꺼내기 요청");
  await door(g.page, "w_save", [world, { boxSet: { from: { n: 50, where: "any", take: "gm" }, to: r.gm_side.boxSet } }]);
  for (const x of [g, m, c, c2]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("베이스캠프마다 따로(장면 15): 쉼터로 옮기면 작업대는 0레벨 · 화로가 보임 · 마당에서는 안내만 · 창고는 그대로 / 구경꾼의 시스템 목록에는 두 줄이 없어요", async ({ browser }) => {
  const [g, m, o] = [await person(browser, GM), await person(browser, M2), await person(browser, OWNER)];
  await open(m.page);
  await goSys(m.page, "base");
  await go(g.page, "쉼터");
  await expect(pane(m.page, "base").getByTestId("base-place")).toHaveText("쉼터의 시설");
  await expect(await facOf(m.page, "작업대")).toContainText("아직 짓지 않음");
  await expect(await facOf(m.page, "화로")).toContainText("공동 창고");
  await goSys(m.page, "storage");
  await expect(pane(m.page, "storage").getByTestId("store-tab-out")).toHaveText("창고 2/50");
  await go(g.page, "실험 마당");
  await goSys(m.page, "base");
  await expect(pane(m.page, "base").getByTestId("base-away")).toBeVisible();
  await shot(m.page, "12-away");
  await open(o.page);
  // 구경꾼의 시스템 목록에는 거점 · 공동 창고가 없어요(제작 · 키우기 · 퀘스트의 줄만)
  await sysTab(o.page).click();
  await expect(o.page.getByTestId("sys-list").filter({ visible: true })).toBeVisible();
  for (const k of ["base", "storage"]) await expect(o.page.getByTestId(`sys-go-${k}`)).toHaveCount(0);
  expect(o.w.bodies.join("")).not.toMatch(/공동 창고에|"base":true|"storage":true/);
  await go(g.page, "장터");
  for (const x of [g, m, o]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("키우기창: 데리고 다니는 칸과 이 베이스캠프의 칸 — 상추는 텃밭 칸에만", async ({ browser }) => {
  const m = await person(browser, M2);
  await open(m.page);
  await goSys(m.page, "farm");
  const p = pane(m.page, "farm");
  await expect(p).toContainText("데리고 다니는 칸");
  await expect(p).toContainText("장터의 칸");
  await shot(m.page, "13-farm-camp");
  expect(await fits(m.page)).toBe(true);
  expect([...m.w.errors, ...m.w.csp]).toEqual([]);
});

test("테마 넷: 시스템 목록 · 거점창 · 공동 창고창 · 키우기창이 PC와 폰에서 안 넘쳐요", async ({ browser }) => {
  test.setTimeout(300_000);
  const [g, a, p2] = [await person(browser, GM), await person(browser, M2), await person(browser, M2, phone)];
  await open(g.page);
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [p2.page, "phone"]] as const) {
      const over = (sel: string) => p.evaluate((s) => [...document.querySelectorAll<HTMLElement>(`${s} *`)].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent?.slice(0, 30)), sel);
      const at = `${style} ${where}`;
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await shot(p, `20-${style}-${where}-talk`);
      await goSys(p, "base");
      await facOf(p, "작업대");
      await shot(p, `21-${style}-${where}-base`);
      expect(await over('[data-testid="base-pane"]'), `${at} 거점창`).toEqual([]);
      await goSys(p, "storage");
      await cell(p, "고철").click();
      await shot(p, `22-${style}-${where}-store`);
      expect((await over('[data-testid="store-pane"]')).filter((t) => !/^(고철|나무판자)/.test(t ?? "")), `${at} 창고창`).toEqual([]);
      await goSys(p, "farm");
      await shot(p, `23-${style}-${where}-farm`);
      expect(await over('[data-testid="farm-pane"]'), `${at} 키우기창`).toEqual([]);
      expect(await fits(p), at).toBe(true);
    }
  }
  for (const p of [g, a, p2]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});
