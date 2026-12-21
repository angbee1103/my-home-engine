import { expect, test, type Page } from "@playwright/test";
import { solidPng } from "../screens/png";
import { PW, person } from "./helpers";

/**
 * 세계형 W1-① 화면 시험(진짜 서버) — 켜기 → 세계형 게시판 → 새 세계 → 설정 저장 · 겹친 저장 → 진행 시작 → 멤버 · 손님 화면
 * → 공동 GM · GM 넘기기 → 세계 지우기와 되살리기 → 끄기. 가짜 자료 빌드에는 세계형이 없어서 여기서만 봐요.
 * 세계의 글 · 이름은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });

const OWNER = "pinecone";
const M1 = "chestnut";
const M2 = "ginkgo";
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: false });
};
let board = "";
let world = "";
const worldName = "달빛 여관";

test("주인이 세계형을 켜고 게시판을 만들어요", async ({ browser }) => {
  const { page, w } = await person(browser, OWNER);
  await page.goto("/admin/boards");
  await page.getByTestId("board-add").click();
  await expect(page.getByTestId("board-new")).toContainText("세계형은 멤버 › 세계형을 켜면 생겨요");
  await expect(page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true })).toHaveCount(0);
  await page.goto("/admin/members?tab=world");
  await shot(page, "01-admin-off");
  await page.getByTestId("world-use").click();
  await expect(page.getByTestId("toast")).toContainText("세계형을 켰어요");
  await page.getByTestId("world-makers").getByRole("button", { name: "멤버까지" }).click();
  await expect(page.getByTestId("world-makers").getByRole("button", { name: "멤버까지" })).toHaveAttribute("aria-pressed", "true");
  await shot(page, "02-admin-on");
  await page.goto("/admin/members?tab=delegate");
  await expect(page.getByTestId("delegate-world")).toBeVisible();
  await page.goto("/admin/boards");
  await page.getByTestId("board-add").click();
  await page.getByTestId("board-new-name").fill("세계");
  await page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await page.getByTestId("board-new-ok").click();
  await expect(page).toHaveURL(/board=/);
  board = new URL(page.url()).searchParams.get("board")!;
  await shot(page, "03-admin-board");
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
});

test("멤버가 새 세계를 만들고 · 준비 중에는 만든 사람만 봐요", async ({ browser }) => {
  const { page, w } = await person(browser, M1);
  await page.goto(`/b/${board}`);
  await expect(page.getByTestId("world-empty")).toContainText("참여한 세계가 없어요");
  await page.getByTestId("world-new").click();
  await page.getByTestId("world-new-ok").click();
  await expect(page.getByTestId("world-new-dialog")).toContainText("세계 이름을 써 주세요");
  await shot(page, "04-new-dialog");
  await page.getByTestId("world-new-name").fill(worldName);
  await page.getByTestId("world-new-one").fill("달이 지면 문이 열리는 여관");
  await page.getByTestId("world-new-ok").click();
  await expect(page.getByTestId("world-intro")).toContainText("준비 중 — GM만 이 세계를 봐요");
  world = new URL(page.url()).searchParams.get("w")!;
  await shot(page, "05-gm-prep");
  // 같은 이름은 못 만들어요
  await page.getByTestId("world-new").click();
  await page.getByTestId("world-new-name").fill(` ${worldName} `);
  await page.getByTestId("world-new-ok").click();
  await expect(page.getByTestId("world-new-dialog")).toContainText("같은 이름의 세계가 이미 있어요");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("world-intro")).toBeVisible();

  // 다른 멤버 · 주인 · 손님에게는 없는 것처럼(주소로 와도 · 받은 답에도)
  for (const who of [M2, OWNER, null]) {
    const o = await person(browser, who);
    await o.page.goto(`/b/${board}/${world}`);
    await expect(o.page.getByTestId("world-empty")).toBeVisible();
    await expect(o.page.getByTestId("world-intro")).toHaveCount(0);
    await o.page.goto(`/b/${board}/${world}/edit`);
    await expect(o.page.getByTestId("gate")).toBeVisible();
    expect(o.w.bodies.filter((b) => b.includes(worldName)), String(who)).toEqual([]);
    await o.page.context().close();
  }
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
});

test("세계 설정: 고치고 저장 · 그림 · 고칠 것 · 저장 안 하고 나가기 · 다른 창과 겹침", async ({ browser }) => {
  const { page, w } = await person(browser, M1);
  await page.goto(`/b/${board}/${world}/edit`);
  await page.getByTestId("set-one").fill("");
  await expect(page.getByTestId("world-savebar")).toContainText("고칠 것: 한 줄 소개");
  await expect(page.getByTestId("world-save")).toBeDisabled();
  await page.getByTestId("set-one").fill("문이 열리면 손님이 와요");
  await page.getByTestId("set-intro").fill("첫째 날.\n여관의 불이 켜졌어요.");
  await page.getByTestId("set-pic").getByRole("button", { name: "그림 고르기" }).click();
  await page.locator("dialog[open] input[type=file]").setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: solidPng(640, 360, [60, 70, 120]) });
  await page.locator("dialog[open]").getByRole("button", { name: "넣기", exact: true }).click();
  await expect(page.getByTestId("world-changes")).toContainText("바뀐 것 3개");
  await shot(page, "06-set-basic");
  await page.getByTestId("world-changes").click();
  await expect(page.getByTestId("world-changes-dialog")).toContainText("세계관 소개");
  await shot(page, "07-set-changes");
  await page.keyboard.press("Escape");

  // 저장하지 않고 나가면 물어요
  await page.getByRole("link", { name: "세계 목록" }).click();
  await expect(page.getByTestId("world-leave")).toContainText("바뀐 것 3개가 사라져요");
  await page.getByTestId("world-leave").getByRole("button", { name: "계속 고치기" }).click();
  await page.getByTestId("world-save").click();
  await expect(page.getByTestId("toast")).toContainText("저장했어요");
  await expect(page.getByTestId("world-changes")).toContainText("바뀐 것이 없어요");

  // 두 창에서 같은 칸
  const second = await page.context().newPage();
  await second.goto(`/b/${board}/${world}/edit?sec=people&sub=join`);
  await second.getByTestId("set-sys").fill("여관 주인");
  await page.getByTestId("set-sec-people").click();
  await page.getByTestId("set-sub-join").click();
  await page.getByTestId("set-sys").fill("안내인");
  await page.getByTestId("set-spec").getByRole("button", { name: "손님도 읽기만" }).click();
  await second.getByTestId("world-save").click();
  await expect(second.getByTestId("toast")).toContainText("저장했어요");
  await page.getByTestId("world-save").click();
  const clash = page.getByTestId("world-clash");
  await expect(clash).toContainText("여관 주인");
  await expect(clash).toContainText("안내인");
  await shot(page, "08-clash");
  await expect(page.getByTestId("clash-go")).toBeDisabled();
  await clash.getByRole("button", { name: "내 값으로 덮기" }).click();
  await page.getByTestId("clash-go").click();
  await expect(page.getByTestId("toast")).toContainText("저장했어요");
  await page.reload();
  await expect(page.getByTestId("set-sys")).toHaveValue("안내인");
  await expect(page.getByTestId("set-spec").getByRole("button", { name: "손님도 읽기만" })).toHaveAttribute("aria-pressed", "true");
  await shot(page, "09-set-join");

  await page.getByTestId("set-sec-design").click();
  await page.getByTestId("set-style").getByRole("button", { name: "고딕" }).click();
  await page.getByTestId("set-pal").getByRole("button", { name: "와인 금" }).click();
  await page.getByTestId("set-sub-font").click();
  await page.getByTestId("set-font").getByRole("button", { name: /고운바탕/ }).click();
  await shot(page, "10-set-font");
  await page.getByTestId("set-sub-theme").click();
  await shot(page, "11-set-theme");
  await page.getByTestId("world-save").click();
  await expect(page.getByTestId("toast")).toContainText("저장했어요");
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
});

test("그림 맞추기(카드 · 소개 칸 따로) · 소개 그림 모양 · 제목 글꼴이 미리보기와 소개 칸에 걸려요", async ({ browser }) => {
  const { page, w } = await person(browser, M1);
  await page.goto(`/b/${board}/${world}/edit`);
  const picker = page.locator("dialog[open]");
  const pic = page.getByTestId("set-pic");
  await expect(page.getByTestId("set-intro-shape")).toHaveCount(0); // 소개 그림이 없으면 모양 칸도 없어요
  await pic.getByRole("button", { name: "맞추기" }).click();
  await expect(picker).toContainText("대표 그림 맞추기");
  await expect(picker.getByRole("tab", { name: /목록 카드/ })).toBeVisible();
  await picker.getByRole("slider", { name: /확대/ }).fill("200");
  await picker.getByRole("slider", { name: /좌우/ }).fill("0");
  await shot(page, "24-fit");
  await picker.getByRole("button", { name: "넣기", exact: true }).click();
  await expect(page.getByTestId("world-changes")).toContainText("바뀐 것 1개");
  const layer = page.getByTestId("world-card").locator("span[style*='background-image']");
  await expect(layer).toHaveAttribute("style", /width: 200%.*left: 0%/);

  await page.getByTestId("set-intro-pic").getByRole("button", { name: "그림 고르기" }).click();
  await picker.locator("input[type=file]").setInputFiles({ name: "intro.png", mimeType: "image/png", buffer: solidPng(300, 600, [150, 90, 60]) });
  await picker.getByRole("button", { name: "넣기", exact: true }).click();
  await expect(page.getByTestId("set-intro-pic").getByRole("button", { name: "맞추기" })).toHaveCount(0); // 원본 그대로는 맞출 것이 없어요
  await page.getByTestId("set-intro-shape").getByRole("button", { name: "정사각 (1:1)" }).click();
  await page.getByTestId("set-intro-pic").getByRole("button", { name: "맞추기" }).click();
  await picker.getByRole("slider", { name: /위아래/ }).fill("100");
  await picker.getByRole("button", { name: "넣기", exact: true }).click();

  await page.getByTestId("set-sec-design").click();
  await page.getByTestId("set-sub-font").click();
  await page.getByTestId("set-tfont").getByRole("button", { name: /고운돋움/ }).click();
  await shot(page, "25-fonts");
  await page.getByTestId("world-save").click();
  await expect(page.getByTestId("toast")).toContainText("저장했어요");

  await page.goto(`/b/${board}?w=${world}&it=intro`);
  const intro = page.getByTestId("world-intro");
  const font = (sel: string) => intro.locator(sel).first().evaluate((e) => getComputedStyle(e).fontFamily);
  expect(await font("h2")).toContain("Gowun Dodum");
  expect(await font("p")).toContain("Gowun Batang");
  const square = await intro.getByRole("img", { name: /소개 그림/ }).boundingBox();
  expect(Math.abs(square!.width - square!.height)).toBeLessThan(2);
  await shot(page, "26-intro");
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
});

test("진행을 시작하면 멤버 · 손님에게 보여요 · 폰에서는 소개가 화면을 채워요", async ({ browser }) => {
  const { page } = await person(browser, M1);
  await page.goto(`/b/${board}?w=${world}`);
  await page.getByTestId("world-start").click();
  await expect(page.getByTestId("world-status-ask")).toContainText("다시 준비 중으로는 못 돌려요");
  await shot(page, "12-start-ask");
  await page.getByTestId("admin-ask-ok").click();
  await expect(page.getByTestId("toast")).toContainText("진행 중으로 바꿨어요");
  await page.getByTestId("world-to-rest").click();
  await page.getByTestId("admin-ask-ok").click();
  await expect(page.getByTestId("toast")).toContainText("쉬는 중으로 바꿨어요");
  await page.getByTestId("intro-tab-info").click();
  await shot(page, "13-gm-info");

  const m = await person(browser, M2);
  await m.page.goto(`/b/${board}`);
  await expect(m.page.getByTestId("world-empty")).toContainText("둘러보기에 1개 있어요");
  await m.page.getByTestId("world-tab-look").click();
  await m.page.getByTestId("world-card").click();
  await expect(m.page.getByTestId("world-intro")).toContainText("여관의 불이 켜졌어요");
  await expect(m.page.getByTestId("intro-tab-gm")).toHaveCount(0);
  await shot(m.page, "14-member");
  await m.page.keyboard.press("Escape");
  await expect(m.page.getByTestId("world-intro")).toHaveCount(0);
  await m.page.getByPlaceholder("세계 이름 · 소개 · GM 찾기").fill("없는 세계");
  await expect(m.page.getByTestId("world-empty")).toContainText("\"없는 세계\"와 맞는 세계가 없어요");
  expect(m.w.errors).toEqual([]);

  const g = await person(browser, null, { width: 390, height: 844 });
  await g.page.goto(`/b/${board}`);
  await shot(g.page, "15-guest-phone");
  await g.page.getByTestId("world-card").click();
  await expect(g.page.getByTestId("world-intro")).toContainText("참여하려면 홈에 가입해야 해요");
  await expect(g.page.getByTestId("world-card")).toHaveCount(0);
  expect(await g.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await shot(g.page, "16-guest-phone-intro");
  expect(g.w.errors).toEqual([]);
  // 손님이 받은 답에 사람 번호 · GM 쪽 설정이 없어요
  expect(g.w.bodies.join("")).not.toMatch(/allow_reexport":(true|false)|"u-mem/);

  const gp = await person(browser, M1, { width: 390, height: 844 });
  await gp.page.goto(`/b/${board}/${world}/edit`);
  await expect(gp.page.getByTestId("world-savebar")).toBeVisible();
  expect(await gp.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await shot(gp.page, "17-set-phone");
});

test("공동 GM 넣기 · GM 넘기기(받는 사람이 수락)", async ({ browser }) => {
  const { page } = await person(browser, M1);
  await page.goto(`/b/${board}/${world}/edit?sec=people&sub=gm`);
  await page.getByTestId("gm-give").click();
  await shot(page, "18-pick");
  await page.getByTestId("pick-member").getByRole("button", { name: /^은행잎/ }).click();
  await expect(page.getByTestId("toast")).toContainText("은행잎에게 GM 넘기기 요청을 보냈어요");
  await expect(page.getByTestId("gm-waiting")).toContainText("은행잎이 수락하면 넘어가요");
  await shot(page, "19-set-gm");

  const m = await person(browser, M2);
  await m.page.goto(`/b/${board}`);
  await expect(m.page.getByTestId("gm-offer")).toContainText(worldName);
  await shot(m.page, "20-offer");
  await m.page.getByTestId("gm-offer").getByRole("button", { name: "GM 맡기" }).click();
  await expect(m.page.getByTestId("toast")).toContainText("의 GM이에요");
  await expect(m.page.getByTestId("world-card")).toContainText("GM 은행잎");

  // 넘긴 사람은 공동 GM — 설정은 열리고 지우기 · 넘기기는 없어요
  await page.reload();
  await expect(page.getByTestId("cogm-row")).toHaveCount(1);
  await expect(page.getByTestId("gm-give")).toHaveCount(0);
  await page.getByTestId("set-sec-basic").click();
  await page.getByTestId("set-sub-entry").click();
  await expect(page.getByTestId("world-delete")).toHaveCount(0);
});

/* ── W1-② 초대 · 초대 링크 · 세계 전용 멤버 ── */

const narrow = { width: 390, height: 844 };
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
let link = "";

test("초대하기 창: 멤버 고르기 · 초대 취소 · 초대 링크 만들기 · 복사 · 지우기", async ({ browser }) => {
  const { page, w } = await person(browser, M2);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  // 준비 중인 세계에는 [초대하기]가 보이되 막혀 있고 까닭이 나와요
  await page.goto(`/b/${board}`);
  await page.getByTestId("world-new").click();
  await page.getByTestId("world-new-name").fill("준비 중인 등대");
  await page.getByTestId("world-new-one").fill("불이 아직 안 켜진 등대");
  await page.getByTestId("world-new-ok").click();
  await expect(page.getByTestId("world-invite-open")).toBeDisabled();
  await expect(page.getByTestId("world-intro")).toContainText("진행을 시작한 뒤에 초대할 수 있어요");
  await shot(page, "30-invite-prep");

  await page.goto(`/b/${board}?w=${world}&it=gm`);
  await page.getByTestId("world-invite-open").click();
  const dlg = page.getByTestId("world-invite");
  await expect(dlg.getByTestId("invite-send")).toBeDisabled();
  await expect(dlg.getByTestId("invite-row").filter({ hasText: "밤송이" })).toContainText("공동 GM");
  await dlg.getByTestId("invite-find").fill("길손");
  await expect(dlg.getByTestId("invite-row")).toHaveCount(1);
  await expect(dlg.getByTestId("invite-row")).toContainText("세계 전용 멤버");
  await dlg.getByTestId("invite-row").getByRole("button").click();
  await dlg.getByTestId("invite-find").fill("");
  await shot(page, "31-invite-pick");
  await dlg.getByTestId("invite-send").click();
  await expect(page.getByTestId("toast")).toContainText("1명을 초대했어요");
  await dlg.getByTestId("invite-find").fill("길손");
  await expect(dlg.getByTestId("invite-row")).toContainText("초대함");
  await dlg.getByRole("button", { name: "길손 초대 취소" }).click();
  await page.getByTestId("admin-ask-ok").click();
  await expect(page.getByTestId("toast")).toContainText("길손 초대를 취소했어요");
  await dlg.getByTestId("invite-row").getByRole("button", { name: /^길손/ }).click();
  await dlg.getByTestId("invite-send").click();
  await expect(dlg.getByTestId("invite-row")).toContainText("초대함");

  await dlg.getByTestId("invite-tab-link").click();
  await expect(dlg).toContainText("아직 만든 링크가 없어요");
  await dlg.getByTestId("invite-link-make").click();
  await expect(dlg.getByTestId("invite-link")).toHaveCount(1);
  await dlg.getByRole("button", { name: "1번", exact: true }).click();
  await dlg.getByTestId("invite-link-make").click();
  await expect(dlg.getByTestId("invite-link")).toHaveCount(2);
  await shot(page, "32-invite-link");
  const five = dlg.getByTestId("invite-link").filter({ hasText: "5번" });
  await five.getByRole("button", { name: "복사" }).click();
  await expect(page.getByTestId("toast")).toContainText("초대 링크를 복사했어요");
  link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/\/invite#[A-Za-z0-9_-]{32}$/);
  await dlg.getByTestId("invite-link").filter({ hasNotText: "5번" }).getByRole("button", { name: "지우기" }).click();
  await page.getByTestId("admin-ask-ok").click();
  await expect(dlg.getByTestId("invite-link")).toHaveCount(1);
  await expect(dlg.getByTestId("invite-link")).toContainText("5번");
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);

  const p = await person(browser, M2, narrow);
  await p.page.goto(`/b/${board}?w=${world}&it=gm`);
  await p.page.getByTestId("world-invite-open").click();
  await expect(p.page.getByRole("button", { name: "길손 초대 취소" })).toBeVisible();
  if (process.env.SHOTS) await p.page.waitForTimeout(600); // 창이 다 올라온 뒤에 찍어요
  await shot(p.page, "33-invite-phone");
  await p.page.getByTestId("invite-tab-link").click();
  await expect(p.page.getByTestId("invite-link")).toHaveCount(1);
  expect(await fits(p.page)).toBe(true);
  await shot(p.page, "34-invite-link-phone");
});

test("초대받은 세계 전용 멤버: 종 알림 · 내 세계로 들어가요(게시판은 못 봐도) · 거절하면 다시 못 봐요", async ({ browser }) => {
  // 게시판을 "멤버부터"로 — 세계 전용 멤버는 게시판을 못 보고 초대받은 세계만 봐요
  const o = await person(browser, OWNER);
  await o.page.goto(`/admin/boards?board=${board}&tab=perm`);
  await o.page.getByTestId("board-view").getByRole("button", { name: /^멤버/ }).first().click();
  await o.page.getByTestId("savebar").getByRole("button", { name: /저장/ }).last().click();
  await expect(o.page.getByTestId("toast")).toContainText("저장했어요");
  await shot(o.page, "35-board");
  const { page, w } = await person(browser, "wanderer");
  await page.goto(`/b/${board}/${world}`);
  await expect(page.getByTestId("world-intro")).toContainText("GM의 초대를 받았어요");
  // 종 알림 한 줄 → 누르면 그 세계로
  await page.goto("/");
  await page.getByRole("button", { name: /^알림/ }).first().click();
  const line = page.getByTestId("bell-line").filter({ hasText: worldName }).first();
  await expect(line).toContainText("초대");
  await shot(page, "36-bell");
  await line.click();
  await expect(page.getByTestId("world-intro")).toContainText("GM의 초대를 받았어요");
  // "멤버부터"인 다른 게시판의 막힘 화면에는 [내 세계로]가 있어요
  await page.goto("/b/b-album");
  await page.getByTestId("gate").getByRole("link", { name: "내 세계로" }).click();
  await expect(page.getByTestId("my-worlds")).toContainText(worldName);
  await shot(page, "36-my-worlds");
  await page.getByTestId("my-worlds").getByRole("link", { name: new RegExp(worldName) }).click();
  await expect(page.getByTestId("invite-decline")).toBeVisible();
  // 게시판은 못 봐도 초대받은 세계의 그림은 와요(그림이 정말 그려졌는지까지)
  await expect(page.getByTestId("world-card").locator("span[style*='background-image']")).toHaveCount(1);
  const introPic = page.getByTestId("world-intro").getByRole("img", { name: /소개 그림/ });
  await expect(introPic).toHaveAttribute("style", /background-image/);
  const src = await introPic.evaluate((e) => /url\("(.+?)"\)/.exec((e as HTMLElement).style.backgroundImage)?.[1] ?? "");
  expect((await page.request.get(src)).status()).toBe(200);
  await shot(page, "37-invited");
  await page.getByTestId("invite-decline").click();
  await page.getByTestId("admin-ask-ok").click();
  await expect(page.getByTestId("toast")).toContainText("초대를 거절했어요");
  await page.goto("/my-worlds");
  await expect(page.getByTestId("my-worlds")).toContainText("아직 이어진 세계가 없어요");
  await shot(page, "38-my-worlds-empty");
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
});

test("손님이 초대 링크로 가입 신청 → 승인 카드 → 세계 전용 멤버 → 홈 멤버로 올리기", async ({ browser }) => {
  const g = await person(browser, null, narrow);
  // 틀린 링크는 까닭을 안 가려 줘요
  await g.page.goto(`/invite#${"x".repeat(32)}`);
  await expect(g.page.getByTestId("invite-bad")).toContainText("초대 링크가 맞지 않아요");
  await shot(g.page, "39-bad-link");
  await g.page.goto("about:blank");
  await g.page.goto(link);
  await expect(g.page.getByTestId("invite")).toContainText(worldName);
  await expect(g.page).toHaveURL(/\/invite$/); // 링크 값은 주소에서 떼요
  expect(await fits(g.page)).toBe(true);
  await shot(g.page, "40-invite-guest");
  expect(g.w.bodies.join("")).not.toContain("여관의 불이 켜졌어요"); // 세계 이름 말고는 안 와요
  await g.page.getByTestId("invite").getByRole("link", { name: "가입 신청" }).click();
  await expect(g.page.getByTestId("join-by-link")).toContainText("필요 없어요");
  await g.page.locator("#join-name").fill("초롱불");
  await g.page.locator("#join-id").fill("lantern");
  await g.page.locator("#join-pw").fill(PW);
  await g.page.locator("#join-pw2").fill(PW);
  for (const c of await g.page.getByRole("checkbox").all()) await c.check();
  await shot(g.page, "41-join-by-link");
  await g.page.getByRole("button", { name: "가입 신청", exact: true }).click();
  await expect(g.page.getByText("가입 승인을 기다리고 있어요")).toBeVisible();

  const o = await person(browser, OWNER);
  await o.page.goto("/admin/members?tab=pending");
  const card = o.page.getByTestId("pending-tab").getByRole("article").filter({ hasText: "초롱불" });
  await expect(card.getByTestId("pending-via")).toContainText(`"${worldName}" 세계의 초대 링크로 옴 · 링크를 만든 사람 은행잎`);
  await expect(card.getByRole("combobox")).toHaveValue("world_only");
  // 긴 줄도 카드 안에 있어요
  const inside = await card.evaluate((c) => [...c.querySelectorAll("*")].every((e) => e.getBoundingClientRect().right <= c.getBoundingClientRect().right + 1));
  expect(inside).toBe(true);
  await shot(o.page, "42-pending-card");
  await card.getByRole("button", { name: "초롱불 승인" }).click();
  await expect(card).toHaveCount(0);

  await g.page.goto("/my-worlds");
  await expect(g.page.getByTestId("my-worlds")).toContainText(worldName);
  expect(await fits(g.page)).toBe(true);
  await shot(g.page, "43-my-worlds-phone");
  await g.page.goto("/");
  await g.page.getByText("메뉴", { exact: true }).last().click();
  await expect(g.page.getByRole("link", { name: "내 세계" })).toBeVisible();
  await shot(g.page, "44-menu-phone");

  await o.page.goto("/admin/members?tab=world");
  const wo = o.page.getByTestId("world-only-members");
  await expect(wo).toContainText("초롱불");
  await shot(o.page, "45-world-only");
  await wo.getByRole("button", { name: /^초롱불/ }).click();
  await o.page.getByTestId("admin-ask-ok").click();
  await expect(o.page.getByTestId("toast")).toContainText("초롱불을 홈 멤버로 올렸어요");
  await expect(wo).not.toContainText("초롱불");
  // 멤버 탭에서는 거꾸로도 바꿔요(세계형을 쓰는 홈에서만 나오는 역할)
  await o.page.goto("/admin/members");
  await o.page.getByTestId("member-search").fill("초롱불");
  await o.page.getByRole("combobox", { name: /초롱불/ }).selectOption({ label: "세계 전용 멤버" });
  await expect(o.page.getByTestId("member-role-ask")).toContainText("GM · 공동 GM 자리에서는 빠지고");
  await shot(o.page, "48-role-ask");
  await o.page.keyboard.press("Escape");
  expect(o.w.errors).toEqual([]);
  expect(g.w.csp).toEqual([]);
  expect(g.w.errors).toEqual([]);
});

test("이미 계정이 있으면 로그인하고 [초대 받기] 한 번 — 다시 승인 없음", async ({ browser }) => {
  const { page, w } = await person(browser, null);
  await page.goto(link);
  await page.getByTestId("invite").getByRole("link", { name: "로그인" }).click();
  await page.getByLabel("아이디", { exact: true }).fill("wanderer");
  await page.getByLabel("비밀번호", { exact: true }).fill(PW);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByTestId("invite")).toContainText(worldName);
  await shot(page, "46-invite-member");
  await page.getByTestId("invite-take").click();
  await expect(page.getByTestId("toast")).toContainText("초대를 받았어요");
  await expect(page.getByTestId("world-intro")).toContainText("GM의 초대를 받았어요");
  // 쓰고 나면 이 탭에도 값이 안 남아요
  expect(await page.evaluate(() => Object.values({ ...sessionStorage }).join(" "))).not.toContain(link.split("#")[1]);
  await shot(page, "47-after-take");
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
});

test("GM이 세계를 지우고 휴지통에서 되살려요 · 주인은 이 홈의 세계를 이름과 상태로만 봐요", async ({ browser }) => {
  const { page } = await person(browser, M2);
  await page.goto(`/b/${board}/${world}/edit?sec=basic&sub=entry`);
  await page.getByTestId("world-delete").click();
  await page.getByTestId("world-del-1").getByTestId("admin-ask-ok").click();
  const second = page.getByTestId("world-del-2");
  await expect(second.getByTestId("admin-ask-ok")).toBeDisabled();
  await second.getByTestId("admin-ask-typed").fill(worldName);
  await shot(page, "21-delete");
  await second.getByTestId("admin-ask-ok").click();
  await expect(page).toHaveURL(new RegExp(`/b/${board}$`));
  await expect(page.getByTestId("toast")).toContainText("휴지통으로 옮겼어요");
  await expect(page.getByTestId("world-card").first()).toContainText("준비 중인 등대");
  await expect(page.getByTestId("world-card").filter({ hasText: worldName })).toHaveCount(0);

  // 지운 GM 본인이 내 정보 › 내가 지운 것에서 되살려요(영구 삭제 버튼은 없음 — 주인만)
  await page.goto("/admin/me");
  const mine = page.getByTestId("me-trash-list");
  await expect(mine).toContainText(worldName);
  const row = mine.getByRole("listitem").filter({ hasText: worldName });
  await expect(row.getByRole("button", { name: /영구 삭제/ })).toHaveCount(0);
  await row.getByRole("button", { name: /되살리기/ }).click();
  await expect(page.getByTestId("toast")).toContainText("되살렸어요");

  const o = await person(browser, OWNER);
  await o.page.goto("/admin/members?tab=world");
  await expect(o.page.getByTestId("owner-worlds")).toContainText(worldName);
  await expect(o.page.getByTestId("owner-worlds")).toContainText("GM 은행잎 · 쉬는 중");
  await shot(o.page, "22-owner-worlds");
});

test("세계형을 끄면 게시판이 숨고 · 다시 켜면 그대로 돌아와요", async ({ browser }) => {
  const { page, w } = await person(browser, OWNER);
  await page.goto("/admin/members?tab=world");
  await page.getByTestId("world-use").click();
  await expect(page.getByTestId("world-off-ask")).toContainText("메뉴와 홈에서 숨겨져요");
  await page.getByTestId("admin-ask-ok").click();
  await expect(page.getByTestId("toast")).toContainText("세계형을 껐어요");
  const m = await person(browser, M2);
  await m.page.goto(`/b/${board}`);
  await expect(m.page.getByTestId("world-off")).toContainText("지금은 세계형을 쓰지 않아요");
  await shot(m.page, "23-off");
  await page.goto("/admin/boards");
  await expect(page.getByTestId("board-list")).toContainText("세계형 꺼짐");
  await page.goto("/admin/members?tab=world");
  await page.getByTestId("world-use").click();
  await expect(page.getByTestId("toast")).toContainText("세계형을 켰어요");
  await m.page.reload();
  await expect(m.page.getByTestId("world-card").filter({ hasText: worldName })).toHaveCount(1);
  expect(w.errors).toEqual([]);
});
