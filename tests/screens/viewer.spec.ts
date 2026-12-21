import { expect, test, type Page } from "@playwright/test";
import { horizontalOverflow, smallTargets } from "./helpers";

/**
 * F1 — 보는 사람 바꾸기 도구와 가짜 문이 화면에서 맞게 도는지.
 * 사람을 바꾸면 그 사람이 받을 수 있는 자료만 오고, 앞 사람의 자료가 남지 않아야 해요(X1-80).
 */

async function become(page: Page, label: string) {
  const bar = page.getByRole("button", { name: /^보는 사람 · / });
  if ((await bar.getAttribute("aria-expanded")) !== "true") await bar.click();
  await page.getByRole("dialog", { name: "보는 사람 바꾸기" }).getByRole("button", { name: new RegExp(`^${label}`) }).first().click();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/dev/data");
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.reload();
});

test("사람을 바꾸면 받는 자료가 바뀌고 앞 사람의 것이 남지 않아요", async ({ page }) => {
  const now = page.getByTestId("viewer-now");
  await expect(now).toHaveText("로그인 안 함 · 손님");

  // 손님: 일기 목록에 잠금 줄 두 가지 · 사진첩(멤버부터)은 메뉴에 없음
  await expect(page.getByRole("button", { name: "사진첩" })).toHaveCount(0);
  await page.getByRole("button", { name: "일기", exact: true }).click();
  await page.getByRole("button", { name: "2쪽" }).click();
  await expect(page.getByText("멤버에게만 보이는 글이에요 · 로그인하면 볼 수 있어요")).toBeVisible();
  await expect(page.getByTestId("can-write")).toHaveText("안 보임");

  // 주인으로
  await become(page, "주인");
  await expect(now).toHaveText("솔방울 · 주인");
  await expect(page.getByRole("button", { name: "사진첩" })).toBeVisible();
  await expect(page.getByRole("button", { name: "작업실" })).toBeVisible();
  await page.getByRole("button", { name: "일기", exact: true }).click();
  await page.getByRole("button", { name: "2쪽" }).click();
  await expect(page.getByText(/^비공개 CANARY-/).first()).toBeVisible();

  // 다시 손님 — 주인이 받은 비공개 글이 화면 어디에도 없어야 해요
  await become(page, "손님");
  await expect(now).toHaveText("로그인 안 함 · 손님");
  await expect(page.locator("body")).not.toContainText("CANARY-");
});

test("남의 비공개 글 · 휴지통 글 · 없는 글은 똑같은 화면이에요", async ({ page }) => {
  await become(page, "멤버 2");
  const pick = page.getByLabel("열어 볼 글");
  const texts: string[] = [];
  for (const label of ["일기 · 밤송이의 비공개 글", "일기 · 휴지통에 간 글", "진짜 없는 글"]) {
    await pick.selectOption({ label });
    await page.getByRole("button", { name: "이 주소로 열기" }).click();
    texts.push((await page.getByTestId("gate").innerText()).trim());
  }
  expect(texts[0]).toContain("글을 찾을 수 없어요");
  expect(new Set(texts).size).toBe(1);
});

test("공동 작성자의 맡기기 스위치를 끄면 그 탭만 안 보여요", async ({ page }) => {
  await become(page, "공동 작성자");
  const answers = page.getByTestId("admin-answers");
  await expect(answers.getByText("백업 탭").locator("xpath=following-sibling::dd[1]")).toHaveText("보임");
  await page.getByLabel("백업 · 휴지통 비우기").uncheck();
  await expect(answers.getByText("백업 탭").locator("xpath=following-sibling::dd[1]")).toHaveText("안 보임");
  await expect(answers.getByText("휴지통 비우기").locator("xpath=following-sibling::dd[1]")).toHaveText("안 보임");
  await expect(answers.getByText("홈 정보").locator("xpath=following-sibling::dd[1]")).toHaveText("보임");
  await expect(answers.getByText("맡기기 탭").locator("xpath=following-sibling::dd[1]")).toHaveText("안 보임");
});

test("비밀번호 글을 풀면 열리고, 사람을 바꾸면 다시 잠겨요", async ({ page }) => {
  await become(page, "멤버 2");
  await page.getByLabel("열어 볼 글").selectOption({ label: "일기 · 비밀번호 글" });
  await page.getByRole("button", { name: "이 주소로 열기" }).click();
  await page.getByLabel("글 비밀번호").fill("000000");
  await page.getByRole("button", { name: "열기", exact: true }).click();
  await expect(page.getByText("비밀번호가 맞지 않아요. 4번 더 틀리면 5분 동안 못 열어요.")).toBeVisible();
  await page.getByLabel("글 비밀번호").fill("123456");
  await page.getByRole("button", { name: "열기", exact: true }).click();
  await expect(page.getByText(/비밀번호를 푼 사람만 보는 내용/)).toBeVisible();
  await become(page, "멤버 2");
  await page.getByRole("button", { name: "이 주소로 열기" }).click();
  await expect(page.getByLabel("글 비밀번호")).toBeVisible();
});

test("보는 사람 막대는 폰에서도 넘치지 않고 누르기 쉬워요", async ({ page }, info) => {
  await page.getByRole("button", { name: /^보는 사람 · / }).click();
  await become(page, "공동 작성자");
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  if (info.project.name === "mobile") expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath("viewer-switch-open.png") });
});
