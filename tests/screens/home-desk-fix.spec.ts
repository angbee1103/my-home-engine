import { expect, test, type Page } from "@playwright/test";
import { become } from "./helpers";

/**
 * F20 ② 고침 2(2026-12-07):
 * - 위젯을 아래로 끌어도 홈에 스크롤 · 바탕이 안 채워진 흰 줄이 생기지 않아요(홈 = 화면 높이 한 판)
 * - 위젯 메뉴의 "원래 배치로"가 한 글자씩 세로로 접히지 않아요
 * - 꾸밈 창은 모서리로 크기를 바꾸면 안의 글자 · 그림이 비율대로 같이 커져요
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC");

async function home(page: Page, who = "손님") {
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  if (who !== "손님") await become(page, who);
  await expect(page.getByTestId("widget-desk")).toBeVisible();
}

async function dragBy(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 4 });
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 });
  await page.mouse.up();
}

test("위젯을 화면 아래 밖으로 끌어도 스크롤이 안 생기고 · 위젯은 화면 안에 남아요", async ({ page }, info) => {
  pcOnly(info);
  await home(page);
  const win = page.getByTestId("widget-desk").locator("section[data-widget-id]").first();
  const bar = win.locator('div[tabindex="0"]').first();
  const b = (await bar.boundingBox())!;
  await dragBy(page, { x: b.x + 30, y: b.y + 8 }, 0, 3000);
  const vh = page.viewportSize()!.height;
  expect(await page.evaluate(() => document.scrollingElement!.scrollHeight)).toBeLessThanOrEqual(vh);
  const after = (await win.boundingBox())!;
  expect(after.y + Math.min(after.height, vh)).toBeLessThanOrEqual(vh + 1);
  // 바탕이 화면 끝까지 채워져 있어요(홈 판 = 화면 높이)
  const homeBox = (await page.getByTestId("home").boundingBox())!;
  expect(Math.round(homeBox.y + homeBox.height)).toBe(vh);
});

test("위젯 메뉴: 원래 배치로가 한 줄로 보여요", async ({ page }, info) => {
  pcOnly(info);
  await home(page);
  const win = page.getByTestId("widget-desk").locator("section[data-widget-id]").first();
  const b = (await win.locator('div[tabindex="0"]').first().boundingBox())!;
  await dragBy(page, { x: b.x + 30, y: b.y + 8 }, 40, 40);
  await page.getByRole("button", { name: /^위젯/ }).first().click();
  const item = page.getByRole("menuitem", { name: /원래 배치로/ });
  await expect(item).toBeVisible();
  const label = item.locator("span").first();
  const lh = await label.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight) || 20);
  expect((await label.boundingBox())!.height).toBeLessThan(lh * 1.6);
});

test("꾸밈 창: 모서리를 끌어 키우면 글자도 같이 커져요", async ({ page }, info) => {
  pcOnly(info);
  await home(page);
  const win = page.locator('[data-kind="popup"]').first();
  await expect(win).toBeVisible();
  const title = win.getByTestId("popup-win").locator("span").first();
  const h0 = (await title.boundingBox())!.height;
  const w0 = (await win.boundingBox())!.width;
  const r = (await win.getByTestId("widget-resize").boundingBox())!;
  await dragBy(page, { x: r.x + r.width / 2, y: r.y + r.height / 2 }, 120, 0);
  const w1 = (await win.boundingBox())!.width;
  const h1 = (await title.boundingBox())!.height;
  expect(w1).toBeGreaterThan(w0 + 80);
  expect(h1 / h0).toBeGreaterThan(1.25);
});
