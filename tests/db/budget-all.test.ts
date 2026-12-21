import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import postgres, { type Sql } from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from "vitest";
import { _resetAllForTests } from "@/lib/data/fake/store";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setPushTransportForTests } from "@/lib/server/push/send";
import { _setStorageForTests } from "@/lib/server/storage";
import { takeSnapshot } from "../../db/snapshot.mjs";
import { applyMigrations } from "../../db/runner.mjs";
import { BUDGET, KB, doorMeter, type Used } from "../budget/meter";
import { NOT_COUNTED, SCREENS, type ScreenPlan } from "../budget/screens";
import { PERSON_ID } from "../seed/people";
import { SEED_HASH_LOGN, seedDb } from "../seed/seedDb";
import { browserKit } from "./browser";
import { ROOT } from "./helpers";
import { memoryStore } from "./memStore";

/**
 * 예산 시험 전체(백엔드 B16 · 24 문서 5-1 · 5-2의 바탕).
 *
 * - 화면마다 **진짜 화면이 부르는 문 그대로**(tests/budget/screens.ts — tests/screens-real/measure.spec.ts가 진짜 화면과 같은지 봐요)를
 *   DB에 다시 돌려 "DB에서 받는 양 · 물음 수 · 브라우저로 보낸 양 · 서버 시간"을 재요.
 * - 두 홈에서: ① 시험 자료 홈 ② **큰 홈**(시험 자료 + 글 1,000개 + 로그 25개 × 1,200줄 = 3만 줄) — 쌓여도 화면 하나가 받는 양이 그대로인지(24 문서 5-1).
 * - 예산: 들어올 때(주소창으로 화면을 처음 열 때 — 화면 틀의 문 + 그 화면의 문)와, 홈 안에서 옮길 때(그 화면의 문만)를 나눠 봐요.
 *   화면 틀의 문 = 누구인가 · 홈 · 설치 상태 · 게시판 목록 · 테마 · 위젯 목록(+ 로그인한 사람은 종 숫자) — 처음 한 번만(TanStack Query가 기억).
 * - 숫자는 test-results-db/budget.json에 남겨요(한 달 계산표 scripts/budget/month.mjs가 읽어요).
 */

const ADMIN = inject("adminUrl");
const TMPL = `v2b_tmpl_${process.pid}`;
_setHashCostForTests(SEED_HASH_LOGN);

/** 화면 틀의 문 — 들어올 때 한 번 */
export const SHELL = new Set(["get_viewer", "get_home", "install_state", "list_boards", "list_themes", "list_widgets", "notify_count", "notify_prefs_get", "notice_band"]);

let root: Sql | null = null;
let sql: Sql | null = null;
let dbName = "";
let seq = 0;
const dbUrl = (name: string) => {
  const u = new URL(ADMIN!);
  u.pathname = `/${name}`;
  return u.toString();
};

beforeAll(async () => {
  _setPushTransportForTests(async () => ({ status: 201 }));
  if (!ADMIN) return;
  root = postgres(ADMIN, { max: 1, onnotice: () => {} });
  await root.unsafe(`drop database if exists ${TMPL} with (force)`);
  await root.unsafe(`create database ${TMPL}`);
  const s = postgres(dbUrl(TMPL), { max: 1, prepare: false, onnotice: () => {} });
  await s.unsafe(readFileSync(join(ROOT, "db/support/local-shim.sql"), "utf8"));
  await applyMigrations(s, { dir: join(ROOT, "db/migrations"), engine: "test" });
  await seedDb(s);
  await s.end();
}, 120_000);
afterAll(async () => {
  _setPushTransportForTests(null);
  _setStorageForTests(null);
  if (!root) return;
  await root.unsafe(`drop database if exists ${TMPL} with (force)`);
  await root.end();
});
afterEach(async () => {
  if (!sql) return;
  await sql.end();
  await root!.unsafe(`drop database if exists ${dbName} with (force)`);
  sql = null;
});

async function fresh(): Promise<Sql> {
  dbName = `v2b_${process.pid}_${++seq}`;
  await root!.unsafe(`create database ${dbName} template ${TMPL}`);
  sql = postgres(dbUrl(dbName), { max: 8, prepare: false, onnotice: () => {} });
  _setStorageForTests(memoryStore());
  _resetAllForTests();
  return sql;
}

/** 큰 홈: 글 1,000개(글마다 무작위 한글 약 300자) · 로그 25개 × 1,200줄(restore.test.ts 실험 21 · 23과 같은 모양) */
async function makeBig(s: Sql): Promise<void> {
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const words = (k: number) => Array.from({ length: k }, () => Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => String.fromCharCode(0xac00 + Math.floor(rnd() * 2350))).join("")).join(" ");
  const posts = Array.from({ length: 1000 }, (_, g) => {
    const text = words(100);
    return { id: `big-${g}`, board_id: "b-diary", kind: "posting", author_id: PERSON_ID.owner, title: `큰 홈 글 ${g}`, vis: "all", search_text: text, data: { body: { v: 1, blocks: [{ t: "p", c: [{ text }] }] } } };
  });
  await s`insert into app.posts (id, board_id, kind, author_id, title, vis, search_text, data) select id, board_id, kind, author_id, title, vis, search_text, data from jsonb_populate_recordset(null::app.posts, ${s.json(posts as never)})`;
  const line = (i: number) => ({ ord: i, at: null, tab: i % 5 === 0 ? "chat" : "main", who: `화자${i % 7}`, kind: "say", text: words(10) });
  for (let n = 0; n < 25; n++) {
    const pid = `biglog-${n}`;
    await s`insert into app.posts (id, board_id, kind, author_id, title, vis) values (${pid}, 'b-session', 'session', ${PERSON_ID.owner}, ${"로그 " + n}, 'all')`;
    await s`insert into app.log_heads (post_id, rev, total, names) values (${pid}, 'r1', 1200, '{}')`;
    for (let c = 0; c < 4; c++) {
      const lines = Array.from({ length: 300 }, (_, k) => line(c * 300 + k));
      await s`insert into app.log_chunks (post_id, tab, no, first_ord, last_ord, n, bytes, lines) values (${pid}, 'main', ${c}, ${c * 300}, ${c * 300 + 299}, 300, ${JSON.stringify(lines).length}, ${s.json(lines as never)})`;
    }
  }
}

type Row = { home: string; who: string; name: string; entry: Used; inApp: Used };
/** 글 수에 비례하는 화면(큰 홈은 글 1,000개를 이 게시판 하나에 넣어요) */
const LINEAR = new Set(["포스팅 목록"]);
const results: Row[] = [];
const copy = (u: Used): Used => ({ ...u, byDoor: { ...u.byDoor } });

async function measure(s: Sql, home: string): Promise<Row[]> {
  let metering: ReturnType<typeof doorMeter> | null = null;
  const { Browser } = browserKit(s, () => metering);
  const rows: Row[] = [];
  const browsers = new Map<string, InstanceType<typeof Browser>>();
  for (const sc of SCREENS) {
    let b = browsers.get(sc.who);
    if (!b) {
      b = new Browser();
      if (sc.who !== "guest") await b.signIn(sc.who);
      browsers.set(sc.who, b);
    }
    const entry = doorMeter();
    const inApp = doorMeter();
    for (const [name, args] of sc.doors) {
      metering = entry;
      const r = await b.call(name, ...args);
      expect(r.status, `${home} · ${sc.who} · ${sc.name} · ${name}`).toBe(200);
      if (!SHELL.has(name)) {
        metering = inApp;
        await b.call(name, ...args);
      }
    }
    metering = null;
    rows.push({ home, who: sc.who, name: sc.name, entry: copy(entry.used), inApp: copy(inApp.used) });
  }
  return rows;
}

function limitsOf(sc: ScreenPlan) {
  const b = sc.budget === "home" ? BUDGET.home : sc.budget === "log" ? BUDGET.logOpen : sc.budget === "admin" ? BUDGET.admin : BUDGET.screen;
  return { calls: b.calls, db: b.dbBytes };
}

describe.skipIf(!ADMIN)("예산 시험 전체(B16)", () => {
  it("시험 자료 홈 · 큰 홈: 홈 안에서 옮길 때는 화면 예산(호출 · DB에서 받는 양) 안 · 들어올 때도 DB에서 받는 양은 예산 안", async () => {
    const over: string[] = [];
    const linear: string[] = [];
    for (const home of ["시험 자료 홈", "큰 홈"]) {
      const s = await fresh();
      if (home === "큰 홈") await makeBig(s);
      const rows = await measure(s, home);
      results.push(...rows);
      for (const r of rows) {
        const sc = SCREENS.find((x) => x.who === r.who && x.name === r.name)!;
        const lim = limitsOf(sc);
        const counted = Object.entries(r.inApp.byDoor).filter(([d]) => !NOT_COUNTED.has(d)).reduce((a, [, n]) => a + n, 0);
        if (counted > lim.calls) over.push(`${home} · ${r.who} · ${r.name}: 홈 안에서 옮길 때 호출 ${counted}번(예산 ${lim.calls})`);
        // 알고 두는 것(D10-B16 · 확정 2026-12-14 "알고 두기"): 게시판 목록은 쪽 · "전체 N" · 태그 수를 화면과 같은 함수로 세려고 그 게시판의 읽을 수 있는 글을
        // 가벼운 칸(번호 · 공개 범위 · 태그 · 때)으로 전부 받아요 → 글 수에 비례(큰 홈의 한 게시판 글 1,000개 = 약 105KB).
        // 큰 홈에서는 그 비례만큼(글 하나 0.12KB + 20KB)을 넘지 않는지만 봐요 — 넘으면(칸이 늘어나는 등) 떨어져요.
        if (home === "큰 홈" && LINEAR.has(r.name)) {
          if (r.inApp.dbBytes > 1000 * 0.12 * KB + 20 * KB) over.push(`큰 홈 · ${r.who} · ${r.name}: 글 1,000개 게시판의 목록이 DB에서 ${(r.inApp.dbBytes / KB).toFixed(1)}KB — 글 하나 0.12KB를 넘었어요`);
          linear.push(`${r.who} · ${r.name} ${(r.inApp.dbBytes / KB).toFixed(1)}KB`);
          continue;
        }
        if (r.inApp.dbBytes > lim.db) over.push(`${home} · ${r.who} · ${r.name}: 홈 안에서 옮길 때 DB에서 ${(r.inApp.dbBytes / KB).toFixed(1)}KB(예산 ${lim.db / KB}KB)`);
        if (r.entry.dbBytes > lim.db + BUDGET.home.dbBytes) over.push(`${home} · ${r.who} · ${r.name}: 들어올 때 DB에서 ${(r.entry.dbBytes / KB).toFixed(1)}KB`);
      }
      if (home === "큰 홈") {
        // 큰 홈의 DB 크기(우리 표 · 색인 포함) · 자동 백업이 한 번에 읽는 양
        const [sz] = await s`select pg_database_size(current_database())::bigint as db, (select sum(pg_total_relation_size(c.oid))::bigint from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and c.relkind = 'r') as app`;
        const snap = JSON.stringify((await takeSnapshot(s)).data);
        (results as unknown as { big?: unknown }).big = { dbBytes: Number(sz!.db), appBytes: Number(sz!.app), snapshotBytes: Buffer.byteLength(snap) };
      } else {
        const snap = JSON.stringify((await takeSnapshot(s)).data);
        (results as unknown as { small?: unknown }).small = { snapshotBytes: Buffer.byteLength(snap) };
      }
      await sql!.end();
      await root!.unsafe(`drop database if exists ${dbName} with (force)`);
      sql = null;
    }
    mkdirSync(join(ROOT, "test-results-db"), { recursive: true });
    writeFileSync(
      join(ROOT, "test-results-db/budget.json"),
      JSON.stringify({ rows: results, big: (results as unknown as { big?: unknown }).big, small: (results as unknown as { small?: unknown }).small }, null, 1),
    );
    expect(over, "예산을 넘은 화면").toEqual([]);
    expect(linear.length, "큰 홈의 목록을 쟀어요").toBe(2);
  }, 300_000);
});
