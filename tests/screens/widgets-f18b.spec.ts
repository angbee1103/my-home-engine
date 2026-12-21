import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets } from "./helpers";

/**
 * F18 ② — 흐르는 공지 · 배너창(시안 8-13 · 8-14 · 8-19 · 8-20).
 * 공지: 상단 띠는 메뉴줄 바로 아래 홈 폭 가득 · 바탕화면에 붙인 테이프는 처음엔 기울지 않고(0° — 확정 2026-12-13) 끌어 옮기면 링크가 안 열림 · 링크 공지는 그 글로.
 * 배너창: 누구나 배너 · 주소를 보고 바깥 주소는 새 창 안전 설정 · [코드 복사] · 주인만 서랍에서 걸고 고치고 빼기(묻기 → 알림 + 되돌리기).
 * 동작 줄이기: 흐르지 않아요.
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC 바탕화면");
const mobileOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "mobile", "모바일만");

const BAND = "[data-testid=home-bands]";
const LINKS = "[data-testid=links-widget]";

/** 봄 나들이 테마를 대표로(예시 공지 · 배너창이 있는 테마) — 이 기기의 가짜 자료만 바꿔요 */
async function springHome(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => Object.keys(localStorage).some((x) => x.endsWith("v2.fake.db")));
  await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.endsWith("v2.fake.db"))!;
    const d = JSON.parse(localStorage.getItem(k)!);
    d.home_public.main_theme = "t-spring";
    localStorage.setItem(k, JSON.stringify(d));
  });
  await page.reload();
  await expect(page.locator(BAND)).toBeVisible();
}
async function openDrawer(page: Page) {
  await page.getByTestId("menubar").getByRole("button", { name: "위젯", exact: true }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "위젯 서랍" }).click();
  await expect(page.getByTestId("widget-drawer")).toBeVisible();
}
async function openCfg(page: Page, name: string, tab: string) {
  await page.getByTestId("widget-drawer").getByRole("button", { name: `${name} 설정`, exact: true }).click();
  await page.getByTestId("widget-drawer").getByRole("tab", { name: tab, exact: true }).click();
}

test.describe("흐르는 공지(PC)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  test("손님: 상단 띠는 메뉴줄 바로 아래 홈 폭 가득 · 링크 공지는 그 글로 · 테이프는 기울지 않은 채(처음 0°) 바탕화면에", async ({ page }) => {
    await springHome(page);
    const menubar = (await page.getByTestId("menubar").boundingBox())!;
    const band = (await page.locator(BAND).boundingBox())!;
    expect(Math.abs(band.y - (menubar.y + menubar.height))).toBeLessThanOrEqual(2);
    expect(band.width).toBeGreaterThanOrEqual(1440 - 20);
    const bar = page.locator(`${BAND} [data-testid=notice-widget]`);
    await expect(bar).toHaveAttribute("data-layout", "bar");
    // 흐르는 글은 두 벌 — 화면 읽기 · Tab에는 한 벌만
    const link = bar.getByRole("link", { name: /새 일기 올렸어요 · 보러 가기/ });
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute("href", "/b/b-diary");
    // 띠는 옮기지 않아요
    await expect(page.locator(`${BAND} section`)).not.toHaveAttribute("data-movable", "1");
    // 테이프 공지: 창 없이 · 처음 기울기 0°(돌리지 않아요)
    const tape = page.locator('[data-kind="notice"][data-layout="tape"]');
    await expect(tape).toHaveAttribute("data-movable", "1");
    await expect(tape.getByTestId("notice-widget")).not.toHaveAttribute("style", /rotate/);
    await expect(tape.locator("[class*=win]")).toHaveCount(0);
    // 링크를 누르면 그 글로(같은 창) — 마우스를 올리면 멈춰서 누를 수 있어요
    await page.locator(BAND).hover();
    await link.click();
    await expect(page).toHaveURL(/\/b\/b-diary/);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  test("테이프를 끌어 옮긴 바로 그 누르기는 링크를 열지 않아요 · 내 화면에서만", async ({ page }) => {
    await springHome(page);
    const tape = page.locator('[data-kind="notice"][data-layout="tape"]');
    const link = tape.getByRole("link").first();
    const from = (await link.boundingBox())!;
    const box0 = (await tape.boundingBox())!;
    await page.mouse.move(from.x + 8, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y + 120, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    expect(page.url()).not.toMatch(/\/b\//);
    const box1 = (await tape.boundingBox())!;
    expect(box1.y - box0.y).toBeGreaterThan(80);
  });

  test("테이프를 아래로 멀리 끌어 홈 판이 길어져도 바탕 사진은 그대로(확인 2026-12-06)", async ({ page }) => {
    await springHome(page);
    await expect(page.getByTestId("wallpaper")).toHaveAttribute("data-wall", "photo");
    const photo = page.locator('[data-testid=wallpaper] [data-on="1"]');
    await expect(photo).toBeVisible();
    const look = () => photo.evaluate((el) => ({ r: el.getBoundingClientRect().toJSON(), bg: getComputedStyle(el).backgroundSize }));
    const before = await look();
    const tape = page.locator('[data-kind="notice"][data-layout="tape"]');
    const bb = (await tape.boundingBox())!;
    await page.mouse.move(bb.x + 40, bb.y + bb.height / 2);
    await page.mouse.down();
    for (const dy of [120, 260, 420]) {
      await page.mouse.move(bb.x + 40, bb.y + bb.height / 2 + dy, { steps: 4 });
      expect(await look()).toEqual(before);
    }
    await page.mouse.up();
    expect(await look()).toEqual(before);
  });

  test("주인: 설정 › 공지에서 더하고 고치면 띠에 바로 · 빼기는 묻고 알림 + 되돌리기 · 띠는 폭 막대 없음", async ({ page }) => {
    await springHome(page);
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, "알림 띠", "공지");
    const pane = page.getByTestId("notice-content");
    await expect(pane.getByTestId("notice-msg")).toHaveCount(3);
    const before = 3;
    await pane.getByTestId("notice-add").click();
    await expect(pane.getByTestId("notice-msg")).toHaveCount(before + 1);
    await pane.getByTestId("notice-msg").last().fill("시험 공지 하나");
    await expect(page.locator(BAND)).toContainText("시험 공지 하나");
    // 위험한 주소는 저장하지 않고 알려 줘요
    const linkBox = pane.getByRole("textbox", { name: `${before + 1}번째 공지 링크` });
    await linkBox.fill("javascript:alert(1)");
    await expect(pane).toContainText("https로 시작하는 주소나");
    await linkBox.fill("https://friend.example/");
    await expect(pane).not.toContainText("https로 시작하는 주소나");
    // 서랍을 연 동안은 링크가 글자로만(옮기다 홈을 떠나지 않게)
    await expect(page.locator(BAND).getByRole("link")).toHaveCount(0);
    // 0.4초 뒤 저장 — 저장된 뒤에 빼기를 눌러요
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem(Object.keys(localStorage).find((x) => x.endsWith("v2.fake.db"))!)?.includes('"link":"https://friend.example/"')))
      .toBe(true);
    // 빼기
    await pane.getByRole("button", { name: "이 공지 빼기" }).last().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "빼기" }).click();
    await expect(pane.getByTestId("notice-msg")).toHaveCount(before);
    await page.getByRole("button", { name: "되돌리기" }).click();
    await expect(pane.getByTestId("notice-msg")).toHaveCount(before + 1);
    // 레이아웃·크기: 띠는 폭을 바꾸지 않아요
    await page.getByTestId("widget-drawer").getByRole("tab", { name: "레이아웃·크기", exact: true }).click();
    await expect(page.getByTestId("widget-drawer").getByRole("slider", { name: "폭" })).toHaveCount(0);
    await expect(page.getByTestId("widget-drawer")).toContainText("폭을 바꾸지 않아요");
    // 서랍을 닫으면 바깥 주소 공지는 새 창 안전 설정
    await page.getByRole("button", { name: "서랍 닫기" }).click();
    await expect(page.locator(BAND).getByRole("link", { name: /시험 공지 하나/ })).toHaveAttribute("rel", "noopener noreferrer");
    await expect(page.locator(BAND).getByRole("link", { name: /시험 공지 하나/ })).toHaveAttribute("target", "_blank");
  });

  test("주인: 모양 — 글꼴 · 기울기를 바꾸고 [처음 값으로] · 레이아웃을 창으로 바꾸면 위젯 창 + 공지 목록", async ({ page }) => {
    await springHome(page);
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, "테이프 공지", "모양");
    const look = page.getByTestId("notice-look");
    await look.getByRole("radio", { name: "도트", exact: true }).click();
    await look.getByRole("slider", { name: /기울기/ }).fill("-8");
    const tape = page.locator('[data-kind="notice"][data-layout="tape"] [data-testid=notice-widget]');
    await expect(tape).toHaveAttribute("style", /rotate\(-8deg\)/);
    await look.getByRole("button", { name: "이 모양의 처음 값으로" }).click();
    await expect(tape).not.toHaveAttribute("style", /rotate/);
    await page.getByTestId("widget-drawer").getByRole("tab", { name: "레이아웃·크기", exact: true }).click();
    await page.getByRole("radio", { name: "창", exact: true }).click();
    const win = page.locator('[data-kind="notice"] [data-testid=notice-widget][data-layout="win"]');
    await expect(win).toBeVisible();
    await expect(win.getByRole("list", { name: "공지 전체" }).getByRole("listitem")).toHaveCount(3);
  });

  test("동작 줄이기: 흐르지 않아요", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await springHome(page);
    const anim = await page.locator(`${BAND} [role=marquee] > div`).evaluate((el) => getComputedStyle(el).animationName);
    expect(anim).toBe("none");
  });
});

test.describe("배너창(PC)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  test("손님: 배너 · 이름 · 주소 · 바깥 주소는 새 창 안전 설정 · 주소 없는 배너는 안 열림 · [코드 복사]", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await springHome(page);
    const w = page.locator(LINKS);
    await expect(w).toHaveAttribute("data-layout", "list");
    await expect(w).toContainText("5 LINKS");
    const open = w.getByRole("link", { name: "숲속 작업실 홈 열기" }).first();
    await expect(open).toHaveAttribute("target", "_blank");
    await expect(open).toHaveAttribute("rel", "noopener noreferrer");
    await expect(w.getByRole("img", { name: /새 배너 · 주소를 아직 안 넣었어요/ })).toBeVisible();
    await expect(w.getByRole("link", { name: /새 배너/ })).toHaveCount(0);
    await w.getByTestId("links-copy").click();
    await expect(page.getByTestId("toast")).toContainText("배너 코드를 복사했어요");
    const code = await page.evaluate(() => navigator.clipboard.readText());
    expect(code).toMatch(/^<a href="http:\/\/127\.0\.0\.1:\d+\/" target="_blank" rel="noopener"><img src="[^"]+" width="200" height="40" alt="[^"<>]*"><\/a>$/);
  });

  test("주인: 배너 걸기 · 주소 다듬기 · 빼기는 묻고 알림 + 되돌리기 · 내 배너 숨기기", async ({ page }) => {
    await springHome(page);
    await become(page, "주인");
    await openDrawer(page);
    await openCfg(page, "배너창", "배너");
    const pane = page.getByTestId("links-content");
    await expect(pane.getByTestId("links-row")).toHaveCount(5);
    await pane.getByTestId("links-add").click();
    await expect(pane.getByTestId("links-row")).toHaveCount(6);
    await expect(page.locator(LINKS)).toContainText("6 LINKS");
    const url = pane.getByTestId("links-url").last();
    await url.fill("friend.example");
    await expect(pane).toContainText("이렇게 저장해요 · https://friend.example");
    await url.blur();
    await expect(page.locator(LINKS)).toContainText("friend.example");
    await url.fill("javascript:alert(1)");
    await expect(pane).toContainText("https로 시작하는 주소만");
    // 빼기 → 묻기 → 알림 + 되돌리기
    await pane.getByRole("button", { name: "이 배너 빼기" }).first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "빼기" }).click();
    await expect(pane.getByTestId("links-row")).toHaveCount(5);
    await expect(page.locator(LINKS)).toContainText("5 LINKS");
    await page.getByRole("button", { name: "되돌리기" }).click();
    await expect(pane.getByTestId("links-row")).toHaveCount(6);
    // 내 배너 숨기기
    await page.getByTestId("widget-drawer").getByRole("tab", { name: "내 배너", exact: true }).click();
    await expect(page.getByTestId("links-code")).toContainText('target="_blank" rel="noopener"');
    await page.getByTestId("links-mine-tab").getByRole("radio", { name: "숨기기", exact: true }).click();
    await expect(page.getByTestId("links-mine")).toHaveCount(0);
  });

  test("손님 · 멤버 서랍에는 배너창 설정이 없어요(위젯 메뉴에 서랍이 없음)", async ({ page }) => {
    await springHome(page);
    for (const who of ["손님", "멤버"]) {
      await become(page, who);
      await page.getByTestId("menubar").getByRole("button", { name: "위젯", exact: true }).click();
      await expect(page.getByRole("menu").getByRole("menuitem", { name: "위젯 서랍" })).toHaveCount(0);
      await page.keyboard.press("Escape");
    }
  });
});

test.describe("모바일 — 띠 · 배너창", () => {
  test.beforeEach(({}, info) => mobileOnly(info));

  test("홈 탭 맨 위에 띠 · 배너창은 쌓여서 · 가로 넘침 없음 · 누르는 자리 44px", async ({ page }) => {
    await springHome(page);
    const band = (await page.locator(BAND).boundingBox())!;
    expect(band.width).toBeGreaterThanOrEqual(388);
    await expect(page.locator(LINKS)).toBeVisible();
    // 테이프 공지는 "모바일 홈에 보이기"가 꺼져 있어요
    await expect(page.locator('[data-kind="notice"][data-layout="tape"]')).toHaveCount(0);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    expect(await smallTargets(page)).toEqual([]);
    // 다른 탭에서는 띠가 안 보여요
    await page.getByRole("link", { name: "위젯", exact: true }).click();
    await expect(page.locator(BAND)).toHaveCount(0);
  });
});
