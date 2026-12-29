import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { person } from "./helpers";

/**
 * 세계형 W2-③ 화면 시험(진짜 서버 + 흉내 실시간 서버) — 고치기 · 지우기 · 받는 사람을 고른 글 · 주사위 · 사진 · 안 읽은 수 · 고정 · 음소거 · 알림 · 테마 넷의 모양.
 * 이름과 글은 지어낸 것이에요.
 */
test.describe.configure({ mode: "serial" });
/** 시험마다 연 브라우저 창을 닫아요 — 안 닫으면 실시간에 붙은 창이 쌓여서 뒤의 시험이 느려져요 */
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

const OWNER = "pinecone";
const GM = "chestnut";
const M2 = "ginkgo";
const CO = "acorn";
const phone = { width: 390, height: 844 };
const RT = `http://127.0.0.1:${process.env.FAKE_RT_PORT ?? 54399}`;
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/w5-${name}.png` });
};
let n = 0;
const door = async <T>(page: Page, name: string, args: unknown[], write = true): Promise<T> => {
  const all = write ? [...args, `t-lns-${String(++n).padStart(16, "0")}`] : args;
  const r = await page.evaluate(async ([nm, a]) => (await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) })).json(), [name, all] as const);
  expect(r, name).toMatchObject({ ok: true });
  return (r as { data: T }).data;
};
const char = (name: string) => ({ name, pic: null, profile: {}, stats: { s1: 7, s2: 6, s3: 6, s4: 6 }, traits: { t1: 1, t2: 1, t3: 1 }, skill: { n: "매듭", d: "밧줄을 잘 묶어요" } });
let board = "";
let world = "";
let hall = "";
let deck = "";
const id: Record<string, string> = {};
const url = (r = hall) => `/b/${board}/${world}/play?r=${r}`;
const msgs = (page: Page) => page.getByTestId("msg");
const line = (page: Page, text: string) => page.locator('[data-k="msg"], [data-k="acct"]').filter({ hasText: text });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const linked = async (page: Page) => {
  await expect(page.getByTestId("typing")).toBeAttached();
  await expect.poll(async () => ((await (await fetch(RT)).json()) as { socks: number }).socks).toBeGreaterThan(0);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
};
const open = async (page: Page, r = hall) => {
  await page.goto(url(r));
  await expect(page.getByTestId("play")).toBeVisible();
  await linked(page);
};
const send = async (page: Page, text: string) => {
  await page.getByTestId("say").fill(text);
  await page.getByTestId("say").press("Enter");
};
/** 실려 온 것과 문의 답을 모두 모아요(못 볼 것이 조용히 와 있나) */
const ears = (p: { page: Page; w: { bodies: string[] } }) => {
  const frames: string[] = [];
  p.page.on("websocket", (s) => s.on("framereceived", (f) => void frames.push(String(f.payload))));
  return () => frames.join("") + p.w.bodies.join("");
};

test("준비: 세계 · 캐릭터 셋 · 방 둘", async ({ browser }) => {
  const o = await person(browser, OWNER);
  await door(o.page, "w_home_set", [{ on: true, makers: "member" }], false);
  await o.page.goto("/admin/boards");
  await o.page.getByTestId("board-add").click();
  await o.page.getByTestId("board-new-name").fill("여관 세계");
  await o.page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await o.page.getByTestId("board-new-ok").click();
  await expect(o.page).toHaveURL(/board=/);
  board = new URL(o.page.url()).searchParams.get("board")!;
  const g = await person(browser, GM);
  world = (await door<{ id: string }>(g.page, "w_create", [{ board, name: "언덕 위 여관", one: "손님이 끊이지 않는 여관" }])).id;
  const d = await door<{ approve: string; spec: string }>(g.page, "w_get", [world], false);
  await door(g.page, "w_save", [world, { approve: { from: d.approve, to: "auto" }, spec: { from: d.spec, to: "guest" } }]);
  await door(g.page, "w_status", [world, "prep", "live"]);
  const m = await person(browser, M2);
  await door(m.page, "w_char_make", [world, null, char("해무")]);
  const c = await person(browser, CO);
  await door(c.page, "w_char_make", [world, null, char("소금")]);
  for (const x of (await door<{ chars: { id: string; name: string }[] }>(g.page, "w_play", [world], false)).chars) id[x.name] = x.id;
  const room = async (name: string) => (await door<{ id: string }>(m.page, "w_room_make", [world, { name, mode: "all", hidden: false, chars: [id["해무"], id["소금"]] }])).id;
  hall = await room("여관 홀");
  deck = await room("뒷마당");
});

test("고치기 · 지우기: 보던 사람의 화면이 바로 바뀌고 · 남의 글에는 버튼이 없고 · GM은 지우기만", async ({ browser }) => {
  const [a, b, g, v] = [await person(browser, M2), await person(browser, CO), await person(browser, GM), await person(browser, null, phone)];
  for (const p of [a, b, g, v]) await open(p.page);
  await send(b.page, "문을 닫아 줘.");
  for (const p of [a, g, v]) await expect(msgs(p.page).last()).toContainText("문을 닫아 줘.");
  // 고치기
  const mine = msgs(b.page).last();
  await mine.hover();
  await shot(b.page, "01-acts");
  await mine.getByTestId("line-edit").click();
  await mine.getByTestId("edit-text").fill("창문도 닫아 줘.");
  await shot(b.page, "02-edit");
  await mine.getByTestId("edit-save").click();
  for (const p of [a, b, g, v]) {
    await expect(msgs(p.page).last()).toContainText("창문도 닫아 줘.");
    await expect(msgs(p.page).last()).toContainText("수정됨");
    await expect(msgs(p.page).filter({ hasText: "문을 닫아 줘." })).toHaveCount(0);
  }
  await msgs(a.page).last().hover();
  await expect(msgs(a.page).last().getByTestId("line-edit")).toHaveCount(0);
  await expect(msgs(a.page).last().getByTestId("line-del")).toHaveCount(0);
  // 내 글 지우기 — 묻고 지워요
  await send(b.page, "잘못 쓴 글");
  await expect(msgs(a.page).last()).toContainText("잘못 쓴 글");
  await msgs(b.page).last().hover();
  await msgs(b.page).last().getByTestId("line-del").click();
  await expect(b.page.getByTestId("del-ask")).toBeVisible();
  await shot(b.page, "03-del");
  await b.page.getByTestId("del-yes").click();
  for (const p of [a, b, g, v]) {
    await expect(p.page.getByTestId("log")).not.toContainText("잘못 쓴 글");
    await expect(msgs(p.page)).toHaveCount(2); // 자리는 남아요
  }
  // GM: 남의 글은 고치기 없이 지우기만
  await msgs(g.page).first().hover();
  await expect(msgs(g.page).first().getByTestId("line-edit")).toHaveCount(0);
  await msgs(g.page).first().getByTestId("line-del").click();
  await g.page.getByTestId("del-yes").click();
  for (const p of [a, b, v]) await expect(p.page.getByTestId("log")).not.toContainText("창문도 닫아 줘.");
  await shot(a.page, "04-gone");
  // 새로 열어도 같은 모습
  await a.page.reload();
  await expect(msgs(a.page)).toHaveCount(2);
  expect(a.w.bodies.slice(-6).join("")).not.toContain("창문도 닫아 줘.");
  for (const p of [a, b, g, v]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});

test("받는 사람을 고른 글: 그 사람과 GM에게만 바로 · 남에게는 채널로도 문으로도 안 가요", async ({ browser }) => {
  const [a, b, g, v] = [await person(browser, M2), await person(browser, CO), await person(browser, GM), await person(browser, null)];
  const [ea, ev] = [ears(a), ears(v)];
  for (const p of [a, b, g, v]) await open(p.page);
  await g.page.getByTestId("more").click();
  await shot(g.page, "05-more");
  await g.page.getByTestId("gm-say").click();
  await g.page.getByTestId("gm-pick").click();
  await g.page.getByTestId("gm-dialog").getByRole("button", { name: "소금" }).click();
  await g.page.getByTestId("gm-text").fill("바닥 밑에서 긁는 소리가 들린다.");
  await shot(g.page, "06-whisper");
  await g.page.getByTestId("gm-send").click();
  await expect(line(b.page, "긁는 소리")).toBeVisible();
  await expect(line(b.page, "긁는 소리")).toHaveAttribute("data-only", "1");
  await g.page.keyboard.press("Escape");
  await expect(line(g.page, "긁는 소리")).toContainText("소금");
  await send(a.page, "조용하네."); // 그 뒤의 방 전체 글은 그대로 이어져요
  for (const p of [a, b, g, v]) await expect(msgs(p.page).last()).toContainText("조용하네.");
  for (const p of [a, v]) await expect(line(p.page, "긁는 소리")).toHaveCount(0);
  await b.page.reload();
  await expect(line(b.page, "긁는 소리")).toBeVisible();
  for (const heard of [ea(), ev()]) expect(heard).not.toContain("긁는 소리");
  await shot(b.page, "07-whisper-got");
});

test("주사위: 창으로 · 글로 · 비밀은 굴린 사람과 GM에게만 · 공개하면 모두에게", async ({ browser }) => {
  const [a, b, g] = [await person(browser, M2), await person(browser, CO), await person(browser, GM)];
  const ea = ears(a);
  for (const p of [a, b, g]) await open(p.page);
  await b.page.getByTestId("dice-open-panel").click();
  await b.page.getByTestId("dice-panel").getByRole("button", { name: "보정 하나 더" }).or(b.page.getByTestId("dice-panel").locator("button").filter({ hasText: "+" }).last()).first().click();
  await shot(b.page, "08-dice-panel");
  await b.page.getByTestId("dice-roll").click();
  for (const p of [a, b, g]) await expect(p.page.getByTestId("dice")).toHaveCount(1);
  expect(await a.page.getByTestId("dice-result").innerText()).toBe(await b.page.getByTestId("dice-result").innerText());
  await b.page.keyboard.press("Escape");
  // 글로 치면 보내는 대신 굴려요
  await send(b.page, "choice[왼쪽 문, 오른쪽 문]");
  await expect(a.page.getByTestId("dice-result").last()).toHaveText(/^(왼쪽|오른쪽) 문$/);
  await send(b.page, "비밀 choice[숨긴 답, 숨긴 답]");
  for (const p of [b, g]) await expect(p.page.getByTestId("dice")).toHaveCount(3);
  await send(b.page, "굴렸어.");
  await expect(msgs(a.page).last()).toContainText("굴렸어.");
  await expect(a.page.getByTestId("dice")).toHaveCount(2);
  expect(ea()).not.toContain("숨긴 답");
  await expect(g.page.getByTestId("dice-open")).toHaveCount(0); // 남의 비밀은 GM도 공개 못 해요
  await shot(b.page, "09-dice");
  await b.page.getByTestId("dice-open").click();
  await expect(a.page.getByTestId("dice")).toHaveCount(3);
  await expect(a.page.getByTestId("dice-result").last()).toHaveText("숨긴 답");
  // 공개된 줄은 굴린 자리에(그 뒤의 글보다 앞)
  expect((await a.page.locator('[data-k="msg"]').last().innerText())).toContain("굴렸어.");
});

test("사진: 여러 장과 글을 같이 · 남의 화면에 바로 · 누르면 원본 · 지우면 주소도 안 열려요", async ({ browser }) => {
  const [a, b] = [await person(browser, M2), await person(browser, CO)];
  for (const p of [a, b]) await open(p.page);
  await b.page.getByTestId("more").click();
  await b.page.getByTestId("photo-open").click();
  const pic = async (background: string, width: number, height: number) => ({ name: "지어낸.png", mimeType: "image/png", buffer: await sharp({ create: { width, height, channels: 3, background } }).png().toBuffer() });
  await b.page.getByTestId("photo-file").setInputFiles([await pic("#7a9e7e", 640, 400), await pic("#b5838d", 400, 640), await pic("#6d8ea0", 500, 500)]);
  await expect(b.page.getByTestId("photo-send")).toBeEnabled({ timeout: 30_000 });
  await b.page.getByTestId("photo-text").fill("마당에서 찍었어.");
  await shot(b.page, "10-photo");
  await b.page.getByTestId("photo-send").click();
  for (const p of [a, b]) {
    await expect(line(p.page, "마당에서 찍었어.").getByTestId("photos").locator('span[style*="background-image"]')).toHaveCount(3, { timeout: 15_000 });
  }
  expect((await a.page.getByTestId("photos").boundingBox())!.width).toBeGreaterThan(300);
  await shot(a.page, "11-photo-got");
  await a.page.getByTestId("photos").locator("button").first().click();
  await expect(a.page.getByRole("dialog")).toBeVisible();
  await shot(a.page, "12-photo-big");
  await a.page.keyboard.press("Escape");
  const file = (await door<{ lines: { media: { file: string }[] }[] }>(a.page, "w_msgs", [hall, null], false)).lines.flatMap((l) => l.media)[0]!.file;
  await line(b.page, "마당에서 찍었어.").hover();
  await line(b.page, "마당에서 찍었어.").getByTestId("line-del").click();
  await b.page.getByTestId("del-yes").click();
  await expect(a.page.getByTestId("photos")).toHaveCount(0);
  const r = await a.page.evaluate(async (f) => (await fetch("/api/door/file_url", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: [{ file: f }] }) })).json(), file);
  expect(r).toMatchObject({ ok: false });
});

/** 1초짜리 단색 영상(직접 만든 것 · 64×36 · webm) */
const CLIP = "GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAJIEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggEeTbuMU6uEHFO7a1OsggIy7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjAuMTYuMTAwV0GNTGF2ZjYwLjE2LjEwMESJiECPQAAAAAAAFlSua8GuAQAAAAAAADjXgQFzxYgQ7lcnx8zwr5yBACK1nIN1bmSIgQCGhVZfVlA4g4EBI+ODhA7msoDgibCBQLqBJJqBAhJUw2f8c3OgY8CAZ8iaRaOHRU5DT0RFUkSHjUxhdmY2MC4xNi4xMDBzc9ZjwItjxYgQ7lcnx8zwr2fIoUWjh0VOQ09ERVJEh5RMYXZjNjAuMzEuMTAyIGxpYnZweGfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDEuMDAwMDAwMDAwAB9DtnVAjeeBAKPAgQAAgFADAJ0BKkAAJAAARwiFhYiFhIgCAgJ1qgP4AgcI4P30Js8uAP77aJf/PTNeYP8nP/25H+3I/25H/7bCAKOWgQD6ANEBAAEQEAAYABhYL/QACIwAAKOWgQH0ANEBAAEQEAAYABhYL/QACIwAAKOWgQLuANEBAAEQEAAYABhYL/QACIwAABxTu2uRu4+zgQC3iveBAfGCAZ/wgQM=";
test("영상: 하나 올리고 · 누르기 전에는 안 받고 · 누르면 소리 없이 나와요", async ({ browser }) => {
  const [a, b] = [await person(browser, M2), await person(browser, CO)];
  for (const p of [a, b]) await open(p.page);
  await b.page.getByTestId("more").click();
  await b.page.getByTestId("photo-open").click();
  await b.page.getByTestId("video-file").setInputFiles({ name: "지어낸.webm", mimeType: "video/webm", buffer: Buffer.from(CLIP, "base64") });
  await expect(b.page.getByTestId("photo-send")).toBeEnabled({ timeout: 30_000 });
  await b.page.getByTestId("photo-send").click();
  const asked: string[] = [];
  a.page.on("request", (r) => void (/webm|file_url/.test(r.url()) && asked.push(r.url())));
  await expect(a.page.getByTestId("clip-play")).toBeVisible();
  await shot(a.page, "17-clip");
  expect(asked).toEqual([]);
  await a.page.getByTestId("clip-play").click();
  await expect.poll(() => a.page.getByTestId("clip").evaluate((v) => [(v as HTMLVideoElement).readyState >= 2, (v as HTMLVideoElement).muted])).toEqual([true, true]);
  await shot(a.page, "18-clip-on");
  expect([...a.w.errors, ...a.w.csp, ...b.w.errors, ...b.w.csp]).toEqual([]);
});

test("안 읽은 수 · 고정 · 음소거 · 알림: 다른 방의 새 글이 숫자로 · 열면 사라지고 · 알림에서 그 방으로", async ({ browser }) => {
  const [a, b] = [await person(browser, M2), await person(browser, CO)];
  await open(a.page, deck);
  await open(b.page, hall);
  const row = a.page.getByTestId("room").filter({ hasText: "여관 홀" });
  await row.click(); // 한 번 읽어 두고
  await expect(a.page.getByTestId("room-name")).toHaveText("여관 홀");
  await expect(msgs(a.page).last()).toBeVisible();
  await a.page.waitForTimeout(500);
  await a.page.getByTestId("room").filter({ hasText: "뒷마당" }).click();
  await expect(a.page.getByTestId("room-name")).toHaveText("뒷마당");
  await linked(a.page);
  await expect(row.getByTestId("unread")).toHaveCount(0);
  await send(b.page, "홀에 남긴 글");
  await expect(row.getByTestId("unread")).toHaveText("1");
  await send(b.page, "@해무 어디야?");
  await expect(row.getByTestId("unread")).toHaveText("2");
  await shot(a.page, "13-unread");
  // 종 → 그 방으로
  await a.page.reload();
  await expect(row.getByTestId("unread")).toHaveText("2");
  await a.page.getByTestId("bell").first().click();
  const note = a.page.getByTestId("bell-line").filter({ hasText: "여관 홀" });
  await expect(note).toHaveCount(2); // 새 메시지 · 불림
  await shot(a.page, "14-bell");
  expect(await note.allInnerTexts().then((x) => x.join(" "))).not.toContain("어디야");
  await note.first().click();
  await expect(a.page.getByTestId("room-name")).toHaveText("여관 홀");
  await expect(msgs(a.page).last()).toContainText("내 캐릭터 호출");
  await shot(a.page, "15-called");
  await a.page.waitForTimeout(600);
  await a.page.getByTestId("room").filter({ hasText: "뒷마당" }).click();
  await linked(a.page);
  await expect(row.getByTestId("unread")).toHaveCount(0);
  // 고정 — 맨 위로
  await a.page.locator("li").filter({ has: a.page.getByTestId("room").filter({ hasText: "뒷마당" }) }).getByTestId("room-pin").click();
  await expect(a.page.getByTestId("room").first()).toContainText("뒷마당");
  await expect(a.page.getByTestId("room").first()).toContainText("고정");
  // 음소거 — 숫자도 알림도 안 와요
  await a.page.getByTestId("world-gear").click();
  await shot(a.page, "16-prefs");
  await a.page.getByTestId(`pref-${hall}`).getByRole("button").last().click();
  await a.page.keyboard.press("Escape");
  await expect(row).toContainText("음소거");
  await send(b.page, "@해무 들려?");
  await a.page.waitForTimeout(1200);
  await expect(row.getByTestId("unread")).toHaveCount(0);
  await a.page.reload();
  await expect(a.page.getByTestId("room").first()).toContainText("뒷마당");
  await expect(row).toContainText("음소거");
  expect([...a.w.errors, ...a.w.csp, ...b.w.errors, ...b.w.csp]).toEqual([]);
});

test("보던 방에서 다른 주소로 떠나면 바로 알림이 와요 — 떠나는 신호가 끊기지 않음", async ({ browser }) => {
  const [a, b] = [await person(browser, M2), await person(browser, CO)];
  await open(b.page, hall);
  const count = () => a.page.evaluate(async () => (await (await fetch("/api/door/notify_count", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: [] }) })).json()) as { data: unknown });
  await open(a.page, deck);
  await a.page.goto("/");
  const before = JSON.stringify(await count());
  await a.page.waitForTimeout(600);
  // 뒷마당에서 글이 오면 — "보고 있는 사람"으로 남아 있으면 PRESENCE.keepSec 동안 안 와요
  await open(b.page, deck);
  await send(b.page, "뒷마당에 남긴 글");
  await expect.poll(async () => JSON.stringify(await count()), { timeout: 10_000 }).not.toBe(before);
});

test("폰: 말풍선을 누르면 버튼 줄 · 고치기 · 주사위 창 · 더 보기 — 넘치지 않고 44px", async ({ browser }) => {
  const { page, w } = await person(browser, CO, phone);
  await open(page);
  await page.getByTestId("say").fill("폰에서 쓴 글");
  await page.getByTestId("send").tap();
  const l = line(page, "폰에서 쓴 글");
  await l.locator("p").tap();
  await expect(l.getByTestId("line-edit")).toBeVisible();
  await shot(page, "20-phone-acts");
  for (const t of ["keep", "line-edit", "line-del"]) {
    const b = (await l.getByTestId(t).boundingBox())!;
    expect(Math.min(b.width, b.height), t).toBeGreaterThanOrEqual(44);
  }
  await l.getByTestId("line-edit").tap();
  await page.getByTestId("edit-text").fill("폰에서 고친 글");
  await shot(page, "21-phone-edit");
  await page.getByTestId("edit-save").tap();
  await expect(line(page, "폰에서 고친 글")).toBeVisible();
  for (const [t, name] of [["dice-open-panel", "22-phone-dice"], ["more", "23-phone-more"]] as const) {
    await page.getByTestId(t).tap();
    await page.waitForTimeout(150);
    await shot(page, name);
    const b = (await page.locator('[data-k="pop"]').boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(390);
    expect(b.y).toBeGreaterThanOrEqual(0);
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-k="pop"]')).toHaveCount(0);
  }
  await page.getByTestId("rooms-open").tap();
  await page.waitForTimeout(250);
  await shot(page, "24-phone-rooms");
  expect(await fits(page)).toBe(true);
  expect([...w.errors, ...w.csp]).toEqual([]);
});

const LOOKS = [["modern", "light"], ["sf", "teal"], ["gothic", "wine"], ["retro", "beige"]] as const;
test("테마 넷: 대화 모양이 서로 다르고 · 가로로 안 넘치고 · 누르는 자리 44px · 메뉴가 안 잘려요", async ({ browser }) => {
  test.setTimeout(240_000);
  const [g, b, m] = [await person(browser, GM), await person(browser, CO), await person(browser, CO, phone)];
  await door(g.page, "w_msg_send", [hall, { t: "acct" }, "벽난로의 불씨가 천천히 사그라든다.", {}]);
  await door(g.page, "w_msg_send", [hall, { t: "acct" }, "소금의 주머니 안에서 열쇠가 차갑게 식어 있다.", { to: [id["소금"]] }]);
  await door(b.page, "w_msg_send", [hall, { t: "char", id: id["소금"] }, "불을 더 피울까? 장작이 아직 남아 있을 거야.\n뒷마당에 쌓아 둔 걸 봤어.", {}]);
  const a = await person(browser, M2);
  await door(a.page, "w_msg_send", [hall, { t: "char", id: id["해무"] }, "나는 괜찮아. @소금 너는?", {}]);
  await door(b.page, "w_dice", [hall, { t: "char", id: id["소금"] }, { t: "num", n: 2, s: 6, m: 1 }, true]);
  const seen = new Set<string>();
  for (const [style, pal] of LOOKS) {
    const d = (await door<{ design: { style: string; pal: string } }>(g.page, "w_get", [world], false)).design;
    if (d.style !== style) await door(g.page, "w_save", [world, { style: { from: d.style, to: style }, pal: { from: d.pal, to: pal } }]);
    for (const [p, where] of [[b.page, "pc"], [m.page, "phone"]] as const) {
      await p.goto(url());
      await expect(p.getByTestId("play")).toHaveAttribute("data-style", style);
      await linked(p);
      await shot(p, `30-${style}-${where}`);
      expect(await fits(p), `${style} ${where}`).toBe(true);
      // 글이 칸 밖으로 안 나가요
      const over = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-k="tx"], [data-k="nm"], [data-k="ph"], [data-k="sys"], [data-k="acct"], [data-k="dice"]')].filter((e) => e.offsetParent && (e.scrollWidth > e.clientWidth + 1 || (!/^(nm|ph)$/.test(e.dataset.k!) && e.scrollHeight > e.clientHeight + 1))).map((e) => `${e.dataset.k}: ${e.innerText.slice(0, 20)}`));
      expect(over, `${style} ${where}`).toEqual([]);
      for (const t of ["send", "more", "dice-open-panel", "speaker"]) {
        const x = (await p.getByTestId(t).boundingBox())!;
        expect(Math.min(x.width, x.height), `${style} ${where} ${t}`).toBeGreaterThanOrEqual(44);
      }
      // 주사위 창이 칸에 안 잘리고 맨 위에 있어요
      await p.getByTestId("dice-open-panel").click();
      await shot(p, `31-${style}-${where}-pop`);
      const top = await p.locator('[data-k="pop"]').evaluate((e) => {
        const r = e.getBoundingClientRect();
        return [[r.left + 6, r.top + 6], [r.right - 6, r.top + 6], [r.left + r.width / 2, r.bottom - 6]].every(([x, y]) => e.contains(document.elementFromPoint(x!, y!)));
      });
      expect(top, `${style} ${where}`).toBe(true);
      await p.keyboard.press("Escape");
      if (where === "phone") {
        await p.getByTestId("room-menu").tap();
        const all = await p.locator('[data-k="pop"]').evaluate((e) => {
          const r = e.getBoundingClientRect();
          return e.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 8));
        });
        expect(all, `${style} 방 메뉴`).toBe(true);
        await p.keyboard.press("Escape");
        await p.getByTestId("play-tab-status").tap();
        await shot(p, `32-${style}-status`);
        expect(await fits(p)).toBe(true);
      } else {
        seen.add(await p.locator('[data-k="msg"][data-me] [data-k="tx"]').last().evaluate((e) => ((s) => [s.borderTopWidth, s.borderTopLeftRadius, s.paddingLeft, s.boxShadow === "none", s.backgroundColor].join())(getComputedStyle(e))));
        if (style === "retro") expect(await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-testid="play"] *')].filter((e) => getComputedStyle(e).boxShadow !== "none").map((e) => e.outerHTML.slice(0, 90))), "레트로는 그림자 0").toEqual([]);
      }
    }
  }
  expect(seen.size).toBe(LOOKS.length);
  for (const p of [b, m]) expect([...p.w.errors, ...p.w.csp]).toEqual([]);
});
