import { expect, test, type Browser, type Page } from "@playwright/test";
import { person as anyone } from "./helpers";

/**
 * 세계형 W2-① 화면 시험(진짜 서버) — 들어가기 · 구경하기 → 대화방 만들기 → 글 보내기(PC · 폰) → GM 글 → 비공개 · 숨긴 방 → 방 관리 · 완료 → 완결.
 * 세계와 캐릭터는 문으로 바로 준비하고(만드는 화면은 앞 파일들이 봐요), 화면은 사람마다 자기 브라우저로 봐요. 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });

/** 이 파일은 **실시간 값을 안 넣은 홈**의 모습을 봐요(W2-②부터 — 출입증의 답만 "안 써요"로 바꿔요). 실시간은 world4-live.spec.ts */
const person: typeof anyone = async (browser: Browser, ...a) => {
  const p = await anyone(browser, ...a);
  await p.page.route(/\/api\/door\/(w_rt_token|_batch)$/, async (r) => {
    const off = { ok: true, data: { on: false } };
    if (r.request().url().endsWith("w_rt_token")) return r.fulfill({ json: off });
    const names = (r.request().postDataJSON() as { args: [string][] }).args.map(([n]) => n);
    if (!names.includes("w_rt_token")) return r.continue();
    const res = await r.fetch();
    const body = (await res.json()) as { r: { s: number; b: unknown }[] };
    return r.fulfill({ response: res, json: { ...body, r: body.r.map((x, i) => (names[i] === "w_rt_token" ? { s: 200, b: off } : x)) } });
  });
  return p;
};

const OWNER = "pinecone";
const GM = "chestnut";
const M2 = "ginkgo";
const CO = "acorn";
const phone = { width: 390, height: 844 };
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/p-${name}.png` });
};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const toast = (page: Page) => page.getByTestId("toast");
let n = 0;
/** 문을 바로 부르기(준비용) — 쓰는 문은 번호표를 붙여요 */
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-scr-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
const worldName = "소금 바람 항구";
const NOTICE = "폭풍 장면이 나와요";
let board = "";
let world = "";
const url = (r = "") => `/b/${board}/${world}/play${r ? `?r=${r}` : ""}`;
const say = async (page: Page, text: string) => {
  await page.getByTestId("say").fill(text);
  await page.getByTestId("say").press("Enter");
  await expect(page.getByTestId("msg").last()).toContainText(text);
};
const char = (name: string) => ({ name, pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } });

test("준비: 게시판 · 세계(손님도 구경 · 주의사항) · 캐릭터 셋", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("항구 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;

  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: worldName, one: "배가 들어오지 않는 항구" }])).id;
  const d = await door<{ gm_side: unknown; approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" }, notice_on: { from: false, to: true }, notice: { from: "", to: NOTICE } }]);
  // 준비 중에는 GM에게도 [들어가기]가 없어요
  await g.page.goto(`/b/${board}?w=${world}`);
  await expect(g.page.getByTestId("world-intro")).toContainText("준비 중");
  await expect(g.page.getByRole("link", { name: "들어가기 (GM)" })).toHaveCount(0);
  await g.page.goto(url());
  await expect(g.page.getByTestId("play")).toHaveCount(0);
  await door(g.page, "w_status", [world, "prep", "live"]);

  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("해무")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("소금")]);
  await door(c.page, "w_char_make", [world, null, char("등불")]);
});

test("들어가기 → 빈 목록 → 새 대화방 → 글 보내기 · 줄바꿈 · 새로 고쳐도 쓰던 글이 남아요", async ({ browser }) => {
  const { page, w } = await person(browser, M2);
  await page.goto(`/b/${board}?w=${world}`);
  const enter = page.getByTestId("world-intro").getByRole("link", { name: "들어가기", exact: true });
  await expect(enter).toBeVisible();
  await shot(page, "01-intro");
  await enter.click();
  await expect(page.getByTestId("play")).toBeVisible();
  await expect(page.getByTestId("play-badge")).toHaveText("참여 중");
  await expect(page.getByTestId("play")).toContainText("아직 대화방이 없어요");
  await shot(page, "02-empty");

  await page.getByTestId("room-new").click();
  const mk = page.getByTestId("room-make");
  await page.getByTestId("room-make-go").click();
  await expect(mk).toContainText("대화방 제목을 써 주세요");
  await page.getByTestId("room-make-name").fill("등대 앞 방파제");
  await mk.getByRole("button", { name: "해무 참여" }).click(); // 내 캐릭터를 빼면
  await page.getByTestId("room-make-go").click();
  await expect(mk).toContainText("내 캐릭터가 한 명은 들어 있어야 해요");
  await mk.getByRole("button", { name: "해무 불참" }).click();
  await mk.getByRole("button", { name: "소금 불참" }).click();
  await shot(page, "03-make");
  await page.getByTestId("room-make-go").click();
  await expect(toast(page)).toContainText("대화방을 만들었어요");
  await expect(page.getByTestId("room-name")).toHaveText("등대 앞 방파제");
  await expect(page.getByTestId("sys")).toHaveText("해무가 대화방을 만들었어요. (모두 · 2명)");
  await expect(page).toHaveURL(/\?r=/);

  await say(page, "바람이 세네.");
  await page.getByTestId("say").fill("첫 줄");
  await page.getByTestId("say").press("Shift+Enter");
  await page.getByTestId("say").pressSequentially("둘째 줄");
  await expect(page.getByTestId("msg")).toHaveCount(1); // Shift+Enter로는 안 보내요
  await page.reload();
  await expect(page.getByTestId("say")).toHaveValue("첫 줄\n둘째 줄");
  await page.getByTestId("send").click();
  await expect(page.getByTestId("msg")).toHaveCount(2);
  await expect(page.getByTestId("say")).toHaveValue("");
  await expect(page.getByTestId("status")).toContainText("주스탯");
  await shot(page, "04-talk");
  // 보면서 쓰기
  await page.getByTestId("msg").first().hover();
  await page.getByTestId("msg").first().getByTestId("keep").click();
  await expect(page.getByTestId("hold")).toContainText("바람이 세네.");
  await shot(page, "05-hold");
  await page.getByRole("button", { name: "고정 풀기" }).click();
  expect(await fits(page)).toBe(true);
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
});

test("다른 사람(캐릭터 둘): 안 든 방에는 못 쓰고 · 말할 캐릭터 고르기 · 탭으로 돌아오면 새 글이 보여요", async ({ browser }) => {
  const a = await person(browser, M2);
  await a.page.goto(url());
  await expect(a.page.getByTestId("msg")).toHaveCount(2);
  const b = await person(browser, CO);
  await b.page.goto(url());
  await expect(b.page.getByTestId("msg")).toHaveCount(2);
  await say(b.page, "물때가 곧 바뀌어.");
  await expect(a.page.getByTestId("msg")).toHaveCount(2); // 실시간이 없는 홈 — 저절로는 안 와요
  await a.page.getByTestId("room-fresh").click();
  await expect(a.page.getByTestId("msg")).toHaveCount(3);
  await a.page.getByTestId("room-fresh").click();
  await expect(toast(a.page)).toContainText("새로 올라온 글이 없어요");
  // 돌아올 때(초점) — 5초 틈을 지나서
  await say(b.page, "서둘러.");
  await a.page.waitForTimeout(5200);
  await a.page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(a.page.getByTestId("msg").last()).toContainText("서둘러.");

  // 두 번째 캐릭터도 넣고(방을 만든 사람) → 말할 캐릭터를 고를 수 있어요
  await a.page.getByTestId("room-manage").click();
  await a.page.getByTestId("room-mgr").getByRole("button", { name: "등불 넣기" }).click();
  await expect(toast(a.page)).toContainText("등불을 넣었어요");
  await shot(a.page, "07-manage");
  await a.page.keyboard.press("Escape");
  await expect(a.page.getByTestId("sys").last()).toHaveText("등불이 대화방에 들어왔어요.");
  await b.page.reload();
  await b.page.getByTestId("speaker").click();
  await b.page.getByTestId("speaker-pick").getByRole("button", { name: "등불" }).click();
  await say(b.page, "나도 갈게.");
  await expect(b.page.getByTestId("msg").last()).toContainText("등불");
  expect([...a.w.errors, ...b.w.errors, ...a.w.csp, ...b.w.csp]).toEqual([]);
});

test("GM: 시스템 계정 · 직접 쓴 이름으로 보내고 · 숨긴 방 · 참여자만 방을 만들어요 / 남에게는 자리 한 줄 · 숨긴 방은 없는 것처럼", async ({ browser }) => {
  const { page, w } = await person(browser, GM);
  await page.goto(url());
  await expect(page.getByTestId("play-badge")).toHaveText("GM");
  await page.getByTestId("more").click();
  await page.getByTestId("gm-say").click();
  await page.getByTestId("gm-send").click();
  await expect(page.getByTestId("gm-dialog")).toContainText("보낼 글을 써 주세요");
  await page.getByTestId("gm-text").fill("먼 바다에서 종소리가 들려온다.");
  await shot(page, "08-gm-say");
  await page.getByTestId("gm-send").click();
  await expect(page.getByTestId("acct").last()).toContainText("종소리");
  // 보낸 뒤에도 창이 열려 있어서 이어서 보내요
  await page.getByTestId("gm-as-name").click();
  await page.getByTestId("gm-name").fill("낯선 목소리");
  await page.getByTestId("gm-text").fill("거기 누구 있소?");
  await page.getByTestId("gm-send").click();
  await expect(page.getByTestId("gm-text")).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("acct").last()).toContainText("낯선 목소리");
  for (const [name, hide] of [["창고 안쪽", false], ["비밀 통로", true]] as const) {
    await page.getByTestId("room-new").click();
    await page.getByTestId("room-make-name").fill(name);
    await page.getByTestId("room-mode-members").click();
    if (hide) await page.getByTestId("room-hide").check();
    await page.getByTestId("room-make").getByRole("button", { name: "소금 불참" }).click();
    await page.getByTestId("room-make-go").click();
    await expect(page.getByTestId("room-name")).toHaveText(name);
  }
  await shot(page, "09-gm");

  const m = await person(browser, M2);
  await m.page.goto(url());
  await expect(m.page.getByTestId("room-locked")).toHaveCount(1);
  await expect(m.page.getByTestId("room-list")).toContainText("비공개 대화방");
  await m.page.getByTestId("room-locked").click();
  await expect(toast(m.page)).toContainText("참여자만 읽을 수 있는 방이에요");
  await shot(m.page, "10-locked");
  expect(m.w.bodies.join("")).not.toMatch(/창고 안쪽|비밀 통로/);
  const c = await person(browser, CO);
  await c.page.goto(url());
  await expect(c.page.getByTestId("room")).toHaveCount(3);
  // GM이 만든 방은 든 사람도 관리할 수 없어요
  await c.page.getByTestId("room").filter({ hasText: "창고 안쪽" }).click();
  await c.page.getByTestId("room-manage").click();
  await expect(c.page.getByTestId("room-mgr")).toContainText("GM · 공동 GM만 바꿔요");
  await expect(c.page.getByTestId("mgr-done")).toHaveCount(0);
  expect([...w.errors, ...m.w.errors, ...c.w.errors, ...w.csp]).toEqual([]);
});

test("손님 · 홈 주인: 주의사항을 읽고 구경 — 읽기만 · 비공개 방은 자리만", async ({ browser }) => {
  for (const who of [null, OWNER]) {
    const { page, w } = await person(browser, who, phone);
    await page.goto(`/b/${board}?w=${world}`);
    await page.getByTestId("world-enter").click();
    const notice = page.getByTestId("world-notice");
    await expect(notice).toContainText(NOTICE);
    await notice.getByRole("checkbox").check();
    await page.getByTestId("world-notice-go").click();
    await expect(page.getByTestId("play-badge")).toHaveText("구경 중");
    await expect(page.getByTestId("closed")).toContainText("구경 중이라 쓸 수 없어요");
    await expect(page.getByTestId("msg").first()).toContainText("바람이 세네.");
    if (!who) await shot(page, "11-watch-phone");
    await page.getByTestId("rooms-open").click();
    await expect(page.getByTestId("room-locked")).toHaveCount(1);
    await expect(page.getByTestId("room-new")).toHaveCount(0);
    expect(w.bodies.join("")).not.toMatch(/창고 안쪽|비밀 통로/);
    // 두 번째부터는 안 물어요
    await page.goto(`/b/${board}?w=${world}`);
    await page.getByTestId("world-enter").click();
    await expect(page.getByTestId("play")).toBeVisible();
    expect([...w.errors, ...w.csp]).toEqual([]);
  }
});

test("폰(390): 대화목록을 왼쪽에서 열고 · Enter는 줄바꿈 · 보내기는 버튼 · 상태 탭 · 가로로 안 넘쳐요", async ({ browser }) => {
  const { page, w } = await person(browser, CO, phone);
  await page.goto(url());
  await expect(page.getByTestId("sys").first()).toBeVisible();
  await shot(page, "12-phone");
  expect(await fits(page)).toBe(true);
  await page.getByTestId("rooms-open").click();
  await expect(page.getByTestId("room-list").getByTestId("room").first()).toBeVisible();
  await page.waitForTimeout(250);
  await shot(page, "13-phone-rooms");
  await page.getByTestId("room").filter({ hasText: "등대 앞 방파제" }).click();
  await expect(page.getByTestId("room-name")).toHaveText("등대 앞 방파제");
  const box = page.getByTestId("say");
  await box.fill("폰에서");
  await box.press("Enter");
  await box.pressSequentially("두 줄");
  await expect(box).toHaveValue("폰에서\n두 줄");
  await shot(page, "14-phone-type");
  await page.getByTestId("send").tap();
  await expect(page.getByTestId("msg").last()).toContainText("두 줄");
  await expect(box).toBeFocused(); // 자판이 안 내려가게
  await page.getByTestId("msg").last().locator("p").tap();
  await page.getByTestId("msg").last().getByTestId("keep").tap();
  await expect(page.getByTestId("hold")).toContainText("폰에서");
  await shot(page, "15-phone-hold");
  await page.getByTestId("room-menu").tap();
  await shot(page, "06-menu");
  await page.getByTestId("room-manage").tap();
  await page.waitForTimeout(250);
  await shot(page, "19-phone-manage");
  await page.keyboard.press("Escape");
  await page.getByTestId("play-tab-status").tap();
  await expect(page.getByTestId("status")).toContainText("주스탯");
  await shot(page, "16-phone-status");
  for (const t of ["play-tab-talk", "send", "rooms-open", "room-menu"]) {
    const b = await page.getByTestId(t).boundingBox();
    if (b) expect(Math.min(b.width, b.height), t).toBeGreaterThanOrEqual(44);
  }
  expect([...w.errors, ...w.csp]).toEqual([]);
});

test("못 보낸 글은 입력 칸으로 돌아오고 다시 보내면 한 번만 / 지난 글 더 보기 · 보던 자리 지키기", async ({ browser }) => {
  const { page } = await person(browser, M2);
  await page.goto(url());
  await page.getByTestId("room").filter({ hasText: "등대 앞 방파제" }).click();
  await expect(page.getByTestId("msg").filter({ hasText: "바람이 세네." })).toHaveCount(1); // 글이 다 뜬 뒤에 세요(빠르면 0으로 셌어요)
  const before = await page.getByTestId("msg").count();
  // 서버에는 닿았는데 답을 못 받은 경우 — 두 번(다시 보내기까지) 끊어요
  let cut = 2;
  await page.route("**/api/door/w_msg_send", async (r) => {
    if (cut-- > 0) {
      await r.fetch();
      return r.abort();
    }
    return r.continue();
  });
  await page.getByTestId("say").fill("끊긴 글");
  await page.getByTestId("say").press("Enter");
  await expect(toast(page)).toContainText("보내지 못했어요");
  await expect(page.getByTestId("say")).toHaveValue("끊긴 글");
  await page.getByTestId("say").press("Enter");
  await expect(page.getByTestId("msg")).toHaveCount(before + 1);
  await page.reload();
  await expect(page.getByTestId("msg").filter({ hasText: "끊긴 글" })).toHaveCount(1);

  const room = new URL(page.url()).searchParams.get("r")!;
  const me = (await door<{ chars: { id: string; mine: boolean }[] }>(page, "w_play", [world], false)).chars.find((c) => c.mine)!.id;
  for (let i = 0; i < 60; i++) await door(page, "w_msg_send", [room, { t: "char", id: me }, `파도 ${i}`]);
  await page.reload();
  await expect(page.getByTestId("msg").last()).toContainText("파도 59");
  await expect(page.getByTestId("msg").filter({ hasText: /파도 0$/ })).toHaveCount(0);
  const log = page.getByTestId("log");
  await log.evaluate((el) => (el.scrollTop = -el.scrollHeight));
  await expect(page.getByTestId("msg").filter({ hasText: "바람이 세네." })).toHaveCount(1);
  // 올려 보는 중에 새 글이 와도 보던 줄이 그 자리에
  await log.evaluate((el) => (el.scrollTop = -600));
  await page.waitForTimeout(300);
  const spot = page.getByTestId("msg").filter({ hasText: "파도 45" });
  const y = (await spot.boundingBox())!.y;
  await door(page, "w_msg_send", [room, { t: "char", id: me }, "새로 온\n글이에요"]);
  await page.getByTestId("room-fresh").click();
  await expect(page.getByTestId("msg").last()).toContainText("글이에요");
  expect(Math.abs((await spot.boundingBox())!.y - y)).toBeLessThan(3);
  await page.getByRole("button", { name: "맨 아래로" }).click();
  await expect(page.getByTestId("msg").last()).toBeInViewport();
});

test("완료 → 읽기만 → 다시 열기 / 세계 완결 → 읽기", async ({ browser }) => {
  const m = await person(browser, M2);
  await m.page.goto(url());
  await m.page.getByTestId("room").filter({ hasText: "등대 앞 방파제" }).click();
  await m.page.getByTestId("room-manage").click();
  await m.page.getByTestId("mgr-name").fill("무너진 방파제");
  await m.page.getByTestId("mgr-rename").click();
  await expect(toast(m.page)).toContainText("방 이름을 바꿨어요");
  await m.page.getByTestId("mgr-done").click();
  await m.page.getByTestId("mgr-done-yes").click();
  await expect(toast(m.page)).toContainText("대화방을 완료했어요");
  await expect(m.page.getByTestId("room-name")).toHaveText("무너진 방파제");
  await expect(m.page.getByTestId("closed")).toContainText("완료된 대화방이에요");
  await shot(m.page, "17-done");
  await m.page.getByTestId("room-manage").click();
  await m.page.getByTestId("mgr-reopen").click();
  await expect(m.page.getByTestId("composer")).toBeVisible();

  const g = await person(browser, GM);
  await door(g.page, "w_status", [world, "live", "done"]);
  await m.page.getByTestId("say").fill("늦은 글");
  await m.page.getByTestId("say").press("Enter");
  await expect(toast(m.page)).toContainText("완결한 세계");
  await expect(m.page.getByTestId("closed")).toContainText("완결된 세계예요");
  await m.page.goto(`/b/${board}?w=${world}&tab=done`);
  await m.page.getByTestId("world-intro").getByRole("link", { name: "읽기", exact: true }).click();
  await expect(m.page.getByTestId("play-badge")).toHaveText("완결 · 읽기만");
  await shot(m.page, "18-world-done");

  // 백업을 만들 때 비공개 대화방까지 들어간다고 알려요
  const o = await person(browser, OWNER);
  await o.page.goto("/admin/trash?tab=backup");
  await o.page.getByTestId("backup-make").click();
  await expect(o.page.getByTestId("backup-make-world")).toContainText("비공개 대화방");
});
