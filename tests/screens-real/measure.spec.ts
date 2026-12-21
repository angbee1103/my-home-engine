import { writeFileSync, mkdirSync } from "node:fs";
import { expect, test, type BrowserContext, type CDPSession, type Page } from "@playwright/test";
import { BUDGET } from "../budget/meter";
import { NOT_COUNTED, SCREENS, type ScreenPlan } from "../budget/screens";
import { READ_DOORS } from "../../lib/data/server/remote";

/**
 * 화면 하나를 열 때 **브라우저가 실제로 보내는 요청**을 재요(백엔드 B16 · 24 문서 5-1 · D10 1장 B3).
 *
 * - 진짜 서버 빌드에서 화면을 열고, 크롬의 네트워크 기록(CDP)으로 요청마다 "네트워크로 갔나 · 기기에 받아 둔 것을 썼나 · 몇 바이트"를 세요.
 *   Vercel이 세는 \"요청 수\"(화면 파일 · 문 호출을 전부 셈 · 사진은 R2로 바로라 안 셈)와 같은 자리예요.
 * - 처음 들어올 때(빈 브라우저) / 다시 들어올 때(같은 브라우저로 같은 화면을 다시)를 따로 재요.
 * - 문 호출은 이름을 기록해 tests/budget/screens.ts의 계획과 견줘요(화면이 바뀌어 계획과 어긋나면 떨어져요 —
 *   DB에서 받는 양은 tests/db/budget-all.test.ts가 그 계획을 DB에 다시 돌려 재요).
 * - 결과는 test-results-measure/*.json(한 달 계산표 scripts/budget/month.mjs가 모아요 · D10-B16에 옮겨요).
 */

type Hit = { url: string; kind: string; net: boolean; bytes: number; door?: string; args?: unknown[]; batch?: [string, unknown[]][] };
const DIR = "test-results-measure";

async function recorder(page: Page): Promise<{ cdp: CDPSession; hits: Hit[]; reset: () => void }> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  const pending = new Map<string, Hit>();
  const hits: Hit[] = [];
  cdp.on("Network.requestWillBeSent", (e) => {
    const u = e.request.url;
    if (!u.startsWith("http")) return;
    const door = u.match(/\/api\/door\/([a-z][a-z_]*)/)?.[1];
    let args: unknown[] | undefined;
    try {
      args = u.includes("/api/door/") && e.request.postData ? (JSON.parse(e.request.postData) as { args: unknown[] }).args : undefined;
    } catch {
      args = undefined;
    }
    // 여러 읽기 문을 한 번에(B16 · /api/door/_batch) — 요청은 하나 · 문은 묶음 안의 이름들
    const batch = u.endsWith("/api/door/_batch") ? (args as [string, unknown[]][] | undefined) : undefined;
    pending.set(e.requestId, { url: u.replace(/^https?:\/\/[^/]+/, ""), kind: door || batch ? "door" : e.type ?? "Other", net: true, bytes: 0, ...(batch ? { door: "_batch", batch } : door ? { door, args } : {}) });
  });
  cdp.on("Network.responseReceived", (e) => {
    const h = pending.get(e.requestId);
    if (h && (e.response.fromDiskCache || e.response.fromServiceWorker || e.response.fromPrefetchCache)) h.net = false;
    if (h && /127\.0\.0\.1:9000/.test(e.response.url)) h.kind = "storage";
  });
  cdp.on("Network.requestServedFromCache", (e) => {
    const h = pending.get(e.requestId);
    if (h) h.net = false;
  });
  cdp.on("Network.loadingFinished", (e) => {
    const h = pending.get(e.requestId);
    if (!h) return;
    h.bytes = e.encodedDataLength;
    hits.push(h);
    pending.delete(e.requestId);
  });
  return { cdp, hits, reset: () => (hits.length = 0) };
}

async function signIn(ctx: BrowserContext, who: ScreenPlan["who"]) {
  if (who === "guest") return;
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(who === "owner" ? "pinecone" : "chestnut");
  await page.getByLabel("비밀번호", { exact: true }).fill("practice1234");
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByTestId("toast")).toContainText("로그인했어요");
  await page.close();
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
}

for (const s of SCREENS) {
  test(`요청 세기 · ${s.who} · ${s.name}`, async ({ browser }) => {
    // 시험마다 다른 "접속한 곳" — 같은 곳에서 10분에 로그인 30번이면 잠겨요(LOGIN_IP_LOCK · 성공한 로그인도 세요)
    const ip = `198.51.100.${(SCREENS.indexOf(s) % 200) + 20}`;
    const ctx = await browser.newContext({ locale: "ko-KR", timezoneId: "Asia/Seoul", viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": ip } });
    await signIn(ctx, s.who);
    const page = await ctx.newPage();
    const r = await recorder(page);
    // 처음: 이 브라우저가 이 홈의 화면 파일을 아직 안 받은 때 — 로그인 화면이 받은 몫은 빼려고 캐시를 비워요
    await r.cdp.send("Network.clearBrowserCache");
    await page.goto(s.path);
    await settle(page);
    const cold = [...r.hits];
    // 다시: 다른 곳을 들렀다 같은 화면을 새로 열어요(주소창에 다시 쳐서 들어옴)
    await page.goto("/login");
    await settle(page);
    r.reset();
    await page.goto(s.path);
    await settle(page);
    const warm = [...r.hits];
    // 시험마다 파일 하나(떨어진 시험 뒤에는 일꾼이 새로 떠서 메모리가 비어요) — 모으기는 scripts/budget/month.mjs
    mkdirSync(DIR, { recursive: true });
    writeFileSync(`${DIR}/${s.who}-${s.path.replace(/[^a-z0-9]+/gi, "_")}.json`, JSON.stringify({ who: s.who, name: s.name, path: s.path, cold, warm }));

    // 문 호출: 계획과 같은 이름 · 예산 안
    // 읽기 문만 견줘요 — 쓰기 문(예: memo_seen = 이 타래를 어디까지 봤나)은 "새"가 있을 때만 불려서 시험 자료의 날짜 · 시각에 따라 달라져요
    const doors = (hs: Hit[]) => hs.flatMap((h) => (h.batch ? h.batch.map((b) => b[0]) : h.door ? [h.door] : [])).filter((d) => READ_DOORS.has(d)).sort();
    expect.soft(doors(cold), `${s.name}: 화면이 부르는 문(tests/budget/screens.ts의 계획)`).toEqual([...s.doors.map((d) => d[0])].sort());
    // 들어올 때의 호출 수 = 화면 틀(누구인가 · 홈 · 설치 상태 · 게시판 목록 · 테마 · 위젯 · 종 숫자 …)의 문 + 그 화면의 문 — 한 달 계산표가 그대로 써요.
    // 홈 안에서 옮길 때의 예산은 tests/db/budget-all.test.ts와 아래 "옮겨 다니기"가 봐요.
    expect.soft(doors(cold).filter((d) => !NOT_COUNTED.has(d)).length, `${s.name}: 들어올 때 문 ${doors(cold).join(" · ")}`).toBeLessThanOrEqual(BUDGET.entry.doors);
    // 서버에 간 요청(여러 읽기 문은 한 번에 묶여 하나 — DOOR_BATCH)
    expect.soft(cold.filter((h) => h.door).length, `${s.name}: 들어올 때 서버 문 요청`).toBeLessThanOrEqual(BUDGET.entry.requests);
    await ctx.close();
  });
}

/**
 * 들어와서 홈 안에서 옮겨 다닐 때(주소창이 아니라 화면의 링크로) — 화면 틀의 문(누구인가 · 홈 · 게시판 목록 · 테마 · 위젯)은
 * 처음 한 번만 받고 그 뒤로는 그 화면의 문만 불러야 해요(TanStack Query가 기억 · R10).
 */
const JOURNEY: { who: "guest" | "member1"; steps: { name: string; href: string }[] }[] = [
  {
    who: "member1",
    steps: [
      { name: "포스팅 목록", href: "/b/b-diary" },
      { name: "포스팅 글", href: "/b/b-diary/p-%EC%9D%BC%EA%B8%B0-all" },
      { name: "메모 목록", href: "/b/b-memo" },
      { name: "세션 목록", href: "/b/b-session" },
      { name: "홈으로", href: "/" },
    ],
  },
  {
    who: "guest",
    steps: [
      { name: "포스팅 목록", href: "/b/b-diary" },
      { name: "포스팅 글", href: "/b/b-diary/p-%EC%9D%BC%EA%B8%B0-all" },
      { name: "홈으로", href: "/" },
    ],
  },
];

for (const j of JOURNEY) {
  test(`요청 세기 · ${j.who} · 홈에서 링크로 옮겨 다니기`, async ({ browser }) => {
    const ctx = await browser.newContext({ locale: "ko-KR", timezoneId: "Asia/Seoul", viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${j.who === "guest" ? 240 : 241}` } });
    await signIn(ctx, j.who);
    const page = await ctx.newPage();
    const r = await recorder(page);
    await page.goto("/");
    await settle(page);
    const steps: { name: string; hits: Hit[] }[] = [{ name: "홈(주소창)", hits: [...r.hits] }];
    // 홈을 연 채로는 누르지 않은 화면을 미리 받지 않아요(링크 미리 받기 끔 — components/common/Link.tsx)
    expect.soft(r.hits.filter((h) => h.net && h.url.includes("_rsc=")).length, "홈에서 링크 미리 받기").toBe(0);
    for (const st of j.steps) {
      r.reset();
      // 화면 안의 링크를 눌러 옮겨요(없으면 브라우저 기록 쪽으로 — 주소창으로 새로 열지 않아요)
      const link = page.locator(`a[href="${decodeURI(st.href)}"], a[href="${st.href}"]`).first();
      if (await link.count()) await link.click();
      else await page.evaluate((h) => (window as unknown as { next?: { router?: { push: (u: string) => void } } }).next?.router?.push(h), st.href);
      await page.waitForURL((u) => decodeURI(u.pathname) === decodeURI(st.href.split("?")[0]!), { timeout: 15_000 });
      await settle(page);
      steps.push({ name: st.name, hits: [...r.hits] });
    }
    mkdirSync(DIR, { recursive: true });
    writeFileSync(`${DIR}/journey-${j.who}.json`, JSON.stringify({ who: j.who, steps }));
    // 홈 안에서 옮길 때 화면 틀의 문을 다시 부르지 않아요 · 서버 문 요청은 화면 예산 안 · 링크 미리 받기 0(B16)
    for (const st of steps.slice(1)) {
      expect.soft(st.hits.filter((h) => h.door).length, `${st.name}: 서버 문 요청`).toBeLessThanOrEqual(BUDGET.screen.calls);
      expect.soft(st.hits.filter((h) => h.net && h.url.includes("_rsc=")).length, `${st.name}: 화면 받기(RSC)는 누른 화면 하나만`).toBeLessThanOrEqual(1);
      const again = st.hits.flatMap((h) => (h.batch ? h.batch.map((b) => b[0]) : h.door ? [h.door] : [])).filter((d) => ["get_viewer", "get_home", "install_state", "list_boards", "list_themes"].includes(d));
      expect.soft(again, `${st.name}: 화면 틀의 문을 다시 불렀어요`).toEqual([]);
    }
    await ctx.close();
  });
}
