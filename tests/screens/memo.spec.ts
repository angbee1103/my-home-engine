import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, toastGaps, unnamedControls } from "./helpers";
import { solidPng } from "./png";

/**
 * F9 — 메모형: 목록(맨 앞 고정 · 상태 거르기 · 잠금 칸) · 타래(낱장 · 이어 쓰기 · 완결 막힘 · 낱장 지우기와 되돌리기) ·
 * 새 메모(임시저장 · 올린 뒤 화면)(시안 4-1 ~ 4-4 · D4 4-3).
 */

const LIST = "/b/b-memo";
const WALK = `${LIST}/p-memo-walk`;
const DONE = `${LIST}/p-memo-done`;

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

test("목록: 고정 타래가 맨 앞 · 완결로 거르기 · 손님에게 멤버 공개 타래는 잠금 칸", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(LIST);
  const cards = page.getByTestId("memo-card");
  await expect(cards.first()).toContainText("가을 산책 이야기");
  await expect(page.getByTestId("memo-lock").first()).toBeVisible();
  await expect(page.getByText("CANARY-")).toHaveCount(0);
  await sweep(page, mobile, "목록");

  await page.getByRole("combobox", { name: "진행 상태" }).selectOption("done");
  await expect(page).toHaveURL(/st=done/);
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("끝난 이야기");
  expect(errors).toEqual([]);
});

test("타래: 멤버가 이어 쓰면 맨 끝에 붙어요", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(WALK);
  await become(page, "멤버");
  await expect(page.getByTestId("memo-entry")).toHaveCount(4);
  const compose = page.getByTestId("memo-compose");
  await compose.locator("[aria-multiline=true]").click();
  await page.keyboard.type("반딧불 보러 가요");
  await compose.getByRole("button", { name: mobile ? "잇기" : "메모 잇기" }).click();
  await expect(page.getByTestId("toast")).toContainText("메모를 이었어요");
  { const g = await toastGaps(page); expect(Math.abs(g.left - g.right), `알림 양쪽 여백 ${g.left} / ${g.right}`).toBeLessThanOrEqual(2); }
  await expect(page.getByTestId("memo-entry")).toHaveCount(5);
  await expect(page.getByTestId("memo-entry").last()).toContainText("반딧불 보러 가요");
  await sweep(page, mobile, "타래");
  expect(errors).toEqual([]);
});

test("새 N: 사람마다 본 곳 — 타래를 열면 사라지고 새로 고쳐도 그대로 · 다른 사람은 따로(백엔드 B7)", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(LIST);
  await become(page, "멤버");
  const walk = page.getByTestId("memo-card").filter({ hasText: "가을 산책 이야기" });
  // 멤버 1은 둘째 낱장까지 봤어요(처음 모습) → 그 뒤 남이 이은 낱장 하나(주인)
  await expect(walk).toContainText("새 1");
  await walk.getByRole("link", { name: "가을 산책 이야기" }).click();
  await expect(page.getByTestId("memo-entry")).toHaveCount(4);
  await expect(page.locator('[data-testid="memo-entry"][data-fresh="1"]')).toHaveCount(1);
  await page.goto(LIST);
  await expect(walk).toBeVisible();
  await expect(walk).not.toContainText("새 1");
  await page.reload();
  await expect(walk).toBeVisible();
  await expect(walk).not.toContainText("새 ");
  // 주인은 따로 — 본 적이 없으니 승인한 때 뒤에 남이 이은 낱장 셋
  await become(page, "주인");
  await expect(walk).toContainText("새 3");
  expect(errors).toEqual([]);
});

test("완결한 타래: 잇는 칸 대신 막힘 줄", async ({ page }) => {
  await page.goto(DONE);
  await become(page, "멤버");
  await expect(page.getByTestId("memo-compose-blocked")).toContainText("완결된 메모예요");
  await expect(page.getByTestId("memo-compose")).toHaveCount(0);
});

test("낱장 지우기 → 알림의 되돌리기로 돌아와요(주인)", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.goto(WALK);
  await become(page, "주인");
  const second = page.getByTestId("memo-entry").nth(1);
  await expect(second).toContainText("어디 길이에요?");
  if (mobile) {
    await second.getByRole("button", { name: "메모 메뉴" }).click();
    await page.getByRole("button", { name: "삭제", exact: true }).last().click();
  } else {
    await second.getByRole("button", { name: "삭제", exact: true }).click();
  }
  await page.getByRole("alertdialog").getByRole("button", { name: "삭제" }).click();
  await expect(page.getByTestId("memo-entry")).toHaveCount(3);
  await page.getByTestId("toast").getByRole("button", { name: "되돌리기" }).click();
  await expect(page.getByTestId("memo-entry")).toHaveCount(4);
});

test("손님: 새 메모 주소는 막힘 · 비밀번호 타래는 비밀번호 창", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`${LIST}/write`);
  await expect(page.getByTestId("memo-write")).toHaveCount(0);
  await page.goto(`${LIST}/p-memo-pw`);
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByTestId("memo-entry")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("새 메모: 쓰고 올리면 올린 화면 → 메모로 가기", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(`${LIST}/write`);
  await become(page, "멤버");
  const form = page.getByTestId("memo-write");
  await expect(form).toBeVisible();
  await form.getByRole("textbox", { name: /제목/ }).fill("새로 쓴 타래");
  await form.locator("[aria-multiline=true]").click();
  await page.keyboard.type("첫 줄이에요");
  await sweep(page, mobile, "새 메모");
  await form.getByRole("button", { name: "올리기" }).click();
  await expect(page.getByTestId("memo-posted")).toContainText("새로 쓴 타래");
  await page.getByRole("link", { name: "메모로 가기" }).click();
  await expect(page.getByTestId("memo-entry")).toHaveCount(1);
  await expect(page.getByTestId("memo-entry").first()).toContainText("첫 줄이에요");
  expect(errors).toEqual([]);
});

test("이어 쓰기: 바탕 견본은 누르기 전에도 색이 보이고 · 사진은 그림 비율대로(F9 고칠 것)", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.goto(WALK);
  await become(page, "멤버");
  const compose = page.getByTestId("memo-compose");
  if (mobile) await compose.getByRole("button", { name: "바탕색 고르기" }).click();
  // 견본 네모의 색이 투명이 아니에요(전에는 background: inherit로 투명)
  const colors = await compose.locator("button[aria-pressed][style*='--sw']").evaluateAll((els) => els.map((el) => getComputedStyle(el, "::before").backgroundColor));
  expect(colors.length).toBe(6);
  expect(colors.filter((c) => c === "rgba(0, 0, 0, 0)" || c === "transparent")).toEqual([]);
  expect(new Set(colors).size).toBe(6);

  for (const [name, w, h] of [["가로.png", 80, 40], ["세로.png", 30, 60]] as const) {
    await compose.getByRole("button", { name: "사진 넣기" }).click();
    await page.getByTestId("picker-file").setInputFiles([{ name, mimeType: "image/png", buffer: solidPng(w, h) }]);
    await page.getByRole("dialog").getByRole("button", { name: "넣기", exact: true }).click();
  }
  await compose.locator("[aria-multiline=true]").click();
  await page.keyboard.type("사진 두 장");
  await compose.getByRole("button", { name: mobile ? "잇기" : "메모 잇기" }).click();
  const pics = page.getByTestId("memo-entry").last().getByTestId("memo-photo");
  await expect(pics).toHaveCount(2);
  const boxes = await pics.evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return r.width / r.height; }));
  expect(boxes[0]).toBeCloseTo(2, 1);
  expect(boxes[1]).toBeCloseTo(0.5, 1);
  await pics.first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("타래 통째로 지우기 → 목록에서 바로 빠지고 · [되돌리기]로 바로 돌아와요(F9 고칠 것)", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.goto(LIST);
  await become(page, "멤버");
  await expect(page.getByTestId("memo-card").first()).toContainText("가을 산책 이야기");
  await page.getByTestId("memo-card").first().getByText("가을 산책 이야기").click();
  await expect(page.getByTestId("memo-entry")).toHaveCount(4);
  const first = page.getByTestId("memo-entry").first();
  if (mobile) {
    await first.getByRole("button", { name: "메모 메뉴" }).click();
    await page.getByRole("button", { name: /삭제 \(타래 통째로\)/ }).last().click();
  } else {
    await first.getByRole("button", { name: "삭제", exact: true }).click();
  }
  await page.getByRole("alertdialog").getByRole("button", { name: "삭제" }).click();
  await expect(page).toHaveURL(/\/b\/b-memo(\?|$)/);
  await expect(page.getByTestId("memo-card").filter({ hasText: "가을 산책 이야기" })).toHaveCount(0);
  await page.getByTestId("toast").getByRole("button", { name: "되돌리기" }).click();
  await expect(page.getByTestId("memo-card").first()).toContainText("가을 산책 이야기");
});

test("폰: 쓰는 동안 잇는 칸이 자판 바로 위에 붙고 아래 탭은 숨어요 · [B]는 바탕 옆 · 위 메모를 올려 봐도 칸은 그대로 · 글씨는 올라간 메모와 같은 크기(2026-12-06)", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.goto(WALK);
  await become(page, "멤버");
  const compose = page.getByTestId("memo-compose");
  const box = compose.locator("[aria-multiline=true]");
  const entrySize = await page.getByTestId("memo-entry").first().locator("p").first().evaluate((el) => getComputedStyle(el).fontSize);
  expect(await box.evaluate((el) => getComputedStyle(el).fontSize)).toBe(entrySize);
  if (!mobile) {
    await box.click();
    expect(await compose.evaluate((el) => getComputedStyle(el).position)).not.toBe("fixed");
    return;
  }
  expect(await compose.evaluate((el) => getComputedStyle(el).position)).not.toBe("fixed");
  // [B]는 바탕 단추 옆 · 편집기의 자판 위 도구 줄은 없어요
  await expect(compose.getByRole("button", { name: "굵게" })).toBeVisible();
  await expect(page.locator("[data-kbd-bar]")).toBeHidden();
  await box.click();
  await compose.getByRole("button", { name: "굵게" }).click();
  await expect(compose.getByRole("button", { name: "굵게" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("굵은 줄");
  await expect(box.locator("strong")).toHaveText("굵은 줄");
  await compose.getByRole("button", { name: "굵게" }).click();
  expect(await page.evaluate(() => document.activeElement?.getAttribute("role"))).toBe("textbox");
  await page.keyboard.type(" 보면서 쓰고 싶은데".repeat(30));
  expect(await compose.evaluate((el) => getComputedStyle(el).position)).toBe("fixed");
  // 자판 바로 위(시험 브라우저는 자판이 없어 화면 맨 아래) · 아래 탭은 숨음 · [잇기]는 칸 안에서 보여요
  const c = (await compose.boundingBox())!;
  expect(Math.abs(c.y + c.height - page.viewportSize()!.height)).toBeLessThanOrEqual(2);
  await expect(page.getByTestId("bottom-tabs")).toBeHidden();
  await expect(compose.getByRole("button", { name: "잇기" })).toBeInViewport();
  // 긴 글은 칸 안에서 굴러요(보이는 화면의 30%까지)
  const eb = await compose.locator("[class*=editorBox]").evaluate((el) => ({ h: el.clientHeight, sh: el.scrollHeight }));
  expect(eb.h).toBeLessThanOrEqual(Math.ceil(844 * 0.3) + 2);
  expect(eb.sh).toBeGreaterThan(eb.h);
  // 맨 위 메모로 올려도 칸 · 초점은 그대로
  const before = (await compose.boundingBox())!.y;
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.getByTestId("memo-entry").first()).toBeInViewport();
  expect((await compose.boundingBox())!.y).toBe(before);
  expect(await page.evaluate(() => document.activeElement?.getAttribute("role"))).toBe("textbox");
  // 맨 아래로 내리면 마지막 메모가 칸에 안 가려요
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const last = (await page.getByTestId("memo-entry").last().boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual(before + 1);
  // 바탕 고르기를 눌러도 글 칸 초점(= 자판)이 그대로
  await compose.getByRole("button", { name: "바탕색 고르기" }).click();
  expect(await page.evaluate(() => document.activeElement?.getAttribute("role"))).toBe("textbox");
  expect(await horizontalOverflow(page)).toBe(0);
  // 이으면 칸이 제자리로
  await compose.getByRole("button", { name: "잇기" }).click();
  await expect(page.getByTestId("toast")).toContainText("메모를 이었어요");
  await expect.poll(() => compose.evaluate((el) => getComputedStyle(el).position)).not.toBe("fixed");
  await expect(page.getByTestId("bottom-tabs")).toBeVisible();
});
