import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { person, worldBoard } from "./helpers";

/**
 * 세계형 W9-②-나 화면 시험(진짜 서버) — 목록 관리의 나머지 열셋: 줄 · 조건 · 수치 조각 · 레벨과 단계마다의 칸 · 시간대별 표 · 미리보기 · 게시판과 유대 설정 · 폰, 그리고 만든 것이 플레이 화면에 그림까지 나오나.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w32-${name}.png`, fullPage: true });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-ls2-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, `${name} ${JSON.stringify(r).slice(0, 200)}`).toMatchObject({ ok: true });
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

/** 화면 밖으로 나간 것 · 칸 안에서 옆으로 밀리는 것(틀이 넘침을 가려서 fits만으로는 안 보여요) */
const wide = (page: Page) => page.locator("main").evaluate((root) => [...root.querySelectorAll<HTMLElement>("*")].flatMap((e) => {
  const r = e.getBoundingClientRect();
  if (!r.width || getComputedStyle(e).visibility === "hidden") return [];
  const side = ["auto", "scroll"].includes(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1;
  return r.right > window.innerWidth + 1 || side ? [`${e.tagName} ${(e.textContent || "").slice(0, 20)}`] : [];
}).slice(0, 5));


const KINDS = ["pet", "recipe", "explore", "gacha", "enemy", "tracker", "mpc", "quest", "training", "bond_stage", "farm", "facility", "ending"] as const;
const pick = async (page: Page, box: string, name: string, make = false) => {
  await page.getByTestId(box).getByRole("combobox").fill(name);
  if (make) await page.getByTestId("pick-make").click();
  else await page.getByRole("option", { name, exact: true }).click();
};
const seg = (page: Page, box: string, name: string) => page.getByTestId(box).getByRole("button", { name, exact: true }).click();
const tab = (page: Page, id: string) => page.getByTestId(`list-tab-${id}`).click();
const add = async (page: Page, kind: string, name: string) => {
  await page.getByTestId(`list-kind-${kind}`).click();
  await page.getByTestId("list-add").click();
  await page.getByTestId("lf-n").fill(name);
};
/** 네모 하나가 든 그림 — 늘어나면 사진에서 네모가 찌그러져 보여요 */
const png = (background: string, [width, height]: readonly [number, number] = [320, 240]) => {
  const s = Math.round(Math.min(width, height) / 2);
  return sharp({ create: { width, height, channels: 3, background } }).composite([{ input: { create: { width: s, height: s, channels: 3, background: "#ffffff" } }, gravity: "centre" }]).png().toBuffer();
};
const photo = async (page: Page, box: string, color: string, nth = 0, size?: readonly [number, number]) => {
  const f = page.getByTestId(box).nth(nth);
  await f.getByRole("button", { name: /고르기|올리기|넣기/ }).first().click();
  await page.locator('input[type="file"]').first().setInputFiles({ name: "a.png", mimeType: "image/png", buffer: await png(color, size) });
  const done = page.getByRole("dialog").getByRole("button", { name: /^(이 그림으로|고르기|확인|넣기|저장|완료)/ }).last();
  if (await done.isVisible().catch(() => false)) await done.click();
  await expect(f.locator("img, [role=img]").first()).toBeVisible();
};

const ON = ["explore", "battle", "craft", "farm", "shop", "quest", "base", "storage", "gacha", "bond", "letter", "endings", "pet", "growth", "gauge", "ailment"];
test("준비: 세계 · 시스템 켜기", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  board = await worldBoard(o.page, "목록을 보는 세계");
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "소금 사막", one: "우물이 마른 마을" }])).id;
  const d = await door<{ gm_side: { sys: Record<string, boolean> } }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { sys: { from: d.gm_side.sys, to: { ...d.gm_side.sys, ...Object.fromEntries(ON.map((k) => [k, true])) } } }]);
  await lists(g.page);
  for (const k of KINDS) await expect(g.page.getByTestId(`list-kind-${k}`), k).toBeVisible();
});

test("PC: 물건 묶음 — 레시피 · 탐색 표 · 뽑기 표 · 그 자리에서 이름만 만들기 · 한 번 뽑아 보기", async ({ browser }) => {
  const g = await person(browser, GM);
  const p = g.page;
  await lists(p);
  await add(p, "recipe", "소금 죽");
  await expect(p.getByTestId("list-fix")).toBeVisible();
  await pick(p, "lf-res", "묽은 죽", true);
  await tab(p, "mat");
  await p.getByTestId("lf-mats-add").click();
  await pick(p, "lf-mats-i", "굵은 소금", true);
  await p.getByTestId("lf-mats-c").fill("3");
  await tab(p, "how");
  await seg(p, "lf-where", "특정 시설");
  await pick(p, "lf-fac", "화덕", true);
  await expect(p.getByTestId("list-pv")).toContainText("굵은 소금 ×3");
  await shot(p, "01-recipe");
  await save(p);
  // 탐색 표 — 분류 전체 줄 · 최소 > 최대는 고칠 것 · 미리보기에서 한 번 뽑기
  await add(p, "explore", "마른 강바닥");
  await p.getByTestId("lf-rows-add").click();
  await pick(p, "lf-rows-ref", "굵은 소금");
  await p.getByTestId("lf-rows-min").fill("4");
  await p.getByTestId("lf-rows-min").blur();
  await expect(p.getByTestId("lf-rows")).toBeVisible();
  await expect(p.getByText("최소가 최대보다 큼")).toBeVisible();
  await expect(p.getByTestId("list-save")).toBeDisabled();
  await p.getByTestId("lf-rows-max").fill("6");
  await p.getByTestId("lf-rows-max").blur();
  await p.getByTestId("lf-rows-add").click();
  await p.getByTestId("lf-rows-ref").nth(1).getByRole("combobox").fill("소모품");
  await p.getByRole("option", { name: "소모품 전체" }).click();
  await p.getByTestId("pv-draw").getByRole("button").click();
  await expect(p.getByTestId("pv-draw")).toContainText(/\[얻기\] 찾은 것 — .+개/);
  await expect(p.getByTestId("list-pv")).toContainText("50%");
  await shot(p, "02-explore");
  await tab(p, "how");
  await expect(p.getByText("표의 이름과 비율은 참여자에게 비공개")).toBeVisible();
  // 뽑기 표
  await add(p, "gacha", "신기루 상자");
  await p.getByTestId("lf-rows-add").click();
  await pick(p, "lf-rows-i", "묽은 죽");
  await tab(p, "cost");
  await p.getByTestId("lf-ceil").getByRole("button").first().click();
  await expect(p.getByTestId("lf-ceilN")).toBeVisible();
  await shot(p, "03-gacha");
  await save(p);
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("PC: 전투 · 사람 묶음 — 공격력 조각 · 드롭 · 조건 줄 · 호감도 단계와 대사 · 완수 조건 · 게시판과 유대 설정", async ({ browser }) => {
  const g = await person(browser, GM);
  const p = g.page;
  await lists(p);
  await add(p, "enemy", "모래 벌레");
  await photo(p, "lf-pic", "#a8803c");
  await p.getByTestId("lf-atk-add").click();
  await p.getByTestId("lf-atk-v").nth(1).fill("4");
  await expect(p.getByTestId("list-pv")).toContainText("1D6 + 4 × 1번");
  await tab(p, "weak");
  await p.getByTestId("lf-weak-add").click();
  await p.getByTestId("lf-weak-x").selectOption({ index: 1 });
  await p.getByTestId("lf-drops-add").click();
  await pick(p, "lf-drops-ref", "코인");
  await p.getByTestId("lf-drops-max").fill("300");
  await p.getByTestId("lf-drops-max").blur();
  await expect(p.getByTestId("list-pv")).toContainText("코인 1 ~ 300 (100%)");
  await shot(p, "04-enemy");
  await add(p, "tracker", "발자국 없는 것");
  await p.getByTestId("lf-inT").fill("뒤에서 모래가 흘러내린다");
  await p.getByTestId("lf-conds-add").click();
  await p.getByTestId("lf-conds-what").selectOption("day");
  await p.getByTestId("lf-conds-val").fill("3");
  await expect(p.getByTestId("lf-conds-what").locator("option", { hasText: "화폐" }), "캐릭터를 보는 조건은 안 나와요").toHaveCount(0);
  await tab(p, "deal");
  await seg(p, "lf-deal", "싸울 수도 있음");
  await pick(p, "lf-foe", "모래 벌레");
  await shot(p, "05-tracker");
  // MPC — 표정 · 단계 · 그 단계의 대사 · 상점
  await add(p, "mpc", "물장수");
  await seg(p, "lf-pm", "+ 표정 여러 장");
  await photo(p, "lf-pic", "#3c6ea8");
  await p.getByTestId("lf-faces-add").click();
  await p.getByTestId("lf-faces-n").fill("웃음");
  await photo(p, "lf-faces-p", "#3ca86e");
  await shot(p, "06-mpc");
  await expect(p.getByTestId("list-tab-shop"), "상점을 켜기 전에는 탭이 없어요").toHaveCount(0);
  await tab(p, "can");
  await seg(p, "lf-cShop", "켬");
  await expect(p.getByTestId("list-tab-shop")).toBeVisible();
  await tab(p, "love");
  await seg(p, "lf-loveOn", "켬");
  await p.getByTestId("lf-stages-add").click();
  await p.getByTestId("lf-stages-n").fill("단골");
  await tab(p, "talk");
  await p.getByTestId("lf-lines-add").click();
  await p.getByTestId("lf-lines-t").fill("물 한 병 어때?");
  await p.getByTestId("lf-lines-add").click();
  await p.getByTestId("lf-lines-w").nth(1).selectOption({ label: '호감도 "단골"' });
  await p.getByTestId("lf-lines-t").nth(1).fill("늘 먹던 걸로?");
  await tab(p, "shop");
  await p.getByTestId("lf-sell-add").click();
  await pick(p, "lf-sell-i", "묽은 죽");
  await p.getByTestId("lf-sell-p").fill("7");
  await expect(p.getByTestId("list-pv")).toContainText("7 코인");
  await expect(p.getByTestId("pv-say")).toContainText("물 한 병 어때?");
  await shot(p, "07-mpcshop");
  await save(p);
  // 퀘스트 — 게시판을 만들고 거기에 걸어요
  await p.getByTestId("list-kind-quest").click();
  await p.getByTestId("list-cfg").click();
  await expect(p.getByTestId("list-pv")).toContainText("게시판 없음");
  await p.getByTestId("cfg-boards-add").click();
  await p.getByTestId("cfg-boards").getByLabel("게시판 이름").fill("우물가 게시판");
  await shot(p, "08-boards");
  await add(p, "quest", "물길 찾기");
  await seg(p, "lf-from", "게시판");
  await p.getByTestId("lf-board").selectOption({ label: "우물가 게시판" });
  await tab(p, "goal");
  await p.getByTestId("lf-goals-add").click();
  await p.getByTestId("lf-goals-k").selectOption("kill");
  await pick(p, "lf-goals-x", "모래 벌레");
  await p.getByTestId("lf-goals-c").fill("2");
  await tab(p, "rew");
  await p.getByTestId("lf-rewL-add").click();
  await pick(p, "lf-rewL-m", "물장수");
  await expect(p.getByTestId("list-pv")).toContainText("처치 모래 벌레 ×2");
  await shot(p, "09-quest");
  await add(p, "training", "모래 달리기");
  await tab(p, "cost");
  await seg(p, "lf-chk", "있음");
  await shot(p, "10-train");
  await p.getByTestId("list-kind-bond_stage").click();
  await p.getByTestId("list-cfg").click();
  await p.getByTestId("cfg-bond-name").fill("우정");
  await shot(p, "11-bondcfg");
  await add(p, "bond_stage", "길동무");
  await save(p);
  await p.getByTestId("list-kind-quest").click();
  await p.getByTestId("list-cfg").click();
  // 게시판 빼기 — 걸린 퀘스트가 있으면 누른 자리에서 바로 알려 주고, 아무것도 안 바뀌어요(저장이 막힐 일이 없어요)
  const cut = p.getByTestId("cfg-boards").getByRole("button", { name: /빼기/ });
  await cut.click();
  await expect(p.getByTestId("cfg-stop")).toContainText("빼기 불가");
  await expect(p.getByTestId("list-changes")).toHaveText("바뀐 것 없음");
  await shot(p, "12-boardstop");
  await p.getByTestId("cfg-stop").getByRole("button", { name: /물길 찾기/ }).click();
  await seg(p, "lf-from", "블록");
  await p.getByTestId("list-cfg").click();
  await cut.click();
  await expect(p.getByTestId("cfg-boards").getByLabel("게시판 이름"), "아직 저장 안 한 고침까지 보고 빼요").toHaveCount(0);
  await p.getByTestId("list-cfg-undo").click();
  await expect(p.getByTestId("cfg-boards").getByLabel("게시판 이름")).toHaveValue("우물가 게시판");
  await expect(p.getByTestId("list-fix")).toHaveCount(0);
  await cut.click();
  await save(p);
  // 지우기도 같아요 — 쓰는 곳이 있으면 〈쓰는 곳〉이 열리고 지움 표시가 안 돼요
  await p.getByTestId("list-kind-enemy").click();
  await row(p, "모래 벌레").click();
  await p.getByTestId("list-del").click();
  await expect(p.getByTestId("list-stop")).toContainText("쓰는 곳이 있어 삭제 불가");
  await expect(p.getByTestId("list-uses")).toContainText("발자국 없는 것");
  await expect(p.getByTestId("list-changes")).toHaveText("바뀐 것 없음");
  await shot(p, "12-delstop");
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("PC: 펫 · 거점 · 기록 묶음 — 단계마다 · 레벨마다 · 시간대마다 고칠 줄을 골라요 · 그림이 단계마다", async ({ browser }) => {
  const g = await person(browser, GM);
  const p = g.page;
  await lists(p);
  await add(p, "pet", "사막여우");
  await seg(p, "lf-role", "직접 공격");
  await photo(p, "lf-pic", "#d8a860");
  await tab(p, "grow");
  await p.getByTestId("lf-stages-add").click();
  await p.getByTestId("lf-stages-n").fill("새끼");
  await p.getByTestId("lf-stages-add").click();
  await p.getByTestId("lf-stages-n").nth(1).fill("다 자람");
  await p.getByTestId("lf-stages-a").nth(1).fill("50");
  await seg(p, "lf-byS", "켬");
  await p.getByTestId("lf-stages-pick").getByRole("button", { name: "2 · 다 자람" }).click();
  await p.getByTestId("lf-stages").getByTestId("lf-atk-v").fill("3");
  await expect(p.getByTestId("list-pv")).toContainText("직접 공격 3D6");
  await expect(p.getByTestId("list-pv")).toContainText("새끼 단계");
  await shot(p, "12-pet");
  // 시설 — 이미 이름만 만들어 둔 화덕을 채워요
  await p.getByTestId("list-kind-facility").click();
  await row(p, "화덕").click();
  await photo(p, "lf-pic", "#7a3c2a");
  await p.getByTestId("lf-maxLv").getByRole("button", { name: /늘리기|더|\+/ }).last().click();
  await tab(p, "lv");
  await p.getByTestId("lf-levels-pick").getByRole("button", { name: "2레벨" }).click();
  await p.getByTestId("lf-items-add").click();
  await expect(p.getByText("2레벨 · 비용 아이템 — 1번째 줄 아이템 — 비어 있음")).toBeVisible();
  await pick(p, "lf-items-i", "굵은 소금");
  await p.getByTestId("eff-new").click();
  await p.getByTestId("eff-win").getByTestId("eff-k").selectOption({ index: 1 });
  await p.getByTestId("eff-win").getByTestId("eff-v").fill("1");
  await p.getByTestId("eff-ok").click();
  await expect(p.getByTestId("list-pv")).toContainText("2레벨");
  await shot(p, "13-facility");
  await add(p, "farm", "선인장");
  await pick(p, "lf-seed", "선인장 씨앗", true);
  await tab(p, "stage");
  await p.getByTestId("lf-stages-add").click();
  await p.getByTestId("lf-stages-n").fill("싹");
  await p.getByTestId("lf-stages").getByLabel("시간 1").fill("0.5");
  await p.getByTestId("lf-stages").getByLabel("시간 1").blur();
  await photo(p, "lf-stages-p", "#3a8a4a");
  await tab(p, "care");
  await p.getByTestId("lf-yield-add").click();
  await pick(p, "lf-yield-i", "선인장 열매", true);
  await expect(p.getByTestId("list-pv")).toContainText("싹 0.5시간");
  await shot(p, "14-farm");
  await add(p, "ending", "비가 내리다");
  await photo(p, "lf-pic", "#5a7a9a");
  await p.getByTestId("lf-body").fill("마른 우물에 첫 빗방울이 떨어졌다.");
  await shot(p, "15-ending");
  await save(p);
  // 시간대를 켜면 탐색 표가 시간대마다 — 켤 때 지금 표가 복사돼요
  await door(p, "w_save", [world, { tzOn: { from: false, to: true }, tzN: { from: ["낮", "밤"], to: ["한낮", "밤"] } }]);
  await lists(p, "explore");
  await row(p, "마른 강바닥").click();
  {
    await seg(p, "lf-byTz", "켬");
    await p.getByTestId("lf-rowsT-pick").getByRole("button", { name: "밤" }).click();
    await expect(p.getByTestId("lf-rowsT").getByTestId("lf-rows-row")).toHaveCount(2);
    await p.getByTestId("lf-rowsT").getByRole("button", { name: /2번째 줄 빼기/ }).click();
    await expect(p.getByTestId("list-pv")).toContainText("밤 · 굵은 소금 4 ~ 6");
    await shot(p, "16-tz");
    await save(p);
  }
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

const char = (name: string) => ({ name, pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } });
test("연습실의 것도 고칠 것 0 · MPC와 시설에 그림을 넣으면 플레이 화면에 보여요 · 탐색 표는 나온 것만", async ({ browser }) => {
  const g = await person(browser, GM);
  const m = await person(browser, M2);
  const p = g.page;
  const w2 = (await door<{ id: string }>(p, "w_create", [{ board, name: "연습하는 사막", one: "해가 지지 않는 곳" }])).id;
  const d = await door<{ approve: string; spec: string }>(p, "w_get", [w2], false);
  await door(p, "w_save", [w2, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(p, "w_status", [w2, "prep", "live"]);
  await door(m.page, "w_char_make", [w2, null, char("이슬")]);
  const me = (await door<{ chars: { id: string; name: string }[] }>(p, "w_play", [w2], false)).chars[0]!.id;
  const room = (await door<{ id: string }>(m.page, "w_room_make", [w2, { name: "모래 언덕", mode: "all", hidden: false, chars: [me] }])).id;
  await door(p, "w_lab", [room, "places", null]);
  for (const kind of ["item", "skill", "coop_skill", "ailment", "threshold", "madness", "gauge", ...KINDS]) {
    const r = await door<{ rows: { n: string }[] }>(p, "w_list_rows", [w2, { kind, q: "", flt: "bad", cat: "", page: 1, per: 20 }], false);
    expect(r.rows.map((x) => x.n), `${kind} — 연습실이 만든 것`).toEqual([]);
  }
  await p.goto(`/b/${board}/${w2}/lists?kind=mpc`);
  await row(p, "상인 할머니").click();
  await seg(p, "lf-pm", "기본 1장");
  await photo(p, "lf-pic", "#b05a7a");
  await p.getByTestId("list-kind-facility").click();
  await row(p, "작업대").first().click();
  await photo(p, "lf-pic", "#5a7ab0");
  await save(p);
  const go = async (name: string) => {
    const at = await door<{ list: { id: string; name: string }[]; room: { place: string | null } | null }>(p, "w_places", [w2, room], false);
    await door(p, "w_move", [room, at.list.find((x) => x.name === name)!.id, at.room!.place, "gm"]);
  };
  await go("장터");
  await m.page.route(/youtube(-nocookie)?\.com|ytimg\.com/, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
  const entries = async () => (await door<{ rows?: { id: string; n: string }[]; list?: { id: string; n: string }[] } | { id: string; n: string }[]>(m.page, "w_entries", [room], false)) as unknown;
  const idOf = async (name: string) => { const x = JSON.stringify(await entries()); const at = x.indexOf(`"${name}"`); return /"id":"([^"]+)"/.exec(x.slice(x.lastIndexOf('{"id"', at)))![1]!; };
  await door(m.page, "w_press", [room, await idOf("상인 할머니"), me]);
  await m.page.goto(`/b/${board}/${w2}/play?r=${room}`);
  const say = m.page.getByTestId("log").getByTestId("acct").filter({ hasText: "어서 와" });
  await expect(say.getByRole("img", { name: /상인 할머니/ })).toBeVisible();
  await shot(m.page, "17-say");
  await m.page.getByTestId("log").getByRole("button", { name: /상점|열기|보기/ }).last().click();
  await expect(m.page.getByTestId("mpc-box").getByRole("img", { name: /상인 할머니/ })).toBeVisible();
  await shot(m.page, "18-mpcbox");
  await m.page.keyboard.press("Escape");
  await go("실험 마당");
  await door(m.page, "w_press", [room, await idOf("수풀을 헤집는다"), me]);
  await expect(m.page.getByTestId("log")).toContainText("찾은 것");
  await expect(m.page.getByTestId("log")).not.toContainText("우거진 수풀");
  await shot(m.page, "19-found");
  expect([...g.w.errors, ...g.w.csp, ...m.w.errors, ...m.w.csp]).toEqual([]);
});

test("그림: 세로 · 가로로 긴 그림도 안 늘어나요 · 모양과 자리를 골라요 · 배경은 PC와 폰 따로 / MPC: 표정과 산 뒤의 대사", async ({ browser }) => {
  const g = await person(browser, GM);
  const p = g.page;
  /** 보이는 비율이 원본과 다른(= 늘어난) 그림 — 잘라 보이는 것(object-fit: cover)은 괜찮아요 */
  const bent = (page: Page) => page.locator("main").evaluate((root) => [...root.querySelectorAll("img")].flatMap((i) => {
    const r = [i.clientWidth, i.clientHeight];
    if (!r[0] || !r[1] || !i.naturalWidth || getComputedStyle(i).objectFit !== "fill") return [];
    return Math.abs(r[0]! / r[1]! / (i.naturalWidth / i.naturalHeight) - 1) > 0.03 ? [`${i.closest("[data-testid]")?.getAttribute("data-testid")} ${r.join("x")} ← ${i.naturalWidth}x${i.naturalHeight}`] : [];
  }));
  /** 보이는 그림의 비율 — 원본 그대로면 그림, 모양을 골랐으면 잘라 보이는 칸 */
  const box = async (page: Page) => {
    const f = page.getByTestId("list-pv").getByTestId("fit-pic").first();
    const r = (await ((await f.getAttribute("data-fit")) === "orig" ? f.locator("img") : f).boundingBox())!;
    return r.width / r.height;
  };
  await lists(p, "ending");
  for (const [name, w, h] of [["좁은 문", 200, 900], ["긴 다리", 1200, 200]] as const) {
    await add(p, "ending", name);
    await p.getByTestId("lf-body").fill("모래가 멎었다.");
    await photo(p, "lf-pic", "#884444", 0, [w, h]);
    await expect(p.getByTestId("list-pv").getByTestId("fit-pic")).toBeVisible();
    await expect.poll(() => box(p)).toBeCloseTo(w / h, 0);
    expect(await bent(p), name).toEqual([]);
    await shot(p, `20-${w}x${h}`);
  }
  await seg(p, "lf-pic-shape", "세로 (3:4)");
  await expect.poll(() => box(p)).toBeCloseTo(3 / 4, 1);
  await p.getByTestId("lf-pic").getByRole("button", { name: /맞추기/ }).click();
  await expect(p.getByRole("dialog")).toBeVisible();
  await shot(p, "21-fit");
  await p.getByRole("dialog").getByRole("button", { name: /^(이 그림으로|고르기|확인|넣기|저장|완료)/ }).last().click();
  await shot(p, "22-tall");
  await add(p, "pet", "모래 여우");
  await photo(p, "lf-pic", "#cc9955", 0, [240, 900]);
  await seg(p, "lf-pic-shape", "정사각 (1:1)");
  await expect.poll(() => box(p)).toBeCloseTo(1, 1);
  await save(p);
  // MPC — 표정 고르기 · 산 뒤의 대사. 미리보기에도 그 표정이 나와요
  await p.getByTestId("list-kind-mpc").click();
  await row(p, "물장수").click();
  await tab(p, "talk");
  await p.getByTestId("lf-lines-face").first().selectOption({ label: "웃음" });
  await p.getByTestId("lf-lines-add").click();
  await p.getByTestId("lf-lines-w").nth(2).selectOption({ label: "물건을 샀을 때" });
  await p.getByTestId("lf-lines-t").nth(2).fill("또 들러 줘!");
  await p.getByTestId("lf-lines-face").nth(2).selectOption({ label: "웃음" });
  await expect(p.getByTestId("list-pv")).toContainText("또 들러 줘!");
  await shot(p, "23-face");
  await save(p);
  expect(await bent(p)).toEqual([]);
  // 폰에서도 안 늘어나고 안 넘쳐요
  await p.setViewportSize(phone);
  await lists(p, "ending");
  await row(p, "좁은 문").click();
  await p.getByRole("button", { name: "미리보기" }).click();
  await expect(p.getByTestId("list-pv").getByTestId("fit-pic")).toBeVisible();
  expect([await bent(p), await wide(p)]).toEqual([[], []]);
  await shot(p, "24-phone");
  // 세계 배경 — PC와 폰 화면에 따로
  await p.setViewportSize({ width: 1280, height: 900 });
  await p.goto(`/b/${board}/${world}/edit?sec=design&sub=back`);
  await photo(p, "set-bg", "#224466", 0, [900, 900]);
  await expect(p.getByTestId("world-backdrop").first()).toHaveAttribute("data-img", "1");
  await p.getByTestId("set-bg").getByRole("button", { name: /맞추기/ }).click();
  await expect(p.getByRole("dialog")).toContainText("폰 화면");
  await shot(p, "25-back");
  expect([...g.w.errors, ...g.w.csp]).toEqual([]);
});

test("모든 목록 × 모든 탭 — PC · 가운데 폭 · 폰에서 넘침 0 · 누르는 자리 · 미리보기", async ({ browser }) => {
  test.setTimeout(300_000);
  const [pc, mid, ph] = [await person(browser, GM), await person(browser, GM, { width: 1000, height: 760 }), await person(browser, GM, phone)];
  for (const [who, name] of [[pc, "pc"], [mid, "mid"], [ph, "phone"]] as const) {
    const p = who.page;
    for (const k of KINDS) {
      await lists(p, k);
      if (name !== "phone") await expect(p.getByTestId(`list-kind-${k}`), "왼쪽 목록에서 고른 종류가 보이는 곳에").toBeInViewport({ ratio: 0.95 });
      await p.getByTestId("list-row").first().click();
      await expect(p.getByTestId("lf-n")).toBeVisible();
      const tabs = await p.locator('[data-testid^="list-tab-"]').evaluateAll((l) => l.map((e) => (e as HTMLElement).dataset.testid!));
      for (const t of tabs) {
        await p.getByTestId(t).click();
        expect([await fits(p), await wide(p), await small(p, '[data-testid="world-lists"]')], `${name} ${k} ${t}`).toEqual([true, [], []]);
        if (name !== "mid") await shot(p, `k-${name}-${k}-${t.replace("list-tab-", "")}`);
      }
      if (name === "phone") {
        await p.getByTestId("gm-side-pv").click();
        await expect(p.getByTestId("list-pv")).toBeVisible();
        expect([await fits(p), await wide(p)], `${k} 미리보기`).toEqual([true, []]);
        await shot(p, `k-phone-${k}-pv`);
      }
    }
  }
  expect([...pc.w.errors, ...pc.w.csp, ...mid.w.errors, ...ph.w.errors]).toEqual([]);
});

const LOOKS = [["modern", "light", "teal"], ["sf", "rose", "teal"], ["gothic", "beige", "wine"], ["retro", "beige", "forest"]] as const;
test("세계의 테마 넷 × 라이트 · 다크 — 줄이 많은 칸도 넘침 0(PC · 폰)", async ({ browser }) => {
  test.setTimeout(300_000);
  const [pc, ph] = [await person(browser, GM), await person(browser, GM, phone)];
  for (const [style, pal, dark] of LOOKS) {
    const now = (await door<{ design: Record<string, unknown> }>(pc.page, "w_get", [world], false)).design;
    const to: Record<string, unknown> = { style, pal, dark: { pal: dark, cust: null } };
    await door(pc.page, "w_save", [world, Object.fromEntries(Object.entries(to).map(([k, v]) => [k, { from: now[k], to: v }]))]);
    for (const tone of ["light", "dark"] as const)
      for (const [who, name] of [[pc, "pc"], [ph, "phone"]] as const)
        for (const [k, t] of [["mpc", "shop"], ["facility", "lv"], ["quest", "goal"], ["tracker", "base"]] as const) {
          await who.page.evaluate((d) => (d ? localStorage.setItem("v2.world.dark", "1") : localStorage.removeItem("v2.world.dark")), tone === "dark");
          await lists(who.page, k);
          await expect(who.page.getByTestId("world-lists")).toHaveAttribute("data-tone", tone);
          await who.page.getByTestId("list-row").first().click();
          await tab(who.page, t);
          expect([await fits(who.page), await wide(who.page), await small(who.page, '[data-testid="world-lists"]')], `${style} ${tone} ${name} ${k}`).toEqual([true, [], []]);
          await shot(who.page, `t-${style}-${tone}-${name}-${k}`);
        }
  }
  expect([...pc.w.errors, ...pc.w.csp, ...ph.w.errors]).toEqual([]);
});
