import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, toastGaps, unnamedControls } from "./helpers";

/**
 * F9 — 투두 / 위시형: 넣기(Enter) · 체크 → 완료로 · 되돌리기 · 완료 탭(날짜 묶음 · 체크 풀기) · 펼치기 ·
 * 손님은 넣는 칸 없음 · 위시 게시판(멤버부터)(시안 7-1 · 7-2 · D4 4-6).
 */

const TODO = "/b/b-todo";
const WISH = "/b/b-wish";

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

test("멤버: Enter로 넣으면 맨 위 · 체크하면 완료로 옮기고 되돌리기", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(TODO);
  await become(page, "멤버");
  const add = page.getByTestId("todo-add");
  await add.getByRole("textbox", { name: "새 항목 제목" }).fill("우유 사기");
  await add.getByRole("textbox", { name: "새 항목 제목" }).press("Enter");
  const list = page.getByTestId("todo-list");
  await expect(list.locator("[data-testid=todo-item]").first()).toContainText("우유 사기");
  await sweep(page, mobile, "할 일");

  await page.getByRole("checkbox", { name: "우유 사기 · 완료로 표시" }).click();
  await expect(page.getByTestId("toast")).toContainText("완료로 옮겼어요");
  { const g = await toastGaps(page); expect(Math.abs(g.left - g.right), `알림 양쪽 여백 ${g.left} / ${g.right}`).toBeLessThanOrEqual(2); }
  await expect(list).not.toContainText("우유 사기");
  await page.getByTestId("toast").getByRole("button", { name: "되돌리기" }).click();
  await expect(list).toContainText("우유 사기");
  expect(errors).toEqual([]);
});

test("펼치기: 내용 · 링크가 보이고 다시 누르면 접혀요", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.goto(TODO);
  await become(page, "멤버");
  const item = page.getByTestId("todo-item").filter({ hasText: "위젯 참고 모으기" });
  await item.getByRole("button", { name: /위젯 참고 모으기/ }).first().click();
  await expect(item).toContainText("글자만 있는 달력 위주로");
  await expect(item.getByRole("link", { name: /example\.com\/widgets/ })).toHaveAttribute("rel", /noopener/);
  await sweep(page, mobile, "펼친 항목");
  await item.getByRole("button", { name: /위젯 참고 모으기/ }).first().click();
  await expect(item).not.toContainText("글자만 있는 달력 위주로");
});

test("완료 탭: 날짜 묶음 · 체크 풀면 할 일로 돌아가요", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.goto(`${TODO}?view=done`);
  await become(page, "멤버");
  await expect(page.getByRole("heading", { name: /11월 \d+일/ }).first()).toBeVisible();
  await sweep(page, mobile, "완료 탭");
  await page.getByRole("checkbox", { name: "택배 보내기 · 체크 풀기" }).click();
  await expect(page.getByTestId("toast")).toContainText("할 일로 되돌렸어요");
  await expect(page.getByRole("tab", { name: /완료\s*3/ })).toBeVisible();
  await page.getByRole("tab", { name: /할 일/ }).click();
  await expect(page).not.toHaveURL(/view=done/);
  await page.getByRole("searchbox").fill("택배");
  await page.getByRole("searchbox").press("Enter");
  await expect(page.getByTestId("todo-list")).toContainText("택배 보내기");
});

test("손님: 볼 수만 있어요 · 위시 게시판은 막혀요", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(TODO);
  await expect(page.getByTestId("todo-board")).toBeVisible();
  await expect(page.getByTestId("todo-add")).toHaveCount(0);
  await expect(page.getByText("이 게시판은 볼 수만 있어요")).toBeVisible();
  await page.goto(WISH);
  await expect(page.getByTestId("todo-board")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("위시: 멤버에게 매거진 목차 · 이룬 것 탭", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.goto(WISH);
  await become(page, "멤버");
  await expect(page.getByTestId("todo-board")).toHaveAttribute("data-mode", "wish");
  await expect(page.getByRole("tab", { name: /바라는 것/ })).toHaveAttribute("aria-selected", "true");
  await sweep(page, mobile, "위시");
  await page.getByRole("tab", { name: /이룬 것/ }).click();
  await expect(page).toHaveURL(/view=done/);
  await expect(page.getByText("불꽃놀이 보기")).toBeVisible();
});
