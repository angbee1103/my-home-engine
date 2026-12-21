import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets } from "./helpers";

/**
 * F17 ② — 캘린더 위젯(시안 8-7 · 8-8) · 손님에게 일정 보이기(D4 5-5).
 * 손님 쪽은 달력 그대로(일정 · 스티커 · 개수 없음 · 날짜를 눌러도 창이 안 열림) · 멤버는 보기만 · 주인 쪽은 그날 보기에서 일정 · 스티커,
 * 설정 › 일정 · 보기 · 스티커 · 사진.
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC 바탕화면");
const mobileOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "mobile", "모바일만");

const CAL = '[data-widget-id="w-paper-3"]';

async function openDrawer(page: Page) {
  await page.getByTestId("menubar").getByRole("button", { name: "위젯", exact: true }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "위젯 서랍" }).click();
  await expect(page.getByTestId("widget-drawer")).toBeVisible();
}

async function openCfg(page: Page, tab: string) {
  await page.locator(CAL).getByRole("button", { name: "위젯 설정" }).click();
  await page.getByRole("tab", { name: tab, exact: true }).click();
}

async function setLayout(page: Page, label: string) {
  await openDrawer(page);
  await openCfg(page, "레이아웃·크기");
  await page.getByRole("radio", { name: label, exact: true }).click();
  await expect(page.getByText(new RegExp(`레이아웃을 ${label}`))).toBeVisible();
  await page.getByRole("button", { name: "서랍 닫기" }).click();
}

/** 이달의 오늘 날짜 글자(홈 시간대 = 시험 브라우저 시간대 Asia/Seoul) */
async function today(page: Page): Promise<string> {
  return page.evaluate(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()));
}

test.describe("캘린더(PC)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  test("손님: 달력 그대로 · 일정 · 스티커 · \"이달 일정\" 줄 없음 · 날짜를 눌러도 창이 안 열림 / 멤버: 보기만", async ({ page }) => {
    await page.goto("/");
    const c = page.locator(CAL);
    await expect(c.getByTestId("cal-body")).toHaveAttribute("data-visible", "0");
    await expect(c.getByTestId("cal-grid")).toBeVisible();
    await expect(c.getByTestId("cal-count")).toHaveCount(0);
    await expect(c.getByTestId("cal-sticker")).toHaveCount(0);
    await expect(c.locator("button[data-dk]")).toHaveCount(0);
    expect(await c.innerText()).not.toContain("CANARY");
    // 아래 줄은 그대로(달 넘기기)
    await c.getByRole("button", { name: "다음 달" }).click();
    await c.getByRole("button", { name: "오늘" }).click();

    await become(page, "멤버 2");
    await expect(c.getByTestId("cal-body")).toHaveAttribute("data-visible", "1");
    await expect(c.getByTestId("cal-count")).toContainText("이달 일정");
    await expect(c.getByTestId("cal-sticker").first()).toBeVisible();
    await c.locator("button[data-ev]").first().click();
    const sheet = c.getByTestId("cal-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId("cal-sheet-item").first()).toBeVisible();
    await expect(sheet.getByRole("button", { name: "일정 추가" })).toHaveCount(0);
    await expect(sheet.getByRole("button", { name: "이 일정 고치기" })).toHaveCount(0);
    await expect(c.getByTestId("cal-add-today")).toHaveCount(0);
  });

  test("주인: 그날 보기 → 일정 추가(멤버에게도) → 편집 → 지우기는 묻고 알림 + 되돌리기", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    const c = page.locator(CAL);
    const t = await today(page);
    await c.getByTestId("cal-add-today").click();
    await expect(page.getByText("오늘 날짜에 일정을 넣어요")).toBeVisible();
    const sheet = c.getByTestId("cal-sheet");
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "일정 추가" }).click();
    await sheet.getByRole("textbox", { name: "일정 이름" }).fill("시험 일정");
    await sheet.getByRole("radio", { name: "알림 멤버에게도" }).click();
    await sheet.getByRole("button", { name: "저장" }).click();
    await expect(page.getByText("저장했어요 · 멤버에게도 알림이 가요")).toBeVisible();
    const row = sheet.getByTestId("cal-sheet-item").filter({ hasText: "시험 일정" });
    await expect(row).toContainText("멤버에게도");
    await expect(c.locator(`button[data-dk="${t}"]`)).toHaveAttribute("aria-label", /일정 \d+개/);
    // 편집 → 이름 바꾸기
    await row.getByRole("button", { name: "이 일정 고치기" }).click();
    await sheet.getByRole("textbox", { name: "일정 이름" }).fill("바꾼 일정");
    await sheet.getByRole("button", { name: "저장" }).click();
    await expect(sheet.getByTestId("cal-sheet-item").filter({ hasText: "바꾼 일정" })).toBeVisible();
    // 지우기 → 묻기 → 알림 + 되돌리기
    await sheet.getByTestId("cal-sheet-item").filter({ hasText: "바꾼 일정" }).getByRole("button", { name: "이 일정 고치기" }).click();
    await sheet.getByRole("button", { name: "이 일정 지우기" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "지우기" }).click();
    await expect(sheet.getByTestId("cal-sheet-item").filter({ hasText: "바꾼 일정" })).toHaveCount(0);
    await page.getByRole("button", { name: "되돌리기" }).click();
    await expect(sheet.getByTestId("cal-sheet-item").filter({ hasText: "바꾼 일정" })).toBeVisible();
  });

  test("기간 일정은 칸마다 · 끝나는 날 안내 · 스티커 붙이고 떼기", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    const c = page.locator(CAL);
    const t = await today(page);
    const ym = t.slice(0, 7);
    await c.locator(`button[data-dk="${ym}-08"]`).click();
    const sheet = c.getByTestId("cal-sheet");
    await sheet.getByRole("button", { name: "일정 추가" }).click();
    await sheet.getByRole("textbox", { name: "일정 이름" }).fill("사흘 일정");
    await sheet.getByLabel("끝나는 날 (비우면 하루만)").fill(`${ym}-10`);
    await expect(sheet).toContainText("8일부터 3일 동안 칸마다 같은 일정이 보여요.");
    await sheet.getByRole("button", { name: "저장" }).click();
    await expect(page.getByText("저장했어요", { exact: true })).toBeVisible();
    await c.locator(`button[data-dk="${ym}-09"]`).click();
    await expect(c.getByTestId("cal-sheet").getByTestId("cal-sheet-item").filter({ hasText: "사흘 일정" })).toContainText(".8 ~");
    // 스티커
    await c.getByTestId("cal-sheet").getByRole("button", { name: "스티커", exact: true }).click();
    await c.getByTestId("cal-sheet").getByRole("button", { name: "별 스티커 붙이기" }).click();
    await expect(page.getByText("스티커를 붙였어요")).toBeVisible();
    await expect(c.locator(`button[data-dk="${ym}-09"]`).getByTestId("cal-sticker")).toBeVisible();
    await c.getByTestId("cal-sheet").getByRole("button", { name: "떼기" }).click();
    await expect(c.locator(`button[data-dk="${ym}-09"]`).getByTestId("cal-sticker")).toHaveCount(0);
  });

  test("달 넘기기 · 연도 고르기 · 오늘 · 앞뒤 달 날짜를 누르면 그 달로", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    const c = page.locator(CAL);
    const t = await today(page);
    const y = Number(t.slice(0, 4));
    const m = Number(t.slice(5, 7));
    const label = (yy: number, mm: number) => `${yy}년 ${mm}월`;
    await expect(c.getByRole("button", { name: `연도 고르기 · ${label(y, m)}` })).toBeVisible();
    await c.getByRole("button", { name: "다음 달" }).click();
    const ny = m === 12 ? y + 1 : y;
    const nm = m === 12 ? 1 : m + 1;
    await expect(c.getByRole("button", { name: `연도 고르기 · ${label(ny, nm)}` })).toBeVisible();
    await c.getByRole("button", { name: /^연도 고르기 · / }).click();
    await c.getByRole("button", { name: `${ny + 3}년` }).click();
    await expect(c.getByRole("button", { name: `연도 고르기 · ${label(ny + 3, nm)}` })).toBeVisible();
    await c.getByRole("button", { name: "오늘" }).click();
    await expect(c.getByRole("button", { name: `연도 고르기 · ${label(y, m)}` })).toBeVisible();
    // 앞 달의 날짜 칸(흐린 칸)을 누르면 그 달로
    const out = c.locator("button[data-out]").first();
    if (await out.count()) {
      await out.click();
      await expect(c.getByRole("button", { name: `연도 고르기 · ${label(y, m)}` })).toHaveCount(0);
    }
  });

  test("설정 › 보기: 손님에게 일정 보이기 → 손님도 일정(보기만) · 주 시작 월요일", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, "보기");
    const sw = page.getByTestId("guest-calendar");
    await expect(sw).not.toBeChecked();
    await sw.check();
    await expect(page.getByText("손님에게 일정을 보여요")).toBeVisible();
    await page.getByRole("radio", { name: "월요일" }).click();
    await page.waitForTimeout(700);
    await page.getByRole("button", { name: "서랍 닫기" }).click();
    const c = page.locator(CAL);
    await expect(c.getByTestId("cal-grid")).toContainText(/^\s*\d+\s*월/);
    await become(page, "손님");
    await expect(c.getByTestId("cal-body")).toHaveAttribute("data-visible", "1");
    await expect(c.getByTestId("cal-count")).toBeVisible();
    // 손님은 보기만
    await c.locator("button[data-ev]").first().click();
    await expect(c.getByTestId("cal-sheet").getByRole("button", { name: "일정 추가" })).toHaveCount(0);
  });

  test("설정 › 스티커: 고르고 날짜를 누르면 붙음 · 그만 붙이기 / 설정 › 일정: 줄마다 바로 고치기", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    const t = await today(page);
    const ym = t.slice(0, 7);
    await openDrawer(page);
    await openCfg(page, "스티커");
    const panel = page.getByTestId("cal-stickers");
    // 내 스티커 = 보관함의 예시 넷(F19 — 스티커 보관함 위젯과 같이 씀)
    await expect(panel).toContainText("기본 5개 + 내 스티커 4개");
    await panel.getByRole("button", { name: "하트 스티커 고르기" }).click();
    await expect(panel).toContainText("이제 날짜를 누르면 이 스티커가 붙어요.");
    await page.locator(CAL).locator(`button[data-dk="${ym}-16"]`).click();
    await expect(page.getByText("스티커를 붙였어요")).toBeVisible();
    await expect(page.locator(CAL).locator(`button[data-dk="${ym}-16"]`).getByTestId("cal-sticker")).toBeVisible();
    await panel.getByRole("button", { name: "그만 붙이기" }).click();
    await expect(panel).not.toContainText("이제 날짜를 누르면");
    // 일정 탭: 이달 일정 줄 · 이름 고치기
    await page.getByRole("tab", { name: "일정", exact: true }).click();
    const ev = page.getByTestId("cal-events");
    await expect(ev).toContainText(/일정 · \d+개/);
    const first = ev.getByTestId("cal-event-row").first().getByRole("textbox", { name: "일정 이름" });
    await first.fill("패널에서 바꾼 이름");
    await first.blur();
    await page.getByRole("button", { name: "서랍 닫기" }).click();
    await page.locator(CAL).locator("button[data-ev]").first().click();
    await expect(page.locator(CAL).getByTestId("cal-sheet")).toBeVisible();
    await expect(page.locator(CAL)).toContainText("패널에서");
  });

  test("레이아웃 여섯이 다 그려지고 · 플래너 이달 메모는 주인이 적고 멤버는 읽기만", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    const c = page.locator(CAL);
    for (const l of ["포스터", "달력 한 장", "포토 캘린더", "사진 위 달력", "플래너"]) {
      await setLayout(page, l);
      await expect(c.getByTestId("cal-grid")).toBeVisible();
    }
    const memo = c.getByTestId("cal-memo");
    await expect(memo).toHaveValue(/이달에 할 것/);
    await memo.fill("주인이 적은 메모");
    await memo.blur();
    await expect(page.getByText("이달 메모를 저장했어요")).toBeVisible();
    await page.reload();
    await expect(c.locator("textarea")).toHaveCount(1);
    await expect(c.getByTestId("cal-memo")).toHaveValue("주인이 적은 메모");
    await become(page, "멤버");
    await expect(c.getByTestId("cal-memo")).toHaveText("주인이 적은 메모");
    await expect(c.locator("textarea")).toHaveCount(0);
    await become(page, "손님");
    await expect(c.getByTestId("cal-memo")).toHaveText("");
    expect(await horizontalOverflow(page)).toBe(0);
  });
});

test.describe("캘린더(모바일 홈)", () => {
  test.beforeEach(({}, info) => mobileOnly(info));

  test("쌓여 보이고 가로로 넘치지 않음 · 주인: 날짜 칸 · 아래 줄 단추 44px · 그날 보기", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    const c = page.locator(CAL);
    await expect(c.getByTestId("cal-grid")).toBeVisible();
    expect(await horizontalOverflow(page)).toBe(0);
    await c.locator("button[data-ev]").first().click();
    await expect(c.getByTestId("cal-sheet")).toBeVisible();
    expect(await horizontalOverflow(page)).toBe(0);
    expect(await c.locator("button[data-dk]").count()).toBeGreaterThan(27);
    const small = (await smallTargets(page)).filter((t) => /^\d{1,2}$|이전 달|다음 달|오늘|일정|연도|닫기|스티커/.test(t.text));
    expect(small).toEqual([]);
  });

  test("손님: 일정 없이 달력만", async ({ page }) => {
    await page.goto("/");
    const c = page.locator(CAL);
    await expect(c.getByTestId("cal-grid")).toBeVisible();
    await expect(c.getByTestId("cal-body")).toHaveAttribute("data-visible", "0");
    expect(await c.innerText()).not.toContain("CANARY");
  });
});
