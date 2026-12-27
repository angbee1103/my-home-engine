import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets } from "./helpers";

/**
 * F17 ① — 슬라이드 배너 · 미니갤러리 · D-day 위젯의 안(시안 8-1 ~ 8-6).
 * 사람마다 보이는 사진 수 · 넘기기 · 설정 › 사진 / 디데이 탭에서 고치면 바로 · 손님에게 디데이 보이기 · 디데이 추가 · 위젯 안에서 바로 고치기.
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC 바탕화면");
const mobileOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "mobile", "모바일만");

const BANNER = '[data-widget-id="w-paper-1"]';
const DDAY = '[data-widget-id="w-paper-4"]';

async function openDrawer(page: Page) {
  await page.getByTestId("menubar").getByRole("button", { name: "위젯", exact: true }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "위젯 서랍" }).click();
  await expect(page.getByTestId("widget-drawer")).toBeVisible();
}

async function openCfg(page: Page, sel: string, tab: string) {
  await page.locator(sel).getByRole("button", { name: "위젯 설정" }).click();
  await page.getByRole("tab", { name: tab }).click();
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

test.describe("슬라이드 배너(PC)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  test("사람마다 보이는 사진 수 — 손님 2 · 멤버 2 3 · 쓴 사람 4 / 넘기기 · 주소가 있는 사진의 [이동]", async ({ page }) => {
    await page.goto("/");
    const b = page.locator(BANNER);
    await expect(b).toContainText("완료 · 1 / 2");
    await b.getByRole("button", { name: "다음 사진" }).first().click();
    await expect(b).toContainText("완료 · 2 / 2");
    // 둘째 사진은 홈 안의 주소가 있어요 → [이동]이 링크
    await expect(b.getByRole("link", { name: "이동" })).toHaveAttribute("href", "/b/b-diary");
    await become(page, "멤버 2");
    await expect(b).toContainText("/ 3");
    await become(page, "멤버");
    await expect(b).toContainText("/ 4");
  });

  test("자동 넘김 멈추기 · 켜기", async ({ page }) => {
    await page.goto("/");
    const b = page.locator(BANNER);
    await b.getByRole("button", { name: "자동 넘김 멈추기" }).click();
    await expect(b.getByRole("button", { name: "자동 넘김 켜기" })).toBeVisible();
    await page.waitForTimeout(5600);
    await expect(b).toContainText("완료 · 1 / 2");
  });

  test("설정 › 사진: 글을 고치면 바로 · 새로 고쳐도 남음 · 빼기는 묻고 알림 + 되돌리기", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, BANNER, "사진");
    const panel = page.getByTestId("banner-content");
    const cap = panel.getByRole("textbox", { name: "1번째 사진 글" });
    await cap.fill("시험 글 하나");
    await expect(page.locator(BANNER)).toContainText("시험 글 하나");
    // 작은 그림을 누르면 홈의 배너가 그 사진으로 + 바꾸기 창(23-F17b 6장) — 취소하면 사진은 그대로
    await panel.getByRole("button", { name: /^3번째 사진 · 눌러서 다른 사진으로 바꾸기/ }).click();
    await expect(page.locator(BANNER)).toContainText("3 / 4");
    await page.getByRole("dialog", { name: "3번째 사진 바꾸기" }).getByRole("button", { name: "취소" }).click();
    await page.waitForTimeout(900);
    await page.reload();
    await expect(page.locator(BANNER)).toContainText("시험 글 하나");
    // 빼기 → 묻기 → 알림 + 되돌리기
    await openDrawer(page);
    await openCfg(page, BANNER, "사진");
    await expect(page.getByTestId("banner-content").getByRole("listitem")).toHaveCount(4);
    await page.getByTestId("banner-content").getByRole("button", { name: "빼기" }).first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "빼기" }).click();
    await expect(page.getByTestId("banner-content").getByRole("listitem")).toHaveCount(3);
    await page.getByRole("button", { name: "되돌리기" }).click();
    await expect(page.getByTestId("banner-content").getByRole("listitem")).toHaveCount(4);
  });

  test("설정 › 사진: 주소 칸은 https · 홈 안 주소만", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, BANNER, "사진");
    const panel = page.getByTestId("banner-content");
    await panel.getByRole("button", { name: "보이는 부분 맞추기 · 링크" }).first().click();
    const link = panel.getByRole("textbox", { name: "1번째 사진 주소" });
    await link.fill("javascript:alert(1)");
    await expect(panel).toContainText("https로 시작하거나");
    await link.fill("https://example.com/");
    await expect(panel).not.toContainText("https로 시작하거나");
  });
});

test.describe("미니갤러리(PC)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  test("사진 탐색기: 직접 올린 사진은 누구나 · 두 번 누르면 크게 보기", async ({ page }) => {
    await page.goto("/");
    await pickTheme(page, /밤 산책/);
    const g = page.locator('[data-widget-id="w-night-1"]');
    await expect(g).toContainText("3개 항목");
    await g.getByRole("button", { name: "2번째 사진" }).click();
    await expect(g).toContainText("3개 항목 · 1개 고름");
    await g.getByRole("button", { name: "2번째 사진" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("앨범 게시판 통째로: 손님은 빈 모습 · 멤버는 사진이 보여요", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await setMain(page, "t-night");
    await openDrawer(page);
    await openCfg(page, '[data-widget-id="w-night-1"]', "사진");
    await page.getByTestId("gallery-content").getByRole("radio", { name: "앨범 게시판 통째로 연동" }).click();
    await page.waitForTimeout(800);
    const g = page.locator('[data-widget-id="w-night-1"]');
    await expect(g).not.toContainText("0개 항목");
    await page.getByRole("button", { name: "서랍 닫기" }).click();
    await become(page, "손님");
    await expect(g).toContainText("보여 줄 사진이 없어요");
    await become(page, "멤버 2");
    await expect(g).not.toContainText("보여 줄 사진이 없어요");
  });

  test("위젯 안 글자는 서랍을 연 동안 바로 고쳐요", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await pickTheme(page, /밤 산책/);
    const g = page.locator('[data-widget-id="w-night-1"]');
    await expect(g.getByRole("textbox", { name: "아래 상태줄 고치기" })).toHaveCount(0);
    await openDrawer(page);
    const stat = g.getByRole("textbox", { name: "아래 상태줄 고치기" });
    await stat.fill("눌러서 보기");
    await page.waitForTimeout(900);
    await page.getByRole("button", { name: "서랍 닫기" }).click();
    await expect(g).toContainText("눌러서 보기");
  });
});

test.describe("D-day(PC)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  test("손님에게 디데이 보이기 — 꺼져 있으면 위젯이 통째로 없고, 켜면 보여요", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(DDAY)).toHaveCount(0);
    await become(page, "주인");
    await expect(page.locator(DDAY)).toContainText("커뮤 시작");
    await openDrawer(page);
    await openCfg(page, DDAY, "디데이");
    const sw = page.getByTestId("guest-dday");
    await expect(sw).not.toBeChecked();
    await sw.check();
    await expect(page.getByText("손님에게 디데이를 보여요")).toBeVisible();
    await page.getByRole("button", { name: "서랍 닫기" }).click();
    await become(page, "손님");
    await expect(page.locator(DDAY)).toContainText("커뮤 시작");
    // 손님에게는 추가 단추가 없어요
    await expect(page.locator(DDAY).getByTestId("dday-add")).toHaveCount(0);
  });

  test("주인: [+ 디데이 추가] → 넘겨서 새 디데이 · 넘기기", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    const d = page.locator(DDAY);
    await expect(d).toContainText("1 / 2");
    await d.getByTestId("dday-add").click();
    await expect(page.getByText(/새 디데이를 넣었어요/)).toBeVisible();
    await d.getByRole("button", { name: "다음" }).click();
    await expect(d).toContainText("새 디데이");
    await expect(d).toContainText("2 / 2");
  });

  test("서랍을 연 동안 이름을 위젯 안에서 바로 고쳐요", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    const d = page.locator(DDAY);
    const name = d.getByRole("textbox", { name: "디데이 이름 고치기" }).nth(1);
    await name.fill("두 번째 이름");
    await name.press("Enter");
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: "서랍 닫기" }).click();
    await expect(d).toContainText("두 번째 이름");
  });

  test("한 장씩으로 바꾸면 하나씩 넘겨요", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, DDAY, "레이아웃·크기");
    await page.getByRole("radio", { name: "한 장씩" }).click();
    const d = page.locator(DDAY);
    await expect(d).toContainText("No.01 / 04");
    await d.getByRole("button", { name: "다음" }).click();
    await expect(d).toContainText("No.02 / 04");
    await expect(d).toContainText("SINCE");
  });
});

/** 디데이 숫자가 한 줄이고 자기 칸 안에 있나 — 넘친 것의 글을 돌려줘요 */
const badNums = (page: Page) =>
  page.locator(DDAY).evaluate((w) =>
    [...w.querySelectorAll<HTMLElement>('[data-testid="dday-num"]')].flatMap((e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      const tops = new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top / 10)));
      const cell = e.closest<HTMLElement>("[data-cell]")!;
      const css = getComputedStyle(cell);
      const right = cell.getBoundingClientRect().right - parseFloat(css.paddingRight);
      const lines = e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight);
      return lines > 1.5 || tops.size > 2 || r.getBoundingClientRect().right > right + 1 ? [`${e.textContent} ${Math.round(r.getBoundingClientRect().right - right)} ${lines.toFixed(1)}줄`] : [];
    }),
  );
/** 2035년으로 — 디데이가 모두 네 자리가 돼요 */
const FAR = new Date("2035-02-01T03:00:00Z");

test("디데이 숫자가 네 자리여도 한 줄 — 모양 셋(PC) · 쌓인 모바일", async ({ page }, info) => {
  await page.clock.setFixedTime(FAR);
  await page.goto("/");
  await become(page, "주인");
  const d = page.locator(DDAY);
  await expect(d.getByTestId("dday-num").first()).toHaveText(/^\d{4}$/);
  expect(await badNums(page)).toEqual([]);
  if (info.project.name !== "pc") return;
  await openDrawer(page);
  await openCfg(page, DDAY, "레이아웃·크기");
  for (const name of ["세로 목록", "한 장씩"]) {
    await page.getByRole("radio", { name }).click();
    await expect(d.getByTestId("dday-num").first()).toContainText(/\d{4}/);
    expect(await badNums(page), name).toEqual([]);
  }
});

test.describe("모바일 홈", () => {
  test.beforeEach(({}, info) => mobileOnly(info));

  test("배너 · 디데이가 쌓여 보이고 가로로 넘치지 않음 · 누르는 자리 44px", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await expect(page.locator(BANNER)).toContainText("/ 4");
    await expect(page.locator(DDAY)).toContainText("D+");
    expect(await horizontalOverflow(page)).toBe(0);
    const small = (await smallTargets(page)).filter((t) => t.text && /사진|디데이|이전|다음|이동|뒤로|앞으로|처음|멈춤|재생/.test(t.text));
    expect(small).toEqual([]);
  });

  test("손님: 배너는 사진 둘 · 디데이는 없음", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(BANNER)).toContainText("/ 2");
    await expect(page.locator(DDAY)).toHaveCount(0);
  });
});
