import { expect, test } from "@playwright/test";
import { become } from "./helpers";

/**
 * 백엔드 B9 — 긴 로그는 앞쪽부터 나눠 받아요(24 문서 8장 ⑤ · D10-B9). 화면 코드는 하나라 가짜 자료에서도 같은 길로 돌아요.
 * 붙여넣기로 지어낸 긴 로그(메인 600줄 · 잡담 1,800줄 — 실제 로그 아님)를 가져온 뒤:
 * 처음에는 앞쪽만 → 내려가면 더 → [맨 아래로]는 다 받고 끝 줄 → 찾기는 남은 것까지 · 로그 편집은 줄이 다 있어요.
 */

const LIST = "/b/b-session";
const DRAWER = "p-session-3"; // 멤버 1(밤송이) · 전체 공개 · 로그 없음
const logOf = (id: string) => `${LIST}/${encodeURIComponent(id)}/log`;
const importOf = (id: string) => `${logOf(id)}/import`;
const next = (page: import("@playwright/test").Page) => page.getByRole("button", { name: "다음 →" }).click();

function longPaste(): string {
  const out: string[] = [];
  for (let i = 0; i < 2400; i++) {
    if (i % 4 === 0) out.push(`[메인] KP : 긴 지문 ${i}번 ${"바람이 분다 ".repeat(40)}`);
    else out.push(`[잡담] 별사슴 : 잡담 ${i}`);
  }
  out.push("[메인] KP : 마지막줄표지 끝");
  return out.join("\n");
}

test("긴 로그: 앞쪽부터 받기 → 내려가면 더 → [맨 아래로] · 찾기는 다 받은 뒤 · 로그 편집은 줄 전부", async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await become(page, "멤버");
  await page.goto(importOf(DRAWER));
  const imp = page.getByTestId("log-import");
  await imp.getByRole("button", { name: /^복사해서 붙여넣기/ }).click();
  await imp.getByRole("textbox", { name: "로그 붙여넣기" }).fill(longPaste());
  await expect(page.getByTestId("sum-total")).toHaveText("2,401줄");
  await next(page);
  await next(page);
  await next(page);
  await page.getByRole("button", { name: "가져오기 끝내기" }).click();
  const v = page.getByTestId("log-view");
  await expect(v.getByText(/긴 지문 0번/)).toBeVisible();
  // 처음에는 앞쪽만 — 아래에 "더 불러오는 중" 자리가 있고 끝 줄은 아직 없어요
  await expect(page.getByTestId("log-more")).toHaveCount(1);
  await expect(v.getByText("마지막줄표지 끝")).toHaveCount(0);
  const first = await v.getByText(/긴 지문 \d+번/).count();
  // 내려가면 더 받아요
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(async () => v.getByText(/긴 지문 \d+번/).count()).toBeGreaterThan(first);
  // [맨 아래로] = 남은 것을 다 받고 끝으로
  await page.getByRole("button", { name: "맨 아래로" }).click();
  await expect(v.getByText("마지막줄표지 끝")).toBeVisible();
  await expect(page.getByTestId("log-more")).toHaveCount(0);
  await expect(v.getByText(/긴 지문 \d+번/)).toHaveCount(601 - 1); // 메인 600줄(끝 표지 줄은 따로)
  expect(errors).toEqual([]);
});

test("긴 로그: 찾기는 남은 묶음까지 받아서 · 로그 편집 화면은 줄을 다 받아요", async ({ page }, t) => {
  test.setTimeout(180_000);
  const mobile = t.project.name === "mobile";
  await page.goto("/");
  await become(page, "멤버");
  await page.goto(importOf(DRAWER));
  const imp = page.getByTestId("log-import");
  await imp.getByRole("button", { name: /^복사해서 붙여넣기/ }).click();
  await imp.getByRole("textbox", { name: "로그 붙여넣기" }).fill(longPaste());
  await next(page);
  await next(page);
  await next(page);
  await page.getByRole("button", { name: "가져오기 끝내기" }).click();
  const v = page.getByTestId("log-view");
  await expect(v.getByText(/긴 지문 0번/)).toBeVisible();
  if (mobile) await page.getByRole("button", { name: "목차 · 찾기" }).click();
  await page.getByRole("searchbox", { name: "로그에서 찾기" }).fill("마지막줄표지");
  await expect(page.getByText("찾은 곳 1군데")).toBeVisible();
  if (mobile) await page.keyboard.press("Escape");
  // 로그 편집: 3단계부터 · 줄이 다 있어요(합계 2,401줄)
  await page.goto(importOf(DRAWER));
  await expect(page.getByTestId("sum-total")).toHaveText("2,401줄");
});

test("아주 긴 로그(끝 3만 줄을 넘음): [다음]은 열려 있고 · 안내 · 2단계에서 잡담을 빼면 가져올 수 있어요", async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await become(page, "멤버");
  await page.goto(importOf(DRAWER));
  const imp = page.getByTestId("log-import");
  await imp.getByRole("button", { name: /^복사해서 붙여넣기/ }).click();
  // 아주 긴 글은 fill이 한 글자씩 넣듯 느려서, 붙여넣기처럼 값을 한 번에 넣어요
  await imp.getByRole("textbox", { name: "로그 붙여넣기" }).evaluate((ta: HTMLTextAreaElement) => {
    const out: string[] = [];
    for (let i = 0; i < 30_001; i++) out.push(i % 30 === 0 ? `[메인] KP : 본문 ${i}` : `[잡담] 별사슴 : 잡담 ${i}`);
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(ta, out.join("\n"));
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const warn = page.getByTestId("import-too-long");
  await expect(warn).toContainText("30,001줄이라 한 세션에 넣을 수 있는 30,000줄을 넘어요");
  await expect(page.getByRole("button", { name: "다음 →" })).toBeEnabled();
  await next(page);
  await expect(warn).toBeVisible();
  await imp.getByRole("group", { name: "잡담" }).getByRole("button", { name: "빼기" }).click();
  await expect(warn).toHaveCount(0);
  await next(page);
  await next(page);
  await expect(page.getByRole("button", { name: "가져오기 끝내기" })).toBeEnabled();
  expect(errors).toEqual([]);
});
