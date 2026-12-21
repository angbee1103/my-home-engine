import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BOOK_DEFAULT } from "@/lib/book/settings";
import { BOOK_PRESETS, LOG_CHUNK } from "@/lib/config/limits";
import type { LogLine } from "@/lib/data/log";
import { _resetAllForTests, getDb, mutate } from "@/lib/data/fake/store";
import type { LogDetail, LogParts } from "@/lib/data/types";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { allKeys } from "@/lib/server/files/keys";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { BUDGET, KB, doorMeter, overBudget } from "../budget/meter";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { LOGIN, browserKit, fake, fakeAs, restoreDb, snapshotDb, type Browser, type R, type Snap } from "./browser";
import { connect } from "./helpers";
import { memoryStore, type MemStore } from "./memStore";

/**
 * 정답지 — B9(TRPG 세션 · 로그 묶음 · 책 설정 묶음)의 줄을 **서버 문**(api)과 **가짜 문**(fake)에 해 봐요.
 *
 * - via에 fake가 있는 줄은 같은 일을 가짜 문에도 하고 **답이 같은지** 견줘요(25 문서 2장 2번). 새로 생긴 번호 · 가져오기 표시는
 *   두 문이 다르게 지어서, 그런 답은 그 칸을 빼고 견줘요.
 * - 로그는 서버가 묶음으로 저장하고(log_chunks · log_heads) 가짜 문은 줄로 두지만, **같은 계산(lib/log/parts.ts)으로 같은 묶음 · 같은 판**이 나와야 해요.
 * - 줄마다 해 보는 일은 아래 PROBES에(표를 직접 읽는 inner 줄은 inner.test.ts). B9에서 켠 줄이 여기 없으면 떨어져요.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
let store: MemStore = memoryStore();
_setStorageForTests(store);

let metering: ReturnType<typeof doorMeter> | null = null;
const { Browser } = browserKit(sql, () => metering);

const DENY = { ok: false, error: "forbidden" };
const NOTFOUND = { ok: false, error: "notfound" };
const STALE = { ok: false, error: "blocked", reason: "stale" };
const bad = (field: string) => ({ ok: false, error: "invalid", fields: [field] });
const GUESTY = ["guest", "pending", "rejected", "world_only"] as const;

function norm(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(norm);
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, norm(v)]));
  return x;
}
const text = (x: unknown) => JSON.stringify(x);

async function as(who: Person): Promise<Browser> {
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  const b = new Browser();
  if (who !== "guest" && who !== "left") await b.signIn(who as keyof typeof LOGIN);
  if (who !== "co2") fakeAs(who);
  return b;
}
async function both(b: Browser, name: string, ...args: unknown[]): Promise<[R, R]> {
  const s = (await b.call(name, ...args)).body;
  const f = await fake(name, ...args);
  return [s, f];
}
async function sameAnswer(b: Browser, name: string, args: unknown[], want?: unknown): Promise<R> {
  const [s, f] = await both(b, name, ...args);
  expect(norm(s), `서버 ${name}(${text(args).slice(0, 120)})`).toEqual(norm(f));
  if (want !== undefined) expect(s, name).toEqual(want);
  return s;
}

/* ── 처음 모습(글 · 사진 · 로그에 닿는 표 전부) ─────────────────── */

const CONTENT = ["boards", "posts", "post_secrets", "post_links", "comments", "memo_entries", "drafts", "files", "memo_seen", "log_heads", "log_chunks", "log_speakers"] as const;
type ContentSnap = Record<(typeof CONTENT)[number], unknown[]>;
async function snapshotContent(): Promise<ContentSnap> {
  const out = {} as ContentSnap;
  for (const t of CONTENT) out[t] = ((await sql`select coalesce(jsonb_agg(x), '[]'::jsonb) as j from ${sql(`app.${t}`)} x`)[0]!.j as unknown[]) ?? [];
  return out;
}
async function restoreContent(s: ContentSnap) {
  await sql.begin(async (tx) => {
    await tx`delete from app.post_passes`;
    await tx`delete from app.log_imports`;
    for (const t of ["log_speakers", "log_chunks", "log_heads", "memo_seen", "files", "drafts", "comments", "memo_entries", "post_links", "post_secrets", "posts", "boards"]) await tx`delete from ${tx(`app.${t}`)}`;
    for (const t of CONTENT)
      if (s[t].length) await tx`insert into ${tx(`app.${t}`)} select * from jsonb_populate_recordset(null::${tx(`app.${t}`)}, ${tx.json(s[t] as never)})`;
  });
}

/** 시험 자료(seedDb extras)의 멤버 1 글 모양 · 책 설정 묶음을 가짜 자료에도 같은 값으로(두 문이 같은 처음 모습) */
async function syncExtras() {
  const st = await sql`select owner_id, board_id, type, updated_at from app.log_styles`;
  const bk = await sql`select id, owner_id, name, settings, updated_at from app.book_presets`;
  mutate((db) => {
    db.log_styles = st.map((r) => ({ owner_id: r.owner_id as string, board_id: r.board_id as string, type: r.type as never, updated_at: (r.updated_at as Date).toISOString() }));
    db.book_presets = bk.map((r) => ({ id: r.id as string, owner_id: r.owner_id as string, name: r.name as string, settings: r.settings as never, updated_at: (r.updated_at as Date).toISOString() }));
  });
}

let snap: Snap;
let content: ContentSnap;
beforeAll(async () => {
  snap = await snapshotDb(sql);
  content = await snapshotContent();
});
beforeEach(async () => {
  _resetAllForTests();
  fakeAs("guest");
  store = memoryStore();
  _setStorageForTests(store);
  await syncExtras();
});
afterEach(async () => {
  metering = null;
  await restoreContent(content);
  await restoreDb(sql, snap);
});
afterAll(async () => {
  await restoreContent(content);
  await restoreDb(sql, snap);
  await sql.end();
});

/** 시험용 떠도는 파일(내가 올린 것) — 서버 DB · 저장소 · 가짜 자료에 같은 번호로 */
async function looseFile(owner: string, type = "image/png", id = `f-t-${Math.random().toString(36).slice(2, 8)}`, state: "temp" | "face" = "temp", board: string | null = null) {
  await sql`insert into app.files (id, owner_id, state, board_id, type, bytes, w, h, name, variants) values (${id}, ${owner}, ${state}, ${board}, ${type}, 10, 4, 3, 'a.png', '{orig,thumb}')`;
  for (const k of allKeys({ id, state, type, variants: ["orig", "thumb"] })) await store.put(k.bucket, k.key, new Uint8Array([1, 2, 3]), { type });
  mutate((db) => {
    db.files.push({ id, owner_id: owner, state, post_id: null, draft_id: null, board_id: board, type, bytes: 10, w: 4, h: 3, name: "a.png", created_at: new Date().toISOString() });
  });
  return id;
}

/** 지어낸 긴 로그 — 잡담이 줄 수의 대부분(실제 로그처럼) · 장 몇 개 · 주사위 · 긴 지문 섞음 */
function makeLines(n: number, seed = 1): Omit<LogLine, "ord">[] {
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  const t0 = Date.UTC(2026, 1, 3, 12, 0, 0);
  const out: Omit<LogLine, "ord">[] = [];
  for (let i = 0; i < n; i++) {
    const chat = rnd() < 0.85;
    const at = new Date(t0 + i * 20_000).toISOString();
    const who = chat ? ["멤버가", "멤버나", "멤버다"][i % 3]! : ["KP", "하람", "백건"][i % 3]!;
    const long = !chat && rnd() < 0.1;
    const body = (chat ? "잡담 한 줄 " : "지문과 대사 ") + "가나다라마바사".repeat(long ? 120 : chat ? 1 : 20) + ` #${i}`;
    const line: Omit<LogLine, "ord"> = { at, tab: chat ? "chat" : "main", who, kind: chat ? "say" : i % 17 === 0 ? "narr" : "say", text: body };
    if (!chat && i % 23 === 0) Object.assign(line, { kind: "dice", text: "", dice: { expr: "1d100", skill: "관찰", target: 50, value: 33, result: "성공", grade: "none", dice: [33], dmg: null } });
    if (i % 400 === 0) line.chapter = `장 ${i / 400 + 1}`;
    out.push(line);
  }
  return out;
}
const SPEAKERS = [
  { name: "KP", role: "kp", color: "#8a7f6d", face: null },
  { name: "하람", role: "pc", color: "#4f7aa6", face: null },
  { name: "백건", role: "pc", color: "#a6524f", face: null },
];
const VIEW = { mode: "script", chat: "fold", dice: "min", dice_color: "theme", font: null, size: null, lh: null, gap: null, same: null, side: null, align: null };

/** 서버 · 가짜에 같은 로그를 가져와요(같은 사람 · 같은 줄 · 같은 끝내기 값) */
async function importBoth(b: Browser, postId: string, lines: Omit<LogLine, "ord">[], finish: Record<string, unknown> = {}) {
  const st = await b.call("log_import_begin", postId, { total: lines.length });
  const ft = await fake("log_import_begin", postId, { total: lines.length });
  expect(st.body.ok, text(st.body)).toBe(true);
  expect(ft.ok).toBe(true);
  const sTok = (st.body.data as { token: string }).token;
  const fTok = (ft.data as { token: string }).token;
  for (let i = 0; i < lines.length; i += 500) {
    const part = lines.slice(i, i + 500);
    const s = (await b.call("log_import_part", sTok, part)).body;
    const f = await fake("log_import_part", fTok, part);
    expect(norm(s)).toEqual(norm(f));
  }
  const input = { speakers: SPEAKERS, remember: [], view: VIEW, from: "ccfolia", ...finish };
  const s = (await b.call("log_import_finish", sTok, input)).body;
  const f = await fake("log_import_finish", fTok, input);
  expect(norm(s), `끝내기 ${text(s)}`).toEqual(norm(f));
  return s;
}

/** 로그 전체(나눠 받기까지) — 한 문으로 */
async function wholeLog(call: (name: string, ...a: unknown[]) => Promise<R>, postId: string): Promise<{ head: LogDetail; lines: LogLine[]; calls: number }> {
  const r = await call("get_log", postId);
  expect(r.ok, text(r)).toBe(true);
  const head = r.data as LogDetail;
  const have = new Set(head.loaded);
  const lines = [...head.lines];
  let calls = 1;
  for (;;) {
    const next = head.parts.filter((p) => !have.has(p.key)).map((p) => p.key).slice(0, LOG_CHUNK.perCall);
    if (!next.length) break;
    const p = await call("get_log_parts", postId, head.rev, next);
    calls++;
    expect(p.ok, text(p)).toBe(true);
    for (const x of (p.data as LogParts).parts) {
      have.add(x.key);
      lines.push(...x.lines);
    }
  }
  return { head, lines: lines.sort((a, b) => a.ord - b.ord), calls };
}
const serverCall = (b: Browser) => async (name: string, ...a: unknown[]) => (await b.call(name, ...a)).body;
const headRev = async (id: string) => ((await sql`select rev from app.log_heads where post_id = ${id}`)[0]?.rev as string | undefined) ?? null;
const titleOf = async (id: string) => (await sql`select title from app.posts where id = ${id}`)[0]!.title as string;

/* ── 줄마다 해 보는 일 ─────────────────────────────────────── */

const PROBES: Record<string, () => Promise<void>> = {
  E14: async () => {
    const rev = await headRev("p-세션-all");
    expect(rev).toBeTruthy();
    for (const who of ["member2", "co", "owner"] as const) {
      const b = await as(who);
      const s = await sameAnswer(b, "log_import_begin", ["p-세션-all", { total: 2 }]);
      expect(s.ok).toBe(false);
    }
    expect(await headRev("p-세션-all")).toBe(rev);
    expect(await sql`select key_hash from app.log_imports`).toHaveLength(0);
    // 쓴 사람은 돼요(되는 것도)
    const m1 = await as("member1");
    expect((await m1.call("log_import_begin", "p-세션-all", { total: 2 })).body.ok).toBe(true);
  },
  "E14-session": async () => {
    for (const who of ["member2", "co", "owner"] as const) {
      const b = await as(who);
      const s = await sameAnswer(b, "session_update", ["p-세션-all", { title: "바꿈" }]);
      expect(s.ok).toBe(false);
      // 못 읽는 세션(멤버 1의 비공개)은 없음 — 주인은 읽을 수 있어서 권한 없음
      await sameAnswer(b, "session_update", ["p-세션-private", { title: "바꿈" }]);
    }
    expect(await titleOf("p-세션-all")).not.toBe("바꿈");
    expect(await titleOf("p-세션-private")).not.toBe("바꿈");
  },
  "E14-part": async () => {
    const m1 = await as("member1");
    const sTok = ((await m1.call("log_import_begin", "p-세션-all", { total: 3 })).body.data as { token: string }).token;
    const fTok = ((await fake("log_import_begin", "p-세션-all", { total: 3 })).data as { token: string }).token;
    const lines = makeLines(2);
    for (const who of ["member2", "co", "owner", "guest"] as const) {
      const b = await as(who);
      expect((await b.call("log_import_part", sTok, lines)).body, `서버 ${who}`).toEqual(NOTFOUND);
      expect(await fake("log_import_part", fTok, lines), `가짜 ${who}`).toEqual(NOTFOUND);
    }
    expect((await sql`select got from app.log_imports`)[0]!.got).toBe(0);
  },
  "E14-finish": async () => {
    const m1 = await as("member1");
    const lines = makeLines(3);
    const sTok = ((await m1.call("log_import_begin", "p-session-3", { total: 3 })).body.data as { token: string }).token;
    const fTok = ((await fake("log_import_begin", "p-session-3", { total: 3 })).data as { token: string }).token;
    expect((await m1.call("log_import_part", sTok, lines)).body.ok).toBe(true);
    expect((await fake("log_import_part", fTok, lines)).ok).toBe(true);
    for (const who of ["member2", "co", "owner", "guest"] as const) {
      const b = await as(who);
      expect((await b.call("log_import_finish", sTok, { speakers: SPEAKERS })).body, `서버 ${who}`).toEqual(NOTFOUND);
      expect(await fake("log_import_finish", fTok, { speakers: SPEAKERS }), `가짜 ${who}`).toEqual(NOTFOUND);
    }
    expect(await headRev("p-session-3")).toBeNull();
    // 보내는 사이 세션이 휴지통으로 가면(쓴 사람이 고칠 수 없게 됨) 끝내기도 거절 · 로그 그대로
    await sql`update app.posts set deleted_at = now(), deleted_by = 'u-mem1' where id = 'p-session-3'`;
    mutate((db) => {
      Object.assign(db.posts.find((p) => p.id === "p-session-3")!, { deleted_at: new Date().toISOString(), deleted_by: "u-mem1" });
    });
    const m1b = await as("member1");
    const s = (await m1b.call("log_import_finish", sTok, { speakers: SPEAKERS })).body;
    const f = await fake("log_import_finish", fTok, { speakers: SPEAKERS });
    expect(s.ok).toBe(false);
    expect(norm(s)).toEqual(norm(f));
    expect(await headRev("p-session-3")).toBeNull();
  },
  "G8-log-door": async () => {
    for (const who of [...GUESTY, "member2"] as const) {
      const b = await as(who);
      const targets = who === "member2" ? ["p-세션-private"] : ["p-세션-member", "p-세션-private"];
      for (const id of targets) {
        const s = await sameAnswer(b, "get_log", [id]);
        expect(s.ok, `${who} ${id}`).toBe(false);
        expect(text(s)).not.toContain("CANARY-log");
        const p = await sameAnswer(b, "get_log_parts", [id, "x", ["main:0"]]);
        expect(p.ok).toBe(false);
        expect(text(p)).not.toContain("CANARY-log");
      }
    }
  },
  "G9-door": async () => {
    for (const who of [...GUESTY, "left"] as const) {
      const b = await as(who);
      const s = await sameAnswer(b, "log_speakers_known", ["b-session"]);
      expect(s.ok, who).toBe(false);
      expect(text(s)).not.toContain("하람");
    }
    // 쓸 수 있는 사람은 받아요(되는 것도 · 같은 차례)
    const m1 = await as("member1");
    const s = await sameAnswer(m1, "log_speakers_known", ["b-session"]);
    expect((s.data as { name: string }[]).map((x) => x.name)).toEqual(["KP", "하람"]);
  },
  G13: async () => {
    for (const who of [...GUESTY, "member2"] as const) {
      const b = await as(who);
      expect((await sameAnswer(b, "get_log", ["p-세션-private"])).ok).toBe(false);
    }
    // 비밀번호 세션은 "비밀번호를 풀어야"(두 문 같은 답)
    const g = await as("guest");
    await sameAnswer(g, "get_log", ["p-세션-pw"], { ok: false, error: "locked" });
  },
  Z26: async () => {
    // 긴 로그(묶음 여럿)를 멤버 1의 세션에 가져온 뒤 — 사람마다 나눠 받기
    const m1 = await as("member1");
    await importBoth(m1, "p-session-3", makeLines(2600));
    for (const who of ["guest", "pending", "member1", "member2", "co", "owner"] as const) {
      const b = await as(who);
      const s = await sameAnswer(b, "get_log", ["p-session-3"]);
      expect(s.ok).toBe(true);
      const head = s.data as LogDetail;
      expect(head.parts.length).toBeGreaterThan(4);
      expect(head.loaded.length).toBeLessThan(head.parts.length); // 처음에는 일부만
      const rest = head.parts.filter((p) => !head.loaded.includes(p.key)).map((p) => p.key);
      await sameAnswer(b, "get_log_parts", ["p-session-3", head.rev, rest.slice(0, LOG_CHUNK.perCall)]);
      // 판이 다름 · 모양이 틀린 이름 · 없는 묶음 · 너무 많이 · 겹친 이름
      await sameAnswer(b, "get_log_parts", ["p-session-3", "옛판", [rest[0]]], STALE);
      await sameAnswer(b, "get_log_parts", ["p-session-3", head.rev, ["main:x"]], bad("keys"));
      await sameAnswer(b, "get_log_parts", ["p-session-3", head.rev, ["main:999"]], bad("keys"));
      await sameAnswer(b, "get_log_parts", ["p-session-3", head.rev, Array.from({ length: LOG_CHUNK.perCall + 1 }, (_, i) => `chat:${i}`)], bad("keys"));
      await sameAnswer(b, "get_log_parts", ["p-session-3", head.rev, [rest[0], rest[0]]], bad("keys"));
    }
    // 못 읽는 세션의 나눠 받기 — get_log과 같은 답
    const g = await as("guest");
    await sameAnswer(g, "get_log_parts", ["p-세션-member", "x", ["main:0"]], DENY);
    await sameAnswer(g, "get_log_parts", ["p-없는-세션", "x", ["main:0"]], NOTFOUND);
  },
  Z27: async () => {
    const before = (await sql`select count(*)::int as n from app.posts`)[0]!.n;
    for (const who of [...GUESTY, "left"] as const) {
      const b = await as(who);
      expect((await sameAnswer(b, "session_create", ["b-session", { title: "몰래", vis: "all", tags: [], session: {} }])).ok, who).toBe(false);
      expect((await sameAnswer(b, "session_update", ["p-세션-all", { title: "몰래" }])).ok).toBe(false);
      expect((await sameAnswer(b, "log_import_begin", ["p-세션-all", { total: 1 }])).ok).toBe(false);
    }
    expect((await sql`select count(*)::int as n from app.posts`)[0]!.n).toBe(before);
    expect(await sql`select key_hash from app.log_imports`).toHaveLength(0);
  },
  "Z27-kind": async () => {
    const m1 = await as("member1");
    const video = await looseFile("u-mem1", "video/mp4");
    const font = await looseFile("u-mem1", "font/woff2");
    const others = await looseFile("u-mem2");
    const sess = (img: string) => ({ session: { ...(getDb().posts.find((p) => p.id === "p-세션-all")!.data as object), card: { img: { file: img } } } });
    await sameAnswer(m1, "session_update", ["p-세션-all", sess(video)], bad("card"));
    await sameAnswer(m1, "session_update", ["p-세션-all", sess(font)], bad("card"));
    await sameAnswer(m1, "session_update", ["p-세션-all", sess(others)], bad("image"));
    await sameAnswer(m1, "session_create", ["b-session", { title: "새", vis: "all", tags: [], ...sess(video) }], bad("card"));
    // 게시판보다 넓은 공개 범위(게시판을 멤버부터로 좁힘 → 전체 공개로 바꾸기)
    await sql`update app.boards set view = 'member' where id = 'b-session'`;
    mutate((db) => {
      db.boards.find((b) => b.id === "b-session")!.view = "member";
    });
    const s = await sameAnswer(m1, "session_update", ["p-세션-member", { vis: "all" }]);
    expect(s).toMatchObject({ ok: false, error: "blocked" });
  },
  Z28: async () => {
    for (const who of ["guest", "pending", "rejected", "world_only", "member1", "co", "owner"] as const) {
      const b = await as(who);
      const s = await sameAnswer(b, "log_style_mine", ["b-session"]);
      if ((GUESTY as readonly string[]).includes(who)) expect(s.ok, who).toBe(false);
      else expect(s.ok, who).toBe(true);
      if (who !== "member1") expect(text(s)).not.toContain('"size":16');
    }
    const m1 = await as("member1");
    expect((await m1.call("log_style_mine", "b-session")).body.data).toMatchObject({ size: 16 });
    await sameAnswer(m1, "log_style_mine", ["b-diary"], NOTFOUND); // 세션 게시판이 아님
  },
  Z29: async () => {
    const settings = BOOK_DEFAULT;
    for (const who of [...GUESTY] as const) {
      const b = await as(who);
      await sameAnswer(b, "book_preset_save", [{ name: "몰래", settings }], DENY);
      await sameAnswer(b, "book_presets_mine", [], DENY);
      await sameAnswer(b, "book_preset_delete", ["t-book-mem1"], DENY);
    }
    for (const who of ["member2", "co", "owner"] as const) {
      const b = await as(who);
      const s = (await b.call("book_preset_save", { name: "내 판형", settings })).body;
      const f = await fake("book_preset_save", { name: "내 판형", settings });
      const strip = (r: R) => norm({ ...r, data: { ...(r.data as object), id: "x", updated_at: "t" } });
      expect(strip(s)).toEqual(strip(f));
      // 같은 이름 = 덮어쓰기(번호 그대로) · 틀린 값
      const again = (await b.call("book_preset_save", { name: "내 판형", settings })).body;
      expect((again.data as { id: string }).id).toBe((s.data as { id: string }).id);
      await sameAnswer(b, "book_preset_save", [{ name: "", settings }], bad("name"));
      await sameAnswer(b, "book_preset_save", [{ name: "틀림", settings: { size: "없는판형" } }], bad("settings"));
    }
    // 한 사람 BOOK_PRESETS.max개까지(멤버 2가 이미 하나 — 나머지를 채우고 하나 더)
    const m2 = await as("member2");
    for (let i = 1; i < BOOK_PRESETS.max; i++) {
      expect((await m2.call("book_preset_save", { name: `판 ${i}`, settings })).body.ok).toBe(true);
      expect((await fake("book_preset_save", { name: `판 ${i}`, settings })).ok).toBe(true);
    }
    await sameAnswer(m2, "book_preset_save", [{ name: "넘침", settings }], { ok: false, error: "blocked", reason: "full" });
    expect((await sql`select count(*)::int as n from app.book_presets where owner_id = 'u-mem2'`)[0]!.n).toBe(BOOK_PRESETS.max);
  },
  "Z29-delete": async () => {
    for (const who of ["member2", "co", "owner"] as const) {
      const b = await as(who);
      await sameAnswer(b, "book_preset_delete", ["t-book-mem1"], NOTFOUND);
    }
    expect(await sql`select id from app.book_presets where id = 't-book-mem1'`).toHaveLength(1);
    const m1 = await as("member1");
    await sameAnswer(m1, "book_preset_delete", ["t-book-mem1"], { ok: true, data: { done: true } });
  },
  "Z29-mine": async () => {
    for (const who of ["guest", "pending", "member1", "member2", "owner"] as const) {
      const b = await as(who);
      const s = await sameAnswer(b, "book_presets_mine", []);
      if (who !== "member1") expect(text(s)).not.toContain("CANARY-909");
    }
    const m1 = await as("member1");
    expect(text((await m1.call("book_presets_mine")).body)).toContain("CANARY-909");
  },
  Z30: async () => {
    const m1 = await as("member1");
    const others = await looseFile("u-mem2");
    const video = await looseFile("u-mem1", "video/mp4");
    const elsewhere = await looseFile("u-mem1", "image/png", undefined, "face", "b-diary");
    for (const file of [others, video, elsewhere]) {
      const lines = makeLines(4);
      const sTok = ((await m1.call("log_import_begin", "p-session-3", { total: 4 })).body.data as { token: string }).token;
      const fTok = ((await fake("log_import_begin", "p-session-3", { total: 4 })).data as { token: string }).token;
      await m1.call("log_import_part", sTok, lines);
      await fake("log_import_part", fTok, lines);
      const input = { speakers: [{ name: "KP", role: "kp", color: "#8a7f6d", face: { img: { file }, crop: { x: 0, y: 0, w: 1, h: 1 } } }] };
      const s = (await m1.call("log_import_finish", sTok, input)).body;
      const f = await fake("log_import_finish", fTok, input);
      expect(s, file).toEqual(bad("face"));
      expect(f).toEqual(bad("face"));
    }
    expect(await headRev("p-session-3")).toBeNull();
  },
};

describe("정답지 — B9 줄(서버 문 · 가짜 문)", () => {
  const lines = SHEET.filter((l) => l.since === "B9" && !l.via.includes("inner"));

  it("B9에서 켠 줄마다 해 보는 일이 있고, 해 보는 일마다 정답지 줄이 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(lines.map((l) => l.id).sort());
  });

  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!());
});

describe("되는 쪽(B9) — 서버 문과 가짜 문이 같은 답", () => {
  it("시험 자료의 세션 로그: 사람마다 · 세션마다 get_log이 두 문에서 같아요(묶음 · 판 · 목차 · 나오는 화자만)", async () => {
    const ids = getDb()
      .posts.filter((p) => p.kind === "session")
      .map((p) => p.id);
    for (const who of ["guest", "member1", "member2", "co", "owner"] as const) {
      const b = await as(who);
      for (const id of ids) await sameAnswer(b, "get_log", [id]);
    }
  });

  it("긴 로그 가져오기 → 묶음으로 저장 → 나눠 받아 이으면 보낸 줄 그대로 · 처음 받는 양은 앞쪽만", async () => {
    const m1 = await as("member1");
    const face = await looseFile("u-mem1");
    const lines = makeLines(3000, 7);
    const r = await importBoth(m1, "p-session-3", lines, {
      speakers: [{ ...SPEAKERS[0], face: { img: { file: face }, crop: { x: 0, y: 0, w: 1, h: 1 } } }, SPEAKERS[1], SPEAKERS[2]],
      remember: ["KP"],
      remember_style: true,
      view: { ...VIEW, chat: "hide", size: 16 },
      dates: [{ d: "2026-02-03", min: 600 }],
    });
    expect(r).toEqual({ ok: true, data: { count: 3000 } });
    // 저장 모양: 메인 · 잡담 따로 · 묶음마다 LOG_CHUNK.lines 줄까지
    const chunks = await sql`select tab, no, n, bytes from app.log_chunks where post_id = 'p-session-3' order by tab, no`;
    expect(chunks.length).toBeGreaterThan(8);
    for (const c of chunks) {
      expect(c.n as number).toBeLessThanOrEqual(LOG_CHUNK.lines);
      expect(c.bytes as number).toBeLessThanOrEqual(LOG_CHUNK.bytes);
    }
    // 두 문의 전체가 같고, 보낸 줄과 같아요(차례는 문이 매김)
    const s = await wholeLog(serverCall(m1), "p-session-3");
    const f = await wholeLog((name, ...a) => fake(name, ...a), "p-session-3");
    expect(norm(s.lines)).toEqual(norm(f.lines));
    expect(s.lines).toHaveLength(3000);
    expect(s.lines.map((l) => l.ord)).toEqual(lines.map((_, i) => i));
    expect(s.lines[5]!.text).toBe(lines[5]!.text);
    expect(norm(s.head)).toEqual(norm(f.head));
    // 잡담 빼기라 처음에는 메인 묶음만 · 목차는 다 와요
    expect(s.head.loaded.every((k) => k.startsWith("main:"))).toBe(true);
    expect(s.head.toc.map((t) => t.title)).toEqual(["장 1", "장 2", "장 3", "장 4", "장 5", "장 6", "장 7", "장 8"]);
    // 얼굴: 내 떠도는 그림 → 이 세션 · 기억(KP)은 게시판 쪽에 한 벌 · 글 모양 기억
    expect((await sql`select state, post_id from app.files where id = ${face}`)[0]).toMatchObject({ state: "post", post_id: "p-session-3" });
    expect(await sql`select id from app.files where state = 'face' and board_id = 'b-session'`).toHaveLength(1);
    expect((await sql`select type from app.log_styles where owner_id = 'u-mem1'`)[0]!.type).toMatchObject({ size: 16 });
    // 기억한 얼굴은 새로 베낀 파일이라 번호만 달라요(번호를 빼고 견줘요)
    const [ks, kf] = await both(m1, "log_speakers_known", "b-session");
    const noFile = (r: R) => JSON.parse(text(r).replace(/"file":"[^"]+"/g, '"file":"x"')) as unknown;
    expect(norm(noFile(ks))).toEqual(norm(noFile(kf)));
    await sameAnswer(m1, "log_style_mine", ["b-session"]);
    // 기억 끄기(2026-12-15): 게시판의 기억과 그 얼굴 파일만 지워지고 · 이 세션의 얼굴은 그대로 · 두 문이 같은 답
    await importBoth(m1, "p-session-3", lines, { speakers: [{ ...SPEAKERS[0], face: { img: { file: face }, crop: { x: 0, y: 0, w: 1, h: 1 } } }, SPEAKERS[1], SPEAKERS[2]], forget: ["KP", "없는 이름"], view: { ...VIEW, chat: "hide", size: 16 } });
    expect(await sql`select id from app.files where state = 'face' and board_id = 'b-session'`).toHaveLength(0);
    expect(await sql`select id from app.log_speakers where board_id = 'b-session' and post_id is null and name = 'KP'`).toHaveLength(0);
    expect((await sql`select state, post_id from app.files where id = ${face}`)[0]).toMatchObject({ state: "post", post_id: "p-session-3" });
    await sameAnswer(m1, "log_speakers_known", ["b-session"]);
    // 세션 카드의 날짜별 시간 · 있음 표시(고친 때는 두 문의 시계라 빼고)
    const [ps, pf] = await both(m1, "get_post", "p-session-3");
    const noAt = (r: R) => norm({ ...r, data: { ...(r.data as object), updated_at: "t" } });
    expect(noAt(ps)).toEqual(noAt(pf));
    // 다시 가져오면 판이 바뀌고, 옛 판으로 나눠 받기는 "다시 불러와요"
    const old = s.head.rev;
    await importBoth(m1, "p-session-3", makeLines(900, 9));
    expect(await headRev("p-session-3")).not.toBe(old);
    await sameAnswer(m1, "get_log_parts", ["p-session-3", old, ["main:0"]], STALE);
    // 0줄로 가져오면 로그가 없어져요(묶음 · 머리 0)
    await importBoth(m1, "p-session-3", []);
    expect(await sql`select post_id from app.log_chunks where post_id = 'p-session-3'`).toHaveLength(0);
    await sameAnswer(m1, "get_log", ["p-session-3"]);
  });

  it("세션: 올리기 → 고치기(비밀번호 · 판 번호) — 글이 가짜 문과 같아요 · 쓴 사람 · 때는 문이 정해요", async () => {
    const m1 = await as("member1");
    const img = await looseFile("u-mem1");
    const input = { title: "새 세션", vis: "all", tags: ["태그"], author_id: "u-owner", session: { rule: "CoC 7th", card: { img: { file: img } }, dates: [{ d: "2026-03-01", min: 120 }] } };
    const s = (await m1.call("session_create", "b-session", input)).body;
    const f = await fake("session_create", "b-session", input);
    expect(s.ok).toBe(true);
    expect(f.ok).toBe(true);
    const sid = (s.data as { id: string }).id;
    const fid = (f.data as { id: string }).id;
    const row = (await sql`select author_id, data from app.posts where id = ${sid}`)[0]!;
    expect(row.author_id).toBe("u-mem1");
    const fakeRow = getDb().posts.find((p) => p.id === fid)!;
    expect(norm(row.data)).toEqual(norm(fakeRow.data));
    expect((await sql`select state, post_id from app.files where id = ${img}`)[0]).toMatchObject({ state: "post", post_id: sid });
    // 비밀번호로 바꾸면 글 비밀 1판 → 비밀번호를 다시 바꾸면 2판
    expect((await m1.call("session_update", sid, { vis: "password", password: "abcd1234" })).body.ok).toBe(true);
    expect((await sql`select rev from app.post_secrets where post_id = ${sid}`)[0]!.rev).toBe(1);
    expect((await m1.call("session_update", sid, { password: "efgh5678" })).body.ok).toBe(true);
    expect((await sql`select rev from app.post_secrets where post_id = ${sid}`)[0]!.rev).toBe(2);
  });
});

describe("동시에(B9)", () => {
  it("같은 가져오기에 줄을 동시에 보내도 조각 번호가 겹치지 않고 총 줄 수를 넘지 않아요", async () => {
    const m1 = await as("member1");
    const tok = ((await m1.call("log_import_begin", "p-session-3", { total: 600 })).body.data as { token: string }).token;
    const lines = makeLines(600);
    const parts = [lines.slice(0, 200), lines.slice(200, 400), lines.slice(400, 600), lines.slice(0, 200)];
    const rs = await Promise.all(parts.map((p) => m1.call("log_import_part", tok, p)));
    expect(rs.filter((r) => r.body.ok)).toHaveLength(3); // 넷째는 총 줄 수를 넘어서 거절
    expect((await sql`select got from app.log_imports`)[0]!.got).toBe(600);
    expect((await sql`select array_agg(seq order by seq) as s from app.log_import_parts`)[0]!.s).toEqual([0, 1, 2]);
    expect((await m1.call("log_import_finish", tok, { speakers: SPEAKERS })).body).toEqual({ ok: true, data: { count: 600 } });
  });

  it("로그를 다시 가져오는 동안 읽는 사람은 옛 로그 전체 또는 새 로그 전체만 봐요(반쯤 섞인 모습 없음 · D7 R22)", async () => {
    const m1 = await as("member1");
    await importBoth(m1, "p-session-3", makeLines(1200, 3));
    const g = await as("guest");
    const tok = ((await m1.call("log_import_begin", "p-session-3", { total: 1500 })).body.data as { token: string }).token;
    const lines = makeLines(1500, 5);
    for (let i = 0; i < 1500; i += 500) await m1.call("log_import_part", tok, lines.slice(i, i + 500));
    const [fin, read] = await Promise.all([m1.call("log_import_finish", tok, { speakers: SPEAKERS }), g.call("get_log", "p-session-3")]);
    expect(fin.body.ok).toBe(true);
    const head = read.body.data as LogDetail;
    expect([1200, 1500]).toContain(head.total);
    expect(head.parts.reduce((a, p) => a + p.n, 0)).toBe(head.total);
  });
});

describe("예산(24 문서 5-1) — B9의 화면 · 버튼", () => {
  it("긴 로그 열기는 호출 1번 · DB에서 LOG_CHUNK.first 안팎 · 나눠 받기 한 번 · 가져오기 버튼들이 예산 안이에요", async () => {
    const m1 = await as("member1");
    await importBoth(m1, "p-session-3", makeLines(3000, 11), { view: { ...VIEW, chat: "fold" } });
    const g = await as("guest");
    const m = doorMeter();
    metering = m;
    const used: [string, typeof m.used][] = [];
    const take = (name: string) => {
      used.push([name, { ...m.used }]);
      m.reset();
    };
    const open = (await g.call("get_log", "p-session-3")).body;
    take("로그 열기");
    const head = open.data as LogDetail;
    const rest = head.parts.filter((p) => !head.loaded.includes(p.key)).map((p) => p.key);
    await g.call("get_log_parts", "p-session-3", head.rev, rest.slice(0, 3));
    take("다음 묶음");
    const tok = ((await m1.call("log_import_begin", "p-session-3", { total: 500 })).body.data as { token: string }).token;
    take("가져오기 시작");
    await m1.call("log_import_part", tok, makeLines(500));
    take("줄 500 보내기");
    await m1.call("log_import_finish", tok, { speakers: SPEAKERS });
    take("끝내기");
    await m1.call("book_presets_mine");
    take("책 설정 목록");
    metering = null;
    console.log(`[예산 B9] ${used.map(([n, u]) => `${n}: 호출 ${u.calls}번 · DB 물음 ${u.queries}번 · DB에서 ${(u.dbBytes / KB).toFixed(1)}KB`).join(" / ")}`);
    expect(overBudget(used[0]![1], BUDGET.logOpen, "로그 열기")).toEqual([]);
    for (const [n, u] of used.slice(1)) expect(u.calls, n).toBeLessThanOrEqual(BUDGET.action.calls);
    for (const [n, u] of [used[2]!, used[5]!]) expect(overBudget(u, BUDGET.action, n)).toEqual([]);
  });
});
