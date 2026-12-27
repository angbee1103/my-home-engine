import { expect, test, type Locator, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets } from "./helpers";
import { solidPng } from "./png";
import { stubYouTube, ytLog } from "./ytStub";

/**
 * F18 ① — 브금 플레이어 · 투두/위시 · 테마 위젯(시안 8-9 · 8-10 · 7-3 · 7-4 · 8-21 · 8-22).
 * 투두: 손님은 보기만 · 멤버는 체크 → 알림 + 되돌리기 · 넣기 / 볼 수 없는 게시판이면 빈 모습(D7 G6).
 * 브금: 브금이 없으면 안내 · 주소를 넣으면 처음 누른 뒤부터 · 곡 목록에서 그 곡으로 · 누르기 전에는 유튜브에 아무것도 안 감.
 * 테마: 손님은 내 화면에서만 · 주인은 대표가 바뀜 · 설정 › 테마에서 새 테마 · 지우기는 묻고 알림 + 되돌리기.
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC 바탕화면");
const mobileOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "mobile", "모바일만");

const TODO = '[data-widget-id="w-paper-5"]';
const BGM = '[data-widget-id="w-paper-2"]';
const PL = "https://www.youtube.com/playlist?list=PLtest_f18_0001";

async function openDrawer(page: Page) {
  await page.getByTestId("menubar").getByRole("button", { name: "위젯", exact: true }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "위젯 서랍" }).click();
  await expect(page.getByTestId("widget-drawer")).toBeVisible();
}
/** 서랍의 [꺼낸 위젯] 줄에서 그 위젯의 [설정](바탕화면 오른쪽 위젯은 서랍에 가려져서) */
async function openCfg(page: Page, name: string, tab: string) {
  await page.getByTestId("widget-drawer").getByRole("button", { name: `${name} 설정`, exact: true }).click();
  await tabTo(page, tab);
}
async function tabTo(page: Page, tab: string) {
  await page.getByTestId("widget-drawer").getByRole("tab", { name: tab, exact: true }).click();
}
/** 그림 넣기 창에서 사진 한 장을 올려 넣어요 */
async function uploadInPicker(page: Page) {
  const picker = page.getByTestId("image-picker");
  await picker.locator('input[type="file"]').setInputFiles({ name: "판.png", mimeType: "image/png", buffer: solidPng(320, 320) });
  await picker.getByRole("button", { name: "넣기", exact: true }).click();
  await expect(page.locator("[data-testid=\"image-picker\"]:visible")).toHaveCount(0);
}
/** 설정 › 레이아웃·크기의 폭 막대 */
async function setWidth(page: Page, px: number) {
  await page.getByTestId("widget-drawer").getByRole("slider", { name: "폭" }).fill(String(px));
}
/** 서랍 닫기 — 배치가 바뀌었으면 [저장] */
async function closeDrawer(page: Page) {
  await page.getByRole("button", { name: "서랍 닫기" }).click();
  const ask = page.getByTestId("drawer-ask");
  if (await ask.isVisible().catch(() => false)) await ask.getByRole("button", { name: "저장" }).click();
  await expect(page.getByTestId("widget-drawer")).toHaveCount(0);
}
const heightOf = async (l: Locator) => (await l.boundingBox())!.height;
/** 준비: 대표 테마를 바꾸고 다시 열어요(가짜 자료) — 테마를 누르는 것은 서랍을 안 열었으면 내 화면에서만이라서(2026-12-28) */
async function setMain(page: Page, id: string) {
  await page.evaluate((t) => {
    const k = Object.keys(localStorage).find((x) => x.endsWith("v2.fake.db"))!;
    const d = JSON.parse(localStorage.getItem(k)!);
    d.home_public.main_theme = t;
    localStorage.setItem(k, JSON.stringify(d));
  }, id);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", id);
}

async function pickTheme(page: Page, name: RegExp) {
  await page.getByTestId("menubar").getByRole("button", { name: "테마", exact: true }).click();
  await page.getByRole("menuitemradio", { name }).click();
}

test.describe("투두/위시 위젯(PC)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  test("손님: 게시판 이름 · 남은 수 · 항목 · [전체 보기 ›]는 보이고 넣기 · 체크는 없음", async ({ page }) => {
    await page.goto("/");
    const t = page.locator(TODO);
    await expect(t.getByTestId("todo-widget")).toHaveAttribute("data-theme", "note");
    await expect(t).toContainText("할 일");
    await expect(t).toContainText(/남은 \d+/);
    await expect(t.getByRole("link", { name: "전체 보기 ›" })).toHaveAttribute("href", "/b/b-todo");
    await expect(t.getByRole("textbox")).toHaveCount(0);
    await expect(t).toContainText("이 목록은 볼 수만 있어요");
    await expect(t.getByRole("checkbox").first()).toBeDisabled();
  });

  test("멤버: 체크 → 줄이 빠지고 알림 + 되돌리기 / 적고 Enter → 맨 위에 / 항목을 누르면 게시판에서 펼침", async ({ page }) => {
    await page.goto("/");
    await become(page, "멤버");
    const t = page.locator(TODO);
    const first = t.getByRole("checkbox").first();
    const name = ((await first.getAttribute("aria-label")) ?? "").split(" · ")[0]!;
    const left = Number(((await t.getByText(/^남은 \d+$/).innerText()) ?? "").replace(/\D/g, ""));
    await first.click();
    await expect(page.getByTestId("toast")).toContainText("완료로 옮겼어요");
    await expect(t.getByText(new RegExp(`^남은 ${left - 1}$`))).toBeVisible();
    await page.getByTestId("toast").getByRole("button", { name: "되돌리기" }).click();
    await expect(t.getByText(new RegExp(`^남은 ${left}$`))).toBeVisible();
    await expect(t.getByRole("link", { name })).toBeVisible();

    const box = t.getByRole("textbox", { name: "줄노트 위젯에서 새 항목" });
    await box.fill("위젯에서 적은 일");
    await box.press("Enter");
    await expect(t.getByRole("link").nth(1)).toHaveText("위젯에서 적은 일");
    await t.getByRole("link", { name: "위젯에서 적은 일" }).click();
    await expect(page).toHaveURL(/\/b\/b-todo\/.+/);
  });

  test("주인이 위시 게시판(멤버부터)을 고르면 손님에게는 빈 모습 · 멤버에게는 매거진 목차", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, "할 일", "게시판");
    await page.getByTestId("todo-content").getByRole("radio", { name: "위시", exact: true }).click();
    await expect(page.locator(TODO).getByTestId("todo-widget")).toHaveAttribute("data-theme", "mag");
    await page.getByRole("button", { name: "서랍 닫기" }).click();
    await become(page, "손님");
    await expect(page.locator(TODO).getByTestId("todo-widget-empty")).toContainText("볼 수 있는 목록이 없어요");
    expect(await page.locator(TODO).innerText()).not.toContain("위시");
    await become(page, "멤버 2");
    await expect(page.locator(TODO).getByTestId("todo-widget")).toHaveAttribute("data-theme", "mag");
    await expect(page.locator(TODO)).toContainText("남은 바라는 것");
  });
});

test.describe("브금 플레이어 위젯(PC)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  test("브금이 없으면 안내 · 단추는 흐림 / 주인이 주소를 넣으면 처음 누른 뒤부터 · 곡 목록에서 그 곡으로", async ({ page }) => {
    const seen = await stubYouTube(page);
    await page.goto("/");
    const b = page.locator(BGM);
    await expect(b.getByTestId("bgm-widget")).toHaveAttribute("data-status", "none");
    // 아래 안내 줄은 없어요(확정 2026-12-13 — 단추가 흐린 것으로 알아요)
    await expect(b).not.toContainText("이 테마에는 브금이 없어요");
    await expect(b.getByRole("button", { name: "재생" })).toBeDisabled();

    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, "브금", "플레이리스트");
    const pane = page.getByTestId("bgm-content");
    await pane.getByRole("textbox", { name: "플레이리스트 주소" }).fill("https://example.com/x");
    await pane.getByRole("button", { name: "불러오기" }).click();
    await expect(pane.getByText("유튜브 영상 · 플레이리스트 주소만 넣을 수 있어요")).toBeVisible();
    await pane.getByRole("textbox", { name: "플레이리스트 주소" }).fill(PL);
    await pane.getByRole("button", { name: "불러오기" }).click();
    await expect(page.getByTestId("toast")).toContainText("플레이리스트를 불러왔어요");
    await page.getByRole("button", { name: "서랍 닫기" }).click();
    // 새로 열면 처음 누르기 전까지는 멈춘 모습이고 유튜브에 아무것도 안 감(F5 약속 그대로)
    await page.reload();
    await expect(b.getByTestId("bgm-widget")).toHaveAttribute("data-status", "waiting");
    await expect(b).not.toContainText("재생을 누르면 브금이 나와요");
    const before = seen.length;
    await page.waitForTimeout(300);
    expect(seen.length).toBe(before);
    expect((await ytLog(page)).created).toBe(0);

    await b.getByRole("button", { name: "재생" }).click();
    await expect(b.getByTestId("bgm-widget")).toHaveAttribute("data-status", "playing");
    await expect(b).toContainText("예시 곡 1");
    await expect(b).toContainText("예시 가수");
    await b.getByRole("button", { name: "곡 목록" }).click();
    const list = b.getByTestId("bgm-list");
    await expect(list.getByRole("listitem")).toHaveCount(3);
    await list.getByRole("listitem").nth(1).click();
    await expect.poll(async () => (await ytLog(page)).calls).toContain("playAt:1");
    await expect(b).toContainText("예시 곡 2");
    await b.getByRole("button", { name: "멈춤" }).click();
    await expect(b.getByTestId("bgm-widget")).toHaveAttribute("data-status", "paused");
    expect((await ytLog(page)).created).toBe(1);
    expect(seen.some((u) => u.includes("i.ytimg.com"))).toBe(true); // 누른 뒤에는 곡 미리보기 사진
  });

  test("아이폰 · 아이패드 사파리처럼 누르는 순간에만 재생이 될 때: 처음 누름에 막혀도 화면 어디든 한 번 더 누르면 나와요(시험용 홈에서 찾음 2026-12-19)", async ({ page }) => {
    await stubYouTube(page, { safari: true });
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, "브금", "플레이리스트");
    const pane = page.getByTestId("bgm-content");
    await pane.getByRole("textbox", { name: "플레이리스트 주소" }).fill(PL);
    await pane.getByRole("button", { name: "불러오기" }).click();
    await expect(page.getByTestId("toast")).toContainText("플레이리스트를 불러왔어요");
    await page.getByRole("button", { name: "서랍 닫기" }).click();
    await page.reload();
    const b = page.locator(BGM);
    await expect(b.getByTestId("bgm-widget")).toHaveAttribute("data-status", "waiting");
    // 첫 누름: 플레이어는 그 뒤에 만들어져서 사파리에서는 재생이 막혀요
    await page.mouse.click(5, 300);
    await expect.poll(async () => (await ytLog(page)).calls).toContain("blocked");
    await expect(b.getByTestId("bgm-widget")).not.toHaveAttribute("data-status", "playing");
    // 화면 어디든 한 번 더 누르면 그 순간에 틀어요(재생 단추를 찾지 않아도)
    await page.mouse.click(5, 300);
    await expect(b.getByTestId("bgm-widget")).toHaveAttribute("data-status", "playing");
    // 사람이 멈추면 다른 곳을 눌러도 다시 안 틀어요
    await b.getByRole("button", { name: "멈춤" }).click();
    await expect(b.getByTestId("bgm-widget")).toHaveAttribute("data-status", "paused");
    await page.mouse.click(5, 300);
    await page.waitForTimeout(200);
    await expect(b.getByTestId("bgm-widget")).toHaveAttribute("data-status", "paused");
  });

  test("곡 하나(영상 주소)에 전체 반복이면 끝나도 처음부터 다시 · 반복 안 함이면 멈춤(시험용 홈에서 찾음 2026-12-19)", async ({ page }) => {
    await stubYouTube(page);
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, "브금", "플레이리스트");
    const pane = page.getByTestId("bgm-content");
    await pane.getByRole("textbox", { name: "플레이리스트 주소" }).fill("https://www.youtube.com/watch?v=stubvideo09");
    await pane.getByRole("button", { name: "불러오기" }).click();
    const b = page.locator(BGM);
    await expect(b.getByTestId("bgm-widget")).toHaveAttribute("data-status", "playing");
    const end = () => page.evaluate(() => (window as unknown as { __yt: { player: { _set: (s: number) => void } } }).__yt.player._set(0));
    let before = (await ytLog(page)).calls.length;
    await end();
    await expect.poll(async () => (await ytLog(page)).calls.slice(before)).toEqual(expect.arrayContaining(["seek:0", "play"]));
    await expect(b.getByTestId("bgm-widget")).toHaveAttribute("data-status", "playing");
    // 반복 안 함으로 바꾸면 끝나고 멈춰요
    await b.getByRole("button", { name: "반복" }).dispatchEvent("click"); // 전체 → 한 곡
    await b.getByRole("button", { name: "반복" }).dispatchEvent("click"); // 한 곡 → 안 함
    before = (await ytLog(page)).calls.length;
    await end();
    await expect(b.getByTestId("bgm-widget")).toHaveAttribute("data-status", "paused");
    expect((await ytLog(page)).calls.slice(before)).not.toContain("seek:0");
  });

  test("유튜브 스크립트를 처음에 못 불러와도 편집 중에 바로 알고 [다시 불러오기] · 같은 주소 [불러오기] · 재생으로 다시(확인 6 · 7장)", async ({ page }) => {
    const seen = await stubYouTube(page, { failFirst: 2 });
    const apiCalls = () => seen.filter((u) => u.includes("iframe_api")).length;
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, "브금", "플레이리스트");
    const pane = page.getByTestId("bgm-content");
    await pane.getByRole("textbox", { name: "플레이리스트 주소" }).fill(PL);
    await pane.getByRole("button", { name: "불러오기", exact: true }).click();
    const b = page.locator(BGM);
    const st = pane.getByTestId("bgm-load");
    // 편집 중에도 설정 칸에서 바로 — 못 불러왔으면 까닭 + [다시 불러오기]
    await expect(st).toHaveAttribute("data-state", "error");
    await expect(st).toContainText("유튜브 플레이어를 받아 오지 못했어요");
    await expect(b.getByTestId("bgm-widget")).toHaveAttribute("data-status", "error");
    await st.getByRole("button", { name: "다시 불러오기" }).click();
    await expect.poll(apiCalls).toBe(2);
    await expect(st).toHaveAttribute("data-state", "error"); // 두 번째도 막힘(대역)
    // 같은 주소로 [불러오기]를 다시 눌러도 다시 해 봐요(테마를 바꿨다 돌아오지 않아도)
    await pane.getByRole("button", { name: "불러오기", exact: true }).click();
    await expect(page.getByTestId("toast")).toContainText("다시 불러왔어요");
    await expect(st).toHaveAttribute("data-state", "playing");
    await expect(st).toContainText("불러왔어요 · 3곡");
    await expect(st).toContainText("지금 곡: 예시 곡 1");
    await expect(b.getByTestId("bgm-widget")).toHaveAttribute("data-status", "playing");
    expect((await ytLog(page)).created).toBe(1);
    // 멈춰 둔 채 같은 주소 [불러오기] → 다시 넣고 틀어요
    await b.getByRole("button", { name: "멈춤" }).dispatchEvent("click"); // 서랍에 가린 자리라 바로 눌러요
    await expect(st).toHaveAttribute("data-state", "paused");
    await pane.getByRole("button", { name: "불러오기", exact: true }).click();
    await expect(st).toHaveAttribute("data-state", "playing");
  });

  test("플레이리스트 주소(youtube.com/playlist?list=…&si=…)를 처음 넣어도 바로 — 빈 플레이어를 만든 뒤 플리를 넣어요(확인 8장)", async ({ page }) => {
    await stubYouTube(page);
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, "브금", "플레이리스트");
    const pane = page.getByTestId("bgm-content");
    await pane.getByRole("textbox", { name: "플레이리스트 주소" }).fill("https://youtube.com/playlist?list=PLbLFl9N2R75DvncKacKqHapc-dVKTW1Ob&si=oFU4l5N4RRmC3nml");
    await pane.getByRole("button", { name: "불러오기", exact: true }).click();
    const st = pane.getByTestId("bgm-load");
    await expect(st).toHaveAttribute("data-state", "playing");
    await expect(st).toContainText("불러왔어요 · 3곡");
    const log = await ytLog(page);
    expect(log.made).toEqual([{ videoId: null, list: null }]);
    expect(log.calls).toContain("loadPlaylist:PLbLFl9N2R75DvncKacKqHapc-dVKTW1Ob:0:0");
  });

  test("플리 + 영상 번호 주소는 그 곡부터 · 유튜브가 준비 알림을 안 주면 멈춰 있지 않고 [다시 불러오기]로 새로", async ({ page }) => {
    test.setTimeout(45_000);
    await stubYouTube(page, { stall: 1 });
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, "브금", "플레이리스트");
    const pane = page.getByTestId("bgm-content");
    await pane.getByRole("textbox", { name: "플레이리스트 주소" }).fill("https://www.youtube.com/watch?v=stubvideo02&list=PLtest_f18_0001");
    await pane.getByRole("button", { name: "불러오기", exact: true }).click();
    const st = pane.getByTestId("bgm-load");
    await expect(st).toHaveAttribute("data-state", "loading");
    await expect(st).toHaveAttribute("data-state", "error", { timeout: 15_000 });
    await expect(st).toContainText("유튜브 플레이어가 답하지 않아요");
    await st.getByRole("button", { name: "다시 불러오기" }).click();
    await expect(st).toHaveAttribute("data-state", "playing");
    await expect.poll(async () => (await ytLog(page)).calls).toContain("playAt:1");
    await expect(st).toContainText("지금 곡: 예시 곡 2");
    expect((await ytLog(page)).created).toBe(2);
  });

  test("브금은 테마마다 따로 — 테마를 바꾸면 그 테마의 플리로(플레이어를 새로 만들어 넣음 · 확인 9장)", async ({ page }) => {
    await stubYouTube(page);
    await page.goto("/");
    await become(page, "주인");
    const loads = async () => (await ytLog(page)).calls.filter((c) => c.startsWith("loadPlaylist"));
    const setUrl = async (widget: string, theme: string, url: string) => {
      await openDrawer(page);
      await openCfg(page, widget, "플레이리스트");
      await expect(page.getByTestId("bgm-theme-of")).toContainText(`${theme} 테마의 브금`);
      await page.getByRole("textbox", { name: "플레이리스트 주소" }).fill(url);
      await page.getByRole("button", { name: "불러오기", exact: true }).click();
      await expect(page.getByTestId("bgm-load")).toHaveAttribute("data-state", "playing");
      await closeDrawer(page);
    };
    await setUrl("브금", "종이", "https://www.youtube.com/playlist?list=PLpaperAAAA1");
    await pickTheme(page, /밤 산책/);
    // 밤 산책에는 아직 브금이 없어요 — 종이의 플리가 이어지지 않아요
    await expect(page.getByTestId("bgm-widget").first()).toHaveAttribute("data-status", "none");
    await setUrl("겨울 플리", "밤 산책", "https://www.youtube.com/playlist?list=PLnightBBBB2");
    expect((await loads()).at(-1)).toBe("loadPlaylist:PLnightBBBB2:0:0");
    await pickTheme(page, /종이/);
    await expect.poll(async () => (await loads()).at(-1)).toBe("loadPlaylist:PLpaperAAAA1:0:0");
    await pickTheme(page, /밤 산책/);
    await expect.poll(async () => (await loads()).at(-1)).toBe("loadPlaylist:PLnightBBBB2:0:0");
    // 바꿀 때마다 새 플레이어(만들 때는 늘 빈 플레이어)
    const log = await ytLog(page);
    expect(log.created).toBeGreaterThanOrEqual(3);
    expect(log.made!.every((m) => m.list === null && m.videoId === null)).toBe(true);
  });

  test("못 불러온 뒤에는 위젯 재생 단추로도 다시 불러와요", async ({ page }) => {
    await stubYouTube(page, { failFirst: 1 });
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, "브금", "플레이리스트");
    const pane = page.getByTestId("bgm-content");
    await pane.getByRole("textbox", { name: "플레이리스트 주소" }).fill(PL);
    await pane.getByRole("button", { name: "불러오기" }).click();
    const b = page.locator(BGM);
    await expect(b.getByTestId("bgm-widget")).toHaveAttribute("data-status", "error");
    await page.getByRole("button", { name: "서랍 닫기" }).click();
    await b.getByRole("button", { name: "재생" }).click();
    await expect(b.getByTestId("bgm-widget")).toHaveAttribute("data-status", "playing");
    await expect(b).toContainText("예시 곡 1");
  });

  test("설정 › 플레이리스트: 판 위 사진 · 판 도는 속도 · 곡 빼기 / 글자: 플리 이름", async ({ page }) => {
    await stubYouTube(page);
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, "브금", "레이아웃·크기");
    await page.getByRole("radio", { name: "턴테이블", exact: true }).click();
    await tabTo(page, "글자");
    await page.getByRole("textbox", { name: "플레이리스트 이름" }).fill("겨울 플리");
    await tabTo(page, "플레이리스트");
    const pane = page.getByTestId("bgm-content");
    await pane.getByRole("radio", { name: "기본 판" }).click();
    await expect(page.locator(BGM)).toContainText("겨울 플리");
    await pane.getByRole("radio", { name: "78 (빠르게)" }).click();
    await expect(page.locator(BGM).locator("[style*='--spd']")).toHaveAttribute("style", /--spd:\s*0\.77s/);
    // 턴테이블은 키가 커서 아래 위젯(디데이)에 가려요 — 목록은 원래 모양(앨범 카드)으로 돌려놓고 봐요
    await tabTo(page, "레이아웃·크기");
    await page.getByRole("radio", { name: "앨범 카드", exact: true }).click();
    await tabTo(page, "플레이리스트");
    await pane.getByRole("textbox", { name: "플레이리스트 주소" }).fill(PL);
    await pane.getByRole("button", { name: "불러오기" }).click();
    // 이 화면에서 이미 눌렀으니(처음 누른 뒤) 주소를 넣으면 바로 나와요
    await expect(page.locator(BGM).getByTestId("bgm-widget")).toHaveAttribute("data-status", "playing");
    await expect(pane.getByRole("button", { name: "빼기" })).toHaveCount(3);
    await pane.getByRole("button", { name: "빼기" }).nth(2).click();
    await expect(pane.getByRole("button", { name: "다시 넣기" })).toHaveCount(1);
    await page.locator(BGM).getByRole("button", { name: "곡 목록" }).click();
    await expect(page.locator(BGM).getByTestId("bgm-list").getByRole("listitem")).toHaveCount(2);
    await expect(page.locator(BGM).getByTestId("bgm-list")).toContainText("겨울 플리");
  });
});

test.describe("테마 위젯(PC)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  test("손님: 테마 위젯으로 내 화면에서만 · [대표 테마로 돌아가기]", async ({ page }) => {
    await page.goto("/");
    await pickTheme(page, /봄 나들이/);
    const w = page.getByTestId("theme-widget");
    await expect(w).toBeVisible();
    await expect(w.getByRole("button", { name: /봄 나들이 테마 · 지금 보는 중/ })).toHaveAttribute("aria-pressed", "true");
    await expect(w).toContainText("다른 테마를 구경하는 중이에요");
    await w.getByRole("button", { name: /밤 산책 테마/ }).click();
    await expect(page.getByTestId("toast")).toContainText("내 화면에서만 바뀌었어요");
    await expect(page.getByTestId("theme-widget")).toHaveCount(0); // 밤 산책 테마에는 테마 위젯이 없어요
    await pickTheme(page, /봄 나들이/);
    await page.getByTestId("theme-widget").getByRole("button", { name: "대표 테마로 돌아가기" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "t-paper");
  });

  test("주인: 설정 › 테마 — 새 테마 · 지우기는 묻고 알림 + 되돌리기 · 대표는 못 지움 / 위젯 모양 글자", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await setMain(page, "t-spring");
    await openDrawer(page);
    await openCfg(page, "테마", "테마");
    const pane = page.getByTestId("theme-manage");
    await expect(pane).toContainText("저장한 테마 · 3개");
    await pane.getByRole("button", { name: "이 테마 지우기 · 봄 나들이" }).click({ force: true }); // 흐린 단추(aria-disabled) — 눌러도 알림만
    await expect(page.getByTestId("toast")).toContainText("대표 테마는 못 지워요");
    await pane.getByRole("button", { name: "이 테마 지우기 · 밤 산책" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "지우기" }).click();
    await expect(pane).toContainText("저장한 테마 · 2개");
    await page.getByTestId("toast").getByRole("button", { name: "되돌리기" }).click();
    await expect(pane).toContainText("저장한 테마 · 3개");

    await tabTo(page, "위젯 모양");
    await page.getByRole("textbox", { name: "대표 표시 글자" }).fill("메인");
    await expect(page.getByTestId("theme-widget")).toContainText("메인");

    await tabTo(page, "테마");
    await page.getByTestId("theme-manage").getByRole("button", { name: "+ 지금 홈을 새 테마로" }).click();
    await expect(page.getByTestId("toast")).toContainText("지금 홈을 그대로 복사했어요");
    // 새 테마를 내 화면에서 열어 고쳐요(대표는 그대로)
    await expect(page.getByTestId("theme-widget").getByRole("button", { name: /봄 나들이 복사 테마 · 지금 보는 중/ })).toBeVisible();
    await expect(page.getByTestId("theme-widget").getByRole("button", { name: /^봄 나들이 테마 · 대표/ })).toBeVisible();
  });
});

test.describe("F18 ① 고친 것(확인 6장 · PC)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  test("투두: 폭을 늘리면 보이는 줄도 늘어 가로세로 비율이 그대로", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, "할 일", "레이아웃·크기");
    const t = page.locator(TODO).getByTestId("todo-widget");
    await setWidth(page, 260);
    await expect(t).toHaveAttribute("data-rows", "4");
    const h1 = await heightOf(t);
    await setWidth(page, 520);
    await expect(t).not.toHaveAttribute("data-rows", "4");
    const h2 = await heightOf(t);
    expect(h2 / h1).toBeGreaterThan(1.85);
    expect(h2 / h1).toBeLessThan(2.15);
  });

  test("테마 위젯: 폭을 늘리면 높이도 같이 · 설정 탭 글자가 단추 밖으로 안 나감", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await pickTheme(page, /봄 나들이/);
    await openDrawer(page);
    await openCfg(page, "테마", "레이아웃·크기");
    // 탭 다섯(레이아웃·크기 · 테마 · 위젯 모양 · 색 · 글자) — 글자가 칸 안에
    const over = await page
      .getByTestId("widget-drawer")
      .getByRole("tab")
      .evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).map((e) => e.textContent));
    expect(over).toEqual([]);
    for (const ly of ["미리보기 카드", "동그라미", "목록"]) {
      await page.getByTestId("widget-drawer").getByRole("radio", { name: ly, exact: true }).click();
      const w = page.getByTestId("theme-widget");
      await setWidth(page, 260);
      await expect.poll(async () => Math.round((await w.boundingBox())!.width)).toBeLessThan(262);
      const h1 = await heightOf(w);
      await setWidth(page, 390);
      await expect.poll(async () => Math.round((await w.boundingBox())!.width)).toBeGreaterThan(380);
      const h2 = await heightOf(w);
      expect(h2 / h1, ly).toBeGreaterThan(1.35);
      expect(h2 / h1, ly).toBeLessThan(1.65);
    }
  });

  test("테마 위젯: 미리보기 카드는 스크롤 막대 없이 ‹ › 단추로 넘겨요 · 같이 씀 줄은 위젯에 없음(확인 7장)", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await pickTheme(page, /봄 나들이/);
    await openDrawer(page);
    await openCfg(page, "테마", "레이아웃·크기");
    await page.getByTestId("widget-drawer").getByRole("radio", { name: "미리보기 카드", exact: true }).click();
    await setWidth(page, 260);
    const w = page.getByTestId("theme-widget");
    await expect(w).not.toContainText("모든 테마 같이 씀");
    const strip = w.getByTestId("theme-card-strip");
    expect(await strip.evaluate((e) => getComputedStyle(e).scrollbarWidth)).toBe("none");
    const next = w.getByRole("button", { name: "다음 테마 보기" });
    const prev = w.getByRole("button", { name: "앞 테마 보기" });
    // 지금 테마(봄 나들이 — 셋째)가 보이게 열려서 앞으로 갈 수 있어요
    await expect(prev).toBeVisible();
    await strip.evaluate((e) => (e.scrollLeft = 0));
    await expect(prev).toHaveCount(0);
    await next.click();
    await expect.poll(() => strip.evaluate((e) => e.scrollLeft)).toBeGreaterThan(50);
    await expect(prev).toBeVisible();
    // 설정 › 테마에 같이 쓰는 것 안내
    await tabTo(page, "테마");
    await expect(page.getByTestId("theme-manage")).toContainText("모든 테마가 같이 쓰는 것");
  });

  test("테마 위젯: 미리보기 카드 · 동그라미에 테마마다 사진 — 넣기 · 맞추기 · 빼기(묻기 → 되돌리기) / 손님에게도", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await pickTheme(page, /봄 나들이/);
    await openDrawer(page);
    await openCfg(page, "테마", "레이아웃·크기");
    await page.getByTestId("widget-drawer").getByRole("radio", { name: "미리보기 카드", exact: true }).click();
    await tabTo(page, "위젯 모양");
    const row = page.getByTestId("theme-pic-row").filter({ hasText: "봄 나들이" });
    await row.getByRole("button", { name: "사진 넣기" }).click();
    await uploadInPicker(page);
    const card = page.getByTestId("theme-widget").getByRole("button", { name: /^봄 나들이 테마/ });
    await expect(card.getByTestId("widget-pic")).toHaveAttribute("style", /background-image/);
    await row.getByRole("button", { name: "봄 나들이 테마 사진 보이는 부분 맞추기" }).click();
    await page.getByTestId("theme-pic-fit").getByRole("slider", { name: "확대" }).fill("200");
    await expect(card.getByTestId("widget-pic")).toHaveAttribute("style", /scale: 2/);
    // 동그라미에도
    await tabTo(page, "레이아웃·크기");
    await page.getByTestId("widget-drawer").getByRole("radio", { name: "동그라미", exact: true }).click();
    await expect(page.getByTestId("theme-widget").getByRole("button", { name: /^봄 나들이 테마/ }).getByTestId("widget-pic")).toHaveAttribute("style", /background-image/);
    // 손님에게도(직접 올린 사진)
    await closeDrawer(page);
    await become(page, "손님");
    await pickTheme(page, /봄 나들이/);
    await expect(page.getByTestId("theme-widget").getByRole("button", { name: /^봄 나들이 테마/ }).getByTestId("widget-pic")).toHaveAttribute("style", /background-image/);
    // 빼기 → 되돌리기 → 다시 빼기
    await become(page, "주인");
    await pickTheme(page, /봄 나들이/);
    await openDrawer(page);
    await openCfg(page, "테마", "위젯 모양");
    await row.getByRole("button", { name: "봄 나들이 테마 사진 빼기" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "빼기" }).click();
    await expect(row.getByRole("button", { name: "사진 넣기" })).toBeVisible();
    await page.getByTestId("toast").getByRole("button", { name: "되돌리기" }).click();
    await expect(row.getByRole("button", { name: "바꾸기", exact: true })).toBeVisible();
  });

  test("브금: 따로 올린 판 사진 — 동그란 미리보기 · 올리기 · 맞추기 · 빼기(묻기 → 되돌리기)", async ({ page }) => {
    await stubYouTube(page);
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, "브금", "레이아웃·크기");
    await page.getByRole("radio", { name: "턴테이블", exact: true }).click();
    await tabTo(page, "플레이리스트");
    const pane = page.getByTestId("bgm-content");
    await pane.getByRole("radio", { name: "따로 올린 사진" }).click();
    const disc = pane.getByTestId("bgm-disc");
    await expect(disc).toContainText("판 사진을 올리면 판 위에 보여요");
    await disc.getByRole("button", { name: "판 사진 올리기", exact: true }).click();
    await uploadInPicker(page);
    await expect(disc).toContainText("판 위에서 이 사진이 돌아요");
    const rec = page.locator(BGM).locator("i[style*='background-image']");
    await expect(rec).toHaveCount(1);
    await disc.getByRole("button", { name: "보이는 부분 맞추기" }).click();
    await page.getByTestId("bgm-disc-fit").getByRole("slider", { name: "확대" }).fill("150");
    await expect(rec).toHaveAttribute("style", /scale: 1\.5/);
    await disc.getByRole("button", { name: "판 사진 빼기" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "빼기" }).click();
    await expect(disc).toContainText("판 사진을 올리면 판 위에 보여요");
    await page.getByTestId("toast").getByRole("button", { name: "되돌리기" }).click();
    await expect(disc).toContainText("판 위에서 이 사진이 돌아요");
    // 판 사진 칸은 설정 창 안에 정돈돼 있어요(가로로 넘치지 않음)
    const box = await disc.boundingBox();
    const paneBox = await pane.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(paneBox!.x + paneBox!.width + 1);
    // 턴테이블은 아래 위젯을 가려요 — 원래 모양으로
    await tabTo(page, "레이아웃·크기");
    await page.getByRole("radio", { name: "앨범 카드", exact: true }).click();
  });

  test("편집 중에 테마 위젯으로 대표를 바꾸면 늘 같은 줄 — [원래대로] = 대표도 되돌려 하던 편집 · [계속 편집] = 저장하고 새 테마 서랍(확인 7장)", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await setMain(page, "t-spring");
    await openDrawer(page);
    await openCfg(page, "테마", "레이아웃·크기");
    await setWidth(page, 330); // 배치가 바뀜(저장 전)
    const tw = () => page.getByTestId("theme-widget");
    await tw().getByRole("button", { name: /^종이 테마/ }).click({ force: true });
    await expect(page.getByTestId("toast")).toContainText("손님에게도");
    const ask = page.getByTestId("drawer-ask");
    await expect(ask).toHaveAttribute("data-switch", "1");
    await expect(ask).toContainText("봄 나들이 배치를 바꿨어요");
    // 원래대로 → 봄 나들이가 다시 대표 · 하던 편집(바꾼 폭 그대로)
    await ask.getByRole("button", { name: "원래대로" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "t-spring");
    await expect(page.getByTestId("widget-drawer")).toBeVisible();
    await expect(tw().getByRole("button", { name: /^봄 나들이 테마 · 대표/ })).toBeVisible();
    await expect.poll(async () => Math.round((await tw().boundingBox())!.width)).toBeGreaterThan(320);
    // 다시 바꾸고 계속 편집 → 봄 나들이 배치는 저장 · 종이 서랍
    await tw().getByRole("button", { name: /^종이 테마/ }).click({ force: true });
    await page.getByTestId("drawer-ask").getByRole("button", { name: "계속 편집" }).click();
    await expect(page.getByTestId("toast")).toContainText("봄 나들이 배치를 저장했어요");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "t-paper");
    await expect(page.getByTestId("widget-drawer")).toBeVisible();
    await expect(page.getByTestId("widget-drawer")).toContainText("종이 테마의 서랍");
    // 바뀐 게 없어도 같은 줄 — 메뉴줄 [위젯 서랍]을 눌러도 그 줄 · [저장] = 편집 끝
    await pickTheme(page, /봄 나들이/);
    await expect(page.getByTestId("drawer-ask")).toContainText("종이를 편집하던 중에 테마가 바뀌었어요");
    await page.getByTestId("menubar").getByRole("button", { name: "위젯", exact: true }).click();
    await page.getByRole("menu").getByRole("menuitem", { name: "위젯 서랍" }).click();
    await expect(page.getByTestId("drawer-ask")).toBeVisible();
    await page.getByTestId("drawer-ask").getByRole("button", { name: "저장" }).click();
    await expect(page.getByTestId("drawer-ask")).toHaveCount(0);
    await expect(page.getByTestId("widget-drawer")).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "t-spring");
    // 저장된 봄 나들이 배치(폭 330)
    await expect.poll(async () => Math.round((await tw().boundingBox())!.width)).toBeGreaterThan(320);
  });

  test("바뀐 게 없이 테마 ▾로 바꿔도 같은 줄 · [계속 편집] → 새 테마 서랍", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await pickTheme(page, /봄 나들이/);
    const ask = page.getByTestId("drawer-ask");
    await expect(ask).toHaveAttribute("data-switch", "1");
    await ask.getByRole("button", { name: "계속 편집" }).click();
    await expect(page.getByTestId("widget-drawer")).toContainText("봄 나들이 테마의 서랍");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "t-spring");
  });
});

test.describe("F18 ① 위젯(폰)", () => {
  test.beforeEach(({}, info) => mobileOnly(info));

  test("모바일 홈 · 위젯 탭: 가로 넘침 없음 · 누르는 자리 44px", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("bgm-widget").first()).toBeVisible();
    expect(await horizontalOverflow(page)).toBe(0);
    expect(await smallTargets(page)).toEqual([]);
    await page.goto("/?tab=widgets");
    const todoRow = page.getByRole("button", { name: /할 일/ }).first();
    if (await todoRow.isVisible()) await todoRow.click();
    expect(await horizontalOverflow(page)).toBe(0);
  });
});
