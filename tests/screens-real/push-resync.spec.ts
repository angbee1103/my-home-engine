import { expect, test, type Page } from "@playwright/test";

/**
 * 앱을 열 때 알림 주소 다시 맞추기 — **진짜 서버**에서 서버를 부른 횟수(29 문서 4장 2번 · 2026-12-27).
 *
 * 브라우저의 기기 알림 서비스(구글)만 흉내예요(바깥에 닿지 않게) — 화면 · 문 · DB는 진짜예요.
 * 같으면 push_device_add 0번 · 바뀌면 1번(그 뒤 화면으로 백 번 돌아와도 0번) · [끔]으로 끈 기기는 저절로 안 켜짐.
 */
const PW = "practice1234";

/** 기기 알림 서비스 흉내 — 지금 주소는 localStorage의 test.push에(시험이 바꿔 끼워요) */
async function stubPush(page: Page) {
  await page.addInitScript(() => {
    const KEY = "test.push";
    Object.defineProperty(Notification, "permission", { get: () => "granted", configurable: true });
    const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    type Saved = { endpoint: string; p256dh: string; auth: string; key: string };
    const read = (): Saved | null => JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
    const wrap = (s: Saved) =>
      ({
        endpoint: s.endpoint,
        options: { applicationServerKey: Uint8Array.from(atob(s.key), (c) => c.charCodeAt(0)).buffer },
        toJSON: () => ({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }),
        unsubscribe: async () => (localStorage.removeItem(KEY), true),
      }) as unknown as PushSubscription;
    PushManager.prototype.getSubscription = async () => {
      const s = read();
      return s ? wrap(s) : null;
    };
    PushManager.prototype.subscribe = async (o?: PushSubscriptionOptionsInit) => {
      const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
      const s: Saved = {
        endpoint: `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`,
        p256dh: b64(await crypto.subtle.exportKey("raw", pair.publicKey)),
        auth: b64(crypto.getRandomValues(new Uint8Array(16))),
        key: btoa(String.fromCharCode(...(o!.applicationServerKey as Uint8Array))),
      };
      localStorage.setItem(KEY, JSON.stringify(s));
      return wrap(s);
    };
  });
}

/** 문마다 부른 횟수 */
function counter(page: Page) {
  const n: Record<string, number> = {};
  page.on("request", (r) => {
    const m = /\/api\/door\/(\w+)$/.exec(r.url());
    if (m) n[m[1]!] = (n[m[1]!] ?? 0) + 1;
  });
  return n;
}
/** 화면으로 돌아온 것처럼(브라우저가 내는 신호 그대로) */
const comeBack = (page: Page, times: number) =>
  page.evaluate((k) => {
    for (let i = 0; i < k; i++) document.dispatchEvent(new Event("visibilitychange"));
  }, times);
const endpoint = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem("test.push") ?? "null") as { endpoint: string } | null)?.endpoint ?? null);

async function openHow(page: Page) {
  await page.locator('[data-testid="bell"]:visible').click();
  await page.getByTestId("bell-settings").click();
  await page.getByTestId("notify-tab-how").click();
}

test("알림 주소가 같으면 서버 0번 · 바뀌면 1번 · 끄면 저절로 안 켜짐", async ({ page }) => {
  await stubPush(page);
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill("chestnut");
  await page.getByLabel("비밀번호", { exact: true }).fill(PW);
  await page.getByRole("checkbox", { name: /로그인 유지/ }).check();
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByTestId("toast")).toContainText("로그인했어요");
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  await openHow(page);
  await page.getByTestId("notify-push-on").click();
  await expect(page.getByTestId("notify-push-on")).toHaveAttribute("aria-pressed", "true");
  const first = await endpoint(page);
  expect(first).toContain("https://fcm.googleapis.com/");

  const n = counter(page);
  const adds = () => n.push_device_add ?? 0;
  // ① 같은 주소 — 앱을 다시 열고 · 화면으로 여러 번 돌아와도 0번
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  await comeBack(page, 5);
  await page.waitForTimeout(1500);
  expect(adds(), "같으면 0번").toBe(0);

  // ② 브라우저가 구독을 잃음 — 앱을 열 때 한 번 다시 등록 · 옛 주소 줄은 빠짐(켠 기기 1대 그대로)
  await page.evaluate(() => localStorage.removeItem("test.push"));
  await page.goto("/");
  await expect.poll(adds).toBe(1);
  const second = await endpoint(page);
  expect(second).not.toBe(first);
  await page.evaluate(() => localStorage.removeItem("test.push")); // 이번에 앱을 연 동안 또 잃어도 되풀이 0
  await comeBack(page, 20);
  await page.waitForTimeout(1500);
  expect(adds(), "앱을 한 번 여는 동안 한 번까지").toBe(1);
  await page.goto("/");
  await expect.poll(adds).toBe(2);
  await openHow(page);
  await expect(page.getByTestId("notify-push-on")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("notify-how-push")).toContainText("기기 알림을 켠 기기 1대");

  // ③ [끔] — 앱을 다시 열어도 저절로 안 켜져요
  await page.getByTestId("notify-push-off").click();
  await expect(page.getByTestId("notify-push-on")).toHaveAttribute("aria-pressed", "false");
  expect(await endpoint(page)).toBeNull();
  await page.goto("/");
  await expect(page.getByTestId("home")).toBeVisible();
  await comeBack(page, 3);
  await page.waitForTimeout(1500);
  expect(adds(), "끈 기기는 그대로").toBe(2);
});
