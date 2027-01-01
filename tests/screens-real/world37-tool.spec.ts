import { expect, test, type Page } from "@playwright/test";
import { person, worldBoard } from "./helpers";

/**
 * 세계형 W9-⑤ 화면 시험(진짜 서버) — GM 도구: 들어가는 길 셋 · 바꿀 것 모으기와 적용 · 그사이 바뀐 값 · 주인에게 가는 줄 · 한꺼번에 주기 ·
 * 세계 진행(일차 · 플래그 · 전투) · 손댄 기록과 되돌리기 · 점검 · 최근 고친 것 · 준비 중인 세계 · PC와 폰. 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

const [OWNER, GM, M2, CO] = ["pinecone", "chestnut", "ginkgo", "acorn"];
const phone = { width: 390, height: 844 };
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS}/w37-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-tul-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
const char = (name: string) => ({ name, pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } });
let [board, world, hall] = ["", "", ""];
const id: Record<string, string> = {};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const quiet = (page: Page) => page.route(/youtube(-nocookie)?\.com|ytimg\.com/, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
const play = async (page: Page) => {
  await quiet(page);
  await page.goto(`/b/${board}/${world}/play?r=${hall}`);
  await expect(page.getByTestId("log")).toBeVisible();
};
const tool = async (page: Page, q = "") => {
  await quiet(page);
  await page.goto(`/b/${board}/${world}/tool${q}`);
  await expect(page.getByTestId("world-tool")).toBeVisible();
};
const row = (page: Page, k: string, name: string) => page.getByTestId(`put-${k}`).filter({ hasText: name }).first();
const type = async (page: Page, k: string, name: string, v: number) => {
  const box = row(page, k, name).getByRole("textbox");
  await box.fill(String(v));
  await box.blur();
};
const tab = (page: Page, name: string) => page.getByTestId("tool-tabs").getByRole("button", { name, exact: true }).click();
const count = (page: Page, text: string) => expect(page.getByTestId("tool-bar")).toContainText(text);
const pick = async (page: Page, box: string, name: string) => {
  await page.getByTestId(box).getByRole("combobox").fill(name);
  await page.getByRole("option", { name: new RegExp(`^${name}`) }).first().click();
};
const apply = async (page: Page, why = "") => {
  await page.getByTestId("tool-apply-open").click();
  if (why) await page.getByTestId("tool-why").fill(why);
  await page.getByTestId("tool-apply-ok").click();
};
const clean = (...l: { w: { errors: string[]; csp: string[] } }[]) => {
  for (const x of l) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
};

test("준비: 세계 · 두 캐릭터 · 방 · 연습 블록 · 플래그", async ({ browser }) => {
  const o = await person(browser, OWNER!);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  board = await worldBoard(o.page, "도구 세계");
  const g = await person(browser, GM!);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "물레방앗간", one: "물이 얼어붙은 곳" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
});

test("준비 중인 세계: 앞의 세 칸은 까닭 · 기록과 점검은 됨 · 적용 줄 없음", async ({ browser }) => {
  const g = await person(browser, GM!);
  await tool(g.page, "?s=chr");
  await expect(g.page.getByTestId("tool-shut")).toContainText("준비 중인 세계");
  await expect(g.page.getByTestId("tool-bar")).toHaveCount(0);
  await expect(g.page.getByTestId("tool-sec-chr")).toContainText("진행 중에 사용");
  await g.page.getByTestId("tool-sec-check").click();
  await expect(g.page.getByTestId("recent-row").first()).toContainText("세계 설정");
  await expect(g.page.getByTestId("recent-row").first().getByRole("link", { name: "열기" })).toHaveAttribute("href", /\/edit/);
  await shot(g.page, "01-prep");
  clean(g);
});

test("시작: 캐릭터 · 방 · 연습 블록 · 게이지", async ({ browser }) => {
  const g = await person(browser, GM!);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2!);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO!);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "방앗간 방", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "places", null]);
  await door(g.page, "w_lab", [hall, "give", null]);
  await door(g.page, "w_lab", [hall, "blocks", null]);
});

test("못 보는 사람: 참여자 · 손님에게는 없는 화면 · 들어가는 단추도 없음", async ({ browser }) => {
  const [m, v] = [await person(browser, M2!), await person(browser, null)];
  for (const p of [m.page, v.page]) {
    await p.goto(`/b/${board}/${world}/tool`);
    await expect(p.getByTestId("world-tool")).toHaveCount(0);
    await expect(p.locator("main")).toBeVisible();
  }
  await m.page.goto(`/b/${board}/${world}/char?c=${id["이슬"]}`);
  await expect(m.page.getByRole("heading", { name: "이슬" })).toBeVisible();
  await expect(m.page.getByRole("link", { name: "GM 도구로 수정" })).toHaveCount(0);
});

test("들어가는 길 셋: 소개의 GM 탭 · 캐릭터 보기 · 대화방의 + 메뉴 / GM 메뉴", async ({ browser }) => {
  const g = await person(browser, GM!);
  await quiet(g.page);
  await g.page.goto(`/b/${board}?w=${world}&it=gm`);
  await g.page.getByRole("link", { name: "GM 도구 열기" }).click();
  await expect(g.page.getByTestId("world-tool")).toBeVisible();
  await expect(g.page.getByTestId("gm-menu").getByRole("link", { name: "GM 도구" })).toHaveAttribute("aria-current", "page");
  await g.page.goto(`/b/${board}/${world}/char?c=${id["이슬"]}`);
  await g.page.getByRole("link", { name: "GM 도구로 수정" }).click();
  await expect(row(g.page, "bar", "체력")).toBeVisible();
  await expect(g.page.getByTestId("tool-who").getByRole("combobox")).toHaveValue("이슬");
  await play(g.page);
  await g.page.getByTestId("more").click();
  await shot(g.page, "02-menu");
  await g.page.getByTestId("tool-open").click();
  await expect(g.page.getByTestId("world-tool")).toBeVisible();
  await expect(g.page.getByText("고칠 캐릭터를 골라 주세요")).toBeVisible();
  clean(g);
});

test("캐릭터: 모으기 · 원래 값으로 돌리면 빠짐 · 적용 → 주인에게만 보이는 줄", async ({ browser }) => {
  const g = await person(browser, GM!);
  const [m, c] = [await person(browser, M2!), await person(browser, CO!)];
  await tool(g.page, `?c=${id["이슬"]}`);
  await expect(row(g.page, "bar", "체력").getByRole("textbox")).toHaveValue("100");
  await type(g.page, "bar", "체력", 64);
  await count(g.page, "바꿀 것 1개");
  await expect(row(g.page, "bar", "체력")).toContainText("원래 100");
  await type(g.page, "bar", "체력", 100);
  await count(g.page, "바꿀 것 없음");
  await type(g.page, "bar", "체력", 64);
  await shot(g.page, "03-bar");
  await tab(g.page, "스탯 · 특성");
  await row(g.page, "stat", "힘").or(g.page.getByTestId("put-stat").first()).first().getByRole("button", { name: /늘리기/ }).click();
  await expect(g.page.getByText("총점과 달라도 적용 가능")).toBeVisible();
  await shot(g.page, "04-stat");
  await tab(g.page, "아이템 · 화폐");
  await g.page.getByTestId("put-coin").getByRole("button", { name: /늘리기/ }).click();
  await pick(g.page, "tool-give", "압박 붕대");
  await g.page.getByTestId("tool-give-go").click();
  await count(g.page, "바꿀 것 4개");
  await shot(g.page, "05-bag");
  await tab(g.page, "플래그 · 횟수");
  await shot(g.page, "06-flag");
  await tab(g.page, "관계 · 퀘스트");
  await shot(g.page, "07-rel");
  // 호감도는 999까지(100에서 막히지 않게)
  await type(g.page, "favor", "경비원", 150);
  await expect(row(g.page, "favor", "경비원").getByRole("textbox")).toHaveValue("150");
  await type(g.page, "favor", "경비원", 0);
  // 오른쪽 칸에도 같은 목록 · 거기서 하나 되돌리기
  await expect(g.page.getByTestId("tool-pv").getByTestId("held-row")).toHaveCount(4);
  await g.page.getByTestId("tool-apply-open").click();
  const box = g.page.getByTestId("tool-apply");
  await expect(box.getByTestId("held-row")).toHaveCount(4);
  await shot(g.page, "08-apply");
  await box.getByTestId("held-row").filter({ hasText: "주스탯" }).getByRole("button").click();
  await expect(box.getByTestId("held-row")).toHaveCount(3);
  await g.page.getByTestId("tool-why").fill("피해 계산 오류");
  await g.page.getByTestId("tool-apply-ok").click();
  await expect(g.page.getByTestId("toast").filter({ hasText: "적용 완료 · 3개" })).toBeVisible();
  await expect(box).toBeHidden();
  await count(g.page, "바꿀 것 없음");
  await tab(g.page, "상태");
  await expect(row(g.page, "bar", "체력").getByRole("textbox")).toHaveValue("64");
  // 주인에게는 바뀐 값 한 줄(까닭 없음) · 같은 방의 다른 사람에게는 없음
  await play(m.page);
  await expect(m.page.getByTestId("log")).toContainText("GM — 이슬 체력 100 → 64");
  await expect(m.page.getByTestId("log")).not.toContainText("피해 계산 오류");
  await shot(m.page, "09-owner");
  await play(c.page);
  await expect(c.page.getByTestId("log")).not.toContainText("체력 100 → 64");
  clean(g, m, c);
});

test("그사이 바뀐 값: 아무것도 적용하지 않고 알려 줌 → 다시 적용", async ({ browser }) => {
  const g = await person(browser, GM!);
  await tool(g.page, `?c=${id["이슬"]}`);
  await type(g.page, "bar", "체력", 90);
  await door(g.page, "w_tool_save", [world, { puts: [{ k: "bar", at: id["이슬"], x: "hp", was: 64, to: 40 }], many: [], why: "", tell: false }]);
  await apply(g.page);
  await expect(g.page.getByTestId("tool-note")).toContainText("그사이 바뀐 값 있음");
  await expect(g.page.getByTestId("tool-apply").getByTestId("held-row")).toContainText("그사이 64 → 40");
  await shot(g.page, "10-moved");
  await g.page.getByTestId("tool-apply-ok").click();
  await expect(g.page.getByTestId("tool-apply")).toBeHidden();
  await expect(row(g.page, "bar", "체력").getByRole("textbox")).toHaveValue("90");
  clean(g);
});

test("한꺼번에 주기: 모두에게 코인 · 골라서 상태 빼기 · 받는 사람 미리보기", async ({ browser }) => {
  const g = await person(browser, GM!);
  await tool(g.page, "?s=bulk");
  await g.page.getByTestId("bulk-what").getByRole("button", { name: "화폐" }).click();
  await expect(g.page.getByTestId("bulk-who")).toContainText("2명 적용");
  await shot(g.page, "11-bulk");
  await g.page.getByTestId("bulk-go").click();
  await g.page.getByTestId("bulk-to").getByRole("button", { name: "골라서" }).click();
  await g.page.getByTestId("bulk-pick").getByRole("combobox").fill("새벽"); // 이름이 딱 맞으면 바로 들어가요
  await g.page.getByTestId("bulk-what").getByRole("button", { name: "상태" }).click();
  await g.page.getByTestId("bulk-sign").getByRole("button", { name: "빼기" }).click();
  await expect(g.page.getByTestId("bulk-who")).toContainText("100 → 90");
  await g.page.getByTestId("bulk-go").click();
  await count(g.page, "바꿀 것 2개");
  await apply(g.page, "장터 보상");
  await expect(g.page.getByTestId("toast").filter({ hasText: "적용 완료 · 2개 · 주인 2명에게 알림" })).toBeVisible();
  clean(g);
});

test("세계 진행: 일차 · 플래그와 쓰는 곳 · 전투 멈추고 적 체력", async ({ browser }) => {
  const g = await person(browser, GM!);
  await tool(g.page, "?s=world");
  await g.page.getByTestId("put-day").getByRole("button", { name: "일차 늘리기" }).click();
  await expect(g.page.getByTestId("tool-pv")).toContainText("2일차");
  await shot(g.page, "12-time");
  await tab(g.page, "플래그");
  await shot(g.page, "13-flag");
  const f = g.page.getByTestId("put-flag").first();
  await f.getByRole("switch").click();
  await f.getByRole("button", { name: /쓰는 곳/ }).click();
  await expect(g.page.getByTestId("tool-uses")).toBeVisible();
  await g.page.getByTestId("tool-apply-open").click();
  await expect(g.page.getByTestId("tool-apply")).toContainText("모든 대화방에 2일차 줄 표시");
  // 플래그와 일차만이면 주인에게 알릴 것이 없어요
  await expect(g.page.getByTestId("tool-tell")).toHaveCount(0);
  await shot(g.page, "14-day");
  await g.page.getByTestId("tool-apply-ok").click();
  await expect(g.page.getByTestId("tool-sec-world")).toContainText("2일차");
  const m = await person(browser, M2!);
  await play(m.page);
  await m.page.getByTestId("entry-all").click();
  await m.page.getByTestId("entry-list").getByTestId("entry-chip").filter({ hasText: "전투 · 좀비 둘" }).first().click();
  await expect(m.page.getByTestId("battle-top")).toContainText("라운드 1");
  await tab(g.page, "전투");
  await g.page.reload();
  const one = g.page.getByTestId("tool-fight");
  await expect(one).toContainText("1라운드 · 진행 중");
  await expect(one.getByTestId("tool-fight-fix")).toBeDisabled();
  await one.getByTestId("tool-fight-pause").click();
  await expect(one).toContainText("일시정지 중");
  await one.getByRole("textbox").first().fill("3");
  await one.getByRole("textbox").first().blur();
  await shot(g.page, "15-fight");
  await one.getByTestId("tool-fight-fix").click();
  await expect(one.getByRole("textbox").first()).toHaveValue("3");
  // 싸우는 캐릭터 — 다시 이으면 상태 칸이 잠겨요
  await tool(g.page, `?c=${id["이슬"]}`);
  await expect(g.page.getByTestId("tool-fighting")).toContainText("수정 가능");
  await g.page.getByTestId("tool-pause").click();
  await expect(g.page.getByTestId("tool-fighting")).toContainText("일시정지 후");
  await expect(row(g.page, "bar", "체력").getByRole("textbox")).toHaveCount(0);
  await shot(g.page, "16-locked");
  await tool(g.page, "?s=world&t=etc");
  await shot(g.page, "17-etc");
  clean(g, m);
});

test("손댄 기록: 까닭 · 거르기 · 찾기 · 되돌리기 / 점검 · 최근 고친 것", async ({ browser }) => {
  const g = await person(browser, GM!);
  await tool(g.page, "?s=log");
  const rows = g.page.getByTestId("log-row");
  await expect(rows.filter({ hasText: "이슬 · 체력 100 → 64" })).toContainText("까닭: 피해 계산 오류");
  await expect(rows.filter({ hasText: "전투 일시정지" }).first()).toBeVisible();
  await shot(g.page, "18-log");
  await g.page.getByTestId("log-q").fill("피해 계산");
  await expect(rows).toHaveCount(3);
  await g.page.getByTestId("log-q").fill("");
  await g.page.getByTestId("log-flt").getByRole("button", { name: "세계", exact: true }).click();
  await expect(rows.filter({ hasText: "일차 1 → 2" })).toHaveCount(1);
  await expect(rows.filter({ hasText: "체력" })).toHaveCount(0);
  await g.page.getByTestId("log-flt").getByRole("button", { name: "캐릭터", exact: true }).click();
  await rows.filter({ hasText: "이슬 · 코인" }).first().getByTestId("log-back").click();
  await count(g.page, "바꿀 것 1개");
  await g.page.getByTestId("tool-sec-check").click();
  await g.page.getByTestId("check-go").click();
  await expect(g.page.getByTestId("check-go")).toHaveText("점검하기");
  await shot(g.page, "19-check");
  // 바꿀 것이 남아 있으면 떠나기 전에 물어요
  await g.page.getByTestId("gm-menu").getByRole("link", { name: "목록 관리" }).click();
  await expect(g.page.getByTestId("world-leave")).toBeVisible();
  clean(g);
});

test("폰: 칸 목록 → 칸 → 적용 창 · 뒤로 · 가로로 안 넘침", async ({ browser }) => {
  const g = await person(browser, GM!, phone);
  await tool(g.page);
  await expect(g.page.getByTestId("tool-nav")).toBeVisible();
  await shot(g.page, "20-phone-nav");
  await g.page.getByTestId("tool-sec-chr").click();
  await pick(g.page, "tool-who", "새벽");
  for (const [i, t] of ["스탯 · 특성", "아이템 · 화폐", "플래그 · 횟수", "관계 · 퀘스트", "상태"].entries()) {
    await tab(g.page, t);
    expect(await fits(g.page), t).toBe(true);
    await shot(g.page, `21-phone-${i}`);
  }
  await tab(g.page, "아이템 · 화폐");
  await g.page.getByTestId("put-coin").getByRole("button", { name: /늘리기/ }).click();
  await g.page.getByTestId("gm-side-pv").click();
  await expect(g.page.getByTestId("tool-pv")).toContainText("코인");
  await g.page.getByTestId("gm-side-ed").click();
  await g.page.getByTestId("tool-apply-open").click();
  await expect(g.page.getByTestId("tool-apply")).toBeVisible();
  await shot(g.page, "22-phone-apply");
  await g.page.getByTestId("tool-apply-ok").click();
  await expect(g.page.getByTestId("tool-apply")).toBeHidden();
  await g.page.getByRole("button", { name: "칸 목록으로" }).click();
  await expect(g.page.getByTestId("tool-nav")).toBeVisible();
  for (const s of ["bulk", "world", "log", "check"]) {
    await g.page.getByTestId(`tool-sec-${s}`).click();
    await g.page.waitForLoadState("networkidle");
    expect(await fits(g.page), s).toBe(true);
    await shot(g.page, `23-phone-${s}`);
    await g.page.getByRole("button", { name: "칸 목록으로" }).click();
  }
  clean(g);
});

test("테마 넷 · 다크 — PC와 폰에서 글이 읽히고 안 넘침", async ({ browser }) => {
  const [g, p] = [await person(browser, GM!), await person(browser, GM!, phone)];
  let was = await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false);
  for (const [style, pal] of [["sf", "teal"], ["gothic", "wine"], ["retro", "beige"], ["modern", "light"]]) {
    await door(g.page, "w_save", [world, Object.fromEntries((["style", "pal"] as const).map((k) => [k, { from: was.design[k], to: k === "style" ? style : pal }]).filter(([, v]) => (v as { from: string; to: string }).from !== (v as { from: string; to: string }).to))]);
    was = await door(g.page, "w_get", [world], false);
    for (const x of [g, p]) {
      await tool(x.page, `?c=${id["이슬"]}&t=flag`);
      await x.page.getByTestId("put-flag").first().getByRole("switch").click();
      await expect(x.page.getByTestId("put-flag").first()).toContainText("원래 꺼짐");
      expect(await fits(x.page), style).toBe(true);
      await shot(x.page, `30-${style}-${x === p ? "phone" : "pc"}`);
      await x.page.getByTestId("put-flag").first().getByRole("switch").click();
    }
  }
  clean(g, p);
});

test("사망과 부활 · 완결한 세계는 기록과 점검만", async ({ browser }) => {
  const g = await person(browser, GM!);
  const run = await door<{ fights: { room: string }[] }>(g.page, "w_tool_world", [world], false);
  if (run.fights.length) await door(g.page, "w_run_end", [hall]);
  await tool(g.page, `?c=${id["새벽"]}`);
  await type(g.page, "bar", "체력", 0);
  await g.page.getByTestId("tool-apply-open").click();
  await expect(g.page.getByTestId("tool-apply")).toContainText("사망 처리");
  await g.page.getByTestId("tool-apply-ok").click();
  await expect(g.page.getByTestId("tool-dead")).toBeVisible();
  await shot(g.page, "24-dead");
  await g.page.getByTestId("tool-revive").click();
  await apply(g.page);
  await expect(g.page.getByTestId("tool-dead")).toHaveCount(0);
  await expect(g.page.getByTestId("tool-revive")).toHaveCount(0);
  await door(g.page, "w_status", [world, "live", "done"]);
  await tool(g.page, "?s=world");
  await expect(g.page.getByTestId("tool-shut")).toContainText("완결된 세계");
  await expect(g.page.getByTestId("tool-bar")).toHaveCount(0);
  await g.page.getByTestId("tool-sec-log").click();
  await expect(g.page.getByTestId("log-row").first()).toBeVisible();
  await expect(g.page.getByTestId("log-back")).toHaveCount(0);
  clean(g);
});
