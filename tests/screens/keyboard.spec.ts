import { expect, test, type Locator, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets } from "./helpers";

/**
 * 폰 자판(2026-12-15) — 자판이 올라온 동안 ① 글자 꾸미기 줄이 자판에 딱 붙고 ② 아래 탭이 자판 위로 안 따라 올라와요.
 * 글을 쓰는 화면을 모두 돌아요: 포스팅(로그 포함) · 프로필 소개 · 새 메모 · 메모 낱장 고치기 · 메모 잇기 · 투두 고치기 + 그냥 글 칸(투두 넣기 · 검색 · 댓글 · 세션 창).
 *
 * 시험 브라우저에는 자판이 없어요. 안드로이드는 자판만큼 화면이 줄어드니(app/layout.tsx의 interactiveWidget) 화면 높이를 줄여서 흉내 내요.
 */

const KB = 320;
const SCREEN = { width: 390, height: 844 };
const bottom = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return Math.round(b.y + b.height);
};

/** 자판이 올라옴 / 내려감 */
const up = (page: Page) => page.setViewportSize({ width: SCREEN.width, height: SCREEN.height - KB });
const down = (page: Page) => page.setViewportSize(SCREEN);

/** 글 칸을 누르고 자판을 올려서 — 꾸미기 줄 아래 끝 = 자판 위 끝 · 아래 탭 없음 */
async function docked(page: Page, box: Locator, bar: Locator, what: string, inside = false) {
  await box.scrollIntoViewIfNeeded();
  await box.tap();
  await up(page);
  await expect(page.locator("html"), what).toHaveAttribute("data-kb-open", "1");
  await expect(bar, what).toHaveCSS("position", "fixed");
  await expect.poll(() => bottom(bar), `${what} · 줄이 자판에 붙음`).toBe(SCREEN.height - KB);
  await expect(page.getByTestId("bottom-tabs"), what).toBeHidden();
  expect(await horizontalOverflow(page), what).toBeLessThanOrEqual(0);
  // 쓰는 칸이 꾸미기 줄에 다 가리지 않아요
  if (inside) return; // 메모 잇는 칸은 글 칸이 붙은 줄 안에 있어요
  await expect.poll(async () => (await box.boundingBox())!.y - (await bar.boundingBox())!.y, `${what} · 쓰는 칸이 보임`).toBeLessThan(-20);
}

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "mobile", "폰만");
});

test("화면 설정: 자판이 뜨면 화면 자체를 줄이라고 알려요(크롬 탭에서 줄이 뜨던 것)", async ({ page }) => {
  await page.goto("/b/b-todo");
  await expect(page.locator("meta[name=viewport]")).toHaveAttribute("content", /interactive-widget=resizes-content/);
});

for (const [what, url] of [
  ["포스팅", "/b/b-diary/write"],
  ["프로필 소개", "/b/b-card/write"],
  ["새 메모", "/b/b-memo/write"],
] as const) {
  test(`${what}: 꾸미기 줄이 자판에 붙고 · 자판이 내려가면 제자리`, async ({ page }) => {
    await page.goto(url);
    await become(page, "멤버");
    const box = page.locator("[aria-multiline=true]").first();
    await docked(page, box, page.locator("[data-kbd-bar]").first(), what);
    await page.keyboard.type("가나다");
    await expect(box).toContainText("가나다");
    await down(page);
    await expect(page.locator("html")).not.toHaveAttribute("data-kb-open", "1");
  });
}

test("메모 낱장 고치기 · 메모 잇기", async ({ page }) => {
  await page.goto("/b/b-memo/p-memo-walk");
  await become(page, "멤버");
  const compose = page.getByTestId("memo-compose");
  await docked(page, compose.locator("[aria-multiline=true]"), compose, "메모 잇기", true);
  await page.keyboard.type("내가 이은 메모");
  await compose.getByRole("button", { name: "잇기" }).tap();
  await down(page);
  await expect(page.locator("html")).not.toHaveAttribute("data-kb-open", "1");

  // 낱장 고치기는 쓴 사람만 — 방금 이은 것으로
  const mine = page.getByTestId("memo-entry").filter({ hasText: "내가 이은 메모" });
  await mine.getByRole("button", { name: "메모 메뉴" }).tap();
  await page.getByTestId("entry-sheet").getByRole("button", { name: "수정", exact: true }).tap();
  const last = page.getByTestId("memo-entry").last();
  await docked(page, last.locator("[aria-multiline=true]"), last.locator("[data-kbd-bar]"), "낱장 고치기");
});

test("투두: 내용 고치기는 꾸미기 줄이 붙고 · 넣는 칸 · 검색은 아래 탭만 숨어요 · 다 쓰면 탭이 돌아와요", async ({ page }) => {
  await page.goto("/b/b-todo");
  await become(page, "멤버");
  const tabs = page.getByTestId("bottom-tabs");
  await page.getByRole("textbox", { name: "새 항목 제목" }).tap();
  await up(page);
  await expect(tabs).toBeHidden();
  await down(page);
  await expect(tabs).toBeVisible();
  // 초점이 떠나는 것이 먼저여도(다른 곳을 누름) 자판이 다 내려가면 돌아와요
  await page.getByRole("searchbox").tap();
  await up(page);
  await expect(tabs).toBeHidden();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await down(page);
  await expect(tabs).toBeVisible();

  const item = page.getByTestId("todo-item").filter({ hasText: "위젯 참고 모으기" });
  await item.getByRole("button", { name: /위젯 참고 모으기/ }).first().tap();
  await item.getByRole("button", { name: "고치기" }).tap();
  await docked(page, item.locator("[aria-multiline=true]"), page.locator("[data-kbd-bar]"), "투두 고치기");
  expect(await smallTargets(page)).toEqual([]);
});

test("자판이 아닌 것: 주소 줄 · 브라우저 아래 메뉴줄이 나오고 들어가는 만큼 줄어도 아래 탭은 그대로", async ({ page }) => {
  await page.goto("/b/b-todo");
  await become(page, "멤버");
  await page.getByRole("textbox", { name: "새 항목 제목" }).tap();
  await page.setViewportSize({ width: SCREEN.width, height: SCREEN.height - 112 });
  await expect(page.getByTestId("bottom-tabs")).toBeVisible();
});

test("댓글은 아래 탭이 숨고 · 아래에서 올라오는 창(세션)은 자판 위에 다 들어와요", async ({ page }) => {
  await page.goto(`/b/b-diary/${encodeURIComponent("p-일기-all")}`);
  await become(page, "멤버");
  const t = page.getByTestId("comments-toggle");
  if ((await t.getAttribute("aria-expanded")) !== "true") await t.tap();
  const c = page.getByLabel("댓글 쓰기").first();
  await c.tap();
  await up(page);
  // 그냥 글 칸을 보이게 굴리는 것은 브라우저가 해요(시험 브라우저는 자판이 없어 안 굴려요) — 여기서는 탭만 봐요
  await expect(page.getByTestId("bottom-tabs")).toBeHidden();
  await down(page);

  await page.goto("/b/b-session");
  await page.getByRole("button", { name: "+ 세션" }).tap();
  const dlg = page.getByTestId("session-form");
  await dlg.getByRole("textbox", { name: "시나리오 제목" }).tap();
  await up(page);
  const d = (await page.locator("dialog[open]").first().boundingBox())!;
  expect(Math.round(d.y + d.height)).toBeLessThanOrEqual(SCREEN.height - KB);
  // 누른 글 칸을 보이게 굴리는 것은 브라우저가 해요(시험 브라우저는 자판이 없어 안 굴려서 대신) — 창 안에서 굴려져 다 보여야 해요
  await page.evaluate(() => document.activeElement?.scrollIntoView({ block: "nearest" }));
  await expect(dlg.getByRole("textbox", { name: "시나리오 제목" })).toBeInViewport({ ratio: 0.95 });
});

test("투두 '작업 관리자' 모양: 맨 위 창 막대(가로줄 · 네모 둘 · 이름)가 없어요(2026-12-15)", async ({ page }) => {
  await page.goto("/b/b-todo");
  await become(page, "멤버");
  await page.evaluate(() => {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      const v = localStorage.getItem(k)!;
      if (!v.includes('"b-todo"') || !v.includes('"boards"')) continue;
      const x = JSON.parse(v);
      const db = x.boards ? x : (x.db ?? x.data);
      for (const b of db.boards) if (b.id === "b-todo") b.list_theme = "os";
      localStorage.setItem(k, JSON.stringify(x));
    }
  });
  await page.reload();
  const board = page.getByTestId("todo-board");
  await expect(board.locator("[data-theme=os]")).toBeVisible();
  await expect(board.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(board.locator("[class*=osbar]")).toHaveCount(0);
  await expect(page.getByTestId("todo-status")).toBeVisible();
});
