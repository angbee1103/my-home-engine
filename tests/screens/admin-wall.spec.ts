import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";

/**
 * F20 ② 고침(2026-12-07):
 * - 바탕 사진마다 맞추기(PC · 폰 따로 · 화면 채우기 / 사진 전체) + 실제 화면 비율 미리보기
 * - 제어판에서 테마마다 홈 브금(주소 · 반복 · 처음 곡 · 소리 크기) — 브금 플레이어와 같은 칸
 * - 홈 아이콘 이름의 네모 칸 없앰 · 마우스를 올리면 살짝 커짐
 * - 아이콘 크기 한꺼번에(테마마다)
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC");
const save = (page: Page) => page.getByTestId("savebar").getByRole("button", { name: /^저장/ });

async function openWall(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  await become(page, "주인");
  await page.goto("/admin/home?tab=wall");
  await expect(page.getByTestId("admin-wall")).toBeVisible();
}

test("홈 아이콘: 이름에 네모 칸 · 테두리가 없고 · 마우스를 올리면 살짝 커져요", async ({ page }, info) => {
  await page.goto("/");
  const folder = page.getByTestId("folders").locator("a").first();
  await expect(folder).toBeVisible();
  const name = folder.locator("span").last();
  const bg = await name.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg === "rgba(0, 0, 0, 0)" || bg === "transparent").toBe(true);
  expect(await name.evaluate((el) => getComputedStyle(el).textShadow)).toBe("none"); // 글자만(2026-12-07)
  if (info.project.name === "pc") {
    await folder.hover();
    await expect.poll(() => folder.evaluate((el) => getComputedStyle(el).transform)).toMatch(/^matrix\(1\.0[5-9]/);
    // 올렸을 때도 이름 칸은 비어 있어요(전에는 글씨색 칸으로 뒤집혔음)
    expect(await name.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(bg);
  }
});

test("아이콘 크기: 한꺼번에 키우고 [저장] → 홈의 모든 폴더가 같이 커져요", async ({ page }, info) => {
  pcOnly(info);
  await page.goto("/");
  const before = await page.getByTestId("folders").locator("a").first().evaluate((el) => el.getBoundingClientRect().width);
  await openWall(page);
  const box = page.getByTestId("admin-icon-size");
  await expect(page.getByTestId("admin-icon-size-val")).toHaveText("100%");
  await box.getByRole("button", { name: "아이콘 크게" }).click();
  await box.getByRole("button", { name: "아이콘 크게" }).click();
  await expect(page.getByTestId("admin-icon-size-val")).toHaveText("120%");
  await save(page).click();
  await expect(save(page)).toBeDisabled();
  await page.goto("/");
  await expect(page.getByTestId("folders")).toHaveAttribute("data-icon-size", "120");
  const widths = await page.getByTestId("folders").locator("a").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width)));
  expect(new Set(widths).size).toBe(1); // 모두 같은 크기
  expect(widths[0]!).toBeGreaterThan(before * 1.15);
});

test("화면 미리보기: PC는 이 창 비율 · 폰은 390 × 844", async ({ page }, info) => {
  pcOnly(info);
  await openWall(page);
  const pv = page.getByTestId("admin-wall-preview");
  const vp = page.viewportSize()!;
  expect(Number(await pv.getAttribute("data-ratio"))).toBeCloseTo(vp.width / vp.height, 2);
  const b = (await pv.boundingBox())!;
  expect(b.width / b.height).toBeCloseTo(vp.width / vp.height, 1);
  await page.getByTestId("admin-wall-pv-device").getByRole("button", { name: "폰 화면" }).click();
  const b2 = (await pv.boundingBox())!;
  expect(b2.width / b2.height).toBeCloseTo(390 / 844, 1);
});

test("바탕 사진 맞추기: 폰은 사진 전체 · PC는 확대 → 적용 → [저장] → 다시 열어도 그대로", async ({ page }, info) => {
  pcOnly(info);
  await openWall(page);
  await page.getByTestId("admin-edit-theme").first().selectOption({ label: "봄 나들이" });
  await expect(page.getByTestId("admin-wall-photos")).toBeVisible();
  await page.getByRole("button", { name: "1번째 사진 맞추기" }).click();
  const dlg = page.getByTestId("admin-wall-adj");
  await expect(dlg.getByTestId("crop-stage")).toBeVisible();
  // PC: 확대 막대를 끝까지
  await dlg.getByRole("slider").first().fill("200");
  // 폰: 사진 전체 보이기
  await page.getByTestId("admin-wall-adj-device").getByRole("button", { name: "폰 화면" }).click();
  await page.getByTestId("admin-wall-adj-fit").getByRole("button", { name: "사진 전체 보이기" }).click();
  await expect(dlg.getByTestId("crop-stage")).toHaveCount(0);
  await expect(page.getByTestId("admin-wall-adj-preview").locator("[data-fit]")).toHaveAttribute("data-fit", "contain");
  await page.getByTestId("admin-wall-adj-ok").click();
  await expect(save(page)).toBeEnabled();
  await save(page).click();
  await expect(save(page)).toBeDisabled();
  await page.reload();
  await page.getByTestId("admin-edit-theme").first().selectOption({ label: "봄 나들이" });
  await page.getByTestId("admin-wall-pv-device").getByRole("button", { name: "폰 화면" }).click();
  await expect(page.getByTestId("admin-wall-preview").locator("[data-fit]")).toHaveAttribute("data-fit", "contain");
  await page.getByTestId("admin-wall-pv-device").getByRole("button", { name: "PC 화면" }).click();
  await expect(page.getByTestId("admin-wall-preview").locator("[data-fit]")).toHaveAttribute("data-fit", "cover");
  const size = await page.getByTestId("admin-wall-preview").locator("[data-fit]").evaluate((el) => getComputedStyle(el).backgroundSize);
  expect(size).not.toBe("cover"); // 확대가 걸린 % 크기
  // 취소하면 안 바뀌어요
  await page.getByRole("button", { name: "2번째 사진 맞추기" }).click();
  await page.getByTestId("admin-wall-adj-fit").getByRole("button", { name: "사진 전체 보이기" }).click();
  await page.getByTestId("admin-wall-adj").getByRole("button", { name: "취소" }).click();
  await expect(save(page)).toBeDisabled();
});

test("홈 브금: 제어판에서 주소 · 반복을 고치고 [저장] → 브금 칸 · 고칠 곳", async ({ page }, info) => {
  pcOnly(info);
  await openWall(page);
  const url = page.getByTestId("admin-bgm-url");
  await url.fill("https://evil.example/list");
  await expect(page.getByTestId("admin-bgm-state")).toContainText("유튜브");
  await expect(save(page)).toBeDisabled();
  await expect(page.getByTestId("savebar").getByRole("button", { name: /^고칠 곳:/ })).toBeVisible();
  await url.fill("https://www.youtube.com/playlist?list=PLabcdefghijk");
  await expect(page.getByTestId("admin-bgm-state")).toHaveText("플레이리스트예요");
  await page.getByTestId("admin-bgm-rep").getByRole("button", { name: "한 곡 반복" }).click();
  await save(page).click();
  await expect(save(page)).toBeDisabled();
  await expect(page.getByTestId("admin-go-bgm")).toContainText("플레이리스트 있음");
  await page.reload();
  await expect(page.getByTestId("admin-bgm-url")).toHaveValue("https://www.youtube.com/playlist?list=PLabcdefghijk");
  await expect(page.getByTestId("admin-bgm-rep").getByRole("button", { name: "한 곡 반복" })).toHaveAttribute("aria-pressed", "true");
  // 비우면 브금 없음
  await page.getByTestId("admin-bgm-url").fill("");
  await expect(page.getByTestId("admin-bgm-state")).toHaveText("비워 두면 이 테마는 브금 없음");
});

test("바탕 · 효과 탭: 콘솔 오류 없음 · 가로 넘침 없음 · 이름 없는 단추 없음 · 폰은 44px", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await openWall(page);
  await page.getByTestId("admin-edit-theme").first().selectOption({ label: "봄 나들이" });
  await page.getByRole("button", { name: "1번째 사진 맞추기" }).click();
  await expect(page.getByTestId("admin-wall-adj")).toBeVisible();
  await page.waitForTimeout(200);
  expect(await horizontalOverflow(page)).toBe(0);
  expect(await unnamedControls(page)).toEqual([]);
  if (info.project.name === "mobile") expect(await smallTargets(page)).toEqual([]);
  await page.getByTestId("admin-wall-adj").getByRole("button", { name: "취소" }).click();
  expect(await horizontalOverflow(page)).toBe(0);
  expect(await unnamedControls(page)).toEqual([]);
  if (info.project.name === "mobile") expect(await smallTargets(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("미리보기: 사진마다 작은 화면 · 누르면 크게 · 모눈 · 점이 보여요", async ({ page }, info) => {
  pcOnly(info);
  await openWall(page);
  await page.getByTestId("admin-edit-theme").first().selectOption({ label: "봄 나들이" });
  const strip = page.getByTestId("admin-wall-pv-strip");
  await expect(strip.getByRole("button")).toHaveCount(2);
  await strip.getByRole("button", { name: "사진 2 크게 보기" }).click();
  await expect(strip.getByRole("button", { name: "사진 2 크게 보기" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("admin-wall-pv-at")).toHaveText("사진 2 / 2");
  // 모눈 · 점: 줄여 그려도 선이 1px 넘게(사라지지 않게)
  await page.getByTestId("admin-wall").getByRole("button", { name: "모눈", exact: true }).click();
  const wall = page.getByTestId("admin-wall-preview").locator("[data-wall]");
  await expect(wall).toHaveAttribute("data-wall", "grid");
  const line = await page.getByTestId("admin-wall-preview").evaluate((el) => parseFloat(getComputedStyle(el.firstElementChild as HTMLElement).getPropertyValue("--wall-line")));
  expect(line).toBeGreaterThan(1.5);
  await page.getByTestId("admin-wall").getByRole("button", { name: "점", exact: true }).click();
  await expect(wall).toHaveAttribute("data-wall", "dots");
  await page.getByTestId("admin-wall").getByRole("button", { name: "단색", exact: true }).click();
  await expect(wall).toHaveAttribute("data-wall", "plain");
});
