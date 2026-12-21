import { expect, test, type Page } from "@playwright/test";
import { become } from "./helpers";

/**
 * 화면에 맞추는 페어틀(풀스크린형 · 메신저 대화형)은 아래로 쓸데없는 스크롤이 없어요(고침 2026-12-11).
 * 폰: 홈 틀의 높이에서 아래 탭 자리를 빼요(components/shell/shell.module.css) · PC 메신저: 상자 높이를 화면에 맞춰요.
 * 글이 많은 페어틀(기본형 · 스트리밍풍 · 스토어 · RPG)은 글만큼 내려가는 게 맞아서 여기서 안 봐요.
 */

async function newPair(page: Page, label: string) {
  await page.goto("/b/b-pair");
  await become(page, "멤버");
  await page.getByRole("button", { name: "새 페어" }).first().click();
  const dlg = page.getByRole("dialog", { name: "새 페어 만들기" });
  await dlg.getByRole("textbox", { name: "페어 이름" }).fill(`맞춤 ${label}`);
  await dlg.getByRole("button", { name: label }).click();
  await dlg.getByRole("button", { name: "만들고 채우러 가기" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  return page.url().replace(/\/edit$/, "");
}

const overflow = (page: Page) => page.evaluate(() => document.scrollingElement!.scrollHeight - window.innerHeight);

for (const label of ["풀스크린형", "메신저 대화형"]) {
  test(`${label}: 보기 화면에 아래로 쓸데없는 스크롤이 없어요`, async ({ page }, info) => {
    const view = await newPair(page, label);
    await page.goto(view);
    await expect(page.getByTestId("pair-place")).toBeVisible();
    await page.waitForTimeout(500);
    expect(await overflow(page), "보기").toBeLessThanOrEqual(1);
    if (info.project.name === "mobile") {
      await page.goto(`${view}?edit=1`);
      await expect(page.getByTestId("pair-place")).toBeVisible();
      await page.waitForTimeout(500);
      expect(await overflow(page), "페어틀 편집").toBeLessThanOrEqual(1);
    }
  });
}
