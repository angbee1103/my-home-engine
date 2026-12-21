import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets } from "./helpers";
import { solidPng } from "./png";
import { TOO_BIG, CHECK_FAILED, UPLOAD_LOGIN, NARROW_LINE } from "@/lib/text/media";

/**
 * F4 — 그림 넣기 창 · 자르기 · 앨범에서 고르기 · 원본 보기 · 올리기 줄 · 서식 글 편집기 · 화면 효과 칸.
 * 확인용 화면 /dev/media에서 눌러 봐요(진짜 글쓰기 화면은 F7부터).
 */

async function open(page: Page, tab = "picker", who = "멤버") {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`/dev/media?tab=${tab}`);
  await become(page, who);
  return errors;
}

/** 칸의 배경 그림이 들어갔나(빈칸이 아닌가) */
async function hasImage(page: Page, testId: string): Promise<boolean[]> {
  return page.getByTestId(testId).locator("[style*='background-image'], img").evaluateAll((els) => els.map((e) => (e as HTMLElement).style.backgroundImage !== "" || e.tagName === "IMG"));
}

test.describe("그림 넣기 창", () => {
  test("앨범에서 골라 PC · 폰 칸을 따로 맞추고 넣으면 미리보기에 보여요", async ({ page }) => {
    const errors = await open(page);
    const demo = page.getByTestId("demo-cover");
    await demo.getByRole("button", { name: "그림 넣기" }).click();
    const dlg = page.getByTestId("image-picker");
    await expect(dlg.getByRole("button", { name: "넣기", exact: true })).toBeDisabled();
    await dlg.getByRole("button", { name: "앨범에서 고르기" }).click();
    await page.getByTestId("album-picker").getByRole("button", { name: /고르기$/ }).first().click();
    // 사진첩은 멤버부터 — 전체 공개 글에 붙이면 한 줄로 알려요(D4 3-11)
    await expect(page.getByTestId("picker-narrow")).toHaveText(NARROW_LINE.member);

    const zoom = dlg.getByRole("slider").first();
    await expect(zoom).toHaveValue("100");
    await page.getByTestId("crop-stage").focus();
    await page.keyboard.press("+");
    await page.keyboard.press("ArrowLeft");
    await expect(zoom).toHaveValue("110");
    await dlg.getByRole("tab", { name: "폰 목록 1:1" }).click();
    await expect(dlg.getByRole("slider").first()).toHaveValue("100"); // 칸마다 따로
    await dlg.getByRole("button", { name: "넣기", exact: true }).click();
    await expect(dlg).toBeHidden();
    expect(await hasImage(page, "demo-cover")).toEqual([true, true]);
    expect(errors).toEqual([]);
  });

  test("붙일 곳이 멤버 공개면 사진첩 사진을 골라도 알림 줄이 없어요", async ({ page }) => {
    await open(page);
    await page.getByRole("group", { name: "붙일 곳의 공개 범위" }).getByRole("button", { name: "멤버 공개" }).click();
    await page.getByTestId("demo-bust").getByRole("button", { name: "그림 넣기" }).click();
    await page.getByRole("button", { name: "앨범에서 고르기" }).click();
    await page.getByTestId("album-picker").getByRole("button", { name: /고르기$/ }).first().click();
    await expect(page.getByTestId("crop-stage")).toBeVisible();
    await expect(page.getByTestId("picker-narrow")).toHaveCount(0);
  });

  test("끌기(손가락 · 마우스 공용)로 옮기고 두 손가락으로 키워요", async ({ page }) => {
    await open(page);
    await page.getByTestId("demo-main").getByRole("button", { name: "그림 넣기" }).click();
    await page.getByRole("button", { name: "앨범에서 고르기" }).click();
    await page.getByTestId("album-picker").getByRole("button", { name: /고르기$/ }).nth(1).click();
    const stage = page.getByTestId("crop-stage");
    const box = (await stage.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const sliders = page.getByTestId("image-picker").getByRole("slider");
    await stage.dispatchEvent("pointerdown", { pointerId: 1, pointerType: "touch", clientX: cx, clientY: cy, isPrimary: true });
    await stage.dispatchEvent("pointerdown", { pointerId: 2, pointerType: "touch", clientX: cx + 40, clientY: cy });
    await stage.dispatchEvent("pointermove", { pointerId: 2, pointerType: "touch", clientX: cx + 120, clientY: cy });
    await stage.dispatchEvent("pointerup", { pointerId: 2, pointerType: "touch" });
    await stage.dispatchEvent("pointerup", { pointerId: 1, pointerType: "touch" });
    expect(Number(await sliders.nth(0).inputValue())).toBeGreaterThan(150);
    const x0 = Number(await sliders.nth(1).inputValue());
    await stage.dispatchEvent("pointerdown", { pointerId: 3, pointerType: "touch", clientX: cx, clientY: cy, isPrimary: true });
    await stage.dispatchEvent("pointermove", { pointerId: 3, pointerType: "touch", clientX: cx + 60, clientY: cy });
    await stage.dispatchEvent("pointerup", { pointerId: 3, pointerType: "touch" });
    expect(Number(await sliders.nth(1).inputValue())).toBeLessThan(x0);
  });

  test("원본 보기 — 넘기기 · 이 그림 받기 · 닫기", async ({ page }) => {
    await open(page);
    for (const [demo, n] of [["demo-bust", 0], ["demo-extra", 2]] as const) {
      await page.getByTestId(demo).getByRole("button", { name: "그림 넣기" }).click();
      await page.getByRole("button", { name: "앨범에서 고르기" }).click();
      await page.getByTestId("album-picker").getByRole("button", { name: /고르기$/ }).nth(n).click();
      await page.getByRole("button", { name: "넣기", exact: true }).click();
    }
    await page.getByTestId("demo-bust").getByRole("button", { name: "원본 보기" }).click();
    const v = page.getByTestId("original-viewer");
    await expect(v.getByRole("heading")).toHaveText("흉상 원본");
    await expect(v.getByRole("link", { name: "이 그림 받기" })).toBeVisible();
    await v.getByRole("button", { name: "다음 그림" }).click();
    await expect(v.getByRole("heading")).toHaveText("추가 그림 원본");
    await expect(v.getByText("2 / 2")).toBeVisible();
    await v.getByRole("button", { name: "닫기" }).click();
    await expect(v).toBeHidden();
  });

  test("모바일: 창이 아래에서 올라오고 · 옆으로 안 넘치고 · 버튼이 44px 이상", async ({ page }, info) => {
    test.skip(info.project.name !== "mobile", "모바일만");
    await open(page);
    await page.getByTestId("demo-main").getByRole("button", { name: "그림 넣기" }).click();
    await page.getByRole("button", { name: "앨범에서 고르기" }).click();
    expect(await smallTargets(page)).toEqual([]);
    await page.getByTestId("album-picker").getByRole("button", { name: /고르기$/ }).first().click();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    expect(await smallTargets(page)).toEqual([]);
    const r = (await page.getByTestId("image-picker").boundingBox())!;
    expect(Math.round(r.y + r.height)).toBeGreaterThanOrEqual(page.viewportSize()!.height - 2);
  });

  test("앨범에서 고르기 — 손님에게는 고를 사진이 없어요(사진첩은 멤버부터)", async ({ page }) => {
    await open(page, "picker", "손님");
    await page.getByTestId("demo-bust").getByRole("button", { name: "그림 넣기" }).click();
    await page.getByRole("button", { name: "앨범에서 고르기" }).click();
    await expect(page.getByTestId("album-empty")).toBeVisible();
  });
});

test.describe("올리기 줄", () => {
  test("진짜 사진은 올라가고 · 너무 큰 사진 · 이름표만 사진인 파일은 까닭이 떠요", async ({ page }) => {
    const errors = await open(page, "upload");
    await page.getByTestId("upload-input").setInputFiles([
      { name: "하늘.png", mimeType: "image/png", buffer: solidPng(60, 40) },
      { name: "바다.png", mimeType: "image/png", buffer: solidPng(30, 50, [20, 80, 160]) },
    ]);
    const list = page.getByTestId("upload-list");
    await expect(list.getByRole("status")).toHaveText("2장을 올렸어요");
    await expect(page.getByRole("heading", { name: "올린 사진 2장" })).toBeVisible();
    await page.getByRole("button", { name: "너무 큰 사진 시험" }).click();
    await expect(list.getByText(TOO_BIG)).toBeVisible();
    await page.getByRole("button", { name: "이름표만 사진인 파일 시험" }).click();
    await expect(list.getByText(CHECK_FAILED)).toBeVisible();
    await expect(list.getByRole("status")).toHaveText("2장을 올렸어요 · 2장은 못 올렸어요");
    // 올린 본인은 보고, 다른 사람(주인 포함)은 빈칸(X1-15)
    await page.getByRole("button", { name: "하늘.png 원본 보기" }).click();
    await expect(page.getByTestId("original-viewer").locator("img")).toBeVisible();
    await page.getByTestId("original-viewer").getByRole("button", { name: "닫기" }).click();
    expect(errors).toEqual([]);
  });

  test("올린 사진(아직 아무 데도 안 붙음)은 사람을 바꾸면 빈칸이에요 — 주인도", async ({ page }) => {
    await open(page, "upload");
    await page.getByTestId("upload-input").setInputFiles([{ name: "나만.png", mimeType: "image/png", buffer: solidPng(20, 20) }]);
    await expect(page.getByTestId("upload-list").getByRole("status")).toHaveText("1장을 올렸어요");
    const thumb = page.getByRole("button", { name: "나만.png 원본 보기" });
    await expect(thumb.locator("[style*='background-image']")).toHaveCount(1);
    // 같은 탭에서 사람만 바꿔요 — 확인용 목록은 남지만 그림은 문이 안 줘서 빈칸이에요
    await become(page, "주인");
    await expect(thumb.locator("[data-state='none']")).toHaveCount(1);
    await expect(thumb.locator("[style*='background-image']")).toHaveCount(0);
    await become(page, "멤버");
    await expect(thumb.locator("[style*='background-image']")).toHaveCount(1);
  });

  test("손님은 올릴 수 없어요", async ({ page }) => {
    await open(page, "upload", "손님");
    await page.getByTestId("upload-input").setInputFiles([{ name: "a.png", mimeType: "image/png", buffer: solidPng(10, 10) }]);
    await expect(page.getByTestId("upload-list").getByText(UPLOAD_LOGIN)).toBeVisible();
  });
});

test.describe("서식 글 편집기", () => {
  test("굵게 · 글자색 · 유튜브 붙여 넣기 · 앨범 사진 → 올리면 정해진 서식대로 보여요(코드는 글자로)", async ({ page }) => {
    const errors = await open(page, "editor");
    await page.getByPlaceholder("제목").fill("서식 시험");
    const ed = page.getByTestId("rich-editor");
    await ed.click();
    await page.keyboard.type("<script>alert(1)</script> ");
    await page.keyboard.press("ControlOrMeta+b");
    await page.keyboard.type("굵게");
    await page.keyboard.press("ControlOrMeta+b");
    await page.keyboard.press("Enter");
    if (page.viewportSize()!.width <= 640) await page.getByRole("button", { name: "텍스트" }).click();
    await page.getByRole("button", { name: "글자색" }).click();
    // PC = 작은 창 · 폰 = 도구 줄 안의 색 줄(자판이 안 내려가게 — F7 고침)
    const colors = page.viewportSize()!.width <= 640 ? page.getByTestId("color-row") : page.getByTestId("color-dialog");
    await colors.getByRole("button", { name: "#3d6fb5" }).click();
    await page.keyboard.type("파란 글");
    await page.keyboard.press("Enter");
    await ed.evaluate((el) => {
      const dt = new DataTransfer();
      dt.setData("text/plain", "https://youtu.be/dQw4w9WgXcQ");
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await page.getByRole("button", { name: "사진 넣기" }).click();
    await page.getByRole("button", { name: "앨범에서 고르기" }).click();
    await page.getByTestId("album-picker").getByRole("button", { name: /고르기$/ }).first().click();
    await page.getByTestId("image-picker").getByRole("button", { name: "넣기", exact: true }).click();
    await expect(ed.locator("[data-selected]")).toHaveCount(2); // 유튜브 줄 · 사진 줄

    const json = JSON.parse((await page.getByTestId("blocks-json").textContent()) ?? "{}");
    expect(json.blocks.map((b: { t: string }) => b.t)).toEqual(["p", "p", "yt", "img", "p"]);
    expect(json.blocks[0].c).toEqual([{ text: "<script>alert(1)</script> " }, { text: "굵게", b: true }]);
    expect(json.blocks[1].c).toEqual([{ text: "파란 글", color: "#3d6fb5" }]);

    await page.getByRole("button", { name: "올리기", exact: true }).click();
    const posted = page.getByTestId("media-posted");
    await expect(posted.getByRole("heading")).toHaveText("방금 올린 글 · 서식 시험");
    await expect(posted.getByText("<script>alert(1)</script>")).toBeVisible();
    await expect(posted.locator("strong", { hasText: "굵게" })).toBeVisible();
    await expect(posted.getByRole("button", { name: "여기서 재생" })).toBeVisible();
    expect(await posted.locator("script").count()).toBe(0);
    expect(errors).toEqual([]);
  });

  test("임시저장한 글은 다시 열면 [이어 쓰기]로 돌아와요(사진 포함)", async ({ page }) => {
    await open(page, "editor");
    await page.getByPlaceholder("제목").fill("쓰다 만 글");
    await page.getByTestId("rich-editor").click();
    await page.keyboard.type("여기까지 썼어요");
    await page.getByRole("button", { name: "임시저장" }).click();
    await expect(page.getByTestId("draft-saved")).toContainText("임시저장됨");
    await page.reload();
    await page.getByRole("button", { name: "이어 쓰기" }).click();
    await expect(page.getByPlaceholder("제목")).toHaveValue("쓰다 만 글");
    await expect(page.getByTestId("rich-editor")).toContainText("여기까지 썼어요");
  });

  test("손님은 쓸 수 있는 게시판이 없다는 안내만", async ({ page }) => {
    await open(page, "editor", "손님");
    await expect(page.getByTestId("editor-none")).toBeVisible();
    await expect(page.getByTestId("rich-editor")).toHaveCount(0);
  });

  test("모바일: 아래 줄(사진 · 유튜브 · 텍스트 · 링크 · 더보기)에서 펼쳐요 · 44px 이상", async ({ page }, info) => {
    test.skip(info.project.name !== "mobile", "모바일만");
    await open(page, "editor");
    await expect(page.getByRole("button", { name: "굵게" })).toBeHidden();
    await page.getByRole("button", { name: "텍스트" }).click();
    await expect(page.getByRole("button", { name: "굵게" })).toBeVisible();
    await page.getByRole("button", { name: "더보기" }).click();
    await expect(page.getByRole("button", { name: "가로선 넣기" })).toBeVisible();
    await expect(page.getByRole("button", { name: "굵게" })).toBeHidden();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    expect(await smallTargets(page)).toEqual([]);
  });

  test("링크는 https · 이 홈 안의 주소만 받아요", async ({ page }) => {
    await open(page, "editor");
    await page.getByTestId("rich-editor").click();
    await page.getByRole("button", { name: "링크 넣기" }).click();
    const dlg = page.getByTestId("link-dialog");
    await dlg.getByLabel("주소").fill("javascript:alert(1)");
    await dlg.getByRole("button", { name: "넣기" }).click();
    await expect(dlg.getByText(/https:\/\/ 로 시작하는 주소/)).toBeVisible();
    await dlg.getByLabel("주소").fill("https://example.com");
    await dlg.getByLabel("보일 글 (비워도 돼요)").fill("예시");
    await dlg.getByRole("button", { name: "넣기" }).click();
    const json = JSON.parse((await page.getByTestId("blocks-json").textContent()) ?? "{}");
    expect(json.blocks[0].c).toEqual([{ text: "예시", href: "https://example.com/" }]);
  });
});

test("화면 효과 칸 — 직접 고르기면 입자 하나 + 필터 하나 + 양 · 속도 · 색(2026-12-07)", async ({ page }, info) => {
  await open(page, "fx");
  const box = page.getByTestId("fx-pair");
  await box.getByRole("combobox").first().selectOption("custom");
  await expect(box.getByTestId("fx-pair-value")).toHaveText("고른 것: 직접 고르기 · 꽃잎 + 없음 · 양 5 · 속도 4 · 테마 색");
  await box.getByLabel("입자 효과").selectOption("firefly");
  await box.getByLabel("화면 필터").selectOption("crt");
  await box.getByRole("slider", { name: "양" }).fill("8");
  await box.getByRole("slider", { name: "속도" }).fill("2");
  await expect(box.getByLabel("첫째 색")).toHaveCount(0);
  await box.getByLabel("색", { exact: true }).selectOption("grad");
  await box.getByLabel("첫째 색").fill("#ff8800");
  await box.getByLabel("둘째 색").fill("#3366ff");
  await expect(box.getByTestId("fx-pair-value")).toHaveText("고른 것: 직접 고르기 · 반딧불 + CRT 모니터 · 양 8 · 속도 2 · #ff8800 → #3366ff");
  if (info.project.name === "mobile") expect(await smallTargets(page)).toEqual([]);
  await box.getByRole("combobox").first().selectOption("off");
  await expect(box.getByLabel("입자 효과")).toHaveCount(0);
});
