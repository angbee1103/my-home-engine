import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets, unnamedControls } from "./helpers";

/**
 * F13 — TRPG 세션 카드형 ①: 목록(보기 다섯 · TAG(넘치면 한 줄 + 펼치기) · RULE · 정렬 · 검색) · 정보창(글 주소 · 스포일러 · 링크 · 편집 · 삭제) ·
 * 세션 등록 / 편집 창(시안 9-1 · 9-2 · D4 4-7).
 * 로그 보기 · 가져오기는 F14 · 리플레이북은 F15(book.spec).
 */

const LIST = "/b/b-session";
const FOG = "p-session-1"; // 밤송이 · 전체 공개 · 로그 있음 · 링크 셋
const SPOIL = "p-session-2"; // 은행잎 · 스포일러 가림
const post = (id: string) => `${LIST}/${encodeURIComponent(id)}`;
const VIEW_LABEL = { grid: "아카이브 그리드", play: "플레이리스트", log: "로그북 표", box: "카드 상자", strip: "띠 진열" } as const;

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

async function setView(page: Page, view: keyof typeof VIEW_LABEL) {
  await page.goto("/dev/session");
  await page.getByRole("button", { name: VIEW_LABEL[view], exact: true }).click();
  await page.goto(LIST);
  await expect(page.getByTestId("session-board")).toHaveAttribute("data-view", view);
}

const info = (page: Page) => page.getByRole("complementary", { name: "세션 정보" });

test("목록 · 손님: 그리드 · 잠금 칸 · 표식 0 · [+ 세션] 없음 · 태그 줄(시간 없음) · RULE 줄 · 통계", async ({ page }, t) => {
  const errors = watchErrors(page);
  const mobile = t.project.name === "mobile";
  await page.goto(LIST);
  await expect(page.getByTestId("view-grid")).toBeVisible();
  await expect(page.getByRole("button", { name: "안개 낀 부두 세션 정보 보기" })).toBeVisible();
  await expect(page.getByTestId("lock-row").first()).toBeVisible();
  await expect(page.getByText("CANARY-")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "+ 세션" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "룰로 거르기" }).getByRole("button", { name: "CoC 7th" })).toBeVisible();
  await expect(page.getByTestId("session-stat")).toContainText("개 · 총 ");
  // 태그 칩엔 개수만(태그별 시간은 확인으로 뺌 2026-12-04)
  await expect(page.getByRole("group", { name: "태그로 거르기" }).getByRole("button").first()).toHaveText(/^전체 \d+$/);
  await expect(page.getByRole("group", { name: "태그로 거르기" })).not.toContainText(/\d+:\d\d/);
  await sweep(page, mobile, "그리드");
  expect(errors).toEqual([]);
});

test("카드 → 정보창(주소가 바뀜) · 링크는 새 창 안전 설정 · 백업 로그 보기 · Esc로 닫으면 목록 주소 · 새로 고쳐도 같은 정보창", async ({ page }, t) => {
  const errors = watchErrors(page);
  const mobile = t.project.name === "mobile";
  await page.goto(LIST);
  await page.getByRole("button", { name: "안개 낀 부두 세션 정보 보기" }).click();
  await expect(page).toHaveURL(new RegExp(`${post(FOG)}$`));
  const box = info(page);
  await expect(box.getByRole("heading", { name: "안개 낀 부두" })).toBeVisible();
  await expect(box).toContainText("5시간 32분");
  await expect(box).toContainText("2일 플레이");
  await expect(box).toContainText("등대지기의 일지는 끝까지 읽지 않기"); // 메모는 정보창에만
  for (const a of await box.locator('a[target="_blank"]').all()) {
    expect(await a.getAttribute("rel")).toBe("noopener noreferrer");
    expect(await a.getAttribute("href")).toMatch(/^https:\/\//);
  }
  await expect(box.getByRole("link", { name: "백업 로그 보기" })).toHaveAttribute("href", `${post(FOG)}/log`);
  await expect(box.getByRole("button", { name: "편집" })).toHaveCount(0); // 손님
  await expect(box.getByRole("button", { name: "삭제" })).toHaveCount(0);
  await sweep(page, mobile, "정보창");
  await page.reload();
  await expect(info(page).getByRole("heading", { name: "안개 낀 부두" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(info(page)).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${LIST}$`));
  expect(errors).toEqual([]);
});

test("정보창의 태그를 누르면 그 태그만 · RULE로 거르기는 주소에 남음", async ({ page }) => {
  await page.goto(post(FOG));
  await info(page).getByRole("button", { name: "#타이만" }).click();
  await expect(info(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\?tag=/);
  await expect(page.getByText("#타이만 세션만 보여요")).toBeVisible();
  await page.goto(LIST);
  await page.getByRole("group", { name: "룰로 거르기" }).getByRole("button", { name: "인세인" }).click();
  await expect(page).toHaveURL(/rule=/);
  await expect(page.getByRole("button", { name: "푸른 기차역 세션 정보 보기" })).toBeVisible();
  await expect(page.getByRole("button", { name: "안개 낀 부두 세션 정보 보기" })).toHaveCount(0);
  await expect(page.getByTestId("lock-row")).toHaveCount(0); // 룰로 거르면 잠금 줄은 빠져요
  await page.reload();
  await expect(page.getByRole("group", { name: "룰로 거르기" }).getByRole("button", { name: "인세인" })).toHaveAttribute("aria-pressed", "true");
});

test("스포일러: 흐리게 · [그림 보기]는 이 화면에서만 · 가림 켜고 끄기", async ({ page }) => {
  await page.goto(LIST);
  await expect(page.getByRole("button", { name: "푸른 기차역 세션 정보 보기" }).getByText("스포일러 주의")).toBeVisible();
  await page.goto(post(SPOIL));
  await info(page).getByRole("button", { name: "스포일러 주의 · 그림 보기" }).click();
  await expect(info(page).getByRole("button", { name: "스포일러 주의 · 그림 보기" })).toHaveCount(0);
  await expect(info(page).getByRole("button", { name: "스포일러 가림 켜기" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "푸른 기차역 세션 정보 보기" }).getByText("스포일러 주의")).toHaveCount(0);
  // 다른 사람(다른 브라우저)은 그대로 가려져 있어요 — 쓴 사람이 정한 값은 안 바뀜
  const other = await page.context().browser()!.newPage();
  await other.goto(LIST);
  await expect(other.getByRole("button", { name: "푸른 기차역 세션 정보 보기" }).getByText("스포일러 주의")).toBeVisible();
  await other.close();
});

test("못 읽는 · 없는 세션 주소는 같은 화면 · 비밀번호 세션은 목록 위에 비밀번호 창 → 열림", async ({ page }) => {
  for (const id of ["p-세션-private", "p-세션-trashed", "p-없는-세션", "p-페어-all"]) {
    await page.goto(post(id));
    await expect(page.getByRole("heading", { name: "글을 찾을 수 없어요" })).toBeVisible();
  }
  await page.goto(post("p-세션-pw"));
  const dlg = page.getByRole("dialog", { name: /비밀번호/ });
  await expect(dlg).toBeVisible();
  await dlg.getByLabel(/비밀번호/).first().fill("123456");
  await dlg.getByRole("button", { name: "열기" }).click();
  await expect(info(page).getByRole("heading", { name: "세션 비밀번호 글" })).toBeVisible();
});

test("멤버: [+ 세션] → 빈 제목 · 날짜 막힘 → 올리면 정보창 · 목록 맨 앞 · 손님 글쓰기 주소는 막힘", async ({ page }, t) => {
  const errors = watchErrors(page);
  const mobile = t.project.name === "mobile";
  await page.goto(`${LIST}/write`);
  await expect(page.getByRole("main").getByRole("link", { name: "로그인" })).toBeVisible(); // 손님 = 로그인 안내(F2 못 들어가는 화면)
  await expect(page.getByTestId("session-form")).toHaveCount(0);
  await page.goto(LIST);
  await become(page, "멤버");
  await page.getByRole("button", { name: "+ 세션" }).click();
  const dlg = page.getByTestId("session-form");
  await expect(dlg).toBeVisible();
  await expect(dlg.getByRole("radio", { name: "멤버 공개" })).toBeChecked(); // 세션만 처음 값이 멤버 공개(D8 15장 ⑤)
  await sweep(page, mobile, "등록 창");
  await dlg.getByRole("button", { name: "세션 올리기" }).click();
  await expect(dlg.getByRole("alert")).toHaveText("시나리오 제목을 써 주세요");
  await dlg.getByRole("textbox", { name: "시나리오 제목" }).fill("화면 시험 세션");
  await dlg.getByRole("button", { name: "세션 올리기" }).click();
  await expect(dlg.getByRole("alert")).toHaveText("플레이한 날짜와 시간을 하나 이상 써 주세요");
  await dlg.getByRole("spinbutton", { name: "시간" }).first().fill("3");
  await dlg.getByRole("spinbutton", { name: "분" }).first().fill("15");
  await expect(dlg).toContainText("3시간 15분");
  await dlg.getByRole("textbox", { name: "참여자 추가" }).fill("PC 시험");
  await dlg.getByRole("textbox", { name: "참여자 추가" }).press("Enter");
  await dlg.getByRole("textbox", { name: "태그 추가" }).fill("시험태그");
  await dlg.getByRole("textbox", { name: "태그 추가" }).press("Enter");
  await dlg.getByRole("textbox", { name: "티알방 주소" }).fill("http://not-https.example");
  await dlg.getByRole("button", { name: "세션 올리기" }).click();
  await expect(dlg.getByRole("alert")).toHaveText("주소는 https://로 시작해야 해요");
  await dlg.getByRole("textbox", { name: "티알방 주소" }).fill("https://example.com/room");
  await dlg.getByRole("button", { name: "세션 올리기" }).click();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByText("화면 시험 세션 · 세션을 올렸어요")).toBeVisible();
  const box = info(page);
  await expect(box.getByRole("heading", { name: "화면 시험 세션" })).toBeVisible();
  await expect(box).toContainText("PC 시험");
  await expect(box.getByRole("link", { name: "+ 로그 가져오기" })).toBeVisible(); // 고칠 수 있는 사람 · 로그 없음
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "화면 시험 세션 세션 정보 보기" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("쓴 사람: [편집] → 고친 내용 저장 · 주인은 [편집] 없이 [삭제] → 알림 + [되돌리기]", async ({ page }) => {
  await page.goto(LIST);
  await become(page, "멤버");
  await page.goto(post(FOG));
  await info(page).getByRole("button", { name: "편집" }).click();
  const dlg = page.getByTestId("session-form");
  await expect(dlg.getByRole("textbox", { name: "시나리오 제목" })).toHaveValue("안개 낀 부두");
  await expect(dlg).toContainText("백업 로그가 이어져 있어요");
  await dlg.getByRole("textbox", { name: "시나리오 제목" }).fill("짙은 안개 부두");
  await dlg.getByRole("button", { name: "고친 내용 저장" }).click();
  await expect(page.getByText("고친 내용을 저장했어요")).toBeVisible();
  await expect(info(page).getByRole("heading", { name: "짙은 안개 부두" })).toBeVisible();
  await page.keyboard.press("Escape"); // 폰에서는 정보창이 열린 동안 확인용 막대가 숨어요

  await become(page, "주인");
  await page.goto(post(FOG));
  await expect(info(page).getByRole("button", { name: "편집" })).toHaveCount(0);
  await info(page).getByRole("button", { name: "삭제" }).click();
  await expect(page.getByText("이 세션을 지울까요? 휴지통에서 30일 동안 되살릴 수 있어요.")).toBeVisible();
  await page.getByRole("alertdialog").getByRole("button", { name: "삭제" }).click();
  await expect(page).toHaveURL(new RegExp(`${LIST}$`));
  await expect(page.getByText("짙은 안개 부두 · 휴지통으로 옮겼어요 (30일 보관)")).toBeVisible();
  await expect(page.getByRole("button", { name: "짙은 안개 부두 세션 정보 보기" })).toHaveCount(0);
  await page.getByRole("button", { name: "되돌리기" }).click();
  await expect(page.getByRole("button", { name: "짙은 안개 부두 세션 정보 보기" })).toBeVisible();
});

test("쓰던 내용이 있으면 [그만두기]는 한 번 물어요 · 남의 세션 고치기 주소는 없는 것처럼", async ({ page }) => {
  await page.goto(LIST);
  await become(page, "멤버 2");
  await page.goto(`${post(FOG)}/edit`);
  await expect(page.getByRole("heading", { name: "글을 찾을 수 없어요" })).toBeVisible();
  await page.goto(LIST);
  await page.getByRole("button", { name: "+ 세션" }).click();
  const dlg = page.getByTestId("session-form");
  await dlg.getByRole("textbox", { name: "시나리오 제목" }).fill("쓰다 만 세션");
  await dlg.getByRole("button", { name: "그만두기" }).click();
  await expect(page.getByRole("alertdialog", { name: "쓰던 내용을 버리고 닫을까요?" })).toBeVisible();
  await page.getByRole("button", { name: "계속 쓰기" }).click();
  await expect(dlg.getByRole("textbox", { name: "시나리오 제목" })).toHaveValue("쓰다 만 세션");
  await dlg.getByRole("button", { name: "그만두기" }).click();
  await page.getByRole("button", { name: "버리고 닫기" }).click();
  await expect(dlg).toHaveCount(0);
});

test("보기 다섯이 모두 그려지고 정보창이 열려요(/dev/session에서 바꾸기)", async ({ page }, t) => {
  const errors = watchErrors(page);
  const mobile = t.project.name === "mobile";
  // 플레이리스트: 다른 세션을 고르면 큰 카드가 바뀌고 · 큰 카드를 누르면 정보창
  await setView(page, "play");
  await page.getByTestId("view-play").getByRole("button", { name: "푸른 기차역" }).click();
  await expect(page.getByTestId("view-play").locator("b", { hasText: "푸른 기차역" }).first()).toBeVisible();
  await page.getByRole("button", { name: "푸른 기차역 세션 정보 보기" }).first().click();
  await expect(info(page).getByRole("heading", { name: "푸른 기차역" })).toBeVisible();
  await page.keyboard.press("Escape");
  await sweep(page, mobile, "플레이리스트");
  // 로그북: 줄을 누르면 펼쳐지고 [정보 전체]
  await setView(page, "log");
  const row = mobile ? page.getByRole("button", { name: /안개 낀 부두/ }).first() : page.getByRole("button", { name: "안개 낀 부두", exact: true });
  await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: "정보 전체" }).first().click();
  await expect(info(page).getByRole("heading", { name: "안개 낀 부두" })).toBeVisible();
  await page.keyboard.press("Escape");
  await sweep(page, mobile, "로그북");
  // 카드 상자: [아래로]로 넘기고 · 카드를 누르면 꺼내져 정보창 · 꺼낸 카드를 누르면 다시 넣음(정보창도 닫힘)
  await setView(page, "box");
  await page.getByRole("button", { name: "아래로" }).click();
  await expect(page.getByTestId("view-box")).toContainText("02 / ");
  await page.getByRole("button", { name: "안개 낀 부두 세션 정보 보기" }).click({ force: true });
  await expect(info(page)).toBeVisible();
  // PC: 꺼낸 카드를 누르면 다시 넣고 정보창도 닫혀요 · 폰: 정보창이 아래에서 덮어서 [닫기]로 닫으면 카드도 상자로
  if (mobile) await info(page).getByRole("button", { name: "닫기" }).click();
  else await page.getByRole("button", { name: "상자에 다시 넣기" }).click({ force: true });
  await expect(info(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "상자에 다시 넣기" })).toHaveCount(0);
  await sweep(page, mobile, "카드 상자");
  // 띠 진열: PC는 누르면 정보창 · 폰은 한 번 누르면 펼치고 한 번 더 누르면 정보창 · [다음 세션으로] 버튼
  await setView(page, "strip");
  const strip = page.getByRole("button", { name: "안개 낀 부두 세션 정보 보기" });
  await strip.click();
  if (mobile) {
    await expect(strip).toHaveAttribute("aria-expanded", "true");
    await expect(info(page)).toHaveCount(0);
    await strip.click();
  }
  await expect(info(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "다음 세션으로" }).click();
  await expect(page.getByRole("button", { name: "앞 세션으로" })).toBeEnabled();
  await sweep(page, mobile, "띠 진열");
  await setView(page, "grid");
  expect(errors).toEqual([]);
});

test("백업 로그(F14): 누구나 로그 보기 · 가져오기는 쓴 사람만 · 다른 게시판의 로그 주소는 없음", async ({ page }) => {
  await page.goto(`${post(FOG)}/log`);
  await expect(page.getByTestId("log-view")).toBeVisible();
  await page.goto(`${post(FOG)}/log/import`);
  await expect(page.getByRole("heading", { name: "글을 찾을 수 없어요" })).toBeVisible();
  await page.goto(`/b/b-pair/${encodeURIComponent("p-페어-all")}/log`);
  await expect(page.getByRole("heading", { name: "글을 찾을 수 없어요" })).toBeVisible();
  await page.goto(LIST);
  await become(page, "멤버");
  await page.goto(`${post(FOG)}/log/import`);
  await expect(page.getByTestId("log-import")).toBeVisible();
});

test("태그 줄이 한 줄을 넘으면 한 줄만 + [펼치기] · [접기] · 가려진 태그를 고르면 저절로 펼침", async ({ page }, t) => {
  const errors = watchErrors(page);
  const mobile = t.project.name === "mobile";
  await page.goto(LIST);
  await become(page, "멤버");
  await page.getByRole("button", { name: "+ 세션" }).click();
  const dlg = page.getByTestId("session-form");
  await dlg.getByRole("textbox", { name: "시나리오 제목" }).fill("태그 많은 세션");
  await dlg.getByRole("spinbutton", { name: "시간" }).first().fill("1");
  const names = Array.from({ length: 10 }, (_, i) => `아주긴태그이름여럿${i}`);
  const last = names[9]!;
  for (const n of names) {
    await dlg.getByRole("textbox", { name: "태그 추가" }).fill(n);
    await dlg.getByRole("textbox", { name: "태그 추가" }).press("Enter");
  }
  await dlg.getByRole("radio", { name: "전체 공개" }).check();
  await dlg.getByRole("button", { name: "세션 올리기" }).click();
  await expect(dlg).toHaveCount(0);
  await expect(info(page)).toBeVisible(); // 올리면 새 세션 정보가 열려요 — 열린 뒤에 닫아요(빨리 누르면 닫기가 먼저 지나가요)
  await page.keyboard.press("Escape");
  await expect(info(page)).toHaveCount(0);

  const row = page.getByRole("group", { name: "태그로 거르기" });
  const fold = page.getByRole("button", { name: "태그 줄 펼치기" });
  const height = async () => (await row.boundingBox())!.height;
  await expect(fold).toBeVisible();
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  expect(await height()).toBeLessThanOrEqual(48); // 한 줄
  await fold.click();
  const close = page.getByRole("button", { name: "태그 줄 접기" });
  await expect(close).toHaveAttribute("aria-expanded", "true");
  expect(await height()).toBeGreaterThan(60); // 여러 줄
  await sweep(page, mobile, "태그 줄 펼침");
  await row.getByRole("button", { name: `#${last}` }).click();
  await expect(page).toHaveURL(/tag=/);
  await expect(close).toBeVisible(); // 고른 뒤에도 펼친 그대로
  await close.click();
  expect(await height()).toBeLessThanOrEqual(48);

  // 가려진 줄의 태그가 골라진 채로 오면(주소) 저절로 펼쳐져요
  await page.goto(`${LIST}?tag=${encodeURIComponent(last)}`);
  await expect(page.getByRole("button", { name: "태그 줄 접기" })).toBeVisible();
  await expect(row.getByRole("button", { name: `#${last}` })).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

test("폰: 제목 · 단추가 그림과 겹치거나 잘리지 않아요(그리드 두 줄 제목 · 띠 진열 아래 · 상자 단추 · 좁은 잠금 칸)", async ({ page }, t) => {
  test.skip(t.project.name !== "mobile", "폰 배치 시험");
  const errors = watchErrors(page);
  // 그리드: 카드 위 제목 칸의 아래 끝이 그림 위 끝보다 위 · 제목은 두 줄까지
  await setView(page, "grid");
  const grid = await page.getByTestId("view-grid").evaluate((el) =>
    [...el.querySelectorAll("button[aria-label$='세션 정보 보기']")].map((b) => {
      const [ln, pic] = [b.children[0] as HTMLElement, b.children[1] as HTMLElement];
      // 글줄 끝(위 여백 + 보이는 줄 수 × 줄 높이)이 그림 위에 닿지 않아야 해요
      const cs = getComputedStyle(ln);
      const lh = parseFloat(cs.lineHeight);
      const lines = Math.min(2, Math.round((ln.scrollHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) / lh));
      const textBottom = ln.getBoundingClientRect().top + parseFloat(cs.paddingTop) + lines * lh;
      return { name: ln.textContent, gap: pic.getBoundingClientRect().top - textBottom };
    }),
  );
  for (const g of grid) expect(g.gap, `${g.name} · 제목과 그림 사이`).toBeGreaterThanOrEqual(0);
  // 좁은 잠금 칸은 짧은 글("멤버 공개")만 보여요 — 긴 글이 칸 밖으로 잘리지 않게
  await expect(page.getByTestId("view-grid").getByText("멤버 공개", { exact: true })).toBeVisible();

  // 띠 진열: 큰 제목 · ‹ › 단추가 띠 그림 아래에
  await setView(page, "strip");
  const strip = await page.getByTestId("view-strip").evaluate((el) => {
    const pics = [...el.querySelectorAll("button[aria-label$='세션 정보 보기']")].map((b) => (b.children[1] as HTMLElement).getBoundingClientRect().bottom);
    const nav = el.querySelector("button[aria-label='앞 세션으로']")!.parentElement!.getBoundingClientRect();
    const title = el.querySelector("b[class]")!.parentElement!.getBoundingClientRect();
    return { picBottom: Math.max(...pics), navTop: nav.top, titleTop: title.top };
  });
  expect(strip.navTop).toBeGreaterThanOrEqual(strip.picBottom);
  expect(strip.titleTop).toBeGreaterThanOrEqual(strip.picBottom);

  // 상자: 위아래 단추 · 번호가 맨 위 카드와 겹치지 않아요
  await setView(page, "box");
  const up = await page.getByRole("button", { name: "위로" }).boundingBox();
  const top = await page.getByRole("button", { name: "안개 낀 부두 세션 정보 보기" }).boundingBox();
  expect(up!.y).toBeGreaterThanOrEqual(top!.y + top!.height - 1);
  expect(errors).toEqual([]);
});
