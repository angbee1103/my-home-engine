import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { woffToSfnt } from "@/lib/book/woff";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";
import { solidPng } from "./png";

/**
 * F15 — 리플레이북 PDF 내보내기(시안 9-7 · 9-8 · D4 4-7): 누가 들어오나(쓴 사람만) · 번호 탭 넷 · 미리보기 · 점검표 · 고쳐 줘 ·
 * PDF를 이 기기 안에서 만들기(내지 · 펼침 표지 · 샘플 · 오류 창) · 설정 묶음(나만) · 표지 사진 · 내 글꼴 · 나갈 때 묻기.
 */

const LIST = "/b/b-session";
const FOG = "p-session-1"; // 밤송이 · 전체 공개 · 로그 있음
const STATION = "p-session-2"; // 은행잎 · 로그 있음
const DRAWER = "p-session-3"; // 밤송이 · 전체 공개 · 로그 없음
const bookOf = (id: string) => `${LIST}/${encodeURIComponent(id)}/log/book`;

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

async function open(page: Page, who = "멤버", id = FOG) {
  await page.goto("/");
  await become(page, who);
  await page.goto(bookOf(id));
}

const tab = (page: Page, n: number) => page.getByRole("button", { name: new RegExp(`^${n} · `) }).click();

/** 만든 PDF의 앞 바이트(이 기기 안의 blob: 주소) */
async function pdfHead(page: Page, i = 0): Promise<{ head: string; size: number; name: string }> {
  const a = page.getByTestId("book-dl").nth(i);
  const name = (await a.getAttribute("download")) ?? "";
  const r = await a.evaluate(async (el: HTMLAnchorElement) => {
    const b = new Uint8Array(await (await fetch(el.href)).arrayBuffer());
    return { head: String.fromCharCode(...b.subarray(0, 5)), size: b.length };
  });
  return { ...r, name };
}

test("누가: 손님 · 다른 멤버 · 주인은 없는 글 · 쓴 사람만 들어와요 · 로그 없는 세션은 [로그 가져오기]", async ({ page }) => {
  await page.goto(bookOf(FOG));
  await expect(page.getByText("글을 찾을 수 없어요")).toBeVisible();
  for (const who of ["멤버 2", "주인"]) {
    await page.goto("/");
    await become(page, who);
    await page.goto(bookOf(FOG));
    await expect(page.getByText("글을 찾을 수 없어요"), who).toBeVisible();
    await expect(page.getByTestId("book-page-root")).toHaveCount(0);
  }
  await open(page, "멤버", DRAWER);
  await expect(page.getByTestId("book-empty")).toBeVisible();
  await expect(page.getByRole("link", { name: "로그 가져오기" })).toBeVisible();
});

test("쓴 사람: 탭 넷 · 미리보기 · 쪽 넘기기 · 바로 가기 · 점검표 · 고쳐 줘 · 글자 크기를 키우면 줄이 다시 나뉘어요", async ({ page }, t) => {
  const errors = watchErrors(page);
  const mobile = t.project.name === "mobile";
  await open(page);
  await expect(page.getByRole("heading", { level: 1, name: /리플레이북 PDF 내보내기/ })).toBeVisible();
  const label = page.getByTestId("book-page-label");
  await expect(label).toHaveText(/^5 \/ 10쪽$/);
  await expect(page.getByTestId("book-page").locator("text").first()).toBeAttached();
  await page.getByRole("button", { name: "다음 쪽" }).click();
  await expect(label).toHaveText(/^6 \/ 10쪽$/);
  await page.getByRole("button", { name: "목차", exact: true }).click();
  await expect(label).toHaveText(/^3 \/ 10쪽$/);
  await expect(page.getByTestId("book-page").getByText("목 차")).toBeAttached();
  await expect(page.getByTestId("book-check-head")).toContainText("점검표");
  await sweep(page, mobile, "1 판형 · 여백");

  // 안쪽 여백을 줄이면 오류 → [안쪽 13mm로]
  for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "안쪽 (제본쪽) 줄이기" }).click();
  await expect(page.getByTestId("book-check-head")).toHaveText(/오류 1/);
  await page.getByRole("button", { name: "안쪽 13mm로" }).click();
  await expect(page.getByTestId("book-check-head")).not.toHaveText(/오류/);

  // 2 글 · 색 — 글자를 키우면 줄이 더 나뉘어요(같은 쪽의 글줄이 늘어요)
  await tab(page, 2);
  await page.getByRole("button", { name: "1장", exact: true }).click();
  const lines = () => page.getByTestId("book-page").locator("text").count();
  const before = await lines();
  for (let i = 0; i < 9; i++) await page.getByRole("button", { name: "글자 크기 늘리기" }).click();
  await expect(page.getByRole("button", { name: "글자 크기 늘리기" })).toBeDisabled();
  await expect.poll(lines).not.toBe(before);
  await expect(page.getByRole("button", { name: "소설형" })).toBeVisible();
  // 다른 종류 줄 사이(숫자 · 요청 2026-12-04) · 정렬
  await page.getByRole("button", { name: "다른 종류 줄 사이 늘리기" }).click();
  await expect(page.getByText("2.9", { exact: true })).toBeVisible();
  // 같은 종류 줄 사이(2026-12-08) — 처음 2.2 · 늘리면 같은 쪽의 글줄 자리가 바뀌어요
  await expect(page.getByText("2.2", { exact: true })).toBeVisible();
  const ys = () => page.getByTestId("book-page").locator("text").evaluateAll((els) => els.map((e) => e.getAttribute("y")).join(","));
  const ys0 = await ys();
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "같은 종류 줄 사이 늘리기" }).click();
  await expect(page.getByText("2.7", { exact: true })).toBeVisible();
  await expect.poll(ys).not.toBe(ys0);
  await page.getByRole("button", { name: "가운데", exact: true }).click();
  await expect(page.getByRole("button", { name: "가운데", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.getByTestId("book-page").locator('text[text-anchor="middle"]').count()).toBeGreaterThan(3);
  await sweep(page, mobile, "2 글 · 색");

  // 3 장 · 표지 — 표지 보기로 바뀌고 펼침 표지가 그려져요
  await tab(page, 3);
  await expect(page.getByTestId("book-cover")).toBeVisible();
  await page.getByRole("textbox", { name: "제목" }).fill("시험 책 제목");
  await expect(page.getByTestId("book-cover").getByText("시험 책 제목").first()).toBeAttached();
  // 목차 모양(세계형 책처럼) — 고르면 미리보기가 목차 쪽으로
  await page.getByRole("button", { name: "아카이브", exact: true }).click();
  await expect(label).toHaveText(/^3 \/ \d+쪽$/);
  await expect(page.getByTestId("book-page").getByText("01", { exact: true })).toBeAttached();
  await page.getByRole("button", { name: "미니멀", exact: true }).click();
  await expect(page.getByTestId("book-page").getByText("A", { exact: true })).toBeAttached();
  await sweep(page, mobile, "3 장 · 표지");
  await tab(page, 4);
  await sweep(page, mobile, "4 내보내기");
  expect(errors).toEqual([]);
});

test("PDF 내보내기: 내지 + 펼침 표지 두 파일(진짜 PDF) · 샘플 · 오류가 있으면 먼저 묻기", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await open(page);
  await expect(page.getByTestId("book-total")).toHaveText(/\d+쪽/);
  await page.getByRole("button", { name: "PDF 내보내기" }).click();
  const done = page.getByTestId("book-done");
  await expect(done).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("book-dl")).toHaveCount(2);
  const a = await pdfHead(page, 0);
  expect(a.name).toMatch(/_내지\.pdf$/);
  expect(a.head).toBe("%PDF-");
  expect(a.size).toBeGreaterThan(5000);
  const b = await pdfHead(page, 1);
  expect(b.name).toMatch(/_표지\.pdf$/);
  expect(b.head).toBe("%PDF-");
  await expect(done.getByRole("button", { name: "모두 내려받기 (zip)" })).toBeVisible();
  await done.getByRole("button", { name: "닫기" }).click();

  // 샘플(앞 10쪽 — 파일 하나)
  await page.getByRole("button", { name: "앞 10쪽 샘플" }).last().click();
  await expect(page.getByTestId("book-done")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("book-dl")).toHaveCount(1);
  expect((await pdfHead(page)).name).toMatch(/_샘플10쪽\.pdf$/);
  await page.getByTestId("book-done").getByRole("button", { name: "닫기" }).click();

  // 오류가 있으면 "먼저 확인해 주세요" → [돌아가서 고치기]
  for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "안쪽 (제본쪽) 줄이기" }).click();
  await page.getByRole("button", { name: "PDF 내보내기" }).click();
  const err = page.getByTestId("book-err");
  await expect(err).toBeVisible();
  await expect(err).toContainText("안쪽 여백이 좁아요");
  await err.getByRole("button", { name: "돌아가서 고치기" }).click();
  await expect(err).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("설정 묶음: 저장 · 불러오기 · 지우기(되돌리기) — 나만 보여요", async ({ page }) => {
  await open(page);
  await tab(page, 1);
  await page.getByRole("button", { name: "B6", exact: true }).click();
  await tab(page, 4);
  await page.getByRole("textbox", { name: "설정 묶음 이름" }).fill("내 B6");
  await page.getByRole("button", { name: "지금 설정 저장" }).click();
  await expect(page.getByTestId("book-presets").getByText("내 B6")).toBeVisible();
  await tab(page, 1);
  await page.getByRole("button", { name: "A5", exact: true }).click();
  await expect(page.getByText("지금 148 × 210mm")).toBeVisible();
  await tab(page, 4);
  await page.getByRole("button", { name: "불러오기" }).click();
  await tab(page, 1);
  await expect(page.getByText("지금 128 × 182mm")).toBeVisible();
  // 다른 멤버(은행잎 · 자기 세션)에게는 내 묶음이 안 보여요
  await open(page, "멤버 2", STATION);
  await tab(page, 4);
  await expect(page.getByText("아직 저장한 설정 묶음이 없어요.")).toBeVisible();
  // 지우기 — 묻기 → 알림 + [되돌리기]
  await open(page);
  await tab(page, 4);
  await page.getByRole("button", { name: "내 B6 지우기" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "지우기" }).click();
  await expect(page.getByTestId("book-presets")).toHaveCount(0);
  await page.getByTestId("toast").getByRole("button", { name: "되돌리기" }).click();
  await expect(page.getByTestId("book-presets").getByText("내 B6")).toBeVisible();
});

test("표지 사진(이 기기에서) · dpi 점검 · 내 글꼴 올리기 · 바꾼 게 있으면 나갈 때 물어요", async ({ page }) => {
  await open(page);
  await tab(page, 3);
  await page.getByLabel("사진 올리기").setInputFiles({ name: "작은.png", mimeType: "image/png", buffer: solidPng(300, 400) });
  await expect(page.getByText("작은.png · 300×400px")).toBeVisible();
  await expect(page.getByTestId("book-cover").locator("image")).toHaveCount(1);
  await expect(page.getByTestId("book-checks")).toContainText("앞표지 사진이 작아서 인쇄하면 흐려요");
  // 사진이 아닌 파일은 안 받아요
  await page.getByLabel("사진 올리기").setInputFiles({ name: "가짜.png", mimeType: "image/png", buffer: Buffer.from("not an image") });
  await expect(page.getByText("사진으로 읽을 수 없는 파일이에요")).toBeVisible();
  // 내 글꼴(진짜 글꼴 파일 — 저장소의 OFL 글꼴을 풀어 씀)
  const ttf = Buffer.from(await woffToSfnt(new Uint8Array(readFileSync("node_modules/@fontsource/gowun-dodum/files/gowun-dodum-118-400-normal.woff"))));
  await tab(page, 2);
  await page.getByLabel("내 글꼴 올리기").setInputFiles({ name: "내글꼴.ttf", mimeType: "font/ttf", buffer: ttf });
  await expect(page.getByRole("button", { name: /내글꼴/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("book-checks")).toContainText("내가 올린 글꼴의 인쇄 라이선스를 확인해 주세요");
  await page.getByLabel("내 글꼴 올리기").setInputFiles({ name: "가짜.ttf", mimeType: "font/ttf", buffer: Buffer.from("<script>") });
  await expect(page.getByText("글꼴 파일로 읽을 수 없어요").first()).toBeVisible();
  // 나갈 때 묻기
  await page.getByRole("button", { name: "← 로그 보기" }).click();
  const ask = page.getByRole("dialog", { name: "만들던 책 설정을 두고 나갈까요?" });
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "나가기" }).click();
  await expect(page).toHaveURL(/\/log$/);
});

test("폰: 미리보기가 위에 붙어 있고 [▴ 접기]로 숨겨요", async ({ page }, t) => {
  test.skip(t.project.name !== "mobile", "폰만");
  await open(page);
  const stage = page.getByTestId("book-stage");
  await expect(stage).toHaveAttribute("data-stick", "true");
  await page.getByRole("button", { name: "▴ 접기" }).click();
  await expect(page.getByTestId("book-page")).toHaveCount(0);
  await page.getByRole("button", { name: "▾ 미리보기 펴기" }).click();
  await expect(page.getByTestId("book-page")).toBeVisible();
});
