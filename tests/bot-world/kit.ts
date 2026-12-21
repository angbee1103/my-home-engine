import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

/**
 * 세계형 봇 시연이 같이 쓰는 것 — 환경 값 · 로그인 · 문 부르기 · 걸린 시간 세기 · 결과 표.
 * 진짜 홈(Production)에서는 돌지 않게 주소를 먼저 봐요(world.spec.ts 맨 앞).
 */
const N = (k: string, d: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(process.env[k] ?? d) || d)));
export const CFG = {
  /** 참여자 브라우저 수(한 사람 = 한 브라우저 · 캐릭터 하나씩) */
  people: N("BOT_PEOPLE", 4, 2, 5),
  /** 여럿이 같이 쓰는 시간(분) */
  minutes: N("BOT_MINUTES", 8, 1, 30),
  /** 한 사람이 다음 행동까지 쉬는 시간의 평균(ms) */
  gapMs: process.env.BOT_GAP_S ? N("BOT_GAP_S", 4, 1, 60) * 1000 : N("BOT_GAP_MS", 4000, 1000, 60_000),
  /** 연결을 끊어 두는 시간(초) · 탭을 뒤로 보내 두는 시간(초 — LIVE.hideSec 20 + 놓칠 틈이 생기게) */
  offSec: N("BOT_OFF_SEC", 20, 5, 120),
  hideSec: N("BOT_HIDE_SEC", 40, 25, 120),
  /** 300곳 큰 세계를 놓나(1) — 해금 누르기의 느린 한 번을 다시 보려면 켜요 */
  big: (process.env.BOT_BIG ?? "1") !== "0",
  /** 해금 누르기를 이어서 재는 횟수 */
  pressN: N("BOT_PRESS_N", 10, 1, 40),
};
export const URL_ = process.env.BOT_URL ?? "";
export const GM_ID = process.env.BOT_GM_ID ?? "";
export const GM_PW = process.env.BOT_GM_PW ?? "";
export const MEM_ID = process.env.BOT_MEMBER_ID ?? "";
export const MEM_PW = process.env.BOT_MEMBER_PW ?? "";
/** 봇이 쓰는 세계 이름(다음 번에도 같은 세계를 찾아 써요) */
export const WORLD_NAME = "봇 시연 세계";

/* ── 걸린 시간 ── */

export type DoorRow = { ms: number[]; bad: number };
/** 문 이름마다 브라우저에서 잰 걸린 시간(요청을 보낸 때 → 답이 다 온 때) · 서버 오류(5xx) · 끊김 */
export const doorTimes = new Map<string, DoorRow>();
const row = (name: string): DoorRow => {
  let r = doorTimes.get(name);
  if (!r) doorTimes.set(name, (r = { ms: [], bad: 0 }));
  return r;
};
/** 서버 문 요청 수(묶음 하나 = 하나 — Vercel 함수 호출 수와 견줘요) · 문 수(묶음을 풀어서) */
export const counts = { doorReq: 0, doorCalls: 0, failed: 0 };

export function watch(ctx: BrowserContext): void {
  ctx.on("requestfinished", async (req) => {
    const u = req.url();
    const at = u.split("/api/door/")[1];
    if (!at) return;
    counts.doorReq++;
    let names = [at];
    if (at === "_batch") {
      try {
        names = (JSON.parse(req.postData() ?? "{}").args as [string][]).map(([n]) => n);
      } catch {
        names = ["_batch"];
      }
    }
    counts.doorCalls += names.length;
    const t = req.timing();
    const ms = t.responseEnd > 0 ? Math.round(t.responseEnd) : -1;
    const res = await req.response().catch(() => null);
    const name = names.length > 1 ? `_batch(${names.length})` : names[0]!;
    const r = row(name);
    if (ms >= 0) r.ms.push(ms);
    if (!res || res.status() >= 500) r.bad++;
  });
  ctx.on("requestfailed", (req) => {
    const at = req.url().split("/api/door/")[1];
    if (!at || /ERR_ABORTED/.test(req.failure()?.errorText ?? "")) return;
    counts.failed++;
    row(at).bad++;
  });
}

export function stat(ms: readonly number[]): { n: number; mid: number; p90: number; max: number; min: number } {
  const s = [...ms].sort((a, b) => a - b);
  const at = (p: number) => (s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))]! : 0);
  return { n: s.length, mid: at(0.5), p90: at(0.9), max: s[s.length - 1] ?? 0, min: s[0] ?? 0 };
}
export const sec = (ms: number) => `${(ms / 1000).toFixed(2)}초`;

/* ── 사람 ── */

export async function login(browser: Browser, id: string, pw: string): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ locale: "ko-KR", timezoneId: "Asia/Seoul", viewport: { width: 1440, height: 900 } });
  watch(ctx);
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("아이디", { exact: true }).fill(id);
  await page.getByLabel("비밀번호", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByTestId("toast")).toContainText("로그인했어요", { timeout: 30_000 });
  return { ctx, page };
}

export type Res<T> = { ok: boolean; data: T; reason: string; ms: number };
/**
 * 그 사람의 브라우저에서 문을 바로 불러요(화면과 같은 길 · 같은 쿠키). key를 주면 쓰는 문의 번호표로 맨 뒤에 붙여요.
 * 번호표는 브라우저가 만드는 것과 같은 모양(무작위 18바이트 · base64url).
 */
export async function door<T = unknown>(page: Page, name: string, args: unknown[], key: string | null = null): Promise<Res<T>> {
  return page.evaluate(
    async ([nm, a, k]) => {
      const mk = () => {
        const b = crypto.getRandomValues(new Uint8Array(18));
        return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_");
      };
      const all = k === null ? a : [...a, k === "new" ? mk() : k];
      const t0 = performance.now();
      const r = await fetch(`/api/door/${nm}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: all }) });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; data?: unknown; reason?: string; error?: string };
      return { ok: j.ok === true, data: j.data as never, reason: String(j.reason ?? j.error ?? (j.ok ? "" : r.status)), ms: Math.round(performance.now() - t0) };
    },
    [name, args, key] as const,
  ) as Promise<Res<T>>;
}
/** 쓰는 문(새 번호표) */
export const write = <T = unknown>(page: Page, name: string, args: unknown[]) => door<T>(page, name, args, "new");
/** 꼭 되어야 하는 준비 — 안 되면 까닭과 함께 멈춰요 */
export async function must<T>(p: Promise<Res<T>>, what: string): Promise<T> {
  const r = await p;
  if (!r.ok) throw new Error(`봇 준비가 막혔어요: ${what} — ${r.reason}`);
  return r.data;
}

export const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const jitter = (ms: number) => nap(ms * (0.5 + Math.random()));
export const kst = (d: Date) => d.toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });

/**
 * 화면에 새 줄이 언제 떴는지 브라우저 안에서 적어 둬요 — 봇 글에는 〈#번호·런〉 표시를 넣고, 처음 보인 때(Date.now)를 window.__seen에.
 * 같은 컴퓨터의 시계라 보낸 때와 바로 견줄 수 있어요.
 */
export const SEEN_SCRIPT = `(() => {
  const seen = (window.__seen = window.__seen || {});
  const dup = (window.__dup = window.__dup || {});
  const done = new WeakSet();
  const look = () => {
    for (const el of document.querySelectorAll('[data-testid="msg"]')) {
      if (done.has(el)) continue;
      const m = /#(\\d+)·([a-z0-9]{4})/.exec(el.textContent || "");
      if (!m) continue;
      done.add(el);
      const k = m[1] + "·" + m[2];
      if (seen[k]) dup[k] = (dup[k] || 1) + 1; else seen[k] = Date.now();
    }
  };
  new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true });
})();`;

export async function seenOf(page: Page): Promise<{ seen: Record<string, number>; dup: Record<string, number> }> {
  return page.evaluate(() => ({ seen: { ...((window as never as { __seen?: Record<string, number> }).__seen ?? {}) }, dup: { ...((window as never as { __dup?: Record<string, number> }).__dup ?? {}) } }));
}

/** 탭을 뒤로 보낸 것처럼(visibilityState = hidden) · 다시 앞으로 */
export async function setHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((h) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

export function table(head: string[], rows: (string | number)[][]): string {
  return [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
}
