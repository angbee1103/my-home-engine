import { expect, test } from "@playwright/test";
import { horizontalOverflow, smallTargets, unnamedControls } from "./helpers";

/**
 * 모든 화면이 지키는 기본 점검.
 * 새 화면을 만들면 ROUTES에 한 줄 더해요(묶음마다).
 */
const ROUTES = [
  { path: "/", name: "홈" },
  { path: "/?tab=boards", name: "모바일 홈 · 게시판 탭" },
  { path: "/?tab=widgets", name: "모바일 홈 · 위젯 탭" },
  { path: "/?tab=menu", name: "모바일 홈 · 메뉴 탭" },
  { path: "/b/b-diary", name: "포스팅 목록 · 리스트" },
  { path: "/b/b-log", name: "포스팅 목록 · 썸네일 목록" },
  { path: "/b/b-diary/p-%EC%9D%BC%EA%B8%B0-all", name: "포스팅 글 보기" },
  { path: "/b/b-diary/p-%EC%9D%BC%EA%B8%B0-pw", name: "포스팅 · 비밀번호 글 주소" },
  { path: "/b/b-diary/write", name: "포스팅 글쓰기 · 손님은 막힘" },
  { path: "/b/b-todo", name: "투두 · 줄노트 · 손님" },
  { path: "/b/b-todo?view=done", name: "투두 · 완료 탭" },
  { path: "/b/b-todo/p-todo-7", name: "투두 항목 주소(펼친 목록)" },
  { path: "/b/b-wish", name: "위시 · 손님에게 막는 화면" },
  { path: "/b/b-memo", name: "메모 목록 · 손님" },
  { path: "/b/b-memo?st=done", name: "메모 목록 · 완결만" },
  { path: "/b/b-memo/p-memo-walk", name: "메모 타래 · 손님" },
  { path: "/b/b-memo/p-memo-pw", name: "메모 · 비밀번호 타래 주소" },
  { path: "/b/b-memo/p-memo-private", name: "메모 · 비공개 타래 · 손님에게 없는 것처럼" },
  { path: "/b/b-memo/write", name: "새 메모 · 손님은 막힘" },
  { path: "/b/b-card", name: "프로필 목록 · 손님" },
  { path: "/b/b-card/p-%EC%B9%B4%EB%93%9C-all", name: "프로필 보기 · 손님" },
  { path: "/b/b-card/p-%EC%B9%B4%EB%93%9C-pw", name: "프로필 · 비밀번호 카드 주소" },
  { path: "/b/b-card/p-%EC%B9%B4%EB%93%9C-private", name: "프로필 · 비공개 카드 · 손님에게 없는 것처럼" },
  { path: "/b/b-card/write", name: "프로필 쓰기 · 손님은 막힘" },
  { path: "/b/b-card/p-%EC%B9%B4%EB%93%9C-all/edit", name: "프로필 고치기 · 손님에게 없는 것처럼" },
  { path: "/b/b-pair", name: "페어 목록 · 손님" },
  { path: "/b/b-pair/p-%ED%8E%98%EC%96%B4-all", name: "페어틀 기본형 · 손님" },
  { path: "/b/b-pair/p-pair-ginkgo", name: "페어틀 풀스크린형 · 손님" },
  { path: "/b/b-pair/p-pair-acorn", name: "페어틀 스트리밍풍 · 손님" },
  { path: "/b/b-pair/p-pair-pine", name: "페어틀 메신저 대화형 · 손님" },
  { path: "/b/b-pair/p-pair-ginkgo?as=full", name: "페어틀 자료로 보기(기본형)" },
  { path: "/b/b-pair/p-%ED%8E%98%EC%96%B4-pw", name: "페어 · 비밀번호 페어 주소" },
  { path: "/b/b-pair/p-%ED%8E%98%EC%96%B4-all/edit", name: "페어 바로 편집 · 손님에게 없는 것처럼" },
  { path: "/b/b-pair/write", name: "페어 쓰기 주소 · 목록으로" },
  { path: "/b/b-session", name: "세션 목록 · 손님" },
  { path: "/b/b-session/p-session-1", name: "세션 정보창 · 손님" },
  { path: "/b/b-session/p-%EC%84%B8%EC%85%98-pw", name: "세션 · 비밀번호 세션 주소" },
  { path: "/b/b-session/write", name: "세션 등록 주소 · 손님에게 막힘" },
  { path: "/b/b-session/p-session-1/log", name: "세션 백업 로그 보기 · 손님" },
  { path: "/b/b-session/p-session-1/log/import", name: "로그 가져오기 주소 · 손님에게 없는 글" },
  { path: "/b/b-session/p-session-1/log/book", name: "리플레이북 · 손님에게 없는 글" },
  { path: "/b/b-session/p-%EC%84%B8%EC%85%98-pw/log", name: "비밀번호 세션 로그 · 비밀번호 창" },
  { path: "/dev/pair", name: "페어 게시판 눌러 보기" },
  { path: "/dev/session", name: "세션 게시판 눌러 보기" },
  { path: "/b/b-album", name: "게시판 · 손님에게 막는 화면" },
  { path: "/b/b-album/p-album-group-1", name: "앨범 사진 주소 · 손님에게 막는 화면" },
  { path: "/b/b-album/write", name: "앨범 올리기 · 손님은 막힘" },
  { path: "/admin", name: "제어판 자리 · 손님" },
  { path: "/admin/boards", name: "제어판 게시판 · 손님에게 막힘" },
  { path: "/admin/boards?board=b-diary&tab=perm", name: "제어판 게시판 권한 · 손님에게 막힘" },
  { path: "/admin/cursor", name: "커서 이펙트 · 손님에게 막힘" },
  { path: "/admin/fx", name: "화면 효과 · 손님에게 막힘" },
  { path: "/admin/me", name: "내 정보 자리 · 손님" },
  { path: "/admin/home?tab=wall", name: "제어판 홈 · 테마 · 손님에게 막힘" },
  { path: "/dev/shell", name: "앱 틀 눌러 보기" },
  { path: "/dev", name: "확인용 화면" },
  { path: "/dev/data", name: "가짜 자료 들여다보기" },
  { path: "/dev/parts", name: "공통 부품 눌러 보기" },
  { path: "/dev/parts?tab=delete", name: "공통 부품 · 지우기" },
  { path: "/dev/parts?tab=empty", name: "공통 부품 · 빈 화면" },
  { path: "/dev/parts?tab=blocked", name: "공통 부품 · 막힘" },
  { path: "/dev/parts?tab=gate", name: "공통 부품 · 못 들어가는 화면" },
  { path: "/dev/parts?tab=josa", name: "공통 부품 · 조사" },
  { path: "/dev/parts?tab=save", name: "공통 부품 · 저장 줄" },
  { path: "/dev/list", name: "목록 틀 눌러 보기" },
  { path: "/dev/list?board=b-diary&page=2", name: "목록 틀 · 잠금 줄" },
  { path: "/dev/list?board=b-pair", name: "목록 틀 · 정렬 · 카드" },
  { path: "/dev/list?board=b-session", name: "목록 틀 · 이어서 보기" },
  { path: "/dev/list?tab=vis", name: "목록 틀 · 공개 범위 칸" },
  { path: "/dev/list?tab=draft", name: "목록 틀 · 쓰던 글" },
  { path: "/dev/media", name: "그림과 글 눌러 보기" },
  { path: "/dev/media?tab=upload", name: "그림과 글 · 올리기 줄" },
  { path: "/dev/media?tab=editor", name: "그림과 글 · 서식 글" },
  { path: "/dev/media?tab=fx", name: "그림과 글 · 화면 효과 칸" },
  { path: "/login", name: "로그인" },
  { path: "/login?next=%2Fb%2Fb-album", name: "로그인 · 오려던 곳" },
  { path: "/join", name: "가입 신청" },
  { path: "/join/wait", name: "승인 대기 · 손님" },
  { path: "/reset", name: "비밀번호 다시 정하기" },
  { path: "/dev/doors", name: "로그인과 문 눌러 보기" },
  { path: "/dev/posting", name: "포스팅 게시판 눌러 보기" },
];

for (const route of ROUTES) {
  test.describe(route.name, () => {
    test("열리고 · 콘솔 오류 없고 · 옆으로 안 넘치고 · 버튼마다 이름이 있어요", async ({ page }, info) => {
      const errors: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      page.on("pageerror", (e) => errors.push(e.message));

      const res = await page.goto(route.path);
      expect(res?.status(), "응답").toBeLessThan(400);
      await page.waitForLoadState("networkidle");

      expect(errors, "콘솔 오류").toEqual([]);
      expect(await horizontalOverflow(page), "가로 넘침(px)").toBeLessThanOrEqual(0);
      expect(await unnamedControls(page), "이름 없는 버튼 · 링크").toEqual([]);

      if (info.project.name === "mobile") {
        expect(await smallTargets(page), "44px보다 작은 버튼").toEqual([]);
      }

      await page.screenshot({ path: info.outputPath(`${route.path === "/" ? "home" : route.path.slice(1).replace(/[/?=]/g, "-")}.png`), fullPage: true });
    });
  });
}

test("보안 머리말이 붙어 있어요", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'"); // B16부터 진짜로 걸어요
  expect(h["content-security-policy-report-only"]).toBeUndefined();
  expect(h["x-powered-by"]).toBeUndefined();
});

test("확인용 화면: 예시 테마를 누르면 색이 바뀌어요", async ({ page }) => {
  await page.goto("/dev");
  const chip = page.locator("li", { hasText: "바탕" }).locator("span").first();
  const before = await chip.evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.getByRole("button", { name: "밤" }).click();
  await expect(page.getByRole("button", { name: "밤" })).toHaveAttribute("aria-pressed", "true");
  const after = await chip.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(after).not.toBe(before);
});
