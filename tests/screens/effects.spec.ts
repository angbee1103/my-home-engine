import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets } from "./helpers";

/** 화면이 다 뜨기 전에 움직이면 못 받을 수 있어서 — 커서 그림이 켜질 때까지 조금씩 움직여요(진짜 손처럼) */
async function wiggleUntilOn(page: Page, x: number, y: number, scope = page.locator("body")) {
  let i = 0;
  await expect(async () => {
    i += 1;
    await page.mouse.move(x + (i % 2) * 12, y + (i % 2) * 8);
    await expect(scope.getByTestId("cursor-shape")).toHaveAttribute("data-on", "1", { timeout: 300 });
  }).toPass({ timeout: 8000 });
}

/**
 * F19 ② — 커서 이펙트 · 화면 효과(시안 8-23 ~ 8-26).
 * - 홈 바탕화면에 테마의 화면 효과(입자 하나 + 필터 하나) · 글 · 프로필 · 페어 화면에 글마다의 화면 효과(테마 따라가기 / 끄기 / 직접).
 * - 커서: 모양(평소 · 버튼 위 · 누를 때) · 따라다니기 · 누를 때 — 홈만 / 어디서나 · 손가락은 누를 때만.
 * - 동작 줄이기면 효과가 안 나와요. 설정 화면(/admin/cursor · /admin/fx)은 주인 · 테마 맡은 공동 작성자만.
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC 마우스");
const mobileOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "mobile", "모바일만");

/** 대표 테마를 바꾸고 다시 열어요(가짜 자료) */
async function home(page: Page, theme?: string) {
  await page.goto("/");
  await page.waitForFunction(() => Object.keys(localStorage).some((x) => x.endsWith("v2.fake.db")));
  if (theme) {
    await page.evaluate((t) => {
      const k = Object.keys(localStorage).find((x) => x.endsWith("v2.fake.db"))!;
      const d = JSON.parse(localStorage.getItem(k)!);
      d.home_public.main_theme = t;
      localStorage.setItem(k, JSON.stringify(d));
    }, theme);
    await page.reload();
  }
  await expect(page.getByTestId("home")).toBeVisible();
}

test("홈: 봄 나들이 = 하트(위젯 뒤) + 트래킹 박스 · 밤 산책 = 깊이 있는 눈(위젯 앞) + 필름 노이즈 · 종이 = 효과 없음", async ({ page }, info) => {
  pcOnly(info);
  await home(page, "t-spring");
  const fx = page.getByTestId("screen-fx");
  await expect(fx).toHaveAttribute("data-p", "heart");
  await expect(fx).toHaveAttribute("data-layer", "back");
  await expect(page.getByTestId("screen-filter")).toHaveAttribute("data-f", "track");
  // 트래킹 박스가 그려지고(3개) · 누르기를 막지 않아요
  await expect(page.getByTestId("screen-filter").locator("span")).toHaveCount(3);
  expect(await page.getByTestId("screen-fx").evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
  // 캔버스에 실제로 그려졌나(투명하지 않은 칸이 있나)
  await page.waitForTimeout(400);
  const painted = await page.getByTestId("screen-fx").locator("canvas").evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < d.length; i += 4 * 97) if (d[i]! > 0) return true;
    return false;
  });
  expect(painted).toBe(true);

  await home(page, "t-night");
  await expect(page.getByTestId("screen-fx")).toHaveAttribute("data-layer", "front");
  await expect(page.getByTestId("screen-filter")).toHaveAttribute("data-f", "noise");

  await home(page, "t-paper");
  await expect(page.getByTestId("screen-fx")).toHaveCount(0);
  expect(await horizontalOverflow(page)).toBe(0);
});

test("동작 줄이기면 화면 효과 · 따라다니는 효과가 안 나와요", async ({ page }, info) => {
  pcOnly(info);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await home(page, "t-spring");
  await expect(page.getByTestId("screen-fx")).toHaveCount(0);
  await expect(page.getByTestId("screen-filter")).toHaveCount(0);
});

test("커서: 종이(홈만) — 홈에서는 그림 커서 · 버튼 위에서 바뀜 · 게시판에서는 진짜 커서", async ({ page }, info) => {
  pcOnly(info);
  await home(page);
  await wiggleUntilOn(page, 700, 500);
  const cur = page.getByTestId("cursor-shape");
  expect(await page.evaluate(() => document.documentElement.dataset.fxCursor)).toBe("1");
  const folder = page.getByTestId("folders").getByRole("link").first();
  const box = (await folder.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(cur).toHaveAttribute("data-state", "h");
  // 홈만 — 게시판으로 가면 그림 커서가 없어요
  await page.goto("/b/b-diary");
  await expect(page.getByRole("heading").first()).toBeVisible();
  await page.mouse.move(600, 400);
  await expect(page.getByTestId("cursor-shape")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.dataset.fxCursor)).toBeUndefined();
});

test("커서: 밤 산책(어디서나) — 글 화면에서도 · 글 칸 위에서는 진짜 글 커서", async ({ page }, info) => {
  pcOnly(info);
  await home(page, "t-night");
  await page.goto("/b/b-diary");
  await page.locator('a[href^="/b/b-diary/p-"]').first().click();
  await expect(page.getByTestId("post-view")).toBeVisible();
  // 글마다 "테마 기본 따라가기" — 테마의 눈이 글 화면에도
  await expect(page.getByTestId("screen-fx")).toHaveAttribute("data-p", "snowreal");
  await wiggleUntilOn(page, 300, 300);
  const field = page.getByRole("textbox").first();
  if (await field.count()) {
    const b = (await field.boundingBox())!;
    await page.mouse.move(b.x + 20, b.y + b.height / 2);
    await expect(page.getByTestId("cursor-shape")).not.toHaveAttribute("data-on", "1");
    expect(await field.evaluate((el) => getComputedStyle(el).cursor)).toBe("text");
  }
});

test("모바일: 손가락은 그림 커서 없이 누를 때 효과만 · 모바일 끔 테마(봄 나들이)는 화면 효과 없음", async ({ page }, info) => {
  mobileOnly(info);
  await home(page);
  await page.touchscreen.tap(200, 400);
  await expect(page.getByTestId("cursor-shape")).not.toHaveAttribute("data-on", "1");
  expect(await page.evaluate(() => document.documentElement.dataset.fxCursor)).toBeUndefined();
  await home(page, "t-spring");
  await expect(page.getByTestId("screen-fx")).toHaveCount(0);
  await home(page, "t-night");
  await expect(page.getByTestId("screen-fx")).toHaveAttribute("data-p", "snowreal");
  expect(await horizontalOverflow(page)).toBe(0);
});

test("설정: 주인이 화면 효과를 바꾸면 미리보기 · 홈에 바로 · 새로 고쳐도 남음", async ({ page }) => {
  await home(page);
  await become(page, "주인");
  // 제어판 › 홈 · 테마 › 바탕 · 효과의 [바꾸러 가기](F20)
  await page.goto("/admin/home?tab=wall");
  await page.getByTestId("admin-go-fx").getByRole("link").click();
  await expect(page.getByTestId("admin-fx")).toBeVisible();
  await expect(page.getByTestId("fx-theme").getByRole("button", { name: "종이" })).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("fx-particles").getByRole("button", { name: "꽃잎" }).click();
  await page.getByTestId("fx-filters").getByRole("button", { name: "브라운관 줄무늬" }).click();
  const stage = page.getByTestId("fx-stage");
  await expect(stage.getByTestId("screen-fx")).toHaveAttribute("data-p", "petal");
  await expect(stage.getByTestId("screen-filter")).toHaveAttribute("data-f", "scan");
  await page.getByRole("button", { name: "설정", exact: true }).click();
  await page.getByTestId("fx-layer").getByRole("button", { name: "위젯 앞" }).click();
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.getByTestId("fx-stage").getByTestId("screen-fx")).toHaveAttribute("data-p", "petal");
  await page.goto("/");
  await expect(page.getByTestId("home").getByTestId("screen-fx")).toHaveAttribute("data-layer", "front");
  expect(await horizontalOverflow(page)).toBe(0);
});

test("설정: 커서 — 미리보기 판 안에서 그림 커서 · 끄면 사라짐 · 어디서나로 바꾸면 게시판에서도", async ({ page }, info) => {
  pcOnly(info);
  await home(page);
  await become(page, "주인");
  await page.goto("/admin/cursor");
  const stage = page.getByTestId("cursor-stage");
  await expect(stage).toBeVisible();
  const b = (await stage.boundingBox())!;
  await wiggleUntilOn(page, b.x + 300, b.y + 300, stage);
  await stage.getByRole("button", { name: "메모 쓰기" }).hover();
  await expect(stage.getByTestId("cursor-shape")).toHaveAttribute("data-state", "h");
  await page.getByRole("button", { name: "색 · 크기" }).click();
  await page.getByTestId("cursor-scope").getByRole("button", { name: "어디서나" }).click();
  await page.getByRole("button", { name: "커서 모양", exact: true }).click();
  await page.getByTestId("cursor-shape-on").getByRole("button", { name: "끄기" }).click();
  await page.mouse.move(b.x + 200, b.y + 200);
  await expect(stage.getByTestId("cursor-shape")).not.toHaveAttribute("data-on", "1");
  await page.getByTestId("cursor-shape-on").getByRole("button", { name: "켜기" }).click();
  // 저절로 저장(0.4초 뒤)이 끝나 가짜 자료에 남을 때까지 기다려요
  await page.waitForFunction(() => {
    const k = Object.keys(localStorage).find((x) => x.endsWith("v2.fake.db"));
    const d = k ? JSON.parse(localStorage.getItem(k)!) : null;
    const t = d?.themes?.find((x: { id: string }) => x.id === "t-paper");
    return t?.cursor?.scope === "all" && t?.cursor?.shape_on === true;
  });
  await page.goto("/b/b-diary");
  await wiggleUntilOn(page, 500, 400);
});

test("설정 화면: 멤버는 까닭 한 줄 · 폰 단추 44px · 옆으로 안 넘침", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await home(page);
  await become(page, "멤버");
  await page.goto("/admin/fx");
  await expect(page.getByText("커서 이펙트 · 화면 효과는 주인과")).toBeVisible();
  await expect(page.getByTestId("fx-stage")).toHaveCount(0);
  await become(page, "주인");
  await page.goto("/admin/fx");
  await expect(page.getByTestId("fx-stage")).toBeVisible();
  if (mobile) expect(await smallTargets(page)).toEqual([]);
  expect(await horizontalOverflow(page)).toBe(0);
  await page.goto("/admin/cursor");
  await expect(page.getByTestId("cursor-stage")).toBeVisible();
  if (mobile) expect(await smallTargets(page)).toEqual([]);
  expect(await horizontalOverflow(page)).toBe(0);
});

test("설정: 글리치 2 → 다른 필터로 바꾸면 잡티가 남지 않고 · CRT는 화면을 물들여요(2026-12-07)", async ({ page }) => {
  await home(page);
  await become(page, "주인");
  await page.goto("/admin/fx");
  const stage = page.getByTestId("fx-stage");
  const flt = stage.getByTestId("screen-filter").locator(":scope > div > div").first();
  await page.getByTestId("fx-filters").getByRole("button", { name: "글리치 2 · 신호 끊김" }).click();
  await expect.poll(() => flt.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain("data:image/png");
  for (const name of ["CRT 모니터", "브라운관 줄무늬", "가끔 글리치", "VHS 띠"]) {
    await page.getByTestId("fx-filters").getByRole("button", { name, exact: true }).click();
    await expect(stage.getByTestId("screen-filter")).toHaveAttribute("data-f", /crt|scan|glitch|vhs/);
    expect(await flt.evaluate((el) => getComputedStyle(el).backgroundImage)).not.toContain("data:image");
  }
  // CRT: 화면을 한 색으로 물들이는 겹(backdrop-filter)이 크롬에서도 살아 있어요 — 빌드가 -webkit-만 남기던 문제
  await page.getByTestId("fx-filters").getByRole("button", { name: "CRT 모니터", exact: true }).click();
  const bf = await stage.locator("[class*=crt1]").evaluate((el) => getComputedStyle(el).backdropFilter);
  expect(bf).toContain("hue-rotate");
});

test("보는 사람: 테마 메뉴에서 이 기기만 화면 효과 · 커서 효과를 끄고 켜요(2026-12-07)", async ({ page }, info) => {
  pcOnly(info);
  await home(page, "t-night");
  await expect(page.getByTestId("home").getByTestId("screen-fx")).toHaveCount(1);
  await wiggleUntilOn(page, 700, 500);
  const menu = page.getByTestId("menubar");
  await menu.getByRole("button", { name: "테마", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: /화면 효과 끄기/ }).click();
  await expect(page.getByTestId("home").getByTestId("screen-fx")).toHaveCount(0);
  await expect(page.getByTestId("home").getByTestId("screen-filter")).toHaveCount(0);
  await page.getByRole("menuitemcheckbox", { name: /커서 효과 끄기/ }).click();
  await expect(page.getByTestId("cursor-shape")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.dataset.fxCursor)).toBeUndefined();
  // 새로 열어도 꺼진 채 · 글 화면에서도
  await page.reload();
  await expect(page.getByTestId("home")).toBeVisible();
  await expect(page.getByTestId("screen-fx")).toHaveCount(0);
  await page.goto("/b/b-diary");
  await page.locator('a[href^="/b/b-diary/p-"]').first().click();
  await expect(page.getByTestId("post-view")).toBeVisible();
  await expect(page.getByTestId("screen-fx")).toHaveCount(0);
  // 설정 화면의 미리보기는 그대로(주인이 결과를 봐야 해서)
  await become(page, "주인");
  await page.goto("/admin/fx");
  await page.getByTestId("fx-theme").getByRole("button", { name: "밤 산책" }).click();
  await expect(page.getByTestId("fx-stage").getByTestId("screen-fx")).toHaveCount(1);
  // 다시 켜기
  await page.goto("/");
  await page.getByTestId("menubar").getByRole("button", { name: "테마", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: /화면 효과 끄기/ }).click();
  await expect(page.getByTestId("home").getByTestId("screen-fx")).toHaveCount(1);
});

test("보는 사람(폰): 메뉴 탭에서 이 기기만 화면 효과를 꺼요", async ({ page }, info) => {
  mobileOnly(info);
  await home(page, "t-night");
  await expect(page.getByTestId("screen-fx")).toHaveCount(1);
  await page.goto("/?tab=menu");
  const sw = page.getByRole("switch", { name: /화면 효과 끄기/ });
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  await expect(page.getByTestId("screen-fx")).toHaveCount(0);
  // 위젯이 들어오는 움직임이 끝난 뒤에 재요(그리는 중에 재면 작은 조각이 잡혀 가끔 떨어졌어요 — F23 가-08)
  await expect.poll(() => smallTargets(page), { timeout: 5_000 }).toEqual([]);
});

test("글마다 직접 고르기: 입자 · 필터 · 양 · 속도 · 색이 그 글에만 · 크기 등은 테마 것(2026-12-07)", async ({ page }, info) => {
  pcOnly(info);
  await home(page, "t-night");
  await page.goto("/b/b-diary/write");
  await become(page, "멤버");
  await expect(page.getByTestId("post-writer")).toBeVisible();
  await page.getByTestId("settings-toggle").click();
  const f = page.getByTestId("settings-panel").getByTestId("fx-field");
  await f.locator("select").first().selectOption("custom");
  await f.getByLabel("입자 효과").selectOption("heart");
  await f.getByRole("slider", { name: "양" }).fill("9");
  await f.getByRole("slider", { name: "속도" }).fill("2");
  await f.getByLabel("색", { exact: true }).selectOption("grad");
  await f.getByLabel("첫째 색").fill("#ff8800");
  await f.getByLabel("둘째 색").fill("#3366ff");
  await page.getByPlaceholder("제목", { exact: true }).fill("효과 시험");
  await page.getByTestId("rich-editor").click();
  await page.keyboard.type("하트가 내려요");
  await page.getByRole("button", { name: "올리기", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "효과 시험" })).toBeVisible();
  const fx = page.getByTestId("screen-fx");
  await expect(fx).toHaveAttribute("data-p", "heart");
  await expect(fx).toHaveAttribute("data-amt", "9");
  await expect(fx).toHaveAttribute("data-speed", "2");
  await expect(fx).toHaveAttribute("data-col", "#ff8800-#3366ff");
  // 위젯 앞뒤는 테마(밤 산책 = 앞) 것
  await expect(fx).toHaveAttribute("data-layer", "front");
});
