import { expect, test } from "@playwright/test";

/**
 * 화면 효과 "진짜 눈"에 넣은 영상(2026-12-28) — 이름에 .mp4 · .webm이 없어도(폰에서 고른 영상) 영상으로 틀어지고,
 * 어두운 테마에서 영상의 검은 바탕이 홈을 덮지 않아요. 영상은 이 시험이 만든 아주 작은 것(눈 점 몇 개)이에요.
 */
const SNOW =
  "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";

test("화면 효과: 이름에 확장자가 없는 영상도 영상으로 나오고 · 어두운 테마를 덮지 않아요", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill("pinecone");
  await page.getByLabel("비밀번호", { exact: true }).fill("practice1234");
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByTestId("toast")).toContainText("로그인했어요");
  await page.goto("/admin/fx");
  await page.getByTestId("fx-theme").getByRole("button", { name: "밤 산책" }).click();
  await page.getByRole("button", { name: /^진짜 눈/ }).click();
  await page.locator('input[type="file"][accept*="video"]').setInputFiles({ name: "IMG_0012", mimeType: "video/webm", buffer: Buffer.from(SNOW, "base64") });
  await expect(page.getByTestId("fx-stage").getByTestId("screen-ovl").locator("video")).toHaveCount(1);
  await page.waitForTimeout(1200); // 고친 것이 저장될 때까지(잠깐 뒤에 저장돼요)

  // 밝은 테마도 같아요 — 뒤집거나 흐리게 깔지 않고 검은 곳은 투명 · 흰 곳만 하얗게(확정 2026-12-28)
  await page.getByTestId("fx-theme").getByRole("button", { name: "종이" }).click();
  await page.getByRole("button", { name: /^진짜 눈/ }).click();
  await page.locator('input[type="file"][accept*="video"]').setInputFiles({ name: "IMG_0013", mimeType: "video/webm", buffer: Buffer.from(SNOW, "base64") });
  const light = page.getByTestId("fx-stage").getByTestId("screen-ovl");
  await expect(light.locator("video")).toHaveCount(1);
  expect(await light.evaluate((el) => [getComputedStyle(el).filter, getComputedStyle(el).opacity])).toEqual(["none", "1"]);
  expect(await page.getByTestId("fx-stage").getByTestId("screen-fx").evaluate((el) => getComputedStyle(el).mixBlendMode)).toBe("screen");
  await page.waitForTimeout(1200);

  await page.goto("/");
  await page.getByTestId("menubar").getByRole("button", { name: "테마", exact: true }).click();
  await page.getByRole("menuitemradio", { name: /밤 산책/ }).click();
  const fx = page.getByTestId("home").getByTestId("screen-fx");
  const v = fx.getByTestId("screen-ovl").locator("video");
  await expect.poll(() => v.evaluate((el: HTMLVideoElement) => !el.paused && el.readyState >= 2 && !el.error)).toBe(true);
  expect(await fx.evaluate((el) => getComputedStyle(el).mixBlendMode)).toBe("screen");

  // 글 화면: 층이 묶여 있으면 뒤의 바탕색을 못 만나 글 칸 바깥이 까매져요
  await page.goto("/b/b-diary/p-diary-extra-9");
  await expect(page.getByTestId("screen-ovl").locator("video")).toHaveCount(1);
  expect(await page.getByTestId("post-view").evaluate((el) => getComputedStyle(el).isolation)).toBe("auto");
});
