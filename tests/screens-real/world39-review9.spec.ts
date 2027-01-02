import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 9단계 뒤 짧은 검토(프로젝트 문서 design/D11-review-9 3장)의 화면 시험(진짜 서버) — 세계 설정에서 서로 안 맞게 되던 두 조합:
 * ① 회복 스탯으로 골라져 있던 주스탯(처음 값 "지능")을 지운 뒤에도 회복 설정이 저장돼요 ② 정신력 상태를 끄면 시스템 〈정신력 · 광기〉도 같이 꺼져요.
 * 캐릭터가 없는 준비 중인 세계(주스탯 · 상태를 바꿀 수 있는 때)에서 봐요. 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

const OWNER = "pinecone";
const GM = "chestnut";
const phone = { width: 390, height: 844 };
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS}/w39-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-rv9s${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, `${name} ${JSON.stringify(r).slice(0, 200)}`).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
type Side = { rules: { stats: { id: string; n: string }[]; bars: { men: { on: boolean } } }; sys: { madness: boolean }; healSet: { hp: { who: string; stat: string } } };
const side = async (page: Page) => (await door<{ gm_side: Side }>(page, "w_get", [world], false)).gm_side;
const saveAll = async (page: Page) => {
  await page.getByTestId("world-save").click();
  await expect(page.getByTestId("world-changes")).toBeDisabled();
};
let board = "";
let world = "";

test("준비: 세계형 게시판 · 준비 중인 세계(캐릭터 없음)", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("검토 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "마른 우물", one: "두레박 소리만 남은 곳" }])).id;
  expect((await side(g.page)).healSet.hp.stat).toBe("s4");
});

test("주스탯 '지능'(회복 스탯의 처음 값)을 지운 뒤에도 회복 설정을 고쳐 저장할 수 있어요(PC · 폰)", async ({ browser }) => {
  const [g, gp] = [await person(browser, GM), await person(browser, GM, phone)];
  const p = g.page;
  await p.goto(`/b/${board}/${world}/edit?sec=chr&sub=stat`);
  await expect(p.getByTestId("world-settings")).toBeVisible();
  await p.getByRole("button", { name: "지능 지우기" }).click();
  await saveAll(p);
  expect((await side(p)).rules.stats.map((x) => x.n)).toEqual(["힘", "민첩", "관찰"]);
  // 회복 › 체력 — 고르는 칸에는 첫 주스탯이 보이고(놀 때도 그렇게 셈해요), "누가"만 바꿔 저장해요. 꺼 둔 오염도 · 정신력은 칸이 안 나와요
  await p.goto(`/b/${board}/${world}/edit?sec=sys&sub=heal`);
  await expect(p.getByTestId("set-heal-stat").getByRole("combobox")).toHaveValue("힘");
  await expect(p.getByTestId("set-heal-bar").getByRole("button")).toHaveCount(1);
  await p.getByTestId("set-heal-who").getByRole("button", { name: "페어만" }).click();
  await shot(p, "01-heal");
  await saveAll(p);
  await expect(p.getByTestId("world-settings")).not.toContainText("회복 스탯과 단계 주사위를 다시 골라 주세요");
  expect((await side(p)).healSet.hp.who).toBe("pair");
  // 폰에서도 같은 화면이 열리고 저장한 값이 그대로
  await gp.page.goto(`/b/${board}/${world}/edit?sec=sys&sub=heal`);
  await expect(gp.page.getByTestId("set-heal-who").getByRole("button", { name: "페어만" })).toHaveAttribute("aria-pressed", "true");
  expect(await gp.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  for (const x of [g, gp]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("정신력 상태를 끄면 시스템 〈정신력 · 광기〉도 같이 꺼져요 — 끄기 전에 알려 주고 · 저장한 뒤에도 그대로", async ({ browser }) => {
  const g = await person(browser, GM);
  const p = g.page;
  // 정신력을 켜고 → 시스템을 켜요
  await p.goto(`/b/${board}/${world}/edit?sec=chr&sub=bar`);
  await p.getByTestId("rule-bar").getByRole("button", { name: /정신력/ }).click();
  await p.getByTestId("rule-bar-on").click();
  await saveAll(p);
  await p.goto(`/b/${board}/${world}/edit?sec=sys&sub=on`);
  await p.getByTestId("set-sys-grp").getByRole("button", { name: /더 하기/ }).click();
  await p.getByTestId("set-sys-madness").click();
  await saveAll(p);
  expect(await side(p)).toMatchObject({ sys: { madness: true }, rules: { bars: { men: { on: true } } } });
  // 정신력을 끄는 칸에 안내 글 → 끄면 시스템도 같이 꺼진 채로 저장돼요
  await p.goto(`/b/${board}/${world}/edit?sec=chr&sub=bar`);
  await p.getByTestId("rule-bar").getByRole("button", { name: /정신력/ }).click();
  await expect(p.getByTestId("world-settings")).toContainText("끄면 시스템 › 켜기의 〈정신력 · 광기〉도 같이 꺼져요");
  await shot(p, "02-men");
  await p.getByTestId("rule-bar-on").click();
  await saveAll(p);
  expect(await side(p)).toMatchObject({ sys: { madness: false }, rules: { bars: { men: { on: false } } } });
  await p.goto(`/b/${board}/${world}/edit?sec=sys&sub=on`);
  await p.getByTestId("set-sys-grp").getByRole("button", { name: /더 하기/ }).click();
  await expect(p.getByTestId("set-sys-madness")).toBeDisabled();
  await expect(p.getByTestId("set-sys-madness")).toHaveAttribute("aria-checked", "false");
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});
