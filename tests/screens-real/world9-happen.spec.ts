import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

/**
 * 세계형 W4-② 화면 시험(진짜 서버 + 흉내 실시간 서버) — 얻기 · 잃기 · 효과 카드와 [받을 사람 정하기] · 효과 줄 · 플래그(GM 쪽만) ·
 * 세계 설정 › 디자인 › 브금 · 플레이 화면 머리줄의 소리 버튼과 들리는 차례 · 테마 넷. 이름과 글은 지어낸 것이에요.
 * 유튜브는 이 시험에서 부르지 않아요(빈 대본으로 막음) — 곡이 실제로 나는지는 시험용 홈에서 사람이 들어 봐요.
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
const VID = "dQw4w9WgXcQ";
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.SHOTS}/w9-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-hap-${String(++n).padStart(16, "0")}`] : args;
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
/**
 * 유튜브는 부르지 않아요(작업 공간 · 자동 시험은 바깥에 못 나가요). 대신 IFrame API 자리에 **흉내 플레이어**를 줘서
 * 브금 플레이어가 실제로 무엇을 시켰는지(곡 넣기 · 멈춤 · 소리 줄이기 · 처음으로)를 window.__yt에 적어요 — 시험용 홈에서 찾은 세 가지(2026-12-19)를 잡으려고.
 */
const FAKE_YT = `(() => {
  const log = (window.__yt = window.__yt || []);
  class P {
    constructor(el, o) { this.o = o; this.vid = null; window.__ytP = this; log.push(["new"]); setTimeout(() => o.events && o.events.onReady && o.events.onReady({ target: this, data: -1 }), 10); }
    _s(c) { const e = this.o.events; if (e && e.onStateChange) e.onStateChange({ target: this, data: c }); }
    loadVideoById(x) { this.vid = x.videoId; log.push(["load", x.videoId]); setTimeout(() => this._s(1), 10); }
    cueVideoById(x) { this.vid = x.videoId; log.push(["cue", x.videoId]); setTimeout(() => this._s(5), 10); }
    loadPlaylist(x) { log.push(["loadList", x.list]); } cuePlaylist(x) { log.push(["cueList", x.list]); }
    playVideo() { log.push(["play", this.vid]); setTimeout(() => this._s(1), 10); }
    pauseVideo() { log.push(["pause", this.vid]); setTimeout(() => this._s(2), 10); }
    stopVideo() {} nextVideo() {} previousVideo() {} playVideoAt() {}
    seekTo(s) { log.push(["seek", s]); }
    setVolume(v) { log.push(["vol", v]); } setLoop() {} setShuffle() {}
    getCurrentTime() { return 0; } getDuration() { return 100; } getPlaylistIndex() { return -1; } getPlaylist() { return null; }
    getVideoData() { return { video_id: this.vid, title: "흉내 곡", author: "" }; }
    destroy() { log.push(["destroy", this.vid]); if (window.__ytP === this) window.__ytP = null; }
  }
  window.YT = { Player: P, loaded: 1 };
  window.__ytEnd = () => window.__ytP && window.__ytP._s(0);
  setTimeout(() => window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady(), 0);
})();`;
const quiet = (page: Page) =>
  page.route(/youtube(-nocookie)?\.com|ytimg\.com/, (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: r.request().url().includes("iframe_api") ? FAKE_YT : "" }));
type YtLog = [string, unknown?][];
const ytLog = (page: Page) => page.evaluate(() => ((window as unknown as { __yt?: unknown[] }).__yt ?? []) as YtLog);
/** 마지막으로 넣은 곡 · 마지막 일(멈춤인지) */
const ytNow = async (page: Page) => {
  const l = await ytLog(page);
  const loads = l.filter((x) => x[0] === "load");
  return { song: (loads.at(-1)?.[1] as string | undefined) ?? null, last: l.filter((x) => x[0] === "load" || x[0] === "pause" || x[0] === "play").at(-1)?.[0] ?? null };
};
const SONG2 = "M7lc1UVf-VE";
const linked = async (page: Page) => {
  await expect(page.getByTestId("typing")).toBeAttached();
  await expect.poll(async () => ((await (await fetch(RT)).json()) as { socks: number }).socks).toBeGreaterThan(0);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
};
const open = async (page: Page) => {
  await quiet(page);
  await page.goto(`/b/${board}/${world}/play?r=${hall}`);
  await expect(page.getByTestId("play")).toBeVisible();
  await linked(page);
};
const bar = (page: Page) => page.getByTestId("entry-bar");
const log = (page: Page) => page.getByTestId("log");
const give = (page: Page) => log(page).getByTestId("give-card").last();
const pressChip = async (page: Page, name: string) => {
  const inBar = bar(page).locator('[data-testid="entry-chip"]:visible').filter({ hasText: name });
  if (await inBar.count()) return inBar.first().click();
  await page.getByTestId("entry-all").click();
  await page.getByTestId("entry-list").getByTestId("entry-chip").filter({ hasText: name }).first().click();
};
const sound = async (page: Page) => {
  const box = page.getByTestId("world-sound-box");
  if (!(await box.isVisible())) await page.getByTestId("world-sound").click();
  await expect(box).toBeVisible();
  return box;
};

test("준비: 세계(세계 브금 있음) · 두 캐릭터 · 방 · 블록 연습실", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("일어나는 일 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "눈 내린 역", one: "막차가 끊긴 밤" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" }, bgmOn: { from: false, to: true }, bgmYt: { from: "", to: VID }, bgmT: { from: "", to: "역 대합실" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("이슬")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("새벽")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  hall = (await door<{ id: string }>(m.page, "w_room_make", [world, { name: "대합실", mode: "all", hidden: false, chars: [id["이슬"], id["새벽"]] }])).id;
  await door(g.page, "w_lab", [hall, "give", null]);
  await door(g.page, "w_lab", [hall, "blocks", null]);
});

test("세계 설정 › 디자인 › 브금: 넣은 값 · 틀린 주소 · 제목과 소리 크기 저장", async ({ browser }) => {
  const g = await person(browser, GM);
  await quiet(g.page);
  await g.page.goto(`/b/${board}/${world}/edit?sec=design&sub=bgm`);
  const url = g.page.getByTestId("set-bgm-url");
  await expect(url).toHaveValue(new RegExp(VID));
  await expect(g.page.getByTestId("set-bgm-on")).toBeVisible();
  // 끄면 주소 · 이름 · 소리 크기가 숨어요(시안 11-1) — 다시 켜면 값은 그대로
  await g.page.getByTestId("set-bgm-on").click();
  await expect(url).toHaveCount(0);
  await g.page.getByTestId("set-bgm-on").click();
  await expect(url).toHaveValue(new RegExp(VID));
  await url.fill("https://example.com/song");
  await expect(url).toHaveAttribute("aria-invalid", "true");
  await url.fill(`https://youtu.be/${VID}`);
  await expect(url).not.toHaveAttribute("aria-invalid", "true");
  await g.page.getByTestId("set-bgm-title").fill("눈 오는 대합실");
  await g.page.getByTestId("set-bgm-vol").getByRole("button", { name: "소리 크기 늘리기" }).click();
  await shot(g.page, "01-set-bgm");
  await g.page.getByRole("button", { name: "저장", exact: true }).first().click();
  await expect.poll(async () => (await door<{ design: Record<string, unknown> }>(g.page, "w_get", [world], false)).design).toMatchObject({ bgmOn: true, bgmYt: VID, bgmT: "눈 오는 대합실", bgmVol: 70 });
  expect(g.w.errors).toEqual([]);
});

test("얻기 카드: 같은 방 전원 · [받을 사람 정하기]는 방의 누구든 · 줄에 잔액 없음", async ({ browser }) => {
  const [c, m] = [await person(browser, CO), await person(browser, M2)];
  await open(c.page);
  await open(m.page);
  await pressChip(c.page, "얻기 · 붕대 1d3 · 모두");
  await expect(give(m.page)).toBeVisible();
  await expect(give(m.page).getByTestId("give-head")).toHaveText("[얻기] 붕대 ×1d3");
  await expect(give(m.page).getByTestId("give-row")).toHaveCount(2);
  await expect(give(m.page).getByTestId("give-row").filter({ hasText: "새벽" })).toContainText(/새벽\s*[123]개/);
  await pressChip(c.page, "얻기 · 붕대 · 받을 사람 정하기");
  await expect(give(m.page)).toHaveAttribute("data-st", "wait");
  await expect(give(m.page).getByTestId("give-pick")).toHaveText(["이슬", "새벽"]);
  await shot(m.page, "02-give-wait");
  await give(m.page).getByTestId("give-pick").filter({ hasText: "이슬" }).click();
  await expect(give(c.page)).toHaveAttribute("data-st", "done");
  await expect(give(c.page).getByTestId("give-row")).toHaveText([/이슬\s*1개/]);
  await shot(c.page, "03-give-done");
  // 화폐: 받은 만큼만(잔액 0)
  await pressChip(c.page, "잃기 · 붕대 99개 · 화폐 30");
  await expect(log(m.page)).toContainText("새벽이 30코인을 냈어요.");
  await expect(log(m.page)).not.toContainText("70코인");
  expect([...c.w.errors, ...c.w.csp, ...m.w.errors]).toEqual([]);
});

test("효과 줄은 모두에게 · 플래그 기록과 건너뛴 블록은 GM 쪽만", async ({ browser }) => {
  const [c, g] = [await person(browser, CO), await person(browser, GM)];
  await open(c.page);
  await open(g.page);
  await pressChip(c.page, "효과 · 누른 사람 체력 −10");
  await expect(log(c.page)).toContainText(/새벽 체력 −10 \(\d+ \/ 100\)/);
  await pressChip(c.page, "플래그 · 세계 켜고 끄기");
  await expect(log(g.page)).toContainText('플래그 "연습 플래그" 켜짐 (세계 전체)');
  await c.page.waitForTimeout(800);
  await expect(log(c.page)).not.toContainText("플래그 \"");
  await shot(g.page, "04-flag-gm");
  expect([...c.w.errors, ...g.w.errors]).toEqual([]);
});

test("연습실 [연습 브금 넣기]: GM만 · 틀린 주소는 막힘 · 넣으면 브금 블록이 그 곡으로", async ({ browser }) => {
  const g = await person(browser, GM);
  await open(g.page);
  await g.page.getByTestId("lab").scrollIntoViewIfNeeded();
  await g.page.getByTestId("lab-song").fill("https://example.com/x");
  await expect(g.page.getByTestId("lab-song")).toHaveAttribute("aria-invalid", "true");
  await expect(g.page.getByTestId("lab-song-put")).toBeDisabled();
  await g.page.getByTestId("lab-song").fill(`https://youtu.be/${SONG2}`);
  await shot(g.page, "06-lab-song");
  await g.page.getByTestId("lab-song-put").click();
  await expect(g.page.getByTestId("toast")).toContainText("연습 브금을 넣었어요");
  const c = await person(browser, CO);
  await open(c.page);
  await expect(c.page.getByTestId("lab-song")).toHaveCount(0);
  expect([...g.w.errors, ...c.w.errors]).toEqual([]);
});

test("소리 버튼 · 실제 플레이어: 세계 브금(한 곡은 끝나면 처음부터) → 이 방 블록(천천히 다른 곡) → 세계 끄기(방이 먼저) → 세계 브금으로 → 세계 끄기면 멈춤 · 이 기기만 끄기", async ({ browser }) => {
  const [c, m] = [await person(browser, CO), await person(browser, M2)];
  await open(c.page);
  await open(m.page);
  let box = await sound(m.page);
  await expect(box.getByTestId("world-sound-title")).toHaveText("눈 오는 대합실");
  // 눌렀으니(소리 버튼) 세계 브금이 실제로 들어가요 · 한 곡짜리는 끝나면 처음부터 다시(시험용 홈에서 찾음 — 멈췄었음)
  await expect.poll(() => ytNow(m.page)).toEqual({ song: VID, last: "play" });
  const before = (await ytLog(m.page)).length;
  await m.page.evaluate(() => (window as unknown as { __ytEnd: () => void }).__ytEnd());
  await expect.poll(async () => (await ytLog(m.page)).slice(before).map((x) => x[0])).toEqual(expect.arrayContaining(["seek", "play"]));
  await expect(box.getByTestId("world-sound-from")).toHaveText("세계 브금 · 세계 설정에서 정해요");
  await shot(m.page, "05-sound-world");
  await m.page.keyboard.press("Escape");
  await expect(m.page.getByTestId("world-sound-box")).toHaveCount(0);
  const mark = (await ytLog(m.page)).length;
  await pressChip(c.page, "브금 · 이 방(천천히)");
  // 실제로 다른 곡이 들어가요 — 그 전에 소리를 천천히 줄여요(시험용 홈에서 찾음: 연습 브금이 세계 브금과 같은 곡이라 안 바뀌었음)
  await expect.poll(() => ytNow(m.page)).toEqual({ song: SONG2, last: "play" });
  const vols = (await ytLog(m.page)).slice(mark).filter((x) => x[0] === "vol").map((x) => x[1] as number);
  expect(vols.slice(0, 3), "천천히 줄여요").toEqual([...vols.slice(0, 3)].sort((a, b) => b - a));
  expect(Math.min(...vols)).toBe(0);
  box = await sound(m.page);
  await expect(box.getByTestId("world-sound-title")).toHaveText("연습 브금 · 이 방");
  await expect(box.getByTestId("world-sound-from")).toHaveText('블록 "브금 · 이 방(천천히)"가 바꾼 브금 · 이 대화방만');
  await expect(log(m.page), "대화창에는 브금 카드가 없어요").not.toContainText("연습 브금");
  await m.page.keyboard.press("Escape");
  await pressChip(c.page, "브금 · 세계 전체 끄기");
  await c.page.waitForTimeout(800);
  box = await sound(m.page);
  await expect(box.getByTestId("world-sound-title"), "이 방의 값이 세계 값보다 먼저").toHaveText("연습 브금 · 이 방");
  expect((await ytNow(m.page)).song).toBe(SONG2);
  await m.page.keyboard.press("Escape");
  await pressChip(c.page, "브금 · 세계 브금으로");
  box = await sound(m.page);
  await expect(box.getByTestId("world-sound-title")).toHaveText("눈 오는 대합실");
  await expect.poll(() => ytNow(m.page)).toEqual({ song: VID, last: "play" });
  await m.page.keyboard.press("Escape");
  await pressChip(c.page, "브금 · 세계 전체 끄기");
  await expect.poll(async () => (await ytNow(m.page)).last, "실제로 멈춰요").toBe("pause");
  box = await sound(m.page);
  await expect(box.getByTestId("world-sound-title")).toHaveText("브금 없음");
  await expect(box.getByTestId("world-sound-from")).toHaveText('블록 "브금 · 세계 전체 끄기"가 브금을 껐어요');
  // 이 기기에서만 끄기
  await box.getByTestId("world-sound-bgm").click();
  await expect(box.getByTestId("world-sound-bgm")).toHaveAttribute("aria-pressed", "true");
  await expect(m.page.getByTestId("world-sound")).toHaveAttribute("data-off", "true");
  await expect(box.getByTestId("world-sound-from")).toHaveText("이 기기에서 브금을 껐어요 · 다른 사람에게는 그대로 나와요");
  await expect(m.page.getByTestId("toast")).toContainText("이 기기에서 브금을 껐어요");
  await box.getByTestId("world-sound-bgm").click();
  await pressChip(c.page, "브금 · 세계 브금으로");
  expect([...c.w.errors, ...c.w.csp, ...m.w.errors, ...m.w.csp]).toEqual([]);
});

const LOOKS = [["modern", "light"], ["sf", "teal"], ["gothic", "wine"], ["retro", "beige"]] as const;
test("테마 넷: 얻기 카드 · 소리 창의 모양이 서로 다르고 · PC와 폰에서 안 넘치고 · 누르는 자리 44px", async ({ browser }) => {
  test.setTimeout(300_000);
  const [g, a, p2] = [await person(browser, GM), await person(browser, CO), await person(browser, CO, phone)];
  await open(a.page);
  await pressChip(a.page, "효과 · 정한 사람 힘 +2(3턴)");
  await expect(give(a.page)).toHaveAttribute("data-st", "wait");
  const seen = new Set<string>();
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[a.page, "pc"], [p2.page, "phone"]] as const) {
      await open(p);
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await give(p).scrollIntoViewIfNeeded();
      await sound(p);
      await shot(p, `10-${style}-${where}`);
      expect(await fits(p), `${style} ${where}`).toBe(true);
      const geo = await p.evaluate(() => {
        const b = document.querySelector('[data-testid="world-sound-box"]')!.getBoundingClientRect();
        return b.left >= -0.5 && b.right <= window.innerWidth + 0.5 && b.bottom <= window.innerHeight + 0.5;
      });
      expect(geo, `${style} ${where} 소리 창이 화면 안`).toBe(true);
      const over = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="give-card"], [data-testid="give-card"] *, [data-testid="world-sound-box"] *')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent?.slice(0, 20)));
      expect(over, `${style} ${where} 넘침`).toEqual([]);
      const small = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="give-card"] button, [data-testid="world-sound"], [data-testid="world-sound-box"] button')].filter((e) => e.offsetParent).map((e) => [e.textContent || e.getAttribute("aria-label"), e.getBoundingClientRect()] as const).filter(([, r]) => Math.min(r.width, r.height) < 43.5).map(([t]) => t));
      expect(small, `${style} ${where} 누르는 자리`).toEqual([]);
      await p.keyboard.press("Escape");
    }
    seen.add(await a.page.evaluate(() => { const s = getComputedStyle(document.querySelector('[data-testid="give-card"]')!); return [s.border, s.borderRadius, s.clipPath, s.boxShadow, s.backgroundColor].join(); }));
  }
  expect(seen.size, "네 테마의 모양이 모두 달라요").toBe(LOOKS.length);
  for (const p of [g, a, p2]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});
