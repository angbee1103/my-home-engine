import { expect, test, type Page } from "@playwright/test";
import { become } from "./helpers";

/**
 * F17 ② 확인 뒤 고친 것(23-F17b 6장):
 * 배너 — 사진을 눌러도 주소가 열림 · 작은 그림을 누르면 다른 사진으로 바꾸기 · 주소 다듬기 /
 * 미니갤러리 — 골라 넣은 사진의 보이는 부분 맞추기 /
 * 캘린더 — 스티커 크기 · 자리 · 글꼴은 테마를 따라감 · 앨범에서 달마다(태그 없이) · 공휴일 표(설날).
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC 바탕화면");
const BANNER = '[data-widget-id="w-paper-1"]';
const CAL = '[data-widget-id="w-paper-3"]';
const GAL = '[data-widget-id="w-night-1"]';

async function openDrawer(page: Page) {
  await page.getByTestId("menubar").getByRole("button", { name: "위젯", exact: true }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "위젯 서랍" }).click();
  await expect(page.getByTestId("widget-drawer")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
}

async function openCfg(page: Page, sel: string, tab: string) {
  await page.locator(sel).getByRole("button", { name: "위젯 설정" }).click();
  await page.getByRole("tab", { name: tab, exact: true }).click();
}

async function setLayout(page: Page, sel: string, label: string) {
  await openDrawer(page);
  await openCfg(page, sel, "레이아웃·크기");
  await page.getByRole("radio", { name: label, exact: true }).click();
  await expect(page.getByText(new RegExp(`레이아웃을 ${label}`))).toBeVisible();
  await page.getByRole("button", { name: "서랍 닫기" }).click();
}

/** 준비: 대표 테마를 바꾸고 다시 열어요(가짜 자료) — 테마를 누르는 것은 서랍을 안 열었으면 내 화면에서만이라서(2026-12-28) */
async function setMain(page: Page, id: string) {
  await page.evaluate((t) => {
    const k = Object.keys(localStorage).find((x) => x.endsWith("v2.fake.db"))!;
    const d = JSON.parse(localStorage.getItem(k)!);
    d.home_public.main_theme = t;
    localStorage.setItem(k, JSON.stringify(d));
  }, id);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", id);
}

async function pickTheme(page: Page, name: RegExp) {
  await page.getByTestId("menubar").getByRole("button", { name: "테마", exact: true }).click();
  await page.getByRole("menuitemradio", { name }).click();
}

test.describe("배너 · 미니갤러리 · 캘린더 고침(PC)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  test("배너: 주소가 있는 사진은 사진을 눌러도 열려요(손님) · 세로 탐색기는 [열기]", async ({ page }) => {
    await page.goto("/");
    const b = page.locator(BANNER);
    await b.getByRole("button", { name: "다음 사진" }).first().click();
    await b.getByTestId("banner-pic-link").click();
    await expect(page).toHaveURL(/\/b\/b-diary/);

    await page.goto("/");
    await become(page, "주인");
    await setLayout(page, BANNER, "세로 탐색기");
    await expect(b.getByTestId("banner-open")).toHaveCount(0); // 첫 사진은 주소가 없어요
    await b.getByRole("button", { name: "다음 사진" }).first().click();
    await b.getByTestId("banner-open").click();
    await expect(page).toHaveURL(/\/b\/b-diary/);
  });

  test("배너 설정: 작은 그림을 누르면 바꾸기 창 · 주소 앞이 빠져도 https를 붙여 저장 · 서랍을 연 동안은 링크로 안 넘어가요", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, BANNER, "사진");
    await page.getByRole("button", { name: /^1번째 사진 · 눌러서 다른 사진으로 바꾸기/ }).click();
    await expect(page.getByRole("dialog", { name: "1번째 사진 바꾸기" })).toBeVisible();
    await page.getByRole("dialog", { name: "1번째 사진 바꾸기" }).getByRole("button", { name: "취소" }).click();
    await page.getByRole("button", { name: "보이는 부분 맞추기 · 링크" }).first().click();
    const link = page.getByRole("textbox", { name: "1번째 사진 주소" });
    await link.fill("www.example.com/page");
    await expect(page.getByText("이렇게 저장해요 · https://www.example.com/page")).toBeVisible();
    await page.waitForTimeout(800);
    await expect(page.locator(BANNER).getByTestId("banner-pic-link")).toHaveCount(0); // 편집 중
    await page.getByRole("button", { name: "서랍 닫기" }).click();
    const pic = page.locator(BANNER).getByTestId("banner-pic-link");
    await expect(pic).toHaveAttribute("href", "https://www.example.com/page");
    await expect(pic).toHaveAttribute("target", "_blank");
    await expect(pic).toHaveAttribute("rel", "noopener noreferrer");
  });

  test("미니갤러리: 골라 넣은 사진마다 전체 보이기 · 확대 — 손님에게도 그 모습", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await setMain(page, "t-night");
    await openDrawer(page);
    await openCfg(page, GAL, "사진");
    await page.getByRole("button", { name: "보이는 부분 맞추기" }).first().click();
    const fit = page.getByTestId("gallery-fit");
    await fit.getByRole("radio", { name: "전체 보이기" }).click();
    await page.waitForTimeout(800);
    const first = page.locator(GAL).getByTestId("widget-pic").first();
    await expect(first).toHaveCSS("background-size", "contain");
    await page.getByRole("button", { name: "서랍 닫기" }).click();
    await become(page, "손님");
    await expect(page.locator(GAL).getByTestId("widget-pic").first()).toHaveCSS("background-size", "contain");
  });

  test("캘린더: 붙인 스티커 크기 · 자리 — 바로 바뀌고 새로 고쳐도 남아요 · [처음 크기 · 자리로]", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    const c = page.locator(CAL);
    const ym = await page.evaluate(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()).slice(0, 7));
    await c.getByRole("button", { name: new RegExp(`^${ym}-27`) }).click();
    await c.getByTestId("cal-sheet").getByRole("button", { name: "스티커", exact: true }).click();
    const look = c.getByTestId("cal-sticker-look");
    const size = look.getByRole("slider", { name: "크기" });
    await size.fill("250");
    const stk = c.locator('[data-testid="cal-sticker"][data-k="heart"]');
    await expect(stk).toHaveAttribute("style", /--ss: 2\.5/);
    await look.getByRole("slider", { name: "좌우" }).fill("20");
    await expect(stk).toHaveAttribute("style", /--sdx: -60%/);
    await page.waitForTimeout(900);
    await page.reload();
    await expect(page.locator(CAL).locator('[data-testid="cal-sticker"][data-k="heart"]')).toHaveAttribute("style", /--ss: 2\.5.*--sdx: -60%/);
    await page.locator(CAL).getByRole("button", { name: new RegExp(`^${ym}-27`) }).click();
    await page.locator(CAL).getByTestId("cal-sheet").getByRole("button", { name: "스티커", exact: true }).click();
    await page.locator(CAL).getByRole("button", { name: "처음 크기 · 자리로" }).click();
    await expect(page.locator(CAL).locator('[data-testid="cal-sticker"][data-k="heart"]')).toHaveAttribute("style", /--ss: 1;/);
  });

  test("캘린더: 플래너 글꼴은 테마의 본문 · 제목 글꼴 · 앨범에서 달마다는 태그 없이도 사진 · 설날", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await setLayout(page, CAL, "플래너");
    const c = page.locator(CAL);
    const fontOf = (v: string) =>
      page.evaluate((v) => {
        const el = document.createElement("span");
        el.style.fontFamily = `var(${v})`;
        document.body.append(el);
        const f = getComputedStyle(el).fontFamily;
        el.remove();
        return f;
      }, v);
    const body = await fontOf("--font-body");
    const title = await fontOf("--font-title");
    // 이달 메모(예전엔 손글씨 글꼴) · 날짜 숫자 = 본문 글꼴 · 큰 달 이름 = 제목 글꼴
    await expect(c.getByTestId("cal-body").locator("textarea").first()).toHaveCSS("font-family", body);
    await expect(c.getByTestId("cal-body").locator("[class*='_vm']").first()).toHaveCSS("font-family", title);

    await setLayout(page, CAL, "포토 캘린더");
    await expect(c.getByTestId("cal-photo")).not.toHaveAttribute("data-empty", "1");
    await openDrawer(page);
    await openCfg(page, CAL, "사진");
    await expect(page.getByTestId("cal-album-now")).toContainText("볼 수 있는 사진");
    await page.getByRole("radio", { name: "달마다 직접 넣기" }).click();
    await page.waitForTimeout(600);
    await expect(c.getByTestId("cal-photo")).not.toHaveAttribute("data-empty", "1");
    await page.getByRole("button", { name: "서랍 닫기" }).click();

    // 2027년 2월 7일 = 설날
    for (let i = 0; i < 26 && !(await c.getByRole("button", { name: /^2027-02-07/ }).count()); i++) {
      const cur = (await c.getByRole("button", { name: /연도 고르기/ }).innerText()).replace(/\D+/g, " ").trim().split(" ").map(Number);
      await c.getByRole("button", { name: cur[0]! * 12 + cur[1]! < 2027 * 12 + 2 ? "다음 달" : "이전 달" }).click();
    }
    await c.getByRole("button", { name: /^2027-02-07/ }).click();
    await expect(c.getByTestId("cal-sheet")).toContainText("설날");
  });
});
