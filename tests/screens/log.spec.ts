import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";

/**
 * F14 — TRPG 백업 로그 보기 · 가져오기 · 편집(시안 9-3 ~ 9-6 · D4 4-7 · D8 7-5).
 * 파일은 지어낸 시험 파일(tests/screens/fixtures/log-*.html — 실제 로그 아님) · 파일 속 스크립트가 돌면 window.__pwned가 생겨요.
 */

const LIST = "/b/b-session";
const FOG = "p-session-1"; // 밤송이 · 전체 공개 · 로그 있음 · 얼굴 그림
const DRAWER = "p-session-3"; // 밤송이 · 전체 공개 · 로그 없음
const logOf = (id: string) => `${LIST}/${encodeURIComponent(id)}/log`;
const importOf = (id: string) => `${logOf(id)}/import`;
const FIX = (name: string) => path.join(__dirname, "fixtures", name);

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

const pwned = (page: Page) => page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned ?? null);
const next = (page: Page) => page.getByRole("button", { name: "다음 →" }).click();

test("로그 보기 · 손님: 머리 · 장 · 잡담 접기 · 주사위 카드 · 찾기 · 등장인물 · 보기 설정 없음 · 맨 위 / 맨 아래 · [로그 편집] 없음", async ({ page }, t) => {
  const errors = watchErrors(page);
  const mobile = t.project.name === "mobile";
  await page.goto(logOf(FOG));
  const v = page.getByTestId("log-view");
  await expect(v.getByRole("heading", { level: 1, name: "안개 낀 부두" })).toBeVisible();
  await expect(v.getByText("CoC 7th")).toBeVisible();
  await expect(v.getByText("PLAY TIME").first()).toBeVisible();
  await expect(v.getByText("5시간 32분").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "로그 편집" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /리플레이북/ })).toHaveCount(0);
  await expect(v.getByText("CHAPTER 01")).toBeVisible();
  // 보기 설정은 보는 사람에게 없어요(쓴 사람이 가져올 때 정함 — 고침 2026-12-04)
  await expect(page.getByRole("button", { name: "소설형" })).toHaveCount(0);
  await expect(page.getByText("보기 설정")).toHaveCount(0);
  // 잡담 접기 → 펼치기
  const fold = v.getByRole("button", { name: "잡담 3줄 펼치기" }).first();
  await fold.click();
  await expect(v.getByRole("button", { name: "잡담 접기" }).first()).toHaveAttribute("aria-expanded", "true");
  // 주사위 카드(대성공 · 어려운 성공)
  await expect(v.locator("[data-grade='crit']").first()).toBeVisible();
  await expect(v.getByText("기준 60").first()).toBeVisible();
  await sweep(page, mobile, "로그 보기");
  // 찾기 · 목차 · 등장인물 — PC는 옆 칸(접고 펼침) · 폰은 아래 창
  if (mobile) await page.getByRole("button", { name: "목차 · 찾기" }).click();
  const cast = page.getByTestId("log-cast");
  await expect(cast.getByText("등대지기")).toBeVisible();
  await expect(cast.getByText("KP", { exact: true }).first()).toBeVisible();
  await expect(v.locator("header").getByText("등대지기")).toHaveCount(0); // 머리에서 옆 칸으로 옮김
  await page.getByRole("searchbox", { name: "로그에서 찾기" }).fill("발소리");
  await expect(page.getByText(/찾은 곳 \d+군데/)).toBeVisible();
  await page.getByRole("button", { name: "다음 ▾" }).click();
  await expect(v.locator("[data-hit]").first()).toBeInViewport();
  if (!mobile) {
    await page.getByRole("button", { name: "옆 칸 접기" }).click();
    await expect(page.getByTestId("log-side")).toHaveCount(0);
    await page.getByRole("button", { name: "옆 칸 펼치기" }).click();
    await expect(page.getByTestId("log-side")).toBeVisible();
  }
  // 맨 아래로 · 맨 위로
  await page.getByRole("button", { name: "맨 아래로" }).click();
  await expect.poll(() => page.evaluate(() => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4)).toBe(true);
  await page.getByRole("button", { name: "맨 위로" }).click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.getByText("CANARY-")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("못 읽는 세션 · 남의 세션: 손님은 비공개 세션 로그가 \"없는 글\" · 주인도 남의 세션은 가져오기 주소가 \"없는 글\" · 쓴 사람은 [로그 편집]", async ({ page }) => {
  await page.goto(logOf("p-세션-private"));
  await expect(page.getByText("글을 찾을 수 없어요")).toBeVisible();
  await expect(page.getByText("CANARY-")).toHaveCount(0);
  await page.goto("/");
  await become(page, "주인");
  await page.goto(importOf(FOG));
  await expect(page.getByText("글을 찾을 수 없어요")).toBeVisible();
  await page.goto(logOf(FOG));
  await expect(page.getByTestId("log-view")).toBeVisible();
  await expect(page.getByRole("link", { name: "로그 편집" })).toHaveCount(0);
  await become(page, "멤버");
  await page.goto(logOf(FOG));
  await expect(page.getByRole("link", { name: "로그 편집" })).toBeVisible();
  await page.goto(`${logOf(FOG)}/book`);
  await expect(page.getByRole("heading", { name: /리플레이북 PDF 내보내기/ })).toBeVisible();
});

test("가져오기(코코포리아): 파일 → 탭 · 줄 정리 → 캐릭터(파일 안의 얼굴) → 장 · 줄 고치기 → 끝내면 로그 보기 · 파일 속 코드는 안 돎", async ({ page }, t) => {
  const errors = watchErrors(page);
  const mobile = t.project.name === "mobile";
  await page.goto("/");
  await become(page, "멤버");
  await page.goto(importOf(DRAWER));
  const imp = page.getByTestId("log-import");
  await expect(imp.getByRole("heading", { level: 1 })).toContainText("로그 가져오기");
  await expect(page.getByRole("button", { name: "다음 →" })).toBeDisabled();
  await page.locator("input[type=file]").setInputFiles(FIX("log-ccfolia.html"));
  await expect(imp.getByText("log-ccfolia.html")).toBeVisible();
  await expect(imp.getByText(/코코포리아 형식으로 읽었어요 · 얼굴 그림 2개를 찾았어요/)).toBeVisible();
  expect(await pwned(page)).toBeNull();
  // 본문 7 · 잡담 1 · 뺀 줄 3(정보 탭 · 오류 굴림 · "." 줄)
  await expect(page.getByTestId("sum-total")).toHaveText("8줄");
  await expect(page.getByTestId("sum-play")).toHaveText("18분");
  await sweep(page, mobile, "1단계");
  await next(page);
  await expect(imp.getByText("[정보]")).toBeVisible();
  await imp.getByRole("group", { name: "[잡담]" }).getByRole("button", { name: "빼기" }).click();
  await expect(page.getByTestId("sum-total")).toHaveText("7줄");
  await imp.getByRole("group", { name: "[잡담]" }).getByRole("button", { name: "잡담" }).click();
  await sweep(page, mobile, "2단계");
  await next(page);
  const rows = imp.getByTestId("cast-row");
  await expect(rows).toHaveCount(4);
  await expect(imp.getByText(/이름색이 로그에서 회색이거나/)).toBeVisible();
  await expect(rows.filter({ hasText: "유하" }).getByRole("button", { name: /얼굴 바꾸기/ })).toBeVisible();
  // [다음 로그에도 기억] = 기억돼 있는가 — 처음 보는 캐릭터는 꺼짐 · 처음 모습에서 기억해 둔 KP만 켜짐(2026-12-15)
  for (const [name, on] of [["유하", "false"], ["하진", "false"], ["별사슴", "false"], ["KP", "true"]] as const)
    await expect(rows.filter({ has: page.locator("b", { hasText: name }) }).getByRole("button", { name: "다음 로그에도 기억" })).toHaveAttribute("aria-pressed", on);
  await rows.filter({ hasText: "하진" }).getByRole("button", { name: "NPC" }).click();
  await expect(rows.filter({ hasText: "하진" }).getByRole("button", { name: "NPC" })).toHaveAttribute("aria-pressed", "true");
  await sweep(page, mobile, "3단계");
  await next(page);
  // 90분 넘게 비는 곳 → 새 장 · [되돌리기] · 줄 지우기 · 되살리기 · 고치기
  const undo = page.getByRole("button", { name: /되돌리기 · 바로 앞으로/ });
  await expect(undo).toBeDisabled();
  await page.getByRole("button", { name: "90분 넘게 비면 새 장으로 나누기" }).click();
  await expect(imp.getByRole("textbox", { name: "장 제목" }).first()).toHaveValue("다음 날");
  await undo.click();
  await expect(imp.getByRole("textbox", { name: "장 제목" })).toHaveCount(0);
  await expect(undo).toBeDisabled();
  await page.getByRole("button", { name: "90분 넘게 비면 새 장으로 나누기" }).click();
  const first = imp.getByTestId("log-line").first();
  await first.getByRole("button", { name: /번 줄 고르기/ }).click();
  await first.getByRole("button", { name: "장 시작" }).click();
  // 장 제목을 한 글자씩 쳐도 되돌리기는 한 걸음
  const title = imp.getByRole("textbox", { name: "장 제목" }).first();
  await title.fill("");
  await title.pressSequentially("도착점");
  await title.blur();
  await undo.click();
  await expect(title).toHaveValue("새 장");
  await title.fill("도착");
  const second = imp.getByTestId("log-line").nth(1);
  await second.getByRole("button", { name: /번 줄 고르기/ }).click();
  await second.getByRole("button", { name: "지우기" }).click();
  await expect(second.getByRole("button", { name: "되살리기" })).toBeVisible();
  await expect(page.getByTestId("sum-total")).toHaveText("7줄");
  await second.getByRole("button", { name: "되살리기" }).click();
  await expect(page.getByTestId("sum-total")).toHaveText("8줄");
  await second.getByRole("button", { name: "고치기" }).click();
  await second.getByRole("textbox", { name: "줄 고치기" }).fill("고친 시험 줄");
  await second.getByRole("button", { name: "고침 끝" }).click();
  // 〈처음 보일 모습〉 — 요약 맨 위 · 창에서 보기 · 글 모양 · 미리보기 · 다음 로그에도 기억
  await expect(page.getByTestId("look-line")).toHaveText("대본형 · 잡담 접기 · 미니멀 · 테마 색 · 글 모양 기본");
  if (!mobile) {
    // PC: 요약 칸을 따로 굴리지 않아도 보여요(맨 위)
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByTestId("look-line")).toBeInViewport();
  }
  await sweep(page, mobile, "4단계");
  await page.getByRole("button", { name: "보기 · 글 모양 바꾸기" }).click();
  const dlg = page.getByTestId("look-dialog");
  await dlg.getByRole("group", { name: "보기" }).getByRole("button", { name: "소설형" }).click();
  await dlg.getByRole("group", { name: "글꼴" }).getByRole("button", { name: "고딕", exact: true }).click();
  await dlg.getByRole("group", { name: "글자 크기" }).getByRole("button", { name: "18", exact: true }).click();
  // 다른 종류 줄 사이 = 숫자(요청 2026-12-04) — 기본 3.0에서 한 걸음씩 · 정렬
  const gap = dlg.getByRole("group", { name: "다른 종류 줄 사이" });
  for (let i = 0; i < 4; i++) await gap.getByRole("button", { name: "다른 종류 줄 사이 늘리기" }).click();
  await expect(gap.getByText("3.6")).toBeVisible();
  await dlg.getByRole("group", { name: "정렬" }).getByRole("button", { name: "가운데", exact: true }).click();
  await expect(dlg.getByTestId("look-preview").locator("[class*=nv]").first()).toBeVisible();
  await dlg.getByRole("button", { name: "이 게시판의 다음 로그에도 이 글 모양 쓰기" }).click();
  await sweep(page, mobile, "처음 보일 모습 창");
  await dlg.getByRole("button", { name: "다 정했어요" }).click();
  await expect(page.getByTestId("look-line")).toHaveText("소설형 · 잡담 접기 · 미니멀 · 테마 색 · 고딕 · 18px · 다른 종류 줄 사이 3.6 · 가운데");
  await page.getByRole("button", { name: "가져오기 끝내기" }).click();
  await expect(page).toHaveURL(new RegExp(`${encodeURIComponent(DRAWER)}/log$`));
  await expect(page.getByText("로그를 가져왔어요")).toBeVisible();
  const v = page.getByTestId("log-view");
  await expect(v.getByText("고친 시험 줄")).toBeVisible();
  await expect(v.getByText("도착").first()).toBeVisible();
  await expect(v.getByText("다음 날").first()).toBeVisible();
  await expect(v.getByText("SAN 80 → 79")).toBeVisible();
  await expect(v.getByText("18분").first()).toBeVisible(); // 날짜별 플레이 시간을 채움
  await expect(page.getByText("코코포리아 · HTML 로그 출력")).toBeVisible();
  // 고른 글 모양 그대로(폰은 조금 작게)
  const size = await v.getByText("고친 시험 줄").evaluate((el) => getComputedStyle(el.closest("[class*=say], [class*=narr]") ?? el).fontSize);
  expect(size).toBe(mobile ? "16px" : "18px");
  const align = await v.getByText("고친 시험 줄").evaluate((el) => getComputedStyle(el.closest("[class*=say], [class*=narr]") ?? el).textAlign);
  expect(align).toBe("center");
  // 다음 가져오기는 기억한 글 모양으로 시작해요
  await page.goto(importOf(DRAWER));
  await page.getByRole("button", { name: "처음부터 다시 가져오기" }).click();
  await page.locator("input[type=file]").setInputFiles(FIX("log-ccfolia.html"));
  for (let i = 0; i < 3; i++) await next(page);
  await expect(page.getByText("기억해 둔 글 모양으로 시작했어요.")).toBeVisible();
  await expect(page.getByTestId("look-line")).toHaveText("대본형 · 잡담 접기 · 미니멀 · 테마 색 · 고딕 · 18px · 다른 종류 줄 사이 3.6 · 가운데");
  expect(await pwned(page)).toBeNull();
  expect(errors).toEqual([]);
});

test("가져오기(Roll20 + 코코포리아 둘 합치기 · 붙여넣기 · 로그 아닌 파일)", async ({ page }) => {
  await page.goto("/");
  await become(page, "멤버");
  await page.goto(importOf(DRAWER));
  const imp = page.getByTestId("log-import");
  // 코코포리아 둘: 겹치는 줄은 빼고 합침
  await page.locator("input[type=file]").setInputFiles([FIX("log-ccfolia.html"), FIX("log-ccfolia-main.html")]);
  await expect(imp.getByText(/겹치는 \d+줄은 빼고 합쳤어요/)).toBeVisible();
  await expect(page.getByTestId("sum-total")).toHaveText("9줄");
  // 로그가 아닌 파일
  await page.locator("input[type=file]").setInputFiles(FIX("not-a-log.html"));
  await expect(imp.getByRole("alert")).toContainText("로그로 읽을 수 있는 줄이 없어요");
  // Roll20 — 다른 출처를 고르면 처음부터
  await imp.getByRole("button", { name: /^Roll20/ }).click();
  await expect(page.getByTestId("sum-total")).toHaveText("아직 없어요");
  await page.locator("input[type=file]").setInputFiles(FIX("log-roll20.html"));
  await expect(imp.getByText(/Roll20 형식으로 읽었어요/)).toBeVisible();
  expect(await pwned(page)).toBeNull();
  await next(page);
  await expect(imp.getByText("나레이션", { exact: true }).first()).toBeVisible();
  await expect(imp.getByRole("button", { name: /연속 발화는 앞 줄의/ })).toBeVisible();
  await next(page);
  const rows = imp.getByTestId("cast-row");
  await rows.filter({ hasText: "별사슴" }).getByRole("button", { name: "잡담" }).click();
  await next(page);
  await page.getByRole("button", { name: "가져오기 끝내기" }).click();
  const v = page.getByTestId("log-view");
  await expect(v.getByText("출발하자.")).toBeVisible();
  await expect(v.getByText("(가방을 멘다)")).toBeVisible();
  await expect(v.getByText("END")).toBeVisible();
  await expect(v.getByRole("button", { name: "잡담 1줄 펼치기" })).toBeVisible();
  // 붙여넣기로 다시
  await page.goto(importOf(DRAWER));
  await page.getByRole("button", { name: "처음부터 다시 가져오기" }).click();
  await imp.getByRole("button", { name: /^복사해서 붙여넣기/ }).click();
  await imp.getByRole("textbox", { name: "로그 붙여넣기" }).fill("[메인] KP : 붙여넣은 첫 줄\n[메인] 선우 : 안녕\n[잡담] 별사슴 : ㅋㅋ");
  await expect(imp.getByText("붙여넣은 글에는 시각이 없어요")).toBeVisible();
  await expect(page.getByTestId("sum-total")).toHaveText("3줄");
});

test("로그 편집: 3단계부터 · 역할 바꾸기 · 줄 고치기 · 저장하면 로그 보기 / 나갈 때 묻기", async ({ page }) => {
  await page.goto("/");
  await become(page, "멤버");
  await page.goto(logOf(FOG));
  await page.getByRole("link", { name: "로그 편집" }).first().click();
  const imp = page.getByTestId("log-import");
  await expect(imp.getByRole("heading", { level: 1 })).toContainText("로그 편집");
  await expect(imp.getByRole("button", { name: "3단계 · 캐릭터 연결" })).toHaveAttribute("aria-current", "step");
  await expect(imp.getByRole("button", { name: "1단계 · 파일 올리기" })).toHaveAttribute("aria-disabled", "true");
  await imp.getByTestId("cast-row").filter({ hasText: "등대지기" }).getByRole("button", { name: "NPC" }).click();
  await next(page);
  const line = imp.getByTestId("log-line").nth(2);
  await line.getByRole("button", { name: /번 줄 고르기/ }).click();
  await line.getByRole("button", { name: "고치기" }).click();
  await line.getByRole("textbox", { name: "줄 고치기" }).fill("고친 부두 줄");
  await line.getByRole("button", { name: "고침 끝" }).click();
  // 나가려 하면 한 번 물어요
  await page.getByRole("button", { name: "취소" }).click();
  await expect(page.getByRole("dialog", { name: "가져오던 로그를 두고 나갈까요?" })).toBeVisible();
  await page.getByRole("button", { name: "계속 가져오기" }).click();
  await page.getByRole("button", { name: "편집 내용 저장" }).click();
  await expect(page.getByText("로그를 편집했어요")).toBeVisible();
  const v = page.getByTestId("log-view");
  await expect(v.getByText("고친 부두 줄")).toBeVisible();
  await expect(v.getByText("NPC").first()).toBeVisible();
});

/** 3단계까지(파일 하나 · 새로 가져오기) */
async function toCast(page: Page, file: string) {
  const again = page.getByRole("button", { name: "처음부터 다시 가져오기" });
  await expect(page.getByTestId("log-import")).toBeVisible();
  if (await again.isVisible()) await again.click();
  await page.locator("input[type=file]").first().setInputFiles(FIX(file));
  await next(page);
  await next(page);
}

test("기억한 얼굴(2026-12-15): 켜면 다음 로그에 · 끄면 바로 파일 얼굴로 돌아가고 끝내면 잊어요 · [파일 얼굴로] · [HTML 파일에서 얼굴 가져오기]", async ({ page }, t) => {
  const errors = watchErrors(page);
  const mobile = t.project.name === "mobile";
  await page.goto("/");
  await become(page, "멤버");
  const row = (name: string) => page.getByTestId("cast-row").filter({ has: page.locator("b", { hasText: name }) });
  const rem = (name: string) => row(name).getByRole("button", { name: "다음 로그에도 기억" });
  // 파일 안의 얼굴 = <img>(data:) · 올린(기억해 둔) 얼굴 = 배경 그림
  const fileFace = (name: string) => row(name).locator('img[src^="data:image/"]');
  const savedFace = (name: string) => row(name).locator('[style*="background-image"]');
  const finish = async () => {
    await next(page);
    await page.getByRole("button", { name: "가져오기 끝내기" }).click();
    await expect(page.getByTestId("log-view")).toBeVisible();
  };
  await page.goto(importOf(DRAWER));
  await toCast(page, "log-ccfolia.html");
  await expect(fileFace("유하")).toHaveCount(1);
  await rem("유하").click();
  await finish();

  // 다음 로그: 유하만 켜져 있고 기억한 얼굴 · [파일 얼굴로] 한 명 → 다시 파일 그림
  await page.goto(importOf(DRAWER));
  await toCast(page, "log-ccfolia.html");
  await expect(rem("유하")).toHaveAttribute("aria-pressed", "true");
  await expect(rem("하진")).toHaveAttribute("aria-pressed", "false");
  await expect(savedFace("유하")).toHaveCount(1);
  await expect(fileFace("유하")).toHaveCount(0);
  await sweep(page, mobile, "3단계 · 기억한 캐릭터");
  await page.getByRole("button", { name: "파일 얼굴로 · 유하" }).click();
  await expect(fileFace("유하")).toHaveCount(1);
  // 한 번에: 파일에 얼굴이 든 두 명 · 되돌리기
  await page.getByRole("button", { name: "HTML 파일에서 얼굴 가져오기" }).click();
  await expect(page.getByTestId("toast")).toContainText("2명의 얼굴을 파일에 든 그림으로 바꿨어요");

  // 처음부터 다시 → 기억을 끄면 그 자리에서 파일 얼굴 · 끝내면 다음부터 안 나와요
  await page.goto(importOf(DRAWER));
  await toCast(page, "log-ccfolia.html");
  await expect(savedFace("유하")).toHaveCount(1);
  await expect(fileFace("유하")).toHaveCount(0);
  await rem("유하").click();
  await expect(rem("유하")).toHaveAttribute("aria-pressed", "false");
  await expect(fileFace("유하")).toHaveCount(1);
  await finish();
  await page.goto(importOf(DRAWER));
  await toCast(page, "log-ccfolia.html");
  await expect(rem("유하")).toHaveAttribute("aria-pressed", "false");
  await expect(fileFace("유하")).toHaveCount(1);
  // 기억 모두 끄기(처음 모습의 KP)
  await page.getByRole("button", { name: "기억 모두 끄기" }).click();
  await expect(rem("KP")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "기억 모두 끄기" })).toHaveCount(0);
  expect(await pwned(page)).toBeNull();
  expect(errors).toEqual([]);
});

test("로그 편집: HTML을 골라 같은 이름의 얼굴만 가져와요 · 줄은 그대로 · 얼굴 없는 파일은 알려 줘요(2026-12-15)", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await become(page, "멤버");
  await page.goto(importOf(DRAWER));
  await toCast(page, "log-ccfolia.html");
  await next(page);
  await page.getByRole("button", { name: "가져오기 끝내기" }).click();
  await expect(page.getByTestId("log-view")).toBeVisible();
  await page.goto(importOf(DRAWER));
  const total = await page.getByTestId("sum-total").textContent();
  await page.getByTestId("face-file").setInputFiles(FIX("log-roll20.html"));
  await expect(page.getByTestId("toast")).toContainText("얼굴 그림이 없어요");
  await page.getByTestId("face-file").setInputFiles(FIX("log-ccfolia.html"));
  await expect(page.getByTestId("toast")).toContainText("2명의 얼굴을");
  const img = page.getByTestId("cast-row").filter({ hasText: "유하" }).locator("img").first();
  await expect(img).toHaveAttribute("src", /^data:image/);
  await expect(page.getByTestId("sum-total")).toHaveText(total!);
  await page.getByTestId("toast").getByRole("button", { name: "되돌리기" }).click();
  await expect(img).toHaveCount(0); // 저장된 얼굴로 돌아감(배경 그림)
  expect(errors).toEqual([]);
});
