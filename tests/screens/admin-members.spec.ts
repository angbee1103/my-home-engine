import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";

/**
 * F21 ① — 제어판 › 멤버(시안 12-5 · 12-6: 멤버 · 가입 승인 · 가입 방식 · 맡기기) · 내 정보(12-8).
 * - 역할 바꾸기 · 내보내기 · 다시 정하기 코드 · 승인 · 거절 · 초대 코드는 확인 창 뒤 바로.
 * - 가입 방식 · 맡기기는 [저장] 줄로(다른 구역과 같은 줄 하나).
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC");
const save = (page: Page) => page.getByTestId("savebar").getByRole("button", { name: /^저장/ });
const ask = (page: Page) => page.getByRole("alertdialog");

async function openAdmin(page: Page, who: string, path: string) {
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  await become(page, who);
  await page.goto(path);
  await expect(page.getByTestId("admin")).toBeVisible();
}

test("역할 — 주인은 탭 넷(가입 승인 숫자) · 공동 작성자는 맡기기 없음 · 멤버는 내 정보만", async ({ page }) => {
  await openAdmin(page, "주인", "/admin/members");
  for (const t of ["list", "pending", "join", "delegate"]) await expect(page.getByTestId(`admin-tab-${t}`)).toBeVisible();
  await expect(page.getByTestId("admin-tab-pending")).toContainText("3");
  await expect(page.getByTestId("member-list")).toBeVisible();
  await expect(page.getByTestId("savebar")).toHaveCount(0); // 멤버 탭에는 저장 줄이 없어요
  await become(page, "공동 작성자");
  await page.goto("/admin/members?tab=delegate");
  await expect(page.getByTestId("admin-tab-delegate")).toHaveCount(0);
  await expect(page.getByTestId("member-list")).toBeVisible(); // 맡기기 탭 주소로 와도 첫 탭으로
  await become(page, "멤버");
  await page.goto("/admin/members");
  await expect(page).toHaveURL(/\/admin\/me$/);
  await expect(page.getByTestId("me-section")).toBeVisible();
});

test("멤버 탭: 이름 찾기 · 역할 바꾸기(취소하면 그대로) · 다시 정하기 코드 · 내보내기", async ({ page, context }, info) => {
  pcOnly(info);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openAdmin(page, "주인", "/admin/members");
  await page.getByTestId("member-search").fill("밤송");
  await expect(page.locator('[data-testid^="member-row-"]')).toHaveCount(1);
  await page.getByTestId("member-search").fill("");
  // 주인 · 자기 줄에는 역할 칸 · 버튼이 없어요
  await expect(page.getByTestId("member-role-u-owner")).toHaveCount(0);
  await expect(page.getByTestId("member-kick-u-owner")).toHaveCount(0);

  const role = page.getByTestId("member-role-u-mem1");
  await role.selectOption("co");
  await expect(ask(page)).toContainText("공동 작성자로 바꿀까요?");
  await ask(page).getByRole("button", { name: "취소" }).click();
  await expect(role).toHaveValue("member");
  await role.selectOption("co");
  await page.getByTestId("admin-ask-ok").click();
  await expect(page.getByText("역할을 바꿨어요")).toBeVisible();
  await expect(page.getByTestId("member-role-u-mem1")).toHaveValue("co");

  await page.getByTestId("member-code-u-mem2").click();
  await page.getByTestId("admin-ask-ok").click();
  const code = page.getByTestId("member-code-value");
  await expect(code).toHaveText(/^R-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const value = (await code.textContent()) ?? "";
  await page.getByTestId("member-code-show").getByTestId("admin-ask-ok").click();
  await expect(page.getByText(`${value} 복사했어요`)).toBeVisible();

  await page.getByTestId("member-kick-u-mem2").click();
  await expect(ask(page)).toContainText("은행잎님을 내보낼까요?");
  await page.getByTestId("admin-ask-ok").click();
  await expect(page.getByText("내보냈어요")).toBeVisible();
  await expect(page.getByTestId("member-row-u-mem2")).toHaveCount(0);
});

test("가입 승인: 승인 → 멤버 목록에 · 거절은 확인 창 · 숫자가 줄어요", async ({ page }) => {
  await openAdmin(page, "주인", "/admin/members?tab=pending");
  await expect(page.getByTestId("pending-u-pend2")).toContainText("친구 커뮤에서 소개받아 왔어요");
  await expect(page.getByTestId("pending-u-pend3")).toContainText("(답 안 씀)");
  await page.getByTestId("pending-ok-u-pend2").click();
  await expect(page.getByText("다람쥐님을 멤버로 받았어요")).toBeVisible();
  await expect(page.getByTestId("pending-u-pend2")).toHaveCount(0);
  await page.getByTestId("pending-no-u-pend3").click();
  await expect(ask(page)).toContainText("두더지님의 가입 신청을 거절할까요?");
  await page.getByTestId("admin-ask-ok").click();
  await expect(page.getByText("가입 신청을 거절했어요")).toBeVisible();
  await expect(page.getByTestId("admin-tab-pending")).toContainText("1");
  await page.getByTestId("admin-tab-list").click();
  await expect(page.getByTestId("member-search")).toBeVisible();
  await page.getByTestId("member-search").fill("다람쥐");
  await expect(page.locator('[data-testid^="member-row-"]')).toHaveCount(1);
});

test("가입 방식: 받지 않음 → [저장] → 로그인 화면에 · 연령 안내 문장이 비면 고칠 곳 · 초대 코드 만들기 / 지우기", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/members?tab=join");
  await expect(save(page)).toBeDisabled();
  await page.getByTestId("join-age-text").fill("");
  await expect(page.getByTestId("savebar").getByRole("button", { name: /^고칠 곳:/ })).toBeVisible();
  await page.getByTestId("join-age-text").fill("만 14세 미만은 가입할 수 없어요.");
  await page.getByTestId("join-mode").getByRole("button", { name: "받지 않음" }).click();
  await expect(page.getByTestId("invite-card")).toContainText("지금은 가입을 받지 않아요");
  await save(page).click();
  await expect(save(page)).toBeDisabled();

  await page.getByTestId("invite-new").click();
  await page.getByTestId("invite-new-dialog").getByRole("button", { name: "끝나는 날 없음" }).click();
  await page.getByTestId("invite-new-dialog").getByRole("button", { name: "1번" }).click();
  await page.getByTestId("invite-new-ok").click();
  await expect(page.getByText(/초대 코드 .+ 만들었어요/)).toBeVisible();
  const made = page.locator('li[data-testid^="invite-"]').filter({ hasText: "끝나는 날 없음" }).filter({ hasText: "1번 남음" });
  await expect(made).toHaveCount(1);
  await made.getByRole("button", { name: /지우기$/ }).click();
  await page.getByTestId("admin-ask-ok").click();
  await expect(page.getByText("초대 코드를 지웠어요 · 이 코드로는 더 못 들어와요")).toBeVisible();
  await expect(made).toHaveCount(0);

  await become(page, "손님");
  await page.goto("/login");
  await expect(page.getByText("지금은 가입을 받지 않아요").first()).toBeVisible();
});

test("맡기기: \"멤버 관리\"를 끄고 [저장] → 공동 작성자에게 멤버 탭이 안 보여요 · \"게시판 설정\"을 끄면 권한도 잠겨요", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/members?tab=delegate");
  await expect(page.getByTestId("delegate-count")).toHaveText("지금 9 / 9가지 맡김");
  await expect(page.getByTestId("delegate-world")).toHaveCount(0); // 세계형은 V2
  await page.getByTestId("delegate-boards").click();
  await expect(page.getByTestId("delegate-perm")).toBeDisabled();
  await expect(page.getByTestId("delegate-perm")).toHaveAttribute("aria-checked", "false");
  await page.getByTestId("delegate-boards").click();
  await expect(page.getByTestId("delegate-perm")).toBeEnabled();
  await expect(page.getByTestId("delegate-perm")).toHaveAttribute("aria-checked", "false"); // 같이 꺼진 것은 다시 켜야 해요
  await page.getByTestId("delegate-perm").click();
  await page.getByTestId("delegate-members").click();
  await expect(page.getByTestId("delegate-count")).toHaveText("지금 8 / 9가지 맡김");
  await save(page).click();
  await expect(save(page)).toBeDisabled();
  await become(page, "공동 작성자");
  await page.goto("/admin/members");
  await expect(page.getByTestId("admin-tab-list")).toHaveCount(0);
  await expect(page.getByTestId("pending-tab")).toBeVisible();
});

test("내 정보: 이름 바꾸기 · 비밀번호(틀리면 알림 · 바꾸면 알림) · 탈퇴는 \"탈퇴\"를 써야", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "멤버", "/admin/me");
  await expect(page.getByTestId("me-role")).toHaveText("멤버");
  await page.getByTestId("me-name").fill("은행잎");
  await page.getByTestId("me-name-save").click();
  await expect(page.getByText("이미 쓰는 이름이에요")).toBeVisible();
  await page.getByTestId("me-name").fill("밤알");
  await page.getByTestId("me-name-save").click();
  await expect(page.getByText("이름을 바꿨어요")).toBeVisible();
  await expect(page.getByTestId("admin").getByText("밤알 · 멤버")).toBeVisible();

  await page.getByTestId("me-pw").click();
  await page.getByTestId("me-pw-0").fill("wrong-password");
  await page.getByTestId("me-pw-1").fill("newpassword1");
  await page.getByTestId("me-pw-2").fill("newpassword2");
  await expect(page.getByTestId("me-pw-err")).toHaveText("새 비밀번호가 서로 달라요");
  await expect(page.getByTestId("me-pw-ok")).toBeDisabled();
  await page.getByTestId("me-pw-2").fill("newpassword1");
  await page.getByTestId("me-pw-ok").click();
  await expect(page.getByTestId("me-pw-err")).toContainText("지금 비밀번호가 맞지 않아요");
  await page.getByTestId("me-pw-0").fill("practice1234");
  await page.getByTestId("me-pw-ok").click();
  await expect(page.getByText(/비밀번호를 바꿨어요/)).toBeVisible();

  await page.getByTestId("me-leave").click();
  await expect(page.getByTestId("admin-ask-ok")).toBeDisabled();
  await page.getByTestId("admin-ask-typed").fill("탈퇴");
  await page.getByTestId("admin-ask-ok").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText("탈퇴했어요")).toBeVisible();
  await expect(page.getByRole("button", { name: /^보는 사람 · 손님/ })).toBeVisible();

  await become(page, "주인");
  await page.goto("/admin/me");
  await expect(page.getByTestId("me-leave")).toHaveCount(0);
  await expect(page.getByText("주인은 탈퇴할 수 없어요", { exact: false })).toBeVisible();
});

test("멤버 · 내 정보 화면: 콘솔 오류 없음 · 가로 넘침 없음 · 이름 없는 단추 없음 · 폰은 누르는 자리 44px", async ({ page }, info) => {
  test.setTimeout(90_000); // 다섯 화면 + 찍어 두기
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await openAdmin(page, "주인", "/admin/members");
  const paths = ["list", "pending", "join", "delegate"].map((t) => `/admin/members?tab=${t}`).concat(["/admin/me"]);
  for (const p of paths) {
    await page.goto(p);
    await expect(page.getByTestId("admin")).toBeVisible();
    await page.waitForTimeout(300);
    expect(await horizontalOverflow(page), p).toBe(0);
    expect(await unnamedControls(page), p).toEqual([]);
    if (info.project.name === "mobile") {
      const small = (await smallTargets(page)).filter((t) => !/보는 사람/.test(t.text));
      expect(small, p).toEqual([]);
    }
  }
  // 멤버 탭의 쪽 번호(PC 6 · 모바일 5 — 아홉 명이라 2쪽)
  await page.goto("/admin/members");
  await expect(page.getByRole("navigation", { name: "쪽" }).getByRole("button")).toHaveCount(2);
  await page.screenshot({ path: `test-results/f21-members-${info.project.name}.png`, fullPage: true });
  await page.goto("/admin/members?tab=pending");
  await page.screenshot({ path: `test-results/f21-pending-${info.project.name}.png`, fullPage: true });
  await page.goto("/admin/members?tab=join");
  await page.screenshot({ path: `test-results/f21-join-${info.project.name}.png`, fullPage: true });
  await page.goto("/admin/members?tab=delegate");
  await page.screenshot({ path: `test-results/f21-delegate-${info.project.name}.png`, fullPage: true });
  await page.goto("/admin/me");
  await page.screenshot({ path: `test-results/f21-me-${info.project.name}.png`, fullPage: true });
  expect(errors).toEqual([]);
});
