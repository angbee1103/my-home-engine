import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";
import { solidPng } from "./png";

/**
 * 홈을 쓰면서 나온 고침(2026-12-16) — 사진 여러 장 한꺼번에 · 사진 묶음(‹ ›) · 접은 글 · 메모 정렬과 연한 바탕 · 투두 글씨 크기 ·
 * 스티커 보관함 세 줄 · 캘린더 스티커 따로 보이기 · 디데이 저절로 넘기기.
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC 바탕화면");
const isMobile = (info: { project: { name: string } }) => info.project.name === "mobile";
const pngs = (n: number, w = 80, h = 60) => Array.from({ length: n }, (_, i) => ({ name: `사진${i + 1}.png`, mimeType: "image/png", buffer: solidPng(w + i * 20, h) }));

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}
const picker = (page: Page) => page.locator('[data-testid="image-picker"][open]');

async function patchDb(page: Page, fn: string) {
  await page.waitForFunction(() => Object.keys(localStorage).some((x) => x.endsWith("v2.fake.db")));
  await page.evaluate((body) => {
    const k = Object.keys(localStorage).find((x) => x.endsWith("v2.fake.db"))!;
    const d = JSON.parse(localStorage.getItem(k)!);
    new Function("d", body)(d);
    localStorage.setItem(k, JSON.stringify(d));
  }, fn);
  await page.reload();
}

test("포스팅: 여러 장을 골라 한 묶음으로 → 글 보기에서 ‹ ›로 넘겨요 · 접은 글은 눌러야 펼쳐져요", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = isMobile(info);
  await page.goto("/b/b-diary/write");
  await become(page, "멤버");
  await page.getByPlaceholder("제목").fill("묶음 일기");
  await page.getByTestId("rich-editor").click();
  await page.keyboard.type("첫 줄");
  await page.getByRole("button", { name: "사진 넣기" }).click();
  await page.getByTestId("picker-file").setInputFiles(pngs(3));
  await expect(page.getByTestId("picker-count")).toHaveText("고른 사진 3 / 50장");
  // 첫 사진을 뒤로
  await picker(page).getByRole("button", { name: "고른 사진 1", exact: true }).click();
  await picker(page).getByRole("button", { name: "뒤로" }).click();
  await expect(picker(page).getByRole("button", { name: "고른 사진 2", exact: true })).toHaveAttribute("aria-pressed", "true");
  await picker(page).getByRole("radio", { name: /한 묶음으로/ }).click();
  if (mobile) expect(await smallTargets(page)).toEqual([]);
  await page.screenshot({ path: info.outputPath("picker.png") });
  await picker(page).getByRole("button", { name: "3장 넣기" }).click();
  const gal = page.getByTestId("editor-gallery");
  await expect(gal).toContainText("사진 묶음 · 3장");
  // 묶음에 더 넣기
  await gal.getByRole("button", { name: "사진 더 넣기" }).click();
  await page.getByTestId("picker-file").setInputFiles(pngs(1, 30, 90));
  await expect(page.getByTestId("picker-count")).toBeVisible();
  await expect(picker(page).getByRole("radio")).toHaveCount(0);
  await picker(page).getByRole("button", { name: "넣기", exact: true }).click();
  await expect(gal).toContainText("사진 묶음 · 4장");

  // 접은 글
  await page.getByTestId("rich-editor").locator("p").last().click();
  if (mobile) await page.getByRole("button", { name: "더보기" }).click();
  await page.getByRole("button", { name: /^접은 글 넣기/ }).click();
  await page.keyboard.type("숨긴 글이에요");
  const fold = page.getByTestId("editor-fold");
  await fold.getByRole("textbox", { name: "접은 글 제목" }).fill("여기를 눌러요");
  await expect(fold).toContainText("숨긴 글이에요");
  expect(await unnamedControls(page)).toEqual([]);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await fold.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("editor.png"), fullPage: true });

  if (mobile) await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("button", { name: "올리기", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "묶음 일기" })).toBeVisible();

  const slider = page.getByTestId("photo-slider");
  const no = page.getByTestId("photo-slider-no");
  await expect(no).toHaveText("1 / 4");
  await expect(slider.getByRole("button", { name: "앞 사진" })).toBeDisabled();
  await slider.getByRole("button", { name: "다음 사진" }).click();
  await expect(no).toHaveText("2 / 4");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(no).toHaveText("3 / 4");
  // 옆으로 밀기(오른쪽 → 왼쪽 = 다음)
  const b = (await slider.boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.7, b.y + 60);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.3, b.y + 62, { steps: 5 });
  await page.mouse.up();
  await expect(no).toHaveText("4 / 4");
  await expect(slider.getByRole("button", { name: "다음 사진" })).toBeDisabled();
  // 높이는 넘겨도 그대로
  const h1 = (await slider.boundingBox())!.height;
  await slider.getByRole("button", { name: "앞 사진" }).click();
  expect((await slider.boundingBox())!.height).toBeCloseTo(h1, 0);

  const view = page.getByTestId("rich-fold");
  await expect(view).toHaveCSS("border-top-width", "0px"); // 겉에 테두리 없이 꺽쇠만
  await expect(page.getByText("숨긴 글이에요")).toHaveCount(0);
  await view.getByRole("button", { name: "여기를 눌러요" }).click();
  await expect(page.getByText("숨긴 글이에요")).toBeVisible();
  await page.screenshot({ path: info.outputPath("view.png"), fullPage: true });
  await view.getByRole("button", { name: "여기를 눌러요" }).click();
  await expect(page.getByText("숨긴 글이에요")).toBeHidden();
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  if (mobile) expect(await smallTargets(page)).toEqual([]);

  // 목록 미리보기에는 접은 글의 안쪽이 안 보여요
  await page.goto("/b/b-diary");
  await expect(page.getByText("묶음 일기").first()).toBeVisible();
  await expect(page.getByText("숨긴 글이에요")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("포스팅: 접은 글 제목 — 자판의 한글 조합이 끊기지 않고 · 되돌리면 칸도 따라와요", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = isMobile(info);
  await page.goto("/b/b-diary/write");
  await become(page, "멤버");
  await page.getByPlaceholder("제목").fill("조합 일기");
  await page.getByTestId("rich-editor").locator("p").last().click();
  if (mobile) await page.getByRole("button", { name: "더보기" }).click();
  await page.getByRole("button", { name: /^접은 글 넣기/ }).click();
  await page.keyboard.type("속글");
  const title = page.getByRole("textbox", { name: "접은 글 제목" });
  await title.click();
  // 자판이 글자를 모으는 그대로(ㅎ → 하 → 한). 치는 도중 칸의 값을 누가 다시 쓰면 조합이 끊겨 "ㅎ하한"이 돼요
  const ime = await page.context().newCDPSession(page);
  for (const word of [["ㅎ", "하", "한"], ["ㄱ", "그", "글"]]) {
    for (const s of word) {
      await ime.send("Input.imeSetComposition", { text: s, selectionStart: 1, selectionEnd: 1 });
      await page.waitForTimeout(60);
    }
    await ime.send("Input.insertText", { text: word[2]! });
  }
  await expect(title).toHaveValue("한글");
  await page.keyboard.type(" 제목");
  await expect(title).toHaveValue("한글 제목");
  // 가운데에 끼워 넣어도 커서가 끝으로 튀지 않아요
  await page.keyboard.press("Home");
  await page.keyboard.type("ab");
  await expect(title).toHaveValue("ab한글 제목");
  // 본문에서 되돌리면 제목 칸도 따라와요
  await page.getByTestId("editor-fold").getByText("속글").click();
  await page.keyboard.press("Control+z");
  await expect(title).not.toHaveValue("ab한글 제목");
  await page.keyboard.press("Control+Shift+z");
  await expect(title).toHaveValue("ab한글 제목");
  if (mobile) await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("button", { name: "올리기", exact: true }).last().click();
  await expect(page.getByTestId("rich-fold").getByRole("button", { name: "ab한글 제목" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("포스팅: 여러 장을 한 장씩 이어서 · 고른 글을 접기 · 빈 접은 글 지우기와 나가기", async ({ page }, info) => {
  pcOnly(info);
  await page.goto("/b/b-diary/write");
  await become(page, "멤버");
  const ed = page.getByTestId("rich-editor");
  await ed.click();
  await page.keyboard.type("하나");
  await page.keyboard.press("Enter");
  await page.keyboard.type("둘");
  await page.keyboard.press("Control+a");
  await page.getByRole("button", { name: /^접은 글 넣기/ }).click();
  const fold = page.getByTestId("editor-fold");
  await expect(fold).toHaveCount(1);
  await expect(fold).toContainText("하나둘");
  // 접은 글 안에는 또 못 넣어요
  await fold.getByText("둘").click();
  await page.getByRole("button", { name: /^접은 글 넣기/ }).click();
  await expect(page.getByTestId("toast")).toContainText("접은 글 안에는");
  await expect(fold).toHaveCount(1);
  // 마지막 빈 줄에서 Enter → 밖으로
  await fold.getByText("둘").click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("바깥 글");
  await expect(fold).not.toContainText("바깥 글");
  await expect(ed).toContainText("바깥 글");
  // 풀기 — 글은 그대로
  await fold.getByRole("button", { name: "접기 풀기" }).click();
  await expect(fold).toHaveCount(0);
  await expect(ed).toContainText("하나");
  // 빈 접은 글은 지우기 한 번에 없어져요
  await ed.locator("p").last().click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /^접은 글 넣기/ }).click();
  await expect(fold).toHaveCount(1);
  await page.keyboard.press("Backspace");
  await expect(fold).toHaveCount(0);
  // 한 장씩 이어서(처음 값)
  await page.getByRole("button", { name: "사진 넣기" }).click();
  await page.getByTestId("picker-file").setInputFiles(pngs(3));
  await picker(page).getByRole("button", { name: "3장 넣기" }).click();
  await expect(ed.locator("[data-photo] img")).toHaveCount(3);
});

test("메모: 사진은 남은 수만큼 한꺼번에 · 글 정렬은 타래 전체에 · 낱장 바탕은 견본보다 연해요", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = isMobile(info);
  await page.goto("/b/b-memo/p-memo-walk");
  await become(page, "멤버");
  const compose = page.getByTestId("memo-compose");
  await compose.locator("[aria-multiline=true]").click();
  await page.keyboard.type("가을 길을 걷다가 만난 이야기를 길게 적어 봐요. ".repeat(6));
  await compose.getByRole("button", { name: "사진 넣기" }).click();
  await page.getByTestId("picker-file").setInputFiles(pngs(6));
  await expect(page.getByTestId("picker-note")).toContainText("앞의 4장");
  await expect(page.getByTestId("picker-count")).toHaveText("고른 사진 4 / 4장");
  await picker(page).getByRole("button", { name: "4장 넣기" }).click();
  await expect(compose).toContainText("사진 4/4");
  if (mobile) await compose.getByRole("button", { name: "바탕색 고르기" }).click();
  const sw = compose.getByRole("button", { name: "바탕색 #f5e8c6" });
  await sw.click();
  expect(await sw.evaluate((el) => getComputedStyle(el, "::before").backgroundColor)).toBe("rgb(245, 232, 198)");
  await compose.getByRole("button", { name: mobile ? "잇기" : "메모 잇기" }).click();
  const last = page.getByTestId("memo-entry").last();
  await expect(last.getByTestId("memo-photo")).toHaveCount(4);
  await expect(last).toHaveCSS("background-color", "rgb(252, 248, 238)");

  if (mobile) await page.getByRole("button", { name: "타래 메뉴" }).click();
  await page.getByRole("button", { name: "글 정렬", exact: true }).click();
  await page.getByTestId("memo-align").getByRole("button", { name: "양쪽" }).click();
  await expect(page.getByTestId("toast")).toContainText("양쪽 정렬로 바꿨어요");
  for (const p of await page.getByTestId("memo-entry").locator("p").all()) {
    await expect(p).toHaveCSS("text-align", "justify");
    await expect(p).toHaveCSS("text-align-last", "left");
  }
  await expect(compose.locator("[aria-multiline=true]")).toHaveCSS("text-align", "justify");
  // 글의 오른쪽 여백이 왼쪽과 비슷해요(양쪽 정렬에서 글이 테두리에 닿지 않게)
  const gap = await last.evaluate((el) => {
    const e = el.getBoundingClientRect();
    const t = el.querySelector("p")!.getBoundingClientRect();
    return Math.abs(t.left - e.left - (e.right - t.right));
  });
  expect(gap).toBeLessThanOrEqual(3);
  await page.screenshot({ path: info.outputPath("memo.png"), fullPage: true });
  if (mobile) expect(await smallTargets(page)).toEqual([]);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  // 남은 정렬 단추가 없어요 · 정렬은 그대로 보여요
  await become(page, "손님");
  await expect(page.getByTestId("memo-entry").first()).toHaveAttribute("data-align", "justify");
  await expect(page.getByRole("button", { name: "글 정렬", exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("투두: 내용 글씨는 15px · 크기는 제어판 › 게시판 › 목록 모양에서 게시판마다 하나 · 항목에는 칸이 없어요", async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto("/b/b-todo");
  await become(page, "주인");
  const item = page.getByTestId("todo-item").first();
  await item.locator("button[aria-expanded]").click();
  await item.getByRole("button", { name: "고치기" }).click();
  await expect(item.locator("[aria-multiline=true]")).toHaveCSS("font-size", "15px");
  await item.locator("[aria-multiline=true]").click();
  await page.keyboard.type("내용을 적어요");
  await item.getByRole("button", { name: "저장" }).click();
  const body = item.locator("p", { hasText: "내용을 적어요" });
  await expect(body).toHaveCSS("font-size", "15px");
  await expect(item.getByRole("button", { name: /내용 글씨/ })).toHaveCount(0);

  // 다른 종류의 게시판에는 이 칸이 없어요
  await page.goto("/admin/boards?board=b-diary&tab=list");
  await expect(page.getByTestId("board-list-tab")).toBeVisible();
  await expect(page.getByTestId("board-body-fs")).toHaveCount(0);

  await page.goto("/admin/boards?board=b-todo&tab=list");
  const fs = page.getByTestId("board-body-fs");
  await expect(fs).toHaveText("15");
  const save = page.getByTestId("savebar").getByRole("button", { name: "저장", exact: true });
  await page.getByRole("button", { name: "내용 글씨 작게" }).click();
  await page.getByRole("button", { name: "내용 글씨 크게" }).click();
  await expect(save).toBeDisabled(); // 처음 값으로 돌아오면 바뀐 곳이 없어요
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "내용 글씨 크게" }).click();
  await expect(fs).toHaveText("18");
  await expect(page.getByTestId("board-body-fs-sample")).toHaveCSS("font-size", "18px");
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  if (isMobile(info)) expect(await smallTargets(page)).toEqual([]);
  await page.getByTestId("board-body-fs").scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("admin-todo.png") });
  await save.click();
  await expect(save).toBeDisabled();
  await page.reload();
  await expect(fs).toHaveText("18");

  // 모두에게 같은 크기로
  await page.goto("/b/b-todo");
  await become(page, "멤버");
  await page.getByTestId("todo-item").first().locator("button[aria-expanded]").click();
  await expect(body).toHaveCSS("font-size", "18px");
  await page.screenshot({ path: info.outputPath("todo.png") });
  expect(errors).toEqual([]);
});

test.describe("위젯(PC)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  async function openCfg(page: Page, name: string, tab: string) {
    await page.getByTestId("menubar").getByRole("button", { name: "위젯", exact: true }).click();
    await page.getByRole("menu").getByRole("menuitem", { name: "위젯 서랍" }).click();
    await page.getByTestId("widget-drawer").getByRole("button", { name: `${name} 설정`, exact: true }).click();
    await page.getByTestId("widget-drawer").getByRole("tab", { name: tab, exact: true }).click();
  }

  test("스티커 보관함: 여러 장 한꺼번에 올리기 · 세 줄을 넘으면 그 안에서 굴려요(막대 없음)", async ({ page }, info) => {
    await page.goto("/");
    await patchDb(page, `d.home_public.main_theme = "t-spring";`);
    await become(page, "주인");
    const grid = page.getByTestId("sticker-grid").first();
    await grid.scrollIntoViewIfNeeded();
    await expect(grid).not.toHaveAttribute("data-scroll", "1");
    for (const n of [7, 9]) {
      await grid.getByRole("button", { name: /스티커 올리기/ }).click();
      await page.getByTestId("picker-file").and(page.locator('[data-testid="image-picker"][open] input')).setInputFiles(pngs(n, 40, 40));
      await picker(page).getByRole("button", { name: `${n}장 넣기` }).click();
      await expect(page.getByTestId("toast")).toContainText(`올린 스티커 ${n}장을 보관함에 넣었어요`);
    }
    await expect(grid).toHaveAttribute("data-scroll", "1");
    const m = await grid.evaluate((el) => ({ h: el.clientHeight, sh: el.scrollHeight, bar: (el as HTMLElement).offsetWidth - el.clientWidth, cell: el.querySelector("button")!.getBoundingClientRect().height }));
    expect(m.sh).toBeGreaterThan(m.h);
    expect(m.bar).toBeLessThanOrEqual(3); // 테두리뿐
    expect(m.h / m.cell).toBeGreaterThan(2.95);
    expect(m.h / m.cell).toBeLessThan(3.6);
    const b = (await grid.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.wheel(0, 120);
    await expect.poll(() => grid.evaluate((el) => el.scrollTop)).toBeGreaterThan(20);
    await page.screenshot({ path: info.outputPath("stickers.png") });
  });

  test("캘린더: 일정을 숨긴 손님에게도 스티커만 보이게 · 숨기기면 주인에게도 안 그려요", async ({ page }) => {
    await page.goto("/");
    const cal = page.getByTestId("cal-body").first();
    await expect(cal).toHaveAttribute("data-visible", "0");
    const stk = cal.locator("[data-testid=cal-sticker]");
    await expect(stk).toHaveCount(0);
    await become(page, "주인");
    await expect.poll(() => stk.count()).toBeGreaterThan(0);
    const n = await stk.count();
    await openCfg(page, "캘린더", "보기");
    const show = page.getByTestId("cal-stk-show");
    await show.getByRole("radio", { name: "숨기기" }).click();
    await expect(stk).toHaveCount(0);
    await show.getByRole("radio", { name: "모두에게" }).click();
    await expect(stk).toHaveCount(n);
    await page.waitForTimeout(600);
    await become(page, "손님");
    await expect(cal).toHaveAttribute("data-visible", "0");
    await expect(stk).toHaveCount(n);
  });

  test("디데이 한 장씩: 정한 시간마다 저절로 넘어가고 끝이면 처음으로 · 끄면 그대로", async ({ page }) => {
    await page.goto("/");
    await patchDb(page, `for (const w of d.widgets) if (w.kind === "dday" && w.theme_id === "t-paper") { w.layout = "poster"; w.cfg = { ...w.cfg, auto: 3 }; } d.home_public.guest_dday = true;`);
    const dd = page.getByRole("group", { name: /디데이|D-day/i }).first();
    const at = dd.getByText(/^\d+ \/ \d+$/).last();
    await expect(at).toHaveText(/^1 \//);
    const total = Number((await at.innerText()).split("/")[1]);
    expect(total).toBeGreaterThan(1);
    await expect(at).toHaveText(/^2 \//, { timeout: 4500 });
    for (let i = 3; i <= total + 1; i++) await expect(at).toHaveText(new RegExp(`^${i > total ? 1 : i} /`), { timeout: 4500 });
    await become(page, "주인");
    await openCfg(page, "디데이", "디데이");
    await page.getByTestId("dday-auto").getByRole("radio", { name: "끔" }).click();
    await page.waitForTimeout(600);
    await page.getByTestId("widget-drawer").getByRole("button", { name: "← 서랍으로" }).click();
    const now = await at.innerText();
    await page.waitForTimeout(3600);
    await expect(at).toHaveText(now);
  });
});
