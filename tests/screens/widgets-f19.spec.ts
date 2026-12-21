import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets } from "./helpers";

/**
 * F19 ① — 대사 이미지 · 스티커 보관함 · 꾸밈 창(시안 8-11 · 8-12 · 8-15 ~ 8-18).
 * 대사: 캐릭터를 누르면 말풍선 · 서랍에서 대사 고치기.
 * 스티커: 위젯처럼 누구나 옮기고 · 보관함에서 꺼내 붙여요(내 화면에서만 · 새로고침하면 원래대로) · 손잡이는 눌렀을 때만 ·
 *   주인은 서랍을 연 동안 붙이고 고친 것이 저장 · 떼기 · 모두 떼기(되돌리기).
 * 꾸밈 창: 단추를 누르면 연달아 뜨기 · 뜬 창의 [×]는 그 창만 · 서랍을 연 동안 창 안 글자 고치기.
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC 바탕화면");
const mobileOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "mobile", "모바일만");

const PLACED = "[data-testid=placed-sticker]";

async function home(page: Page, theme?: string, patch?: string) {
  await page.goto("/");
  await page.waitForFunction(() => Object.keys(localStorage).some((x) => x.endsWith("v2.fake.db")));
  if (theme || patch) {
    await page.evaluate(
      ([t, p]) => {
        const k = Object.keys(localStorage).find((x) => x.endsWith("v2.fake.db"))!;
        const d = JSON.parse(localStorage.getItem(k)!);
        if (t) d.home_public.main_theme = t;
        if (p === "mobile-deco") for (const w of d.widgets) if (w.kind === "quote" || w.kind === "popup" || w.kind === "stickers") w.on_mobile = true;
        localStorage.setItem(k, JSON.stringify(d));
      },
      [theme ?? "", patch ?? ""] as const,
    );
    await page.reload();
  }
  await expect(page.getByTestId("widget-desk").or(page.getByTestId("widget-stack"))).toBeVisible();
}
async function openDrawer(page: Page) {
  await page.getByTestId("menubar").getByRole("button", { name: "위젯", exact: true }).click();
  await page.getByRole("menu").getByRole("menuitem", { name: "위젯 서랍" }).click();
  await expect(page.getByTestId("widget-drawer")).toBeVisible();
}
async function openCfg(page: Page, name: string, tab: string) {
  const back = page.getByTestId("widget-drawer").getByRole("button", { name: "← 서랍으로" });
  if (await back.isVisible()) await back.click();
  await page.getByTestId("widget-drawer").getByRole("button", { name: `${name} 설정`, exact: true }).click();
  await page.getByTestId("widget-drawer").getByRole("tab", { name: tab, exact: true }).click();
}
const center = async (page: Page, sel: string) => {
  const b = (await page.locator(sel).first().boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test.describe("대사 이미지 · 꾸밈 창(PC)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  test("손님: 캐릭터를 누르면 말풍선 · 꾸밈 창 단추는 연달아 뜨기 · 뜬 창 [×]는 그 창만 · 원래 [×]는 잠깐 닫기", async ({ page }) => {
    await home(page);
    await page.getByTestId("quote-pic").click();
    await expect(page.getByTestId("quote-bubble")).toHaveText(/오늘도 왔어\?|밥은 먹고 다니지\?|그림 보러 왔구나|…뭘 그렇게 봐/);
    // 꾸밈 창(예시: 옛날 윈도우 · 누르면 연달아 · 최대 7)
    const pop = page.getByTestId("popup");
    await expect(pop.getByTestId("popup-win")).toHaveAttribute("data-chrome", "retro");
    // 오류 그림: 동그라미 = 포인트 색 · 엑스 = 바탕색
    await expect(pop.locator("[data-icon=x] circle")).toHaveAttribute("fill", "var(--ac)");
    await expect(pop.locator("[data-icon=x] path")).toHaveAttribute("stroke", "var(--sf)");
    for (let i = 0; i < 3; i++) {
      const c = await center(page, "[data-testid=popup] > div:last-child [class*=bts] button");
      await page.mouse.click(c.x, c.y);
    }
    await expect(pop.getByTestId("popup-copy")).toHaveCount(3);
    // 화면 읽기에는 원래 창 하나만
    await expect(pop.getByRole("group")).toHaveCount(1);
    const x = await center(page, "[data-testid=popup] > div:last-child [aria-label=닫기]");
    await page.mouse.click(x.x, x.y);
    await expect(pop.getByTestId("popup-copy")).toHaveCount(2);
    await pop.getByTestId("popup-win").getByRole("button", { name: "닫기" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("popup")).toHaveCount(0);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  test("최대 개수를 넘으면 다 닫혀요(원래 창까지 센 수)", async ({ page }) => {
    await home(page);
    for (let i = 0; i < 7; i++) {
      const c = await center(page, "[data-testid=popup] > div:last-child [class*=bts] button");
      await page.mouse.click(c.x, c.y);
    }
    await expect(page.getByText("너무 많아서 다 닫혔어요")).toBeVisible();
    await expect(page.getByTestId("popup-copy")).toHaveCount(0);
  });

  test("주인: 서랍을 열면 꾸밈 창 글자를 창 안에서 바로 고쳐요 · 대사 탭에서 대사를 바꾸면 말풍선에", async ({ page }) => {
    await home(page);
    await become(page, "주인");
    await openDrawer(page);
    const title = page.getByTestId("popup-win").getByRole("textbox", { name: "윗줄 제목 고치기" });
    await title.fill("경고!!");
    await openCfg(page, "꾸밈 창", "문구");
    await expect(page.getByTestId("popup-tx-title")).toHaveValue("경고!!");
    await openCfg(page, "꾸밈 창", "창");
    await page.getByTestId("popup-look").getByRole("radio", { name: "둥근 창" }).click();
    await expect(page.getByTestId("popup-win")).toHaveAttribute("data-chrome", "round");
    await openCfg(page, "대사", "대사");
    const lines = page.getByRole("textbox", { name: /번째 대사/ });
    await expect(lines.first()).toBeVisible();
    const n = await lines.count();
    for (let i = 0; i < n; i++) await lines.nth(i).fill("안녕 반가워");
    // 0.4초 뒤 저장되면 바탕화면의 캐릭터도 새 대사로(서랍 안 [말풍선 미리보기]는 저장 전 값으로 바로)
    await page.waitForTimeout(700);
    await page.getByRole("button", { name: "서랍 접기 (편집은 계속)" }).click();
    await page.getByTestId("quote-pic").click();
    await expect(page.getByTestId("quote-bubble")).toHaveText("안녕 반가워");
    // 새로 열어도(서랍이 닫힌 모습) 그대로
    await page.reload();
    await expect(page.getByTestId("popup-win").getByText("경고!!")).toBeVisible();
  });
});

test.describe("붙인 스티커(PC)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  /** 보관함 첫 칸을 끌어 바탕화면(보관함 왼쪽 아래)에 놓기 */
  async function dragOut(page: Page) {
    const from = await center(page, "[data-testid=sticker-cell]");
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 200, from.y + 220, { steps: 8 });
    await expect(page.getByTestId("sticker-ghost")).toBeVisible();
    await page.mouse.move(from.x - 420, from.y + 260, { steps: 4 });
    await page.mouse.up();
  }

  test("손님: 위젯처럼 끌어 옮기고 · 누르면 손잡이 · 보관함에서 꺼내 붙이기 — 내 화면에서만(새로고침하면 원래대로)", async ({ page }) => {
    await home(page, "t-spring");
    await expect(page.locator(PLACED)).toHaveCount(2);
    await expect(page.getByTestId("placed-stickers")).not.toHaveAttribute("data-save", "1");
    const first = page.locator(PLACED).first();
    const b0 = (await first.boundingBox())!;
    // 끌면 옮겨지기만(손잡이는 안 나와요)
    const a = await center(page, PLACED);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x - 150, a.y + 200, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator(PLACED)).toHaveCount(2);
    await expect.poll(async () => (await first.boundingBox())!.y).toBeGreaterThan(b0.y + 150);
    await expect(first.getByTestId("sticker-rot")).toHaveCount(0);
    // 누르면 손잡이 · 다른 곳을 누르면 사라짐
    await first.click();
    await expect(first.getByTestId("sticker-rot")).toBeVisible();
    await expect(first.getByTestId("sticker-rs")).toBeVisible();
    await page.mouse.click(700, 860);
    await expect(first.getByTestId("sticker-rot")).toHaveCount(0);
    // 보관함에서 꺼내 붙이기
    await dragOut(page);
    await expect(page.getByText("붙였어요 · 내 화면에서만(새로고침하면 원래대로)")).toBeVisible();
    await expect(page.locator(PLACED)).toHaveCount(3);
    await expect(page.locator(PLACED).last().getByTestId("sticker-rot")).toHaveCount(0);
    // 떼기(내 화면에서만)
    await page.locator(PLACED).nth(1).click();
    await page.locator(PLACED).nth(1).getByRole("button", { name: "떼기" }).click();
    await expect(page.locator(PLACED)).toHaveCount(2);
    // 새로고침 → 원래대로(두 장 · 원래 자리)
    await page.reload();
    await expect(page.locator(PLACED)).toHaveCount(2);
    const b1 = (await page.locator(PLACED).first().boundingBox())!;
    expect(Math.abs(b1.x - b0.x)).toBeLessThanOrEqual(2);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  test("손님: 붙인 스티커를 보관함 위로 끌어 놓으면 떼어져요(내 화면에서만)", async ({ page }) => {
    await home(page, "t-spring");
    const a = await center(page, PLACED);
    const box = await center(page, "[data-testid=sticker-box]");
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(box.x, box.y, { steps: 10 });
    await page.mouse.up();
    await expect(page.getByText("보관함에 다시 넣었어요")).toBeVisible();
    await expect(page.locator(PLACED)).toHaveCount(1);
    // 봄 나들이의 보관함(테마마다 — 둘)
    await expect(page.getByTestId("sticker-cell")).toHaveCount(2);
    await page.reload();
    await expect(page.locator(PLACED)).toHaveCount(2);
  });

  test("주인: 서랍을 연 동안 붙이고 고친 것은 저장 · 누르면 손잡이 · 화살표 · 떼기 · 모두 떼기 → 되돌리기", async ({ page }) => {
    await home(page, "t-spring");
    await become(page, "주인");
    // 서랍을 닫은 채 붙이면 내 화면에서만(안내)
    await dragOut(page);
    await expect(page.getByText(/홈에 남기려면 위젯 서랍을 열고 붙여요/)).toBeVisible();
    await expect(page.locator(PLACED)).toHaveCount(3);
    // 서랍을 열면 내 화면에서만 붙인 것은 비워지고 · 저장 길
    await openDrawer(page);
    await expect(page.locator(PLACED)).toHaveCount(2);
    await expect(page.getByTestId("placed-stickers")).toHaveAttribute("data-save", "1");
    await page.getByRole("button", { name: "서랍 접기 (편집은 계속)" }).click();
    await dragOut(page);
    await expect(page.getByText("붙였어요 · 누르면 돌리기·크기·떼기")).toBeVisible();
    await expect(page.locator(PLACED)).toHaveCount(3);
    const last = page.locator(PLACED).last();
    await expect(last.getByTestId("sticker-rot")).toHaveCount(0);
    await last.click();
    await expect(last.getByTestId("sticker-rot")).toBeVisible();
    const b0 = (await last.boundingBox())!;
    await last.press("ArrowRight");
    await expect.poll(async () => (await last.boundingBox())!.x).toBeGreaterThan(b0.x + 4);
    // 새로고침해도 남아요(저장)
    await page.waitForTimeout(600);
    await page.reload();
    await expect(page.locator(PLACED)).toHaveCount(3);
    await openDrawer(page);
    await page.getByRole("button", { name: "서랍 접기 (편집은 계속)" }).click();
    await page.locator(PLACED).last().click();
    await page.locator(PLACED).last().getByRole("button", { name: "떼기" }).click();
    await expect(page.getByText("떼었어요 · 보관함에는 그대로 있어요")).toBeVisible();
    await expect(page.locator(PLACED)).toHaveCount(2);
    // 모두 떼기 → 묻기 → 숨김 + 되돌리기
    await page.getByRole("button", { name: "서랍 펼치기" }).click();
    await openCfg(page, "스티커 보관함", "스티커");
    await page.getByTestId("sticker-clear").click();
    await page.getByRole("button", { name: "모두 떼기", exact: true }).last().click();
    await expect(page.locator(PLACED)).toHaveCount(0);
    await page.getByRole("button", { name: "되돌리기" }).click();
    await expect(page.locator(PLACED)).toHaveCount(2);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  test("멤버는 내 화면에서만 · 맡은 공동 작성자는 서랍을 연 동안 저장", async ({ page }) => {
    await home(page, "t-spring");
    await become(page, "멤버");
    await expect(page.getByTestId("placed-stickers")).not.toHaveAttribute("data-save", "1");
    await expect(page.locator(PLACED).first()).toHaveCSS("pointer-events", "auto");
    await become(page, "공동 작성자");
    await expect(page.getByTestId("placed-stickers")).not.toHaveAttribute("data-save", "1");
    await openDrawer(page);
    await expect(page.getByTestId("placed-stickers")).toHaveAttribute("data-save", "1");
  });
});

test.describe("모바일", () => {
  test.beforeEach(({}, info) => mobileOnly(info));

  test("붙인 스티커는 숨김 · 보관함 칸을 누르면 안내 · 꾸밈 창 단추 44px · 가로 넘침 없음", async ({ page }) => {
    await home(page, undefined, "mobile-deco");
    await expect(page.getByTestId("widget-stack")).toBeVisible();
    await expect(page.locator(PLACED)).toHaveCount(0);
    const pop = page.getByTestId("popup");
    await pop.scrollIntoViewIfNeeded();
    await expect(pop).toHaveAttribute("data-mobile", "1");
    const c = pop.locator("[class*=bts] button").first();
    await c.click();
    await expect(page.getByTestId("popup-copy")).toHaveCount(0);
    await expect(page.getByText("꾸밈용 창이에요 · 버튼은 장식이에요")).toBeVisible();
    await page.getByTestId("quote-pic").click();
    await expect(page.getByTestId("quote-bubble")).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    const small = (await smallTargets(page)).filter((t) => /닫기|확인|취소/.test(t.text));
    expect(small).toEqual([]);
  });
});
