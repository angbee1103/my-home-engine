import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";

/**
 * F20 ② — 제어판 › 게시판(시안 12-3 · 12-4) · 테마 팩 가져오기 · 내보내기(D5 5장 · 9장).
 * - 게시판: 기본 · 목록 모양 · 권한 세 탭 · 메뉴 순서 ↑↓ · 새 게시판 · 바깥 링크 · 지우기(이름 쓰기 → 휴지통).
 * - 고친 값은 홈 · 테마 구역과 같은 [저장] 줄 하나로.
 * - 테마 팩: 내보내기(만든 사람 적는 작은 창) → 받은 파일을 그대로 가져오기(요약 창) → 새 테마 "○○ 2".
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC");
const save = (page: Page) => page.getByTestId("savebar").getByRole("button", { name: /^저장/ });
const row = (page: Page, name: string) => page.getByTestId("board-row").filter({ hasText: name });

async function openAdmin(page: Page, who: string, path: string) {
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  await become(page, who);
  await page.goto(path);
  await expect(page.getByTestId("admin")).toBeVisible();
}

test("역할 — 주인 · 공동 작성자는 게시판 구역 · 멤버 · 손님은 막힘", async ({ page }) => {
  await openAdmin(page, "주인", "/admin/boards");
  await expect(page.getByTestId("admin-boards")).toBeVisible();
  await expect(row(page, "일기")).toBeVisible();
  await expect(page.getByTestId("board-row").filter({ hasText: "세계" })).toHaveCount(0); // 세계형은 V1에 안 보여요
  await become(page, "공동 작성자");
  await page.goto("/admin/boards?board=b-diary&tab=perm");
  await expect(page.getByTestId("board-view")).toBeVisible();
  await become(page, "멤버");
  await page.goto("/admin/boards?board=b-diary&tab=perm");
  await expect(page.getByTestId("board-view")).toHaveCount(0);
  await expect(page.getByTestId("board-row")).toHaveCount(0);
  await become(page, "손님");
  await page.goto("/admin/boards");
  await expect(page.getByTestId("admin")).toHaveCount(0);
});

test("기본: 이름 고치기 → [저장] · 같은 이름이면 고칠 곳 · 순서 ↑↓", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/boards?board=b-diary&tab=basic");
  const name = page.getByTestId("board-name");
  await expect(save(page)).toBeDisabled();
  await name.fill("사진첩");
  await expect(save(page)).toBeDisabled();
  await expect(page.getByTestId("savebar").getByRole("button", { name: /^고칠 곳:/ })).toBeVisible();
  await name.fill("하루 일기");
  await expect(row(page, "하루 일기")).toBeVisible(); // 목록에도 바로(저장 전 초안)
  await page.getByRole("button", { name: "하루 일기 아래로" }).click();
  await expect(save(page)).toBeEnabled();
  await save(page).click();
  await expect(save(page)).toBeDisabled();
  await page.reload();
  await expect(page.getByTestId("board-name")).toHaveValue("하루 일기");
  const names = await page.getByTestId("board-row").allTextContents();
  const at = names.findIndex((t) => t.includes("하루 일기"));
  expect(at).toBeGreaterThan(0); // 맨 위에서 한 칸 내려갔어요
  await page.goto("/b/b-diary");
  await expect(page.getByRole("heading", { name: /하루 일기/ }).first()).toBeVisible();
});

test("목록 모양 · 권한: 사진 카드로 바꾸면 한 쪽 개수도 · 공동 작성자부터면 \"멤버까지\" 못 골라요", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/boards?board=b-diary&tab=list");
  await page.getByTestId("board-theme").getByRole("button", { name: "사진 카드" }).click();
  await expect(page.getByTestId("board-per_pc")).toContainText("9");
  await page.getByTestId("board-tab-perm").click();
  await page.getByTestId("board-view").getByRole("button", { name: "공동 작성자부터" }).click();
  await expect(page.getByTestId("board-write").getByRole("button", { name: "멤버까지" })).toBeDisabled();
  await expect(page.getByTestId("board-show-member").getByRole("button").first()).toBeDisabled();
  await save(page).click();
  await expect(save(page)).toBeDisabled();
  // 손님에게는 메뉴 · 게시판이 안 보여요
  await become(page, "손님");
  await page.goto("/b/b-diary");
  await expect(page.getByText("누구나 보는 글")).toHaveCount(0);
});

test("새 게시판 → 메뉴 맨 아래 · 지우기는 이름을 써야 · 지웠다는 알림", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/boards");
  await page.getByTestId("board-add").click();
  const dlg = page.getByTestId("board-new");
  await expect(page.getByTestId("board-new-ok")).toBeDisabled();
  await page.getByTestId("board-new-name").fill("그림 로그");
  await dlg.getByRole("button", { name: /포스팅형/ }).click();
  await page.getByTestId("board-new-ok").click();
  await expect(row(page, "그림 로그")).toBeVisible();
  const last = (await page.getByTestId("board-row").allTextContents()).at(-1)!;
  expect(last).toContain("그림 로그");
  await row(page, "그림 로그").click();
  await page.getByTestId("board-delete").click();
  const ask = page.getByRole("alertdialog");
  const ok = ask.getByRole("button", { name: "게시판 지우기" });
  await expect(ok).toBeDisabled();
  await ask.locator("#ask-typed").fill("그림 로그");
  await ok.click();
  await expect(row(page, "그림 로그")).toHaveCount(0);
  await expect(page.getByText(/"그림 로그" 게시판을 지웠어요/)).toBeVisible(); // 휴지통 화면은 F21 — 되살리기는 단위 시험에서
});

test("바깥 링크: https만 · 더하면 목록에 · 지우기는 바로", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/boards");
  await page.getByTestId("link-add").click();
  await page.getByTestId("link-new-name").fill("신청서");
  await page.getByTestId("link-new-url").fill("javascript:alert(1)");
  await expect(page.getByTestId("link-new-ok")).toBeDisabled();
  await page.getByTestId("link-new-url").fill("https://example.com/form");
  await page.getByTestId("link-new-ok").click();
  await expect(row(page, "신청서")).toBeVisible();
  await row(page, "신청서").click();
  await expect(page.getByTestId("board-tab-perm")).toHaveCount(0);
  await expect(page.getByTestId("link-url")).toHaveValue("https://example.com/form");
  await page.getByTestId("link-url").fill("http://example.com");
  await expect(save(page)).toBeDisabled();
  await page.getByTestId("savebar").getByRole("button", { name: "되돌리기" }).click();
  await page.getByTestId("board-delete").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "지우기" }).click();
  await expect(row(page, "신청서")).toHaveCount(0);
});

test("폰: 목록 → 고르면 설정 → ← 게시판 목록", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "폰");
  await openAdmin(page, "주인", "/admin/boards");
  await row(page, "일기").click();
  await expect(page.getByTestId("board-name")).toBeVisible();
  await expect(page.getByTestId("board-row")).toHaveCount(0);
  await page.getByTestId("board-back").click();
  await expect(row(page, "일기")).toBeVisible();
});

test("테마 팩: 내보내기 → 받은 파일을 가져오기 → 새 테마 \"종이 2\" · 대표는 그대로", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/home?tab=themes");
  await page.getByTestId("admin-pack-export").first().click();
  const exp = page.getByTestId("admin-pack-export-dlg");
  await expect(exp).toContainText("앨범에서 고른 사진");
  await page.getByTestId("admin-pack-by").fill("<b>만든이</b>");
  const wait = page.waitForEvent("download");
  await page.getByTestId("admin-pack-export-ok").click();
  const dl = await wait;
  // 파일 이름은 화면 알림으로 봐요(시험 기계의 언어 설정에 따라 브라우저가 한글 이름을 "download"로 바꿔 줘요)
  await expect(page.getByText('"종이.theme" 파일을 내려받았어요')).toBeVisible();
  const bytes = readFileSync((await dl.path())!);
  expect(bytes.subarray(0, 2).toString()).toBe("PK");
  // 그 파일을 그대로 가져오기
  await page.getByTestId("admin-pack-file").setInputFiles({ name: "종이.theme", mimeType: "application/zip", buffer: bytes });
  const sum = page.getByTestId("admin-pack-summary");
  await expect(sum).toBeVisible();
  await expect(page.getByTestId("admin-pack-credit-by")).toHaveText("만든 사람 · <b>만든이</b>"); // 글자로만
  await expect(page.getByTestId("admin-pack-counts")).toContainText("위젯");
  await page.getByTestId("admin-pack-import-ok").click();
  await expect(page.getByText(/테마를 가져왔어요/)).toBeVisible();
  await expect(page.getByTestId("admin-themes")).toContainText("종이 2");
  // 망가진 파일은 하나도 안 가져와요
  await page.getByTestId("admin-pack-file").setInputFiles({ name: "x.theme", mimeType: "application/zip", buffer: Buffer.from("not a zip") });
  await expect(page.getByText("테마 팩 파일이 아니거나 망가진 파일이에요")).toBeVisible();
  await expect(page.getByTestId("admin-pack-summary")).toBeHidden();
});

test("게시판 구역: 콘솔 오류 없음 · 가로 넘침 없음 · 이름 없는 단추 없음 · 폰은 44px", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await openAdmin(page, "주인", "/admin/boards");
  const paths = ["basic", "list", "perm"].flatMap((t) => ["b-diary", "b-card", "b-pair", "b-todo", "b-session", "b-album"].map((b) => `/admin/boards?board=${b}&tab=${t}`)).concat(["/admin/boards?board=b-link&tab=basic"]);
  for (const p of paths) {
    await page.goto(p);
    await expect(page.getByTestId("admin-boards")).toBeVisible();
    await page.waitForTimeout(150);
    expect(await horizontalOverflow(page), p).toBe(0);
    expect(await unnamedControls(page), p).toEqual([]);
    if (info.project.name === "mobile") expect(await smallTargets(page), p).toEqual([]);
  }
  expect(errors).toEqual([]);
});
