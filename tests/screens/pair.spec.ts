import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";

/**
 * F11 — 페어 정리형 ①: 목록(영수증 · CD · 티켓 · 띠지 · 미니멀) · 새 페어 · 페어 바로 편집(페어틀 · 목록 카드) ·
 * 편집 설정 · 글꼴 창(시안 5-1 · 5-2 · 5-15 · 5-16 · D4 4-4).
 * 페어 화면(페어틀)은 F12 — frames.spec.ts.
 */

const LIST = "/b/b-pair";
const OPEN = `${LIST}/${encodeURIComponent("p-페어-all")}`;
const PRIVATE = `${LIST}/${encodeURIComponent("p-페어-private")}`;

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

/** 저절로 저장이 끝날 때까지(폰은 "자동 저장됨" 글자를 줄에 안 보여 줘요 — 시안 5-15 폰) */
async function saved(page: Page) {
  await page.waitForTimeout(300);
  await expect(page.getByText("저장 중…")).toHaveCount(0);
  await expect(page.getByText("자동 저장됨")).toBeAttached();
}

/** 새 페어를 만들고 편집 화면까지 */
async function newPair(page: Page, name: string) {
  await page.goto(LIST);
  await become(page, "멤버");
  await page.getByRole("button", { name: "새 페어" }).first().click();
  const dlg = page.getByRole("dialog", { name: "새 페어 만들기" });
  await dlg.getByRole("textbox", { name: "페어 이름" }).fill(name);
  await dlg.getByRole("button", { name: "스트리밍풍" }).click();
  await dlg.getByRole("button", { name: "만들고 채우러 가기" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await expect(page.getByTestId("pair-editor")).toBeVisible();
}

test("목록 · 손님: 영수증 카드 · 잠금 칸 · 비공개 없음 · 표식 0 · [새 페어] 없음", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(LIST);
  await expect(page.getByTestId("pair-cards")).toHaveAttribute("data-theme", "receipt");
  await expect(page.getByTestId("pair-cell").first()).toBeVisible();
  await expect(page.getByText("CANARY-")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "새 페어" })).toHaveCount(0);
  await expect(page.locator(`[data-id="p-페어-private"]`)).toHaveCount(0);
  await sweep(page, mobile, "목록");
  expect(errors).toEqual([]);
});

test("목록 테마 다섯 가지가 모두 그려져요(/dev/pair에서 바꾸기)", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  for (const [label, key] of [["CD형", "cd"], ["티켓형", "ticket"], ["띠지형", "obi"], ["미니멀", "minimal"], ["영수증형", "receipt"]] as const) {
    await page.goto("/dev/pair");
    await page.getByRole("button", { name: label, exact: true }).click();
    await page.goto(LIST);
    await expect(page.getByTestId("pair-cards")).toHaveAttribute("data-theme", key);
    await expect(page.getByTestId("pair-cell").first()).toBeVisible();
    await sweep(page, mobile, `목록 · ${label}`);
  }
  expect(errors).toEqual([]);
});

test("새 페어: 이름이 비면 막고 · 만들면 바로 편집으로 · 쓴 칸은 저절로 저장돼 다시 열어도 그대로", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(LIST);
  await become(page, "멤버");
  await page.getByRole("button", { name: "새 페어" }).first().click();
  const dlg = page.getByRole("dialog", { name: "새 페어 만들기" });
  await dlg.getByRole("button", { name: "만들고 채우러 가기" }).click();
  await expect(dlg.getByText("페어 이름을 써 주세요")).toBeVisible();
  await dlg.getByRole("button", { name: "취소" }).click();

  await newPair(page, "화면 시험 페어");
  await expect(page.getByTestId("pair-char")).toHaveCount(2);
  await sweep(page, mobile, "편집 · 페어틀");
  const name = page.getByRole("textbox", { name: "[캐릭터 A]" }).first();
  await name.fill("시험이");
  await name.press("Enter");
  await saved(page);
  await page.getByTestId("pair-add-char").click();
  await expect(page.getByTestId("pair-char")).toHaveCount(3);
  await page.getByRole("button", { name: "이 캐릭터 빼기" }).last().click();
  await expect(page.getByTestId("pair-char")).toHaveCount(2);
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "[캐릭터 A]" }).first()).toHaveValue("시험이");
  expect(errors).toEqual([]);
});

test("목록 카드 탭: 가게 이름을 고치면 목록 카드에도 · 미리보기 · 완료", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await newPair(page, "카드 시험 페어");
  await page.getByRole("tab", { name: "목록 카드" }).click();
  await expect(page.getByTestId("card-tab")).toBeVisible();
  await sweep(page, mobile, "편집 · 목록 카드");
  const shop = page.getByRole("textbox", { name: "가게 이름" });
  await shop.fill("우리 가게");
  await shop.press("Enter");
  await saved(page);
  await page.getByRole("button", { name: "미리보기" }).click();
  await expect(page.getByRole("textbox", { name: "가게 이름" })).toHaveCount(0);
  await expect(page.getByText("우리 가게")).toBeVisible();
  await page.getByRole("button", { name: "완료" }).click();
  await expect(page.getByTestId("pair-place")).toBeVisible();
  await page.goto(`${LIST}?sort=new`);
  await expect(page.getByText("우리 가게")).toBeVisible();
  expect(errors).toEqual([]);
});

test("글꼴 창: 구글 폰트 이름에 기호가 있으면 막고(X1-78) · 영어 이름은 더해져요", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await newPair(page, "글꼴 시험 페어");
  await page.getByRole("button", { name: "글꼴" }).first().click();
  const dlg = page.getByRole("dialog", { name: "글꼴" });
  await expect(dlg.getByRole("button", { name: /Hahmlet/ })).toBeVisible();
  if (mobile) expect(await smallTargets(page), "글꼴 창 · 44px 미만").toEqual([]);
  const box = dlg.getByRole("textbox", { name: "추가할 구글 폰트 이름" });
  await box.fill("Comic';} body{");
  await dlg.getByRole("button", { name: "추가", exact: true }).click();
  await expect(dlg.getByText("구글 폰트 이름은 영어 글자 · 숫자 · 빈칸만 쓸 수 있어요")).toBeVisible();
  await box.fill("Gowun Dodum");
  await dlg.getByRole("button", { name: "추가", exact: true }).click();
  await expect(dlg.getByRole("button", { name: /Gowun Dodum/ })).toBeVisible();
  await dlg.getByRole("button", { name: "닫기" }).click();
  expect(errors).toEqual([]);
});

test("편집 주소: 쓴 사람만 · 손님에게 비공개 페어는 없는 것처럼 · 다른 멤버는 [편집] 없음", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`${OPEN}/edit`);
  await expect(page.getByTestId("pair-editor")).toHaveCount(0);
  await page.goto(PRIVATE);
  await expect(page.getByTestId("pair-place")).toHaveCount(0);
  await page.goto(OPEN);
  await expect(page.getByTestId("pair-place")).toBeVisible();
  await become(page, "멤버 2");
  await expect(page.getByRole("button", { name: "이 페어 편집하기" })).toHaveCount(0);
  await page.goto(`${OPEN}/edit`);
  await expect(page.getByTestId("pair-editor")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("페어 화면: 쓴 사람은 편집 줄 · 편집 설정 · 되돌리기(마지막 완료 기준)는 묻고", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(OPEN);
  await become(page, "멤버");
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  await expect(page.getByTestId("pair-frame-bar").or(page.getByRole("button", { name: /설정/ })).first()).toBeVisible();
  await sweep(page, mobile, "페어 자리 · 편집 줄");
  if (mobile) {
    await page.getByRole("button", { name: /설정/ }).click();
    const set = page.getByRole("dialog", { name: "편집 설정" });
    await set.getByRole("button", { name: "되돌리기" }).click();
  } else {
    await page.getByTestId("pair-frame-bar").getByRole("button", { name: /되돌리기/ }).click();
  }
  await expect(page.getByRole("alertdialog", { name: "편집 전으로 되돌릴까요?" })).toBeVisible();
  await page.getByRole("alertdialog").getByRole("button", { name: "그대로 두기" }).click();
  expect(errors).toEqual([]);
});
