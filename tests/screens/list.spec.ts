import { expect, test, type Page } from "@playwright/test";
import { become as switchTo } from "./helpers";

/**
 * F3 공통 부품 ② — 목록 틀 · 잠금 줄 · 비밀번호 창 · 공개 범위 칸 · 쓰던 글 줄을 사람마다 눌러 봐요.
 * 확인용 화면 /dev/list 위에서 해요(진짜 게시판 화면은 F7부터).
 */

const LIST = "/dev/list";
const rows = (page: Page) => page.getByTestId("post-rows");

/** 사람을 바꾸고, 그 사람의 자료가 다 올 때까지 기다려요(바뀌는 동안 화면은 옛 사람의 것을 안 보여 줘요) */
async function become(page: Page, label: string) {
  await switchTo(page, label);
  const role = { 멤버: "멤버", "멤버 2": "멤버", 주인: "주인", "공동 작성자": "공동 작성자", "승인 대기": "승인 대기", 손님: "손님" }[label] ?? label;
  await expect(page.getByTestId("list-viewer")).toContainText(role);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("불러오는 중…")).toHaveCount(0);
}

async function open(page: Page, path = LIST) {
  await page.goto(path);
  await expect(page.getByTestId("list-viewer")).not.toHaveText("…");
}

test.describe("잠금 줄과 비밀번호 창", () => {
  test("손님: 비밀번호 줄은 제목 · 날짜만 · 멤버 공개 줄은 안내 문장만 · 태그 줄에는 잠긴 글의 태그가 없어요", async ({ page }) => {
    await open(page, `${LIST}?board=b-diary&page=2`);
    const pw = rows(page).locator('[data-lock="password"]');
    await expect(pw).toContainText("일기 비밀번호 글");
    await expect(pw).toContainText(/2026\.11\.\d\d/);
    const member = rows(page).locator('[data-lock="member"]');
    await expect(member).toHaveText(/멤버에게만 보이는 글이에요 · 로그인하면 볼 수 있어요/);
    await expect(member).toHaveAttribute("href", /\/login\?next=/);
    await expect(page.locator("body")).not.toContainText("CANARY-");
    await expect(page.getByRole("button", { name: "전체 12" })).toBeVisible();
  });

  test("틀리면 칸을 비우고 남은 횟수 · 맞으면 글이 열려요", async ({ page }) => {
    await open(page, `${LIST}?board=b-diary&page=2`);
    await rows(page).locator('[data-lock="password"]').click();
    const dlg = page.getByTestId("password-dialog");
    await expect(dlg).toBeVisible();
    await dlg.getByRole("button", { name: "열기" }).click();
    await expect(dlg.getByTestId("pw-error")).toHaveText("비밀번호를 써 주세요");
    await dlg.getByLabel("글 비밀번호", { exact: true }).fill("000000");
    await dlg.getByRole("button", { name: "열기" }).click();
    await expect(dlg.getByTestId("pw-error")).toHaveText("비밀번호가 맞지 않아요. 4번 더 틀리면 5분 동안 못 열어요.");
    await expect(dlg.getByLabel("글 비밀번호", { exact: true })).toHaveValue("");
    await dlg.getByLabel("글 비밀번호", { exact: true }).fill("123456");
    await dlg.getByRole("button", { name: "열기" }).click();
    await expect(page.getByTestId("open-post")).toContainText("일기 비밀번호 글");
    await expect(page).toHaveURL(/open=p-%EC%9D%BC%EA%B8%B0-pw|open=p-일기-pw/);
  });

  test("다섯 번 틀리면 잠겨요", async ({ page }) => {
    await open(page, `${LIST}?board=b-diary&page=2`);
    await rows(page).locator('[data-lock="password"]').click();
    const dlg = page.getByTestId("password-dialog");
    for (let i = 0; i < 4; i++) {
      await dlg.getByLabel("글 비밀번호", { exact: true }).fill("000000");
      await dlg.getByRole("button", { name: "열기" }).click();
      await expect(dlg.getByTestId("pw-error")).toContainText(`${4 - i}번 더 틀리면`);
    }
    await dlg.getByLabel("글 비밀번호", { exact: true }).fill("000000");
    await dlg.getByRole("button", { name: "열기" }).click();
    await expect(dlg.getByTestId("pw-locked")).toHaveText("다섯 번 틀려서 5분 동안 이 글을 열 수 없어요.");
    await expect(dlg.getByRole("button", { name: "열기" })).toBeDisabled();
  });

  test("주소로 바로 연 비밀번호 글(숨기기 게시판)도 비밀번호 창으로 열려요", async ({ page }) => {
    await open(page, `${LIST}?board=b-log`);
    await expect(rows(page).locator("[data-lock]")).toHaveCount(0); // 숨기기 게시판은 잠금 줄이 없어요
    await open(page, `${LIST}?board=b-log&open=p-기록-pw`);
    await expect(page.getByTestId("open-locked")).toContainText("기록 비밀번호 글");
    await page.getByRole("button", { name: "비밀번호 쓰기" }).click();
    await page.getByTestId("password-dialog").getByLabel("글 비밀번호", { exact: true }).fill("123456");
    await page.getByTestId("password-dialog").getByRole("button", { name: "열기" }).click();
    await expect(page.getByTestId("open-post")).toBeVisible();
  });

  test("승인 대기: 멤버 공개 줄은 승인 안내 · 누르면 못 들어가는 화면", async ({ page }) => {
    await open(page, `${LIST}?board=b-diary&page=2`);
    await become(page, "승인 대기");
    const member = rows(page).locator('[data-lock="member"]');
    await expect(member).toHaveText(/가입이 승인되면 볼 수 있어요/);
    await member.click();
    await expect(page.getByTestId("open-gate")).toContainText("멤버에게만 보이는 글이에요");
  });

  test("남의 비공개 · 없는 글의 주소는 같은 화면", async ({ page }) => {
    await open(page, `${LIST}?board=b-diary`);
    await become(page, "멤버 2");
    await open(page, `${LIST}?board=b-diary&open=p-일기-private`);
    const a = await page.getByTestId("open-gate").innerText();
    await open(page, `${LIST}?board=b-diary&open=p-없는-글`);
    const b = await page.getByTestId("open-gate").innerText();
    expect(a).toBe(b);
    expect(a).toContain("글을 찾을 수 없어요");
  });
});

test.describe("목록 틀: 검색 · 태그 · 정렬 · 쪽 번호(주소에 남아요)", () => {
  test("검색 · 태그가 주소에 남고, 새로 고쳐도 그대로 · 맞는 것이 없으면 빈 화면(쪽 번호 숨김)", async ({ page }) => {
    await open(page, `${LIST}?board=b-diary`);
    await page.getByRole("button", { name: /^#날씨/ }).click();
    await expect(page).toHaveURL(/tag=/);
    await expect(page.getByRole("button", { name: /^#날씨/ })).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await expect(page.getByRole("button", { name: /^#날씨/ })).toHaveAttribute("aria-pressed", "true");
    await expect(rows(page).locator("[data-lock]")).toHaveCount(0); // 태그로 거르면 잠금 줄 없음

    await page.getByRole("button", { name: /^전체 \d+/ }).click();
    await page.getByRole("searchbox").fill("없는말");
    await expect(page.getByTestId("empty")).toHaveText('"없는말"에 맞는 글이 없어요');
    await expect(page.getByTestId("pager")).toHaveCount(0);
    await expect(page).toHaveURL(/q=/);

    await page.getByRole("searchbox").fill("비밀번호");
    await expect(rows(page).locator('[data-lock="password"]')).toHaveCount(1); // 비밀번호 글은 제목으로 찾아져요
  });

  test("쪽 번호: 2쪽으로 가면 주소에 page=2", async ({ page }) => {
    await open(page, `${LIST}?board=b-diary`);
    await page.getByRole("button", { name: "2쪽" }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page.getByRole("button", { name: "2쪽" })).toHaveAttribute("aria-current", "page");
  });

  test("정렬(페어): 가나다순을 고르면 주소에 남고, 멤버 공개 잠금 줄은 맨 뒤", async ({ page }) => {
    await open(page, `${LIST}?board=b-pair`);
    await page.getByLabel("정렬").selectOption("name");
    await expect(page).toHaveURL(/sort=name/);
    const last = rows(page).locator(":scope > *").last();
    await expect(last.locator('[data-lock="member"]')).toHaveCount(1);
  });
});

test.describe("편집 모드", () => {
  test("멤버: 자기 글만 고를 수 있고, 지우면 [되돌리기]", async ({ page }) => {
    await open(page, `${LIST}?board=b-diary&page=2`);
    await become(page, "멤버");
    await page.getByRole("button", { name: "편집", exact: true }).click();
    await expect(page.getByTestId("edit-bar")).toContainText("0개 선택");
    await expect(page.locator('[data-selectable="0"]').first()).toBeVisible(); // 남의 글
    const mine = page.locator('[data-selectable="1"]').first();
    await mine.getByRole("checkbox").check();
    await expect(page.getByTestId("edit-bar")).toContainText("1개 선택");
    await page.getByTestId("edit-bar").getByRole("button", { name: "선택 삭제" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "삭제" }).click();
    await expect(page.getByTestId("toast")).toContainText("휴지통으로 옮겼어요");
    await page.getByTestId("toast").getByRole("button", { name: "되돌리기" }).click();
    await expect(page.getByTestId("toast")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "편집 끝내기" })).toBeVisible();
  });

  test("공동 작성자: 잠금 줄은 고를 수 없어요", async ({ page }) => {
    await open(page, `${LIST}?board=b-diary&page=2`);
    await become(page, "공동 작성자");
    await page.getByRole("button", { name: "편집", exact: true }).click();
    await expect(rows(page).locator("[data-lock]")).toHaveCount(1);
    await expect(rows(page).locator('[data-lock] input[type="checkbox"]')).toHaveCount(0);
  });

  test("주인: 끝까지 지워도 화면이 멈추지 않고 빈 화면 + [새 글 쓰기]", async ({ page }, info) => {
    test.skip(info.project.name === "mobile", "이 페이지 전체 선택 칸은 PC에만");
    await open(page, `${LIST}?board=b-diary`);
    await become(page, "주인");
    await page.getByRole("button", { name: "편집", exact: true }).click();
    for (let i = 0; i < 5; i++) {
      if (await page.getByTestId("empty").isVisible()) break;
      await test.step(`${i + 1}쪽째 지우기`, async () => {
        await page.getByLabel("이 페이지 전체 선택").check({ timeout: 8000 });
        await page.getByTestId("edit-bar").getByRole("button", { name: "선택 삭제" }).click({ timeout: 8000 });
        await page.getByRole("alertdialog").getByRole("button", { name: "삭제" }).click({ timeout: 8000 });
        await expect(page.getByRole("alertdialog")).toHaveCount(0);
        // 지운 뒤 목록이 새로 올 때까지(빈 화면이거나, 새 쪽의 전체 선택 칸을 다시 고를 수 있어요).
        // 다 지우면 전체 선택 칸은 못 누르는 채로 남아서, 빈 화면이 뜨기 전에 그 칸을 누르려 하면 멈춰요(CI에서 본 멈춤)
        await expect(page.getByTestId("empty").or(page.getByLabel("이 페이지 전체 선택").and(page.locator(":enabled:not(:checked)"))).first()).toBeVisible();
      });
    }
    await expect(page.getByTestId("empty")).toContainText("아직 글이 없어요.");
    await expect(page.getByTestId("empty").getByRole("link", { name: "새 글 쓰기" })).toBeVisible();
    await expect(page.getByTestId("pager")).toHaveCount(0);
  });

  test("모바일: 고르기 줄이 화면 아래에 붙고, 알림은 그 위에 떠요", async ({ page }, info) => {
    test.skip(info.project.name !== "mobile", "모바일만");
    await open(page, `${LIST}?board=b-diary`);
    await become(page, "주인");
    await page.getByRole("button", { name: "편집", exact: true }).click();
    const bar = page.getByTestId("edit-bar");
    const box = await bar.boundingBox();
    const vh = page.viewportSize()?.height ?? 844;
    expect(box && box.y + box.height).toBeGreaterThan(vh - 4);
    await page.locator('[data-selectable="1"]').first().getByRole("checkbox").check();
    await bar.getByRole("button", { name: "선택 삭제" }).click();
    await page.getByRole("button", { name: "삭제", exact: true }).click();
    const toast = page.getByTestId("toast");
    await expect(toast).toContainText("휴지통으로 옮겼어요");
    const t = await toast.boundingBox();
    const b2 = await bar.boundingBox();
    expect(t && b2 && t.y + t.height).toBeLessThanOrEqual((b2?.y ?? 0) + 1);
  });
});

test.describe("공개 범위 칸", () => {
  test("멤버부터 게시판: 전체 공개는 줄을 긋고 못 고름 · 누르면 까닭 알림", async ({ page }) => {
    await open(page, `${LIST}?tab=vis`);
    await become(page, "멤버");
    await page.getByRole("group", { name: "게시판 고르기" }).getByRole("button", { name: "사진첩" }).click();
    const field = page.getByTestId("vis-field");
    await expect(field.getByRole("radio", { name: "멤버 공개" })).toBeChecked();
    await field.getByRole("radio", { name: /^전체 공개/ }).click({ force: true }); // 흐린 칸(aria-disabled)은 Playwright가 "못 누름"으로 봐서 force
    await expect(field.getByRole("radio", { name: "멤버 공개" })).toBeChecked();
    await expect(page.getByTestId("toast")).toHaveText("이 게시판은 멤버부터 봐요");
    await field.getByRole("radio", { name: "비공개" }).click();
    await expect(page.getByTestId("vis-private-note")).toHaveText("비공개 사진은 쓴 사람과 홈 주인에게만 보여요. 공동 작성자도 못 봐요.");
    await field.getByRole("radio", { name: "비밀번호" }).click();
    await expect(field.getByPlaceholder("사진 비밀번호")).toBeVisible();
  });

  test("공동 작성자부터 게시판: 맨 앞 칸이 \"공동 작성자만\"", async ({ page }) => {
    await open(page, `${LIST}?tab=vis`);
    await become(page, "공동 작성자");
    await page.getByRole("group", { name: "게시판 고르기" }).getByRole("button", { name: "작업실" }).click();
    await expect(page.getByTestId("vis-field").getByRole("radio", { name: "공동 작성자만" })).toBeChecked();
    await expect(page.getByTestId("vis-why")).toHaveText("이 게시판은 공동 작성자부터 봐요");
  });

  test("세션: 처음 값이 멤버 공개 · 전체 공개를 고르면 안내 한 줄", async ({ page }) => {
    await open(page, `${LIST}?tab=vis`);
    await become(page, "멤버");
    await page.getByRole("group", { name: "게시판 고르기" }).getByRole("button", { name: "세션" }).click();
    const field = page.getByTestId("vis-field");
    await expect(field.getByRole("radio", { name: "멤버 공개" })).toBeChecked();
    await field.getByRole("radio", { name: "전체 공개" }).click();
    await expect(page.getByTestId("vis-session-note")).toContainText("로그에는 같이 한 사람들의 대사가 들어 있어요");
  });
});

test.describe("쓰던 글 · 고치던 내용", () => {
  test("쓰던 글: 본인에게만 · [이어 쓰기]로 채워지고 · [새로 쓰기]로 버려요", async ({ page }) => {
    await open(page, `${LIST}?tab=draft&board=b-diary`);
    await become(page, "멤버");
    const w = page.getByTestId("dev-writer");
    await w.getByLabel("제목").fill("쓰다 만 글");
    await w.getByRole("button", { name: "임시저장" }).click();
    await expect(page.getByTestId("draft-saved")).toContainText("에 임시저장됨");

    await page.reload();
    const banner = page.getByTestId("draft-banner");
    await expect(banner).toContainText(/쓰던 글이 있어요 · \d\d\.\d\d \d\d:\d\d에 임시저장/);

    await become(page, "주인");
    await expect(page.getByTestId("draft-banner")).toHaveCount(0); // 주인도 남의 쓰던 글은 못 봐요
    await become(page, "멤버");
    await page.getByRole("button", { name: "이어 쓰기" }).click();
    await expect(page.getByTestId("dev-writer").getByLabel("제목")).toHaveValue("쓰다 만 글");
    await expect(page.getByTestId("draft-banner")).toHaveCount(0);

    await page.reload();
    await page.getByRole("button", { name: "새로 쓰기" }).click();
    await page.reload();
    await expect(page.getByTestId("dev-writer")).toBeVisible();
    await expect(page.getByTestId("draft-banner")).toHaveCount(0);
  });

  test("고치던 내용: [올린 글대로]면 올라간 글 그대로 · [고친 내용 저장]하면 줄이 사라져요", async ({ page }) => {
    await open(page, `${LIST}?tab=draft&board=b-diary`);
    await become(page, "멤버");
    await page.getByRole("button", { name: "일기 누구나 보는 글" }).click();
    let w = page.getByTestId("dev-writer");
    await expect(w).toHaveAttribute("data-mode", "edit");
    await w.getByLabel("제목").fill("고치는 중인 제목");
    await w.getByRole("button", { name: "임시저장" }).click();
    await expect(page.getByTestId("draft-saved")).toContainText("임시저장됨");

    await page.reload();
    await expect(page.getByTestId("draft-banner")).toContainText("고치던 내용이 있어요");
    await page.getByRole("button", { name: "올린 글대로" }).click();
    w = page.getByTestId("dev-writer");
    await expect(w.getByLabel("제목")).toHaveValue("일기 누구나 보는 글");

    await w.getByLabel("제목").fill("고친 제목");
    await w.getByRole("button", { name: "고친 내용 저장" }).click();
    await expect(page.getByTestId("open-post")).toContainText("고친 제목");
  });

  test("손님은 쓸 수 있는 게시판이 없어요", async ({ page }) => {
    await open(page, `${LIST}?tab=draft`);
    await expect(page.getByTestId("draft-none")).toBeVisible();
  });
});
