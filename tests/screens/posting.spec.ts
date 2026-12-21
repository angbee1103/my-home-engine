import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";
import { solidPng } from "./png";
import { stubYouTube, ytLog } from "./ytStub";

/**
 * F7 — 포스팅형: 목록 셋 · 글 보기 · 글쓰기 · 고치기 · 댓글 · 글 브금 · 연관 포스트(시안 2-1 ~ 2-6 · D4 4-1).
 */

const ALL = "/b/b-diary/p-%EC%9D%BC%EA%B8%B0-all"; // 일기 누구나 보는 글
const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC만");
const mobileOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "mobile", "모바일만");

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

async function sweep(page: Page, mobile: boolean, what: string) {
  expect(await horizontalOverflow(page), `${what} · 가로 넘침`).toBeLessThanOrEqual(0);
  expect(await unnamedControls(page), `${what} · 이름 없는 버튼`).toEqual([]);
  if (mobile) expect(await smallTargets(page), `${what} · 44px 미만`).toEqual([]);
}

async function setTheme(page: Page, board: string, theme: "리스트" | "썸네일 목록" | "사진 카드") {
  await page.goto("/dev/posting");
  await page.getByRole("group", { name: `${board} 목록 모양` }).getByRole("button", { name: theme }).click();
  await expect(page.getByRole("group", { name: `${board} 목록 모양` }).getByRole("button", { name: theme })).toHaveAttribute("aria-pressed", "true");
}

test.describe("목록(시안 2-1 · 2-2)", () => {
  test("세 가지 모양이 열리고 · 넘치지 않고 · 대표 이미지가 없으면 글자 카드", async ({ page }, info) => {
    const errors = watchErrors(page);
    await page.goto("/b/b-diary");
    await become(page, "주인");
    for (const theme of ["리스트", "썸네일 목록", "사진 카드"] as const) {
      await setTheme(page, "일기", theme);
      await page.goto("/b/b-diary");
      await expect(page.getByTestId("posting-rows").first()).toBeVisible();
      await expect(page.getByTestId("posting-row").first()).toBeVisible();
      await sweep(page, info.project.name === "mobile", theme);
      if (theme !== "리스트") {
        await expect(page.locator('[data-testid="posting-row"] [style*="background-image"]').first()).toBeVisible(); // 대표 이미지
        await expect(page.getByTestId("posting-row").filter({ hasText: "가을 기록 6" }).first()).toBeVisible(); // 글자 카드(대표 이미지 없음)
      }
    }
    expect(errors).toEqual([]);
  });

  test("손님: [새 글 쓰기] 없음 · 잠금 줄(비밀번호 글 = 제목 · 멤버 공개 = 안내 문장) · 수정/삭제 없음", async ({ page }) => {
    await page.goto("/b/b-diary?page=2");
    await expect(page.getByRole("link", { name: "새 글 쓰기" })).toHaveCount(0);
    await expect(page.getByTestId("posting-lock").filter({ hasText: "일기 비밀번호 글" })).toBeVisible();
    await expect(page.getByTestId("posting-lock").filter({ hasText: "멤버에게만 보이는 글이에요" })).toBeVisible();
    await expect(page.getByRole("button", { name: "삭제" })).toHaveCount(0);
  });

  test("멤버: 내 글에만 [수정] · 남의 글엔 [삭제]도 없음 (PC)", async ({ page }, info) => {
    pcOnly(info);
    await page.goto("/b/b-diary");
    await become(page, "멤버 2");
    const mine = page.getByTestId("posting-row").filter({ hasText: "가을 기록 3" }); // 은행잎(멤버 2)이 쓴 글
    const theirs = page.getByTestId("posting-row").filter({ hasText: "일기 누구나 보는 글" }); // 밤송이 글
    await expect(mine.getByRole("link", { name: "수정" })).toBeVisible();
    await expect(mine.getByRole("button", { name: "삭제" })).toBeVisible();
    await page.goto("/b/b-diary?page=2");
    await expect(theirs.getByRole("link", { name: "수정" })).toHaveCount(0);
    await expect(theirs.getByRole("button", { name: "삭제" })).toHaveCount(0);
  });

  test("한 줄 [삭제] → 작은 창 → 알림 + [되돌리기]", async ({ page }, info) => {
    pcOnly(info);
    await page.goto("/b/b-diary");
    await become(page, "주인");
    const row = page.getByTestId("posting-row").filter({ hasText: "가을 기록 9" });
    await row.getByRole("button", { name: "삭제" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "삭제" }).click();
    await expect(page.getByTestId("toast")).toContainText("1개를 휴지통으로 옮겼어요");
    await expect(row).toHaveCount(0);
    await page.getByTestId("toast").getByRole("button", { name: "되돌리기" }).click();
    await expect(page.getByTestId("posting-row").filter({ hasText: "가을 기록 9" })).toBeVisible();
  });

  test("폰: ⋯ → 아래에서 올라오는 창에 수정 · 삭제 · 닫기", async ({ page }, info) => {
    mobileOnly(info);
    await page.goto("/b/b-diary");
    await become(page, "주인");
    await page.getByRole("button", { name: "가을 기록 9 수정·삭제" }).click();
    const sheet = page.getByTestId("row-sheet");
    await expect(sheet.getByRole("button", { name: "삭제" })).toBeVisible();
    await expect(sheet.getByRole("link", { name: "수정" })).toHaveCount(0); // 남(멤버 2)의 글 — 고치기는 쓴 사람만
    await sheet.getByRole("button", { name: "닫기" }).click();
    await expect(sheet).toBeHidden();
  });
});

test.describe("글 보기(시안 2-3 · 2-4)", () => {
  test("이전 · 다음 · 연관 포스트 · 댓글 — 손님에게는 멤버 공개 글이 연관 포스트에서 빠져요", async ({ page }, info) => {
    const errors = watchErrors(page);
    await page.goto(ALL);
    await expect(page.getByRole("heading", { name: "일기 누구나 보는 글" })).toBeVisible();
    await expect(page).toHaveTitle(/일기 누구나 보는 글/);
    await page.getByTestId("related-toggle").click();
    const rel = info.project.name === "pc" ? page.getByTestId("related") : page.getByTestId("related-sheet");
    if (info.project.name === "pc") {
      await expect(rel).toBeHidden(); // PC는 처음에 펼쳐져 있어서 한 번 누르면 접혀요
      await page.getByTestId("related-toggle").click();
    }
    await expect(rel.getByRole("link")).toHaveCount(3);
    await expect(rel).not.toContainText("멤버 글");
    await sweep(page, info.project.name === "mobile", "글 보기");
    if (info.project.name === "mobile") await page.keyboard.press("Escape");
    await become(page, "멤버 2");
    await page.getByTestId("related-toggle").click();
    if (info.project.name === "pc") await page.getByTestId("related-toggle").click();
    await expect(rel.getByRole("link")).toHaveCount(4);
    expect(errors).toEqual([]);
  });

  test("비밀번호 글을 주소로 열면 비밀번호 창 → 맞으면 글", async ({ page }) => {
    await page.goto("/b/b-diary/p-%EC%9D%BC%EA%B8%B0-pw");
    await expect(page.getByTestId("post-locked")).toBeVisible();
    await page.getByRole("button", { name: "비밀번호 쓰기" }).click();
    const dlg = page.getByRole("dialog");
    await dlg.getByLabel("글 비밀번호", { exact: true }).fill("123456");
    await dlg.getByRole("button", { name: "열기" }).click();
    await expect(page.getByTestId("post-body")).toContainText("비밀번호를 푼 사람만 보는 내용");
  });

  test("남의 비공개 글 · 지운 글 · 없는 글 · 다른 게시판의 글 번호는 같은 화면", async ({ page }) => {
    for (const path of ["/b/b-diary/p-%EC%9D%BC%EA%B8%B0-private", "/b/b-diary/p-%EC%9D%BC%EA%B8%B0-trashed", "/b/b-diary/nope", "/b/b-diary/p-%EA%B8%B0%EB%A1%9D-all"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: "글을 찾을 수 없어요" }), path).toBeVisible();
    }
  });

  test("글 보기에서 [삭제] → 목록으로 + 알림 + [되돌리기]", async ({ page }) => {
    await page.goto(ALL);
    await become(page, "주인");
    const open = page.getByTestId("post-view");
    if ((await page.viewportSize())!.width < 641) {
      await open.getByRole("button", { name: "글 수정·삭제" }).click();
      await page.getByTestId("post-sheet").getByRole("button", { name: "삭제" }).click();
    } else {
      await page.getByTestId("post-article").getByRole("button", { name: "삭제", exact: true }).click();
    }
    await expect(page.getByRole("alertdialog")).toContainText("이 글과 댓글이 지워져요.");
    await page.getByRole("alertdialog").getByRole("button", { name: "삭제" }).click();
    await expect(page).toHaveURL(/\/b\/b-diary$/);
    await expect(page.getByTestId("toast")).toContainText("휴지통으로 옮겼어요");
    await page.getByTestId("toast").getByRole("button", { name: "되돌리기" }).click();
    await page.goto(ALL);
    await expect(page.getByRole("heading", { name: "일기 누구나 보는 글" })).toBeVisible();
  });
});

test.describe("댓글(D4 4-1)", () => {
  async function openComments(page: Page) {
    const t = page.getByTestId("comments-toggle");
    if ((await t.getAttribute("aria-expanded")) !== "true") await t.click();
  }

  test("멤버: 쓰기 · 답글 · 고치기(· 수정됨) · 지우기(작은 창 → 알림 + 되돌리기)", async ({ page }) => {
    await page.goto(ALL);
    await become(page, "멤버 2");
    await openComments(page);
    const form = page.getByTestId("comment-form");
    await form.getByLabel("댓글 쓰기").fill("새 댓글이에요");
    await form.getByRole("button", { name: "등록" }).click();
    const mine = page.getByTestId("comment").filter({ hasText: "새 댓글이에요" });
    await expect(mine).toBeVisible();
    await expect(page.getByTestId("comments-toggle")).toContainText("댓글 5");

    // [답글] → 그 댓글 바로 아래에 답글 칸(바로 쓸 수 있게 초점) · 아래 큰 칸은 그대로 새 댓글 칸
    const guestLine = page.getByTestId("comment").filter({ hasText: "지나가다 들렀어요" });
    await guestLine.getByRole("button", { name: "답글" }).click();
    const reply = guestLine.getByTestId("reply-form");
    await expect(reply).toBeVisible();
    await expect(reply.getByTestId("replying")).toContainText("나그네에게 답글 쓰기");
    await expect(reply.getByLabel("나그네에게 답글 쓰기")).toBeFocused();
    await expect(form.getByTestId("replying")).toHaveCount(0);
    // [취소]로 닫히고 · 다시 열어 써요
    await reply.getByRole("button", { name: "취소" }).click();
    await expect(page.getByTestId("reply-form")).toHaveCount(0);
    await guestLine.getByRole("button", { name: "답글" }).click();
    await reply.getByLabel("나그네에게 답글 쓰기").fill("답글이에요");
    await reply.getByRole("button", { name: "등록" }).click();
    await expect(page.getByTestId("comment").filter({ hasText: "답글이에요" })).toBeVisible();
    await expect(page.getByTestId("reply-form")).toHaveCount(0);

    await mine.getByRole("button", { name: "수정" }).click();
    await page.getByLabel("댓글 고치기").fill("고친 댓글이에요");
    await page.getByRole("button", { name: "저장" }).click();
    const edited = page.getByTestId("comment").filter({ hasText: "고친 댓글이에요" });
    await expect(edited).toContainText("· 수정됨");

    await edited.getByRole("button", { name: "삭제" }).click();
    await expect(page.getByRole("alertdialog")).toContainText("달린 답글도 같이 지워져요.");
    await page.getByRole("alertdialog").getByRole("button", { name: "삭제" }).click();
    await expect(page.getByTestId("toast")).toContainText("댓글을 휴지통으로 옮겼어요");
    await expect(edited).toHaveCount(0);
    await page.getByTestId("toast").getByRole("button", { name: "되돌리기" }).click();
    await expect(page.getByTestId("comment").filter({ hasText: "고친 댓글이에요" })).toBeVisible();
  });

  test("멤버: 남의 댓글엔 [수정] · [삭제]가 없어요", async ({ page }) => {
    await page.goto(ALL);
    await become(page, "멤버 2");
    await openComments(page);
    const owners = page.getByTestId("comment").filter({ hasText: "다음엔 같이 가요" });
    await expect(owners.getByRole("button", { name: "답글" })).toBeVisible();
    await expect(owners.getByRole("button", { name: "수정" })).toHaveCount(0);
    await expect(owners.getByRole("button", { name: "삭제" })).toHaveCount(0);
  });

  test("손님: 이름 칸 · (손님) · 멤버 닉네임과 같은 이름은 막힘 · 사진 버튼 없음 · 안내 글", async ({ page }) => {
    await page.goto(ALL);
    await openComments(page);
    const form = page.getByTestId("comment-form");
    await expect(form.getByRole("button", { name: "사진 첨부" })).toHaveCount(0);
    await expect(page.getByText("손님 댓글은 쓴 뒤에 고치거나 지울 수 없어요.")).toBeVisible();
    await form.getByLabel("이름").fill("밤 송이");
    await form.getByLabel("댓글 쓰기").fill("안녕하세요");
    await form.getByRole("button", { name: "등록" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "멤버 닉네임과 같은(닮은) 이름은 쓸 수 없어요" })).toBeVisible();
    await form.getByLabel("이름").fill("지나가던 사람");
    await form.getByRole("button", { name: "등록" }).click();
    const c = page.getByTestId("comment").filter({ hasText: "안녕하세요" });
    await expect(c).toContainText("지나가던 사람 (손님)");
    await expect(c.getByRole("button", { name: "수정" })).toHaveCount(0);
  });

  test("손님 도배 막기: 5개를 넘기면 쓰는 칸 아래 안내", async ({ page }) => {
    await page.goto(ALL);
    await openComments(page);
    const form = page.getByTestId("comment-form");
    await form.getByLabel("이름").fill("나그네2");
    for (let i = 0; i < 6; i++) {
      await form.getByLabel("댓글 쓰기").fill(`도배 ${i}`);
      await form.getByRole("button", { name: "등록" }).click();
      if (i < 5) await expect(page.getByTestId("comment").filter({ hasText: `도배 ${i}` })).toBeVisible();
    }
    await expect(page.getByText("10분 안에 댓글을 5개 넘게 달아서 10분 동안 쓸 수 없어요.")).toBeVisible();
    await expect(form.getByRole("button", { name: "등록" })).toBeDisabled();
  });

  test("멤버는 사진을 붙여요 — 올린 사진이 댓글에 보여요", async ({ page }) => {
    await page.goto(ALL);
    await become(page, "멤버 2");
    await openComments(page);
    const form = page.getByTestId("comment-form");
    await form.locator('input[type="file"]').setInputFiles([{ name: "댓글.png", mimeType: "image/png", buffer: solidPng(40, 30) }]);
    await expect(form.getByRole("button", { name: "빼기" })).toBeVisible();
    await form.getByLabel("댓글 쓰기").fill("사진 댓글");
    await form.getByRole("button", { name: "등록" }).click();
    const c = page.getByTestId("comment").filter({ hasText: "사진 댓글" });
    const photo = c.getByTestId("comment-photo");
    await expect(photo.getByRole("img", { name: "댓글에 붙인 사진" })).toBeVisible();
    // 크기는 정해져 있고(긴 쪽 PC 200 · 폰 160) 모양은 그림 비율(40 × 30 = 4 : 3) 그대로
    const box = await photo.boundingBox();
    const long = (await page.viewportSize())!.width <= 640 ? 160 : 200;
    expect(Math.round(box!.width)).toBe(long);
    expect(Math.abs(box!.height - long * 0.75)).toBeLessThan(3);
    // 누르면 원본 보기
    await photo.click();
    await expect(page.getByTestId("original-viewer")).toBeVisible();
    await page.keyboard.press("Escape");

    // 세로로 긴 사진은 높이가 정한 크기
    await form.locator('input[type="file"]').setInputFiles([{ name: "세로.png", mimeType: "image/png", buffer: solidPng(30, 60) }]);
    await expect(form.getByRole("button", { name: "빼기" })).toBeVisible();
    await form.getByLabel("댓글 쓰기").fill("세로 사진 댓글");
    await form.getByRole("button", { name: "등록" }).click();
    const tall = await page.getByTestId("comment").filter({ hasText: "세로 사진 댓글" }).getByTestId("comment-photo").boundingBox();
    expect(Math.round(tall!.height)).toBe(long);
    expect(Math.abs(tall!.width - long / 2)).toBeLessThan(3);
  });

  test("댓글을 끈 게시판에는 댓글 영역이 없어요", async ({ page }) => {
    await page.goto("/b/b-log/p-%EA%B8%B0%EB%A1%9D-all");
    await expect(page.getByTestId("post-body")).toBeVisible();
    await expect(page.getByTestId("comments")).toHaveCount(0);
  });

  test("폰: 댓글은 \"댓글 N 펼치기\"로 접혀 있어요", async ({ page }, info) => {
    mobileOnly(info);
    await page.goto(ALL);
    await expect(page.getByTestId("comments-toggle")).toContainText("댓글 4 펼치기");
    await expect(page.getByTestId("comment-form")).toHaveCount(0);
  });
});

test.describe("글쓰기 · 고치기(시안 2-5 · 2-6)", () => {
  async function openSettings(page: Page) {
    if ((await page.viewportSize())!.width < 641) await page.getByRole("button", { name: "다음" }).click();
    else await page.getByTestId("settings-toggle").click();
    return (await page.viewportSize())!.width < 641 ? page.getByTestId("settings-dialog") : page.getByTestId("settings-panel");
  }
  async function submit(page: Page, label = "올리기") {
    await page.getByRole("button", { name: label, exact: true }).last().click();
  }

  test("제목이 비면 빨간 글로 멈추고 · 설정(태그 · 화면 효과 · 브금 · 겉 테두리)을 고른 뒤 올리면 그 글 보기로", async ({ page }, info) => {
    const errors = watchErrors(page);
    await stubYouTube(page);
    await page.goto("/b/b-diary/write");
    await become(page, "멤버");
    await expect(page.getByTestId("post-writer")).toBeVisible();
    if (info.project.name === "mobile") {
      await expect(page.getByTestId("bottom-tabs")).toBeHidden(); // 글쓰기는 앱 틀의 머리줄 · 아래 탭 없이
      await expect(page.getByTestId("mobile-top")).toBeHidden();
    }
    await sweep(page, info.project.name === "mobile", "글쓰기");

    const set = await openSettings(page);
    await set.getByLabel("태그 추가").fill("여행");
    await set.getByLabel("태그 추가").press("Enter");
    await set.getByLabel("유튜브 링크 (영상 또는 플레이리스트)").fill("https://example.com/a.mp3");
    await expect(set.getByText("유튜브 주소를 써 주세요")).toBeVisible();
    await set.getByLabel("유튜브 링크 (영상 또는 플레이리스트)").fill("https://youtu.be/stubvideo99");
    await set.getByLabel("없음 (틀 없이 페이지 전체)").check();
    await set.getByTestId("fx-field").locator("select").first().selectOption("off");
    await sweep(page, info.project.name === "mobile", "글 설정");
    await submit(page);
    if (info.project.name === "mobile") await page.keyboard.press("Escape");
    await expect(page.getByText("제목을 써 주세요")).toBeVisible();

    await page.getByPlaceholder("제목").fill("여행 기록");
    await page.getByTestId("rich-editor").click();
    await page.keyboard.type("바다를 봤어요");
    if (info.project.name === "mobile") await (await openSettings(page)).waitFor();
    await submit(page);
    await expect(page.getByRole("heading", { name: "여행 기록" })).toBeVisible();
    await expect(page.getByTestId("toast")).toContainText("글을 올렸어요");
    await expect(page.getByTestId("post-body")).toContainText("바다를 봤어요");
    await expect(page.getByTestId("post-article")).toHaveAttribute("data-frame", "0");
    await expect(page.getByText("#여행")).toBeVisible();
    await expect(page.getByTestId("post-bgm")).toBeVisible(); // 글 브금 플레이어
    expect(errors).toEqual([]);
  });

  test("글 브금: 이 글에 있는 동안 글 브금(누른 뒤부터) · 멈추기 · 숨기기 · 나가면 멈춤(이 홈은 홈 브금 없음)", async ({ page }) => {
    await stubYouTube(page);
    await page.goto("/b/b-diary/write");
    await become(page, "멤버");
    await page.getByPlaceholder("제목").fill("브금 글");
    const set = await openSettings(page);
    await set.getByLabel("유튜브 링크 (영상 또는 플레이리스트)").fill("https://youtu.be/stubvideo77");
    await submit(page);
    const bgm = page.getByTestId("post-bgm");
    await expect(bgm).toHaveAttribute("data-source", "post");
    // 글쓰기에서 이미 눌렀으니(브라우저의 첫 누르기) 글에 들어오면 바로 나와요
    await expect(bgm).toHaveAttribute("data-status", "playing");
    // 빈 플레이어를 만든 뒤 그 곡을 넣어요(F18 ① 8장)
    await expect.poll(() => page.evaluate(() => (window as unknown as { __yt: { calls: string[] } }).__yt.calls)).toContain("loadVideo:stubvideo77");
    await bgm.getByRole("button", { name: "일시정지" }).click();
    await expect(bgm).toHaveAttribute("data-status", "paused");
    await bgm.getByRole("button", { name: "재생" }).click();
    await expect(bgm).toHaveAttribute("data-status", "playing");
    await bgm.getByRole("button", { name: "플레이어 숨기기" }).click();
    await page.getByRole("button", { name: /글 브금 플레이어 보이기/ }).click();
    await expect(bgm).toBeVisible();
    await page.getByRole("link", { name: "일기 목록" }).first().click();
    await expect(page.getByTestId("posting-list")).toBeVisible();
    await expect.poll(async () => (await ytLog(page)).calls.at(-1)).toBe("pause");
  });

  test("연관 포스트를 한 번에 여럿 고르고 · 묶은 글에도 보여요(양쪽) · 양쪽 정렬은 마지막 줄만 왼쪽(2026-12-19)", async ({ page }, info) => {
    const errors = watchErrors(page);
    await page.goto("/b/b-diary/write");
    await become(page, "멤버");
    await page.getByPlaceholder("제목").fill("한 번에 묶은 글");
    await page.getByTestId("rich-editor").click();
    await page.keyboard.type("긴 글이 들어가는 문단이에요. ".repeat(12));
    if (info.project.name === "pc") {
      for (const now of ["왼쪽", "가운데", "오른쪽"]) await page.getByRole("button", { name: `${now} 정렬 · 누르면 바뀜` }).locator("visible=true").click(); // → 양쪽
      await expect(page.getByRole("button", { name: "양쪽 정렬(마지막 줄 왼쪽) · 누르면 바뀜" }).locator("visible=true")).toBeVisible();
      const p = page.getByTestId("rich-editor").locator("p").first();
      await expect(p).toHaveCSS("text-align", "justify");
      await expect(p).toHaveCSS("text-align-last", "left");
    }
    const set = await openSettings(page);
    await set.getByLabel("글 제목으로 찾아서 묶기").fill("가을 기록");
    await set.getByRole("button", { name: "가을 기록 9 묶기" }).click();
    await expect(set.getByLabel("글 제목으로 찾아서 묶기")).toHaveValue("가을 기록"); // 찾는 말이 남아요
    await set.getByRole("button", { name: "가을 기록 8 묶기" }).click();
    await expect(set.getByRole("button", { name: "가을 기록 9 묶기" })).toHaveAttribute("aria-pressed", "true");
    await expect(set.getByRole("button", { name: "가을 기록 8 묶기" })).toHaveAttribute("aria-pressed", "true");
    await set.getByRole("button", { name: "가을 기록 8 묶기" }).click(); // 다시 누르면 빠져요
    await expect(set.getByRole("button", { name: "가을 기록 8 빼기" })).toHaveCount(0);
    await set.getByRole("button", { name: "가을 기록 7 묶기" }).click();
    await set.getByRole("button", { name: "다 골랐어요" }).click();
    await expect(set.getByRole("button", { name: "가을 기록 9 빼기" })).toBeVisible();
    await expect(set.getByRole("button", { name: "가을 기록 7 빼기" })).toBeVisible();
    if (info.project.name === "mobile") await page.keyboard.press("Escape");
    if (info.project.name === "mobile") await (await openSettings(page)).waitFor();
    await submit(page);
    await expect(page.getByRole("heading", { name: "한 번에 묶은 글" })).toBeVisible();
    await expect(page.getByTestId("related-toggle")).toContainText("연관 포스트 2");
    if (info.project.name === "pc") {
      const p = page.getByTestId("post-body").locator("p").first();
      await expect(p).toHaveCSS("text-align", "justify");
      await expect(p).toHaveCSS("text-align-last", "left");
    }
    // 묶인 쪽(가을 기록 7)에도 이 글이 보여요
    await page.goto("/b/b-diary/p-diary-extra-7");
    await expect(page.getByTestId("related-toggle")).toContainText("연관 포스트 1");
    if (info.project.name === "mobile") await page.getByTestId("related-toggle").click(); // PC는 옆 칸이 처음부터 펼쳐져 있어요
    await expect(page.getByRole("link", { name: /한 번에 묶은 글/ }).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("쓰는 동안 저절로 임시저장 → 다시 열면 〈쓰던 글이 있어요〉 · [이어 쓰기]로 설정까지 돌아와요", async ({ page }) => {
    await page.goto("/b/b-diary/write");
    await become(page, "멤버");
    await page.getByPlaceholder("제목").fill("쓰다 만 글");
    const set = await openSettings(page);
    await set.getByLabel("태그 추가").fill("임시");
    await set.getByLabel("태그 추가").press("Enter");
    await set.getByLabel("글 제목으로 찾아서 묶기").fill("가을 기록 1");
    await set.getByRole("button", { name: "가을 기록 1 묶기" }).click();
    if ((await page.viewportSize())!.width < 641) await page.keyboard.press("Escape");
    await page.waitForTimeout(3600);
    await page.reload();
    await expect(page.getByText("쓰던 글이 있어요")).toBeVisible();
    await page.getByRole("button", { name: "이어 쓰기" }).click();
    await expect(page.getByPlaceholder("제목")).toHaveValue("쓰다 만 글");
    const again = await openSettings(page);
    await expect(again.getByText("#임시")).toBeVisible();
    await expect(again.getByText("가을 기록 1")).toBeVisible();
  });

  test("고치기: 쓴 사람만 · 고친 내용 저장 → 글 보기에 반영", async ({ page }) => {
    await page.goto("/b/b-diary/p-%EC%9D%BC%EA%B8%B0-all/edit");
    await expect(page.getByRole("heading", { name: "글을 찾을 수 없어요" })).toBeVisible(); // 손님
    await become(page, "주인");
    await expect(page.getByRole("heading", { name: "글을 찾을 수 없어요" })).toBeVisible(); // 주인도 남의 글은 못 고쳐요
    await become(page, "멤버");
    await expect(page.getByTestId("post-writer")).toHaveAttribute("data-mode", "edit");
    await expect(page.getByText("이미 올린 글을 고치는 중이에요.")).toBeVisible();
    await expect(page.getByLabel("게시판")).toBeDisabled();
    await page.getByPlaceholder("제목").fill("고친 제목");
    if ((await page.viewportSize())!.width < 641) await openSettings(page);
    await submit(page, "고친 내용 저장");
    await expect(page.getByRole("heading", { name: "고친 제목" })).toBeVisible();
    await expect(page.getByTestId("toast")).toContainText("고친 내용을 저장했어요");
    // 연관 포스트는 그대로
    await expect(page.getByTestId("related-toggle")).toContainText("연관 포스트 4");
  });

  test("손님 · 승인 대기는 글쓰기 주소로 와도 막혀요", async ({ page }) => {
    await page.goto("/b/b-diary/write");
    await expect(page.getByTestId("post-writer")).toHaveCount(0);
    await become(page, "승인 대기");
    await expect(page.getByTestId("post-writer")).toHaveCount(0);
  });

  test("폰: 쓰는 동안 도구 줄은 화면(자판) 아래에 붙고 · 도구를 눌러도 글 칸의 초점이 그대로예요", async ({ page }, info) => {
    mobileOnly(info);
    await page.goto("/b/b-diary/write");
    await become(page, "멤버");
    const editor = page.getByTestId("rich-editor");
    const bar = page.locator("[data-kbd-bar]");
    await expect(bar).not.toHaveCSS("position", "fixed"); // 쓰기 전에는 글 상자 아래
    await editor.tap();
    await page.keyboard.type("가나다");
    await expect(bar).toHaveCSS("position", "fixed");
    const vh = (await page.viewportSize())!.height;
    const b1 = await bar.boundingBox();
    expect(Math.abs(b1!.y + b1!.height - vh)).toBeLessThan(2); // 화면 맨 아래(자판이 있으면 자판 바로 위 — --kb)
    // 자판이 올라온 것처럼(보이는 화면이 300px 줄어듦) → 도구 줄이 그만큼 올라가 자판 바로 위에 붙어요
    await page.evaluate(() => {
      const vv = window.visualViewport!;
      Object.defineProperty(vv, "height", { configurable: true, get: () => window.innerHeight - 300 });
      vv.dispatchEvent(new Event("resize"));
    });
    await expect.poll(async () => Math.round(((await bar.boundingBox())!.y + (await bar.boundingBox())!.height))).toBe(vh - 300);
    await page.evaluate(() => {
      const vv = window.visualViewport!;
      delete (vv as unknown as Record<string, unknown>).height;
      vv.dispatchEvent(new Event("resize"));
    });
    await expect.poll(async () => Math.round(((await bar.boundingBox())!.y + (await bar.boundingBox())!.height))).toBe(vh);

    // [텍스트] → B → 글자색 → 색 하나: 누르는 동안 초점이 글 칸에서 안 떠나요(자판이 안 내려감)
    await page.keyboard.press("Shift+ArrowLeft");
    await bar.getByRole("button", { name: "텍스트" }).tap();
    await expect(editor).toBeFocused();
    await bar.getByRole("button", { name: "굵게" }).tap();
    await expect(editor).toBeFocused();
    await expect(editor.locator("strong")).toHaveText("다");
    await bar.getByRole("button", { name: "글자색" }).tap();
    await expect(bar.getByTestId("color-row")).toBeVisible();
    await expect(editor).toBeFocused();
    await bar.getByTestId("color-row").getByRole("button", { name: "포인트 색" }).tap();
    await expect(editor).toBeFocused();
    await expect(bar.getByTestId("color-row")).toHaveCount(0); // 고르면 [텍스트] 줄로 돌아가요
    await bar.getByRole("button", { name: "형광펜" }).tap();
    await bar.getByTestId("highlight-row").getByRole("button", { name: /형광펜$/ }).nth(1).tap();
    await expect(editor).toBeFocused();
    await expect(editor.locator("mark")).toHaveCount(1);
    expect(await smallTargets(page)).toEqual([]);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

    // 글 칸 밖(제목)으로 가면 도구 줄은 제자리로
    await page.getByPlaceholder("제목").tap();
    await expect(bar).not.toHaveCSS("position", "fixed");
  });

  test("대표 이미지: 그림 넣기 창에서 넣으면 PC · 폰 미리보기 · 목록에 보여요", async ({ page }) => {
    await page.goto("/b/b-diary/write");
    await become(page, "멤버");
    await page.getByPlaceholder("제목").fill("대표 이미지 글");
    const set = await openSettings(page);
    await set.getByRole("button", { name: "사진 넣기" }).first().click();
    const dlg = set.getByTestId("cover-field").getByTestId("image-picker");
    await dlg.locator('input[type="file"]').setInputFiles([{ name: "대표.png", mimeType: "image/png", buffer: solidPng(80, 60) }]);
    await dlg.getByRole("button", { name: "넣기", exact: true }).click();
    await expect(dlg).toBeHidden();
    await expect(set.getByTestId("cover-field").locator('[style*="background-image"]')).toBeVisible();
    await submit(page);
    await expect(page.getByRole("heading", { name: "대표 이미지 글" })).toBeVisible();
    await setTheme(page, "일기", "사진 카드");
    await page.goto("/b/b-diary");
    await expect(page.getByTestId("posting-row").filter({ hasText: "대표 이미지 글" }).locator('[style*="background-image"]')).toBeVisible();
  });
});
