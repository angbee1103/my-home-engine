import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 세계형 W5-① 화면 시험(진짜 서버 + 흉내 실시간 서버) — 지도 탭 · 장소 카드 · 이동 확인 창 · 위치 줄 · 해금 전 "?" · 막힌 장소의 문구 ·
 * [이동](떼어 보내기 카드) · 새 방 창의 장소 줄 · 세계 설정 › 시스템 › 지도 · 테마 넷(PC · 폰). 이름과 글은 지어낸 것이에요.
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
  await page.screenshot({ path: `${process.env.SHOTS}/w11-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-plc-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
const char = (name: string) => ({ name, pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } });
let board = "";
let world = "";
let hall = "";
const id: Record<string, string> = {};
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
const bar = (page: Page) => page.getByTestId("entry-bar");
const log = (page: Page) => page.getByTestId("log");
const pressChip = async (page: Page, name: string) => {
  const inBar = bar(page).locator('[data-testid="entry-chip"]:visible').filter({ hasText: name });
  if (await inBar.count()) return inBar.first().click();
  await page.getByTestId("entry-all").click();
  await page.getByTestId("entry-list").getByTestId("entry-chip").filter({ hasText: name }).first().click();
};
/** 지도 탭을 열어요 — PC는 왼쪽 목록의 탭, 폰은 아래 탭 */
const mapTab = async (page: Page, isPhone = false) => {
  if (isPhone) await page.getByTestId("play-tab-map").click();
  else await page.getByTestId("play-ltab-map").click();
  await expect(page.getByTestId("map")).toBeVisible();
};
const row = (page: Page, name: string) => page.getByTestId("place-row").filter({ hasText: name }).first();
const openRow = async (page: Page, name: string) => {
  const r = row(page, name);
  if ((await r.getByRole("button").first().getAttribute("aria-expanded")) !== "true") await r.getByRole("button").first().click();
  await expect(r.getByTestId("place-card")).toBeVisible();
  return r.getByTestId("place-card");
};

test("준비: 세계 · 두 캐릭터 · 방 · 장소 연습실(방이 실험 마당에 놓여요)", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("장소 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "얼어붙은 시가지", one: "검문소 너머의 마당" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "객실", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "places", null]);
});

test("세계 설정 › 시스템 › 지도: 연결된 곳만 · 처음 장소 — 저장하면 그대로", async ({ browser }) => {
  const g = await person(browser, GM);
  await quiet(g.page);
  await g.page.goto(`/b/${board}/${world}/edit?sec=sys&sub=map`);
  const tgl = g.page.getByTestId("set-map-link");
  await expect(tgl).toHaveAttribute("aria-checked", "true");
  const start = g.page.getByTestId("set-map-start");
  await expect(start.locator("option")).toContainText(["실험 마당"]);
  await expect(start.locator("option:checked")).toHaveText("실험 마당");
  type G = { gm_side: { map: { linkOnly: boolean; start: string } } };
  const first = (await door<G>(g.page, "w_get", [world], false)).gm_side.map;
  expect(first.linkOnly).toBe(true);
  await start.selectOption({ label: "검문소" });
  await shot(g.page, "01-set-map");
  const save = g.page.getByRole("button", { name: "저장", exact: true }).first();
  await save.click();
  // 저장이 끝나야(처음 장소가 바뀌어야) 다음으로 — 연결된 곳만은 그대로
  await expect.poll(async () => (await door<G>(g.page, "w_get", [world], false)).gm_side.map.start).not.toBe(first.start);
  expect((await door<G>(g.page, "w_get", [world], false)).gm_side.map.linkOnly).toBe(true);
  await expect(save).toBeDisabled(); // 화면도 저장된 값을 새 기준으로 받았어요
  // 처음 장소를 마당으로 되돌려요(뒤 시험은 마당에서 시작)
  await start.selectOption({ label: "실험 마당" });
  await expect(save).toBeEnabled();
  await save.click();
  await expect.poll(async () => (await door<G>(g.page, "w_get", [world], false)).gm_side.map.start).toBe(first.start);
  expect(g.w.errors).toEqual([]);
});

test("지도 탭: 위치 줄 · 해금 전 '?' · 핀 없는 장소 0 · 이어지지 않은 곳은 막힘 · 확인 창 → 방째 옮기기 · 줄", async ({ browser }) => {
  const m = await person(browser, M2);
  await open(m.page);
  await expect(m.page.getByTestId("room-place")).toHaveText("실험 마당");
  await mapTab(m.page);
  // 핀 없는 장소(뒷골목) · 조건 핀이 안 맞는 장소(안내소)는 목록에 없어요 — 해금 전 비밀 연구실 · 폐건물(지역 — W5-②)은 "?"
  await expect(m.page.getByTestId("map")).not.toContainText("뒷골목");
  await expect(m.page.getByTestId("map")).not.toContainText("안내소");
  await expect(m.page.getByTestId("map")).not.toContainText("비밀 연구실");
  await expect(m.page.getByTestId("place-row").filter({ hasText: "?" })).toHaveCount(2);
  await expect(m.page.getByTestId("map")).not.toContainText("폐건물");
  for (const no of ["1층", "2층", "지하"]) await expect(m.page.getByTestId("map")).not.toContainText(no);
  const q = await openRow(m.page, "?");
  await expect(q).toContainText("아직 알 수 없는 장소예요");
  await expect(q.getByTestId("place-move")).toBeDisabled();
  // 이어지지 않은 곳(격리실)은 막혀요
  const iso = await openRow(m.page, "격리실");
  await expect(iso.getByTestId("place-move")).toBeDisabled();
  await expect(iso).toContainText("이어지지 않았어요");
  await shot(m.page, "02-map-pc");
  // 검문소로 — 확인 창에 같이 가는 캐릭터 · 들어갈 때 지문
  const gate = await openRow(m.page, "검문소");
  await gate.getByTestId("place-move").click();
  const ask = m.page.getByTestId("move-ask");
  await expect(ask).toContainText("이슬");
  await expect(ask).toContainText("새벽");
  await shot(m.page, "03-move-ask");
  await m.page.getByTestId("move-go").click();
  await expect(m.page.getByTestId("toast")).toContainText("검문소로 옮겼어요");
  await expect(m.page.getByTestId("room-place")).toHaveText("검문소");
  await expect(log(m.page)).toContainText("이 방을 검문소로 옮겼어요");
  await expect(log(m.page)).toContainText("철조망 너머로 검문관이 손짓한다.");
  // 같은 방의 다른 사람에게도 위치 줄이 바로
  const c = await person(browser, CO);
  await open(c.page);
  await expect(c.page.getByTestId("room-place")).toHaveText("검문소");
  // 만들지 않은 참여자에게는 [옮기기]가 막혀요
  await mapTab(c.page);
  const y = await openRow(c.page, "실험 마당");
  await expect(y.getByTestId("place-move")).toBeDisabled();
  // 조건이 안 맞는 장소(벙커)는 GM이 정한 막힘 문구
  const bunker = await openRow(m.page, "벙커 내부");
  await expect(bunker.getByTestId("place-move")).toBeDisabled();
  await expect(bunker.getByTestId("place-why")).toHaveText("검문을 마친 사람만 들어갈 수 있다.");
  for (const p of [m, c]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

test("[이동] 떼어 보내기: 카드에서 고른 캐릭터만 새 방으로 · 남은 방에 떠난 줄", async ({ browser }) => {
  const m = await person(browser, M2);
  await open(m.page);
  // 검문소 → 마당으로 되돌리고(방째 블록) 거기서 떼어 보내기
  // 지도 탭을 열어 둔 채 진입으로 옮겨지거나 해금돼도 지도가 바로 바뀌어요(확인 12-19 고침 — 전에는 탭을 다시 열어야 바뀜)
  await mapTab(m.page);
  await expect(row(m.page, "검문소")).toContainText("지금 이 방");
  await pressChip(m.page, "출입구를 나선다");
  await expect(m.page.getByTestId("room-place")).toHaveText("실험 마당");
  await expect(row(m.page, "실험 마당")).toContainText("지금 이 방");
  await pressChip(m.page, "비밀 연구실 열기");
  await expect(m.page.getByTestId("map")).toContainText("비밀 연구실");
  await pressChip(m.page, "비밀 연구실 잠그기");
  await expect(m.page.getByTestId("map")).not.toContainText("비밀 연구실");
  await m.page.getByTestId("play-ltab-rooms").click();
  await pressChip(m.page, "골라서 뒷골목으로");
  const card = log(m.page).getByTestId("send-card").last();
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card.getByTestId("send-pick")).toHaveCount(2);
  await shot(m.page, "04-send-card");
  await card.getByTestId("send-pick").filter({ hasText: "새벽" }).click();
  await card.getByTestId("send-go").click();
  await expect(card).toHaveAttribute("data-st", "done");
  await expect(card).toContainText("새벽");
  await expect(log(m.page)).toContainText("새벽이 \"뒷골목\"으로 떠났어요.");
  await shot(m.page, "04b-send-done");
  // 핀 없는 장소(뒷골목)의 방은 거기 캐릭터가 없는 사람에게 안 보여요(Y5) — GM 쪽은 다 봐요
  type V = { rooms: { id: string; name: string; chars: string[]; place: { name: string } | null }[] };
  const mine = await door<V>(m.page, "w_play", [world], false);
  expect(mine.rooms.some((r) => r.place?.name === "뒷골목")).toBe(false);
  expect(mine.rooms.find((r) => r.id === hall)?.chars).toEqual([id["이슬"]]);
  // 화면의 대화목록에서도(새로 고친 뒤 · 실시간으로 온 뒤 둘 다) — 확인 12-19
  await expect(m.page.getByTestId("room-list")).not.toContainText("뒷골목");
  await m.page.reload();
  await expect(m.page.getByTestId("play")).toBeVisible();
  await expect(m.page.getByTestId("room-list")).toContainText("객실");
  await expect(m.page.getByTestId("room-list")).not.toContainText("뒷골목");
  const g = await person(browser, GM);
  const v = await door<V>(g.page, "w_play", [world], false);
  const away = v.rooms.find((r) => r.id !== hall && r.chars.includes(id["새벽"]!));
  expect(away?.place?.name).toBe("뒷골목");
  // 떠난 캐릭터의 주인 화면: 새 방에 위치 줄
  const c = await person(browser, CO);
  await open(c.page, away!.id);
  await expect(c.page.getByTestId("room-place")).toHaveText("뒷골목");
  for (const p of [m, c]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

test("새 방 창: 내 캐릭터가 있는 장소만 고를 수 있어요", async ({ browser }) => {
  const m = await person(browser, M2);
  await open(m.page);
  await m.page.getByTestId("room-new").first().click();
  await expect(m.page.getByTestId("room-make")).toBeVisible();
  const at = m.page.getByTestId("room-make-at").or(m.page.getByTestId("room-make-place"));
  await expect(at.first()).toContainText("실험 마당");
  await expect(m.page.getByTestId("room-make")).not.toContainText("뒷골목");
  await shot(m.page, "05-make-room");
  expect([...m.w.errors, ...m.w.csp]).toEqual([]);
});

test("GM 비상구 · 나가는 길 점검: GM은 이어지지 않은 곳으로도 옮기고 · 막다른 곳을 알려 줘요(GM에게만)", async ({ browser }) => {
  const g = await person(browser, GM);
  await open(g.page);
  await mapTab(g.page);
  await expect(g.page.getByTestId("map-gm")).toContainText("GM 비상구");
  // 벙커 내부는 W6-①부터 호감도 조건이 걸린 [이동] 진입(떠나는 방식 — 장면 10)이 나가는 길이에요
  await expect(g.page.getByTestId("map-stuck")).toContainText("나갈 길이 없는 장소: 뒷골목");
  await expect(g.page.getByTestId("map-stuck")).toContainText(/조건이 걸린 길만 있는 장소: (격리실 · 벙커 내부|벙커 내부 · 격리실)/);
  // 핀 없는 곳 · 해금 전 곳도 GM에게는 이름째(플레이어에게 어떻게 보이는지 꼬리표)
  await expect(row(g.page, "뒷골목")).toBeVisible();
  const iso = await openRow(g.page, "격리실");
  await expect(iso.getByTestId("place-move")).toBeEnabled();
  await iso.getByTestId("place-move").click();
  await expect(g.page.getByTestId("move-ask-gm")).toBeVisible();
  await shot(g.page, "06-gm-rescue");
  await g.page.getByTestId("move-go").click();
  await expect(g.page.getByTestId("room-place")).toHaveText("격리실");
  await expect(log(g.page)).toContainText("GM이 이 방을 격리실로 옮겼어요");
  // 플레이어 화면에는 GM 칸이 없어요 · 격리실에서 혼자는 못 나가요 → GM이 다시 꺼내 줘요
  const m = await person(browser, M2);
  await open(m.page);
  await mapTab(m.page);
  await expect(m.page.getByTestId("map-gm")).toHaveCount(0);
  await expect(m.page.getByTestId("place-seen")).toHaveCount(0);
  const back = await openRow(g.page, "실험 마당");
  await back.getByTestId("place-move").click();
  await g.page.getByTestId("move-go").click();
  await expect(g.page.getByTestId("room-place")).toHaveText("실험 마당");
  await expect(row(m.page, "실험 마당")).toContainText("지금 이 방");
  for (const p of [g, m]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

test("대화방 지우기 → 휴지통 → 되살리기(완료한 방으로) · 진행 중이면 막힘", async ({ browser }) => {
  const m = await person(browser, M2);
  await open(m.page);
  const temp = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "임시 방", mode: "all", hidden: false, chars: [id["이슬"]] }])).id;
  await open(m.page, temp);
  await m.page.getByTestId("room-manage").first().click();
  await m.page.getByTestId("mgr-del").click();
  await expect(m.page.getByTestId("room-mgr")).toContainText("대화방을 지울까요");
  await shot(m.page, "07-room-del");
  await m.page.getByTestId("mgr-del-yes").click();
  await expect(m.page.getByTestId("toast")).toContainText("대화방을 휴지통으로 옮겼어요");
  await expect(m.page.getByTestId("room-list")).not.toContainText("임시 방");
  await m.page.getByTestId("rooms-trash").click();
  const row = m.page.getByTestId("room-trash-row").filter({ hasText: "임시 방" });
  await expect(row).toContainText("30일 남음");
  await shot(m.page, "08-room-trash");
  await row.getByTestId("room-restore").click();
  await expect(m.page.getByTestId("toast")).toContainText("대화방을 되살렸어요");
  await m.page.keyboard.press("Escape");
  await m.page.getByTestId("rooms-done").click();
  await expect(m.page.getByTestId("room-list")).toContainText("임시 방");
  // 다른 사람(구경)의 휴지통에는 없어요
  const c = await person(browser, CO);
  await open(c.page);
  await c.page.getByTestId("rooms-trash").click();
  await expect(c.page.getByTestId("room-trash")).toContainText("지운 대화방이 없어요");
  for (const p of [m, c]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

test("테마 넷: 지도 탭 · 장소 카드 · 확인 창이 PC와 폰에서 안 넘치고 · 누르는 자리 44px · 모양이 서로 달라요", async ({ browser }) => {
  test.setTimeout(300_000);
  const [g, a, p2] = [await person(browser, GM), await person(browser, M2), await person(browser, M2, phone)];
  await open(g.page);
  const seen = new Set<string>();
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [p2.page, "phone"]] as const) {
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await mapTab(p, where === "phone");
      await openRow(p, "검문소");
      await shot(p, `10-${style}-${where}`);
      expect(await fits(p), `${style} ${where}`).toBe(true);
      // 작은 지도(W5-③-나)는 그림 · 핀이 칸 밖으로 나가면 일부러 잘라 보여서 셈에서 빼요(글 넘침이 아니에요)
      const over = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="map"] *:not([data-testid="map-thumb"], [data-testid="map-thumb"] *), [data-testid="room-place"]')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent?.slice(0, 20)));
      expect(over, `${style} ${where} 넘침`).toEqual([]);
      const small = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="map"] button, [data-testid="play-ltab-map"], [data-testid="play-tab-map"]')].filter((e) => e.offsetParent).map((e) => [e.textContent || e.getAttribute("aria-label"), e.getBoundingClientRect()] as const).filter(([, r]) => Math.min(r.width, r.height) < 43.5).map(([t]) => t));
      expect(small, `${style} ${where} 누르는 자리`).toEqual([]);
      // [옮기기] 글씨가 바탕에 묻히지 않아요(테마가 버튼 바탕을 바꿔도 — 확인 12-19 고침)
      const ratio = await p.evaluate(() => {
        const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
        const lum = (c: string) => { const [r, g, b] = rgb(c); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
        const b = document.querySelector<HTMLElement>('[data-testid="place-move"]')!;
        const s = getComputedStyle(b);
        const [x, y] = [lum(s.color), lum(s.backgroundColor)];
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
      });
      expect(ratio, `${style} ${where} [옮기기] 글씨 대비`).toBeGreaterThan(3);
    }
    seen.add(await a.page.evaluate(() => { const s = getComputedStyle(document.querySelector('[data-testid="place-card"]')!); return [s.border, s.borderRadius, s.clipPath, s.boxShadow, s.backgroundColor].join(); }));
  }
  expect(seen.size, "네 테마의 모양이 모두 달라요").toBe(LOOKS.length);
  for (const p of [g, a, p2]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});
