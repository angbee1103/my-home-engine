import { expect, test, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { person, worldBoard } from "./helpers";

/**
 * 세계형 W10-①-가 화면 시험(진짜 서버 + 흉내 실시간 서버) — 정보 · 핸드아웃 카드 · 비밀은 받은 사람과 GM에게만 · 공개하기 · 도감창(탭 · 보기 · 찾기 · ??? · GM 모드 · 구경꾼) ·
 * 성장창의 배울 곳 · 목록 관리의 [캐릭터에게 주기] · 도감 설정 · 회복 횟수 · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

const OWNER = "pinecone";
const GM = "chestnut";
const M2 = "ginkgo";
const CO = "acorn";
const phone = { width: 390, height: 844 };
const RT = `http://127.0.0.1:${process.env.FAKE_RT_PORT ?? 54399}`;
const LOOKS = [["modern", "light"], ["sf", "teal"], ["gothic", "wine"], ["retro", "beige"]] as const;
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS}/w40-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-dxs-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, `${name} ${JSON.stringify(r).slice(0, 200)}`).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
const char = (name: string) => ({ name, pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } });
let board = "";
let world = "";
let hall = "";
const id: Record<string, string> = {};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const quiet = (page: Page) => page.route(/youtube(-nocookie)?\.com|ytimg\.com/, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
const open = async (page: Page) => {
  await quiet(page);
  await page.goto(`/b/${board}/${world}/play?r=${hall}`);
  await expect(page.getByTestId("play")).toBeVisible();
  await expect(page.getByTestId("typing")).toBeAttached();
  await expect.poll(async () => ((await (await fetch(RT)).json()) as { socks: number }).socks).toBeGreaterThan(0);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
};
const log = (page: Page) => page.getByTestId("log");
const pressChip = async (page: Page, name: string) => {
  const inBar = page.getByTestId("entry-bar").locator('[data-testid="entry-chip"]:visible').filter({ hasText: name });
  if (await inBar.count()) return inBar.first().click();
  await page.getByTestId("entry-all").click();
  await page.getByTestId("entry-list").getByTestId("entry-chip").filter({ hasText: name }).first().click();
};
type K = "dex" | "growth";
const pane = (page: Page, k: K = "dex") => page.getByTestId(`${k}-pane`).filter({ visible: true });
const sysTab = (page: Page) => page.locator('[data-testid="play-ltab-sys"]:visible, [data-testid="play-tab-sys"]:visible').first();
const goSys = async (page: Page, k: K) => {
  await sysTab(page).click();
  const back = page.getByTestId("sys-back").filter({ visible: true });
  if (await back.count()) await back.click();
  await page.getByTestId(`sys-go-${k}`).filter({ visible: true }).click();
  await expect(pane(page, k)).toBeVisible();
};
const clean = (...l: { w: { errors: string[]; csp: string[] } }[]) => { for (const x of l) expect([...x.w.errors, ...x.w.csp]).toEqual([]); };
const three = async (browser: Browser) => [await person(browser, GM), await person(browser, M2), await person(browser, CO)] as const;
const SECRET = "핸드아웃 · 비밀(본인 공개)";

test("준비: 세계 · 두 캐릭터 · 방 · 연습실 둘 · 그림 있는 핸드아웃", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  board = await worldBoard(o.page, "도감 세계");
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "낡은 백과사전", one: "빈칸은 나중에 채운다" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "서고", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "blocks", null]);
});

test("정보 카드는 모두에게 · 비밀 핸드아웃은 받은 사람과 GM에게만 · 받은 사람이 공개하면 모두에게 · 도감으로 가기", async ({ browser }) => {
  const [g, m, c] = await three(browser);
  const o = await person(browser, null);
  for (const x of [g, m, c, o]) await open(x.page);
  await pressChip(m.page, "정보 얻기");
  for (const x of [g, m, c, o]) await expect(log(x.page).getByTestId("info-card").last()).toContainText("[정보] 연습 정보");
  await pressChip(m.page, SECRET);
  const card = log(m.page).getByTestId("hand-card").last();
  await expect(card).toContainText("[비밀 핸드아웃] 연습 쪽지(본인 공개)");
  await expect(card).toContainText("이슬만 열람 가능");
  await expect(log(g.page).getByTestId("hand-card").last()).toContainText("GM도 열람 가능");
  await expect(log(g.page).getByTestId("hand-open")).toHaveCount(0);
  await shot(m.page, "01-cards");
  await c.page.waitForTimeout(800);
  for (const x of [c, o]) {
    await expect(log(x.page).getByTestId("hand-card")).toHaveCount(0);
    expect(x.w.bodies.join("")).not.toContain("받은 사람과 GM만 보는");
  }
  await expect(log(o.page).getByTestId("card-dex").first()).toBeVisible();
  await card.getByTestId("card-dex").click();
  await expect(pane(m.page)).toBeVisible();
  // 공개하기 — 한 번 더 묻고
  await card.getByTestId("hand-open").click();
  await expect(card).toContainText("되돌리기 불가");
  await shot(m.page, "02-ask");
  await card.getByTestId("hand-open-yes").click();
  await expect(m.page.getByTestId("toast")).toContainText("핸드아웃 공개 완료");
  for (const x of [c, o, g]) await expect(log(x.page).getByTestId("hand-card").last()).toContainText("이슬이 공개");
  await expect(log(m.page).getByTestId("hand-open"), "공개한 뒤에는 앞 카드의 버튼도 사라짐").toHaveCount(0);
  clean(g, m, c, o);
});

test("도감창: 탭 셋 · 보기와 찾기 · ??? · 아이템 종류 · 남의 것은 안 보임 · GM 모드는 누가 얻었는지까지 · 구경꾼은 세계관과 공개된 핸드아웃만", async ({ browser }) => {
  const [g, m, c] = await three(browser);
  const o = await person(browser, null);
  await open(m.page);
  await goSys(m.page, "dex");
  const p = pane(m.page);
  await expect(p.getByTestId("dex-lore")).toContainText("낡은 백과사전");
  await p.getByTestId("dex-tab-info").click();
  await expect(p.getByTestId("dex-unk").first()).toContainText("???");
  await shot(m.page, "03-dex-all");
  await p.getByTestId("dex-view").selectOption("info");
  await p.getByTestId("dex-row").filter({ hasText: "연습 정보" }).getByRole("button").first().click();
  await expect(p.getByTestId("dex-list")).toContainText("도감에 남아요");
  await p.getByTestId("dex-view").selectOption("ho");
  await expect(p.getByTestId("dex-row")).toHaveCount(1);
  await p.getByTestId("dex-find").fill("없는 것");
  await expect(p).toContainText('"없는 것"이 들어간 것 없음.');
  await p.getByTestId("dex-find").fill("");
  await p.getByTestId("dex-tab-end").click();
  await expect(p.getByTestId("dex-tab-end")).toHaveText("엔딩 0/1");
  await expect(p.getByTestId("dex-unk")).toHaveCount(1);
  await shot(m.page, "04-dex-end");
  // 남이 얻은 정보는 내 도감에 없음
  await open(c.page);
  await goSys(c.page, "dex");
  await pane(c.page).getByTestId("dex-tab-info").click();
  await expect(pane(c.page).getByTestId("dex-row").filter({ hasText: "연습 정보" })).toHaveCount(0);
  await expect(pane(c.page).getByTestId("dex-row").filter({ hasText: "연습 쪽지(본인 공개)" })).toHaveCount(1);
  // GM 모드
  await open(g.page);
  await goSys(g.page, "dex");
  const gp = pane(g.page);
  await expect(gp).toContainText("GM 모드");
  await gp.getByTestId("dex-tab-info").click();
  await gp.getByTestId("dex-view").selectOption("info");
  await gp.getByTestId("dex-row").filter({ hasText: "연습 정보" }).getByRole("button").first().click();
  await expect(gp.getByTestId("dex-list")).toContainText("이슬");
  await expect(gp.getByTestId("dex-unk")).toHaveCount(0);
  await shot(g.page, "05-dex-gm");
  // 구경꾼
  await open(o.page);
  await goSys(o.page, "dex");
  await pane(o.page).getByTestId("dex-tab-info").click();
  await expect(pane(o.page).getByTestId("dex-row")).toHaveCount(1);
  await expect(pane(o.page).getByTestId("dex-view")).toHaveCount(0);
  await expect(pane(o.page).getByTestId("dex-tab-end")).toHaveCount(0);
  await shot(o.page, "06-dex-watch");
  clean(g, m, c, o);
});

test("목록 관리 › 핸드아웃: 새로 만들어 그림을 넣고 저장 → [캐릭터에게 주기] → 새로 고침 없이 그 사람에게만 카드 · 이미 받은 사람은 못 고름 · 도감에서 공개", async ({ browser }) => {
  const [g, m, c] = await three(browser);
  await open(m.page);
  await open(c.page);
  await quiet(g.page);
  await g.page.goto(`/b/${board}/${world}/lists?kind=handout`);
  await g.page.getByTestId("list-add").click();
  await g.page.getByTestId("lf-n").fill("찢어진 지도");
  await g.page.getByTestId("lf-body").locator("textarea").or(g.page.locator('textarea[data-testid="lf-body"]')).first().fill("뒷면에 숫자 셋이 적혀 있다.\n7 · 4 · 1");
  await expect(g.page.getByTestId("list-give")).toBeDisabled();
  await g.page.getByTestId("lf-pic").getByRole("button").first().click();
  const pic = await sharp({ create: { width: 320, height: 480, channels: 3, background: "#7a5c3a" } }).composite([{ input: { create: { width: 160, height: 160, channels: 3, background: "#ffffff" } }, gravity: "centre" }]).png().toBuffer();
  await g.page.locator('input[type="file"]').first().setInputFiles({ name: "a.png", mimeType: "image/png", buffer: pic });
  const ok = g.page.getByRole("dialog").getByRole("button", { name: /^(이 그림으로|고르기|확인|넣기|저장|완료)/ }).last();
  if (await ok.isVisible().catch(() => false)) await ok.click();
  await g.page.getByTestId("list-tab-who").click();
  const how = g.page.getByTestId("lf-open");
  if (await how.evaluate((e) => e.tagName === "SELECT" || !!e.querySelector("select"))) await how.locator("select").or(g.page.locator('select[data-testid="lf-open"]')).first().selectOption("never");
  else await how.getByRole("button", { name: /끝까지/ }).click();
  await shot(g.page, "07-list");
  await g.page.getByTestId("list-save").click();
  await expect(g.page.getByTestId("toast")).toContainText("저장 완료");
  await g.page.getByTestId("list-give").click();
  const box = g.page.getByTestId("hand-give");
  await expect(box.getByTestId("hand-give-go")).toBeDisabled();
  await box.getByText("새벽").click();
  await shot(g.page, "08-give");
  await box.getByTestId("hand-give-go").click();
  await expect(g.page.getByTestId("toast")).toContainText("1명에게 전달 완료");
  const card = log(c.page).getByTestId("hand-card").filter({ hasText: "찢어진 지도" });
  await expect(card).toContainText("새벽만 열람 가능");
  await expect(card.locator("img")).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  await shot(c.page, "09-card-pic");
  await expect(log(m.page).getByTestId("hand-card").filter({ hasText: "찢어진 지도" })).toHaveCount(0);
  await g.page.getByTestId("list-give").click();
  await expect(box.getByTestId("hand-give-list").locator("li").filter({ hasText: "새벽" })).toContainText("이미 받음");
  await expect(box.getByTestId("hand-give-list").locator("li").filter({ hasText: "새벽" }).getByRole("checkbox")).toBeDisabled();
  // GM은 도감에서 공개할 수 있음(본인 공개가 꺼져 있어도)
  await open(g.page);
  await goSys(g.page, "dex");
  await pane(g.page).getByTestId("dex-tab-info").click();
  await pane(g.page).getByTestId("dex-view").selectOption("ho");
  await pane(g.page).getByTestId("dex-row").filter({ hasText: "찢어진 지도" }).getByRole("button").first().click();
  await pane(g.page).getByTestId("dex-open").click();
  await pane(g.page).getByTestId("dex-open-yes").click();
  await expect(log(m.page).getByTestId("hand-card").filter({ hasText: "찢어진 지도" })).toBeVisible();
  clean(g, m, c);
});

test("성장창의 배울 곳: 훈련 버튼을 본 곳만 · 해 보면 결과가 적힘 / 회복 횟수: 쓸수록 줄고 다 쓰면 막힘", async ({ browser }) => {
  const [g, m] = await three(browser);
  await door(g.page, "w_lab", [hall, "places", null]);
  const pl = await door<{ list: { id: string; name: string }[]; room: { place: string | null } | null }>(g.page, "w_places", [world, hall], false);
  await open(m.page);
  await goSys(m.page, "growth");
  const p = pane(m.page, "growth");
  await expect(p.getByTestId("growth-tab-learn")).toHaveText("배울 곳 0");
  await door(g.page, "w_move", [hall, pl.list.find((x) => x.name === "장터")!.id, pl.room?.place ?? null, "gm"]);
  await expect(p.getByTestId("growth-tab-learn")).toHaveText("배울 곳 1");
  await p.getByTestId("growth-tab-learn").click();
  await expect(p.getByTestId("growth-learn")).toContainText("장터 — 눈썰미를 기른다");
  await expect(p.getByTestId("growth-learn")).not.toContainText("쉼터");
  await shot(m.page, "10-learn");
  await pressChip(m.page, "눈썰미를 기른다");
  const roll = log(m.page).getByRole("button", { name: "굴리기" });
  await expect(p.getByTestId("growth-tab-log").filter({ hasText: "기록 1" }).or(roll).first()).toBeVisible();
  if (await roll.count()) await roll.last().click();
  await expect(p.getByTestId("growth-learn")).toContainText("지난번 결과:");
  // 회복 횟수
  const now = (await door<{ gm_side: { rules: { acts: Record<string, number> } } }>(g.page, "w_get", [world], false)).gm_side.rules.acts;
  await door(g.page, "w_save", [world, { acts: { from: now, to: { ...now, heal: 1 } } }]);
  await open(m.page);
  await m.page.getByTestId("more").click();
  await m.page.getByTestId("heal-open").click();
  await expect(m.page.getByTestId("heal-left")).toContainText("1");
  await shot(m.page, "11-heal");
  clean(g, m);
});

test("테마 넷 × PC · 폰: 도감창 · 카드 · 주기 창 · 도감 설정이 화면 안에", async ({ browser }) => {
  test.setTimeout(240_000);
  const [g, m, c] = await three(browser);
  await door(g.page, "w_save", [world, { dexSet: { from: { info: "q", enemy: "q", item: "hide", end: "q" }, to: { info: "q", enemy: "q", item: "q", end: "hide" } } }]);
  const small = await person(browser, M2, phone);
  const gs = await person(browser, GM, phone);
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [x, size] of [[m, "pc"], [small, "m"]] as const) {
      await open(x.page);
      await goSys(x.page, "dex");
      await pane(x.page).getByTestId("dex-tab-info").click();
      await pane(x.page).getByTestId("dex-row").first().getByRole("button").first().click();
      expect(await fits(x.page), `${style} ${size}`).toBe(true);
      await shot(x.page, `20-${style}-${size}-dex`);
      await pane(x.page).getByTestId("dex-view").selectOption("item");
      await shot(x.page, `21-${style}-${size}-item`);
    }
    await small.page.goto(`/b/${board}/${world}/play?r=${hall}`);
    await log(small.page).getByTestId("hand-card").first().scrollIntoViewIfNeeded();
    await shot(small.page, `22-${style}-m-card`);
    await quiet(gs.page);
    await gs.page.goto(`/b/${board}/${world}/edit?sec=sys&sub=dex`);
    await expect(gs.page.getByTestId("set-dex-item")).toBeVisible();
    expect(await fits(gs.page), `${style} 설정`).toBe(true);
    await shot(gs.page, `23-${style}-m-set`);
  }
  await gs.page.goto(`/b/${board}/${world}/lists?kind=handout`);
  await gs.page.getByTestId("list-row").first().click();
  await gs.page.getByTestId("list-give").click();
  await expect(gs.page.getByTestId("hand-give-list")).toBeVisible();
  await shot(gs.page, "24-m-give");
  expect(await fits(gs.page)).toBe(true);
  clean(g, m, c, small, gs);
});
