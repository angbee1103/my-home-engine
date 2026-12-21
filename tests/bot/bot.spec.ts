import { writeFileSync, appendFileSync } from "node:fs";
import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

/**
 * 봇 시연 1차(백엔드 B16 · 24 문서 5-3) — 시험용 홈에서 "많이 쓰는 날"을 진짜 브라우저로 흉내 내고, 브라우저가 보낸 요청을 세요.
 * 돌린 뒤 Supabase › Reports · Vercel › Usage의 그날 숫자와 견줘요(견주는 표 = 프로젝트 문서 D10-B16 · 25-B16 기록).
 *
 * - 게시판 · 글 번호를 모르는 홈에서도 돌게, 홈의 메뉴 링크(`/b/…`)를 읽어 고르고 목록에서 글 링크를 골라요.
 * - 멤버 흉내 = 로그인한 브라우저 하나를 한 사람으로 두고(로그인은 처음 한 번 — 로그인 잠금을 건드리지 않게) 홈을 여러 번 새로 열어요.
 * - 손님 흉내 = 매번 새 브라우저(처음 온 사람 · 아무것도 기억 안 함).
 * - 글쓰기 · 지우기는 하지 않아요(읽기만) — 시험용 홈의 자료가 바뀌지 않게.
 */
const N = (k: string, d: number) => Math.max(0, Number(process.env[k] ?? d) || 0);
const CFG = {
  people: N("BOT_PEOPLE", 3),
  entries: N("BOT_ENTRIES", 10),
  screens: N("BOT_SCREENS", 4),
  guests: N("BOT_GUESTS", 20),
  waitMs: N("BOT_WAIT_MS", 1500),
};
const URL_ = process.env.BOT_URL ?? "";

type Count = { pages: number; doorReq: number; doorCalls: number; rsc: number; assets: number; images: number; failed: number; bytes: number };
const total: Count = { pages: 0, doorReq: 0, doorCalls: 0, rsc: 0, assets: 0, images: 0, failed: 0, bytes: 0 };
const started = new Date();

function watch(ctx: BrowserContext) {
  ctx.on("requestfinished", async (req) => {
    const u = req.url();
    if (!u.startsWith(URL_) && !/r2\.|cloudflarestorage|r2\.dev/.test(u)) return;
    if (u.includes("/api/door/")) {
      total.doorReq++;
      if (u.includes("/api/door/_batch")) {
        try {
          total.doorCalls += (JSON.parse(req.postData() ?? "{}").args?.length as number) ?? 1;
        } catch {
          total.doorCalls++;
        }
      } else total.doorCalls++;
    } else if (req.headers()["rsc"] === "1") total.rsc++;
    else if (req.resourceType() === "image") total.images++;
    else if (req.resourceType() !== "document") total.assets++;
    try {
      total.bytes += (await req.sizes()).responseBodySize;
    } catch {
      /* 세지 못한 것은 건너뜀 */
    }
  });
  ctx.on("requestfailed", (req) => {
    // 화면을 옮기거나 닫을 때 브라우저가 스스로 그만둔 요청(net::ERR_ABORTED)은 실패가 아니에요
    if (!req.url().startsWith(URL_) || /ERR_ABORTED/.test(req.failure()?.errorText ?? "")) return;
    total.failed++;
  });
}

async function fresh(browser: Browser): Promise<BrowserContext> {
  const ctx = await browser.newContext();
  watch(ctx);
  return ctx;
}

const rest = (p: Page) => p.waitForTimeout(CFG.waitMs * (0.5 + Math.random()));
const pick = <T,>(a: T[]): T | undefined => a[Math.floor(Math.random() * a.length)];

async function open(page: Page, path: string) {
  await page.goto(path, { waitUntil: "networkidle" });
  total.pages++;
}

/** 홈에서 시작해 화면 몇 개를 누르며 봐요 */
async function visit(page: Page, screens: number) {
  await open(page, "/");
  for (let i = 0; i < screens; i++) {
    await rest(page);
    const boards = await page.locator('a[href^="/b/"]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")!).filter((h) => /^\/b\/[^/?#]+$/.test(h)))]);
    const board = pick(boards);
    if (!board) return;
    await page.locator(`a[href="${board}"]`).first().click();
    await page.waitForURL((u) => u.pathname === board);
    await page.waitForLoadState("networkidle");
    total.pages++;
    if (i + 1 >= screens) return;
    await rest(page);
    const posts = await page.locator(`a[href^="${board}/"]`).evaluateAll((as) => as.map((a) => a.getAttribute("href")!).filter((h) => !h.includes("?")));
    const post = pick(posts);
    if (!post) continue;
    await page.locator(`a[href="${post}"]`).first().click();
    await page.waitForURL((u) => decodeURI(u.pathname) === decodeURI(post.split("#")[0] ?? post));
    await page.waitForLoadState("networkidle");
    total.pages++;
    i++;
  }
}

test("봇 시연 — 많이 쓰는 날 흉내", async ({ browser }) => {
  expect(URL_, "BOT_URL이 비었어요").toMatch(process.env.BOT_ALLOW_ANY ? /^https?:\/\// : /^https:\/\//);
  if (!process.env.BOT_ALLOW_ANY) expect(URL_, "미리보기 주소(…-git-…vercel.app)에서만 돌아요 — 진짜 홈 보호").toMatch(/-git-.+\.vercel\.app\/?$/);

  /* 멤버 흉내: 한 사람 = 로그인한 브라우저 하나 */
  const members: BrowserContext[] = [];
  if (process.env.BOT_MEMBER_ID && process.env.BOT_MEMBER_PW) {
    for (let k = 0; k < CFG.people; k++) {
      const ctx = await fresh(browser);
      const page = await ctx.newPage();
      await open(page, "/login");
      await page.getByLabel("아이디", { exact: true }).fill(process.env.BOT_MEMBER_ID);
      await page.getByLabel("비밀번호", { exact: true }).fill(process.env.BOT_MEMBER_PW);
      await page.getByRole("button", { name: "로그인", exact: true }).click();
      await expect(page.getByTestId("toast")).toContainText("로그인했어요");
      await page.close();
      members.push(ctx);
    }
  }

  /* 섞어서: 멤버가 홈을 여는 차례와 손님 차례 */
  const turns: ("m" | "g")[] = [...Array(members.length * CFG.entries).fill("m"), ...Array(CFG.guests).fill("g")].sort(() => Math.random() - 0.5);
  let m = 0;
  for (const t of turns) {
    if (t === "m") {
      const page = await members[m++ % members.length]!.newPage();
      await visit(page, CFG.screens);
      await page.close();
    } else {
      const ctx = await fresh(browser);
      await visit(await ctx.newPage(), 1);
      await ctx.close();
    }
  }
  for (const c of members) await c.close();

  const ended = new Date();
  const kst = (d: Date) => d.toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
  const rows: [string, string][] = [
    ["언제(한국 시간)", `${kst(started)} ~ ${kst(ended)}`],
    ["흉내 낸 양", `멤버 ${members.length}명 × 홈 ${CFG.entries}번 × 화면 ${CFG.screens}개 · 손님 ${CFG.guests}번`],
    ["연 화면 수", String(total.pages)],
    ["서버 문 요청(Vercel 함수 호출)", `${total.doorReq}번 (문 ${total.doorCalls}개를 묶어서)`],
    ["화면 조각 요청(RSC)", String(total.rsc)],
    ["그림 요청", String(total.images)],
    ["그 밖의 파일(글꼴 · 스크립트 … · 브라우저가 기억해 둔 것을 꺼낸 것 포함)", String(total.assets)],
    ["받은 양(압축 뒤)", `${(total.bytes / 1024 / 1024).toFixed(1)}MB`],
    ["실패한 요청", String(total.failed)],
  ];
  const md = ["| 항목 | 값 |", "|---|---|", ...rows.map(([a, b]) => `| ${a} | ${b} |`)].join("\n");
  console.log(md);
  writeFileSync("test-results-bot-summary.md", md + "\n");
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## 봇 시연 결과\n\n${md}\n`);
});
