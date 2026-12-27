import { expect, test, type Page } from "@playwright/test";
import { solidPng } from "../screens/png";
import { person } from "./helpers";

/**
 * 세계형 W7-⑤ 화면 시험(진짜 서버 + 흉내 실시간 서버) — 유대(같이 판정 · 단계 · 고정 · 이름 골라 보기 · 구경꾼) · 협동 스킬 탭 · GM의 [스킬 효과 붙이기] · 스킬 쓰기와 그림 ·
 * 뽑기(보상 = 바로 · 화폐 = 본인이 누름 · 확률표 · 천장은 본인에게만) · 승인 막힘 · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w21-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-bnd-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
const char = (name: string) => ({ name, pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } });
let board = "";
let world = "";
let hall = "";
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
const pane = (page: Page) => page.getByTestId("bond-pane").filter({ visible: true });
const sysTab = (page: Page) => page.locator('[data-testid="play-ltab-sys"]:visible, [data-testid="play-tab-sys"]:visible').first();
const goBond = async (page: Page) => {
  await sysTab(page).click();
  const back = page.getByTestId("sys-back").filter({ visible: true });
  if (await back.count()) await back.click();
  await page.getByTestId("sys-go-bond").filter({ visible: true }).click();
  await expect(pane(page)).toBeVisible();
};
const tab = (page: Page, t: "skill" | "coop" | "bond") => pane(page).getByTestId(`bond-tab-${t}`).click();
const draws = (page: Page) => log(page).getByTestId("draw-card");
const goTo = async (gm: Page, name: string) => door(gm, "w_move", [hall, place[name], (await door<{ room: { place: string | null } | null }>(gm, "w_places", [world, hall], false)).room!.place, "gm"]);
/** 효과 붙이기 창의 한 줄 — 체력 +5 · 고른 한 명 · 하루 2회 */
const fillSet = async (page: Page, name: string) => {
  const d = page.getByTestId("skill-set");
  await expect(d).toBeVisible();
  await d.getByTestId("skill-set-n").fill(name);
  await expect(d.getByTestId("skill-set-go")).toBeDisabled();
  await d.getByTestId("eff-k").selectOption("hp");
  await d.getByTestId("eff-tg").selectOption("pick");
  await d.getByTestId("eff-v").fill("5");
  await d.getByTestId("skill-cnt").selectOption("day");
  await d.getByTestId("skill-cntn").fill("2");
  return d;
};
type Gm = { gm_side: { sys: Record<string, boolean> }; design: { style: string; pal: string } };

test("준비: 세계 · 두 캐릭터 · 방 · 장소 연습실 · 방을 장터로", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("실타래 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "실타래를 풀며", one: "같이 매듭을 푸는 겨울" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "매듭방", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "places", null]);
  // 협동 스킬을 누구와든 쓰는 세계로 — 페어는 world28이 봐요
  await door(g.page, "w_save", [world, { pairSet: { from: { n: 2, coop: "pair" }, to: { n: 2, coop: "all" } } }]);
  for (const p of (await door<{ list: { id: string; name: string }[] }>(g.page, "w_places", [world, hall], false)).list) place[p.name] = p.id;
  await goTo(g.page, "장터");
});


test("유대: 같이 판정하면 오르고(줄 없이) · 쉼터에서 이야기하면 단계가 바뀐 줄 · 고정과 이름 골라 보기 · 협동 스킬이 열려요 · 구경꾼도 유대는 봐요", async ({ browser }) => {
  const [g, m, c, o] = [await person(browser, GM), await person(browser, M2), await person(browser, CO), await person(browser, OWNER)];
  await g.page.goto("/");
  await open(c.page);
  await open(m.page);
  await goBond(m.page);
  const p = pane(m.page);
  // 스킬은 아직 — GM이 붙이기 전
  await expect(p.getByTestId("skill-none")).toContainText("GM이 스킬 효과를 붙이기 전");
  await tab(m.page, "coop");
  await expect(p.getByTestId("coop-none")).toContainText("유대 10 이상이면 해금");
  await tab(m.page, "bond");
  await expect(p.getByTestId("bond-one")).toContainText("새벽 · 낯섦");
  await expect(p.getByTestId("bond-v")).toHaveText("0 / 100");
  await pressChip(m.page, "수레를 함께 민다");
  await log(m.page).getByTestId("judge-roll-btn").last().click();
  await log(c.page).getByTestId("judge-roll-btn").last().click();
  await expect(p.getByTestId("bond-v")).toHaveText("2 / 100");
  await expect(log(m.page)).not.toContainText("이슬 · 새벽 유대");
  // 쉼터에서 세 번 이야기 → 32 · 믿음 · 협동 스킬
  await goTo(g.page, "쉼터");
  await expect(m.page.getByTestId("room-place")).toContainText("쉼터");
  for (const v of ["12", "22", "32"]) {
    await pressChip(m.page, "모닥불 앞에서 이야기한다");
    await expect(p.getByTestId("bond-v")).toHaveText(`${v} / 100`);
  }
  await expect(log(c.page)).toContainText(/유대 \+10 \(32\) · "믿음" 달성 · 협동 스킬 "등 맞대기" 해금/);
  await expect(p.getByTestId("bond-one")).toContainText("[믿음 30]");
  await expect(p.getByTestId("bond-one")).toContainText("같이 판정 +2");
  await shot(m.page, "01-bond");
  // 고정
  await p.getByTestId("bond-one").getByTestId("bond-pin").click();
  await expect(p.getByTestId("bond-pinned")).toContainText("새벽 · 믿음");
  await expect(p).toContainText("고정한 사람 1");
  await shot(m.page, "02-pin");
  await tab(m.page, "coop");
  await expect(p.getByTestId("coop-card").filter({ hasText: "등 맞대기" })).toContainText("등 맞대기 · 새벽과");
  await expect(p.getByTestId("coop-card").filter({ hasText: "등 맞대기" })).toContainText("2명 · 유대 30 이상");
  await expect(p).not.toContainText("겹친 숨");
  await shot(m.page, "03-coop");
  // 구경꾼 — 유대만(스킬 탭 · 고정 버튼 0)
  await open(o.page);
  await goBond(o.page);
  await expect(pane(o.page).getByTestId("bond-tab-skill")).toHaveCount(0);
  await tab(o.page, "bond");
  await expect(pane(o.page).getByTestId("bond-v")).toHaveText("32 / 100");
  await expect(pane(o.page).getByTestId("bond-pin")).toHaveCount(0);
  expect(o.w.bodies.join("")).not.toContain("겹친 숨");
  await shot(o.page, "04-watch");
  for (const x of [g, m, c, o]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("같이 굴리다가 한 명이 방에서 나가면 그 사람을 기다리지 않고 바로 결과가 나와요", async ({ browser }) => {
  const [g, m] = [await person(browser, GM), await person(browser, M2)];
  await g.page.goto("/");
  await goTo(g.page, "장터");
  await open(m.page);
  await pressChip(m.page, "수레를 함께 민다");
  const card = log(m.page).getByTestId("judge-card").last();
  await card.getByTestId("judge-roll-btn").click();
  await expect(card.getByTestId("judge-roll-btn")).toHaveCount(0);
  await expect(card).toContainText("새벽");
  await expect(card).toHaveAttribute("data-st", "wait");
  await door(m.page, "w_room_chars", [hall, { remove: [id["새벽"]] }]);
  await expect(card).toHaveAttribute("data-st", "done");
  await expect(log(m.page)).toContainText(/수레가 (덜컹이며 언덕을 넘었다|제자리로 미끄러졌다)/);
  await shot(m.page, "05-left");
  // 다시 눌러도 막혀 있지 않아요
  await expect(m.page.getByTestId("entry-bar").getByTestId("entry-chip").first()).toBeEnabled();
  // 뒤의 시험을 위해 제자리로
  await door(g.page, "w_room_chars", [hall, { add: [id["새벽"]] }]);
  await goTo(g.page, "쉼터");
  for (const x of [g, m]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("스킬: GM이 창에서 효과를 붙이면 주인에게 알림 · 그림 넣기 · 고른 사람에게 쓰면 대화방에 그림과 줄 · 횟수가 줄어요", async ({ browser }) => {
  const [g, m, c] = [await person(browser, GM), await person(browser, M2), await person(browser, CO)];
  await quiet(g.page);
  await g.page.goto(`/b/${board}/${world}/char?c=${id["이슬"]}`);
  await expect(g.page.getByText("바로 참여한 캐릭터 — 스킬 효과 없음")).toBeVisible();
  await g.page.getByTestId("char-tab-skill").click();
  await g.page.getByTestId("skill-set-open").click();
  const d = await fillSet(g.page, "");
  await expect(d.getByTestId("skill-set-why")).toHaveText("스킬 이름 입력 필요");
  await d.getByTestId("skill-set-n").fill("매듭 붕대");
  await expect(d.getByTestId("skill-wish")).toContainText("이슬이 적은 것: 매듭 — 밧줄을 잘 묶어요");
  await expect(d.getByTestId("skill-sum")).toHaveText("적용 결과: 체력 +5 · 고른 한 명");
  await d.getByTestId("skill-cost").selectOption("bar");
  await d.getByTestId("skill-costn").fill("1");
  await shot(g.page, "05-set");
  await d.getByTestId("skill-set-go").click();
  await expect(g.page.getByTestId("toast")).toContainText("스킬 효과 붙이기 완료 · 주인에게 알림 전송");
  await expect(g.page.getByTestId("skill-view")).toContainText("매듭 붕대");
  await expect(g.page.getByTestId("skill-view")).toContainText("하루 2회");
  await shot(g.page, "06-view");
  // 다시 열면 붙인 대로 채워져 있어요
  await g.page.getByTestId("skill-edit").click();
  await expect(g.page.getByTestId("skill-set").getByTestId("skill-sum")).toHaveText("적용 결과: 체력 +5 · 고른 한 명");
  await expect(g.page.getByTestId("skill-set").getByTestId("skill-cntn")).toHaveValue("2");
  await g.page.keyboard.press("Escape");
  // 대화 화면의 프로필 창 안에서도 — 붙이기 창만 닫히고 프로필 창은 그대로
  await open(g.page);
  await g.page.getByTestId("face-open").filter({ visible: true }).first().click();
  const pop = g.page.getByTestId("char-pop");
  await pop.getByTestId("char-tab-skill").click();
  await pop.getByTestId("skill-edit").click();
  await expect(g.page.getByTestId("skill-set")).toBeVisible();
  await g.page.keyboard.press("Escape");
  await expect(g.page.getByTestId("skill-set")).toHaveCount(0);
  await expect(pop.getByTestId("skill-view")).toContainText("매듭 붕대");
  await g.page.keyboard.press("Escape");
  await expect(pop).toBeHidden();
  // 주인에게 알림(이름은 안 적혀요)
  await m.page.goto("/");
  expect(JSON.stringify(m.w.bodies)).not.toContain("매듭 붕대");
  await goTo(g.page, "유독 늪");
  await open(c.page);
  await open(m.page);
  await goBond(m.page);
  const p = pane(m.page);
  await expect(p.getByTestId("skill-name")).toHaveText("매듭 붕대");
  await p.getByTestId("skill-to").selectOption(id["새벽"]!);
  await p.getByTestId("skill-use").click();
  await expect(m.page.getByTestId("toast")).toContainText("지금은 써도 변화 없음");
  await expect(p.getByTestId("skill-card")).not.toContainText("번 씀");
  // 그림(주인만)
  await p.getByTestId("skill-pic").click();
  const picker = m.page.locator("dialog[open]");
  await picker.locator("input[type=file]").setInputFiles({ name: "knot.png", mimeType: "image/png", buffer: solidPng(320, 200, [150, 90, 60]) });
  await picker.getByRole("button", { name: "넣기", exact: true }).click();
  await expect(p.getByRole("img", { name: '스킬 "매듭 붕대" 그림' })).toBeVisible();
  // 새벽이 늪에서 다치면 → 쓰기
  await pressChip(c.page, "숨을 고른다");
  await expect(p.getByTestId("skill-to")).toContainText("새벽 (체력 97)");
  await shot(m.page, "07-skill");
  await p.getByTestId("skill-use").click();
  await expect(m.page.getByTestId("toast")).toContainText('스킬 "매듭 붕대" 사용');
  await expect(p.getByTestId("skill-card")).toContainText("오늘 1번 씀");
  const l = log(c.page).getByTestId("skill-line").last();
  await expect(l).toContainText('이슬 — 스킬 "매듭 붕대" 사용');
  await expect(l.getByTestId("skill-fx")).toHaveText("새벽 체력 +3 (100 / 100)");
  await expect(l.getByTestId("skill-say-line")).toHaveCount(0);
  await expect(l.getByRole("img")).toBeVisible();
  await shot(c.page, "08-line");
  await pressChip(c.page, "숨을 고른다");
  await expect(p.getByTestId("skill-to")).toContainText("새벽 (체력 97)");
  await p.getByTestId("skill-use").click();
  await expect(p.getByTestId("skill-why")).toHaveText("오늘 횟수 소진");
  await expect(p.getByTestId("skill-use")).toBeDisabled();
  for (const x of [g, m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("스킬 여럿 · 출력 글: GM이 세계의 대사를 정하고 스킬을 더 붙여요 · 주인이 대사와 설명을 적으면 차례대로 나와요 · 떼기", async ({ browser }) => {
  const [g, m, c] = [await person(browser, GM), await person(browser, M2), await person(browser, CO)];
  await quiet(g.page);
  await g.page.goto(`/b/${board}/${world}/edit?sec=chr&sub=make`);
  await expect(g.page.getByTestId("skillsay-see")).toContainText('하늘 — 스킬 "응급처치" 사용');
  await g.page.getByTestId("say-who").click();
  await g.page.getByTestId("rule-skillsay").press("End");
  await g.page.getByTestId("rule-skillsay").pressSequentially(" 이 ");
  await g.page.getByTestId("say-skill").click();
  await g.page.getByTestId("rule-skillsay").press("End");
  await g.page.getByTestId("rule-skillsay").pressSequentially("로 세상을 엽니다.");
  await expect(g.page.getByTestId("skillsay-see")).toContainText("하늘이 응급처치로 세상을 엽니다.");
  await shot(g.page, "08a-set");
  await g.page.getByTestId("world-save").click();
  await expect(g.page.getByTestId("toast")).toContainText("저장했어요");
  // 둘째 스킬
  await g.page.goto(`/b/${board}/${world}/char?c=${id["이슬"]}`);
  await g.page.getByTestId("char-tab-skill").click();
  await expect(g.page.getByTestId("skill-set-open")).toHaveText("+ 스킬 더 붙이기");
  await g.page.getByTestId("skill-set-open").click();
  const d = await fillSet(g.page, "");
  await expect(d.getByTestId("skill-set-n")).toHaveValue("");
  await d.getByTestId("skill-set-n").fill("봄볕");
  await d.getByTestId("eff-tg").selectOption("me");
  await d.getByTestId("skill-cnt").selectOption("inf");
  await d.getByTestId("skill-set-go").click();
  await expect(g.page.getByTestId("skill-view")).toHaveCount(2);
  await expect(g.page.getByTestId("skill-text")).toHaveCount(0); // 글은 주인만
  await shot(g.page, "08b-two");
  // 주인 — 이름 줄을 펼쳐서 글을 적어요(방은 아직 유독 늪)
  await open(c.page);
  await open(m.page);
  await goBond(m.page);
  const p = pane(m.page);
  await expect(p.getByTestId("skill-row")).toHaveCount(2);
  await p.getByTestId("skill-row-head").filter({ hasText: "봄볕" }).click();
  await p.getByTestId("skill-text").click();
  const box = m.page.getByTestId("skill-text-box");
  await box.getByTestId("skill-say").fill("신나는 봄 시간");
  await box.getByTestId("skill-desc").fill("봄볕의 봄볕");
  await expect(box.getByTestId("skill-text-see")).toContainText('"신나는 봄 시간"');
  await shot(m.page, "08c-text");
  await box.getByTestId("skill-text-save").click();
  await expect(box).toHaveCount(0);
  await expect(p.getByTestId("skill-row").filter({ hasText: "봄볕" })).toContainText("신나는 봄 시간");
  await pressChip(m.page, "숨을 고른다");
  await expect(log(m.page)).toContainText("이슬");
  await expect.poll(async () => (await door<{ skill: { mates: { n: string; hp: number }[] } }>(m.page, "w_bond", [id["이슬"], hall], false)).skill.mates.find((x) => x.n === "이슬")!.hp).toBeLessThan(100);
  await p.getByTestId("skill-use").click();
  for (const who of [m.page, c.page]) {
    const l = log(who).getByTestId("skill-line").last();
    await expect(l.getByTestId("skill-head")).toHaveText("이슬이 봄볕으로 세상을 엽니다.");
    await expect(l.getByTestId("skill-say-line")).toHaveText('"신나는 봄 시간"');
    await expect(l.getByTestId("skill-desc-line")).toHaveText("봄볕의 봄볕");
    await expect(l.getByTestId("skill-fx")).toHaveText(/^체력 \+\d+ \(\d+ \/ 100\)$/);
  }
  await shot(c.page, "08d-line");
  // 떼기 — 먼저 물어요
  await g.page.goto(`/b/${board}/${world}/char?c=${id["이슬"]}`);
  await g.page.getByTestId("char-tab-skill").click();
  await g.page.getByTestId("skill-view").filter({ hasText: "봄볕" }).getByTestId("skill-off").click();
  await expect(g.page.getByTestId("skill-off-ask")).toContainText("되돌리기 불가");
  await shot(g.page, "08e-off");
  await g.page.getByTestId("skill-off-ask").getByRole("button", { name: "스킬 떼기" }).click();
  await expect(g.page.getByTestId("skill-view")).toHaveCount(1);
  // 뒤의 화면 견주기(테마 넷)에서 여러 줄 모습을 보게 하나 더
  await door(g.page, "w_skill_set", [id["이슬"], null, { n: "아주 긴 이름의 스킬을 붙여 본 것", eff: [{ k: "hp", pick: "", tg: "room", parts: [{ sign: 1, kind: "dice", v: 2, m: 6 }], min: null, max: null, unit: "n", dur: "now", cond: "none" }], cnt: "inf", cntN: 1, cost: "none", costB: "hp", costI: "", costA: "explore", costN: 1 }]);
  for (const x of [g, m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("뽑기: 보상이면 결과 카드가 바로(상자 연출) · 화폐면 본인이 눌러야 · 확률표는 모두 · 천장까지 남은 수는 본인과 GM에게만", async ({ browser }) => {
  const [g, m, c, o] = [await person(browser, GM), await person(browser, M2), await person(browser, CO), await person(browser, OWNER)];
  await quiet(g.page);
  await g.page.goto("/");
  await goTo(g.page, "장터");
  await open(c.page);
  await open(o.page);
  await open(m.page);
  await pressChip(m.page, "보급 상자를 뜯는다");
  const one = draws(m.page).last();
  await expect(one).toContainText("[뽑기] 보급 상자 ×3");
  await expect(one.getByTestId("draw-opening")).toBeVisible();
  await shot(m.page, "09-opening");
  await expect(one.getByTestId("draw-rows").getByRole("listitem")).toHaveCount(3);
  await expect(one).toContainText("뽑은 사람: 이슬");
  await expect(one.getByTestId("draw-left")).toContainText("10번 안에 드묾 이상 보장");
  await expect(draws(c.page).last().getByTestId("draw-rows")).toBeVisible();
  await expect(draws(c.page).last().getByTestId("draw-left")).toHaveCount(0);
  await one.getByTestId("draw-rates-btn").click();
  await expect(one.getByTestId("draw-rates")).toContainText("60%");
  await shot(m.page, "10-done");
  // 화폐 — 열린 카드 · 두 사람이 각자
  await pressChip(m.page, "행운 상자 앞에 선다");
  const lucky = draws(m.page).last();
  await expect(lucky).toContainText("뽑을 수 있는 사람: 이슬 · 새벽");
  await expect(lucky.getByTestId("draw-me")).toContainText("가진 것:");
  await expect(lucky.getByTestId("draw-left")).toContainText("천장까지 5번 남음");
  await shot(m.page, "11-open");
  // 돈이 없으면 막힘과 까닭 → 얻으면 눌러져요
  await expect(lucky.getByTestId("draw-go")).toBeDisabled();
  await expect(lucky.getByTestId("draw-me")).toContainText("비용 부족 — 뽑기 불가");
  await pressChip(m.page, "뽑기 토큰을 줍는다");
  await expect(lucky.getByTestId("draw-me")).toContainText("가진 것: 30코인");
  await lucky.getByTestId("draw-go").click();
  await expect(m.page.getByTestId("toast")).toContainText('"행운 상자" 결과 공개');
  await expect(draws(m.page)).toHaveCount(3);
  await expect(draws(c.page)).toHaveCount(3);
  await expect(draws(c.page).nth(1).getByTestId("draw-go")).toBeDisabled();
  // 구경꾼 — 카드와 확률표만
  await expect(draws(o.page).nth(1).getByTestId("draw-rates-btn")).toBeVisible();
  await expect(o.page.getByTestId("draw-go")).toHaveCount(0);
  await expect(o.page.getByTestId("draw-me")).toHaveCount(0);
  expect(o.w.bodies.join("")).not.toContain('"left":');
  await shot(o.page, "12-watch");
  // 아이템이 드는 뽑기(두 번 · 토큰 두 개) — 넷에서 시작 · 한 번에 둘씩 줄어요. 상자와 기계에서 토큰이 나올 수도 있어서(분류 전체) 남은 것을 읽어 가며 모자랄 때까지
  await pressChip(m.page, "뽑기 기계를 찾아간다");
  const mach = draws(m.page).nth(3);
  await expect(mach).toContainText("한 번 누르면 2번 · 뽑기 토큰 ×2");
  const have = async () => Number(/뽑기 토큰 ×(\d+)/.exec((await mach.getByTestId("draw-me").textContent()) ?? "")?.[1] ?? 0);
  await expect.poll(have).toBeGreaterThanOrEqual(4);
  for (let had = await have(), i = 0; had >= 2; i++) {
    expect(i, "끝없이 나오지는 않아요").toBeLessThan(20);
    const cards = await draws(m.page).count();
    await mach.getByTestId("draw-go").click();
    await expect(draws(m.page)).toHaveCount(cards + 1);
    await m.page.waitForTimeout(700); // 내 몫을 새로 받을 틈
    had = await have();
  }
  await expect(draws(m.page).nth(3).getByTestId("draw-go")).toBeDisabled();
  await shot(m.page, "13-lack");
  // GM — 남의 몫은 한 줄씩
  await open(g.page);
  await expect(draws(g.page).nth(1).getByTestId("draw-theirs").getByRole("listitem")).toHaveCount(2);
  await shot(g.page, "14-gm");
  await goTo(g.page, "쉼터");
  await expect(draws(m.page).nth(1)).toContainText("방이 다른 장소로 이동 — 더 뽑을 수 없음");
  await expect(m.page.getByTestId("draw-go")).toHaveCount(0);
  for (const x of [g, m, c, o]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("승인 받는 세계: 스킬 효과를 붙이기 전에는 [승인]이 막히고 까닭이 보여요 · 붙이면 승인돼요", async ({ browser }) => {
  const [g, m] = [await person(browser, GM), await person(browser, M2)];
  await quiet(g.page);
  await g.page.goto("/");
  const w2 = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "허락의 문", one: "문지기가 있는 마을" }])).id;
  const d0 = await door<{ approve: string }>(g.page, "w_get", [w2], false);
  if (d0.approve !== "need") await door(g.page, "w_save", [w2, { approve: { from: d0.approve, to: "need" } }]);
  await door(g.page, "w_status", [w2, "prep", "live"]);
  const made = await door<{ id: string; state: string }>(m.page, "w_char_make", [w2, null, char("서리")]);
  expect(made.state).toBe("wait");
  await g.page.goto(`/b/${board}/${w2}/char?c=${made.id}`);
  await expect(g.page.getByText("스킬 효과를 붙여야 승인 가능")).toBeVisible();
  await expect(g.page.getByTestId("char-approve")).toBeDisabled();
  await shot(g.page, "15-need");
  await g.page.getByTestId("skill-set-open").first().click();
  const d = await fillSet(g.page, "매듭");
  await d.getByTestId("skill-set-go").click();
  await expect(g.page.getByTestId("char-approve")).toBeEnabled();
  await g.page.getByTestId("char-approve").click();
  await g.page.getByTestId("char-approve-ask").getByRole("button", { name: "승인", exact: true }).click();
  await expect(g.page.getByTestId("char-state")).toContainText("승인");
  for (const x of [g, m]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("테마 넷: 유대 · 스킬창 · 뽑기 카드 · 붙이기 창이 PC와 폰에서 안 넘쳐요", async ({ browser }) => {
  test.setTimeout(500_000);
  const [g, a, p2, gp] = [await person(browser, GM), await person(browser, M2), await person(browser, M2, phone), await person(browser, GM, phone)];
  await quiet(g.page);
  await quiet(gp.page);
  await g.page.goto("/");
  await goTo(g.page, "장터");
  await open(a.page);
  await pressChip(a.page, "보급 상자를 뜯는다");
  await pressChip(a.page, "행운 상자 앞에 선다");
  await expect(draws(a.page).last()).toContainText("행운 상자");
  for (const [style, pal] of LOOKS) {
    const d = (await door<Gm>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    const over = (p: Page, sel: string) => p.evaluate((s) => [...document.querySelectorAll<HTMLElement>(`${s} *`)].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1 && !["SELECT", "INPUT", "TEXTAREA"].includes(e.tagName)).map((e) => e.textContent?.slice(0, 24)), sel);
    const small = (p: Page, sel: string) => p.evaluate((s) => [...document.querySelectorAll<HTMLElement>(`${s} button, ${s} select`)].filter((b) => b.offsetParent && b.offsetHeight < 36).map((b) => `${b.textContent?.slice(0, 12)} ${b.offsetHeight}`), sel);
    for (const [p, where] of [[a.page, "pc"], [p2.page, "phone"]] as const) {
      const at = `${style} ${where}`;
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      const card = draws(p).last();
      await card.scrollIntoViewIfNeeded();
      await card.getByTestId("draw-rates-btn").click();
      await expect(card.getByTestId("draw-me")).toBeVisible();
      await card.getByTestId("draw-rates").scrollIntoViewIfNeeded();
      await shot(p, `20-${style}-${where}-draw`);
      expect(await over(p, '[data-testid="draw-card"]'), `${at} 뽑기 카드`).toEqual([]);
      expect(await small(p, '[data-testid="draw-card"]'), `${at} 누르는 자리`).toEqual([]);
      expect(await fits(p), at).toBe(true);
      await goBond(p);
      for (const t of ["skill", "coop", "bond"] as const) {
        await tab(p, t);
        await shot(p, `21-${style}-${where}-${t}`);
        expect(await over(p, '[data-testid="bond-pane"]'), `${at} ${t}`).toEqual([]);
        expect(await small(p, '[data-testid="bond-pane"]'), `${at} ${t} 누르는 자리`).toEqual([]);
        expect(await fits(p), at).toBe(true);
      }
    }
    for (const [p, where] of [[g.page, "pc"], [gp.page, "phone"]] as const) {
      const at = `${style} ${where} 붙이기 창`;
      await p.goto(`/b/${board}/${world}/char?c=${id["이슬"]}`);
      await p.getByTestId("char-tab-skill").click();
      await p.getByTestId("skill-set-open").click();
      await expect(p.getByTestId("skill-set")).toBeVisible();
      await p.getByTestId("eff-add").click();
      await p.getByTestId("eff-k").last().selectOption("stat");
      await shot(p, `22-${style}-${where}-set`);
      expect(await over(p, '[data-testid="skill-set"]'), at).toEqual([]);
      expect(await small(p, '[data-testid="skill-set"]'), `${at} 누르는 자리`).toEqual([]);
      expect(await fits(p), at).toBe(true);
    }
  }
  for (const p of [g, a, p2, gp]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});
