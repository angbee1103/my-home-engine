import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";
import { solidPng } from "./png";

/**
 * F8 — 앨범형: 목록(정방형 · 묶음 칸 · 잠금 칸) · 크게 보기(넘기기 · 태그로 거르기 · 고치기 · 미리보기 영역 · 지우기) ·
 * 편집 모드(태그 붙이기 · 묶음 칸 지우기) · 올리기(PC 한 화면 · 폰 네 단계)(시안 3-1 ~ 3-4 · D4 4-2).
 */

const LIST = "/b/b-album";
const GROUP1 = `${LIST}/p-album-group-1`;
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

/** 알림이 실제로 맨 위에 보이는가(글자만 있고 창 뒤에 가린 것은 안 됨 — 확인 2026-12-02) */
async function toastOnTop(page: Page, text: string) {
  const t = page.getByTestId("toast");
  await expect(t).toContainText(text);
  await expect(t).toBeVisible();
  const onTop = await t.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && el.contains(hit);
  });
  expect(onTop, `알림 "${text}"이 맨 위에 보여야 해요`).toBe(true);
  // 창 안에 들어가도 알림 모양 그대로(창의 "안쪽 상자" 규칙에 늘어나지 않음 — 화면 아래쪽 한 줄)
  const box = (await t.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.height, "알림 높이").toBeLessThan(100);
  expect(box.y + box.height, "알림은 화면 아래쪽").toBeGreaterThan(vp.height * 0.7);
}

/** 화면에 "찾을 수 없어요"가 한 번이라도 그려졌는지 세기 시작 */
async function watchNotFound(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __nf: number };
    w.__nf = 0;
    new MutationObserver(() => {
      if (document.body.innerText.includes("찾을 수 없어요")) w.__nf += 1;
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
}

const cell = (page: Page, id: string) => page.locator(`[data-testid="album-cell"][data-id="${id}"]`);
const viewer = (page: Page) => page.getByTestId("album-viewer");

test.describe("목록(시안 3-1 · 3-2)", () => {
  test("멤버: 정방형 칸 · 묶음 칸은 한 칸에 \"3장\" · 넘치지 않음", async ({ page }, info) => {
    const errors = watchErrors(page);
    await page.goto(LIST);
    await become(page, "멤버 2");
    await expect(page.getByTestId("album-grid")).toBeVisible();
    await expect(cell(page, "p-album-group-1").getByTestId("album-bundle")).toBeVisible();
    await expect(cell(page, "p-album-group-2")).toHaveCount(0); // 묶음의 2번은 따로 칸이 없어요
    await expect(cell(page, "p-album-group-1").getByRole("button").first()).toHaveAccessibleName(/3장 묶음/);
    // 밤송이의 비밀번호 사진 = 잠금 칸(자물쇠 + "비밀번호 글"만 · 아래 이름 · 날짜 줄 없음 — 2026-12-02) · 비공개 사진은 없음
    await expect(page.getByTestId("album-lock")).toHaveCount(1);
    const lock = page.getByTestId("album-lock").getByTestId("lock-row");
    await expect(lock).toHaveText("비밀번호 글");
    await expect(lock).toHaveAccessibleName(/비밀번호 글/);
    await sweep(page, info.project.name === "mobile", "앨범 목록");
    expect(errors).toEqual([]);
  });

  test("손님은 멤버부터 보는 앨범에 못 들어가요 · 올리기 주소도", async ({ page }) => {
    await page.goto(LIST);
    await become(page, "손님");
    await expect(page.getByTestId("album-grid")).toHaveCount(0);
    await page.goto(`${LIST}/write`);
    await expect(page.getByTestId("album-upload")).toHaveCount(0);
  });

  test("편집: 묶음 칸을 고르면 \"3장 선택\" · [태그 붙이기]는 내 사진에만 · [선택 삭제] → 알림 + 되돌리기", async ({ page }) => {
    await page.goto(LIST);
    await become(page, "멤버");
    await page.getByRole("button", { name: "편집", exact: true }).click();
    await cell(page, "p-album-group-1").getByRole("button").first().click();
    await expect(page.getByTestId("edit-bar")).toContainText("3장 선택");
    await page.getByTestId("edit-bar").getByRole("button", { name: /태그/ }).click();
    const sheet = page.getByTestId("album-tag-sheet");
    await expect(sheet).toContainText("사진 3장에 태그 붙이기");
    await sheet.getByRole("button", { name: "+ 새 태그" }).click();
    await sheet.getByLabel("새 태그 이름").fill("나들이");
    await sheet.getByRole("button", { name: "더하기" }).click();
    await sheet.getByRole("button", { name: "붙이기" }).click();
    await expect(page.getByTestId("toast")).toContainText("3장에 #나들이 태그를 붙였어요");
    await expect(page.getByRole("button", { name: /^#나들이/ })).toBeVisible(); // 태그 줄에 생김

    await page.getByTestId("edit-bar").getByRole("button", { name: "선택 삭제" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "삭제" }).click();
    await expect(page.getByTestId("toast")).toContainText("3장을 휴지통으로 옮겼어요");
    await expect(cell(page, "p-album-group-1")).toHaveCount(0);
    await page.getByTestId("toast").getByRole("button", { name: "되돌리기" }).click();
    await expect(cell(page, "p-album-group-1").getByTestId("album-bundle")).toBeVisible();
  });

  test("주인이 남의 사진에 태그를 붙이면 내 사진이 아니라서 안 붙어요", async ({ page }) => {
    await page.goto(LIST);
    await become(page, "주인");
    await page.getByRole("button", { name: "편집", exact: true }).click();
    await cell(page, "p-album-group-1").getByRole("button").first().click();
    await page.getByTestId("edit-bar").getByRole("button", { name: /태그/ }).click();
    const sheet = page.getByTestId("album-tag-sheet");
    await sheet.getByRole("button", { name: "#일상" }).click();
    await sheet.getByRole("button", { name: "붙이기" }).click();
    await expect(sheet.getByRole("alert")).toHaveText("내가 올린 사진만 태그를 붙일 수 있어요");
  });
});

test.describe("크게 보기", () => {
  test("묶음 칸 → 1/3부터 · ‹ › · 키보드 · 주소가 따라감 · 닫으면 같은 목록(거르기 그대로)", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(`${LIST}?tag=%EC%86%8C%ED%92%8D`); // #소풍
    await become(page, "멤버 2");
    await cell(page, "p-album-group-1").getByRole("button").first().click();
    await expect(viewer(page)).toBeVisible();
    await expect(page).toHaveURL(/p-album-group-1\?tag=/);
    await expect(page.getByTestId("viewer-pos")).toHaveText("1 / 3");
    await expect(viewer(page)).toContainText("묶음 1/3");
    // 넘겨도 창을 새로 만들지 않아요(초점이 날아가 빨리 누른 키가 씹히지 않게 — 확인 뒤 고침 2026-12-02)
    await viewer(page).evaluate((el) => el.setAttribute("data-keep", "1"));
    await page.getByTestId("viewer-next").click();
    await expect(page).toHaveURL(/p-album-group-2\?tag=/);
    await expect(page.getByTestId("viewer-desc")).toHaveText("돗자리 위 도시락");
    await expect(viewer(page)).toHaveAttribute("data-keep", "1");
    await page.locator("[data-viewer-stage]").focus();
    await page.keyboard.press("ArrowRight");
    await expect(page).toHaveURL(/p-album-group-3/);
    await page.keyboard.press("ArrowRight");
    await expect(page).toHaveURL(/p-album-group-1/); // 끝에서 처음으로 — 빨리 두 번 눌러도 씹히지 않음
    await expect(viewer(page)).toHaveAttribute("data-keep", "1");
    await expect(viewer(page).getByRole("button", { name: "태그·설명 고치기" })).toHaveCount(0); // 남의 사진
    await expect(viewer(page).getByRole("button", { name: "원본 내려받기" })).toBeVisible();
    await sweep(page, (await page.viewportSize())!.width < 641, "크게 보기");
    await page.getByTestId("viewer-close").click();
    await expect(viewer(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/b\/b-album\?tag=/);
    expect(errors).toEqual([]);
  });

  test("옆으로 밀어서 넘기기(마우스 · 손가락 공용 포인터)", async ({ page }) => {
    await page.goto(LIST);
    await become(page, "멤버 2");
    await page.goto(GROUP1);
    const box = (await page.locator("[data-viewer-stage]").boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.8, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.2, y, { steps: 5 });
    await page.mouse.up();
    await expect(page).toHaveURL(/p-album-group-2/);
    // 넘긴 주소에서 새로 고쳐도 그 사진이 열려요
    await page.reload();
    await expect(page.getByTestId("viewer-desc")).toHaveText("돗자리 위 도시락");
  });

  test("태그를 누르면 그 태그만 보기", async ({ page }) => {
    await page.goto(LIST);
    await become(page, "멤버 2");
    await page.goto(GROUP1);
    await viewer(page).getByRole("button", { name: "#소풍" }).click();
    await expect(viewer(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\?tag=%EC%86%8C%ED%92%8D$/);
    await expect(page.getByRole("button", { name: /^#소풍/ })).toHaveAttribute("aria-pressed", "true");
  });

  test("쓴 사람: 그 자리에서 태그 · 설명 고치기 → 저장 · 미리보기 영역 다시 고르기", async ({ page }) => {
    await page.goto(LIST);
    await become(page, "멤버");
    await page.goto(GROUP1);
    await viewer(page).getByRole("button", { name: "태그·설명 고치기" }).click();
    const edit = page.getByTestId("viewer-edit");
    await edit.getByRole("button", { name: "#일상" }).click();
    await edit.getByLabel("설명").fill("소풍 가는 길 고침");
    await expect(edit.getByTestId("vis-field")).toBeVisible();
    await edit.getByRole("button", { name: "저장" }).click();
    await expect(edit).toHaveCount(0);
    await expect(page.getByTestId("viewer-desc")).toHaveText("소풍 가는 길 고침", { timeout: 100 }); // 닫히자마자 바뀐 설명
    await expect(page.getByTestId("toast")).toHaveCount(0); // 〈고쳤어요〉 알림은 없음(2026-12-02) — 바뀐 글이 바로 보임
    await expect(viewer(page).getByRole("button", { name: "#일상" })).toBeVisible();

    await viewer(page).getByRole("button", { name: "미리보기 영역 다시 고르기" }).click();
    const rc = page.getByTestId("album-recrop");
    await expect(rc.getByTestId("crop-stage")).toBeVisible();
    await rc.getByTestId("crop-stage").focus();
    await page.keyboard.press("+");
    await page.keyboard.press("ArrowRight");
    await rc.getByRole("button", { name: "저장" }).click();
    await toastOnTop(page, "미리보기 영역을 바꿨어요");
  });

  test("주인: 남의 사진은 고치기 없이 [삭제]만 → 목록 + 알림 + 되돌리기", async ({ page }) => {
    await page.goto(LIST);
    await become(page, "주인");
    await page.goto(GROUP1);
    await expect(viewer(page).getByRole("button", { name: "태그·설명 고치기" })).toHaveCount(0);
    await viewer(page).getByRole("button", { name: "삭제" }).click();
    await expect(page.getByRole("alertdialog")).toContainText("사진 1장을 삭제해요.");
    await watchNotFound(page);
    await page.getByRole("alertdialog").getByRole("button", { name: "삭제" }).click();
    await expect(page).toHaveURL(/\/b\/b-album$/);
    await toastOnTop(page, "1장을 휴지통으로 옮겼어요");
    // 지운 뒤 목록으로 가는 사이에 "글을 찾을 수 없어요" 화면이 끼지 않음(확인 2026-12-02)
    expect(await page.evaluate(() => (window as unknown as { __nf: number }).__nf)).toBe(0);
    await expect(cell(page, "p-album-group-1")).toHaveCount(0);
    await expect(cell(page, "p-album-group-2").getByTestId("album-bundle")).toBeVisible(); // 남은 두 장이 한 칸
    await page.getByTestId("toast").getByRole("button", { name: "되돌리기" }).click();
    await expect(cell(page, "p-album-group-1")).toBeVisible();
  });

  test("주소로 연 남의 비공개 · 없는 사진은 같은 화면 · 비밀번호 사진은 목록 위에 비밀번호 창", async ({ page }) => {
    await page.goto(LIST);
    await become(page, "멤버 2");
    for (const id of ["p-%EC%82%AC%EC%A7%84-private", "nope", "p-%EC%9D%BC%EA%B8%B0-all"]) {
      await page.goto(`${LIST}/${id}`);
      await expect(page.getByRole("heading", { name: "글을 찾을 수 없어요" }), id).toBeVisible();
    }
    await page.goto(`${LIST}/p-%EC%82%AC%EC%A7%84-pw`);
    const dlg = page.getByRole("dialog", { name: "비밀번호가 걸린 글이에요" });
    await expect(dlg).toBeVisible();
    await expect(page.getByTestId("album-grid")).toBeVisible();
    await dlg.getByLabel("글 비밀번호", { exact: true }).fill("123456");
    await page.getByTestId("pw-open").click();
    await expect(viewer(page)).toBeVisible();
  });
});

test.describe("올리기(시안 3-3 · 3-4)", () => {
  const files = () => [
    { name: "하나.png", mimeType: "image/png", buffer: solidPng(90, 60, [200, 120, 90]) },
    { name: "둘.png", mimeType: "image/png", buffer: solidPng(40, 80, [90, 150, 200]) },
    { name: "셋.png", mimeType: "image/png", buffer: solidPng(50, 50, [120, 190, 110]) },
  ];

  test("PC: 고르기 → 맞추기 · 태그 · 설명 · 순서 · 한 묶음 → 올리는 중 → 앨범에 한 칸", async ({ page }, info) => {
    pcOnly(info);
    const errors = watchErrors(page);
    await page.goto(LIST);
    await become(page, "멤버 2");
    await page.getByRole("link", { name: "사진 올리기" }).first().click();
    await expect(page.getByTestId("upload-drop")).toBeVisible();
    await page.getByTestId("upload-input").setInputFiles(files());
    await expect(page.getByTestId("upload-strip").locator("li")).toHaveCount(3);
    const fields = page.getByTestId("upload-fields");
    await expect(fields).toContainText("사진 1 · 목록 미리보기 영역");
    await fields.getByRole("button", { name: "+ 새 태그" }).click();
    await fields.getByLabel("새 태그 이름").fill("여행");
    await page.keyboard.press("Enter");
    await fields.getByLabel("설명 (선택 · 검색에 쓰여요)").fill("첫 사진 설명");
    await fields.getByRole("button", { name: "이 태그를 모든 사진에 더하기" }).click();
    await expect(page.getByTestId("toast")).toContainText("모든 사진에 더했어요");
    // 순서: 1번을 뒤로
    await page.getByRole("button", { name: "뒤로" }).click();
    await expect(fields).toContainText("사진 2 · 목록 미리보기 영역");
    await page.getByText("한 묶음으로 올리기").click();
    await expect(page.getByText("목록엔 1번 사진 한 칸, 열면 3장을 넘겨봐요")).toBeVisible();
    await sweep(page, false, "올리기 맞추기");
    await page.getByTestId("upload-go").click();
    await expect(page.getByTestId("upload-progress").getByRole("status")).toHaveText("3장을 올렸어요");
    await page.getByTestId("upload-to-album").click();
    await expect(page).toHaveURL(/\/b\/b-album$/);
    const newest = page.getByTestId("album-cell").first();
    await expect(newest.getByTestId("album-bundle")).toBeVisible();
    await newest.getByRole("button").first().click();
    await expect(page.getByTestId("viewer-pos")).toHaveText(/^1 \//);
    await page.getByTestId("viewer-next").click();
    await expect(page.getByTestId("viewer-desc")).toHaveText("첫 사진 설명"); // 순서를 바꾼 첫 사진이 2번
    await expect(viewer(page).getByRole("button", { name: "#여행" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("폰: 사진 고르기 → 미리보기 영역 → 올리기 설정 → 올리기", async ({ page }, info) => {
    mobileOnly(info);
    await page.goto(`${LIST}/write`);
    await become(page, "멤버 2");
    await expect(page.getByRole("button", { name: "다음 (0)" })).toBeDisabled();
    await page.getByTestId("upload-input").setInputFiles(files().slice(0, 2));
    await expect(page.getByText("고른 사진 2장 · 고른 차례대로 올라가요")).toBeVisible();
    await sweep(page, true, "폰 올리기 · 고르기");
    await page.getByRole("button", { name: "다음 (2)" }).click();
    await expect(page.getByText("미리보기 영역", { exact: true })).toBeVisible();
    await page.getByTestId("upload-fields").getByLabel("설명 (선택 · 검색에 쓰여요)").fill("폰에서 올림");
    await sweep(page, true, "폰 올리기 · 맞추기");
    await page.getByRole("button", { name: "다음", exact: true }).click();
    await expect(page.getByText("올리기 설정")).toBeVisible();
    await page.getByRole("radio", { name: "비공개" }).click();
    await sweep(page, true, "폰 올리기 · 설정");
    await page.getByRole("button", { name: "2장 올리기" }).click();
    await expect(page.getByTestId("upload-progress").getByRole("status")).toHaveText("2장을 올렸어요");
    await page.getByTestId("upload-to-album").click();
    await expect(page).toHaveURL(/\/b\/b-album$/);
    await page.getByTestId("album-cell").first().getByRole("button").first().click();
    await expect(viewer(page)).toContainText("비공개");
  });

  test("너무 큰 사진 · 사진이 아닌 파일은 줄에 안 들어가고 까닭이 떠요 · 고른 채 나가면 물어요", async ({ page }, info) => {
    pcOnly(info);
    await page.goto(`${LIST}/write`);
    await become(page, "멤버 2");
    await page.getByTestId("upload-input").setInputFiles([
      { name: "글자.png", mimeType: "image/png", buffer: Buffer.from("이건 사진이 아니에요") },
      { name: "문서.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") },
      files()[0]!,
    ]);
    await expect(page.getByTestId("upload-strip").locator("li")).toHaveCount(1);
    const problems = page.getByRole("alert").filter({ hasText: "글자.png" });
    await expect(problems).toContainText("글자.png · 사진으로 읽을 수 없는 파일이에요");
    await expect(problems).toContainText("문서.pdf · 올릴 수 없는 파일이에요");
    await page.getByTestId("upload-close").click();
    await expect(page.getByTestId("upload-leave")).toContainText("고른 사진을 올리지 않고 나갈까요?");
    await page.getByTestId("upload-leave").getByRole("button", { name: "계속 고르기" }).click();
    await expect(page.getByTestId("upload-strip").locator("li")).toHaveCount(1);
  });
});

test("크게 보기 · 세로로 긴 사진: 스크롤 없이 한 화면 · [크게 채워 보기]는 폭을 가득 + 사진 칸 안에서만 굴림 · 가로 사진에는 버튼 없음(2026-12-15)", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  const errors = watchErrors(page);
  await page.goto(`${LIST}/write`);
  await become(page, "멤버 2");
  await page.getByTestId("upload-input").setInputFiles([
    { name: "long.png", mimeType: "image/png", buffer: solidPng(900, 2600) },
    { name: "wide.png", mimeType: "image/png", buffer: solidPng(2600, 900, [200, 160, 120]) },
  ]);
  if (mobile) {
    await page.getByRole("button", { name: "다음 (2)" }).click();
    await page.getByRole("button", { name: "다음", exact: true }).click();
  }
  await page.getByRole("button", { name: "2장 올리기" }).click();
  await page.getByTestId("upload-to-album").click();
  await page.getByTestId("album-cell").first().getByRole("button").first().click();
  const img = page.getByTestId("viewer-img");
  const stage = page.locator("[data-viewer-stage]");
  const fill = page.getByTestId("viewer-fill");
  await expect(img).toBeVisible();
  // 둘 가운데 세로로 긴 사진으로
  const tall = () => img.evaluate((el: HTMLImageElement) => el.naturalHeight > el.naturalWidth);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  if (!(await tall())) await page.getByTestId("viewer-next").click();
  await expect.poll(tall).toBe(true);

  const vh = page.viewportSize()!.height;
  const scrolls = () => page.evaluate(() => [document.querySelector("dialog[open]")!, document.querySelector("[data-viewer-stage]")!].map((el) => el.scrollHeight - el.clientHeight));
  expect(await scrolls()).toEqual([0, 0]);
  const b = (await img.boundingBox())!;
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.y + b.height).toBeLessThanOrEqual(vh);
  // 맨 위 버튼 = [크게 채워 보기] · 태그·설명 고치기보다 앞 · 화면 안
  const edit = viewer(page).getByRole("button", { name: "태그·설명 고치기" });
  await expect(fill).toHaveText("크게 채워 보기");
  await expect(fill).toBeInViewport();
  expect(await page.getByTestId("viewer-side").locator("[class*=act]").getByRole("button").first().textContent()).toBe("크게 채워 보기");
  await fill.click();
  await expect(fill).toHaveText("한 화면에 맞추기");
  const [dlg, st] = await scrolls();
  expect(dlg).toBe(0); // 창은 안 굴러요
  expect(st).toBeGreaterThan(300); // 사진 칸 안에서만
  expect(Math.round((await img.boundingBox())!.width)).toBe(await stage.evaluate((el) => el.clientWidth));
  await stage.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(edit).toBeInViewport();
  await expect(page.getByTestId("viewer-next")).toBeInViewport();
  await sweep(page, mobile, "크게 채워 보기");
  await fill.click();
  await expect.poll(scrolls).toEqual([0, 0]);
  // 켠 채로 넘기면 다음 사진은 다시 한 화면 · 가로로 긴 사진에는 버튼이 없어요
  await fill.click();
  const before = await img.getAttribute("src");
  await page.getByTestId("viewer-next").click();
  await expect(img).not.toHaveAttribute("src", before!);
  if (await tall()) await page.getByTestId("viewer-prev").click();
  if (await tall()) await page.getByTestId("viewer-prev").click();
  await expect.poll(tall).toBe(false);
  await expect(fill).toHaveCount(0);
  await expect.poll(scrolls).toEqual([0, 0]);
  expect(errors).toEqual([]);
});
