import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";
import { stubYouTube, ytLog } from "./ytStub";

/**
 * F20 ② 고침 3(2026-12-07 저녁):
 * - 메모: 웹의 쓰는 칸이 끝없이 늘지 않고 칸 안에서 굴러요
 * - 페어 · 프로필: 화면 효과가 페어틀 · 카드 판 앞에 그려져 보여요(전에는 테마가 "뒤"면 판에 가렸음)
 * - 브금: "섞어서(아무 곡부터)"면 처음 곡이 1번이 아니고 섞기가 걸려요 · 같은 곡이 바로 다음 칸에 또 있으면 한 번만
 * - 대사 이미지: 서랍을 연 동안 끌어 옮기고 모서리로 크기
 * - 페어 편집: 페어틀에서도 공개 범위 · 화면 효과 · 자료로 보기(기본형)에서 그 페어틀로 돌아가기 · 숨은 칸 "모든 칸" 탭 안내 ·
 *   영수증 카드의 커뮤 이름 칸
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC");
const at = (id: string) => `/b/b-pair/${encodeURIComponent(id)}`;
const STREAM = at("p-pair-acorn");

async function patchDb(page: Page, fn: string) {
  await page.goto("/");
  await page.waitForFunction(() => Object.keys(localStorage).some((x) => x.endsWith("v2.fake.db")));
  await page.evaluate((src) => {
    const k = Object.keys(localStorage).find((x) => x.endsWith("v2.fake.db"))!;
    const d = JSON.parse(localStorage.getItem(k)!);
    new Function("d", src)(d);
    localStorage.setItem(k, JSON.stringify(d));
  }, fn);
}

test("메모(웹): 길게 써도 쓰는 칸은 어느 높이에서 멈추고 칸 안에서 굴러요", async ({ page }, info) => {
  pcOnly(info);
  await page.goto("/b/b-memo/p-memo-walk");
  await become(page, "멤버");
  const compose = page.getByTestId("memo-compose");
  await expect(compose).toBeVisible();
  await compose.getByRole("textbox").click();
  await page.keyboard.type("보면서 쓰고 싶은 긴 글 ".repeat(120));
  const box = compose.getByRole("textbox");
  const m = await box.evaluate((el) => ({ h: el.clientHeight, sh: el.scrollHeight, oy: getComputedStyle(el).overflowY }));
  expect(m.oy).toBe("auto");
  expect(m.h).toBeLessThanOrEqual(362);
  expect(m.sh).toBeGreaterThan(m.h);
});

test("페어: 테마 효과가 '뒤'여도 페어틀 앞에 보이고 · 편집 줄에서 화면 효과 · 공개 범위를 바로 바꿔요", async ({ page }, info) => {
  pcOnly(info);
  await patchDb(page, `d.home_public.main_theme = "t-spring";`);
  await page.goto(STREAM);
  await become(page, "공동 작성자");
  await expect(page.getByTestId("frame-stream")).toBeVisible();
  const fx = page.getByTestId("screen-fx");
  await expect(fx).toHaveAttribute("data-layer", "front");
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  const bar = page.getByTestId("pair-frame-bar");
  // 화면 효과
  await bar.getByTestId("pair-fx-open").click();
  const dlg = page.getByTestId("fx-field");
  await dlg.locator("select").first().selectOption("custom");
  await dlg.getByLabel("입자 효과").selectOption("heart");
  await page.keyboard.press("Escape");
  await expect(fx).toHaveAttribute("data-p", "heart");
  // 공개 범위
  await bar.getByTestId("pair-vis-open").click();
  await page.getByTestId("pair-vis-dialog").getByTestId("pair-vis").selectOption("member");
  await expect(bar.getByTestId("pair-vis-open")).toContainText("멤버");
  await page.getByTestId("pair-vis-dialog").getByRole("button", { name: "닫기" }).last().click();
  await bar.getByRole("button", { name: "완료" }).click();
  await page.reload();
  await expect(page.getByTestId("screen-fx")).toHaveAttribute("data-p", "heart");
});

test("프로필: 테마 효과가 '뒤'여도 카드 앞에 보여요", async ({ page }, info) => {
  pcOnly(info);
  await patchDb(page, `d.home_public.main_theme = "t-spring";`);
  await page.goto(`/b/b-card/${encodeURIComponent("p-카드-all")}`);
  await expect(page.getByTestId("card-view")).toBeVisible();
  await expect(page.getByTestId("screen-fx")).toHaveAttribute("data-layer", "front");
});

test("자료로 보기(기본형)에서 그 페어틀로 돌아가고 · 편집 중이면 편집 중 그대로", async ({ page }, info) => {
  pcOnly(info);
  await page.goto(`${STREAM}?as=full`);
  await become(page, "공동 작성자");
  await expect(page.getByTestId("frame-full")).toBeVisible();
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  await page.getByTestId("pair-to-frame").click();
  await expect(page.getByTestId("frame-stream")).toBeVisible();
  await expect(page.getByTestId("pair-frame-bar")).toBeVisible();
  // 숨은 칸으로 바로 와도 "모든 칸" 안내 · 그 페어틀 화면으로 가는 단추
  await page.goto(`${STREAM}/edit`);
  await expect(page.getByRole("tab", { name: "모든 칸" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("pair-all-hint")).toContainText("스트리밍");
  await page.getByTestId("pair-to-frame-screen").click();
  await expect(page.getByTestId("frame-stream")).toBeVisible();
  await expect(page.getByTestId("pair-frame-bar")).toBeVisible();
});

test("목록 카드(영수증): 고치는 동안 커뮤 이름 칸이 보여요", async ({ page }, info) => {
  pcOnly(info);
  await page.goto(`${STREAM}/edit?tab=card`);
  await become(page, "공동 작성자");
  await expect(page.getByTestId("card-tab")).toBeVisible();
  await expect(page.getByTestId("card-tab").getByRole("textbox", { name: "[커뮤 이름]" })).toBeVisible();
});

test("대사 이미지: 서랍을 연 동안 끌어 옮기고 모서리로 키워요", async ({ page }, info) => {
  pcOnly(info);
  await page.goto("/");
  await become(page, "주인");
  await page.getByTestId("menubar").getByRole("button", { name: "위젯", exact: true }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "위젯 서랍" }).click();
  await expect(page.getByTestId("widget-drawer")).toBeVisible();
  // 서랍을 접어 가려진 대사 이미지를 보이게(편집은 계속)
  await page.getByRole("button", { name: "서랍 접기 (편집은 계속)" }).click();
  const q = page.locator('[data-kind="quote"]').first();
  await expect(q).toBeVisible();
  const b0 = (await q.boundingBox())!;
  const pic = (await page.getByTestId("quote-pic").first().boundingBox())!;
  await page.mouse.move(pic.x + pic.width / 2, pic.y + pic.height / 2);
  await page.mouse.down();
  await page.mouse.move(pic.x + pic.width / 2 - 60, pic.y + pic.height / 2 - 40, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await q.boundingBox())!.x)).toBeLessThan(Math.round(b0.x) - 40);
  await expect(page.getByTestId("quote-bubble")).toHaveCount(0); // 끈 것은 누른 게 아니에요
  const r = (await q.getByTestId("widget-resize").boundingBox())!;
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down();
  await page.mouse.move(r.x + 60, r.y + 60, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await q.boundingBox())!.width).toBeGreaterThan(b0.width + 40);
});

test.describe("브금(시험 대역)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  test("섞어서(아무 곡부터): 처음 곡이 1번이 아니고 섞기가 걸려요", async ({ page }) => {
    await stubYouTube(page);
    await page.addInitScript(() => {
      Math.random = () => 0.99;
    });
    await patchDb(page, `const t = d.themes.find((x) => x.id === d.home_public.main_theme); t.bgm.url = "https://www.youtube.com/playlist?list=PLshuffle0001"; t.bgm.start = "rand";`);
    await page.reload();
    await page.getByTestId("menubar").getByRole("button", { name: /^소리 ·/ }).click();
    await page.getByRole("menuitem", { name: /브금 틀기/ }).click();
    await expect.poll(async () => (await ytLog(page)).calls.join(" ")).toMatch(/cuePlaylist:PLshuffle0001:2|playAt:2/);
    await expect.poll(async () => (await ytLog(page)).calls).toContain("shuffle:true");
  });

  test("같은 곡이 바로 다음 칸에 또 있으면 한 번만 틀고 · 목록에도 한 번만", async ({ page }) => {
    await stubYouTube(page);
    await page.addInitScript(() => {
      (window as unknown as { __ytList: string[] }).__ytList = ["stubvideo01", "stubvideo01", "stubvideo02"];
    });
    await patchDb(page, `const t = d.themes.find((x) => x.id === d.home_public.main_theme); t.bgm.url = "https://www.youtube.com/playlist?list=PLdouble0001"; t.bgm.start = "first";`);
    await page.reload();
    await page.getByTestId("menubar").getByRole("button", { name: /^소리 ·/ }).click();
    await page.getByRole("menuitem", { name: /브금 틀기/ }).click();
    await expect.poll(async () => (await ytLog(page)).calls).toContain("play");
    // 첫 곡이 끝나 유튜브가 다음 칸(같은 곡)으로 넘김 → 한 번 더 틀지 않고 다음 곡으로
    await page.evaluate(() => (window as unknown as { __yt: { player: { nextVideo(): void } } }).__yt.player.nextVideo());
    await expect.poll(() => page.evaluate(() => (window as unknown as { __yt: { player: { idx: number } } }).__yt.player.idx)).toBe(2);
  });
});

test("폰: 페어 편집 설정 창 · 공개 범위 칸 · 44px · 넘침 없음", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "폰");
  await page.goto(STREAM);
  await become(page, "공동 작성자");
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  await page.getByRole("button", { name: "편집 설정" }).click();
  await expect(page.getByTestId("pair-settings").getByTestId("pair-vis")).toBeVisible();
  expect(await horizontalOverflow(page)).toBe(0);
  expect(await unnamedControls(page)).toEqual([]);
  expect(await smallTargets(page)).toEqual([]);
});
