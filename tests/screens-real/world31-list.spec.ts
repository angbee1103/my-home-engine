import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { person, worldBoard } from "./helpers";

/**
 * 세계형 W9-②-가 화면 시험(진짜 서버) — 목록 관리: 새 항목 · 큰 효과 창 · 이름만 만들기 · 찾기와 쪽 · 쓰는 곳 · 지우기 막힘 · 겹침 창 · 목록 설정 · 폰에서 한 칸씩 · GM 메뉴.
 * 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

const OWNER = "pinecone";
const GM = "chestnut";
const M2 = "ginkgo";
const phone = { width: 390, height: 844 };
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS}/w31-${name}.png`, fullPage: true });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-lst-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
let board = "";
let world = "";
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
/** 누르는 자리가 작은 버튼(글 속의 것은 빼고) */
const small = (page: Page, sel: string) => page.locator(sel).evaluate((root) => [...root.querySelectorAll("button, select, input")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height < 40; }).map((e) => (e.textContent || e.getAttribute("aria-label") || e.tagName).slice(0, 20)));
const lists = async (page: Page, kind?: string) => {
  await page.goto(`/b/${board}/${world}/lists${kind ? `?kind=${kind}` : ""}`);
  await expect(page.getByTestId("world-lists")).toBeVisible();
};
const save = async (page: Page) => {
  await page.getByTestId("list-save").click();
  await expect(page.getByTestId("toast")).toContainText("저장 완료");
  await expect(page.getByTestId("list-changes")).toHaveText("바뀐 것 없음");
};
const row = (page: Page, name: string) => page.getByTestId("list-row").filter({ hasText: name });

test("준비: 세계 · 켤 시스템", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  board = await worldBoard(o.page, "목록을 보는 세계");
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "안개 낀 항구", one: "등대가 꺼진 밤" }])).id;
  const d = await door<{ gm_side: { sys: Record<string, boolean>; rules: { bars: Record<string, { on: boolean }> } } }>(g.page, "w_get", [world], false);
  const bars = d.gm_side.rules.bars;
  await door(g.page, "w_save", [world, { bars: { from: bars, to: { ...bars, men: { ...bars.men, on: true } } } }]);
  await door(g.page, "w_save", [world, { sys: { from: d.gm_side.sys, to: { ...d.gm_side.sys, gauge: true, ailment: true, madness: true, bond: true } } }]);
});

test("PC: GM 메뉴로 들어가 아이템을 만들고 · 효과 창에서 상태이상을 이름만 만들어요", async ({ browser }) => {
  const g = await person(browser, GM);
  const p = g.page;
  await p.goto(`/b/${board}/${world}/edit`);
  await p.getByTestId("gm-menu").getByRole("link", { name: "목록 관리" }).click();
  await expect(p.getByTestId("world-lists")).toBeVisible();
  await expect(p.getByText("아직 없음")).toBeVisible();
  await p.getByTestId("list-add").click();
  await expect(p.getByTestId("lf-n")).toHaveValue("새 아이템 1");
  await p.getByTestId("lf-n").fill("");
  await expect(p.getByTestId("list-fix")).toBeVisible();
  await expect(p.getByTestId("list-save")).toBeDisabled();
  await p.getByTestId("lf-n").fill("녹슨 갈고리");
  await p.getByTestId("lf-d").fill("바닷물에 삭은 갈고리");
  await shot(p, "01-item");
  // 효과 — 체력 + 상태이상(그 자리에서 이름만)
  await p.getByTestId("list-tab-eff").click();
  await p.getByTestId("eff-new").click();
  const w = p.getByTestId("eff-win");
  await w.getByTestId("eff-k").selectOption("hp");
  await expect(w.getByTestId("eff-ok")).toBeDisabled();
  await w.getByTestId("eff-sign").selectOption("-1");
  await w.getByTestId("eff-v").fill("5");
  await w.getByTestId("eff-part-add").click();
  await w.getByTestId("eff2-kind").selectOption("dice");
  await w.getByTestId("eff2-v").fill("1");
  await expect(w.getByTestId("eff-sum")).toContainText("적용 결과: 체력 −5 − 1d6");
  await shot(p, "02-effwin");
  await w.getByTestId("eff-ok").click();
  await p.getByTestId("eff-new").click();
  await w.getByTestId("eff-k").selectOption("ail_add");
  await w.getByTestId("eff-pick").getByRole("combobox").fill("파상풍");
  await w.getByTestId("pick-make").click();
  await expect(w.getByTestId("eff-sum")).toContainText("파상풍 걸기");
  await w.getByTestId("eff-ok").click();
  await expect(p.getByTestId("eff-row")).toHaveCount(2);
  await expect(p.getByTestId("list-changes")).toHaveText("바뀐 것 2개");
  await shot(p, "03-effects");
  await save(p);
  await expect(p.getByTestId("lf-n"), "저장해도 고치던 항목이 열려 있어요").toHaveValue("녹슨 갈고리");
  // 덜 채운 상태이상
  await p.getByTestId("list-kind-ailment").click();
  await expect(row(p, "파상풍")).toContainText("덜 채움");
  await row(p, "파상풍").click();
  await p.getByTestId("list-draft").getByRole("button").click();
  await expect(p.getByTestId("list-fix"), "비어 있는 표시 글자가 고칠 것이 돼요").toBeVisible();
  await p.getByTestId("lf-mark").fill("파");
  await p.getByTestId("lf-stack").getByRole("button", { name: "세짐" }).click();
  await p.getByTestId("list-tab-cure").click();
  await p.getByTestId("lf-cureI-add").click();
  await p.getByTestId("lf-cureI").getByRole("combobox").fill("소독");
  await p.getByTestId("pick-make").click();
  await shot(p, "04-ail");
  await save(p);
  // 쓰는 곳 · 지우기 막힘
  await p.getByTestId("list-tab-uses").click();
  await expect(p.getByTestId("list-uses")).toContainText("아이템 · 녹슨 갈고리");
  await p.getByTestId("list-del").click();
  await p.getByTestId("list-save").click();
  await expect(p.getByTestId("toast")).toContainText("쓰는 곳이 있어 삭제 불가");
  await expect(p.getByTestId("list-changes")).toHaveText("바뀐 것 없음");
  await p.getByTestId("list-uses").getByRole("button", { name: /녹슨 갈고리/ }).click();
  await expect(p.getByTestId("lf-n")).toHaveValue("녹슨 갈고리");
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("PC: 나머지 목록 · 총과 탄환 · 그림 · 목록 설정 · 찾기와 쪽", async ({ browser }) => {
  const g = await person(browser, GM);
  const p = g.page;
  await lists(p, "gauge");
  await p.getByTestId("list-add").click();
  await p.getByTestId("lf-n").fill("허기");
  await p.getByTestId("lf-when").getByRole("button", { name: "실제 N시간마다" }).click();
  await p.getByTestId("lf-fill-add").click();
  await p.getByTestId("lf-fill").getByRole("combobox").fill("소모품");
  await p.getByRole("option", { name: "소모품 전체" }).click();
  await shot(p, "05-gauge");
  await p.getByTestId("list-kind-madness").click();
  await p.getByTestId("list-add").click();
  await p.getByTestId("lf-n").fill("파도 소리");
  await p.getByTestId("lf-t").fill("귓속에서 파도가 쳐요");
  await p.getByTestId("list-cfg").click();
  await p.getByTestId("cfg-when").getByRole("button", { name: "둘 다" }).click();
  await p.getByTestId("list-kind-threshold").click();
  await p.getByTestId("list-add").click();
  await p.getByTestId("lf-t").fill("숨이 가빠지기 시작해요");
  await expect(p.getByTestId("list-row").first()).toContainText("체력 30 ↓ 숨이 가빠지기 시작해요");
  await p.getByTestId("list-kind-coop_skill").click();
  await p.getByTestId("list-add").click();
  await p.getByTestId("lf-n").fill("함께 노 젓기");
  await p.getByTestId("list-tab-eff").click();
  await p.getByTestId("eff-new").click();
  await p.getByTestId("eff-win").getByTestId("eff-k").selectOption("hp");
  await p.getByTestId("eff-win").getByTestId("eff-v").fill("10");
  await p.getByTestId("eff-ok").click();
  await shot(p, "06-coop");
  await save(p);
  // 분류를 더하고 탄환 → 총
  await p.getByTestId("list-kind-item").click();
  await p.getByTestId("list-cfg").click();
  for (const [name, m] of [["총기", "gun"], ["총알", "ammo"]] as const) {
    await p.getByTestId("cfg-cats-add").click();
    const li = p.getByTestId("cfg-cats").locator("li").last();
    await li.getByLabel("분류 이름").fill(name);
    await li.getByTestId("cfg-m").selectOption(m);
  }
  await shot(p, "07-cfg");
  await p.getByTestId("list-add").click();
  await p.getByTestId("lf-n").fill("신호총");
  await p.getByTestId("lf-cat").selectOption({ label: "총기" });
  await p.getByTestId("list-tab-eff").click();
  await p.getByTestId("lf-gun.am").getByRole("combobox").fill("조명탄");
  await p.getByTestId("pick-make").click();
  await expect(p.getByTestId("lf-gun.am")).toContainText("조명탄");
  await shot(p, "08-gun");
  // 그림
  await p.getByTestId("list-tab-base").click();
  await p.getByTestId("lf-pic").getByRole("button", { name: /고르기|올리기|넣기/ }).first().click();
  await p.locator('input[type="file"]').first().setInputFiles({ name: "a.png", mimeType: "image/png", buffer: await sharp({ create: { width: 320, height: 240, channels: 3, background: "#7a5a3a" } }).png().toBuffer() });
  const done = p.getByRole("dialog").getByRole("button", { name: /^(이 그림으로|고르기|확인|넣기|저장|완료)/ }).last();
  if (await done.isVisible().catch(() => false)) await done.click();
  await expect(p.getByTestId("lf-pic").locator("img, [role=img]").first()).toBeVisible();
  await save(p);
  await shot(p, "09-pic");
  // 많은 항목 — 쪽 · 찾기
  const base = { cat: "c3", rar: "r1", pic: null, d: "", say: "", eff: [], when: "any", stack: 10, noSell: false, buy: null, sell: null, give: true };
  await door(p, "w_list_save", [world, { cfg: {}, items: Array.from({ length: 12 }, (_, i) => ({ id: `tmp-many${i}`, kind: "item", n: `조개껍데기 ${i + 1}`, d: base, rev: 0, draft: false, hidden: false })) }]);
  await lists(p, "item");
  await expect(p.getByTestId("list-row")).toHaveCount(8);
  await p.getByTestId("pager").getByRole("button", { name: "다음 쪽" }).click();
  await expect(p.getByTestId("list-row")).not.toHaveCount(0);
  await p.getByTestId("list-q").fill("껍데기 12");
  await expect(p.getByTestId("list-row")).toHaveCount(1);
  await p.getByTestId("list-q").fill("");
  await p.getByTestId("list-flt").selectOption("draft");
  await expect(row(p, "조명탄")).toBeVisible();
  // 바뀐 것이 있는 채로 떠나려 하면 물어요
  await row(p, "조명탄").click();
  await p.getByTestId("lf-n").fill("붉은 조명탄");
  await p.getByTestId("gm-menu").getByRole("link", { name: "세계 설정" }).click();
  await expect(p.getByTestId("world-leave")).toBeVisible();
  await p.getByTestId("world-leave").getByRole("button").first().click();
  await p.getByTestId("list-changes").click();
  await p.getByTestId("list-changes-dialog").getByRole("button", { name: "모두 되돌리기" }).click();
  await expect(p.getByTestId("lf-n")).toHaveValue("조명탄");
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("두 GM이 같은 항목을 고치면 물어요 · 참여자에게는 없는 화면", async ({ browser }) => {
  const g = await person(browser, GM);
  const m = await person(browser, M2);
  await m.page.goto(`/b/${board}/${world}/lists`);
  await expect(m.page.getByTestId("world-lists")).toHaveCount(0);
  const members = await door<{ id: string; nickname?: string }[]>(g.page, "w_member_pick", [world], false);
  const me = await door<{ id: string }>(m.page, "get_viewer", [], false);
  expect(members.some((x) => x.id === me.id)).toBe(true);
  await door(g.page, "w_cogm_set", [world, me.id, true]);
  for (const p of [g.page, m.page]) {
    await lists(p, "item");
    await p.getByTestId("list-q").fill("신호총");
    await row(p, "신호총").click();
    await expect(p.getByTestId("lf-n")).toHaveValue("신호총");
  }
  await m.page.getByTestId("lf-n").fill("낡은 신호총");
  await save(m.page);
  await g.page.getByTestId("lf-n").fill("새 신호총");
  await g.page.getByTestId("list-save").click();
  const c = g.page.getByTestId("list-clash");
  await expect(c).toContainText("낡은 신호총");
  await expect(c).toContainText("새 신호총");
  await expect(c.getByTestId("list-clash-go")).toBeDisabled();
  await shot(g.page, "10-clash");
  await c.getByRole("button", { name: "내 값으로 덮기" }).click();
  await c.getByTestId("list-clash-go").click();
  await expect(g.page.getByTestId("toast")).toContainText("저장 완료");
  await expect(g.page.getByTestId("lf-n")).toHaveValue("새 신호총");
});

test("폰: 종류 → 목록 → 고치는 칸 · 가로로 안 넘쳐요 · 누르는 자리", async ({ browser }) => {
  const g = await person(browser, GM, phone);
  const p = g.page;
  await lists(p);
  await expect(p.getByTestId("list-kind-item")).toBeVisible();
  await expect(p.getByTestId("list-q")).toBeHidden();
  await shot(p, "p1-kinds");
  await p.getByTestId("list-kind-item").click();
  await expect(p.getByTestId("list-row")).toHaveCount(6);
  await shot(p, "p2-list");
  await p.getByTestId("list-q").fill("갈고리");
  await row(p, "녹슨 갈고리").click();
  await expect(p.getByTestId("lf-n")).toHaveValue("녹슨 갈고리");
  expect([await fits(p), await small(p, '[data-testid="world-lists"]')]).toEqual([true, []]);
  await shot(p, "p3-edit");
  await p.getByTestId("list-tab-eff").click();
  await p.getByTestId("eff-row-edit").first().click();
  expect([await fits(p), await small(p, '[data-testid="eff-win"]')]).toEqual([true, []]);
  await shot(p, "p4-eff");
  await p.getByTestId("eff-win").getByRole("button", { name: "그만두기" }).click();
  // 폰의 미리보기는 [미리보기]를 눌러서
  await expect(p.getByTestId("list-pv")).toBeHidden();
  await p.getByTestId("gm-side-pv").click();
  await expect(p.getByTestId("list-pv")).toContainText("녹슨 갈고리");
  expect([await fits(p), await small(p, '[data-testid="world-lists"]')]).toEqual([true, []]);
  await shot(p, "p5-pv");
  await p.getByTestId("gm-menu-open").click();
  await expect(p.getByTestId("gm-menu").getByRole("link", { name: "세계 설정" })).toBeVisible();
  await p.keyboard.press("Escape");
  await p.getByRole("button", { name: "목록으로" }).click();
  await expect(p.getByTestId("list-q")).toBeVisible();
  await p.getByRole("button", { name: "종류로" }).click();
  await expect(p.getByTestId("list-kind-ailment")).toBeVisible();
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

/** 화면 밖으로 나간 것 · 칸 안에서 옆으로 밀리는 것(틀이 넘침을 가려서 fits만으로는 안 보여요) */
const wide = (page: Page) => page.locator("main").evaluate((root) => [...root.querySelectorAll<HTMLElement>("*")].flatMap((e) => {
  const r = e.getBoundingClientRect();
  if (!r.width || getComputedStyle(e).visibility === "hidden") return [];
  const side = ["auto", "scroll"].includes(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1;
  return r.right > window.innerWidth + 1 || side ? [`${e.tagName} ${(e.textContent || "").slice(0, 20)}`] : [];
}).slice(0, 5));

/** 세계의 테마 · 색 · 라이트 / 다크가 GM 화면에도 그대로(확정 2026-12-29 — D11-W9-2 13장) */
const LOOKS = [["modern", "light", "teal"], ["sf", "rose", "teal"], ["gothic", "beige", "wine"], ["retro", "beige", "forest"]] as const;
test("세계의 테마 넷 × 라이트 · 다크가 목록 관리와 세계 설정에 그대로 · 화면을 꽉 채워요 · 넘침 0(PC · 가운데 폭 · 폰)", async ({ browser }) => {
  const [pc, mid, ph] = [await person(browser, GM), await person(browser, GM, { width: 1000, height: 760 }), await person(browser, GM, phone)];
  const root = (page: Page, id: string) => page.getByTestId(id);
  const bg = (page: Page, id: string) => root(page, id).evaluate((e) => getComputedStyle(e).getPropertyValue("--w-bg").trim());
  for (const [style, pal, dark] of LOOKS) {
    const now = (await door<{ design: Record<string, unknown> }>(pc.page, "w_get", [world], false)).design;
    const to: Record<string, unknown> = { style, pal, dark: { pal: dark, cust: null } };
    await door(pc.page, "w_save", [world, Object.fromEntries(Object.entries(to).map(([k, v]) => [k, { from: now[k], to: v }]))]);
    for (const tone of ["light", "dark"] as const)
      for (const [who, name] of [[pc, "pc"], [mid, "mid"], [ph, "phone"]] as const) {
        const at = `${style} ${tone} ${name}`;
        await who.page.evaluate((d) => (d ? localStorage.setItem("v2.world.dark", "1") : localStorage.removeItem("v2.world.dark")), tone === "dark");
        await lists(who.page, "item");
        await expect(root(who.page, "world-lists")).toHaveAttribute("data-tone", tone);
        await expect(root(who.page, "world-lists")).toHaveAttribute("data-style", style);
        await row(who.page, "녹슨 갈고리").first().click();
        await expect(who.page.getByTestId("lf-n")).toHaveValue("녹슨 갈고리");
        const color = await bg(who.page, "world-lists");
        expect([await fits(who.page), await wide(who.page), await small(who.page, '[data-testid="world-lists"]')], at).toEqual([true, [], []]);
        await shot(who.page, `t-${style}-${tone}-${name}-list`);
        await who.page.goto(`/b/${board}/${world}/edit`);
        await expect(root(who.page, "world-settings")).toHaveAttribute("data-tone", tone);
        expect(await bg(who.page, "world-settings"), at).toBe(color);
        expect([await fits(who.page), await wide(who.page)], at).toEqual([true, []]);
        await shot(who.page, `t-${style}-${tone}-${name}-set`);
      }
  }
  // 여기서 바꿔도 이 기기의 플레이 화면과 같은 자리에 남아요
  await pc.page.getByTestId("world-tint").click();
  await expect(root(pc.page, "world-settings")).toHaveAttribute("data-tone", "light");
  expect(await pc.page.evaluate(() => localStorage.getItem("v2.world.dark"))).not.toBe("1");
  expect([...pc.w.errors, ...pc.w.csp, ...mid.w.errors, ...ph.w.errors]).toEqual([]);
});
