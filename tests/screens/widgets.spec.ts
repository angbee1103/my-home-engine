import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow } from "./helpers";

/**
 * F16 — 위젯 틀과 서랍(시안 8-27 · 8-28 · 7-3 · 7-4).
 * 누가 서랍을 여나 · 옮기고 닫을 때 묻기 · 저장 · 지난 배치 · 색 다섯 줄(안 쓰는 줄은 흐리게) · 메뉴 "위젯 ▾" · 모바일 위젯 탭 · 아이콘 꾸미기.
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC 바탕화면");
const mobileOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "mobile", "모바일만");

/** 화면 아래 "보는 사람" 도구(확인용)에 가려질 수 있는 버튼은 키보드로 눌러요 */
async function press(loc: ReturnType<Page["locator"]>) {
  await loc.focus();
  await loc.press("Enter");
}

/** 화면을 굴린 만큼 더한 세로 자리(위젯 안이 생겨 키가 커지면서 — F17 — 옮기는 동안 화면이 조금 굴러갈 수 있어요) */
async function pageY(page: Page, loc: ReturnType<Page["locator"]>): Promise<number> {
  const b = (await loc.boundingBox())!;
  return Math.round(b.y + (await page.evaluate(() => window.scrollY)));
}

async function widgetMenu(page: Page) {
  await page.getByTestId("menubar").getByRole("button", { name: "위젯", exact: true }).click();
  return page.getByRole("menu");
}

async function openDrawer(page: Page) {
  const menu = await widgetMenu(page);
  await menu.getByRole("menuitem", { name: "위젯 서랍" }).click();
  await expect(page.getByTestId("widget-drawer")).toBeVisible();
  // 시험 도구가 메뉴 칸을 누를 때 바탕화면이 길면 아래로 내려 버려요(키보드로 열면 안 내려가요). 위로 되돌려요.
  await page.evaluate(() => window.scrollTo(0, 0));
}

test.describe("바탕화면 위젯(PC)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  test("사람마다: 손님 · 멤버는 서랍이 없고 디데이는 멤버부터 · 주인 · 공동 작성자는 서랍", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("widget-desk")).toBeVisible();
    const cases: [string, boolean, boolean][] = [
      ["손님", false, false],
      ["승인 대기", false, false],
      ["세계 전용 멤버", false, false],
      ["멤버", false, true],
      ["공동 작성자", true, true],
      ["주인", true, true],
    ];
    for (const [who, drawer, dday] of cases) {
      await become(page, who);
      await expect(page.locator('[data-widget-id="w-paper-1"]'), who).toBeVisible();
      await expect(page.locator('[data-widget-id="w-paper-4"]'), `${who} 디데이`).toHaveCount(dday ? 1 : 0);
      // 넣어 둔 위젯은 바탕화면에 없어요
      await expect(page.locator('[data-widget-id="w-paper-8"]')).toHaveCount(0);
      const menu = await widgetMenu(page);
      await expect(menu.getByRole("menuitem", { name: "위젯 서랍" }), who).toHaveCount(drawer ? 1 : 0);
      await page.keyboard.press("Escape");
    }
  });

  test("잠깐 닫기(×) → 메뉴에서 다시 열기", async ({ page }) => {
    await page.goto("/");
    const banner = page.locator('[data-widget-id="w-paper-1"]');
    await banner.getByRole("button", { name: "닫기" }).click();
    await expect(banner).toHaveCount(0);
    const menu = await widgetMenu(page);
    await menu.getByRole("menuitem", { name: "배너 다시 열기" }).click();
    await expect(banner).toBeVisible();
  });

  test("서랍이 꺼져 있어도 누구나 옮기고 크기를 바꿔요 · 내 화면에서만 · 새로고침 / [원래 배치로]면 원래대로", async ({ page }) => {
    await page.goto("/");
    const banner = page.locator('[data-widget-id="w-paper-1"]');
    await expect(banner).toBeVisible();
    const start = (await banner.boundingBox())!;
    // 옮기기(손님)
    await page.mouse.move(start.x + start.width * 0.6, start.y + 12);
    await page.mouse.down();
    await page.mouse.move(start.x + start.width * 0.6 + 60, start.y + 320, { steps: 6 });
    await page.mouse.up();
    const moved = (await banner.boundingBox())!;
    expect(moved.y).toBeGreaterThan(start.y + 250);
    // 크기(오른쪽 아래 모서리) — 가로세로가 같이 커져요
    const rz = (await banner.getByTestId("widget-resize").boundingBox())!;
    await page.mouse.move(rz.x + rz.width / 2, rz.y + rz.height / 2);
    await page.mouse.down();
    await page.mouse.move(rz.x + rz.width / 2 + 120, rz.y + rz.height / 2, { steps: 6 });
    await page.mouse.up();
    const big = (await banner.boundingBox())!;
    expect(big.width).toBeGreaterThan(moved.width + 100);
    expect(big.height).toBeGreaterThan(moved.height + 60);
    // 메뉴의 [원래 배치로]
    const menu = await widgetMenu(page);
    await menu.getByRole("menuitem", { name: /원래 배치로/ }).click();
    expect(await pageY(page, banner)).toBe(Math.round(start.y));
    expect(Math.round((await banner.boundingBox())!.width)).toBe(Math.round(start.width));
    // 다시 옮기고 새로고침하면 원래대로
    await page.mouse.move(start.x + start.width * 0.6, start.y + 12);
    await page.mouse.down();
    await page.mouse.move(start.x + start.width * 0.6 + 60, start.y + 320, { steps: 6 });
    await page.mouse.up();
    await page.reload();
    await expect(banner).toBeVisible();
    expect(await pageY(page, banner)).toBe(Math.round(start.y));
  });

  test("주인이 내 화면에서 옮긴 뒤 서랍을 열면 원래 배치가 보여요", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    const banner = page.locator('[data-widget-id="w-paper-1"]');
    const start = (await banner.boundingBox())!;
    await page.mouse.move(start.x + start.width * 0.6, start.y + 12);
    await page.mouse.down();
    await page.mouse.move(start.x + start.width * 0.6 + 60, start.y + 320, { steps: 6 });
    await page.mouse.up();
    expect((await banner.boundingBox())!.y).toBeGreaterThan(start.y + 250);
    await openDrawer(page);
    expect(await pageY(page, banner)).toBe(Math.round(start.y));
  });

  test("서랍: 옮기고 닫으면 묻기 → 원래대로 / 저장 → 지난 배치 1", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    const banner = page.locator('[data-widget-id="w-paper-1"]');
    const before = (await banner.boundingBox())!;
    const drag = async () => {
      const b = (await banner.boundingBox())!;
      await page.mouse.move(b.x + b.width * 0.6, b.y + 12);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width * 0.6 + 80, b.y + 300, { steps: 6 });
      await page.mouse.up();
    };
    await drag();
    expect((await banner.boundingBox())!.y).toBeGreaterThan(before.y + 100);
    await page.getByRole("button", { name: "서랍 닫기" }).click();
    const ask = page.getByTestId("drawer-ask");
    await expect(ask).toContainText("배치를 바꿨어요");
    await ask.getByRole("button", { name: "원래대로" }).click();
    await expect(page.getByTestId("widget-drawer")).toHaveCount(0);
    expect(Math.round((await banner.boundingBox())!.y)).toBe(Math.round(before.y));

    await openDrawer(page);
    await drag();
    await page.getByRole("button", { name: "서랍 닫기" }).click();
    await page.getByTestId("drawer-ask").getByRole("button", { name: "저장" }).click();
    await expect(page.getByTestId("toast")).toContainText("배치를 저장했어요");
    // 손님에게도 저장한 자리로
    await become(page, "손님");
    expect((await banner.boundingBox())!.y).toBeGreaterThan(before.y + 100);
    await become(page, "주인");
    await openDrawer(page);
    await expect(page.getByRole("button", { name: /지난 배치 1/ })).toBeVisible();
  });

  test("서랍 탭: 넣어 둔 위젯 꺼내기 · 새 위젯 · 접기 / 펼치기", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await page.getByRole("tab", { name: /^넣어 둔 위젯/ }).click();
    await page.getByRole("button", { name: "미니갤러리 꺼내기" }).click();
    await expect(page.locator('[data-widget-id="w-paper-8"]')).toBeVisible();
    await page.getByRole("tab", { name: /^새 위젯/ }).click();
    await page.getByRole("radio", { name: /흐르는 공지/ }).click();
    await page.getByRole("button", { name: "새 위젯 꺼내기" }).click();
    await expect(page.getByTestId("toast")).toContainText("꺼냈어요");
    await page.getByRole("button", { name: "서랍 접기 (편집은 계속)" }).click();
    await expect(page.getByTestId("drawer-mini")).toBeVisible();
    await page.getByRole("button", { name: "서랍 펼치기" }).click();
    await expect(page.getByTestId("widget-drawer")).toBeVisible();
  });

  test("색: 따로 정하기 · 안 쓰는 줄은 흐리게 + 까닭 · 컬러 세트 적용", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await openDrawer(page);
    await page.getByRole("button", { name: "배너 설정" }).click();
    await page.getByRole("tab", { name: "색" }).click();
    const drawer = page.getByTestId("widget-drawer");
    await expect(drawer.getByText("이 모양에는 이 색을 쓰는 곳이 없어요")).toHaveCount(1); // 배너 · 브라우저 창은 포인트를 안 써요
    await drawer.getByRole("button", { name: "밤 창문 색 세트를 이 위젯에 적용" }).click();
    await expect(page.getByTestId("toast")).toContainText("밤 창문 세트를 적용했어요");
    await expect(drawer.getByRole("radio", { name: "이 위젯만 따로 정하기" })).toHaveAttribute("aria-checked", "true");
    await expect(drawer.getByLabel("배경 색 코드")).toHaveValue("#1f1f22");
  });

  test("아이콘 꾸미기: 서랍을 연 동안 폴더를 누르면 아이콘 창", async ({ page }) => {
    await page.goto("/");
    await become(page, "주인");
    await expect(page.getByRole("button", { name: "아이콘 꾸미기" })).toHaveCount(0);
    await openDrawer(page);
    await press(page.getByRole("button", { name: "아이콘 꾸미기" }));
    await page.getByTestId("folders").getByRole("button", { name: "일기" }).click();
    await expect(page.getByTestId("icon-dialog")).toBeVisible();
    await expect(page.getByRole("radio", { name: /폴더 \(기본\)/ })).toHaveAttribute("aria-checked", "true");
  });
});

test.describe("모바일 홈 · 위젯 탭", () => {
  test.beforeEach(({}, info) => mobileOnly(info));

  test("홈 탭에 쌓이고 · 나머지는 위젯 탭에서 · 옆으로 안 넘쳐요", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("widget-stack")).toBeVisible();
    await expect(page.getByTestId("widget-stack").locator('[data-widget-id="w-paper-5"]')).toHaveCount(0); // 할 일은 모바일 홈에서 꺼 둠
    await page.getByRole("link", { name: /위젯 .*개 더 있음/ }).click();
    await expect(page.getByTestId("mobile-widgets")).toBeVisible();
    await expect(page.getByTestId("mobile-widgets-owner")).toHaveCount(0);
    await page.getByRole("button", { name: "할 일 열기" }).click();
    await expect(page.getByTestId("mobile-widgets").locator('[data-widget-id="w-paper-5"]')).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  test("주인: 위젯 탭의 [위젯 서랍] → 아래 서랍 · [홈 아이콘 꾸미기]", async ({ page }) => {
    await page.goto("/?tab=widgets");
    await become(page, "주인");
    const owner = page.getByTestId("mobile-widgets-owner");
    await owner.getByRole("button", { name: /위젯 서랍/ }).click();
    await expect(page.getByTestId("widget-drawer")).toBeVisible();
    await page.getByRole("tab", { name: /^모바일 홈/ }).click();
    await page.getByRole("button", { name: "할 일 모바일 · 숨김" }).click();
    await page.getByRole("button", { name: "서랍 닫기" }).click();
    await press(page.getByTestId("drawer-ask").getByRole("button", { name: "저장" }));
    await expect(page.getByTestId("toast")).toContainText("배치를 저장했어요");
    await page.goto("/");
    await expect(page.getByTestId("widget-stack").locator('[data-widget-id="w-paper-5"]')).toBeVisible();
    await page.goto("/?tab=widgets");
    await page.getByTestId("mobile-widgets-owner").getByRole("button", { name: "홈 아이콘 꾸미기" }).click();
    await expect(page.getByRole("button", { name: "꾸미기 끝" })).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });
});
