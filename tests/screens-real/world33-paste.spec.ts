import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { findInBag, person, worldBoard } from "./helpers";

/**
 * 세계형 W9-②-다 화면 시험(진짜 서버) — 기본 세트로 세계 만들기 · 표 붙여넣기(고치기 · 같은 이름 · 효과의 표 · 양식) · 방금 넣은 것 되돌리기 ·
 * 가방과 창고의 찾기 · 여러 개 사용 · 고른 여러 명 · 여러 개 버리기 · 받을 것의 확인 자리 · 시스템 계정의 그림. 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

const [OWNER, GM, M2, CO] = ["pinecone", "chestnut", "ginkgo", "acorn"];
const phone = { width: 390, height: 844 };
const LOOKS = [["modern", "light"], ["sf", "teal"], ["gothic", "wine"], ["retro", "beige"]] as const;
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS}/w33-${name}.png`, fullPage: true });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-pst-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
let board = "";
let world = "";
let hall = "";
const id: Record<string, string> = {};
const toast = (page: Page) => page.getByTestId("toast");
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const small = (page: Page, sel: string) => page.locator(sel).first().evaluate((root) => [...root.querySelectorAll("button, select, input:not([type=checkbox])")].map((e) => [(e.textContent || e.getAttribute("aria-label") || "").slice(0, 16), Math.round(e.getBoundingClientRect().height)] as const).filter(([, h]) => h > 0 && h < 43));
const lists = async (page: Page, kind: string) => {
  await page.goto(`/b/${board}/${world}/lists?kind=${kind}`);
  await expect(page.getByTestId("world-lists")).toBeVisible();
};
const row = (page: Page, name: string) => page.getByTestId("list-row").filter({ hasText: name });
const box = (page: Page) => page.getByTestId("paste-box");
const play = async (page: Page) => {
  await page.goto(`/b/${board}/${world}/play?r=${hall}`);
  await expect(page.getByTestId("play")).toBeVisible();
  await page.waitForLoadState("networkidle");
};
const slot = (page: Page, name: string) => page.getByTestId("bag").getByRole("button", { name: new RegExp(`^${name},`) }).first();
const bagOf = async (page: Page, who: string) => (await door<{ bag: { id: string; n: string; c: number }[] }>(page, "w_bag", [id[who]], false)).bag;
const count = async (page: Page, who: string, item: string) => (await bagOf(page, who)).filter((x) => x.n === item).reduce((a, x) => a + x.c, 0);
const char = (name: string) => ({ name, pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } });

test("기본 세트로 새 세계 — 목록이 채워진 채로 시작해요", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  board = await worldBoard(o.page, "표를 붙이는 세계");
  const g = await person(browser, GM);
  const p = g.page;
  await p.goto(`/b/${board}`);
  await p.getByRole("button", { name: /새 세계/ }).first().click();
  const dlg = p.getByTestId("world-new-dialog");
  await expect(dlg.getByTestId("world-how-copy")).toBeDisabled();
  await dlg.getByTestId("world-how-base").check();
  await expect(dlg.getByTestId("world-base-has")).toContainText("상태이상 4");
  await shot(p, "01-new");
  await dlg.getByTestId("world-new-name").fill("종이 등불 거리");
  await dlg.getByTestId("world-new-ok").click();
  await expect(toast(p)).toContainText("만들었어요");
  await expect(p).toHaveURL(/[?&]w=/);
  world = new URL(p.url()).searchParams.get("w")!;
  await lists(p, "item");
  for (const name of ["붕대", "통조림", "진통제"]) await expect(row(p, name)).toBeVisible();
  await p.getByTestId("list-kind-gauge").click();
  await expect(row(p, "목마름")).toBeVisible();
  await expect(p.getByTestId("list-stub")).toHaveCount(0);
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("표 붙여넣기: 빨간 칸을 고치고 · 같은 이름을 고르고 · 넣은 뒤 되돌려요", async ({ browser }) => {
  test.setTimeout(180_000);
  const g = await person(browser, GM);
  const p = g.page;
  await lists(p, "item");
  await p.getByTestId("list-paste").click();
  await expect(p.getByTestId("paste-pane")).toBeVisible();
  await p.getByTestId("paste-cols").click();
  await expect(p.getByTestId("paste-col-list")).toContainText("한 칸에 겹치기");
  await box(p).fill("붕대 하나만 적음");
  await expect(p.getByTestId("paste-notab")).toBeVisible();
  await box(p).fill('이름\t분류\t희귀도\t설명\t한 칸에 겹치기 (최대)\n성냥\t소모픔\t흔함\t"불을 붙이는\n작은 나무"\t10\n밧줄\t재료\t흔함\t튼튼한 밧줄\t스무개\n붕대\t소모품\t흔함\t새로 적은 설명\t5\n사탕\t소모품\t드묾\t달다\t20');
  await expect(p.getByTestId("paste-sum")).toContainText("고칠 줄 2");
  await expect(p.getByTestId("paste-sum")).toContainText("같은 이름 1");
  await expect(p.getByTestId("paste-go")).toHaveText("1줄 넣기");
  await shot(p, "02-bad");
  const first = p.getByTestId("paste-row").nth(0);
  await first.getByTestId("paste-fix").selectOption("소모품");
  await expect(p.getByTestId("paste-sum")).toContainText("고칠 줄 1");
  const rope = p.getByTestId("paste-row").filter({ hasText: "밧줄" });
  await rope.getByTestId("paste-fix").fill("20");
  await rope.getByTestId("paste-fix").press("Enter");
  await expect(p.getByTestId("paste-go")).toHaveText("3줄 넣기");
  await p.getByTestId("paste-same").getByRole("button", { name: "덮어쓰기" }).click();
  await expect(p.getByTestId("paste-go")).toHaveText("4줄 넣기");
  await shot(p, "03-ready");
  await p.getByTestId("paste-go").click();
  await expect(toast(p)).toContainText("4줄 넣기 완료");
  for (const name of ["성냥", "밧줄", "사탕"]) await expect(row(p, name)).toBeVisible();
  await row(p, "붕대").first().click();
  await expect(p.getByTestId("lf-d")).toHaveValue("새로 적은 설명");
  // 되돌리기 — 새로 넣은 것은 사라지고 덮어쓴 것은 옛 값
  await expect(p.getByTestId("paste-undo")).toContainText("4줄");
  await shot(p, "04-undo");
  await p.getByTestId("paste-undo-ask").click();
  await p.getByTestId("paste-undo-go").click();
  await expect(toast(p)).toContainText("4개 되돌리기 완료");
  await expect(row(p, "성냥")).toHaveCount(0);
  await expect(p.getByTestId("paste-undo")).toHaveCount(0);
  await expect(p.getByTestId("lf-d")).toHaveValue("체력 +10.");
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("효과의 표 · 양식 받기 · 저장 안 한 고침이 있으면 막힘 · 남긴 것 알림", async ({ browser }) => {
  test.setTimeout(180_000);
  const g = await person(browser, GM);
  const p = g.page;
  await lists(p, "item");
  await p.getByTestId("list-paste").click();
  await box(p).fill("이름\t분류\t설명\n모둠 약\t소모품\t여럿이 나눠 먹는 약\n나눠 갖는 돌\t재료\t그냥 돌\n주워 둔 끈\t재료\t그냥 끈");
  await p.getByTestId("paste-go").click();
  await expect(toast(p)).toContainText("3줄 넣기 완료");
  await p.getByTestId("list-paste").click();
  await p.getByTestId("paste-table").selectOption({ label: "아이템 › 효과" });
  await box(p).fill("모둠 약\t체력 ±\t\t고른 여러 명\t2\t10\t바로\n모둠 약\t주스탯 ±\t힘\t고른 여러 명\t2\t1D6\tN턴 동안\t3\n모둠 약\t하늘 날기\t\t\t\t1");
  await expect(p.getByTestId("paste-sum")).toContainText("고칠 줄 1");
  await shot(p, "05-eff");
  const [file] = await Promise.all([p.waitForEvent("download"), p.getByTestId("paste-form").click()]);
  expect(file.suggestedFilename()).toMatch(/(\.xlsx|^download)$/);
  await p.getByTestId("paste-go").click();
  await expect(toast(p)).toContainText("2줄 넣기 완료");
  await row(p, "모둠 약").first().click();
  await p.getByTestId("list-tab-eff").click();
  await expect(p.getByTestId("world-lists")).toContainText("고른 여러 명");
  // 저장 안 한 고침
  await p.getByTestId("list-tab-base").click();
  await p.getByTestId("lf-d").fill("고치는 중");
  await p.getByTestId("list-paste").click();
  await expect(p.getByTestId("paste-busy")).toBeVisible();
  await box(p).fill("붕대\t체력 ±\t\t나\t\t1\t바로");
  await expect(p.getByTestId("paste-go")).toBeDisabled();
  await p.getByTestId("list-changes").click();
  await p.getByTestId("list-changes-dialog").getByRole("button", { name: /모두 되돌리기|되돌리기/ }).last().click();
  await expect(p.getByTestId("paste-busy")).toHaveCount(0);
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("준비: 참여자 둘 · 방 · 물건", async ({ browser }) => {
  const g = await person(browser, GM);
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("물결")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("조약돌")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "등불 아래", mode: "all", hidden: false, chars: [id["물결"], id["조약돌"]] }])).id;
  await door(g.page, "w_lab", [hall, "give", null]);
});

test("가방: 찾기와 분류 · 여러 개 사용(가득 차면 멈춤) · 여러 개 골라 버리기", async ({ browser }) => {
  test.setTimeout(240_000);
  const [a, v] = [await person(browser, M2), await person(browser, CO)];
  const p = a.page;
  await play(p);
  await play(v.page);
  // 찾기 — 이름 · 분류 단추
  const find = p.getByTestId("bag-find");
  await find.getByRole("searchbox").fill("붕");
  await expect(find).toContainText("개 찾음");
  await expect(slot(p, "붕대")).toBeVisible();
  await shot(p, "06-find");
  await find.getByRole("searchbox").fill("없는 물건");
  await expect(find).toContainText("찾는 아이템 없음");
  await find.getByRole("searchbox").fill("");
  // [전체]를 누르면 아래에 분류가 펼쳐져요
  await expect(find.getByRole("menu")).toHaveCount(0);
  await find.getByRole("button", { name: "분류: 전체" }).click();
  await expect(find.getByRole("menuitemradio").last()).toBeInViewport();
  await shot(p, "06b-cats");
  await find.getByRole("menuitemradio", { name: /재료/ }).click();
  await expect(find.getByRole("menu")).toHaveCount(0);
  await expect(slot(p, "붕대")).toHaveCount(0);
  await find.getByRole("button", { name: "분류: 재료" }).click();
  await find.getByRole("menuitemradio", { name: /전체/ }).click();
  // 여러 개 사용 — 주사위 없이 +10씩, 가득 차면 남은 것은 그대로
  const had = await count(p, "물결", "붕대");
  await findInBag(p, slot(p, "붕대"));
  await slot(p, "붕대").click();
  const picked = p.getByTestId("picked");
  if (await picked.getByTestId("use-n").count()) {
    await picked.getByTestId("use-n").getByRole("button", { name: "전부" }).click();
    await expect(picked.getByTestId("item-go")).toContainText("개 사용");
    await shot(p, "07-use-many");
  }
  await picked.getByTestId("item-go").click();
  await expect(toast(p)).toBeVisible();
  expect(await count(p, "물결", "붕대")).toBeLessThanOrEqual(had);
  // 여러 개 골라 버리기 — 중요 아이템은 못 골라요 · 확인 한 번
  await p.keyboard.press("Escape");
  if (await picked.count()) await picked.getByRole("button", { name: "아이템 닫기" }).click();
  await p.getByTestId("bag-find-bin").click();
  const cells = p.getByTestId("bag").getByRole("button", { name: /고르기$/ });
  const names = [await cells.nth(0).getAttribute("aria-label"), await cells.nth(1).getAttribute("aria-label")];
  await cells.nth(0).click();
  await cells.nth(1).click();
  await expect(p.getByTestId("drop-many-ask")).toHaveText("2칸 버리기");
  await p.getByTestId("drop-many-ask").click();
  await expect(p.getByTestId("drop-many")).toContainText("되돌릴 수 없음");
  await shot(p, "08-drop-many");
  const before = (await bagOf(p, "물결")).length;
  await p.getByTestId("drop-many-go").click();
  await expect(toast(p)).toContainText("2칸 버림");
  expect((await bagOf(p, "물결")).length, names.join()).toBe(before - 2);
  expect([...a.w.errors, ...a.w.csp]).toEqual([]);
});

test("고른 여러 명에게 한 번에 · 대화창에는 한 줄", async ({ browser }) => {
  test.setTimeout(180_000);
  const [g, a, b] = [await person(browser, GM), await person(browser, M2), await person(browser, CO)];
  // 모둠 약을 시작 아이템으로 넣고 처음 상태로 — 체력을 깎아 둬요
  const d = await door<{ gm_side: { rules: { items: unknown[] } } }>(g.page, "w_get", [world], false);
  const it = (await door<{ rows: { id: string }[] }>(g.page, "w_list_rows", [world, { kind: "item", q: "모둠 약", flt: "all", cat: "", page: 1, per: 8 }], false)).rows[0]!.id;
  await door(g.page, "w_save", [world, { items: { from: d.gm_side.rules.items, to: [{ item: it, n: 6 }] } }]);
  await door(g.page, "w_lab", [hall, "reset", id["물결"]]);
  await play(a.page);
  const p = a.page;
  await findInBag(p, slot(p, "모둠 약"));
  await slot(p, "모둠 약").click();
  await p.getByTestId("item-go").click();
  const who = p.getByTestId("picked").getByRole("button", { name: /물결|조약돌/ });
  await expect(p.getByTestId("item-go-many")).toBeDisabled();
  await who.nth(0).click();
  await who.nth(1).click();
  await expect(p.getByTestId("picked")).toContainText("2명까지 · 지금 2명");
  await shot(p, "09-many-who");
  // 체력은 둘 다 가득 — 걸린 버프가 사람마다 한 줄로 보여요
  await p.getByTestId("item-go-many").click();
  await expect.poll(() => count(p, "물결", "모둠 약")).toBe(5);
  const said = b.page.getByTestId("log").getByTestId("sys").filter({ hasText: "모둠 약" });
  await play(b.page);
  await expect(said).toContainText(/물결 힘 \+\d · 3턴 동안/);
  await expect(said).toContainText(/조약돌 힘 \+\d · 3턴 동안/);
  await shot(b.page, "09b-many-said");
  expect([...a.w.errors, ...a.w.csp]).toEqual([]);
});

test("받을 것: 확인은 누른 줄 바로 아래 · 여러 개 골라 버리기 / 창고의 찾기", async ({ browser }) => {
  test.setTimeout(180_000);
  const [g, a] = [await person(browser, GM), await person(browser, M2)];
  for (let i = 0; i < 2; i++) await door(g.page, "w_lab", [hall, "claim", id["물결"]]);
  const p = a.page;
  await play(p);
  await p.getByTestId("claims-open").click();
  const list = p.getByTestId("claim-list").getByRole("listitem");
  await expect(list.first()).toBeVisible();
  await list.first().getByRole("button", { name: /버리기$/ }).click();
  await expect(list.first().getByTestId("claim-ask")).toBeVisible();
  await shot(p, "10-claim-ask");
  await list.first().getByTestId("claim-ask").getByRole("button", { name: "취소" }).click();
  await expect(p.getByTestId("claim-ask")).toHaveCount(0);
  const n0 = await list.count();
  if (n0 > 1) {
    await p.getByTestId("claim-bin").click();
    await p.getByTestId("claim-pick").nth(0).click();
    await p.getByTestId("claim-pick").nth(1).click();
    await p.getByTestId("drop-many-ask").click();
    await shot(p, "11-claim-many");
    await p.getByTestId("drop-many-go").click();
    await expect(toast(p)).toContainText("2칸 버림");
    expect((await door<{ claims: unknown[] }>(p, "w_bag", [id["물결"]], false)).claims.length).toBe(n0 - 2);
  }
  expect([...a.w.errors, ...a.w.csp]).toEqual([]);
});

test("시스템 계정의 그림: 고르면 지문의 이름 옆에 작게 · 기본 마크면 없음", async ({ browser }) => {
  test.setTimeout(180_000);
  const [g, a] = [await person(browser, GM), await person(browser, null)];
  await door(g.page, "w_msg_send", [hall, { t: "acct" }, "등불이 하나씩 꺼진다."]);
  await play(a.page);
  const line = a.page.getByTestId("log").getByTestId("acct").filter({ hasText: "등불이 하나씩" });
  await expect(line).toBeVisible();
  await expect(line.getByRole("img")).toHaveCount(0);
  const p = g.page;
  await p.goto(`/b/${board}/${world}/edit?sec=people&sub=join`);
  await p.getByRole("button", { name: "고른 그림" }).click();
  await p.locator('input[type="file"]').first().setInputFiles({ name: "a.png", mimeType: "image/png", buffer: await sharp({ create: { width: 200, height: 200, channels: 3, background: "#c08030" } }).png().toBuffer() });
  const ok = p.getByRole("dialog").getByRole("button", { name: /^(이 그림으로|고르기|확인|넣기|저장|완료)/ }).last();
  if (await ok.isVisible().catch(() => false)) await ok.click();
  // [맞추기] — 얼굴 자리에 보일 곳
  await expect(p.getByTestId("set-sys-face").getByRole("img")).toBeVisible();
  await p.getByTestId("set-sys-fit").click();
  await shot(p, "12a-sysfit");
  await p.getByRole("dialog").getByRole("slider", { name: /확대/ }).fill("180");
  await p.getByRole("dialog").getByRole("button", { name: /^(이 그림으로|고르기|확인|넣기|저장|완료)/ }).last().click();
  await shot(p, "12b-sysset");
  await p.getByRole("button", { name: "저장", exact: true }).last().click();
  await expect(toast(p)).toContainText(/저장/);
  const face = (await door<{ world: { sys_face: { file: string; crop?: { zoom: number } } | null } }>(p, "w_play", [world], false)).world.sys_face;
  expect(face?.crop?.zoom ?? 0).toBeGreaterThan(100);
  await play(a.page);
  await expect(line.getByRole("img")).toBeVisible();
  await shot(a.page, "12-sysface");
  // GM이 글 쓰는 칸의 말하는 이에도 같은 그림
  await play(p);
  await expect(p.getByTestId("speaker").getByRole("img")).toBeVisible();
  await shot(p, "12c-speaker");
  expect([...a.w.errors, ...a.w.csp]).toEqual([]);
});

test("테마 넷 · PC와 폰: 붙여넣기 칸과 가방이 안 넘치고 · 누르는 자리 44px", async ({ browser }) => {
  test.setTimeout(300_000);
  const [g, gp, a] = [await person(browser, GM), await person(browser, GM, phone), await person(browser, M2, phone)];
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, at] of [[g.page, "pc"], [gp.page, "phone"]] as const) {
      await p.goto(`/b/${board}/${world}/lists?kind=item&it=paste`);
      await expect(p.getByTestId("paste-pane")).toBeVisible();
      await box(p).fill("이름\t분류\t설명\n등잔\t소모픔\t밝다\n기름\t재료\t미끄럽다");
      await expect(p.getByTestId("paste-sum")).toContainText("고칠 줄 1");
      await p.getByTestId("paste-rows").scrollIntoViewIfNeeded();
      await shot(p, `20-${style}-${at}`);
      expect(await fits(p), `${style} ${at}`).toBe(true);
      expect(await small(p, '[data-testid="paste-pane"]'), `${style} ${at}`).toEqual([]);
      expect(await p.getByTestId("paste-pane").evaluate((e) => e.scrollWidth <= e.clientWidth + 1), `${style} ${at} 옆으로`).toBe(true);
    }
    const p = a.page;
    await play(p);
    const open = p.getByTestId("status");
    if (!(await open.isVisible().catch(() => false))) await p.getByRole("button", { name: /상태/ }).first().click();
    await p.getByTestId("bag-find").scrollIntoViewIfNeeded();
    await p.getByTestId("bag-find").getByRole("button", { name: /^분류/ }).click();
    await expect(p.getByRole("menuitemradio").last()).toBeInViewport();
    await shot(p, `21-${style}-cats`);
    expect(await fits(p), `${style} 분류`).toBe(true);
    expect(await small(p, '[data-testid="bag-find"]'), `${style} 분류 칸`).toEqual([]);
    await p.keyboard.press("Escape");
    await p.getByTestId("bag-find-bin").click();
    await shot(p, `21-${style}-bag`);
    expect(await fits(p), `${style} 가방`).toBe(true);
    expect(await small(p, '[data-testid="bag-find"]'), `${style} 찾기`).toEqual([]);
    expect(await small(p, '[data-testid="drop-many"]'), `${style} 버리기`).toEqual([]);
  }
  expect([...g.w.errors, ...gp.w.errors, ...a.w.errors]).toEqual([]);
});
