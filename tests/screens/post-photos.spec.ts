import { expect, test, type Locator, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";
import { solidPng } from "./png";

/** 포스팅 본문 사진(2026-12-16) — 모퉁이로 크기 · 잡아서 나란히 · 눌러서 원본 크기로 · 묶음의 꺽쇠는 사진 바깥 */

const isMobile = (info: { project: { name: string } }) => info.project.name === "mobile";
const photo = (name: string, w: number, h: number) => ({ name: `${name}.png`, mimeType: "image/png", buffer: solidPng(w, h) });
const picker = (page: Page) => page.locator('[data-testid="image-picker"][open]');
const box = async (l: Locator) => (await l.boundingBox())!;

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

async function write(page: Page, title: string) {
  await page.goto("/b/b-diary/write");
  await become(page, "멤버");
  await page.getByPlaceholder("제목").fill(title);
  await page.getByTestId("rich-editor").click();
}
async function add(page: Page, files: ReturnType<typeof photo>[], group = false) {
  await page.getByRole("button", { name: "사진 넣기" }).click();
  await page.getByTestId("picker-file").setInputFiles(files);
  if (files.length > 1) await picker(page).getByRole("radio", { name: group ? /한 묶음으로/ : /한 장씩/ }).click();
  await picker(page)
    .getByRole("button", { name: files.length > 1 ? `${files.length}장 넣기` : "넣기", exact: true })
    .click();
  await expect(picker(page)).toHaveCount(0);
}
async function publish(page: Page, title: string, mobile: boolean) {
  if (mobile) await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("button", { name: "올리기", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
}
/** 사진을 잡아 끌기 — PC는 마우스, 폰은 꾹 누른 뒤 손가락 */
async function drag(page: Page, mobile: boolean, from: { x: number; y: number }, to: { x: number; y: number }, hold = 450) {
  if (!mobile) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.waitForTimeout(60);
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  const at = (p: { x: number; y: number }) => [{ x: p.x, y: p.y }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(from) });
  await page.waitForTimeout(hold);
  for (let i = 1; i <= 8; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at({ x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 }) });
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(60);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
const spot = (b: { x: number; y: number; width: number; height: number }, fx: number, fy = 0.5) => ({ x: b.x + b.width * fx, y: b.y + b.height * fy });

test("사진을 잡아 옆에 놓으면 나란히(4장까지) · 떼면 따로 · 모퉁이를 끌면 크기가 바뀌고 글 보기에서도 그대로예요", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = isMobile(info);
  await write(page, "나란히 일기");
  await page.keyboard.type("첫 줄");
  await page.keyboard.press("Enter");
  // 낮은 사진들이라 폰에서도 한 화면에 들어와요
  await add(page, [photo("a", 300, 100), photo("b", 100, 100), photo("c", 200, 100), photo("d", 120, 100), photo("e", 110, 100)]);
  const lines = page.getByTestId("editor-photo");
  const cells = page.locator("[data-photo]");
  await expect(lines).toHaveCount(5);
  await expect(cells.locator("img")).toHaveCount(5);
  await cells.nth(0).evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 160, behavior: "instant" }));

  // 둘째를 첫째 오른쪽에 → 나란히 · 높이는 같고 폭은 비율대로(3 : 1)
  await drag(page, mobile, spot(await box(cells.nth(1)), 0.5), spot(await box(cells.nth(0)), 0.9));
  await expect(lines).toHaveCount(4);
  await expect(lines.first()).toHaveAttribute("data-count", "2");
  const [a, b] = [await box(cells.nth(0)), await box(cells.nth(1))];
  expect(Math.abs(a.height - b.height)).toBeLessThan(1.5);
  expect(a.width / b.width).toBeGreaterThan(2.8);
  expect(a.width / b.width).toBeLessThan(3.2);
  expect(b.x).toBeGreaterThan(a.x + a.width);

  // 셋째 · 넷째까지 되고 다섯째는 못 놓아요
  for (const n of [3, 4]) {
    await drag(page, mobile, spot(await box(lines.nth(1).locator("[data-photo]")), 0.5), spot(await box(lines.first().locator("[data-photo]").last()), 0.9));
    await expect(lines.first()).toHaveAttribute("data-count", String(n));
  }
  await drag(page, mobile, spot(await box(lines.nth(1).locator("[data-photo]")), 0.5), spot(await box(lines.first().locator("[data-photo]").last()), 0.9));
  await expect(page.getByText("한 줄에는 4장까지 나란히 놓을 수 있어요")).toBeVisible();
  await expect(lines).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("row.png") });

  // 줄에서 떼어 글 사이로(첫 줄 글 위)
  const text = await box(page.getByTestId("rich-editor").locator("p").first());
  await drag(page, mobile, spot(await box(cells.nth(0)), 0.5), { x: text.x + 80, y: text.y + 2 });
  await expect(lines).toHaveCount(3);
  await expect(lines.first()).toHaveAttribute("data-count", "1");
  await expect(lines.nth(1)).toHaveAttribute("data-count", "3");

  // 되돌리기 한 번이면 돌아와요
  if (!mobile) {
    await page.keyboard.press("Control+z");
    await expect(lines).toHaveCount(2);
    await page.keyboard.press("Control+Shift+z");
    await expect(lines).toHaveCount(3);
  }

  // 크기: 마지막 사진을 골라 오른쪽 아래 모퉁이를 안쪽으로
  const last = lines.nth(2);
  const pic = last.locator("[data-photo]");
  if (mobile) await pic.tap();
  else await pic.click();
  await expect(last.getByTestId("photo-tools")).toBeVisible();
  for (let i = 0; i < 3; i++) await last.getByRole("button", { name: "크게" }).click();
  const before = await box(pic);
  const h = await box(last.locator('[data-corner="se"]'));
  await drag(page, mobile, spot(h, 0.5), { x: h.x + h.width / 2 - before.width / 4, y: h.y + h.height / 2 - 10 }, 30);
  const small = await box(pic);
  expect(small.width / before.width).toBeGreaterThan(0.45);
  expect(small.width / before.width).toBeLessThan(0.56);
  expect(small.width / small.height).toBeCloseTo(1.1, 1);
  const full = (await box(last)).width;
  await page.screenshot({ path: info.outputPath("resize.png") });
  expect(await unnamedControls(page)).toEqual([]);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  if (mobile) expect(await smallTargets(page)).toEqual([]);

  await publish(page, "나란히 일기", mobile);
  const view = page.getByTestId("photo-line");
  await expect(view).toHaveCount(3);
  await expect(view.nth(1)).toHaveAttribute("data-count", "3");
  const shown = (await box(view.nth(2))).width / (await box(page.getByTestId("post-body"))).width;
  expect(Math.abs(shown - small.width / full)).toBeLessThan(0.02);
  const hs = await view.nth(1).locator("img").evaluateAll((els) => els.map((x) => x.getBoundingClientRect().height));
  expect(Math.max(...hs) - Math.min(...hs)).toBeLessThan(1.5);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  if (mobile) expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath("view.png"), fullPage: true });
  expect(errors).toEqual([]);
});

test("단추로도 돼요: 앞 사진 옆에 놓기 · 차례 · 따로 떼기 · 작게 · 크게 · 원래 크기 · 빼기", async ({ page }, info) => {
  const errors = watchErrors(page);
  await write(page, "단추 일기");
  await add(page, [photo("a", 300, 100), photo("b", 100, 100)]);
  const lines = page.getByTestId("editor-photo");
  await expect(lines).toHaveCount(2);
  await lines.nth(1).locator("[data-photo]").click();
  await page.getByRole("button", { name: "앞 사진 옆에 놓기" }).click();
  await expect(lines).toHaveCount(1);
  await expect(lines).toHaveAttribute("data-count", "2");
  const cells = lines.locator("[data-photo]");
  expect((await box(cells.nth(0))).width).toBeGreaterThan((await box(cells.nth(1))).width * 2);
  // 첫 사진을 뒤로
  await cells.nth(0).click();
  await page.getByRole("button", { name: "이 사진 뒤로" }).click();
  await expect.poll(async () => (await box(cells.nth(1))).width > (await box(cells.nth(0))).width * 2).toBe(true);
  // 줄 전체의 크기
  const w0 = (await box(lines.locator("[data-photo]").first())).height;
  await page.getByTestId("photo-tools").getByRole("button", { name: "작게" }).click();
  await expect.poll(async () => (await box(cells.first())).height).toBeLessThan(w0);
  await page.getByRole("button", { name: "원래 크기" }).click();
  await expect.poll(async () => Math.round((await box(cells.first())).height)).toBe(Math.round(w0));
  await page.getByRole("button", { name: "따로 떼기" }).click();
  await expect(lines).toHaveCount(2);
  await page.getByRole("button", { name: "한 줄 위로" }).click();
  await expect(lines.first().getByTestId("photo-tools")).toBeVisible();
  await lines.first().getByRole("button", { name: "이 사진 빼기" }).click();
  await expect(lines).toHaveCount(1);
  if (isMobile(info)) expect(await smallTargets(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test("폰: 사진 위를 그냥 밀면 화면이 굴러가고 사진은 안 움직여요", async ({ page }, info) => {
  test.skip(!isMobile(info), "손가락");
  await write(page, "굴리기 일기");
  await add(page, [photo("a", 300, 500), photo("b", 300, 500)]);
  const lines = page.getByTestId("editor-photo");
  await expect(lines.locator("img")).toHaveCount(2);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  const b = await box(lines.first());
  const y = await page.evaluate(() => window.scrollY);
  await drag(page, true, { x: b.x + 60, y: 420 }, { x: b.x + 60, y: 180 }, 0);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(y + 50);
  await expect(lines).toHaveCount(2);
  await expect(page.getByTestId("photo-drop")).toHaveCount(0);
});

test("글 보기: 사진을 누르면 창이 떠서 원본 크기로 볼 수 있어요 · 접은 글 사진은 안 섞여요 · 묶음은 꺽쇠가 바깥에 · 테두리와 바탕 없이", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = isMobile(info);
  await write(page, "크게 일기");
  await add(page, [photo("big", 2400, 1800)]);
  await add(page, [photo("g1", 900, 500), photo("g2", 900, 500)], true);
  await page.getByTestId("rich-editor").locator("p").last().click();
  if (mobile) await page.getByRole("button", { name: "더보기" }).click();
  await page.getByRole("button", { name: /^접은 글 넣기/ }).click();
  await add(page, [photo("hid", 200, 100)]);
  await page.getByTestId("editor-fold").getByRole("textbox", { name: "접은 글 제목" }).fill("비밀 사진");
  await publish(page, "크게 일기", mobile);

  // 묶음의 모양
  const slider = page.getByTestId("photo-slider");
  const stage = page.getByTestId("photo-slider-stage");
  await expect(slider.locator("img").first()).toBeVisible();
  await expect(slider).toHaveCSS("border-top-width", "0px");
  await expect(slider).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const next = slider.getByRole("button", { name: "다음 사진" });
  await expect(next).toHaveCSS("border-top-width", "0px");
  await expect(next).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const [s, p, n] = [await box(stage), await box(slider.getByRole("button", { name: "앞 사진" })), await box(next)];
  expect(p.x + p.width).toBeLessThanOrEqual(s.x + 0.5);
  expect(n.x).toBeGreaterThanOrEqual(s.x + s.width - 0.5);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  if (mobile) expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath("slider.png"), fullPage: true });

  // 큰 사진: 화면에 맞춰 열리고 → 원본 크기로
  const viewer = page.locator('[data-testid="original-viewer"][open]');
  await page.getByRole("button", { name: "사진 1 크게 보기" }).click();
  const big = viewer.getByRole("img", { name: "사진 1" });
  await expect(big).toBeVisible();
  await expect(viewer).toContainText("1 / 3"); // 접은 글의 사진은 안 세요
  expect((await box(big)).width).toBeLessThan(2400);
  // 창은 어둡고 넓게 · 단추 글자가 바탕에 묻히지 않게
  await expect(viewer).toHaveCSS("background-color", "rgb(17, 17, 17)");
  await expect(viewer.getByRole("button", { name: "닫기" })).toHaveCSS("color", "rgb(242, 242, 242)");
  expect((await box(viewer)).width).toBeGreaterThan(page.viewportSize()!.width - 40);
  await expect.poll(() => viewer.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  await page.screenshot({ path: info.outputPath("fit.png") });
  await viewer.getByRole("button", { name: "원본 크기로" }).click();
  await expect.poll(async () => Math.round((await box(big)).width)).toBe(2400);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  if (!mobile) {
    // 마우스로 끌어 둘러보기
    const st = viewer.getByRole("group");
    const left = await st.evaluate((el) => el.scrollLeft);
    const c = spot(await box(st), 0.5);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 120, c.y, { steps: 4 });
    await page.mouse.up();
    expect(await st.evaluate((el) => el.scrollLeft)).toBe(left - 120);
  }
  await page.screenshot({ path: info.outputPath("actual.png") });
  await viewer.getByRole("button", { name: "화면에 맞추기" }).click();
  await expect.poll(async () => (await box(big)).width).toBeLessThan(2400);
  // 사진을 바로 눌러도 원본 크기로
  await big.click({ force: true });
  await expect.poll(async () => Math.round((await box(big)).width)).toBe(2400);
  await viewer.getByRole("button", { name: "다음 그림" }).click();
  await expect(viewer).toContainText("2 / 3");
  if (mobile) expect(await smallTargets(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);
  await expect(page.getByRole("button", { name: "사진 1 크게 보기" })).toBeFocused(); // 닫으면 누른 사진으로

  // 묶음: 넘긴 사진을 누르면 그 사진부터 · 밀어 넘길 때는 안 열려요
  await stage.scrollIntoViewIfNeeded();
  const m = await box(stage);
  await page.mouse.move(m.x + m.width * 0.8, m.y + m.height / 2);
  await page.mouse.down();
  await page.mouse.move(m.x + m.width * 0.2, m.y + m.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId("photo-slider-no")).toHaveText("2 / 2");
  await expect(viewer).toHaveCount(0);
  await page.waitForTimeout(400);
  await stage.click();
  await expect(viewer).toContainText("3 / 3");
  await page.keyboard.press("Escape");

  // 접은 글의 사진은 따로
  await page.getByRole("button", { name: "비밀 사진" }).click();
  await page.getByTestId("rich-fold").getByRole("button", { name: "사진 1 크게 보기" }).click();
  await expect(viewer.getByRole("img", { name: "사진 1" })).toBeVisible();
  await expect(viewer.getByRole("button", { name: "다음 그림" })).toHaveCount(0);
  await expect(viewer.getByRole("button", { name: "원본 크기로" })).toHaveCount(0); // 화면보다 작으면 이미 원본 크기
  expect(Math.round((await box(viewer.getByRole("img", { name: "사진 1" }))).width)).toBe(200);
  expect(errors).toEqual([]);
});

test("여백 없이 세로로 묶기: 본문 칸에 꽉 차고 사진 사이에 틈이 없어요 · 쓰던 사진도 묶고 · ‹ ›로 바꾸고 되돌려요", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = isMobile(info);
  await write(page, "세로로 이은 만화");
  await page.keyboard.type("첫 줄");
  await page.keyboard.press("Enter");
  // ① 넣을 때 고르기
  await page.getByRole("button", { name: "사진 넣기" }).click();
  await page.getByTestId("picker-file").setInputFiles([photo("a", 300, 500), photo("b", 200, 333), photo("c", 400, 100)]);
  await picker(page).getByRole("radio", { name: /여백 없이 세로로/ }).click();
  await picker(page).getByRole("button", { name: "3장 넣기" }).click();
  const gal = page.getByTestId("editor-gallery");
  await expect(gal).toContainText("여백 없이 세로로 · 3장");
  // ② 방법 바꾸기
  await gal.getByRole("radio", { name: /넘겨 보기/ }).click();
  await expect(gal).toContainText("사진 묶음 · 3장");
  await gal.getByRole("radio", { name: "여백 없이 세로로" }).click();
  await expect(gal).toContainText("여백 없이 세로로 · 3장");
  // ③ 이미 한 장씩 넣은 사진 묶기
  await page.getByTestId("rich-editor").locator("p").last().click();
  await page.keyboard.type("둘째 글");
  await page.keyboard.press("Enter");
  await add(page, [photo("d", 120, 100), photo("e", 110, 100)]);
  await expect(page.getByTestId("editor-photo")).toHaveCount(2);
  await page.locator("[data-photo]").first().click();
  await page.getByTestId("photo-tools").getByRole("button", { name: "여백 없이 세로로 묶기" }).click();
  await expect(page.getByTestId("editor-photo")).toHaveCount(0);
  await expect(gal).toHaveCount(2);
  await expect(gal.nth(1)).toContainText("여백 없이 세로로 · 2장");
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(await unnamedControls(page)).toEqual([]);

  await publish(page, "세로로 이은 만화", mobile);
  const strips = page.getByTestId("post-body").getByTestId("photo-strip");
  await expect(strips).toHaveCount(2);
  for (const [i, n] of [3, 2].entries()) {
    const pics = strips.nth(i).locator("img");
    await expect(pics).toHaveCount(n);
    // 글을 감싼 판의 안쪽 폭에 꽉 · 비율 그대로 · 앞 사진의 끝 = 다음 사진의 시작
    const got = await pics.evaluateAll((els) => {
      const pad = els[0]!.closest("[data-frame]") as HTMLElement;
      const l = pad.getBoundingClientRect().left + pad.clientLeft;
      return els.map((e) => {
        const r = e.getBoundingClientRect();
        const im = e as HTMLImageElement;
        return { left: r.left - l, over: r.width - pad.clientWidth, top: r.top, bottom: r.bottom, ratio: r.height / r.width - Number(im.getAttribute("height")) / Number(im.getAttribute("width")) };
      });
    });
    got.forEach((g, k) => {
      expect(Math.abs(g.left)).toBeLessThan(0.6);
      expect(Math.abs(g.over)).toBeLessThan(0.6);
      expect(Math.abs(g.ratio)).toBeLessThan(0.01);
      // 틈 0 — 실금이 안 비치게 1px만 겹쳐요
      if (k) expect(Math.abs(got[k - 1]!.bottom - g.top - 1)).toBeLessThan(0.05);
    });
  }
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  // 누르면 크게 · 글의 사진끼리 이어서 세요(다섯 장)
  await strips.nth(1).getByRole("button").first().click();
  await expect(page.getByTestId("original-viewer")).toContainText("4 / 5");
  expect(errors).toEqual([]);
});

test("글이 길어져도 도구 줄이 홈 메뉴줄 바로 아래에 통째로 보여요(PC)", async ({ page }, info) => {
  test.skip(isMobile(info), "폰은 도구 줄이 자판 위에 있어요");
  await write(page, "긴 글");
  for (let i = 0; i < 45; i++) {
    await page.keyboard.type(`줄 ${i}`);
    await page.keyboard.press("Enter");
  }
  const bar = page.locator("[data-kbd-bar]");
  const menuH = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--menubar-h")));
  await expect.poll(async () => (await box(bar)).y).toBe(menuH);
  // 가운데를 짚으면 다른 것이 아니라 도구 줄의 단추예요(위쪽 끝까지)
  const bold = bar.getByRole("button", { name: /굵게/ });
  const b = await box(bold);
  expect(await bold.evaluate((el, y) => el.contains(document.elementFromPoint(el.getBoundingClientRect().left + 8, y)), b.y + 2)).toBe(true);
  await bold.click();
  await expect(bold).toHaveAttribute("aria-pressed", "true");
  // 위로 올라가며 쓸 때도 커서가 도구 줄 뒤로 숨지 않아요
  for (let i = 0; i < 25; i++) await page.keyboard.press("ArrowUp");
  const barEnd = (await box(bar)).y + (await box(bar)).height;
  await expect
    .poll(() =>
      page.evaluate(() => {
        const r = window.getSelection()!.getRangeAt(0).getBoundingClientRect();
        return r.height ? r.top : (window.getSelection()!.focusNode as HTMLElement).getBoundingClientRect().top;
      }),
    )
    .toBeGreaterThanOrEqual(barEnd);
});
