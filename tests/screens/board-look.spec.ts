import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";

/**
 * 게시판 꾸밈(요청 2026-12-04) — **제어판 › 게시판 꾸미기에서만**(게시판 화면에는 단추 없음 · 고침 17:09) ·
 * 주인 · 게시판 설정을 맡은 공동 작성자만 · 색 넷 · 뒷배경(단색 · 사진 GIF) · 창 안 작은 미리보기 · 그 게시판 안에만 걸리고 홈은 홈 테마.
 * 뒷배경 그림은 지어낸 시험 그림(tests/screens/fixtures/back.gif — 두 장면 색 네모).
 */

const DIARY = "/b/b-diary";
const SECTION = "/admin/boards?board=b-diary&tab=basic"; // 제어판 › 게시판 › 일기 › 기본(F20 ② — 꾸미기 카드는 기본 탭 안)
const GIF = path.join(__dirname, "fixtures", "back.gif");
const cssVar = (page: Page, name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
const openLook = (page: Page) => page.getByTestId("board-look-open").click();
const sum = (page: Page) => page.getByTestId("board-look-sum");

test("게시판 화면에는 [게시판 꾸미기]가 없고 · 제어판에서만 · 멤버는 내 정보로(F23 다-08) · 손님은 제어판이 막힘", async ({ page }) => {
  await page.goto(DIARY);
  await become(page, "주인");
  await expect(page.getByRole("button", { name: /꾸미기/ })).toHaveCount(0);
  await page.goto("/admin");
  // 제어판 › 게시판 구역(F20 — 게시판 꾸미기는 이 구역 안)
  await page.getByTestId("admin-sec-boards").click();
  await expect(page).toHaveURL(/\/admin\/boards/);
  await expect(page.getByTestId("board-row").filter({ hasText: "일기" })).toBeVisible();
  await become(page, "멤버");
  // 멤버에게는 없는 구역이라 내 정보로 가요(까닭 한 줄은 다른 구역을 맡은 공동 작성자에게만 — F23 다-08)
  await expect(page).toHaveURL(/\/admin\/me/);
  await expect(page.getByTestId("board-row")).toHaveCount(0);
  await expect(page.getByTestId("board-look-open")).toHaveCount(0);
  await become(page, "손님");
  await expect(page.getByTestId("board-row")).toHaveCount(0);
});

test("주인: 색 정하기 → 창 안 미리보기 · 화면은 그대로 · 취소 / 저장하면 그 게시판에만 · 홈은 홈 테마", async ({ page }, t) => {
  const mobile = t.project.name === "mobile";
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(SECTION);
  await become(page, "주인");
  const home = await cssVar(page, "--c-bg");
  await openLook(page);
  const dlg = page.getByTestId("board-look");
  await dlg.getByRole("radio", { name: "이 게시판만 색 정하기" }).check();
  await dlg.getByRole("textbox", { name: "바탕 색 코드" }).fill("#102030");
  await expect(dlg.getByTestId("board-look-preview")).toHaveCSS("background-color", "rgb(16, 32, 48)"); // 미리보기
  expect(await cssVar(page, "--c-bg")).toBe(home); // 제어판 화면은 그대로
  if (mobile) expect(await smallTargets(page)).toEqual([]);
  expect(await unnamedControls(page)).toEqual([]);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await dlg.getByRole("button", { name: "취소" }).click();
  await openLook(page);
  await dlg.getByRole("radio", { name: "이 게시판만 색 정하기" }).check();
  await dlg.getByRole("textbox", { name: "바탕 색 코드" }).fill("#102030");
  await dlg.getByRole("textbox", { name: "면 색 코드" }).fill("#1c2a3a");
  await dlg.getByRole("textbox", { name: "글씨 색 코드" }).fill("#f4f0e6");
  await dlg.getByRole("radio", { name: "단색" }).check();
  await dlg.getByRole("textbox", { name: "뒷배경 색 색 코드" }).fill("#0a1018");
  await dlg.getByRole("button", { name: "저장" }).click();
  await expect(page.getByText("게시판 꾸밈을 저장했어요")).toBeVisible();
  await expect(sum(page)).toContainText("색 직접 · 뒷배경 단색");
  expect(await cssVar(page, "--c-bg")).toBe(home);
  // 그 게시판에 들어가면(손님도 · 글 보기도) 그 색
  await become(page, "손님");
  await page.goto(DIARY);
  await expect.poll(() => cssVar(page, "--c-bg")).toBe("#102030");
  await expect(page.getByTestId("board-back")).toHaveAttribute("data-mode", "color");
  await page.goto(`${DIARY}/${encodeURIComponent("p-일기-all")}`);
  await expect(page.getByRole("heading", { name: /누구나 보는 글/ })).toBeVisible();
  await expect.poll(() => cssVar(page, "--c-bg")).toBe("#102030");
  await page.goto("/");
  await expect.poll(() => cssVar(page, "--c-bg")).toBe(home);
  await expect(page.getByTestId("board-back")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("뒷배경 사진(GIF) · 덮개 · 모두 홈 테마로", async ({ page }) => {
  await page.goto(SECTION);
  await become(page, "주인");
  await openLook(page);
  const dlg = page.getByTestId("board-look");
  await dlg.getByRole("radio", { name: "사진" }).check();
  await expect(dlg.getByRole("button", { name: "저장" })).toBeDisabled(); // 사진을 골라야
  await dlg.getByRole("button", { name: "사진 고르기" }).click();
  const picker = page.getByTestId("image-picker");
  await picker.locator('input[type="file"]').setInputFiles(GIF);
  await picker.getByRole("button", { name: "넣기", exact: true }).click();
  await expect(dlg.getByTestId("board-look-preview").locator('[style*="background-image"]')).toBeAttached();
  await dlg.getByRole("slider").fill("60");
  await expect(dlg.getByText("사진 위 덮개 60%")).toBeVisible();
  await dlg.getByRole("button", { name: "저장" }).click();
  await expect(sum(page)).toContainText("뒷배경 사진");
  await page.goto(DIARY);
  await expect(page.getByTestId("board-back")).toHaveAttribute("data-mode", "photo");
  await expect(page.getByTestId("board-back").locator('[style*="background-image"]')).toBeAttached();
  // 모두 홈 테마로
  await page.goto(SECTION);
  await openLook(page);
  await dlg.getByRole("button", { name: "모두 홈 테마로" }).click();
  await dlg.getByRole("button", { name: "저장" }).click();
  await expect(sum(page)).toContainText("색 홈 테마 · 뒷배경 홈 테마");
  await page.goto(DIARY);
  await expect(page.getByTestId("board-back")).toHaveCount(0);
});

test("뒷배경 사진 맞추기(B5 고침 2026-12-10): PC · 폰 따로 · 사진 전체 보이기 · 적용 → 저장하면 게시판에 걸림 · 취소는 버림", async ({ page }) => {
  await page.goto(SECTION);
  await become(page, "주인");
  await openLook(page);
  const dlg = page.getByTestId("board-look");
  await dlg.getByRole("radio", { name: "사진" }).check();
  await expect(dlg.getByTestId("board-back-adj-open")).toHaveCount(0); // 사진을 고르기 전에는 없음
  await dlg.getByRole("button", { name: "사진 고르기" }).click();
  const picker = page.getByTestId("image-picker");
  await picker.locator('input[type="file"]').setInputFiles(GIF);
  await picker.getByRole("button", { name: "넣기", exact: true }).click();
  // 맞추기 창 → 취소하면 그대로
  await dlg.getByTestId("board-back-adj-open").click();
  const adj = page.getByTestId("board-back-adj");
  await expect(adj.getByTestId("board-back-adj-preview")).toBeVisible();
  await adj.getByTestId("board-back-adj-fit").getByRole("button", { name: "사진 전체 보이기" }).click();
  await adj.getByRole("button", { name: "취소" }).click();
  await expect(adj).toBeHidden();
  // 다시 열어 PC = 사진 전체 보이기 · 적용
  await dlg.getByTestId("board-back-adj-open").click();
  await adj.getByTestId("board-back-adj-device").getByRole("button", { name: "PC 화면" }).click();
  await adj.getByTestId("board-back-adj-fit").getByRole("button", { name: "사진 전체 보이기" }).click();
  await expect(adj.getByTestId("board-back-adj-preview").locator('[style*="contain"]')).toBeAttached();
  // 폰에도 똑같이 → 폰 화면으로 바꿔도 사진 전체 보이기
  await adj.getByTestId("board-back-adj-copy").click();
  await adj.getByTestId("board-back-adj-device").getByRole("button", { name: "폰 화면" }).click();
  await expect(adj.getByTestId("board-back-adj-fit").getByRole("button", { name: "사진 전체 보이기" })).toHaveAttribute("aria-pressed", "true");
  await adj.getByTestId("board-back-adj-ok").click();
  await expect(page.getByText("맞춤을 바꿨어요")).toBeVisible();
  await dlg.getByRole("button", { name: "저장" }).click();
  await expect(sum(page)).toContainText("뒷배경 사진");
  await page.goto(DIARY);
  const photo = page.getByTestId("board-back").locator('[data-fit="contain"]');
  await expect(photo).toBeAttached();
  expect(await unnamedControls(page)).toEqual([]);
});
