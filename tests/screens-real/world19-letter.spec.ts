import { expect, test, type Page } from "@playwright/test";
import { dayKey } from "@/lib/text/date";
import { person } from "./helpers";

/**
 * 세계형 W7-③ 화면 시험(진짜 서버 + 흉내 실시간 서버) — [편지] 블록의 카드와 편지함 · 편지 쓰기(물건 · 때 정하기) · 새로 고침 없이 뜨는 딱지 · 받기 ·
 * 무전(언제나 · 하루 횟수 · 지지직 · GM의 원래 글) · 성장창 · 세계 설정의 편지와 통신 · 제어판의 점검 줄 · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w19-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-let-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
const char = (name: string) => ({ name, pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } });
let board = "";
let world = "";
let hall = "";
let side = "";
let quiet1 = "";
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
const pressChip = async (page: Page, name: string) => {
  const inBar = page.getByTestId("entry-bar").locator('[data-testid="entry-chip"]:visible').filter({ hasText: name });
  if (await inBar.count()) return inBar.first().click();
  await page.getByTestId("entry-all").click();
  await page.getByTestId("entry-list").getByTestId("entry-chip").filter({ hasText: name }).first().click();
};
const pane = (page: Page, k: "letter" | "growth") => page.getByTestId(`${k}-pane`).filter({ visible: true });
const sysTab = (page: Page) => page.locator('[data-testid="play-ltab-sys"]:visible, [data-testid="play-tab-sys"]:visible').first();
const goSys = async (page: Page, k: "letter" | "growth") => {
  await sysTab(page).click();
  const back = page.getByTestId("sys-back").filter({ visible: true });
  if (await back.count()) await back.click();
  await page.getByTestId(`sys-go-${k}`).filter({ visible: true }).click();
  await expect(pane(page, k)).toBeVisible();
};
const mail = (page: Page, title: string) => pane(page, "letter").getByTestId("letter").filter({ hasText: title }).first();
const radio = async (page: Page) => {
  await page.getByTestId("more").click();
  await page.getByTestId("radio-open").click();
  await expect(page.getByTestId("radio-lim")).toBeVisible();
  return page.getByTestId("radio-box");
};
type Gm = { gm_side: { letterSet: Record<string, unknown>; commSet: Record<string, unknown> }; design: { style: string; pal: string } };
const setTo = async (page: Page, k: "letterSet" | "commSet", o: object) => {
  const now = (await door<Gm>(page, "w_get", [world], false)).gm_side[k];
  await door(page, "w_save", [world, { [k]: { from: now, to: { ...now, ...o } } }]);
};

test("준비: 세계 · 두 캐릭터 · 방 셋 · 장소 연습실 · 방을 장터로", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("우표 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "우표를 붙이는 밤", one: "답장은 늦어도 온다" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "우체국", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  side = (await door<{ id: string }>(c.page, "w_room_make", [world, { name: "등대", mode: "all", hidden: false, chars: [id["새벽"]] }])).id;
  quiet1 = (await door<{ id: string }>(c.page, "w_room_make", [world, { name: "지하 금고", mode: "members", hidden: false, chars: [id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "places", null]);
  for (const p of (await door<{ list: { id: string; name: string }[] }>(g.page, "w_places", [world, hall], false)).list) place[p.name] = p.id;
  for (const r of [hall, side]) await door(g.page, "w_move", [r, place["장터"], (await door<{ room: { place: string | null } | null }>(g.page, "w_places", [world, r], false)).room!.place, "gm"]);
});

test("[편지] 블록: 카드는 받은 사람과 GM에게만 → [편지함 열기] → 읽기 → 같이 온 것 받기", async ({ browser }) => {
  const [m, c, g] = [await person(browser, M2), await person(browser, CO), await person(browser, GM)];
  for (const p of [c, g, m]) await open(p.page);
  await pressChip(m.page, "할머니께 안부를 전한다");
  const card = log(m.page).getByTestId("letter-card").last();
  await expect(card).toContainText("[편지] 상인 할머니 → 이슬");
  await expect(card).toContainText("나에게 온 편지");
  await expect(card).toContainText("같이 온 것: 사탕 ×");
  await expect(log(g.page).getByTestId("letter-card").last()).toContainText("이슬에게 · GM도 봐요");
  await expect(log(c.page)).toContainText("할머니께 안부를 전한다");
  await expect(log(c.page).getByTestId("letter-card")).toHaveCount(0);
  await expect(m.page.getByTestId("play-ltab-sys")).toContainText("1");
  await shot(m.page, "01-letter-card");
  await card.getByTestId("letter-open").click();
  const p = pane(m.page, "letter");
  await expect(p).toBeVisible();
  await expect(p.getByTestId("letter-tab-in")).toHaveText("받은 1 · 새 1");
  const l = mail(m.page, "상인 할머니의 편지");
  await expect(l).toContainText("안 읽음");
  await l.getByTestId("letter-head").click();
  await expect(l.getByTestId("letter-body")).toContainText("안부 고맙구나");
  await expect(l).toContainText("상인 할머니 (MPC)");
  await expect(p.getByTestId("letter-tab-in")).toHaveText("받은 1");
  await shot(m.page, "02-letter-open");
  await l.getByTestId("letter-take").click();
  await expect(l).toContainText("받았어요");
  await expect(l.getByTestId("letter-take")).toHaveCount(0);
  // 접으면 읽은 편지 쪽으로
  await l.getByTestId("letter-head").click();
  await expect(p).toContainText("새 편지가 없어요.");
  await p.getByTestId("letter-old").click();
  await expect(p.getByTestId("letter-list-old").getByTestId("letter")).toHaveCount(1);
  expect(c.w.bodies.join("")).not.toMatch(/안부 고맙구나/);
  for (const x of [m, c, g]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("편지 쓰기: 물건을 넣어 보내면 받는 사람의 딱지가 새로 고침 없이 → 읽고 받기 / 쓰던 편지는 다른 탭에 다녀와도 남아요", async ({ browser }) => {
  const [m, c] = [await person(browser, M2), await person(browser, CO)];
  await open(c.page);
  await open(m.page);
  await goSys(m.page, "letter");
  const p = pane(m.page, "letter");
  await p.getByTestId("letter-tab-new").click();
  await expect(p.getByTestId("letter-send")).toBeDisabled();
  await expect(p.getByTestId("letter-why")).toHaveText("받는 사람을 골라요");
  await p.getByTestId("letter-to").selectOption({ label: "새벽" });
  await p.getByTestId("letter-title").fill("등대 불빛");
  await p.getByTestId("letter-text").fill("오늘 밤에도 불을 켜 줘.\n기다릴게.");
  await p.getByTestId("letter-tab-out").click();
  await p.getByTestId("letter-tab-new").click();
  await expect(p.getByTestId("letter-title")).toHaveValue("등대 불빛");
  await p.getByTestId("letter-att").selectOption({ index: 1 });
  await expect(p.getByTestId("letter-send")).toBeEnabled();
  await shot(m.page, "03-write");
  await p.getByTestId("letter-send").click();
  await expect(m.page.getByTestId("toast")).toContainText("새벽에게 편지를 보냈어요 — 바로 도착했어요 (같이 보낸 물건은 가방에서 빠졌어요)");
  await expect(p.getByTestId("letter-tab-out")).toHaveText("보낸 1");
  await expect(p).toContainText("→ 새벽");
  // 새벽: 대화방에는 아무 줄도 없고 딱지만
  await expect(c.page.getByTestId("play-ltab-sys")).toContainText("1");
  await expect(log(c.page)).not.toContainText("등대 불빛");
  await sysTab(c.page).click();
  await expect(c.page.getByTestId("sys-mark-letter").filter({ visible: true })).toContainText("1");
  await shot(c.page, "04-mark");
  await goSys(c.page, "letter");
  const l = mail(c.page, "등대 불빛");
  await l.getByTestId("letter-head").click();
  await expect(l.getByTestId("letter-body")).toHaveText("오늘 밤에도 불을 켜 줘.\n기다릴게.");
  await l.getByTestId("letter-take").click();
  await expect(l).toContainText("받았어요");
  // 보낸 사람에게는 읽었는지 · 받았는지가 안 보여요
  await mail(m.page, "등대 불빛").getByTestId("letter-head").click();
  await expect(mail(m.page, "등대 불빛")).not.toContainText("받았어요");
  await expect(mail(m.page, "등대 불빛")).toContainText("같이 보낸 것");
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("세계 설정 › 편지 \"보내는 사람이 정함\" → 날짜와 시각을 골라 보내기 → 받는 사람은 오기 전까지 몰라요", async ({ browser }) => {
  const [g, m, c] = [await person(browser, GM), await person(browser, M2), await person(browser, CO)];
  await g.page.goto(`/b/${board}/${world}/edit?sec=sys&sub=letter`);
  await g.page.getByTestId("set-letter-when").getByRole("button", { name: "N분 뒤" }).click();
  await expect(g.page.getByTestId("set-letter-m").locator("input")).toHaveValue("30");
  await g.page.getByTestId("set-letter-when").getByRole("button", { name: "보내는 사람이 정함" }).click();
  await expect(g.page.getByTestId("set-letter-note")).toContainText("날짜와 시각");
  await shot(g.page, "05-set-letter");
  await g.page.getByTestId("world-save").click();
  await expect(g.page.getByTestId("world-save")).toBeDisabled();
  await open(c.page);
  await open(m.page);
  await goSys(m.page, "letter");
  const p = pane(m.page, "letter");
  await p.getByTestId("letter-tab-new").click();
  await p.getByTestId("letter-to").selectOption({ label: "새벽" });
  await p.getByTestId("letter-title").fill("내일 볼 것");
  await p.getByTestId("letter-text").fill("아침에 읽어 줘.");
  await p.getByTestId("letter-when-at").click();
  await expect(p.getByTestId("letter-why")).toHaveText("도착하는 날짜와 시각을 골라요");
  const day = (n: number) => dayKey(new Date(Date.now() + n * 86_400_000).toISOString());
  await p.getByTestId("letter-date").fill(day(-1));
  await p.getByTestId("letter-time").fill("09:00");
  await expect(p.getByTestId("letter-why")).toHaveText("지난 때예요 — 앞으로 올 때를 골라요");
  await p.getByTestId("letter-date").fill(day(40));
  await expect(p.getByTestId("letter-why")).toHaveText("지금부터 30일 안에서 골라요");
  await p.getByTestId("letter-date").fill(day(1));
  await p.getByTestId("letter-time").fill("09:30");
  await shot(m.page, "06-write-at");
  await p.getByTestId("letter-send").click();
  await expect(m.page.getByTestId("toast")).toContainText(`${day(1).slice(5).replace("-", ".")} 09:30에 도착해요`);
  await expect(mail(m.page, "내일 볼 것")).toContainText("가는 중");
  await goSys(c.page, "letter");
  await expect(mail(c.page, "등대 불빛").or(pane(c.page, "letter").getByTestId("letter-old"))).toBeVisible();
  await expect(pane(c.page, "letter")).not.toContainText("내일 볼 것");
  expect(c.w.bodies.join("")).not.toContain("내일 볼 것");
  await setTo(g.page, "letterSet", { when: "now" });
  for (const x of [g, m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("무전: 갈 수 있는 방만 나와요 → 두 방에 한 줄씩 / 세계 설정 › 통신(하루 횟수 · 지지직) → 가려진 글 · GM에게는 원래 글", async ({ browser }) => {
  const [g, m, c] = [await person(browser, GM), await person(browser, M2), await person(browser, CO)];
  await open(c.page, side);
  await open(m.page);
  let b = await radio(m.page);
  await expect(b.getByTestId("radio-rooms").getByRole("button")).toHaveText(["등대"]);
  expect(m.w.bodies.join("")).not.toContain("지하 금고");
  await expect(b.getByTestId("radio-why")).toHaveText("보낼 대화방을 골라요");
  await b.getByRole("button", { name: "등대" }).click();
  await b.getByTestId("radio-text").fill("등대, 들려?");
  await shot(m.page, "07-radio-box");
  await b.getByTestId("radio-send").click();
  await expect(b).toHaveCount(0);
  await expect(log(m.page).getByTestId("radio-line").last()).toContainText("[무전] 이슬 → 등대 대화방");
  await expect(log(c.page).getByTestId("radio-line").last()).toContainText("[무전] 이슬 · 우체국에서");
  await expect(log(c.page).getByTestId("radio-line").last()).toContainText("등대, 들려?");
  await shot(c.page, "08-radio-in");
  // 참여자만 방에서 보내면 방 이름이 안 새요
  await door(c.page, "w_radio_send", [quiet1, id["새벽"], hall, "여기는 조용해"]);
  await expect(log(m.page).getByTestId("radio-line").last()).toContainText("[무전] 새벽 · 비공개 대화방에서");
  // 세계 설정
  await g.page.goto(`/b/${board}/${world}/edit?sec=sys&sub=comm`);
  await g.page.getByTestId("set-comm-use").getByRole("button", { name: "아이템이 있을 때" }).click();
  await expect(g.page.getByTestId("set-comm-err")).toHaveText("쓰는 아이템을 골라 주세요");
  await expect(g.page.getByTestId("world-save")).toBeDisabled();
  await g.page.getByTestId("set-comm-item").getByRole("combobox").fill("무전기");
  await g.page.keyboard.press("Enter");
  await expect(g.page.getByTestId("set-comm-err")).toHaveCount(0);
  await g.page.getByTestId("set-comm-use").getByRole("button", { name: "정해 둔 장소끼리" }).click();
  await expect(g.page.getByTestId("set-comm-pl").getByRole("button", { name: "장터" })).toBeVisible();
  await shot(g.page, "09-set-comm-place");
  await g.page.getByTestId("set-comm-use").getByRole("button", { name: "언제나" }).click();
  await g.page.getByTestId("set-comm-lim").getByRole("button", { name: "하루 N번" }).click();
  await g.page.getByTestId("set-comm-day").locator("input").fill("3");
  await g.page.keyboard.press("Tab");
  await g.page.getByTestId("set-comm-fx").getByRole("button", { name: /지지직/ }).click();
  await shot(g.page, "10-set-comm");
  await g.page.getByTestId("world-save").click();
  await expect(g.page.getByTestId("world-save")).toBeDisabled();
  await open(g.page, side);
  b = await radio(m.page);
  await expect(b.getByTestId("radio-lim")).toHaveText("오늘 남은 무전 3 / 3번 (밤 12시마다 채워져요)");
  await b.getByRole("button", { name: "등대" }).click();
  await b.getByTestId("radio-text").fill("폭풍우때문에잘안들릴거야");
  await b.getByTestId("radio-send").click();
  const got = log(c.page).getByTestId("radio-line").last();
  await expect(got).toContainText("지지직");
  await expect(got).toContainText("▒");
  await expect(got.getByTestId("radio-gm")).toHaveCount(0);
  await expect(log(g.page).getByTestId("radio-line").last().getByTestId("radio-gm")).toContainText("원래 글: 폭풍우때문에잘안들릴거야");
  await expect(log(m.page).getByTestId("radio-line").last()).toContainText("폭풍우때문에잘안들릴거야");
  expect(c.w.bodies.join("")).not.toContain("폭풍우때문에잘안들릴거야");
  await shot(g.page, "11-static-gm");
  await shot(c.page, "12-static");
  b = await radio(m.page);
  await expect(b.getByTestId("radio-lim")).toContainText("2 / 3번");
  await setTo(g.page, "commSet", { lim: "none" });
  for (const x of [g, m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("성장창: 스탯 · 찾기 · 훈련하는 곳 → 훈련 진입 → 기록 · 남은 횟수 / 끄면 세 줄이 사라져요(구경꾼에게는 처음부터 없음)", async ({ browser }) => {
  const [m, o] = [await person(browser, M2), await person(browser, OWNER)];
  await open(m.page);
  await goSys(m.page, "growth");
  const p = pane(m.page, "growth");
  await expect(p.getByTestId("growth-where")).toContainText("장터 · 눈썰미를 기른다");
  await expect(p.getByTestId("growth-where")).toContainText("쉼터 · 쉼터 앞을 달린다");
  const left = await p.getByTestId("growth-left").textContent();
  await shot(m.page, "13-growth");
  const all = await p.getByTestId("growth-stat").count();
  await p.getByTestId("growth-find").fill("없는이름");
  await expect(p.getByTestId("growth-stat")).toHaveCount(0);
  await p.getByTestId("growth-find").fill("");
  await expect(p.getByTestId("growth-stat")).toHaveCount(all);
  await pressChip(m.page, "눈썰미를 기른다");
  const roll = log(m.page).getByRole("button", { name: "굴리기" });
  await expect(p.getByTestId("growth-tab-log").filter({ hasText: "기록 1" }).or(roll).first()).toBeVisible();
  if (await roll.count()) await roll.last().click();
  await expect(p.getByTestId("growth-tab-log")).toHaveText("기록 1");
  await expect(p.getByTestId("growth-left")).not.toHaveText(left!);
  await p.getByTestId("growth-tab-log").click();
  await expect(p.getByTestId("growth-log")).toContainText("훈련 · 눈썰미를 기른다");
  await expect(p.getByTestId("growth-log")).toContainText("행동 횟수(훈련) 1");
  await shot(m.page, "14-growth-log");
  await open(o.page);
  await sysTab(o.page).click();
  for (const k of ["letter", "growth"]) await expect(o.page.getByTestId(`sys-go-${k}`)).toHaveCount(0);
  await expect(o.page.getByTestId("letter-card")).toHaveCount(0);
  for (const x of [m, o]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("제어판의 〈제때 오는 알림〉 점검 줄 · 예약이 부르는 길은 비밀 값 없이는 401", async ({ browser, request }) => {
  const o = await person(browser, OWNER);
  await o.page.goto("/admin/members?tab=world");
  const card = o.page.getByTestId("wake-card");
  await expect(card).toBeVisible();
  await expect(card.getByTestId("wake-st")).toHaveAttribute("data-st", /^(off|nourl|absent)$/);
  await expect(card).toContainText("그동안에도 알림은 와요");
  await card.scrollIntoViewIfNeeded();
  await shot(o.page, "15-wake");
  for (const headers of [{}, { authorization: "Bearer x" }] as Record<string, string>[]) {
    const r = await request.post("/api/cron/world", { headers });
    expect([r.status(), await r.json(), r.headers()["cache-control"]]).toEqual([401, { error: "unauthorized" }, "private, no-store"]);
  }
  expect((await request.get("/api/cron/world")).status()).toBe(405);
  expect([...o.w.errors, ...o.w.csp]).toEqual([]);
});

test("테마 넷: 편지 카드 · 무전 줄 · 편지창 · 쓰기 · 성장창 · 무전 창이 PC와 폰에서 안 넘쳐요", async ({ browser }) => {
  test.setTimeout(400_000);
  const [g, a, p2] = [await person(browser, GM), await person(browser, M2), await person(browser, M2, phone)];
  await open(g.page);
  await setTo(g.page, "letterSet", { when: "pick" });
  for (const [style, pal] of LOOKS) {
    const d = (await door<Gm>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [p2.page, "phone"]] as const) {
      const over = (sel: string) => p.evaluate((s) => [...document.querySelectorAll<HTMLElement>(`${s} *`)].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1 && !["SELECT", "INPUT", "TEXTAREA"].includes(e.tagName)).map((e) => e.textContent?.slice(0, 30)), sel);
      const at = `${style} ${where}`;
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await log(p).getByTestId("letter-card").last().scrollIntoViewIfNeeded();
      await shot(p, `20-${style}-${where}-talk`);
      for (const s of ["letter-card", "radio-line"]) expect(await over(`[data-testid="${s}"]`), `${at} ${s}`).toEqual([]);
      const b = await radio(p);
      await shot(p, `21-${style}-${where}-radio`);
      expect(await over('[data-testid="radio-box"]'), `${at} 무전 창`).toEqual([]);
      await b.getByRole("button", { name: "닫기" }).last().click();
      await goSys(p, "letter");
      await pane(p, "letter").getByTestId("letter-old").click();
      await pane(p, "letter").getByTestId("letter-list-old").getByTestId("letter-head").first().click();
      await shot(p, `22-${style}-${where}-letter`);
      expect(await over('[data-testid="letter-pane"]'), `${at} 편지창`).toEqual([]);
      await pane(p, "letter").getByTestId("letter-tab-new").click();
      await pane(p, "letter").getByTestId("letter-when-at").click();
      await shot(p, `23-${style}-${where}-write`);
      expect(await over('[data-testid="letter-pane"]'), `${at} 쓰기`).toEqual([]);
      await goSys(p, "growth");
      await shot(p, `24-${style}-${where}-growth`);
      expect(await over('[data-testid="growth-pane"]'), `${at} 성장창`).toEqual([]);
      expect(await fits(p), at).toBe(true);
    }
  }
  for (const p of [g, a, p2]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});
