import sharp from "sharp";
import { expect, test, type Browser } from "@playwright/test";
import { solidPng } from "../screens/png";

/**
 * 여백 없이 세로로 이어 보는 사진(웹툰 · 2026-12-16) — 진짜 서버에서만 볼 수 있는 것: 아주 긴 그림의 보기용 사본이 흐리지 않나.
 * 예전 규칙(긴 변 2048)으로 만든 좁은 사본은 브라우저가 사본(view)을 받을 때 좁은 그림을 돌려줘서 흉내 내요(원본은 저장소 것 그대로).
 */
async function owner(browser: Browser) {
  const page = await (await browser.newContext({ locale: "ko-KR", timezoneId: "Asia/Seoul", viewport: { width: 1440, height: 900 } })).newPage();
  const bad: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !/status of (401|403|404|409)/.test(m.text())) bad.push(m.text());
  });
  page.on("pageerror", (e) => bad.push(String(e)));
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill("pinecone");
  await page.getByLabel("비밀번호", { exact: true }).fill("practice1234");
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByTestId("toast")).toContainText("로그인했어요");
  return { page, bad };
}

test("긴 만화: 새로 올린 것은 사본 그대로 또렷하고 · 예전의 좁은 사본은 원본으로 바꿔 보여요(그때만 한 번 더 부름)", async ({ browser }) => {
  const { page, bad } = await owner(browser);
  await page.goto("/b/b-diary/write");
  await page.getByPlaceholder("제목").fill("긴 만화 한 편");
  await page.getByTestId("rich-editor").click();
  await page.getByRole("button", { name: "사진 넣기" }).click();
  await page.getByTestId("picker-file").setInputFiles([1, 2].map((i) => ({ name: `cut${i}.png`, mimeType: "image/png", buffer: solidPng(800, 6000, [30 * i, 60, 120]) })));
  const picker = page.locator('[data-testid="image-picker"][open]');
  await picker.getByRole("radio", { name: /여백 없이 세로로/ }).click();
  await picker.getByRole("button", { name: "2장 넣기" }).click();
  await page.getByRole("button", { name: "올리기", exact: true }).last().click();
  const pics = page.getByTestId("post-body").getByTestId("photo-strip").locator("img");
  await expect(pics).toHaveCount(2);
  const widths = () => pics.evaluateAll((els) => els.map((e) => (e as HTMLImageElement).naturalWidth));
  const asked: string[] = [];
  page.on("request", (r) => {
    if ((r.postData() ?? "").includes("file_original") || r.url().includes("file_original")) asked.push(r.url());
  });
  await page.reload();
  await pics.last().scrollIntoViewIfNeeded();
  await expect.poll(widths).toEqual([800, 800]);
  expect(asked).toEqual([]);

  // 예전 규칙의 사본(800×6000 → 273×2048)
  const old = await sharp(solidPng(800, 6000, [30, 60, 120])).resize({ width: 2048, height: 2048, fit: "inside" }).webp().toBuffer();
  const again = await owner(browser);
  let narrow = 0;
  await again.page.route(/\/view\.webp/, (r) => {
    narrow++;
    return r.fulfill({ contentType: "image/webp", body: old });
  });
  await again.page.goto(page.url());
  const oldPics = again.page.getByTestId("post-body").getByTestId("photo-strip").locator("img");
  await expect(oldPics).toHaveCount(2);
  await oldPics.last().scrollIntoViewIfNeeded();
  await expect.poll(() => oldPics.evaluateAll((els) => els.map((e) => (e as HTMLImageElement).naturalWidth))).toEqual([800, 800]);
  expect(narrow).toBeGreaterThanOrEqual(2);
  expect([...bad, ...again.bad]).toEqual([]);
});
