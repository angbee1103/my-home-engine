import { expect, test, type Page } from "@playwright/test";
import { become } from "./helpers";
import { stubYouTube, ytLog } from "./ytStub";

/**
 * F5 — 앱 틀과 홈: 메뉴줄 · 바탕화면 · 모바일 홈 · 테마 입히기 · 브금 플레이어 하나 · 소리 메뉴 · 클릭 효과음 · 모션 끄기 · 주소.
 * 브금은 유튜브 대역(ytStub.ts)으로 시험해요 — 진짜 유튜브(화면 잠금 · 갤럭시 · 아이패드)는 미리보기에서 직접 확인(실험 27).
 */

const HOME = "예시 홈";
const PLAYLIST = "https://www.youtube.com/playlist?list=PLstubstub01";
const VIDEO = "https://youtu.be/stubvideo99";

const cssVar = (page: Page, name: string) => page.evaluate((n) => document.documentElement.style.getPropertyValue(n), name);
const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC 메뉴줄");
const mobileOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "mobile", "모바일만");

/** PC 메뉴줄의 ♪ 버튼(모바일 머리줄에도 같은 버튼이 숨어 있어서 메뉴줄 안에서 찾아요) */
const soundButton = (page: Page) => page.getByTestId("menubar").getByTestId("sound-menu").getByRole("button");

async function openMenu(page: Page, name: string | RegExp) {
  await page.getByTestId("menubar").getByRole("button", { name, exact: typeof name === "string" }).click();
  return page.getByRole("menu");
}

/** 주인으로 테마 "종이"의 브금 주소를 정해요(확인용 화면 — 진짜 문을 거쳐요) */
async function setHomeBgm(page: Page, url: string) {
  await page.goto("/dev/shell");
  await become(page, "주인");
  await page.getByLabel("종이 브금 주소").fill(url);
  await page.getByRole("button", { name: "저장" }).first().click();
  await expect(page.getByTestId("toast")).toContainText("브금 주소를 저장했어요");
}

test.describe("메뉴줄(PC)", () => {
  test.beforeEach(({}, info) => pcOnly(info));

  test("계정 메뉴(맨 오른쪽 사람 모양)는 한 사람에게 맞는 칸만", async ({ page }) => {
    await page.goto("/");
    const names = async () => (await page.getByRole("menu").getByRole("menuitem").allInnerTexts()).map((s) => s.trim());
    const cases: [string, string[]][] = [
      ["손님", ["로그인"]],
      ["승인 대기", ["가입 승인을 기다리고 있어요", "로그아웃"]], // F6: 승인 대기 화면으로 가는 한 줄
      ["세계 전용 멤버", ["내 정보", "로그아웃"]],
      ["멤버", ["내 정보", "로그아웃"]],
      ["공동 작성자", ["제어판", "로그아웃"]],
      ["주인", ["제어판", "로그아웃"]],
    ];
    for (const [who, want] of cases) {
      await become(page, who);
      await openMenu(page, "계정 메뉴");
      // 보는 사람을 바꾼 뒤 그 사람 자료를 받기 전에 메뉴가 열리면 잠깐 비어 있어요(바쁠 때) — 채워질 때까지 기다려요
      await expect.poll(names, { message: who }).toEqual(want);
      if (who === "승인 대기") await expect(page.getByRole("menu")).toContainText("가입 승인을 기다리고 있어요");
      await page.keyboard.press("Escape");
    }
  });

  test("로고를 누르면 홈 바탕화면으로 · 계정 버튼은 메뉴줄 맨 오른쪽 · 게시판 위에 '홈 바탕화면' 줄이 없어요", async ({ page }) => {
    await page.goto("/b/b-diary");
    await expect(page.getByTestId("list-shell")).toBeVisible();
    await expect(page.getByRole("link", { name: /홈 바탕화면/ })).toHaveCount(0);
    const bar = page.getByTestId("menubar");
    const acct = (await bar.getByTestId("account-menu").boundingBox())!;
    const right = await bar.evaluate((el) => el.getBoundingClientRect().right);
    expect(right - (acct.x + acct.width)).toBeLessThan(16);
    await bar.getByTestId("menubar-home").click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("folders")).toBeVisible();
    await page.goto("/b/b-todo");
    await expect(page.getByTestId("todo-board")).toBeVisible();
    await expect(page.getByRole("link", { name: /홈 바탕화면/ })).toHaveCount(0);
  });

  test("게시판 메뉴 · 폴더는 볼 수 있는 게시판만 · 바깥 링크는 새 창 안전 설정", async ({ page }) => {
    await page.goto("/");
    const folders = page.getByTestId("folders");
    await expect(folders.getByRole("link", { name: "일기" })).toBeVisible();
    await expect(folders.getByRole("link", { name: "사진첩" })).toHaveCount(0);
    await expect(folders.getByRole("link", { name: "작업실" })).toHaveCount(0);
    const ext = folders.getByRole("link", { name: /바깥 링크/ });
    await expect(ext).toHaveAttribute("target", "_blank");
    await expect(ext).toHaveAttribute("rel", "noopener noreferrer");

    await become(page, "멤버");
    await expect(folders.getByRole("link", { name: "사진첩" })).toBeVisible();
    await expect(folders.getByRole("link", { name: "작업실" })).toHaveCount(0);
    const menu = await openMenu(page, "게시판");
    await expect(menu.getByRole("menuitem", { name: /사진첩/ })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: /작업실/ })).toHaveCount(0);
    await page.keyboard.press("Escape");

    await become(page, "공동 작성자");
    await expect(folders.getByRole("link", { name: "작업실" })).toBeVisible();
    await expect(folders.getByRole("link", { name: "옛 게시판" })).toHaveCount(0); // 휴지통에 간 게시판
  });

  test("메뉴는 닫힌 채로 시작 · Esc면 닫히고 버튼으로 초점 · ↓로 칸을 옮겨요 · 바깥을 누르면 닫혀요", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("menu")).toHaveCount(0);
    const btn = page.getByTestId("menubar").getByRole("button", { name: "게시판", exact: true });
    await btn.click();
    await expect(btn).toHaveAttribute("aria-expanded", "true");
    const items = page.getByRole("menu").getByRole("menuitem");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(btn).toBeFocused();
    await btn.click();
    await page.mouse.click(800, 600);
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  test("로그아웃 — 홈으로 · 손님이 되고 알림", async ({ page }) => {
    await page.goto("/b/b-diary");
    await become(page, "멤버");
    await openMenu(page, "계정 메뉴");
    await page.getByRole("menuitem", { name: "로그아웃" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("toast")).toHaveText("로그아웃했어요");
    await expect(page.getByRole("button", { name: /^보는 사람 · 손님/ })).toBeVisible();
  });
});

test.describe("주소와 못 들어가는 화면", () => {
  test("폴더를 누르면 그 게시판 · 제목에 게시판 이름", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("folders").getByRole("link", { name: "일기" }).click();
    await expect(page).toHaveURL(/\/b\/b-diary$/);
    await expect(page.getByRole("heading", { name: "일기" })).toBeVisible();
    await expect(page).toHaveTitle(`일기 · ${HOME}`);
  });

  test("못 보는 게시판은 막는 화면 · 제목에 이름이 안 나와요(X1-05)", async ({ page }) => {
    await page.goto("/b/b-album");
    await expect(page.getByTestId("gate")).toBeVisible();
    await expect(page.getByText("사진첩")).toHaveCount(0);
    await expect(page).toHaveTitle(HOME);

    await become(page, "멤버");
    await page.goto("/b/b-studio");
    await expect(page.getByRole("heading", { name: "볼 수 있는 권한이 없어요" })).toBeVisible();
    await expect(page).toHaveTitle(HOME);
    await page.goto("/b/b-old");
    await expect(page.getByRole("heading", { name: "글을 찾을 수 없어요" })).toBeVisible();
    await page.goto("/b/없는-게시판");
    await expect(page.getByRole("heading", { name: "글을 찾을 수 없어요" })).toBeVisible();
  });

  test("제어판 · 내 정보 주소: 손님 · 승인 대기는 막는 화면", async ({ page }) => {
    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "로그인이 필요해요" })).toBeVisible();
    await become(page, "승인 대기");
    await page.goto("/admin/me");
    await expect(page.getByRole("heading", { name: "가입 승인을 기다리고 있어요" })).toBeVisible();
    await become(page, "멤버");
    await page.goto("/admin/me");
    // 멤버는 제어판에서 내 정보 구역만(F20 틀 · 내용은 F21)
    await expect(page.getByTestId("admin-sec-me")).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("admin-sec-home")).toHaveCount(0);
  });
});

test.describe("테마", () => {
  test("손님은 내 화면에서만 바뀌고 · 구경 띠는 없고 · 새로 고쳐도 남고 · 테마 메뉴로 돌아가기", async ({ page }, info) => {
    await page.goto("/?tab=menu");
    await expect.poll(() => cssVar(page, "--c-bg")).toBe("#ebe6dd");
    if (info.project.name === "pc") {
      await openMenu(page, "테마");
      await page.getByRole("menuitemradio", { name: /밤 산책/ }).click();
    } else {
      await page.getByRole("button", { name: /테마 바꾸기/ }).click();
      await page.getByRole("radio", { name: /밤 산책/ }).click();
    }
    await expect(page.getByTestId("toast")).toHaveText("내 화면에서만 바뀌었어요 · 다른 사람에게는 그대로예요");
    await expect.poll(() => cssVar(page, "--c-bg")).toBe("#1b2030");
    // 구경하는 동안 띠를 띄우지 않아요(2026-12-01 19:40)
    await expect(page.getByText("다른 테마를 구경하는 중이에요")).toHaveCount(0);
    await page.reload();
    await expect.poll(() => cssVar(page, "--c-bg")).toBe("#1b2030");
    if (info.project.name === "pc") {
      await openMenu(page, "테마");
      await page.getByRole("menuitem", { name: "대표 테마로 돌아가기" }).click();
    } else {
      await page.getByRole("button", { name: /테마 바꾸기/ }).click();
      await page.getByRole("button", { name: "대표 테마로 돌아가기" }).click();
    }
    await expect.poll(() => cssVar(page, "--c-bg")).toBe("#ebe6dd");
  });

  test("주인도 서랍을 안 열었으면 내 화면에서만 · 서랍을 열고 누르면 대표 테마가 바뀌고 손님에게도 · 멤버가 눌러도 대표는 그대로", async ({ page }, info) => {
    pcOnly(info);
    await page.goto("/");
    await become(page, "멤버");
    await openMenu(page, "테마");
    await page.getByRole("menuitemradio", { name: /봄 나들이/ }).click();
    await expect.poll(() => cssVar(page, "--c-bg")).toBe("#efe9ff");
    await become(page, "손님");
    await expect.poll(() => cssVar(page, "--c-bg")).toBe("#ebe6dd");

    // 서랍을 안 연 주인 — 내 화면에서만(확정 2026-12-28)
    await become(page, "주인");
    await openMenu(page, "테마");
    await expect(page.getByText("대표 테마는 위젯 서랍을 열고 누르거나 제어판에서 바꿔요")).toBeVisible();
    await page.getByRole("menuitemradio", { name: /봄 나들이/ }).click();
    await expect(page.getByTestId("toast")).toHaveText("내 화면에서만 바뀌었어요 · 다른 사람에게는 그대로예요");
    await expect.poll(() => cssVar(page, "--c-bg")).toBe("#efe9ff");
    await become(page, "손님");
    await expect.poll(() => cssVar(page, "--c-bg")).toBe("#ebe6dd");

    // 서랍을 연 동안 — 대표 테마가 바뀌어요
    await become(page, "주인");
    await openMenu(page, "위젯");
    await page.getByRole("menuitem", { name: /위젯 서랍/ }).click();
    await expect(page.getByTestId("widget-drawer")).toBeVisible();
    await openMenu(page, "테마");
    await page.getByRole("menuitemradio", { name: /봄 나들이/ }).click();
    await expect(page.getByTestId("toast")).toHaveText("대표 테마를 바꿨어요 · 손님에게도 이 테마로 보여요");
    await become(page, "손님");
    await expect.poll(() => cssVar(page, "--c-bg")).toBe("#efe9ff");
    await expect(page.getByTestId("wallpaper")).toHaveAttribute("data-wall", "photo");
    await expect.poll(() => cssVar(page, "--font-body")).toBe("var(--font-hand)");
  });

  test("바탕 사진은 6초마다 넘어가요 · 동작 줄이기면 첫 사진만", async ({ page }, info) => {
    pcOnly(info);
    await page.clock.install();
    await page.goto("/");
    await openMenu(page, "테마");
    await page.getByRole("menuitemradio", { name: /봄 나들이/ }).click();
    const wall = page.getByTestId("wallpaper");
    await expect(wall).toHaveAttribute("data-slide", "0");
    await page.clock.fastForward(6_100);
    await expect(wall).toHaveAttribute("data-slide", "1");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(wall).toHaveAttribute("data-slide", "0");
    await page.clock.fastForward(12_100);
    await expect(wall).toHaveAttribute("data-slide", "0");
  });

  test("모션 끄기는 홈 전체에 · 손님에게도", async ({ page }) => {
    await page.goto("/dev/shell");
    await become(page, "멤버");
    await page.getByRole("switch", { name: "모션 끄기" }).click();
    await expect(page.getByTestId("toast")).toContainText("권한 없음");
    await become(page, "주인");
    await page.getByRole("switch", { name: "모션 끄기" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-motion", "off");
    await become(page, "손님");
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-motion", "off");
  });
});

test.describe("소리", () => {
  test("브금 끄기 · 클릭 효과음 끄기는 이 기기에 남아요(새로 고쳐도 · 사람이 바뀌어도)", async ({ page }) => {
    await page.goto("/");
    const btn = page.getByTestId("sound-menu").filter({ visible: true }).getByRole("button");
    await btn.click();
    await page.getByRole("menuitemcheckbox", { name: /브금 끄기/ }).click();
    await expect(page.getByRole("menuitemcheckbox", { name: /브금 끄기/ })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("menu")).toContainText("이 기기에서만 꺼져요. 다른 사람에게는 그대로 나와요.");
    await expect(btn).toHaveAccessibleName(/소리 끔/);
    await page.reload();
    await become(page, "멤버");
    await expect(page.getByTestId("sound-menu").filter({ visible: true }).getByRole("button")).toHaveAccessibleName(/소리 끔/);
  });

  test("소리 메뉴가 화면 안에 들어와요", async ({ page }, info) => {
    await page.goto("/");
    await page.getByTestId("sound-menu").filter({ visible: true }).getByRole("button").click();
    const box = (await page.getByRole("menu").boundingBox())!;
    const width = info.project.name === "pc" ? 1440 : 390;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  });

  test("클릭 효과음: 버튼에서 한 번 · 이 기기에서 끄면 안 나요 · 소리 없는 테마면 안 나요", async ({ page }, info) => {
    pcOnly(info);
    await page.addInitScript(() => {
      const w = window as unknown as { __osc: number; AudioContext: unknown };
      w.__osc = 0;
      class FakeCtx {
        state = "running";
        currentTime = 0;
        destination = {};
        resume() {
          return Promise.resolve();
        }
        createOscillator() {
          w.__osc++;
          return { type: "", frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} };
        }
        createGain() {
          return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
        }
      }
      w.AudioContext = FakeCtx;
    });
    const osc = () => page.evaluate(() => (window as unknown as { __osc: number }).__osc);
    await page.goto("/");
    // 테마(효과음 설정)를 받은 뒤에 눌러요 — 위젯 판은 테마를 받아야 그려져요(바쁠 때 먼저 눌러 가끔 실패하던 것)
    await expect(page.locator('[data-widget-id="w-paper-1"]')).toBeVisible();
    await page.getByTestId("menubar").getByRole("button", { name: "위젯", exact: true }).click();
    await expect.poll(osc).toBe(1);
    await page.mouse.click(800, 600); // 바탕을 누르면 안 나요
    expect(await osc()).toBe(1);

    await soundButton(page).click();
    await expect.poll(osc).toBe(2);
    await page.getByRole("menuitemcheckbox", { name: /클릭 효과음 끄기/ }).click();
    await page.keyboard.press("Escape");
    const after = await osc();
    await page.getByTestId("menubar").getByRole("button", { name: "게시판", exact: true }).click();
    expect(await osc()).toBe(after);
    await page.keyboard.press("Escape");

    // 효과음을 다시 켜고, "밤 산책"(소리 없음)을 구경하면 안 나요
    await soundButton(page).click();
    await page.getByRole("menuitemcheckbox", { name: /클릭 효과음 끄기/ }).click();
    await page.keyboard.press("Escape");
    await openMenu(page, "테마");
    await page.getByRole("menuitemradio", { name: /밤 산책/ }).click();
    const quiet = await osc();
    await page.getByTestId("menubar").getByRole("button", { name: "게시판", exact: true }).click();
    expect(await osc()).toBe(quiet);
  });
});

test.describe("브금 플레이어 하나(유튜브 대역)", () => {
  test("처음 누르기 전에는 유튜브에 아무것도 안 보내요 · 누르면 나오고 · 화면을 옮겨도 플레이어는 하나", async ({ page }, info) => {
    pcOnly(info);
    const seen = await stubYouTube(page);
    await setHomeBgm(page, PLAYLIST);
    await page.goto("/"); // 새로 열면 다시 "처음 누르기 전"
    seen.length = 0;
    await page.waitForLoadState("networkidle");
    expect(seen, "누르기 전 유튜브 요청").toEqual([]);
    const sound = soundButton(page);
    await expect(sound).toHaveAccessibleName(/멈춤/);

    await page.mouse.click(900, 500); // 아무 곳이나 한 번
    await expect(sound).toHaveAccessibleName(/예시 곡 1 재생 중/);
    expect((await ytLog(page)).created).toBe(1);
    expect((await ytLog(page)).calls).toContain("loop:true");

    await page.getByTestId("folders").getByRole("link", { name: "일기" }).click();
    await expect(page).toHaveURL(/\/b\/b-diary$/);
    await expect(sound).toHaveAccessibleName(/재생 중/);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    expect((await ytLog(page)).created, "화면을 옮겨도 플레이어는 하나").toBe(1);

    // 소리 메뉴를 열면 플레이어가 메뉴 안 자리에 보여요
    await sound.click();
    await expect(page.getByTestId("bgm-stage")).toHaveAttribute("data-shown", "1");
    await page.getByRole("menuitem", { name: "브금 멈추기" }).click();
    await expect(sound).toHaveAccessibleName(/멈춤/);
    await page.getByRole("menuitem", { name: "브금 틀기" }).click();
    await expect(sound).toHaveAccessibleName(/재생 중/);
    await page.getByRole("menuitemcheckbox", { name: /브금 끄기/ }).click();
    await expect(sound).toHaveAccessibleName(/멈춤 · 소리 끔/);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("bgm-stage")).toHaveAttribute("data-shown", "0");
  });

  test("브금을 꺼 둔 기기에서는 눌러도 유튜브를 안 불러요", async ({ page }, info) => {
    pcOnly(info);
    const seen = await stubYouTube(page);
    await setHomeBgm(page, PLAYLIST);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    seen.length = 0;
    await page.evaluate(() => localStorage.setItem("v2.bgmOff", "1"));
    await page.reload();
    await page.mouse.click(900, 500);
    await page.waitForTimeout(400);
    expect(seen).toEqual([]);
  });

  test("글 브금이 나오면 홈 브금은 멈췄다가, 나오면 그 자리부터 이어서", async ({ page }, info) => {
    pcOnly(info);
    await stubYouTube(page);
    await setHomeBgm(page, PLAYLIST);
    await page.mouse.click(10, 10);
    const now = page.getByTestId("bgm-now");
    await expect(now).toContainText("홈 브금 · 예시 곡 1 재생 중");
    await page.getByLabel("글 브금 주소").fill(VIDEO);
    await page.getByRole("button", { name: "글 브금 틀기" }).click();
    await expect(now).toContainText("글 브금");
    // 곡이 바뀌면 플레이어를 새로 만들어 넣어요(F18 ① 9장)
    await expect.poll(async () => (await ytLog(page)).calls).toContain("loadVideo:stubvideo99");
    await page.getByRole("button", { name: "글에서 나가기" }).click();
    await expect(now).toContainText("홈 브금");
    // 홈 플리를 멈춘 자리(곡 번호 · 42초)부터 다시
    await expect.poll(async () => (await ytLog(page)).calls.filter((c) => c.startsWith("loadPlaylist:")).pop()).toBe("loadPlaylist:PLstubstub01:0:42");
  });
});

test.describe("모바일 홈", () => {
  test.beforeEach(({}, info) => mobileOnly(info));

  test("아래 탭: 탭마다 주소 · 지금 탭 표시 · 게시판 탭에서 게시판으로", async ({ page }) => {
    await page.goto("/");
    const tabs = page.getByTestId("bottom-tabs");
    await expect(tabs.getByRole("link", { name: "홈" })).toHaveAttribute("aria-current", "page");
    await tabs.getByRole("link", { name: "게시판" }).click();
    await expect(page).toHaveURL(/\?tab=boards$/);
    await expect(tabs.getByRole("link", { name: "게시판" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: "게시판" })).toBeVisible();
    await page.getByRole("link", { name: /^일기/ }).click();
    await expect(page).toHaveURL(/\/b\/b-diary$/);
    await expect(tabs).toBeVisible();
    await expect(tabs.locator("[aria-current]")).toHaveCount(0);
    await tabs.getByRole("link", { name: "위젯" }).click();
    await expect(page.getByText("홈에 안 나온 위젯도 여기서 하나씩 열어봐요")).toBeVisible();
  });

  test("메뉴 탭은 사람마다 · 알림은 아래 탭 위에 떠요", async ({ page }) => {
    await page.goto("/?tab=menu");
    await expect(page.getByRole("link", { name: "로그인" })).toBeVisible();
    await become(page, "주인");
    await expect(page.getByRole("link", { name: "제어판" })).toBeVisible();
    await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible();
    await page.getByRole("button", { name: /테마 바꾸기/ }).click();
    await page.getByRole("radio", { name: /밤 산책/ }).click();
    const toast = page.getByTestId("toast");
    await expect(toast).toBeVisible();
    const t = (await toast.boundingBox())!;
    const bar = (await page.getByTestId("bottom-tabs").boundingBox())!;
    expect(t.y + t.height).toBeLessThanOrEqual(bar.y);
  });
});
