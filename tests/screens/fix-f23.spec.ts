import { expect, test, type Page } from "@playwright/test";
import { COMMENT_MAX, GUEST_NAME_MAX, TITLE_MAX } from "@/lib/config/limits";
import { become, smallTargets } from "./helpers";

/**
 * F23 고치기(2번) — 가 · 나 · 다 점검에서 찾은 것을 고친 뒤 화면에서 한 번 더 봐요.
 * 보안(다-01 · 02)은 단위 시험(door-f22)에서 봐요.
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC만");
const mobileOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "mobile", "모바일만");

async function patchDb(page: Page, fn: string) {
  await page.goto("/");
  await page.waitForFunction(() => Object.keys(localStorage).some((x) => x.endsWith("v2.fake.db")));
  await page.evaluate((src) => {
    const k = Object.keys(localStorage).find((x) => x.endsWith("v2.fake.db"))!;
    const d = JSON.parse(localStorage.getItem(k)!);
    new Function("d", src)(d);
    localStorage.setItem(k, JSON.stringify(d));
  }, fn);
}

test("나-01: 글쓰기에서 \"멤버부터\" 게시판으로 바꾸면 공개 범위를 맞추고 알려요 · 그대로 올라가요", async ({ page }, info) => {
  pcOnly(info);
  await patchDb(page, `d.boards.find((b) => b.id === "b-log").view = "member";`);
  await page.goto("/b/b-diary/write");
  await become(page, "주인");
  await expect(page.getByTestId("post-writer")).toBeVisible();
  await page.getByPlaceholder("제목").fill("게시판을 바꿔 올리기");
  await page.getByLabel("게시판").selectOption({ label: "기록 · 포스팅형" });
  await expect(page.getByTestId("toast")).toContainText("바꿨어요");
  await page.getByRole("button", { name: "올리기", exact: true }).click();
  await expect(page).toHaveURL(/\/b\/b-log\//);
});

test("나-03 · 04 · 05: 손님 이름 · 제목 · 댓글 칸은 끝까지만 쳐져요", async ({ page }, info) => {
  pcOnly(info);
  await page.goto("/b/b-diary/p-%EC%9D%BC%EA%B8%B0-all");
  await become(page, "손님");
  const name = page.getByTestId("comment-form").getByPlaceholder("손님 이름");
  await name.fill("가".repeat(GUEST_NAME_MAX + 5));
  expect((await name.inputValue()).length).toBe(GUEST_NAME_MAX);
  await expect(page.getByTestId("comment-form").locator("textarea")).toHaveAttribute("maxlength", String(COMMENT_MAX));
  await page.goto("/b/b-diary/write");
  await become(page, "주인");
  await expect(page.getByPlaceholder("제목")).toHaveAttribute("maxlength", String(TITLE_MAX));
});

test("나-02: 폰 아카이브 그리드 — 아주 길쭉한(1:4) 그림도 카드가 손가락 크기 이상", async ({ page }, info) => {
  mobileOnly(info);
  await patchDb(page, `for (const p of d.posts) if (p.kind === "session" && p.data && p.data.card) p.data.card.ar = 0.25;`);
  await page.goto("/b/b-session");
  await become(page, "주인");
  const grid = page.getByTestId("view-grid");
  await expect(grid).toBeVisible();
  const widths = await grid.locator("button").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width).filter((w) => w > 0));
  expect(widths.length).toBeGreaterThan(0);
  expect(Math.min(...widths)).toBeGreaterThanOrEqual(44);
});

test("가-01 · 02: 폰 — 위젯 서랍의 위젯 설정 탭마다 44px보다 작은 단추가 없어요", async ({ page }, info) => {
  mobileOnly(info);
  test.setTimeout(120_000);
  await page.goto("/?tab=widgets");
  await become(page, "주인");
  await page.getByTestId("mobile-widgets-owner").getByRole("button", { name: /위젯 서랍/ }).click();
  const drawer = page.getByTestId("widget-drawer");
  await expect(drawer).toBeVisible();
  const names = await drawer.getByRole("button", { name: / 설정$/ }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? e.textContent ?? ""));
  expect(names.length).toBeGreaterThan(5);
  const bad: string[] = [];
  for (const n of names) {
    await drawer.getByRole("button", { name: n, exact: true }).click();
    const tabs = drawer.getByRole("tablist", { name: new RegExp(`${n.replace(/ 설정$/, "")} 설정$`) }).getByRole("tab");
    const count = await tabs.count();
    for (let i = 0; i < count; i++) {
      await tabs.nth(i).click();
      const small = (await smallTargets(page)).filter((s) => !/보는 사람/.test(s.text));
      for (const s of small) bad.push(`${n} · ${await tabs.nth(i).innerText()} · ${s.text} ${s.width}×${s.height}`);
    }
    await drawer.getByRole("button", { name: "← 서랍으로" }).click();
  }
  expect(bad).toEqual([]);
});

test("가-04 · 12: 모바일 홈 — 짝 없는 반 칸 위젯은 온 폭 · \"위젯 N개 더 있음\"은 게시판 바로가기 아래", async ({ page }, info) => {
  mobileOnly(info);
  await page.goto("/");
  const stack = page.getByTestId("widget-stack");
  await expect(stack).toBeVisible();
  const full = await stack.evaluate((el) => el.getBoundingClientRect().width);
  const rows = await stack.locator("[data-widget-id]").evaluateAll((els) => els.map((e) => ({ id: e.getAttribute("data-widget-id"), w: e.parentElement!.getBoundingClientRect().width, top: e.parentElement!.getBoundingClientRect().top })));
  // 반 폭인 칸은 같은 높이에 짝이 있어야 해요(오른쪽이 비지 않게)
  for (const r of rows.filter((x) => x.w < full * 0.75)) expect(rows.filter((x) => Math.abs(x.top - r.top) < 2).length, String(r.id)).toBe(2);
  const more = page.getByRole("link", { name: /위젯 .*개 더 있음/ });
  if (await more.count()) {
    const folders = await page.getByTestId("folders").boundingBox();
    const m = await more.boundingBox();
    expect(m!.y).toBeGreaterThan(folders!.y);
  }
});

test("다-03 · 04 · 08: 막힘 화면 [홈으로] · 승인 대기의 제어판 주소 안내 · 멤버의 제어판 게시판 주소", async ({ page }) => {
  await page.goto("/b/b-album");
  await become(page, "손님");
  await expect(page.getByTestId("gate")).toBeVisible();
  await expect(page.getByTestId("gate").getByRole("link", { name: "홈으로" })).toBeVisible();
  await page.goto("/admin/home");
  await become(page, "승인 대기");
  await expect(page.getByTestId("gate")).toContainText("가입 승인을 기다리고 있어요");
  await expect(page.getByTestId("gate")).toContainText("메일은 가지 않아요");
  await page.goto("/admin/boards");
  await become(page, "멤버");
  await expect(page).toHaveURL(/\/admin\/me/);
});
