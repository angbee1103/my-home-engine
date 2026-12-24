import { expect, test, type Page } from "@playwright/test";
import { solidPng } from "../screens/png";
import { person } from "./helpers";

/**
 * 세계형 W1-③ 화면 시험(진짜 서버) — 캐릭터 규칙 → 만들기(임시 저장 · 사진) → 승인 기다림 → 거절 → 고쳐서 다시 신청 → 승인 → 보기 · 고치기 → 나가기.
 * 앞 파일(world.spec.ts)과 따로 자기 게시판 · 자기 세계를 만들어요. 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });

const OWNER = "pinecone";
const GM = "chestnut";
const M2 = "ginkgo";
const phone = { width: 390, height: 844 };
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/c-${name}.png`, fullPage: false });
};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const toast = (page: Page) => page.getByTestId("toast");
const worldName = "안개 등대";
let board = "";
let world = "";
const intro = (it: string) => `/b/${board}?w=${world}&it=${it}`;

test("준비: 세계형 켜기 · 게시판 · 세계 · 캐릭터 규칙(승인 필요 · 특성 포인트 · 프로필 칸)", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await o.page.goto("/admin/members?tab=world");
  const use = o.page.getByTestId("world-use");
  if ((await use.getAttribute("aria-checked")) !== "true") await use.click();
  await expect(use).toHaveAttribute("aria-checked", "true");
  await o.page.getByTestId("world-makers").getByRole("button", { name: "멤버까지" }).click();
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("바다 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;

  const { page, w } = await person(browser, GM);
  await page.goto(`/b/${board}`);
  await page.getByTestId("world-new").click();
  await page.getByTestId("world-new-name").fill(worldName);
  await page.getByTestId("world-new-one").fill("안개가 걷히지 않는 섬");
  await page.getByTestId("world-new-ok").click();
  await expect(page.getByTestId("world-intro")).toContainText("준비 중");
  world = new URL(page.url()).searchParams.get("w")!;
  await page.goto(`/b/${board}/${world}/edit?sec=basic&sub=entry`);
  await page.getByTestId("set-notice-on").click();
  await page.getByTestId("set-notice").fill("어두운 장면이 나와요");
  await page.getByTestId("set-sec-chr").click();
  await expect(page.getByTestId("rule-row")).toHaveCount(4);
  await shot(page, "01-set-stat");
  // 빈 이름이 있으면 저장을 막고 그 칸으로 보내요
  await page.getByTestId("rule-s-add").click();
  await expect(page.getByTestId("world-savebar")).toContainText("고칠 것: 주스탯");
  await page.getByTestId("rule-s-name").last().fill("행운");
  await page.getByRole("button", { name: "행운 위로" }).click();
  await expect(page.getByTestId("world-savebar")).not.toContainText("고칠 것");
  await page.getByTestId("set-sub-trait").click();
  await shot(page, "02-set-trait");
  await page.getByTestId("set-sub-make").click();
  await expect(page.getByTestId("set-sec-chr")).toContainText("바뀐 것 1");
  await page.getByTestId("rule-trmode").getByRole("button", { name: "플레이어가 나눔" }).click();
  // 새 세계는 처음부터 GM 승인 필요 · 나눌 포인트는 숫자로 바로 적어도 돼요
  await expect(page.getByTestId("rule-approve").getByRole("button", { name: "GM 승인 필요" })).toHaveAttribute("aria-pressed", "true");
  const total = page.getByTestId("rule-total").getByRole("textbox");
  await total.fill("2");
  await expect(total).toHaveValue("2"); // 적는 중 — 아직 안 맞춰요
  await total.fill("999");
  await expect(total).toHaveValue("50");
  await total.fill("25");
  await shot(page, "03-set-make");
  await page.getByTestId("set-sub-pf").click();
  await page.getByTestId("rule-p-add").click();
  await page.getByTestId("rule-p-name").last().fill("나이");
  await shot(page, "04-set-pf");
  await page.getByTestId("world-changes").click();
  await expect(page.getByTestId("world-changes-dialog")).toContainText("키 · 특징 · 나이");
  await page.keyboard.press("Escape");
  await page.getByTestId("world-save").click();
  await expect(toast(page)).toContainText("저장했어요");
  await page.goto(intro("gm"));
  await page.getByTestId("world-start").click();
  await page.getByTestId("admin-ask-ok").click();
  await expect(toast(page)).toContainText("진행 중으로 바꿨어요");
  await expect(page.getByTestId("world-intro")).toContainText("승인을 기다리는 캐릭터가 없어요");
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
});

test("만들기: 주의사항 → 단계 → 저절로 저장 → 새로 고쳐도 이어서 → 승인 신청", async ({ browser }) => {
  const { page, w } = await person(browser, M2);
  await page.goto(`/b/${board}?w=${world}`);
  await expect(page.getByTestId("world-intro")).toContainText("GM 승인이 필요해요");
  await shot(page, "05-join");
  await page.getByTestId("world-intro").getByRole("link", { name: "참여하기" }).click();
  const notice = page.getByTestId("world-notice");
  await expect(notice).toContainText("어두운 장면이 나와요");
  await expect(page.getByTestId("world-notice-go")).toBeDisabled();
  await notice.getByRole("checkbox").check();
  await shot(page, "06-notice");
  await page.getByTestId("world-notice-go").click();

  await expect(page.getByTestId("char-next")).toBeDisabled();
  await expect(page.getByTestId("char-step-stat")).toBeDisabled();
  await page.getByTestId("char-name").fill("해무");
  await page.getByTestId("char-pf-p1").fill("171cm");
  await page.getByTestId("char-pf-p2").fill("등대를 지키던 사람의 딸.\n바람 소리를 잘 들어요.");
  await page.getByTestId("char-pic").click();
  const picker = page.locator("dialog[open]");
  await picker.locator("input[type=file]").setInputFiles({ name: "face.png", mimeType: "image/png", buffer: solidPng(300, 300, [70, 110, 140]) });
  await picker.getByRole("button", { name: "넣기", exact: true }).click();
  // 맞추기: 어디를 얼마나 크게 보일지
  await page.getByTestId("char-pic-fit").click();
  await expect(picker).toContainText("사진 맞추기");
  await picker.getByRole("slider", { name: /확대/ }).fill("200");
  await picker.getByRole("slider", { name: /좌우/ }).fill("0");
  await shot(page, "07-fit");
  await picker.getByRole("button", { name: "넣기", exact: true }).click();
  await expect(page.getByTestId("char-make").getByRole("img", { name: "해무 사진" }).first()).toHaveAttribute("style", /background-size: 200%/);
  await expect(page.getByTestId("char-saved")).toContainText("임시 저장됨");
  await shot(page, "07-profile");
  await page.getByTestId("char-next").click();
  await expect(page.getByTestId("char-left")).toContainText("남은 점수 20");
  await expect(page.getByTestId("char-next")).toBeDisabled();
  for (const [n, k] of [["힘", 4], ["민첩", 4]] as const) for (let i = 0; i < k; i++) await page.getByRole("button", { name: `${n} 1 올리기`, exact: true }).click();
  await expect(page.getByTestId("char-saved")).toContainText("임시 저장됨");
  await page.waitForTimeout(3500); // 저절로 저장(DRAFT_AUTOSAVE)이 한 번 더 돌 때까지
  await page.reload();
  // 이어서: 하던 단계 · 점수 · 사진 그대로 · 주의사항은 다시 안 물어요
  await expect(page.getByTestId("world-notice")).toHaveCount(0);
  await expect(page.getByTestId("char-left")).toContainText("남은 점수 12");
  const score = (n: string) => page.getByRole("textbox", { name: `${n} 점수`, exact: true });
  await score("관찰").fill("7");
  await score("지능").fill("6");
  await expect(page.getByTestId("char-left")).toContainText("남은 점수 1");
  await score("행운").fill("9"); // 남은 것보다 많이 — 남은 만큼만
  await expect(score("행운")).toHaveValue("2");
  await score("힘").fill("");
  await score("힘").blur(); // 비우고 벗어나면 전의 값
  await expect(score("힘")).toHaveValue("5");
  await expect(page.getByTestId("char-left")).toContainText("남은 점수 0");
  await expect(page.getByRole("button", { name: "힘 1 올리기", exact: true })).toBeDisabled();
  await shot(page, "08-stat");
  await page.getByTestId("char-next").click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "의술 1 올리기", exact: true }).click();
  await shot(page, "09-trait");
  await page.getByTestId("char-next").click();
  await page.getByTestId("char-skill-n").fill("안개 읽기");
  await page.getByTestId("char-skill-d").fill("안개의 모양을 보고 앞에 무엇이 있는지 미리 알아채고 싶어요.");
  await page.getByTestId("char-next").click();
  await expect(page.getByTestId("char-preview")).toContainText("안개 읽기");
  await expect(page.getByTestId("char-preview").getByRole("img", { name: "해무 사진" })).toHaveAttribute("style", /background-image/);
  await shot(page, "10-confirm");
  await page.getByTestId("char-submit").click();
  await expect(toast(page)).toContainText("해무를 만들었어요 · GM 승인을 기다려요");
  await expect(page.getByTestId("char-state")).toContainText("GM 승인 기다림");
  await shot(page, "11-waiting");
  const url = page.url();
  await page.goto(`/b/${board}?w=${world}`);
  await expect(page.getByTestId("world-card")).toContainText("승인 기다림");
  await expect(page.getByTestId("world-intro")).toContainText("승인을 기다리고 있어요");

  // 남에게는 없는 주소 — 홈 주인에게도 · 받은 답 어디에도 이름이 없어요
  const o = await person(browser, OWNER);
  await o.page.goto(url);
  await expect(o.page.getByTestId("gate")).toBeVisible();
  await o.page.goto(intro("people"));
  await expect(o.page.getByTestId("world-intro")).toContainText("밤송이");
  expect(o.w.bodies.join("")).not.toMatch(/해무|안개 읽기/);
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
});

test("GM: 알림 → 승인 목록 → 이유를 적어 거절 → 고쳐서 다시 신청 → 승인", async ({ browser }) => {
  const g = await person(browser, GM);
  await g.page.goto("/");
  await g.page.getByRole("button", { name: /^알림/ }).first().click();
  await g.page.getByTestId("bell-line").filter({ hasText: worldName }).first().click();
  await expect(g.page.getByTestId("intro-tab-gm")).toContainText("승인 1");
  await g.page.getByTestId("intro-tab-gm").click();
  await expect(g.page.getByTestId("char-waiting")).toContainText("해무");
  await shot(g.page, "12-gm-tab");
  await g.page.getByTestId("char-waiting").getByRole("link", { name: "보기" }).click();
  await expect(g.page.getByTestId("char-view")).toContainText("은행잎 님이 참여를 신청했어요");
  await g.page.getByTestId("char-tab-stat").click();
  await shot(g.page, "13-gm-view");
  await g.page.getByTestId("char-reject-open").click();
  await expect(g.page.getByTestId("char-reject-go")).toBeDisabled();
  await g.page.getByTestId("char-reject-why").fill("이 섬에는 등대지기가 없어요. 배경만 바꿔 주세요");
  await shot(g.page, "14-reject");
  await g.page.getByTestId("char-reject-go").click();
  await expect(toast(g.page)).toContainText("해무를 거절했어요");

  const m = await person(browser, M2);
  await m.page.goto("/");
  await m.page.getByRole("button", { name: /^알림/ }).first().click();
  await expect(m.page.getByTestId("bell-line").filter({ hasText: "거절됐어요" })).toHaveCount(1);
  await m.page.goto(intro("mine"));
  await expect(m.page.getByTestId("my-char")).toContainText("등대지기가 없어요");
  await shot(m.page, "15-rejected");
  await m.page.getByTestId("my-char").getByRole("link", { name: "고쳐서 다시 신청" }).click();
  await expect(m.page.getByTestId("char-make")).toContainText("이유: 이 섬에는 등대지기가 없어요");
  await m.page.getByTestId("char-name").fill("해무림");
  await m.page.getByTestId("char-pf-p2").fill("섬에 떠밀려 온 사람.");
  await shot(m.page, "16-redo");
  await m.page.getByTestId("char-next").click();
  await m.page.getByTestId("char-step-ok").click();
  await m.page.getByTestId("char-submit").click();
  await expect(toast(m.page)).toContainText("해무림을 만들었어요");

  await g.page.goto(intro("gm"));
  // 스킬 효과를 붙이기 전에는 [승인]이 막혀요(W7-⑤) → [보기]에서 붙이면 열려요
  await expect(g.page.getByTestId("char-need")).toBeVisible();
  await expect(g.page.getByTestId("char-waiting").getByRole("button", { name: "해무림 승인" })).toBeDisabled();
  await shot(g.page, "16b-need");
  await g.page.getByTestId("char-waiting").getByRole("link", { name: "보기" }).click();
  await g.page.getByTestId("skill-set-open").first().click();
  await g.page.getByTestId("eff-k").selectOption("hp");
  await g.page.getByTestId("eff-v").fill("5");
  await g.page.getByTestId("skill-set-go").click();
  await expect(toast(g.page)).toContainText("스킬 효과를 붙였어요");
  await g.page.goto(intro("gm"));
  await expect(g.page.getByTestId("char-need")).toHaveCount(0);
  await g.page.getByTestId("char-waiting").getByRole("button", { name: "해무림 승인" }).click();
  await g.page.getByTestId("admin-ask-ok").click();
  await expect(toast(g.page)).toContainText("해무림을 승인했어요");
  await expect(g.page.getByTestId("char-waiting")).toHaveCount(0);
  await g.page.getByTestId("intro-tab-people").click();
  await expect(g.page.getByTestId("world-intro")).toContainText("해무림");
  await shot(g.page, "17-people");
  expect(g.w.errors).toEqual([]);
  expect(m.w.errors).toEqual([]);
});

test("승인된 캐릭터: 주인은 사진 · 프로필만 고쳐요 · 구경이 막힌 세계에서는 남에게 '캐릭터 1명'만", async ({ browser }) => {
  const { page, w } = await person(browser, M2);
  await page.goto(intro("mine"));
  await page.getByTestId("my-char").getByRole("link", { name: "보기" }).click();
  await expect(page.getByTestId("char-view")).toContainText("이름과 스탯은 바꿀 수 없어요");
  const url = page.url();
  await page.getByTestId("char-edit").click();
  await page.getByTestId("char-pf-p1").fill("172cm");
  await page.getByTestId("char-edit-save").click();
  await expect(toast(page)).toContainText("프로필을 고쳤어요");
  await expect(page.getByTestId("char-view")).toContainText("172cm");
  await shot(page, "18-view");
  await page.getByRole("button", { name: "사진 지우기" }).click();
  await expect(toast(page)).toContainText("이름 첫 글자로 보여요");
  await page.getByTestId("char-tab-skill").click();
  // 승인하기 전에 GM이 붙여 둔 효과 · 그림은 주인이 넣어요(W7-⑤)
  await expect(page.getByTestId("skill-view")).toContainText("체력 +5");
  await expect(page.getByTestId("skill-pic")).toBeVisible();
  await expect(page.getByTestId("skill-set-open")).toHaveCount(0);
  await shot(page, "19-skill");

  const o = await person(browser, OWNER);
  await o.page.goto(intro("people"));
  await expect(o.page.getByTestId("world-intro")).toContainText("캐릭터 1명");
  expect(o.w.bodies.join("")).not.toContain("해무림");
  await o.page.goto(url);
  await expect(o.page.getByTestId("gate")).toBeVisible();
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);

  // 캐릭터가 있는 세계의 규칙은 잠겨요
  const g = await person(browser, GM);
  await g.page.goto(`/b/${board}/${world}/edit?sec=chr&sub=stat`);
  await expect(g.page.getByTestId("world-settings")).toContainText("주스탯을 더하거나 지울 수 없어요");
  await expect(g.page.getByTestId("rule-s-add")).toHaveCount(0);
  await shot(g.page, "20-locked");
  await g.page.getByTestId("set-sub-make").click();
  await expect(g.page.getByTestId("rule-total").getByRole("button").first()).toBeDisabled();
});

test("세계 전용 멤버가 폰에서: 초대 수락 → 사진 올리기 → 만들기(가로로 안 넘쳐요)", async ({ browser }) => {
  const g = await person(browser, GM);
  await g.page.goto(intro("gm"));
  await g.page.getByTestId("world-invite-open").click();
  await g.page.getByTestId("invite-find").fill("길손");
  await g.page.getByTestId("invite-row").getByRole("button").first().click();
  await g.page.getByTestId("invite-send").click();
  await expect(toast(g.page)).toContainText("1명을 초대했어요");

  const { page, w } = await person(browser, "wanderer", phone);
  await page.goto(`/b/${board}?w=${world}`);
  await expect(page.getByTestId("world-intro")).toContainText("GM의 초대를 받았어요");
  await shot(page, "21-phone-invited");
  await page.getByRole("link", { name: "수락하고 참여하기" }).click();
  await page.getByTestId("world-notice").getByRole("checkbox").check();
  if (process.env.SHOTS) await page.waitForTimeout(500);
  await shot(page, "22-phone-notice");
  await page.getByTestId("world-notice-go").click();
  await page.getByTestId("char-name").fill("해무림");
  await page.getByTestId("char-next").click();
  await expect(page.getByTestId("char-make")).toContainText("같은 이름의 캐릭터가 있어요");
  await page.getByTestId("char-name").fill("길손이");
  await page.getByTestId("char-pic").click();
  const picker = page.locator("dialog[open]");
  await picker.locator("input[type=file]").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: solidPng(400, 300, [160, 120, 60]) });
  await picker.getByRole("button", { name: "넣기", exact: true }).click();
  await expect(page.getByTestId("char-make").getByRole("img", { name: "길손이 사진" }).first()).toHaveAttribute("style", /background-image/);
  expect(await fits(page)).toBe(true);
  await shot(page, "23-phone-profile");
  await page.getByTestId("char-next").click();
  for (const n of ["힘", "민첩", "관찰", "지능", "행운"]) for (let i = 0; i < 4; i++) await page.getByRole("button", { name: `${n} 1 올리기`, exact: true }).click();
  expect(await fits(page)).toBe(true);
  await shot(page, "24-phone-stat");
  await page.getByTestId("char-next").click();
  for (const n of ["의술", "전투경험", "요리사"]) await page.getByRole("button", { name: `${n} 1 올리기`, exact: true }).click();
  await page.getByTestId("char-next").click();
  await page.getByTestId("char-skill-n").fill("길 찾기");
  await page.getByTestId("char-skill-d").fill("처음 온 곳에서도 돌아가는 길을 찾고 싶어요.");
  await page.getByTestId("char-next").click();
  await expect(page.getByTestId("char-preview")).toBeVisible();
  expect(await fits(page)).toBe(true);
  await shot(page, "25-phone-confirm");
  await page.getByTestId("char-submit").click();
  await expect(page.getByTestId("char-state")).toContainText("GM 승인 기다림");
  expect(await fits(page)).toBe(true);
  await shot(page, "26-phone-waiting");
  // 신청해 둔 사람의 초대는 GM이 취소하지 못해요(초대 창에 "승인 기다림")
  await g.page.getByTestId("invite-find").fill("");
  await g.page.getByTestId("invite-find").fill("길손");
  await g.page.reload();
  await g.page.getByTestId("world-invite-open").click();
  await g.page.getByTestId("invite-find").fill("길손");
  await expect(g.page.getByTestId("invite-row")).toContainText("승인 기다림");
  await expect(g.page.getByRole("button", { name: "길손 초대 취소" })).toHaveCount(0);
  // 신청 취소 → 초대는 그대로
  await page.getByTestId("char-cancel").click();
  await page.getByTestId("admin-ask-ok").click();
  await expect(toast(page)).toContainText("참여 신청을 취소했어요");
  await expect(page.getByTestId("world-intro")).toContainText("GM의 초대를 받았어요");
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
});

test("세계에서 나가기: 표시를 해야 눌려요 · 나가면 캐릭터가 지워지고 참여 인원에서 빠져요", async ({ browser }) => {
  const { page, w } = await person(browser, M2, phone);
  await page.goto(intro("mine"));
  await page.getByTestId("world-leave").click();
  const ask = page.getByTestId("world-leave-ask");
  await expect(ask).toContainText("내 캐릭터 해무림이 모두 지워져요");
  await expect(page.getByTestId("world-leave-go")).toBeDisabled();
  await ask.getByRole("checkbox").check();
  if (process.env.SHOTS) await page.waitForTimeout(500);
  await shot(page, "27-phone-leave");
  await page.getByTestId("world-leave-go").click();
  await expect(toast(page)).toContainText(`"${worldName}"에서 나갔어요`);
  await page.goto(`/b/${board}?w=${world}`);
  await expect(page.getByRole("link", { name: "참여하기" })).toBeVisible();
  await expect(page.getByTestId("world-intro")).toContainText("0 / 10명");
  expect(w.errors).toEqual([]);
});
