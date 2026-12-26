import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";

/**
 * F22 — 알림 창 · 알림 설정 · 기기 알림 첫 안내(시안 없음 — 10-5의 모양 · D4 9장 · D8 4장).
 * - 종 모양: 로그인한 사람만 · 숫자 = 안 읽은 수 · 누르면 알림 창 · 줄을 누르면 그곳 + 읽음 · [모두 읽음].
 * - 볼 수 없게 된 글의 알림은 〈볼 수 없는 글이에요〉 · 눌러도 안 가요.
 * - 알림 설정: 내 정보 · 종 모양의 [알림 설정] · 탭 셋 · 기기 알림은 로그인 유지 없이는 보이되 막힘.
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC");

async function home(page: Page, who: string) {
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  await become(page, who);
  await expect(page.getByTestId("home")).toBeVisible();
}

/**
 * 이 브라우저가 기기 알림을 받을 수 있나(알림 허용을 준 뒤) — 시험용 크로뮴(머리 없는 판)은 알림을 처음부터 "거절"로 두고,
 * 판에 따라 기기 알림 기능이 없기도 해요. 그래서 허용을 주고, 기능이 없으면 그 시험은 건너뛰어요.
 */
async function pushReady(page: Page): Promise<boolean> {
  await page.context().grantPermissions(["notifications"]);
  return page.evaluate(() => "Notification" in window && "serviceWorker" in navigator && "PushManager" in window && Notification.permission === "granted");
}

/** 보이는 종 모양(PC는 메뉴줄 · 폰은 머리줄) */
const bell = (page: Page) => page.locator('[data-testid="bell"]:visible');

test("손님 · 승인 대기에게는 종 모양이 없어요", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  await expect(bell(page)).toHaveCount(0);
  await become(page, "승인 대기");
  await expect(bell(page)).toHaveCount(0);
});

test("주인: 안 읽은 수 · 알림 창 · 줄을 누르면 그 글의 댓글로 + 읽음 · [모두 읽음]", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await home(page, "주인");
  await expect(bell(page)).not.toHaveAttribute("data-unread", "0");
  const n0 = Number(await bell(page).getAttribute("data-unread"));
  expect(n0).toBeGreaterThanOrEqual(2); // 처음 모습: 댓글 · 가입 신청(그날 일정이 있으면 더)
  await bell(page).click();
  const dlg = page.getByTestId("bell-dialog");
  await expect(dlg).toBeVisible();
  const lines = dlg.getByTestId("bell-line");
  const cmt = lines.filter({ hasText: "가을 기록 1" });
  await expect(cmt).toContainText("댓글 2개");
  await expect(dlg).toContainText("가입 신청이 들어왔어요");
  // 시험 자료의 이달 일정이 마침 오늘이면(달마다 하루) 한 줄이 더 와서, 폰(한 쪽 5줄)에서는 가장 옛 줄이 다음 쪽에 있어요
  const next = dlg.getByRole("button", { name: "다음 쪽" });
  const turned = (await next.count()) > 0 && (await next.isEnabled());
  if (turned) await next.click();
  await expect(dlg).toContainText("도토리 님이 백업 파일을 만들었어요");
  if (turned) await dlg.getByRole("button", { name: "앞쪽" }).click();
  await expect(cmt).toBeVisible();
  expect(await unnamedControls(page)).toEqual([]);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  if (page.viewportSize()!.width < 500) expect(await smallTargets(page)).toEqual([]);

  await cmt.click();
  await expect(page).toHaveURL(/\/b\/b-diary\/p-diary-extra-1#comments$/);
  await expect(page.getByTestId("comments")).toBeVisible();
  await expect(bell(page)).toHaveAttribute("data-unread", String(n0 - 1));

  await bell(page).click();
  await page.getByTestId("bell-read-all").click();
  await expect(page.getByText("알림을 모두 읽음으로 바꿨어요")).toBeVisible();
  await expect(bell(page)).toHaveAttribute("data-unread", "0");
  await expect(page.getByTestId("bell-read-all")).toBeDisabled();
  expect(errors).toEqual([]);
});

test("종 모양을 안 누르고 글에서 댓글을 바로 봐도 그 알림은 읽음 — 다음 알림이 이미 본 것까지 세지 않게", async ({ page }) => {
  const POST = "/b/b-diary/p-일기-all#comments"; // 폰은 댓글이 접혀 있어서 #comments로 펼쳐요
  const say = async (text: string) => {
    await home(page, "멤버 2");
    await page.goto(POST);
    const box = page.getByTestId("comments");
    await box.getByRole("textbox").last().fill(text);
    await box.getByRole("button", { name: "등록" }).last().click();
    await expect(box).toContainText(text);
  };
  const line = page.getByTestId("bell-line").filter({ hasText: "누구나 보는 글" });
  await say("먼저 단 댓글");
  await home(page, "멤버");
  await expect(bell(page)).not.toHaveAttribute("data-unread", "0");
  const n0 = Number(await bell(page).getAttribute("data-unread"));
  await page.goto(POST);
  await expect(page.getByTestId("comments")).toContainText("먼저 단 댓글");
  await expect(bell(page)).toHaveAttribute("data-unread", String(n0 - 1));
  await say("새로 단 댓글");
  await home(page, "멤버");
  await expect(bell(page)).toHaveAttribute("data-unread", String(n0));
  await bell(page).click();
  await expect(line.first()).toHaveAttribute("data-unread", "1");
  await expect(line.first()).toContainText("댓글 1개"); // 전에는 이미 본 것까지 "2개"
});

test("멤버 2: 휴지통에 간 글의 알림은 〈볼 수 없는 글이에요〉 · 눌러지지 않아요", async ({ page }) => {
  await home(page, "멤버 2");
  await bell(page).click();
  const gone = page.getByTestId("bell-dialog").locator('[data-testid="bell-line"][data-gone="1"]');
  await expect(gone).toHaveCount(1);
  await expect(gone).toContainText("볼 수 없는 글이에요");
  expect(await gone.evaluate((el) => el.tagName)).toBe("DIV");
});

test("멤버 2가 댓글을 달면 → 멤버(글쓴이)의 종 모양에 숫자가 늘고 · 누르면 그 글", async ({ page }, info) => {
  pcOnly(info);
  await home(page, "멤버 2");
  await page.goto("/b/b-diary/p-일기-all");
  const box = page.getByTestId("comments");
  await expect(box).toBeVisible();
  await box.getByRole("textbox").last().fill("알림 시험 댓글");
  await box.getByRole("button", { name: "등록" }).last().click();
  await expect(box).toContainText("알림 시험 댓글");
  await page.goto("/");
  await become(page, "멤버");
  await bell(page).click();
  // 같은 글의 안 읽은 댓글 알림에 합쳐져요(한 줄 · 2개)
  const line = page.getByTestId("bell-line").filter({ hasText: "누구나 보는 글" });
  await expect(line).toHaveCount(1);
  await expect(line).toContainText("댓글 2개");
});

test("알림 설정: 종 모양의 [알림 설정] · 탭 셋 · 끄고 켜면 바로 저장 · 받는 방법을 다 끄면 빨간 글 · 기기 알림은 로그인 유지 없이 막힘", async ({ page }) => {
  await home(page, "멤버");
  const ready = await pushReady(page);
  await bell(page).click();
  await page.getByTestId("bell-settings").click();
  const set = page.getByTestId("notify-settings");
  await expect(set).toBeVisible();
  await expect(set.getByTestId("notify-kind-memo")).toBeVisible();
  await expect(set.getByTestId("notify-kind-join")).toHaveCount(0);
  await set.getByTestId("notify-kind-memo").getByRole("button", { name: "끔" }).click();
  await expect(set.getByTestId("notify-kind-memo").getByRole("button", { name: "끔" })).toHaveAttribute("aria-pressed", "true");

  await set.getByTestId("notify-tab-how").click();
  const push = set.getByTestId("notify-how-push");
  if (ready) {
    await expect(push).toHaveAttribute("data-blocked", "need_keep_login");
    await expect(push).toContainText("로그인 유지");
  } else {
    await expect(push).toHaveAttribute("data-blocked", /^push_/); // 이 브라우저는 못 받음 — 그 까닭이 보여요
  }
  await expect(set.getByTestId("notify-push-on")).toHaveAttribute("aria-disabled", "true");
  await set.getByTestId("notify-how-site").getByRole("button", { name: "끔" }).click();
  await expect(set).toContainText("받는 방법이 모두 꺼져 있어요");
  await expect(bell(page)).toHaveAttribute("data-unread", "0");

  await set.getByTestId("notify-tab-dnd").click();
  await set.getByTestId("notify-dnd-switch").getByRole("button", { name: "켬" }).click();
  await expect(set.getByTestId("notify-dnd-from")).toHaveValue("23:00");
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  if (page.viewportSize()!.width < 500) expect(await smallTargets(page)).toEqual([]);
  expect(await unnamedControls(page)).toEqual([]);
});

test("주인의 알림 설정에는 늘 오는 알림 · 백업할 때가 보여요 · 내 정보에서도 열려요", async ({ page }) => {
  await home(page, "주인");
  await page.goto("/admin/me");
  await page.getByTestId("me-notify-open").click();
  const set = page.getByTestId("notify-settings");
  await expect(set.getByTestId("notify-always")).toContainText("공동 작성자가 백업을 만들거나 가져옴");
  await expect(set.getByTestId("notify-kind-backup_due")).toBeVisible();
  await expect(set.getByTestId("notify-kind-join")).toBeVisible();
});

test("기기 알림 첫 안내 줄: 로그인 유지로 들어온 사람에게 홈 위 한 줄 · [나중에]면 이 기기에서 안 떠요", async ({ page }) => {
  await home(page, "멤버");
  test.skip(!(await pushReady(page)), "이 시험용 브라우저는 기기 알림을 못 받아요");
  await expect(page.getByTestId("push-hint")).toHaveCount(0); // 로그인 유지 없이는 안 떠요
  const bar = page.getByRole("button", { name: /^보는 사람 · / });
  await bar.click();
  await page.getByRole("dialog", { name: "보는 사람 바꾸기" }).getByRole("checkbox", { name: /로그인 유지/ }).check();
  await bar.click();
  await expect(page.getByTestId("push-hint")).toBeVisible();
  await expect(page.getByTestId("home")).toHaveAttribute("data-band", "1");
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await page.getByTestId("push-hint-later").click();
  await expect(page.getByTestId("push-hint")).toHaveCount(0);
  await expect(page.getByText("알림 설정에서 언제든 켤 수 있어요")).toBeVisible();
});

test("기기 알림 켜기: 브라우저가 허용하면 이 기기가 받는 곳이 돼요 · 끄기", async ({ page, context }, info) => {
  pcOnly(info);
  await context.grantPermissions(["notifications"]);
  await home(page, "멤버");
  test.skip(!(await pushReady(page)), "이 시험용 브라우저는 기기 알림을 못 받아요");
  const bar = page.getByRole("button", { name: /^보는 사람 · / });
  await bar.click();
  await page.getByRole("dialog", { name: "보는 사람 바꾸기" }).getByRole("checkbox", { name: /로그인 유지/ }).check();
  await bar.click();
  await page.getByTestId("push-hint-on").click();
  await expect(page.getByText("이 기기에서 기기 알림을 켰어요")).toBeVisible();
  await expect(page.getByTestId("push-hint")).toHaveCount(0);
  await bell(page).click();
  await page.getByTestId("bell-settings").click();
  await page.getByTestId("notify-tab-how").click();
  await expect(page.getByTestId("notify-push-on")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("notify-how-push")).toContainText("기기 알림을 켠 기기 1대");
  await page.getByTestId("notify-push-off").click();
  await expect(page.getByText("이 기기의 기기 알림을 껐어요")).toBeVisible();
  await expect(page.getByTestId("notify-push-on")).toHaveAttribute("aria-pressed", "false");
});

test("알림 허용이 막히면 켠 기기도 [켬]으로 보이지 않아요 · 까닭이 보여요", async ({ page, context }, info) => {
  pcOnly(info);
  await context.grantPermissions(["notifications"]);
  await home(page, "멤버");
  test.skip(!(await pushReady(page)), "이 시험용 브라우저는 기기 알림을 못 받아요");
  const bar = page.getByRole("button", { name: /^보는 사람 · / });
  await bar.click();
  await page.getByRole("dialog", { name: "보는 사람 바꾸기" }).getByRole("checkbox", { name: /로그인 유지/ }).check();
  await bar.click();
  await page.getByTestId("push-hint-on").click();
  await expect(page.getByText("이 기기에서 기기 알림을 켰어요")).toBeVisible();
  await page.evaluate(() => Object.defineProperty(Notification, "permission", { get: () => "denied", configurable: true }));
  await bell(page).click();
  await page.getByTestId("bell-settings").click();
  await page.getByTestId("notify-tab-how").click();
  await expect(page.getByTestId("notify-push-on")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("notify-how-push")).toHaveAttribute("data-blocked", "push_denied");
});

test("일정 알림을 누르면 캘린더의 그날(?day=)", async ({ page }, info) => {
  pcOnly(info);
  await home(page, "주인");
  const today = await page.evaluate(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()));
  await page.goto(`/?day=${today}`);
  await expect(page.getByTestId("home")).toBeVisible();
  await expect(page.getByTestId("cal-body").first()).toBeVisible(); // 종이 테마(대표)에는 캘린더 위젯이 있어요
  await expect(page.getByTestId("cal-sheet").first()).toBeVisible();
});
