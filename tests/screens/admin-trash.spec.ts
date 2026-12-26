import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";

/**
 * F21 ② — 제어판 › 휴지통 · 백업 · 버전 · 공지(시안 12-7) · 내 정보의 "내가 지운 것"(12-8 · D2 4-6) · 홈 첫 화면의 보안 공지 띠(D8 7-3).
 * - 되살리기 · 영구 삭제 · 비우기 · 백업 만들기 · 가져오기 · 되돌리기는 확인 창 뒤 바로 · 백업 알림은 [저장] 줄.
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC");
const ask = (page: Page) => page.getByRole("alertdialog");

async function openAdmin(page: Page, who: string, path: string) {
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  await become(page, who);
  await page.goto(path);
  await expect(page.getByTestId("admin")).toBeVisible();
}

test("역할 — 주인은 탭 셋 · 백업을 안 맡은 공동 작성자는 백업 탭 없음 · 멤버는 휴지통 주소로 와도 내 정보", async ({ page }) => {
  await openAdmin(page, "주인", "/admin/trash");
  for (const t of ["trash", "backup", "ver"]) await expect(page.getByTestId(`admin-tab-${t}`)).toBeVisible();
  await expect(page.getByTestId("trash-tab")).toBeVisible();
  await expect(page.getByTestId("trash-empty")).toBeVisible();
  await expect(page.getByTestId("savebar")).toHaveCount(0);
  await page.getByTestId("admin-tab-backup").click();
  await expect(page.getByTestId("backup-tab")).toBeVisible();
  await expect(page.getByTestId("savebar")).toBeVisible();
  await become(page, "멤버");
  await page.goto("/admin/trash");
  await expect(page).toHaveURL(/\/admin\/me$/);
});

test("휴지통: 거르기 · 고르기 · 되살리기 · 영구 삭제 · 비우기(\"비우기\"를 써야 눌림)", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/trash");
  const rows = page.locator('[data-testid^="trash-row-"]');
  const n0 = await rows.count();
  expect(n0).toBeGreaterThan(0);
  await page.getByTestId("trash-filter").getByRole("button", { name: "게시판" }).click();
  await expect(rows.first()).toContainText("게시판");
  await page.getByTestId("trash-filter").getByRole("button", { name: "전체" }).click();

  await rows.first().getByRole("checkbox").click();
  await expect(page.getByTestId("trash-restore")).toHaveText("되살리기 1개");
  await page.getByTestId("trash-restore").click();
  await expect(page.getByText(/되살렸어요/)).toBeVisible();

  await rows.first().getByRole("checkbox").click();
  await page.getByTestId("trash-purge").click();
  await expect(ask(page)).toContainText("되돌릴 수 없어요");
  await page.getByTestId("admin-ask-ok").click();
  await expect(page.getByText(/영구 삭제했어요/)).toBeVisible();

  await page.getByTestId("trash-empty").click();
  await expect(page.getByTestId("admin-ask-ok")).toBeDisabled();
  await page.getByTestId("admin-ask-typed").fill("비우기");
  await page.getByTestId("admin-ask-ok").click();
  await expect(page.getByTestId("trash-none")).toBeVisible();
});

test("공동 작성자: 게시판 줄은 영구 삭제 셈에서 빠짐(X1-11)", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "공동 작성자", "/admin/trash?tab=trash");
  await page.getByTestId("trash-filter").getByRole("button", { name: "게시판" }).click();
  const row = page.locator('[data-testid^="trash-row-"]').first();
  if ((await row.count()) === 0) test.skip(true, "지운 게시판이 없어요");
  await row.getByRole("checkbox").click();
  await expect(page.getByTestId("trash-purge")).toHaveText("영구 삭제 0개");
  await expect(page.getByTestId("trash-purge")).toBeDisabled();
  await expect(page.getByText("지운 게시판은 주인만 영구 삭제해요")).toBeVisible();
});

test("백업: 만들기(경고 창 · 내려받기) → 가져오기 요약 → 바꾸기 두 줄 → 홈 이름 → 되돌리기 목록 · 알림 스위치는 저장 줄", async ({ page }, info) => {
  pcOnly(info);
  await openAdmin(page, "주인", "/admin/trash?tab=backup");
  await page.getByTestId("backup-make").click();
  await expect(ask(page)).toContainText("비공개 글도 들어가요");
  await expect(ask(page)).toContainText("휴지통에 있는 것은 들어가지 않아요");
  const dl = page.waitForEvent("download");
  await page.getByTestId("admin-ask-ok").click();
  const file = await dl;
  // 한글 이름(…-백업-날짜.zip)은 시험용 크로뮴이 "download"로 바꿔 보여 줘요 — 이름 자체는 단위 시험(backupFileName)이 봐요
  expect(file.suggestedFilename()).toMatch(/(\.zip|^download)$/);
  const path = await file.path();
  await expect(page.getByTestId("backup-last")).toContainText("오늘");

  await page.getByTestId("backup-file").setInputFiles(path);
  await expect(page.getByTestId("backup-summary")).toContainText("이 홈에서 만든 파일이에요");
  await page.getByTestId("backup-mode").getByRole("button", { name: "지금 홈을 바꾸기" }).click();
  await expect(page.getByTestId("backup-replace-lines").first()).toContainText("예전 범위로 돌아가요");
  await page.getByTestId("backup-go").click();
  await expect(page.getByTestId("admin-ask-ok")).toBeDisabled();
  const homeName = (await ask(page).locator("label").innerText()).match(/"(.+)"/)?.[1] ?? "";
  await page.getByTestId("admin-ask-typed").fill(homeName);
  await page.getByTestId("admin-ask-ok").click();
  await expect(page.getByText(/가져왔어요/)).toBeVisible();
  await expect(page.getByTestId("backup-auto-0")).toContainText("가져오기 직전");

  await page.getByTestId("backup-remind").click();
  await expect(page.getByTestId("savebar")).toContainText("1");
  await page.getByTestId("savebar").getByRole("button", { name: /^저장/ }).click();
  await expect(page.getByTestId("backup-remind")).toHaveAttribute("aria-checked", "false");
});

test("버전 · 공지: 새 버전 · 지금 점검하기(일곱 줄 · 저장 공간 막대) · 읽음 · 홈 첫 화면 띠는 주인에게만", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  await become(page, "공동 작성자");
  await expect(page.getByTestId("security-band")).toHaveCount(0);
  await become(page, "주인");
  await expect(page.getByTestId("security-band")).toBeVisible();
  await page.getByTestId("security-band-read").click();
  await expect(page.getByTestId("security-band")).toHaveCount(0);

  await page.goto("/admin/trash?tab=ver");
  await expect(page.getByTestId("ver-latest")).toContainText("0.1.1");
  await page.getByTestId("ver-check-now").click();
  await expect(page.locator('[data-testid^="ver-check-"]').filter({ hasNot: page.getByTestId("ver-check-now") })).toHaveCount(9);
  await expect(page.getByTestId("ver-check-usage")).toContainText("%");
  await expect(page.getByTestId("ver-check-dbsize")).toContainText("%");
  // 사용량 보러 가기 두 줄(B14) — 새 창 · 바깥 주소
  await expect(page.getByTestId("ver-usage-supabase")).toHaveAttribute("href", /^https:\/\/supabase\.com\/dashboard\//);
  await expect(page.getByTestId("ver-usage-vercel")).toHaveAttribute("href", /^https:\/\/vercel\.com\//);
  await expect(page.getByTestId("ver-usage-vercel")).toHaveAttribute("rel", /noopener/);
  await expect(page.getByTestId("notice-unread")).toContainText("2");
  await page.getByTestId("notice-read-all").click();
  await expect(page.getByTestId("notice-unread")).toHaveCount(0);
});

test("연결 점검의 [시험 알림 보내기]는 주인에게만 · 안 켠 기기면 그렇다고 한 줄", async ({ page }) => {
  await page.goto("/");
  await become(page, "공동 작성자");
  await page.goto("/admin/trash?tab=ver");
  await expect(page.getByTestId("ver-check-now")).toBeVisible();
  await expect(page.getByTestId("ver-push-test")).toHaveCount(0);
  await become(page, "주인");
  await page.goto("/admin/trash?tab=ver");
  await expect(page.getByTestId("ver-push-test-line")).toHaveCount(0);
  await page.getByTestId("ver-push-test").click();
  await expect(page.getByTestId("ver-push-test-line")).toContainText("기기 알림을 안 켰어요");
  await page.getByTestId("ver-check-now").click();
  await expect(page.getByTestId("ver-check-db")).toBeVisible();
  await expect(page.getByTestId("ver-push-test-line")).toBeVisible();
  expect(await horizontalOverflow(page)).toBe(0);
  expect(await unnamedControls(page)).toEqual([]);
  if (page.viewportSize()!.width < 500) expect(await smallTargets(page)).toEqual([]);
});

test("내 정보: 멤버는 내가 지운 것을 그 자리에서 되살려요", async ({ page }, info) => {
  pcOnly(info);
  await page.goto("/");
  await become(page, "멤버");
  // 멤버가 쓴 글 하나를 지운 것처럼(가짜 자료를 바로 고침 — 글쓰기 화면을 거치지 않으려고)
  await page.evaluate(() => {
    const raw = localStorage.getItem("v2.fake.db");
    if (!raw) return;
    const d = JSON.parse(raw) as { posts: { author_id: string | null; deleted_at: string | null; deleted_by: string | null }[] };
    const p = d.posts.find((x) => x.author_id === "u-mem1" && x.deleted_at === null);
    if (p) Object.assign(p, { deleted_at: new Date().toISOString(), deleted_by: "u-mem1" });
    localStorage.setItem("v2.fake.db", JSON.stringify(d));
  });
  await page.goto("/admin/me");
  await expect(page.getByTestId("me-section")).toBeVisible();
  const list = page.getByTestId("me-trash-list");
  await expect(list).toBeVisible();
  const n = await list.locator("li").count();
  await list.locator("li").first().getByRole("button", { name: /되살리기$/ }).click();
  await expect(page.getByText(/되살렸어요/)).toBeVisible();
  await expect(list.locator("li")).toHaveCount(n - 1);
});

test("관리 기록(백엔드 B3) — 주인만 · 백업 탭 오른쪽에 백업 기록과 같은 모양 · 코드는 안 보여요", async ({ page }) => {
  await openAdmin(page, "주인", "/admin/trash?tab=backup");
  await expect(page.getByTestId("audit-card")).toContainText("아직 기록이 없어요");
  // 멤버 탭에서 다시 정하기 코드를 만들면 기록에 한 줄(창에도 "기록에 남아요")
  await page.goto("/admin/members");
  await page.getByTestId("member-code-u-mem2").click();
  await expect(ask(page)).toContainText("만든 사람과 시간은 기록에 남아요.");
  await page.getByTestId("admin-ask-ok").click();
  const code = ((await page.getByTestId("member-code-value").textContent()) ?? "").trim();
  expect(code).toMatch(/^R-/);
  await page.getByTestId("member-code-show").getByRole("button", { name: "닫기", exact: true }).click();
  await page.goto("/admin/trash?tab=backup");
  const rows = page.getByTestId("audit-card").getByTestId("audit-row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("다시 정하기 코드 만들기 · 은행잎");
  await expect(rows.first()).toContainText("솔방울");
  await expect(page.getByTestId("audit-card")).not.toContainText(code);
  // 공동 작성자(백업을 맡아도)에게는 그 칸이 없어요
  await become(page, "공동 작성자");
  await page.goto("/admin/trash?tab=backup");
  await expect(page.getByTestId("backup-tab")).toBeVisible();
  await expect(page.getByTestId("audit-card")).toHaveCount(0);
});

test("화면 점검 — 넘침 · 작은 버튼(폰) · 이름 없는 버튼 · 콘솔 오류(탭 셋)", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await openAdmin(page, "주인", "/admin/trash");
  for (const tab of ["trash", "backup", "ver"]) {
    await page.goto(`/admin/trash?tab=${tab}`);
    await expect(page.getByTestId("admin")).toBeVisible();
    if (tab === "ver") await page.getByTestId("ver-check-now").click();
    expect(await horizontalOverflow(page), tab).toBe(0);
    if (info.project.name === "mobile") {
      const small = (await smallTargets(page)).filter((t) => !/보는 사람/.test(t.text));
      expect(small, tab).toEqual([]);
    }
    expect(await unnamedControls(page), tab).toEqual([]);
  }
  expect(errors).toEqual([]);
});
