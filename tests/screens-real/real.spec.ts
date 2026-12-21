import { expect, test, type Browser, type Page } from "@playwright/test";
import { solidPng } from "../screens/png";

/**
 * 진짜 서버로 도는 화면 시험(백엔드 B16 · 25 문서 6장 "중요한 길만").
 *
 * 화면은 가짜 자료가 아니라 **진짜 서버 빌드**(NEXT_PUBLIC_DATA_SOURCE=server) + 시험 자료를 넣은 PostgreSQL + S3 꼴 저장소(moto · MinIO)로 돌아요.
 * 준비 · 돌리는 법은 playwright.real.config.ts 맨 위. 계정은 시험 자료(tests/seed)의 지어낸 계정이에요.
 *
 * 모든 시험에서: CSP(B16부터 진짜로 걸림)에 막힌 것 0 · 화면 오류 0 · 응답 본문의 표식 낱말(CANARY-) 0(손님 쪽).
 */

const PW = "practice1234";
const ID = { owner: "pinecone", member1: "chestnut" } as const;

/** CSP에 막힌 것 · 화면 오류를 모아요 */
async function watch(page: Page): Promise<{ csp: string[]; errors: string[] }> {
  const out = { csp: [] as string[], errors: [] as string[] };
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ← ${e.blockedURI}`);
    });
  });
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    if (/Content Security Policy|Refused to/i.test(t)) out.csp.push(t);
    // 일부러 막힌 답(권한 없음 · 없음)의 404 · 403은 화면 오류가 아니에요
    else if (!/Failed to load resource: the server responded with a status of (401|403|404)/.test(t)) out.errors.push(t);
  });
  page.on("pageerror", (e) => out.errors.push(String(e)));
  return out;
}
async function cspOf(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []).catch(() => []);
}

async function login(page: Page, who: keyof typeof ID) {
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(ID[who]);
  await page.getByLabel("비밀번호", { exact: true }).fill(PW);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByTestId("toast")).toContainText("로그인했어요");
}

async function newPage(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ locale: "ko-KR", timezoneId: "Asia/Seoul", viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  return ctx.newPage();
}

test.describe.configure({ mode: "serial" });

test("손님: 홈 · 목록 · 전체 공개 글은 보이고 · 비공개 · 멤버 공개는 내용 0 · 막힌 것 0", async ({ page }) => {
  const w = await watch(page);
  const bodies: string[] = [];
  page.on("response", async (r) => {
    if (r.url().includes("/api/door/")) bodies.push(await r.text().catch(() => ""));
  });
  for (const path of ["/", "/b/b-diary", "/b/b-diary/p-%EC%9D%BC%EA%B8%B0-all", "/b/b-memo", "/b/b-memo/p-memo-private", "/b/b-card", "/b/b-pair", "/b/b-session", "/b/b-session/p-session-1/log", "/b/b-album", "/login", "/join"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await cspOf(page), `${path} CSP`).toEqual([]);
  }
  await page.goto("/b/b-diary/p-%EC%9D%BC%EA%B8%B0-all");
  await expect(page.getByTestId("post-body")).toBeVisible();
  expect(bodies.length).toBeGreaterThan(10);
  expect(bodies.filter((b) => b.includes("CANARY-")), "손님이 받은 답에 숨긴 표식").toEqual([]);
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
});

test("글쓰기: 한 브라우저(주인)에서 쓴 글이 다른 브라우저(멤버)에서 보여요 · 사진 올리기와 사진 주소", async ({ page, browser }) => {
  const w = await watch(page);
  await login(page, "owner");
  await page.goto("/b/b-diary/write");
  await expect(page.getByTestId("post-writer")).toBeVisible();
  const title = `진짜 서버 글 ${Date.now().toString(36)}`;
  await page.getByPlaceholder("제목").fill(title);
  await page.getByTestId("rich-editor").click();
  await page.keyboard.type("폰에서 쓴 글이 컴퓨터에서 보이는지");
  await page.getByRole("button", { name: "올리기", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByTestId("toast")).toContainText("글을 올렸어요");

  const other = await newPage(browser);
  const w2 = await watch(other);
  await login(other, "member1");
  await other.goto("/b/b-diary");
  await expect(other.getByText(title)).toBeVisible();
  await other.getByText(title).click();
  await expect(other.getByTestId("post-body")).toContainText("폰에서 쓴 글이 컴퓨터에서 보이는지");

  // 사진: 멤버가 앨범에 올리기 → 저장소에 바로 올리고 → 서버가 확인 · 사본 → 앨범 칸의 그림이 저장소 주소로 열림
  await other.goto("/b/b-album");
  // 앨범 칸의 그림은 <img> 또는 잘라 보이는 바탕 그림 — 칸마다 주소(물음표 앞)를 모아, 올리기 전에 없던 것 = 방금 올린 사진
  // (시험 자료의 사진 번호는 f-로 시작하고 저장소에 파일이 없어요 — 그런 주소는 고르지 않아요)
  const cellSrcs = () =>
    other.getByTestId("album-cell").evaluateAll((cells) =>
      cells.flatMap((el) => {
        const out: string[] = [];
        const img = el.querySelector("img");
        if (img?.src) out.push(img.src);
        for (const x of Array.from(el.querySelectorAll<HTMLElement>("*"))) {
          const m = getComputedStyle(x).backgroundImage.match(/url\("?(.+?)"?\)/);
          if (m) out.push(m[1]!);
        }
        return out;
      }),
    );
  const base = (u: string) => u.split("?")[0]!;
  // 시험 자료의 사진 칸이 그려질 때까지 기다린 뒤 모아요(안 기다리면 빈 목록이 되어 시험 자료 사진을 "새 사진"으로 잘못 고를 수 있어요)
  await expect.poll(async () => (await cellSrcs()).length, { timeout: 15_000 }).toBeGreaterThan(0);
  const before = new Set((await cellSrcs()).map(base));
  await other.getByRole("link", { name: "사진 올리기" }).first().click();
  await other.getByTestId("upload-input").setInputFiles([{ name: "real.png", mimeType: "image/png", buffer: solidPng(64, 48, [200, 120, 90]) }]);
  await other.getByTestId("upload-go").click();
  await expect(other.getByTestId("upload-progress").getByRole("status")).toHaveText("1장을 올렸어요", { timeout: 30_000 });
  await other.getByTestId("upload-to-album").click();
  await expect(other.getByTestId("album-cell").first()).toBeVisible();
  let src = "";
  await expect
    .poll(async () => (src = (await cellSrcs()).find((u) => !before.has(base(u)) && !/\/f\/f-/.test(u)) ?? ""), { timeout: 15_000 })
    .toMatch(/^http:\/\/127\.0\.0\.1:9000\//);
  const got = await other.evaluate(async (u) => {
    const r = await fetch(u);
    return { status: r.status, type: r.headers.get("content-type"), bytes: (await r.arrayBuffer()).byteLength };
  }, src);
  expect(got.status).toBe(200);
  expect(got.type).toMatch(/^image\//);
  expect(got.bytes).toBeGreaterThan(50);

  expect(await cspOf(page)).toEqual([]);
  expect(await cspOf(other)).toEqual([]);
  expect([...w.csp, ...w2.csp]).toEqual([]);
  expect([...w.errors, ...w2.errors]).toEqual([]);
  await other.context().close();
});

test("백업: 만들기(zip) → 지금 홈을 바꾸기 → 그 뒤에 쓴 글이 사라지고 → 자동 백업으로 되돌리면 돌아와요", async ({ page }) => {
  const w = await watch(page);
  await login(page, "owner");
  await page.goto("/admin/trash?tab=backup");
  await page.getByTestId("backup-make").click();
  const dl = page.waitForEvent("download");
  await page.getByTestId("admin-ask-ok").click();
  const path = await (await dl).path();
  await expect(page.getByTestId("backup-last")).toContainText("오늘");

  // 백업 뒤에 쓴 글
  const title = `되돌리기 시험 ${Date.now().toString(36)}`;
  await page.goto("/b/b-diary/write");
  await page.getByPlaceholder("제목").fill(title);
  await page.getByTestId("rich-editor").click();
  await page.keyboard.type("백업 뒤에 쓴 글");
  await page.getByRole("button", { name: "올리기", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();

  const typeHomeName = async () => {
    const ask = page.getByRole("alertdialog");
    const name = (await ask.innerText()).match(/홈 이름 "(.+?)"/)?.[1] ?? "";
    expect(name.length, "확인 창의 홈 이름").toBeGreaterThan(0);
    await page.getByTestId("admin-ask-typed").fill(name);
    await page.getByTestId("admin-ask-ok").click();
  };

  await page.goto("/admin/trash?tab=backup");
  await page.getByTestId("backup-file").setInputFiles(path);
  await expect(page.getByTestId("backup-summary")).toContainText("이 홈에서 만든 파일이에요");
  await page.getByTestId("backup-mode").getByRole("button", { name: "지금 홈을 바꾸기" }).click();
  await page.getByTestId("backup-go").click();
  await typeHomeName();
  await expect(page.getByText(/가져왔어요/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("backup-auto-0")).toContainText("가져오기 직전");
  await page.goto("/b/b-diary");
  await expect(page.getByText(title)).toHaveCount(0);

  await page.goto("/admin/trash?tab=backup");
  await page.getByTestId("backup-auto-0").getByRole("button", { name: /되돌리기/ }).click();
  await typeHomeName();
  await expect(page.getByText(/되돌렸어요/)).toBeVisible({ timeout: 30_000 });
  await page.goto("/b/b-diary");
  await expect(page.getByText(title)).toBeVisible();

  expect(await cspOf(page)).toEqual([]);
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
});

test("제어판 · 연결 점검: 진짜 값 여덟 줄 · 사진 저장소 좋아요 · 막힌 것 0", async ({ page }) => {
  const w = await watch(page);
  await login(page, "owner");
  for (const path of ["/admin", "/admin/boards", "/admin/members", "/admin/theme", "/admin/trash", "/admin/trash?tab=backup", "/admin/me"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await cspOf(page), `${path} CSP`).toEqual([]);
  }
  await page.goto("/admin/trash?tab=ver");
  await page.getByTestId("ver-check-now").click();
  await expect(page.getByTestId("ver-check-r2")).toContainText("좋아요", { timeout: 20_000 });
  await expect(page.getByTestId("ver-check-db")).toContainText("좋아요");
  expect(w.csp).toEqual([]);
  expect(w.errors).toEqual([]);
});
