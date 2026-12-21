import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";

/**
 * F12 ② 고침(2026-12-03):
 * 스토어 미디어 · RPG 그림 · 메신저 사진 · 동영상은 이 틀에 넣은 것만(0장이면 빈칸) · RPG 막대 색은 줄마다 ·
 * 메신저 바깥 배경(PC) · 메신저 영상 올리기(mp4 · webm · 30MB · 1분) · 캐릭터 빼기 뒤 [되돌리기] ·
 * [되돌리기]의 기준 = 마지막 [완료] · 틀이 화면보다 짧아도 아래 흰 띠 없음.
 */

const PINE = "/b/b-pair/p-pair-pine";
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

async function sweep(page: Page, mobile: boolean, what: string) {
  expect(await horizontalOverflow(page), `${what} · 가로 넘침`).toBeLessThanOrEqual(0);
  expect(await unnamedControls(page), `${what} · 이름 없는 버튼`).toEqual([]);
  if (mobile) expect(await smallTargets(page), `${what} · 44px 미만`).toEqual([]);
}

async function settle(page: Page) {
  await page.waitForTimeout(400);
  await expect(page.getByText("저장 중…")).toHaveCount(0);
}

async function ownerFrame(page: Page, mobile: boolean, name: string) {
  await page.goto(PINE);
  await become(page, "주인");
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  if (mobile) {
    await page.getByRole("button", { name: "편집 설정" }).click();
    await page.getByTestId("pair-settings").getByRole("button", { name: "페어틀 테마 바꾸기" }).click();
  } else {
    await page.getByTestId("pair-frame-bar").getByRole("button", { name: "테마" }).click();
  }
  await page.getByRole("dialog", { name: "페어틀 테마 바꾸기" }).getByRole("button", { name }).click();
  await settle(page);
}

test("스토어 미디어: 이 틀에 넣은 그림만(메인 · 전신 · 흉상 연동 없음) · 다 빼면 빈 큰 칸", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await ownerFrame(page, mobile, "게임 스토어풍");
  const thumbs = page.getByRole("button", { name: /^미디어 그림 \d+ 보기$/ });
  await expect(thumbs).toHaveCount(1);
  await expect(page.getByRole("button", { name: /(메인 페어 그림|전신|흉상) 보기$/ })).toHaveCount(0);
  await page.getByRole("button", { name: "미디어 그림 1 빼기" }).click();
  await settle(page);
  await expect(page.getByTestId("frame-store-stage").getByRole("button", { name: "+ 미디어 그림 넣기 (16:9)" })).toBeVisible();
  await page.getByRole("button", { name: "완료" }).click();
  await page.reload();
  const stage = page.getByTestId("frame-store-stage");
  await expect(stage).toBeVisible();
  await expect(stage.getByRole("button")).toHaveCount(0);
  await expect(stage.locator("img")).toHaveCount(0);
  await expect(thumbs).toHaveCount(0);
  await sweep(page, mobile, "스토어 빈 미디어");
  expect(errors).toEqual([]);
});

test("RPG: 막대 색은 줄마다 직접 · 그림 탭은 넣은 그림만(0장이면 빈칸) · 캐릭터 빼기 뒤 [되돌리기]", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await ownerFrame(page, mobile, "RPG 정보창");
  // 막대 색
  await page.getByLabel("HEIGHT 막대 색").fill("#00ff00");
  await settle(page);
  // 그림 탭 — 넣은 그림 하나(흉상 · 전신 · 추가 그림은 안 나와요) → 빼면 빈칸
  await page.getByRole("button", { name: "그림", exact: true }).click();
  const art = page.getByTestId("frame-rpg-art");
  await expect(art.getByRole("button", { name: /흉상|전신/ })).toHaveCount(0);
  await page.getByRole("button", { name: "그림 1 빼기" }).click();
  await settle(page);
  await expect(art.getByRole("button", { name: "+ 그림 추가" })).toBeVisible();
  // 캐릭터를 더했다가 빼고 [되돌리기]
  await page.getByRole("button", { name: "+ 캐릭터 추가" }).click();
  await settle(page);
  const picks = page.getByRole("button", { name: /정보 보기$/ });
  await expect(picks).toHaveCount(3);
  await page.getByRole("button", { name: "[캐릭터 C] 빼기" }).click();
  await settle(page);
  await expect(picks).toHaveCount(2);
  await expect(page.getByTestId("toast")).toContainText("뺐어요");
  await page.getByTestId("toast").getByRole("button", { name: "되돌리기" }).click();
  await settle(page);
  await expect(picks).toHaveCount(3);
  await page.getByRole("button", { name: "[캐릭터 C] 빼기" }).click();
  await settle(page);
  await page.getByRole("button", { name: "완료" }).click();
  await page.emulateMedia({ reducedMotion: "reduce" }); // 창이 열리는 움직임이 끝난 크기로 재요
  await page.reload();
  await expect(page.getByTestId("frame-rpg-stat").first().locator("i")).toHaveCSS("background-color", "rgb(0, 255, 0)");
  await page.getByRole("button", { name: "그림", exact: true }).click();
  await expect(page.getByTestId("frame-rpg-art")).toBeVisible();
  await expect(page.getByTestId("frame-rpg-art").locator("img, button")).toHaveCount(0);
  await sweep(page, mobile, "RPG 그림 빈칸");
  expect(errors).toEqual([]);
});

test("메신저: 사진 · 동영상은 넣은 것만 · 영상 올리기(1분 넘으면 거절) · 누르면 틀기 · 바깥 배경 단색(PC)", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(PINE);
  await become(page, "주인");
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  if (mobile) await page.getByRole("button", { name: "대화방 정보" }).click();
  const pics = page.getByTestId("frame-chat-pics");
  // 넣은 그림(전신 · 흉상 · 추가 그림)은 안 나와요 — 이 틀에 넣은 사진 하나만
  await expect(pics.getByRole("button", { name: /전신|흉상/ })).toHaveCount(0);
  await expect(page.getByText(/영상에는 찍은 곳 정보가 남을 수 있어요/)).toBeVisible();
  // 1분 넘는 영상은 올리기 전에 거절
  await page.getByTestId("frame-chat-video-input").setInputFiles(LONG);
  await expect(page.getByRole("alert").filter({ hasText: "영상은 1분까지 올릴 수 있어요" })).toBeVisible();
  // 영상이 아닌 파일
  await page.getByTestId("frame-chat-video-input").setInputFiles({ name: "가짜.mp4", mimeType: "video/mp4", buffer: Buffer.from("not a video at all") });
  await expect(page.getByRole("alert").filter({ hasText: "mp4 · webm 영상만" })).toBeVisible();
  // 짧은 영상은 올라가요
  await page.getByTestId("frame-chat-video-input").setInputFiles(CLIP);
  await expect(page.getByTestId("frame-chat-video")).toHaveCount(1);
  await settle(page);
  if (!mobile) {
    const deco = page.getByTestId("frame-chat-deco");
    const hex = deco.getByRole("textbox", { name: "바깥 배경 색 색 코드" });
    await hex.fill("#223344");
    await hex.blur();
    await settle(page);
  } else {
    await page.keyboard.press("Escape");
  }
  await page.getByRole("button", { name: "완료" }).click();
  await page.reload();
  if (!mobile) await expect(page.getByTestId("frame-chat")).toHaveCSS("background-color", "rgb(34, 51, 68)");
  if (mobile) await page.getByRole("button", { name: "대화방 정보" }).click();
  await page.getByRole("button", { name: /^동영상 \d+ 틀기$/ }).click();
  const view = page.getByTestId("frame-chat-video-view");
  await expect(view).toBeVisible();
  await expect(view.locator("video")).toHaveAttribute("controls", "");
  await page.keyboard.press("Escape");
  await sweep(page, mobile, "메신저 영상");
  expect(errors).toEqual([]);
});

test("[되돌리기]의 기준은 마지막 [완료] — 처음 쓴 글이 아니라", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.goto(PINE);
  await become(page, "주인");
  const notice = () => page.getByRole("textbox", { name: "공지" });
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  await notice().fill("첫 번째로 완료한 공지");
  await notice().blur();
  await settle(page);
  await page.getByRole("button", { name: "완료" }).click();
  await expect(page.getByText("첫 번째로 완료한 공지")).toBeVisible();
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  await notice().fill("두 번째로 고친 공지");
  await notice().blur();
  await settle(page);
  if (mobile) {
    await page.getByRole("button", { name: "편집 설정" }).click();
    await page.getByTestId("pair-settings").getByRole("button", { name: "되돌리기" }).click();
  } else {
    await page.getByTestId("pair-frame-bar").getByRole("button", { name: "되돌리기" }).click();
  }
  await page.getByRole("alertdialog", { name: "편집 전으로 되돌릴까요?" }).getByRole("button", { name: "되돌리기" }).click();
  await expect(page.getByTestId("toast")).toContainText("편집 전으로 되돌렸어요");
  await expect(notice()).toHaveValue("첫 번째로 완료한 공지");
  await page.getByRole("button", { name: "완료" }).click();
  await page.reload();
  await expect(page.getByText("첫 번째로 완료한 공지")).toBeVisible();
  await expect(page.getByText("같은 정류장에서 만난 둘의 대화방")).toHaveCount(0);
});

test("틀이 화면보다 짧아도 아래에 흰 띠가 없어요(PC 1440×1300)", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "PC 큰 화면에서");
  await page.setViewportSize({ width: 1440, height: 1300 });
  await page.goto(PINE);
  const root = page.getByTestId("frame-chat");
  await expect(root).toBeVisible();
  const box = await root.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y + box!.height).toBeGreaterThanOrEqual(1300 - 1);
});
