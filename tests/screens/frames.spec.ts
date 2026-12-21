import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";

/**
 * F12 ① — 페어틀 화면: 기본형 · 풀스크린형 · 스트리밍풍(시안 5-3 ~ 5-8 · D4 4-4 · D5 7-5).
 * 처음 모습: p-페어-all = 기본형(밤송이) · p-pair-ginkgo = 풀스크린형(은행잎) · p-pair-acorn = 스트리밍풍(도토리 — 공동 작성자).
 */

const LIST = "/b/b-pair";
const at = (id: string) => `${LIST}/${encodeURIComponent(id)}`;
const FULL = at("p-페어-all");
const POSTER = at("p-pair-ginkgo");
const STREAM = at("p-pair-acorn");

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

async function settle(page: Page) {
  await page.waitForTimeout(400);
  await expect(page.getByText("저장 중…")).toHaveCount(0);
}

test("기본형 · 손님: 그림 · 캐릭터 · 키 눈금 · 관계 · [편집] 없음 · 표식 0 · 카드를 누르면 프로필 칸 · 그림을 누르면 원본", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(FULL);
  await expect(page.getByTestId("frame-full")).toBeVisible();
  await expect(page.getByRole("button", { name: "이 페어 편집하기" })).toHaveCount(0);
  await expect(page.getByText("CANARY-")).toHaveCount(0);
  await expect(page.getByTestId("frame-full-char")).toHaveCount(2);
  await expect(page.getByTestId("frame-heights")).toHaveAttribute("data-floor", "130");
  await expect(page.getByTestId("frame-rel")).toHaveCount(2);
  await sweep(page, mobile, "기본형");
  await page.getByRole("button", { name: /프로필 열기/ }).first().click();
  await expect(page.getByTestId("frame-full-panel")).toBeVisible();
  await page.getByTestId("frame-full-panel").getByRole("button", { name: "닫기" }).click();
  await expect(page.getByTestId("frame-full-panel")).toHaveCount(0);
  await page.getByRole("button", { name: "메인 페어 그림 원본 보기" }).click();
  await expect(page.getByTestId("original-viewer")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(errors).toEqual([]);
});

test("기본형: 밝게 / 어둡게 보기(PC는 위 줄 · 폰은 ⋯ 더 보기) · 모션 끄기", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.goto(FULL);
  const root = page.getByTestId("frame-full");
  const before = await root.getAttribute("data-dark");
  if (mobile) {
    await page.getByRole("button", { name: "더 보기" }).click();
    await page.getByRole("menuitem", { name: /보기$/ }).first().click();
  } else {
    await page.getByRole("button", { name: /밝게 보기|어둡게 보기/ }).click();
  }
  await expect(root).not.toHaveAttribute("data-dark", before ?? "");
  if (!mobile) {
    await page.getByRole("button", { name: "모션 끄기" }).click();
    await expect(root).toHaveAttribute("data-motion", "off");
  }
});

test("원본 한 번에 받기 = zip · 이미지로 저장 = png", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "PC에서 한 번");
  await page.goto(FULL);
  const [zip] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "원본 한 번에 받기" }).click()]);
  // 파일 이름이 한글이면 시험용 크롬은 이름을 "download"로 보여 줘서, 이름 대신 내용의 첫 글자를 봐요
  const fs = await import("node:fs");
  expect(fs.readFileSync(await zip.path()).subarray(0, 2).toString("latin1")).toBe("PK");
  await expect(page.getByText(/그림 \d+장을 묶어서 받았어요/)).toBeVisible();
  const [png] = await Promise.all([page.waitForEvent("download", { timeout: 30_000 }), page.getByRole("button", { name: "이미지로 저장" }).click()]);
  expect(fs.readFileSync(await png.path()).subarray(1, 4).toString("latin1")).toBe("PNG");
});

test("풀스크린형 · 손님: 배경 · 이름 · 'A X B 외 N명' · 두상 · ⋯ 메뉴의 [자료로 보기]는 이 화면에서만 기본형", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(POSTER);
  await expect(page.getByTestId("frame-poster")).toBeVisible();
  // 캐릭터 이름을 다 · 쉼표로(2026-12-03)
  await expect(page.getByTestId("frame-poster").getByText(/^[^,]+, [^,]+, [^,]+$/)).toBeVisible();
  await expect(page.getByTestId("frame-poster-head")).toHaveCount(3);
  await sweep(page, mobile, "풀스크린형");
  await page.getByRole("button", { name: "메뉴", exact: true }).click();
  await page.getByRole("menuitem", { name: "자료로 보기 (기본형)" }).click();
  await expect(page).toHaveURL(/\?as=full$/);
  await expect(page.getByTestId("frame-full")).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("frame-poster")).toBeVisible();
  expect(errors).toEqual([]);
});

test("스트리밍풍 · 손님: 칩 · 출연 · 회차 · 명대사 · 관계 · 출연을 누르면 상세 정보 · [보기]는 회차 그림 원본", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(STREAM);
  await expect(page.getByTestId("frame-stream")).toBeVisible();
  await expect(page.getByText("궁합 98%")).toBeVisible();
  await expect(page.getByTestId("frame-stream-ep")).toHaveCount(2);
  await expect(page.getByTestId("frame-stream-quote")).toHaveCount(2);
  await sweep(page, mobile, "스트리밍풍");
  await page.getByRole("button", { name: /프로필 보기/ }).nth(1).click();
  const info2 = page.getByTestId("frame-stream-info");
  await expect(info2).toBeVisible();
  await expect(info2.getByRole("button", { pressed: true })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "보기", exact: true }).click();
  await expect(page.getByTestId("original-viewer")).toBeVisible();
  expect(errors).toEqual([]);
});

test("쓴 사람 편집(스트리밍풍): 명대사 더하고 말한 사람 바꾸기 · 새로 고쳐도 그대로 · 캐릭터를 빼면 그 사람의 명대사도 · 다른 멤버는 [편집] 없음", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(STREAM);
  await become(page, "공동 작성자");
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  await page.getByRole("button", { name: "+ 명대사" }).click();
  await settle(page);
  const q = page.getByTestId("frame-stream-quote").last();
  await q.getByRole("textbox", { name: "명대사" }).fill("시험 명대사 한 줄");
  await q.getByRole("textbox", { name: "명대사" }).blur();
  await settle(page);
  await q.getByRole("button", { name: "말한 사람 바꾸기" }).click();
  await settle(page);
  await expect(q.getByRole("button", { name: "말한 사람 바꾸기" })).toContainText("유나");
  await sweep(page, mobile, "스트리밍풍 편집");
  await page.getByRole("button", { name: "완료" }).click();
  await page.reload();
  await expect(page.getByText("시험 명대사 한 줄")).toBeVisible();
  await expect(page.getByTestId("frame-stream-quote")).toHaveCount(3);
  // 유나를 빼면 유나가 말한 명대사 둘(처음 모습 하나 · 방금 쓴 것)도 같이 빠져요(D5 7-5)
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  await page.getByRole("button", { name: "유나 빼기" }).click();
  await settle(page);
  await expect(page.getByTestId("frame-stream-quote")).toHaveCount(1);
  await page.getByRole("button", { name: "완료" }).click();
  await become(page, "멤버");
  await expect(page.getByRole("button", { name: "이 페어 편집하기" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("쓴 사람 편집: [테마]로 풀스크린형 → 소개 두 줄을 고치면 저장 · 기본형으로 바꿨다 돌아와도 그 칸은 남아요", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "PC 편집 줄의 [테마] — 폰은 ⋯ 설정 안(F11 시험)");
  const pick = async (name: string) => {
    await page.getByTestId("pair-frame-bar").getByRole("button", { name: "테마" }).click();
    await page.getByRole("dialog", { name: "페어틀 테마 바꾸기" }).getByRole("button", { name }).click();
    await settle(page);
  };
  await page.goto(FULL);
  await become(page, "멤버");
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  await pick("풀스크린형");
  await expect(page.getByTestId("frame-poster")).toBeVisible();
  const line = page.getByRole("textbox", { name: /페어 소개나 좋아하는 대사/ });
  await line.fill("시험 소개 첫 줄");
  await line.blur();
  await settle(page);
  await pick("기본형");
  await expect(page.getByTestId("frame-full")).toBeVisible();
  await pick("풀스크린형");
  await page.getByRole("button", { name: "완료" }).click();
  await page.reload();
  await expect(page.getByTestId("frame-poster")).toBeVisible();
  await expect(page.getByText("시험 소개 첫 줄")).toBeVisible();
});

test("기본형 편집: 캐릭터 더하기 · 관계 줄 · 키를 고치면 막대 눈금이 바뀜", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.goto(FULL);
  await become(page, "멤버");
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  await page.getByRole("button", { name: "+ 캐릭터 추가" }).last().click();
  await settle(page);
  await expect(page.getByTestId("frame-full-char")).toHaveCount(3);
  const h = page.getByTestId("frame-heights").getByRole("textbox", { name: "키" }).last();
  await h.fill("120");
  await h.blur();
  await settle(page);
  await expect(page.getByTestId("frame-heights")).toHaveAttribute("data-floor", "90");
  await page.getByRole("button", { name: "+ 관계 줄" }).click();
  await settle(page);
  await expect(page.getByTestId("frame-rel")).toHaveCount(3);
  await sweep(page, mobile, "기본형 편집");
});

test("편집 줄 → [숨은 칸] · [목록 카드] → [← 페어틀로] 누르면 그 페어틀의 편집 중으로 돌아와요 · 기본형은 [목록 카드](목록 카드 탭부터)", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "PC 편집 줄 — 폰은 ⋯ 설정 안의 같은 링크");
  await page.goto(STREAM);
  await become(page, "공동 작성자");
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  await page.getByTestId("pair-frame-bar").getByRole("link", { name: "숨은 칸" }).click();
  await expect(page.getByTestId("pair-editor")).toBeVisible();
  await page.getByRole("link", { name: "페어틀 편집으로 돌아가기" }).click();
  await expect(page.getByTestId("frame-stream")).toBeVisible();
  await expect(page.getByTestId("pair-frame-bar")).toBeVisible();
  await page.getByTestId("pair-frame-bar").getByRole("button", { name: "완료" }).click();
  await expect(page).not.toHaveURL(/edit=1/);
  await expect(page.getByRole("button", { name: "이 페어 편집하기" })).toBeVisible();
  await page.goto(FULL);
  await become(page, "멤버");
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  await expect(page.getByTestId("pair-frame-bar").getByRole("link", { name: "숨은 칸" })).toHaveCount(0);
  await page.getByTestId("pair-frame-bar").getByRole("link", { name: "목록 카드" }).click();
  await expect(page.getByTestId("pair-editor")).toHaveAttribute("data-tab", "card");
  await page.getByRole("link", { name: "페어틀 편집으로 돌아가기" }).click();
  await expect(page.getByTestId("frame-full")).toBeVisible();
  await expect(page.getByTestId("pair-frame-bar")).toBeVisible();
});

test("스트리밍풍 편집: D+ 자리에 시작한 날 칸 — 고치면 D+가 다시 세어져요", async ({ page }) => {
  await page.goto(STREAM);
  await become(page, "공동 작성자");
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  const since = page.getByTestId("frame-stream").getByRole("textbox", { name: "시작한 날" });
  const today = new Date();
  const y = new Date(today.getTime() - 10 * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }).replace(/-/g, ".");
  await since.fill(y);
  await since.blur();
  await settle(page);
  await expect(page.getByTestId("frame-stream").getByText(/D\+10 ·/)).toBeVisible();
});
