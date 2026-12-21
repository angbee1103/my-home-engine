import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";
import { solidPng } from "./png";

/**
 * F20 ① — 제어판 틀 + 홈 · 테마 구역(시안 12-1).
 * - 구역 · 탭은 역할마다 달라요(주인 = 다섯 구역 · 멤버 = 내 정보만 · 손님 · 승인 대기 = 막는 화면).
 * - 고친 값은 [저장]을 눌러야 홈에 걸려요. 고칠 곳이 있으면 저장이 막혀요. 저장 안 하고 나가면 물어요.
 * - 테마 복제 · 지우기는 확인 뒤 바로.
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC");

async function openAdmin(page: Page, who: string, path = "/admin") {
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  await become(page, who);
  await page.goto(path);
}

const save = (page: Page) => page.getByTestId("savebar").getByRole("button", { name: /^저장/ });

test("역할마다 보이는 구역 — 주인 다섯 · 멤버는 내 정보만 · 손님 · 승인 대기는 막는 화면", async ({ page }) => {
  await openAdmin(page, "주인");
  await expect(page).toHaveURL(/\/admin\/home$/);
  for (const s of ["home", "boards", "members", "trash", "me"]) await expect(page.getByTestId(`admin-sec-${s}`)).toBeVisible();
  await expect(page.getByTestId("admin-tab-info")).toHaveAttribute("aria-selected", "true");

  await become(page, "멤버");
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/me$/);
  await expect(page.getByTestId("admin-sec-me")).toBeVisible();
  await expect(page.getByTestId("admin-sec-home")).toHaveCount(0);
  // 멤버가 홈 구역 주소로 와도 내 정보로
  await page.goto("/admin/home");
  await expect(page).toHaveURL(/\/admin\/me$/);

  for (const who of ["손님", "승인 대기"]) {
    await become(page, who);
    await page.goto("/admin/home");
    await expect(page.getByTestId("admin")).toHaveCount(0);
    await expect(page.getByTestId("admin-info")).toHaveCount(0);
  }
});

test("공동 작성자(맡기기 켬)는 홈 · 테마 구역을 고쳐요", async ({ page }) => {
  await openAdmin(page, "공동 작성자", "/admin/home?tab=themes");
  await expect(page.getByTestId("admin-themes")).toBeVisible();
  await expect(page.getByTestId("admin-tab-info")).toBeVisible();
});

test("홈 이름: 고치면 저장 줄 · [저장]하면 메뉴줄에 · [되돌리기]하면 처음대로", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/home?tab=info");
  const name = page.getByTestId("admin-home-name");
  await expect(save(page)).toBeDisabled();
  await name.fill("새 이름 홈");
  await expect(save(page)).toBeEnabled();
  await page.getByTestId("savebar").getByRole("button", { name: "되돌리기" }).click();
  await expect(name).toHaveValue("예시 홈");

  await name.fill("새 이름 홈");
  await page.getByTestId("admin-home-en").fill("new home");
  await expect(page.getByTestId("admin-home-en")).toHaveValue("NEW HOME");
  await save(page).click();
  await expect(save(page)).toBeDisabled();
  await expect(page.getByTestId("menubar")).toContainText("새 이름 홈");
  await page.reload();
  await expect(page.getByTestId("admin-home-name")).toHaveValue("새 이름 홈");
});

test("검색 엔진 스위치(B14): 처음 값 꺼짐 · 켜고 [저장]하면 새로 고쳐도 켜짐", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/home?tab=info");
  const sw = page.getByTestId("admin-search-open");
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await expect(sw).toContainText("꺼짐");
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await save(page).click();
  await expect(save(page)).toBeDisabled();
  await page.reload();
  await expect(page.getByTestId("admin-search-open")).toHaveAttribute("aria-checked", "true");
});

test("고칠 곳이 있으면 저장이 막히고 그 자리로 가요", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/home?tab=look");
  await page.getByTestId("admin-theme-name").fill("");
  await expect(save(page)).toBeDisabled();
  const fix = page.getByTestId("savebar").getByRole("button", { name: /^고칠 곳:/ });
  await expect(fix).toBeVisible();
  await page.getByTestId("admin-tab-info").click();
  await fix.click();
  await expect(page.getByTestId("admin-tab-look")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("admin-theme-name").fill("종이 2");
  await expect(save(page)).toBeEnabled();
});

test("저장 안 하고 나가면 물어요 — 머무르기 · 버리고 나가기", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/home?tab=info");
  await page.getByTestId("admin-home-intro").fill("바뀐 소개");
  await page.getByRole("link", { name: /홈/ }).first().click();
  const dlg = page.getByRole("alertdialog", { name: "저장하지 않고 나갈까요?" });
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText("1곳");
  await dlg.getByRole("button", { name: "머무르기" }).click();
  await expect(page).toHaveURL(/\/admin\/home/);
  await expect(page.getByTestId("admin-home-intro")).toHaveValue("바뀐 소개");
  // 다른 구역으로 옮기는 것은 제어판 안이라 묻지 않아요(고친 값도 남아요)
  await page.getByTestId("admin-sec-boards").click();
  await expect(page).toHaveURL(/\/admin\/boards/);
  await expect(dlg).toHaveCount(0);
  await page.getByTestId("admin-sec-home").click();
  await expect(page.getByTestId("admin-home-intro")).toHaveValue("바뀐 소개");
  await page.getByRole("link", { name: /홈/ }).first().click();
  await dlg.getByRole("button", { name: "버리고 나가기" }).click();
  await expect(page.getByTestId("home")).toBeVisible();
  await page.goto("/admin/home?tab=info");
  await expect(page.getByTestId("admin-home-intro")).not.toHaveValue("바뀐 소개");
});

test("테마 목록: 복제는 바로 · 지우기는 확인 뒤(되돌릴 수 없음) · 대표 테마는 못 지워요", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/home?tab=themes");
  const rows = page.getByTestId("admin-themes").locator("[data-testid^='admin-theme-t-'], [data-testid^='admin-theme-']").filter({ has: page.getByRole("button", { name: "고치기" }) });
  await expect(rows).toHaveCount(3);
  const night = page.getByTestId("admin-theme-t-night");
  await night.getByRole("button", { name: "복제" }).click();
  await expect(rows).toHaveCount(4);
  const copy = rows.filter({ hasText: "밤 산책" }).last();
  await copy.getByRole("button", { name: "지우기" }).click();
  const dlg = page.getByRole("alertdialog");
  await expect(dlg).toContainText("되돌릴 수 없어요");
  await dlg.getByRole("button", { name: "지우기" }).click();
  await expect(rows).toHaveCount(3);
  await expect(page.getByTestId("admin-theme-t-paper").getByRole("button", { name: "지우기" })).toBeDisabled();
});

test("색 · 글꼴: 샘플 컬러칩 · 구글 폰트 · 저장하면 홈에 걸려요", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/home?tab=look");
  await page.getByRole("button", { name: "숲" }).click();
  const bg = await page.getByTestId("admin-hex-bg").inputValue();
  expect(bg).toMatch(/^#[0-9a-f]{6}$/);
  await page.getByTestId("admin-font-more-body").click();
  const fd = page.getByRole("dialog", { name: /다른 글꼴/ });
  await fd.getByTestId("admin-google-name").fill("Jua");
  await fd.getByTestId("admin-google-add").click();
  await expect(fd).toContainText("Jua");
  await page.keyboard.press("Escape");
  await expect(fd).toHaveCount(0);
  await expect(page.getByTestId("admin-font-body").getByRole("button", { pressed: true })).toContainText("Jua");
  await save(page).click();
  await expect(save(page)).toBeDisabled();
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--c-bg").trim())).toBe(bg);
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--font-body").trim())).toContain("Jua");
});

test("로고를 그림으로 올리고 저장하면 메뉴줄에 그림 로고", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/home?tab=info");
  await page.getByTestId("admin-logo-mode").getByRole("button", { name: "그림" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("admin-logo-up").click();
  await (await chooser).setFiles({ name: "logo.png", mimeType: "image/png", buffer: solidPng(120, 40) });
  // 올리기가 끝나 미리보기에 그림이 뜬 뒤 저장
  await expect(page.getByTestId("admin-info").getByRole("img", { name: "예시 홈" })).toBeVisible();
  await save(page).click();
  await expect(page.getByTestId("menubar").getByTestId("home-logo-img")).toBeVisible();
});

test("바탕 · 효과: 바탕 사진 · 녹음 효과음 · 내 음원 올리기 · [바꾸러 가기]는 고치는 테마를 들고 가요", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/home?tab=wall");
  await page.getByTestId("admin-wall-kind").getByRole("button", { name: "사진" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("admin-wall-add").click();
  await (await chooser).setFiles({ name: "wall.png", mimeType: "image/png", buffer: solidPng(64, 64) });
  await expect(page.getByTestId("admin-wall-photos").locator("img")).toHaveCount(1);

  await page.getByTestId("admin-sfx-keys").getByRole("button", { name: "마우스 클릭" }).click();
  await expect(page.getByTestId("admin-sfx-keys").getByRole("button", { name: "마우스 클릭" })).toHaveAttribute("aria-pressed", "true");
  const sfx = page.waitForEvent("filechooser");
  await page.getByTestId("admin-sfx-up").click();
  await (await sfx).setFiles({ name: "내 딸깍.mp3", mimeType: "audio/mpeg", buffer: readFileSync(join(process.cwd(), "public/sfx/mouse.mp3")) });
  await expect(page.getByTestId("admin-sfx-keys").getByRole("button", { name: "내 음원" })).toHaveAttribute("aria-pressed", "true");
  await save(page).click();
  await expect(save(page)).toBeDisabled();

  await page.getByTestId("admin-go-fx").getByRole("link").click();
  await expect(page).toHaveURL(/\/admin\/fx\?theme=/);
});

test("네 탭 · 다섯 구역: 콘솔 오류 없음 · 가로 넘침 없음 · 이름 없는 단추 없음 · 폰은 누르는 자리 44px", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await openAdmin(page, "주인", "/admin/home?tab=info");
  const paths = ["info", "themes", "look", "wall"].map((t) => `/admin/home?tab=${t}`).concat(["/admin/boards", "/admin/members", "/admin/trash", "/admin/me"]);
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
  expect(errors).toEqual([]);
});
