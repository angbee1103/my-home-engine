import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";

/**
 * F12 ② — 페어틀 화면: 게임 스토어풍 · RPG 정보창 · 메신저 대화형(시안 5-9 ~ 5-14 · D4 4-4 · D5 7-5).
 * 처음 모습: p-pair-pine = 메신저 대화형(솔방울 — 주인 · 전체 공개). 스토어 · RPG는 주인이 [테마]로 바꿔서 봐요.
 */

const PINE = "/b/b-pair/p-pair-pine";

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

/** 주인으로 솔방울 페어를 열고 편집 중에 그 틀로 바꿔요(편집 중인 채로 끝나요) */
async function ownerFrame(page: Page, mobile: boolean, name: string) {
  await page.goto(PINE);
  await become(page, "주인");
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  if (mobile) {
    await page.getByRole("button", { name: "편집 설정" }).click();
    await page.getByTestId("pair-settings").getByRole("button", { name: "페어틀 테마 바꾸기" }).click();
  } else {
    await page.getByTestId("pair-frame-bar").getByRole("button", { name: "테마" }).click();
  }
  await page.getByRole("dialog", { name: "페어틀 테마 바꾸기" }).getByRole("button", { name }).click();
  await settle(page);
}

test("메신저 대화형 · 손님: 대화 줄 · 날짜 줄 · 공지 · 입력 중 · [편집] 없음 · 표식 0 · 사진은 원본 · 대화방 정보(폰은 ⓘ)", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(PINE);
  await expect(page.getByTestId("frame-chat")).toBeVisible();
  await expect(page.getByRole("button", { name: "이 페어 편집하기" })).toHaveCount(0);
  await expect(page.getByText("CANARY-")).toHaveCount(0);
  await expect(page.getByTestId("frame-chat-msg")).toHaveCount(5);
  await expect(page.getByText(/처음 만난 날$/)).toBeVisible();
  await expect(page.getByText("같은 정류장에서 만난 둘의 대화방")).toBeVisible();
  await expect(page.getByTestId("frame-chat-typing")).toBeVisible();
  await expect(page.getByText(/^함께한 지 \d+일$/)).toBeVisible();
  await sweep(page, mobile, "메신저");
  await page.getByRole("button", { name: /^대화 사진 \d+ 원본 보기$/ }).click();
  await expect(page.getByTestId("original-viewer")).toBeVisible();
  await page.keyboard.press("Escape");
  if (mobile) {
    await page.getByRole("button", { name: "대화방 정보" }).click();
    await expect(page.getByTestId("frame-chat-panel")).toBeVisible();
  }
  await expect(page.getByTestId("frame-chat-member")).toHaveCount(2);
  await expect(page.getByTestId("frame-chat-deco")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("메신저 대화형 · 쓴 사람 편집: 대사 더하고 고치기 · 빼기 · 입력 중 끄기 · 단색 배경 — 새로 고쳐도 그대로", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.goto(PINE);
  await become(page, "주인");
  await page.getByRole("button", { name: "이 페어 편집하기" }).click();
  await page.getByRole("button", { name: "+ B 대사" }).click();
  await settle(page);
  const boxes = page.getByRole("textbox", { name: "대사 고치기" });
  await boxes.last().fill("시험으로 더한 대사");
  await boxes.last().blur();
  await settle(page);
  await page.getByRole("button", { name: "이 대사 빼기" }).first().click();
  await settle(page);
  await page.getByRole("button", { name: "입력 중 끄기" }).click();
  await settle(page);
  if (mobile) await page.getByRole("button", { name: "대화방 정보" }).click();
  const deco = page.getByTestId("frame-chat-deco");
  await deco.getByRole("button", { name: "단색", exact: true }).click();
  await settle(page);
  const hex = deco.getByRole("textbox", { name: "배경 색 색 코드", exact: true });
  await hex.fill("#336699");
  await hex.blur();
  await settle(page);
  if (mobile) await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "완료" }).click();
  await page.reload();
  await expect(page.getByTestId("frame-chat-msg")).toHaveCount(5);
  await expect(page.getByText("시험으로 더한 대사")).toBeVisible();
  await expect(page.getByText("오늘도 같이 가자.")).toHaveCount(0);
  await expect(page.getByTestId("frame-chat-typing")).toHaveCount(0);
  await expect(page.getByTestId("frame-chat-room")).toHaveCSS("background-color", "rgb(51, 102, 153)");
});

test("게임 스토어풍: 미디어 줄(이 틀에 넣은 그림만 — 고침 2026-12-03) · 평가 · 시작일 D+ · 권장 사양 · 사용자 평가 · 편집에서 평가 더하기", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await ownerFrame(page, mobile, "게임 스토어풍");
  await expect(page.getByTestId("frame-store")).toBeVisible();
  await page.getByRole("button", { name: "+ 평가" }).click();
  await settle(page);
  const rv = page.getByRole("textbox", { name: "평가 한 줄" }).last();
  await rv.fill("시험 평가");
  await rv.blur();
  await settle(page);
  await page.getByRole("button", { name: "완료" }).click();
  await expect(page.getByTestId("frame-store-review")).toHaveCount(3);
  await expect(page.getByText('"시험 평가"')).toBeVisible();
  if (!mobile) await expect(page.getByText("(대사 3개)")).toBeVisible();
  await expect(page.getByText(/· D\+\d+$/)).toBeVisible();
  await expect(page.getByTestId("frame-store-spec")).toHaveCount(mobile ? 1 : 2);
  // 미디어 그림이 한 장이면 작은 그림 줄 없이 큰 그림만 · 큰 그림을 누르면 원본
  await expect(page.getByRole("button", { name: /^미디어 그림 \d+ 보기$/ })).toHaveCount(0);
  await page.getByTestId("frame-store-stage").getByRole("button", { name: /원본 보기$/ }).click();
  await expect(page.getByTestId("original-viewer")).toBeVisible();
  await page.keyboard.press("Escape");
  await sweep(page, mobile, "스토어");
  expect(errors).toEqual([]);
});

test("RPG 정보창: 파티 이름 · 능력치(MAX) · Lv. 직접 · 탭(대사 · 그림) · 능력치 더하기 · 모션", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await ownerFrame(page, mobile, "RPG 정보창");
  await expect(page.getByTestId("frame-rpg")).toBeVisible();
  const lv = page.getByRole("textbox", { name: "Lv." });
  await lv.fill("30");
  await lv.blur();
  await settle(page);
  await page.getByRole("button", { name: "+ 능력치 추가" }).click();
  await settle(page);
  await page.getByRole("button", { name: "완료" }).click();
  await expect(page.getByText(/^PARTY · /)).toBeVisible();
  await expect(page.getByText(/^Lv\.30 · /)).toBeVisible();
  await expect(page.getByTestId("frame-rpg-stat")).toHaveCount(4);
  await expect(page.getByText("MAX")).toBeVisible();
  await page.getByRole("button", { name: "대사", exact: true }).click();
  await expect(page.getByTestId("frame-rpg-talk").first()).toContainText("오늘도 같이 가자.");
  await page.getByRole("button", { name: "그림", exact: true }).click();
  await expect(page.getByTestId("frame-rpg-art")).toBeVisible();
  await page.getByRole("button", { name: /정보 보기$/ }).nth(1).click();
  await page.getByRole("button", { name: "대사", exact: true }).click();
  await expect(page.getByTestId("frame-rpg-talk").first()).toContainText("준비됐으면 출발하자.");
  const root = page.getByTestId("frame-rpg");
  if (mobile) {
    await page.getByRole("button", { name: "처음부터 보기 · 모션 끄기 메뉴" }).click();
    await expect(page.getByRole("menuitem", { name: "처음부터 보기" })).toBeVisible();
    await page.getByRole("menuitem", { name: "모션 끄기" }).click();
  } else {
    await expect(page.getByTestId("frame-rpg-sd")).toBeVisible();
    await page.getByRole("button", { name: "모션 끄기" }).click();
  }
  await expect(root).toHaveAttribute("data-motion", "off");
  await sweep(page, mobile, "RPG");
  expect(errors).toEqual([]);
});

test("메신저 · RPG의 ⋯ 메뉴(D4 4-4 — 시안에 없어 더함): 원본 한 번에 받기 = zip · 이미지로 저장 = png", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "PC에서 한 번(폰은 ↻ 메뉴 안 — RPG 시험)");
  const fs = await import("node:fs");
  await page.goto(PINE);
  await page.getByRole("button", { name: "메뉴", exact: true }).click();
  const [zip] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "원본 한 번에 받기" }).click()]);
  expect(fs.readFileSync(await zip.path()).subarray(0, 2).toString("latin1")).toBe("PK");
  await expect(page.getByText(/그림 \d+장을 묶어서 받았어요/)).toBeVisible();
  await page.getByRole("button", { name: "메뉴", exact: true }).click();
  const [png] = await Promise.all([page.waitForEvent("download", { timeout: 30_000 }), page.getByRole("menuitem", { name: "이미지로 저장" }).click()]);
  expect(fs.readFileSync(await png.path()).subarray(1, 4).toString("latin1")).toBe("PNG");
});
