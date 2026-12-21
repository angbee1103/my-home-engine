import { expect, test } from "@playwright/test";

/**
 * 홈 화면에 추가 → 앱으로(2026-12-09 · 갤럭시 삼성 인터넷에서 툴바가 남던 것).
 * 안드로이드 크롬 · 삼성 인터넷이 앱으로 설치하는 조건을 진짜 배포 판으로 확인해요:
 * 설명서가 붙어 있고 · 이름 · 아이콘(PNG가 정말 그 크기) · 서비스 워커가 등록되고 화면을 맡음.
 */
const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC 하나로 충분");

/** PNG 머리에서 가로 · 세로를 읽어요 */
function pngSize(buf: Buffer): { w: number; h: number } | null {
  const sig = buf.subarray(0, 8).toString("hex");
  if (sig !== "89504e470d0a1a0a") return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

test("설명서 · 아이콘 셋이 안드로이드 설치 조건을 채워요", async ({ page, request }, info) => {
  pcOnly(info);
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBeTruthy();
  const res = await request.get(href!);
  expect(res.status()).toBe(200);
  const m = (await res.json()) as { name?: string; short_name?: string; display?: string; start_url?: string; icons?: Array<{ src: string; sizes: string; type: string; purpose?: string }> };
  expect(m.name).toBeTruthy();
  expect(m.short_name).toBeTruthy();
  expect(m.display).toBe("standalone");
  expect(m.start_url).toBe("/");
  for (const icon of m.icons ?? []) {
    const r = await request.get(icon.src);
    expect(r.status(), icon.src).toBe(200);
    expect(r.headers()["content-type"]).toContain("image/png");
    const size = pngSize(Buffer.from(await r.body()));
    const [w, h] = icon.sizes.split("x").map(Number);
    expect(size, icon.src).toEqual({ w, h });
  }
  expect((m.icons ?? []).map((i) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  // 없는 아이콘 이름은 없음(아무 이름으로나 그림을 만들어 주지 않아요)
  expect((await request.get("/app-icon/999.png")).status()).toBe(404);
});

test("서비스 워커가 등록돼 이 홈을 맡아요 · 저장해 두지 말라는 머리말", async ({ page, request }, info) => {
  pcOnly(info);
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  const scope = await page.evaluate(async () => {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((ok) => setTimeout(() => ok(null), 10_000))]);
    return reg ? reg.scope : null;
  });
  expect(scope).toBe(new URL("/", page.url()).toString());
  const sw = await request.get("/sw.js");
  expect(sw.status()).toBe(200);
  expect(sw.headers()["cache-control"]).toContain("no-cache");
  expect(sw.headers()["content-type"]).toContain("javascript");
});

test("기기 알림(B13): 서비스 워커가 받으면 알림을 띄우고 · 열린 화면에 신호 · 누르면 이 홈 안의 주소만", async ({ page, context }, info) => {
  pcOnly(info);
  await context.grantPermissions(["notifications"]);
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  const origin = new URL(page.url()).origin;
  await page.evaluate(async () => {
    await Promise.race([navigator.serviceWorker.ready, new Promise((ok) => setTimeout(ok, 10_000))]);
    (window as unknown as { __sig: number }).__sig = 0;
    navigator.serviceWorker.addEventListener("message", (e) => {
      if ((e.data as { type?: string })?.type === "v2-notify") (window as unknown as { __sig: number }).__sig++;
    });
  });
  // 브라우저 개발 도구의 길로 기기 알림을 그 서비스 워커에 보내요(진짜 서비스가 풀어서 건네는 것과 같은 글)
  const cdp = await context.newCDPSession(page);
  await cdp.send("ServiceWorker.enable");
  const regs: { registrationId: string; scopeURL: string }[] = [];
  cdp.on("ServiceWorker.workerRegistrationUpdated", (e: { registrations: { registrationId: string; scopeURL: string }[] }) => regs.push(...e.registrations));
  await expect.poll(() => regs.length, { timeout: 10_000 }).toBeGreaterThan(0);
  const send = (data: unknown) => cdp.send("ServiceWorker.deliverPushMessage", { origin, registrationId: regs[0]!.registrationId, data: JSON.stringify(data) });
  await send({ t: "시험 홈", b: "댓글이 달렸어요", u: "/b/b-1/p-1#comments", g: "abc", i: "/app-icon/192.png" });
  // 열린 화면에 "새 알림" 신호(종 숫자를 다시 받게) — 알림을 띄우는 것과 따로 와요
  await expect.poll(() => page.evaluate(() => (window as unknown as { __sig: number }).__sig), { timeout: 10_000 }).toBe(1);
  const shown = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => [n.tag, n.title, n.body, (n.data as { url: string }).url]));
  await page.waitForTimeout(1500);
  // 자동 시험의 머리 없는 크롬은 알림 칸이 없어서 알림을 띄우지 못해요 — 띄우는 몫은 화면이 있는 크롬(작업 공간 · 진짜 기기)에서 봐요
  test.skip((await shown()).length === 0, "이 브라우저는 알림을 띄우지 않아요(머리 없는 크롬)");
  expect(await shown()).toEqual([["abc", "시험 홈", "댓글이 달렸어요", `${origin}/b/b-1/p-1#comments`]]);
  // 바깥 주소는 홈으로 바꿔 둬요(눌러도 이 홈 밖으로 안 감)
  await send({ t: "x", b: "y", u: "https://evil.example/steal", g: "def" });
  await expect.poll(async () => (await shown()).map((n) => [n[0], n[3]]), { timeout: 10_000 }).toContainEqual(["def", `${origin}/`]);
});
