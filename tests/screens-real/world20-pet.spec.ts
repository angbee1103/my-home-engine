import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 세계형 W7-④ 화면 시험(진짜 서버 + 흉내 실시간 서버) — 상태 칸의 생존 게이지(새로 고침 없이) · 개수마다의 모양(막대 · 고리 · 쪽) · 0인 동안의 효과 · 채우는 아이템 · 펫 얻기와 펫창(먹이 · 이름 · 버프 줄 사람 · 놓아주기) ·
 * 〈받을 것〉의 펫 · 떠난 펫 · 끈 세계 · 제어판 [다시 확인]의 반응 · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w20-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-pet-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
const char = (name: string) => ({ name, pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } });
let board = "";
let world = "";
let hall = "";
const id: Record<string, string> = {};
const place: Record<string, string> = {};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const quiet = (page: Page) => page.route(/youtube(-nocookie)?\.com|ytimg\.com/, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
const linked = async (page: Page) => {
  await expect(page.getByTestId("typing")).toBeAttached();
  await expect.poll(async () => ((await (await fetch(RT)).json()) as { socks: number }).socks).toBeGreaterThan(0);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
};
const open = async (page: Page, room = hall) => {
  await quiet(page);
  await page.goto(`/b/${board}/${world}/play?r=${room}`);
  await expect(page.getByTestId("play")).toBeVisible();
  await linked(page);
};
const log = (page: Page) => page.getByTestId("log");
const pressChip = async (page: Page, name: string) => {
  const inBar = page.getByTestId("entry-bar").locator('[data-testid="entry-chip"]:visible').filter({ hasText: name });
  if (await inBar.count()) return inBar.first().click();
  await page.getByTestId("entry-all").click();
  await page.getByTestId("entry-list").getByTestId("entry-chip").filter({ hasText: name }).first().click();
};
const pane = (page: Page) => page.getByTestId("pet-pane").filter({ visible: true });
const sysTab = (page: Page) => page.locator('[data-testid="play-ltab-sys"]:visible, [data-testid="play-tab-sys"]:visible').first();
const goPet = async (page: Page) => {
  await sysTab(page).click();
  const back = page.getByTestId("sys-back").filter({ visible: true });
  if (await back.count()) await back.click();
  await page.getByTestId("sys-go-pet").filter({ visible: true }).click();
  await expect(pane(page)).toBeVisible();
};
const gauge = (page: Page, n: string) => page.getByTestId("gauge").filter({ hasText: n, visible: true }).first();
type Gm = { gm_side: { sys: Record<string, boolean> }; design: { style: string; pal: string } };

test("준비: 세계 · 두 캐릭터 · 방 · 장소 연습실 · 방을 장터로", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("발자국 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "발자국을 따라", one: "같이 걷는 겨울" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "구호소", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "places", null]);
  for (const p of (await door<{ list: { id: string; name: string }[] }>(g.page, "w_places", [world, hall], false)).list) place[p.name] = p.id;
  for (const r of [hall]) await door(g.page, "w_move", [r, place["장터"], (await door<{ room: { place: string | null } | null }>(g.page, "w_places", [world, r], false)).room!.place, "gm"]);
});

const useItem = async (page: Page, name: string) => {
  await page.getByTestId("bag").filter({ visible: true }).getByRole("button", { name: new RegExp(name) }).first().click();
  await page.getByTestId("item-go").filter({ visible: true }).click();
};

test("생존 게이지: 상태 칸에 GM이 지은 이름의 막대 넷 · 진입을 누르면 줄고 · 옆 사람 화면도 새로 고침 없이 / 0인 동안의 효과 → 채우는 아이템", async ({ browser }) => {
  const [m, c] = [await person(browser, M2), await person(browser, CO)];
  await open(c.page);
  await open(m.page);
  for (const n of ["배고픔", "체온", "기분", "땔감"]) await expect(gauge(m.page, n)).toBeVisible();
  await expect(gauge(m.page, "배고픔")).toHaveAttribute("aria-valuenow", "100");
  await pressChip(m.page, "구호 상자를 연다");
  await expect(gauge(m.page, "배고픔")).toHaveAttribute("aria-valuenow", "95");
  await expect(gauge(m.page, "체온")).toHaveAttribute("aria-valuenow", "80");
  await expect(gauge(m.page, "체온")).toHaveText(/80/);
  await shot(m.page, "01-gauge");
  await pressChip(m.page, "찬바람을 맞는다");
  await pressChip(m.page, "찬바람을 맞는다");
  await expect(gauge(m.page, "체온")).toHaveAttribute("data-zero", "1");
  const fx = m.page.getByTestId("effects").filter({ visible: true }).first();
  await expect(fx).toContainText("체온");
  await expect(fx).toContainText("0인 동안");
  await shot(m.page, "02-gauge-zero");
  await expect(log(c.page)).toContainText("체온 −60");
  await useItem(m.page, "핫팩");
  await expect(gauge(m.page, "체온")).toHaveAttribute("aria-valuenow", "60");
  await expect(gauge(m.page, "기분")).toHaveAttribute("aria-valuenow", "70");
  await expect(m.page.getByText("0인 동안")).toHaveCount(0);
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("펫창: 없음 → 얻기 → 이름 짓기 · 버프 줄 사람 · 먹이 주기(자람) → 또 얻으면 〈받을 것〉에 → 놓아주기 → 받기", async ({ browser }) => {
  const [m, c] = [await person(browser, M2), await person(browser, CO)];
  await open(c.page);
  await open(m.page);
  await goPet(m.page);
  const p = pane(m.page);
  await expect(p.getByTestId("pet-none")).toContainText("이슬은 아직 펫이 없어요");
  await pressChip(m.page, "떠돌이 개에게 손을 내민다");
  await expect(p.getByTestId("pet-name")).toHaveText("떠돌이 개");
  await expect(p.getByTestId("pet-card")).toContainText("강아지");
  await expect(p.getByTestId("pet-card")).toContainText("체력 30 / 30");
  await expect(log(c.page)).toContainText('[얻기] 펫 "떠돌이 개"');
  await shot(m.page, "03-pet");
  // 이름
  await p.getByTestId("pet-rename").click();
  await p.getByTestId("pet-rename-in").fill("눈송이");
  await shot(m.page, "04-rename");
  await p.getByTestId("pet-rename-go").click();
  await expect(p.getByTestId("pet-name")).toHaveText("눈송이");
  await expect(m.page.getByTestId("pet-row").filter({ visible: true })).toContainText("눈송이 · 체력 30 / 30");
  // 버프 줄 사람 — 새벽의 상태 칸에 "펫 효과"만
  await p.getByTestId("pet-buff").selectOption({ label: "새벽" });
  await expect(m.page.getByTestId("toast")).toContainText('이제 "눈송이"가 새벽에게 버프를 줘요');
  await expect(c.page.getByTestId("effects").filter({ visible: true }).first()).toContainText("펫 효과");
  await expect(c.page.getByTestId("effects").filter({ visible: true }).first()).toContainText("펫과 함께 있는 동안");
  await shot(c.page, "05-buff");
  // 먹이
  await p.getByTestId("pet-feed").click();
  await expect(p.getByTestId("pet-card")).toContainText("어린 개");
  await expect(log(c.page)).toContainText('"눈송이"가 어린 개로 자랐어요.');
  await expect(log(c.page)).not.toContainText("육포를 줬어요");
  await shot(m.page, "06-fed");
  // 〈받을 것〉
  // 소환 판정은 진짜 주사위예요(열에 둘은 실패) — 될 때까지 다시 불러요
  const kept = '이슬은 이미 함께하는 펫이 있어서 "까마귀"를 받을 것에 맡아 뒀어요.';
  for (let i = 0; i < 12 && !(await log(m.page).textContent())!.includes(kept); i++) {
    const miss = log(m.page).getByText('이슬이 펫 "까마귀"를 얻지 못했어요.');
    const was = await miss.count();
    await pressChip(m.page, "까마귀를 부른다");
    await expect.poll(async () => (await miss.count()) > was || (await log(m.page).textContent())!.includes(kept), { timeout: 15_000 }).toBe(true);
  }
  await expect(log(m.page)).toContainText(kept);
  await m.page.getByTestId("claims-open").click();
  const claim = m.page.getByTestId("claim-list");
  await expect(claim).toContainText("까마귀");
  await expect(claim).toContainText("지금 펫을 놓아주면 받을 수 있어요.");
  await expect(claim.getByTestId("claim-take")).toBeDisabled();
  await shot(m.page, "07-claim");
  await m.page.keyboard.press("Escape");
  await expect(claim).toHaveCount(0);
  // 놓아주기 — 한 번 물어요
  await p.getByTestId("pet-free").click();
  await expect(p).toContainText('"눈송이"를 놓아줄까요?');
  await shot(m.page, "08-free");
  await p.getByRole("button", { name: "그만두기" }).click();
  await expect(p.getByTestId("pet-name")).toHaveText("눈송이");
  await p.getByTestId("pet-free").click();
  await p.getByTestId("pet-free-go").click();
  await expect(p.getByTestId("pet-none")).toBeVisible();
  await m.page.getByTestId("claims-open").click();
  await expect(claim.getByTestId("claim-take")).toBeEnabled();
  await claim.getByTestId("claim-take").click();
  await expect(claim.getByTestId("claim-take")).toHaveCount(0);
  await m.page.keyboard.press("Escape");
  await expect(p.getByTestId("pet-name")).toHaveText("까마귀");
  await expect(p.getByTestId("pet-card")).toContainText("직접 공격(전투)");
  // 새벽이 받은 어디에도 펫의 이름을 지은 뒤의 체력 · 펫창은 없어요
  expect(c.w.bodies.join("")).not.toContain('"pet":{"n"');
  for (const x of [m, c]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("턴마다 배고픈 펫: 배고파요 표시 → 떠남(펫창에 한 줄) · 구경꾼에게는 펫창이 없음", async ({ browser }) => {
  const [m, o] = [await person(browser, M2), await person(browser, OWNER)];
  await open(m.page);
  await goPet(m.page);
  const p = pane(m.page);
  await p.getByTestId("pet-free").click();
  await p.getByTestId("pet-free-go").click();
  await expect(p.getByTestId("pet-none")).toBeVisible();
  await useItem(m.page, "이불에 싼 바구니");
  await expect(p.getByTestId("pet-name")).toHaveText("길고양이");
  for (let i = 0; i < 6 && !(await p.getByTestId("pet-low").count()); i++) {
    const was = await p.getByTestId("pet-card").textContent();
    await pressChip(m.page, "구호 상자를 연다");
    await expect(p.getByTestId("pet-card")).not.toHaveText(was!);
  }
  await expect(p.getByTestId("pet-low")).toHaveText("배고파요");
  await expect(m.page.getByTestId("pet-row").filter({ visible: true })).toHaveAttribute("data-low", "1");
  await shot(m.page, "09-low");
  await pressChip(m.page, "구호 상자를 연다");
  await expect(p.getByTestId("pet-none")).toContainText('"길고양이"가 배고픔을 견디지 못하고 떠났어요');
  await shot(m.page, "10-gone");
  await open(o.page);
  await sysTab(o.page).click();
  await expect(o.page.getByTestId("sys-go-pet")).toHaveCount(0);
  await expect(o.page.getByTestId("pet-row")).toHaveCount(0);
  await expect(gauge(o.page, "배고픔")).toBeVisible();
  for (const x of [m, o]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("세계 설정에서 끄면 막대와 펫창이 사라지고 다시 켜면 돌아와요 · 제어판 [다시 확인]은 확인한 때를 보여 줘요", async ({ browser }) => {
  const [g, m, o] = [await person(browser, GM), await person(browser, M2), await person(browser, OWNER)];
  await open(g.page);
  const sys = (await door<Gm>(g.page, "w_get", [world], false)).gm_side.sys;
  const off = { ...sys, gauge: false, pet: false };
  await door(g.page, "w_save", [world, { sys: { from: sys, to: off } }]);
  await open(m.page);
  await expect(m.page.getByTestId("gauge")).toHaveCount(0);
  await sysTab(m.page).click();
  await expect(m.page.getByTestId("sys-go-pet")).toHaveCount(0);
  await door(g.page, "w_save", [world, { sys: { from: off, to: sys } }]);
  await open(m.page);
  await expect(gauge(m.page, "배고픔")).toBeVisible();
  await o.page.goto("/admin/members?tab=world");
  const card = o.page.getByTestId("wake-card");
  await expect(card.getByTestId("wake-ran")).toHaveText("");
  await card.getByTestId("wake-again").click();
  await expect(card.getByTestId("wake-ran")).toContainText("방금 확인했어요");
  await expect(card.getByTestId("wake-again")).toHaveText("다시 확인");
  await card.scrollIntoViewIfNeeded();
  await shot(o.page, "11-wake");
  for (const x of [g, m, o]) expect([...x.w.errors, ...x.w.csp]).toEqual([]);
});

test("테마 넷: 게이지 막대 · 펫창이 PC와 폰에서 안 넘쳐요", async ({ browser }) => {
  test.setTimeout(400_000);
  const [g, a, p2] = [await person(browser, GM), await person(browser, M2), await person(browser, M2, phone)];
  await open(g.page);
  await open(a.page);
  await pressChip(a.page, "떠돌이 개에게 손을 내민다");
  await expect(log(a.page)).toContainText('펫 "떠돌이 개"');
  for (const [style, pal] of LOOKS) {
    const d = (await door<Gm>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [p2.page, "phone"]] as const) {
      const over = (sel: string) => p.evaluate((s) => [...document.querySelectorAll<HTMLElement>(`${s} *`)].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1 && !["SELECT", "INPUT", "TEXTAREA"].includes(e.tagName)).map((e) => e.textContent?.slice(0, 30)), sel);
      const at = `${style} ${where}`;
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      if (where === "phone") await p.getByTestId("play-tab-status").click();
      await gauge(p, "땔감").scrollIntoViewIfNeeded();
      await shot(p, `20-${style}-${where}-gauge`);
      expect(await over('[data-testid="gauge"]'), `${at} 게이지`).toEqual([]);
      expect(await fits(p), at).toBe(true);
      await goPet(p);
      await expect(pane(p).getByTestId("pet-card")).toBeVisible();
      await shot(p, `21-${style}-${where}-pet`);
      expect(await over('[data-testid="pet-pane"]'), `${at} 펫창`).toEqual([]);
      const small = await pane(p).evaluate((el) => [...el.querySelectorAll<HTMLElement>("button, select")].filter((b) => b.offsetHeight < 36).map((b) => `${b.textContent?.slice(0, 12)} ${b.offsetHeight}`));
      expect(small, `${at} 누르는 자리`).toEqual([]);
      expect(await fits(p), at).toBe(true);
    }
  }
  for (const p of [g, a, p2]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

test("생존 게이지 1 · 2개는 막대, 3개부터 고리, 8개를 넘으면 쪽 — 테마 넷 · PC · 폰에서 안 넘치고 스탯 칸은 그대로예요", async ({ browser }) => {
  test.setTimeout(400_000);
  const [g, a, p2] = [await person(browser, GM), await person(browser, M2), await person(browser, M2, phone)];
  await open(g.page);
  // 세계의 게이지는 넷이라, 받은 자료의 줄 수만 바꿔 그려 봐요(긴 이름 · 0 · 위험 · 가득 포함 · 정신력도 켠 모습으로)
  const LIST = [["배고픔", 50], ["체온", 0], ["여덟글자게이지는", 15], ["땔감", 100], ["갈증", 97], ["졸림", 75], ["청결", 20], ["산소", 21], ["불빛", 3], ["신앙심", 30], ["평판", 65], ["연료", 10]] as const;
  let n = 1;
  for (const x of [a, p2])
    await x.page.route(/\/api\/door\/(w_play|_batch)$/, async (route) => {
      const res = await route.fetch();
      // 읽기 문은 한 요청에 모여 오기도 해서, 답 안의 캐릭터 겉(face)을 모두 찾아 바꿔요
      const body = JSON.parse(await res.text(), (key, val) => (key === "men" && typeof val?.on === "boolean" ? { ...val, on: true } : key === "face" && val?.bars ? { ...val, gauges: LIST.slice(0, n).map(([name, v], i) => ({ id: `g${i}`, n: name, v })) } : val));
      await route.fulfill({ response: res, json: body });
    });
  const stats = new Map<string, string>();
  for (const [style, pal] of LOOKS) {
    const d = (await door<Gm>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [p2.page, "phone"]] as const)
      for (n of [1, 2, 3, 12]) {
        const at = `${style} ${where} ${n}개`;
        await open(p);
        await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
        if (where === "phone") await p.getByTestId("play-tab-status").click();
        const box = p.getByTestId("bars").filter({ visible: true });
        await expect(box.getByTestId("gauge"), at).toHaveCount(Math.min(n, 8));
        await expect(box.locator('[data-testid="gauge"][data-k="gring"]'), at).toHaveCount(n < 3 ? 0 : Math.min(n, 8));
        await expect(box.getByTestId("bar-hp")).toBeVisible();
        if (n === 1) {
          const [one, pol] = await Promise.all([box.getByTestId("gauge").boundingBox(), box.getByTestId("bar-pol").boundingBox()]);
          expect([Math.round(one!.x), Math.round(one!.width)], `${at} 왼쪽 자리`).toEqual([Math.round(pol!.x), Math.round(pol!.width)]);
        }
        await shot(p, `30-${style}-${where}-${n}`);
        // 레트로 막대 끝의 도트는 막대 밖으로 이어지고 우물이 잘라요 — 잘리는 것은 넘침이 아니에요
        const over = await box.evaluate((el) => [...el.querySelectorAll<HTMLElement>("*")].filter((e) => e.offsetParent && [e, e.parentElement!].every((x) => getComputedStyle(x).overflowX === "visible") && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0).map((e) => `${e.className} ${e.textContent?.slice(0, 20)}`));
        expect(over, at).toEqual([]);
        expect(await fits(p), at).toBe(true);
        if (n === 12) {
          await box.getByTestId("gauge-next").click();
          await expect(box.getByTestId("gauge"), at).toHaveCount(4);
          await expect(box.getByTestId("gauge").first()).toHaveAttribute("aria-label", "불빛");
          await expect(box.getByTestId("gauge-next")).toBeDisabled();
          const small = await box.evaluate((el) => [...el.querySelectorAll<HTMLElement>("button")].map((b) => Math.min(b.offsetWidth, b.offsetHeight)).filter((x) => x < 43.5));
          expect(small, at).toEqual([]);
        }
        // 스탯 칸은 게이지 수와 상관없이 같은 모양 · 같은 크기
        const st = await p.getByTestId("stats").filter({ visible: true }).evaluate((el) => [...el.children].map((e) => { const s = getComputedStyle(e); return [(e as HTMLElement).offsetWidth, (e as HTMLElement).offsetHeight, s.border, s.borderRadius, s.fontSize].join(); }).join("|"));
        const key = `${style} ${where}`;
        expect(st, `${at} 스탯`).toBe(stats.get(key) ?? st);
        stats.set(key, st);
      }
  }
  for (const p of [g, a, p2]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});
