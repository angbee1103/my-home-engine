import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";
import { stubYouTube, ytLog } from "./ytStub";

/**
 * F10 — 프로필형: 목록(카드 · 잠금 칸 · 편집 모드 — 옮기기 · 태그 바꾸기 · 글자 바로 고치기) ·
 * 보기(다른 버전 · 번호 색인 탭 · 로그 · 관계 · 바로 고치기 · 되돌리기) · 쓰기(올리기 · 빨간 글)(시안 6-1 ~ 6-6 · D4 4-5).
 */

const LIST = "/b/b-card";
const OPEN = `${LIST}/${encodeURIComponent("p-카드-all")}`;
const PW = `${LIST}/${encodeURIComponent("p-카드-pw")}`;
const PRIVATE = `${LIST}/${encodeURIComponent("p-카드-private")}`;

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

test("목록 · 손님: 카드 · 잠금 칸 · 비공개 카드 없음 · 표식 0 · [새 카드] 없음", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(LIST);
  await expect(page.getByTestId("card-cell").first()).toBeVisible();
  await expect(page.getByTestId("card-lock")).toHaveCount(2);
  await expect(page.getByText("CANARY-")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "새 카드" })).toHaveCount(0);
  await sweep(page, mobile, "목록");
  await page.goto(`${LIST}?sort=old`); // 폰은 한 쪽에 6명이라 오래된 순으로
  await page.getByRole("link", { name: /카드 누구나 보는 글/ }).click();
  await expect(page).toHaveURL(new RegExp(encodeURIComponent("p-카드-all")));
  await expect(page.getByTestId("card-view")).toBeVisible();
  expect(errors).toEqual([]);
});

test("보기 · 손님: 다른 버전은 읽을 수 있는 카드만 · 탭 셋 · 로그 둘 · 관계 · [편집] 없음", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(OPEN);
  await expect(page.getByRole("heading", { name: "카드 누구나 보는 글" })).toBeVisible();
  await expect(page.getByTestId("card-edit")).toHaveCount(0);
  if (mobile) await page.getByRole("button", { name: "다른 버전 펼치기" }).click(); // 폰은 처음에 접혀 있어요
  await expect(page.getByTestId("version-circle")).toHaveCount(2);
  await sweep(page, mobile, "보기");
  await page.getByRole("tab", { name: /로그/ }).click();
  await expect(page.getByTestId("card-log")).toHaveCount(2);
  await page.getByRole("tab", { name: /관계/ }).click();
  await expect(page.getByTestId("card-rel")).toHaveCount(1);
  // 다른 버전 동그라미 → 그 카드로
  await page.getByRole("link", { name: /판타지 AU 버전으로 가기/ }).click();
  await expect(page.getByRole("heading", { name: "밤송이 판타지 AU" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("보기 · 멤버: 멤버 공개 카드도 동그라미 · 로그 셋", async ({ page }, info) => {
  await page.goto(OPEN);
  await become(page, "멤버 2");
  if (info.project.name === "mobile") await page.getByRole("button", { name: "다른 버전 펼치기" }).click();
  await expect(page.getByTestId("version-circle")).toHaveCount(3);
  await page.getByRole("tab", { name: /로그/ }).click();
  await expect(page.getByTestId("card-log")).toHaveCount(3);
});

test("비밀번호 카드 주소는 비밀번호 창 · 비공개 카드 주소는 찾을 수 없어요", async ({ page }) => {
  await page.goto(PW);
  await expect(page.getByTestId("card-locked")).toBeVisible();
  await page.getByRole("button", { name: "비밀번호 쓰기" }).click();
  await page.getByRole("textbox", { name: "글 비밀번호" }).fill("123456");
  await page.getByRole("button", { name: "열기" }).click();
  await expect(page.getByTestId("card-view")).toBeVisible();
  await page.goto(PRIVATE);
  await expect(page.getByText("글을 찾을 수 없어요")).toBeVisible();
});

test("바로 고치기(쓴 사람): 이름 고치면 저절로 저장 · 되돌리기 · 다른 버전 창에는 내 카드만 · 주인은 [편집] 없음", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(OPEN);
  await become(page, "주인");
  await expect(page.getByRole("heading", { name: "카드 누구나 보는 글" })).toBeVisible();
  await expect(page.getByTestId("card-edit")).toHaveCount(0); // 주인도 남의 카드는 못 고쳐요
  await become(page, "멤버");
  await page.getByTestId("card-edit").click();
  await expect(page.getByTestId("card-edit-bar")).toBeVisible();
  await sweep(page, mobile, "바로 고치기");
  const name = page.getByLabel("캐릭터 이름");
  await name.fill("고친 이름");
  await name.blur();
  await page.getByRole("button", { name: "완료" }).click();
  await expect(page.getByRole("heading", { name: "고친 이름" })).toBeVisible();
  // 되돌리기 — 이번 편집을 시작한 때(= 마지막 [완료])로(고침 2026-12-03)
  await page.getByTestId("card-edit").click();
  await page.getByLabel("캐릭터 이름").fill("또 고친 이름");
  await page.getByLabel("캐릭터 이름").blur();
  await page.getByTestId("card-edit-bar").getByRole("button", { name: "되돌리기" }).click();
  await page.getByTestId("card-revert").getByRole("button", { name: "되돌리기" }).click();
  await expect(page.getByLabel("캐릭터 이름")).toHaveValue("고친 이름"); // 처음 쓴 글이 아니라 마지막 [완료] 모습
  // 다른 버전 고르는 창 — 내 카드만
  if (mobile) await page.getByRole("button", { name: "다른 버전 펼치기" }).click();
  await page.getByRole("button", { name: "다른 버전 글 이어붙이기" }).click();
  const picker = page.getByTestId("version-picker");
  await expect(picker.getByText("밤송이 판타지 AU")).toBeVisible();
  await expect(picker.getByText("은행잎 캐릭터")).toHaveCount(0);
  await expect(picker.getByText("솔방울 캐릭터")).toHaveCount(0);
  await picker.getByRole("button", { name: "닫기" }).last().click();
  // 관계 더하기
  await page.getByRole("tab", { name: /관계/ }).click();
  await page.getByRole("button", { name: "+ 관계 더하기" }).click();
  await expect(page.getByTestId("card-rel")).toHaveCount(2);
  expect(errors).toEqual([]);
});

test("쓰기: 이름이 비면 빨간 글 · 소개에 표를 넣고 올리면 그 카드 보기로 · 목록에 생겨요", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await page.goto(LIST);
  await become(page, "멤버 2");
  await page.goto(`${LIST}/write`);
  await expect(page.getByTestId("card-writer")).toBeVisible();
  await sweep(page, mobile, "쓰기");
  await page.getByTestId("card-submit").click();
  await expect(page.getByText("캐릭터 이름을 써 주세요")).toBeVisible();
  await page.getByTestId("card-name").fill("새로 온 캐릭터");
  await page.getByLabel("소속 · 커뮤 이름").fill("새 학원");
  await page.getByRole("button", { name: "표 넣기" }).click();
  await expect(page.locator("[data-testid=write-block][data-kind=table]")).toHaveCount(1);
  // 유튜브가 아닌 브금 주소는 빨간 글
  await page.getByTestId("fold-card-fold-bgm").click();
  await page.getByLabel("유튜브 주소 · 영상이나 플리").fill("https://example.com/song");
  await expect(page.getByText("유튜브 주소를 써 주세요")).toBeVisible();
  await page.getByLabel("유튜브 주소 · 영상이나 플리").fill("");
  await page.getByTestId("card-submit").click();
  await expect(page.getByRole("heading", { name: "새로 온 캐릭터" })).toBeVisible();
  await page.goto(LIST);
  await expect(page.getByRole("link", { name: /새로 온 캐릭터/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test("목록 편집(주인): 옮기면 내가 정한 순서 · 남의 카드는 글자 칸이 없어요", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.goto(LIST);
  await become(page, "주인");
  await page.getByRole("button", { name: "편집", exact: true }).click();
  await expect(page.getByTestId("edit-bar")).toBeVisible();
  await sweep(page, mobile, "목록 편집");
  const second = page.getByTestId("card-cell").nth(1);
  const id = await second.getAttribute("data-id");
  await second.getByRole("button", { name: /앞으로 옮기기/ }).click();
  await expect(page).toHaveURL(/sort=manual/);
  await expect(page.getByTestId("card-cell").first()).toHaveAttribute("data-id", id!);
  // 솔방울(주인)의 카드에만 글자 칸
  await expect(page.getByLabel(/솔방울 캐릭터 · 이름 고치기/)).toBeVisible();
  await expect(page.getByLabel(/은행잎 캐릭터 · 이름 고치기/)).toHaveCount(0);
});

test("목록 편집(멤버 2): [태그 바꾸기]는 내 카드에만 · 남의 카드는 수만 알려요", async ({ page }) => {
  await page.goto(LIST);
  await become(page, "멤버 2");
  await page.getByRole("button", { name: "편집", exact: true }).click();
  await page.getByRole("checkbox", { name: "은행잎 캐릭터 선택" }).check();
  await page.getByTestId("edit-bar").getByRole("button", { name: /태그/ }).first().click(); // 태그 줄 [펼치기]와 헷갈리지 않게
  const sheet = page.getByTestId("card-tag-sheet");
  await sheet.getByRole("button", { name: "+ 새 태그" }).click();
  await sheet.getByLabel("새 태그 이름").fill("새태그");
  await sheet.getByRole("button", { name: "더하기" }).click();
  await sheet.getByRole("button", { name: "바꾸기" }).click();
  await expect(page.getByTestId("toast")).toContainText("1명의 태그를 바꿨어요 · #새태그");
  await expect(page.getByRole("button", { name: /#새태그/ })).toBeVisible();
});

test("되돌리기(고침 2026-12-03): 기준은 마지막 [완료] — 다시 [편집]하면 그때가 기준 · 소개 글 편집기도 되돌아가요 · 고친 게 없으면 흐림", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(OPEN);
  await become(page, "멤버");
  await page.getByTestId("card-edit").click();
  await expect(page.getByTestId("card-revert-button")).toBeDisabled();
  await page.getByLabel("캐릭터 이름").fill("잠깐 고친 이름");
  await page.getByLabel("캐릭터 이름").blur();
  const intro = page.getByTestId("card-profile").locator('[contenteditable="true"]').first();
  await intro.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("완전히 다른 소개");
  await page.getByLabel("캐릭터 이름").click(); // 소개 칸에서 나가면 저장
  await page.getByRole("button", { name: "완료" }).click();
  await expect(page.getByRole("heading", { name: "잠깐 고친 이름" })).toBeVisible();
  // 다시 [편집] — 지금 모습이 새 기준이라 고친 게 없으면 흐림
  await page.getByTestId("card-edit").click();
  await expect(page.getByTestId("card-revert-button")).toBeDisabled();
  await page.getByLabel("캐릭터 이름").fill("두 번째로 고친 이름");
  await page.getByLabel("캐릭터 이름").blur();
  await intro.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("또 다른 소개");
  await page.getByLabel("캐릭터 이름").click();
  await page.getByTestId("card-revert-button").click();
  await page.getByTestId("card-revert").getByRole("button", { name: "되돌리기" }).click();
  // 처음 쓴 글이 아니라 마지막 [완료] 모습으로
  await expect(page.getByLabel("캐릭터 이름")).toHaveValue("잠깐 고친 이름");
  await expect(intro).toContainText("완전히 다른 소개");
  await expect(page.getByTestId("card-revert-button")).toBeDisabled();
  await page.getByRole("button", { name: "완료" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "잠깐 고친 이름" })).toBeVisible();
  await expect(page.getByTestId("card-profile")).toContainText("완전히 다른 소개");
  expect(errors).toEqual([]);
});

test("목록 되돌리기: 그 자리에서 고친 이름이 편집 전으로 돌아가요 · 잠금 칸은 '비밀번호 글'만", async ({ page }) => {
  await page.goto(LIST);
  await expect(page.getByTestId("card-lock").first()).toHaveText(/^\s*비밀번호 글\s*$/);
  await become(page, "주인");
  await page.getByRole("button", { name: "편집", exact: true }).click();
  const name = page.getByLabel(/솔방울 캐릭터 · 이름 고치기/);
  await name.fill("목록에서 고친 이름");
  await name.blur();
  await expect(page.getByTestId("toast")).toContainText("고친 글자를 저장했어요");
  await page.getByTestId("edit-bar").getByRole("button", { name: "되돌리기" }).click();
  await page.getByTestId("card-revert").getByRole("button", { name: "되돌리기" }).click();
  await expect(page.getByLabel(/솔방울 캐릭터 · 이름 고치기/)).toHaveValue("솔방울 캐릭터");
  await page.getByRole("button", { name: "완료" }).click();
  await expect(page.getByRole("link", { name: /^솔방울 캐릭터/ })).toBeVisible();
  // [완료] 뒤 다시 [편집] — 고친 게 없으니 [되돌리기]는 흐림(기준 = 마지막 완료 · 고침 2026-12-03)
  await page.getByRole("button", { name: "편집", exact: true }).click();
  await expect(page.getByTestId("edit-bar").getByRole("button", { name: "되돌리기" })).toBeDisabled();
});

test("캐릭터 브금: 들어가면 바로 나오고 · ♪로 멈추기 / 틀기 · 나가면 멈춤(이 홈은 홈 브금 없음)", async ({ page }) => {
  await stubYouTube(page);
  await page.goto(OPEN);
  await become(page, "멤버");
  await page.getByTestId("card-edit").click();
  await page.getByRole("link", { name: "쓰기 화면" }).click();
  await expect(page.getByTestId("card-writer")).toBeVisible();
  const url = page.getByLabel("유튜브 주소 · 영상이나 플리");
  if (!(await url.isVisible())) await page.getByRole("button", { name: /캐릭터 브금/ }).first().click();
  await url.fill("https://youtu.be/stubvideo77");
  await expect(page.getByTestId("card-bgm")).toHaveCount(0); // 쓰기 미리보기에서는 안 틀어요
  await page.getByTestId("card-submit").click();
  const bgm = page.getByTestId("card-bgm");
  await expect(bgm).toHaveAttribute("data-source", "post");
  await expect(bgm).toHaveAttribute("data-status", "playing"); // 이미 눌렀으니(첫 누르기) 들어오자마자
  // 빈 플레이어를 만든 뒤 그 곡을 넣어요(F18 ① 8장)
  await expect.poll(() => page.evaluate(() => (window as unknown as { __yt: { calls: string[] } }).__yt.calls)).toContain("loadVideo:stubvideo77");
  await bgm.getByRole("button", { name: "캐릭터 브금 멈추기" }).click();
  await expect(bgm).toHaveAttribute("data-status", "paused");
  await bgm.getByRole("button", { name: "캐릭터 브금 틀기" }).click();
  await expect(bgm).toHaveAttribute("data-status", "playing");
  await page.getByRole("link", { name: "프로필 목록으로" }).click();
  await expect(page.getByTestId("card-list")).toBeVisible();
  await expect.poll(async () => (await ytLog(page)).calls.at(-1)).toBe("pause");
});

test("그림이 마우스를 피해요(PC) · 끄면 가만히", async ({ page }, info) => {
  test.skip(info.project.name !== "pc", "마우스가 있는 PC만");
  await page.goto(OPEN);
  const move = page.getByTestId("card-dodge");
  const box = (await page.getByTestId("card-stage").boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.9);
  // 마우스가 오른쪽 아래면 그림은 왼쪽 위로 조금(시안: 끝까지 가면 좌우 29px · 위아래 17px)
  await expect.poll(async () => move.evaluate((el) => parseInt(getComputedStyle(el).getPropertyValue("--dx"), 10))).toBeLessThan(-15);
  await expect.poll(async () => move.evaluate((el) => parseInt(getComputedStyle(el).getPropertyValue("--dy"), 10))).toBeLessThan(-5);
  await page.getByTestId("card-dodge-toggle").click();
  await expect(move).toHaveAttribute("style", /--dx: 0px/);
});

test("바로 고치기(확인 ⓐ ⓑ ⓓ): 무대 위 뒷배경 · 캐릭터 브금 칸 · 이 카드 동그라미 그림 · 브금 이름은 글씨만", async ({ page }, info) => {
  const errors = watchErrors(page);
  const mobile = info.project.name === "mobile";
  await stubYouTube(page);
  await page.goto(OPEN);
  await become(page, "멤버");
  await page.getByTestId("card-edit").click();
  const back = page.getByTestId("stage-back-edit");
  await expect(back).toBeVisible();
  if (mobile) {
    // 폰은 두 칸이 처음에 접혀 있어요 — 머리 단추로 펴요(2026-12-02)
    await expect(back).toHaveAttribute("data-open", "0");
    await expect(page.getByTestId("stage-bgm-edit")).toHaveAttribute("data-open", "0");
    await back.getByRole("button", { name: "배경" }).click();
    await page.getByTestId("stage-bgm-edit").getByRole("button", { name: "브금" }).click();
    await expect(back).toHaveAttribute("data-open", "1");
  }
  await expect(back.getByRole("slider")).toHaveCount(4); // 전신 흐리게: 흐리게 · 확대 · 좌우 · 위아래
  await back.getByRole("button", { name: "단색" }).click();
  await back.getByLabel("색 코드").fill("#336699");
  await back.getByLabel("색 코드").blur();
  await expect(page.getByTestId("card-backdrop")).toHaveCSS("background-color", "rgb(51, 102, 153)");
  // 캐릭터 브금 — 유튜브가 아니면 빨간 글 · 저장 안 함
  const bgm = page.getByTestId("stage-bgm-edit");
  await bgm.getByLabel("캐릭터 브금 보일 제목").fill("테마곡");
  await bgm.getByLabel("캐릭터 브금 보일 제목").blur();
  await bgm.getByLabel(/캐릭터 브금 유튜브 주소/).fill("https://example.com/x");
  await bgm.getByLabel(/캐릭터 브금 유튜브 주소/).blur();
  await expect(bgm.getByRole("alert")).toContainText("유튜브 주소를 써 주세요");
  await bgm.getByLabel(/캐릭터 브금 유튜브 주소/).fill("https://youtu.be/stubvideo77");
  await bgm.getByLabel(/캐릭터 브금 유튜브 주소/).blur();
  await expect(bgm.getByRole("alert")).toHaveCount(0);
  await sweep(page, mobile, "무대 위 칸");
  if (mobile) {
    await back.getByRole("button", { name: "배경", expanded: true }).click(); // 다시 접기
    await expect(back).toHaveAttribute("data-open", "0");
    await expect(back.getByRole("slider")).toHaveCount(0);
  }
  // 이 카드의 동그라미 그림 — 전신에서 자르기
  if (mobile && (await page.getByRole("button", { name: "다른 버전 펼치기" }).count())) await page.getByRole("button", { name: "다른 버전 펼치기" }).click();
  await page.getByTestId("version-face-pick").click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByRole("button", { name: "이 버전 전신에서 자르기" })).toBeVisible();
  await dlg.getByRole("button", { name: "넣기", exact: true }).click();
  await page.getByRole("button", { name: "완료" }).click();
  await page.reload();
  await expect(page.getByTestId("card-backdrop")).toHaveCSS("background-color", "rgb(51, 102, 153)");
  const bar = page.getByTestId("card-bgm");
  await expect(bar).toContainText("테마곡");
  // 브금 이름은 둘레 네모 없이 글씨만
  await expect(bar.locator("span").first()).toHaveCSS("border-top-width", "0px");
  await expect(bar.locator("span").first()).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  expect(errors).toEqual([]);
});

test("목록 편집(확인 ⓒ): 내 카드만 [그림 넣기 · 자르기] → 목록 그림 바뀜 · [되돌리기]로 처음", async ({ page }) => {
  await page.goto(LIST);
  await become(page, "주인");
  await page.getByRole("button", { name: "편집", exact: true }).click();
  await expect(page.getByRole("button", { name: "은행잎 캐릭터 · 목록 그림 넣기 · 자르기" })).toHaveCount(0);
  await page.getByRole("button", { name: "솔방울 캐릭터 · 목록 그림 넣기 · 자르기" }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByRole("button", { name: "게시글 전신에서 자르기" })).toBeVisible();
  await dlg.getByRole("button", { name: "넣기", exact: true }).click();
  await expect(page.getByTestId("toast")).toContainText("목록 그림을 바꿨어요");
  await page.getByTestId("edit-bar").getByRole("button", { name: "되돌리기" }).click();
  await page.getByTestId("card-revert").getByRole("button", { name: "되돌리기" }).click();
  await expect(page.getByTestId("toast")).toContainText("편집 전으로 되돌렸어요");
});
