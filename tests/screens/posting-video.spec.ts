import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";

/**
 * 포스팅 본문의 영상 파일(확정 2026-12-03 — 포스팅형에만).
 * PC는 도구 줄의 [영상 파일] · 폰은 [더보기] 안. 올리면 알림(찍은 곳 정보) · 글 보기에서 controls로 틀어요.
 * 프로필 소개 글 편집기에는 영상 단추가 없어요.
 */

const CLIP = path.join(__dirname, "fixtures", "clip-2s.webm");
const LONG = path.join(__dirname, "fixtures", "clip-65s.webm");

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

async function openSettings(page: Page) {
  if ((await page.viewportSize())!.width < 641) await page.getByRole("button", { name: "다음" }).click();
  else await page.getByTestId("settings-toggle").click();
}

test("포스팅 글쓰기: 영상 파일 넣기(1분 넘으면 거절) → 올리면 글 보기에서 틀기", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto("/b/b-diary/write");
  await become(page, "멤버");
  await expect(page.getByTestId("post-writer")).toBeVisible();
  await page.getByPlaceholder("제목").fill("영상 일기");
  await page.getByTestId("rich-editor").click();
  await page.keyboard.type("바다 영상");
  if (mobile) {
    await page.getByRole("button", { name: "더보기" }).click();
  }
  const tool = page.getByRole("button", { name: "mp4 · webm 영상 올리기" });
  await expect(tool).toBeVisible();
  // 1분 넘는 영상
  await page.getByTestId("editor-video-input").setInputFiles(LONG);
  await expect(page.getByTestId("toast")).toContainText("영상은 1분까지 올릴 수 있어요");
  // 짧은 영상
  await page.getByTestId("editor-video-input").setInputFiles(CLIP);
  await expect(page.getByTestId("toast")).toContainText("영상에는 찍은 곳 정보가 남을 수 있어요");
  await expect(page.getByTestId("editor-video")).toHaveCount(1);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(await unnamedControls(page)).toEqual([]);
  if (mobile) {
    expect(await smallTargets(page)).toEqual([]);
    await openSettings(page);
  }
  await page.getByRole("button", { name: "올리기", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "영상 일기" })).toBeVisible();
  const vid = page.getByTestId("post-body").getByTestId("rich-video").locator("video");
  await expect(vid).toHaveCount(1);
  await expect(vid).toHaveAttribute("controls", "");
  expect(await vid.evaluate((v: HTMLVideoElement) => v.autoplay)).toBe(false);
  expect(errors).toEqual([]);
});

test("프로필 소개 글 편집기에는 영상 단추가 없어요(포스팅형에만)", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "PC에서 한 번");
  await page.goto("/b/b-card/write");
  await become(page, "멤버");
  await expect(page.getByTestId("rich-editor").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "mp4 · webm 영상 올리기" })).toHaveCount(0);
  await expect(page.getByTestId("editor-video-input")).toHaveCount(0);
});
