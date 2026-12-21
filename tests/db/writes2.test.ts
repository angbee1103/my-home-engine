import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MEMO_PIN_MAX, TAG_MAX } from "@/lib/config/limits";
import { _resetAllForTests, getDb, mutate } from "@/lib/data/fake/store";
import type { BoardRow } from "@/lib/data/types";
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
 * 정답지 — B7(글 쓰기 ② 앨범 · 메모 · 투두/위시 · 메모의 본 곳)의 줄을 **서버 문**(api)과 **가짜 문**(fake)에 해 봐요.
 *
 * - via에 fake가 있는 줄은 같은 일을 가짜 문에도 하고 **답이 같은지** 견줘요(25 문서 2장 2번). 새로 생긴 번호(글 · 낱장)는
 *   두 문이 다르게 지어서, 그런 답은 번호를 빼고 견줘요.
 * - 줄마다 해 보는 일은 아래 PROBES에 줄 번호로 있어요(표를 직접 읽는 inner 줄은 inner.test.ts). B7에서 켠 줄이 여기 없으면 떨어져요.
 * - 시험마다 글 · 낱장 · 사진 · 쓰던 글 · 본 곳 표를 처음 모습으로 통째로 돌려놔요(같은 DB를 다른 시험 파일이 이어 써요).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
let store: MemStore = memoryStore();
_setStorageForTests(store);

let metering: ReturnType<typeof doorMeter> | null = null;
const { Browser } = browserKit(sql, () => metering);

type Spec = "all" | "none" | `only:${string}` | `except:${string}`;
const DENY = { ok: false, error: "forbidden" };
const NOTFOUND = { ok: false, error: "notfound" };
const GUESTY = ["guest", "pending", "rejected", "world_only"] as const;

/** 비어 있는 칸(null · undefined)을 덜어 낸 모양 — 두 문의 답을 견줄 때 */
function norm(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(norm);
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, norm(v)]));
  return x;
}
const text = (x: unknown) => JSON.stringify(x);
const bold = (s: string) => ({ v: 1, blocks: [{ t: "p", c: [{ text: s }] }] });
const MEMO = (over: Record<string, unknown> = {}) => ({ title: "새 타래", vis: "all", tags: ["새"], first: { body: bold("첫 메모") }, ...over });

async function setDelegates(spec: Spec) {
  const d = delegatesOf(spec);
  await sql`update app.home_private set delegates = ${sql.json(d)}`;
  mutate((db) => {
    db.home_private.delegates = { ...db.home_private.delegates, ...d };
  });
}
async function setBoard(id: string, patch: Partial<BoardRow>) {
  await sql`update app.boards set ${sql(patch as Record<string, unknown>, ...Object.keys(patch))} where id = ${id}`;
  mutate((db) => {
    Object.assign(db.boards.find((b) => b.id === id)!, patch);
  });
}
/** 글 줄의 고정 칸을 서버 · 가짜 둘 다 같게(시험 준비) */
async function setPinned(id: string, pinned: boolean) {
  await sql`update app.posts set pinned = ${pinned} where id = ${id}`;
  mutate((db) => {
    db.posts.find((x) => x.id === id)!.pinned = pinned;
  });
}

async function as(who: Person, spec?: Spec): Promise<Browser> {
  if (spec) await setDelegates(spec);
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
  expect(norm(s), `서버 ${name}(${text(args)})`).toEqual(norm(f));
  if (want !== undefined) expect(s, name).toEqual(want);
  return s;
}
/** 둘 다 됐나 — 새 번호는 문마다 달라서 번호를 빼고 견줘요 */
async function bothOk(b: Browser, name: string, ...args: unknown[]): Promise<[R, R]> {
  const [s, f] = await both(b, name, ...args);
  expect(s.ok, `서버 ${name} ${text(s)}`).toBe(true);
  expect(f.ok, `가짜 ${name} ${text(f)}`).toBe(true);
  const strip = (r: R) => norm({ ...r, data: Array.isArray((r.data as { ids?: unknown }).ids) ? { ids: (r.data as { ids: unknown[] }).ids.length } : { ...(r.data as object), id: "x", saved_at: "t" } });
  expect(strip(s)).toEqual(strip(f));
  return [s, f];
}
const idOf = (r: R) => (r.data as { id: string }).id;

/** 낱장 목록의 모양 — 번호 · 때는 문마다 달라서 빼고(쓴 사람 · 내용 · 첫 낱장인가 · 고쳤나 · 바탕만) */
const entryShape = (r: R) =>
  r.ok
    ? (r.data as { name: string | null; author_id: string | null; author_is_owner: boolean; first: boolean; body: unknown; photos: unknown[]; bg: string | null; edited: boolean }[]).map((e) =>
        norm([e.name, e.author_id, e.author_is_owner, e.first, e.body, e.photos.length, e.bg, e.edited]),
      )
    : r;

/* ── 처음 모습(글 · 낱장 · 사진 · 쓰던 글 · 본 곳에 닿는 표 전부) ─────── */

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
    for (const t of ["log_speakers", "log_chunks", "log_heads", "memo_seen", "files", "drafts", "comments", "memo_entries", "post_links", "post_secrets", "posts", "boards"]) await tx`delete from ${tx(`app.${t}`)}`;
    for (const t of CONTENT)
      if (s[t].length) await tx`insert into ${tx(`app.${t}`)} select * from jsonb_populate_recordset(null::${tx(`app.${t}`)}, ${tx.json(s[t] as never)})`;
  });
}

let snap: Snap;
let content: ContentSnap;
let auditBefore = 0;
beforeAll(async () => {
  snap = await snapshotDb(sql);
  content = await snapshotContent();
});
beforeEach(async () => {
  _resetAllForTests();
  fakeAs("guest");
  store = memoryStore();
  _setStorageForTests(store);
  auditBefore = (await sql`select coalesce(max(id), 0)::int as n from app.audit_log`)[0]!.n as number;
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

/** 이 시험에서 남은 관리 기록 — 서버 · 가짜 같은 줄인지 견줘요 */
async function auditSame(want: string[]) {
  const server = (await sql`select action, target_label, meta from app.audit_log where id > ${auditBefore} order by id`).map((r) => [r.action, r.target_label, r.meta]);
  const fakeLog = getDb().audit_log.map((r) => [r.action, r.target_label, r.meta]);
  expect(server).toEqual(fakeLog);
  expect(server.map((r) => r[0])).toEqual(want);
}
const count = async (q: string, id?: string) => (await sql.unsafe(q, id ? [id] : []))[0]!.n as number;
const postCount = () => count("select count(*)::int as n from app.posts");
const entryCount = (postId: string) => count("select count(*)::int as n from app.memo_entries where post_id = $1 and deleted_at is null", postId);

/** 시험용 떠도는 파일(내가 올린 것) — 서버 DB · 저장소 · 가짜 자료에 같은 번호로 */
async function looseFile(owner: string, type = "image/png", id = `f-t-${Math.random().toString(36).slice(2, 8)}`) {
  await sql`insert into app.files (id, owner_id, state, type, bytes, w, h, name, variants) values (${id}, ${owner}, 'temp', ${type}, 10, 4, 3, 'a.png', '{orig,thumb}')`;
  for (const k of allKeys({ id, state: "temp", type, variants: ["orig", "thumb"] })) await store.put(k.bucket, k.key, new Uint8Array([1, 2, 3]), { type });
  mutate((db) => {
    db.files.push({ id, owner_id: owner, state: "temp", post_id: null, draft_id: null, type, bytes: 10, w: 4, h: 3, name: "a.png", created_at: new Date().toISOString() });
  });
  return id;
}
const ITEM = (file: string, over: Record<string, unknown> = {}) => ({ img: { file }, thumb: { zoom: 100, x: 50, y: 50 }, desc: "올린 사진", tags: ["새"], ...over });

/* ── 줄마다 해 보는 일 ─────────────────────────────────────── */

const PROBES: Record<string, () => Promise<void>> = {
  "E1-memo": async () => {
    const before = await postCount();
    for (const who of [...GUESTY, "left"] as const) {
      const b = await as(who);
      await sameAnswer(b, "memo_create", ["b-memo", MEMO()], DENY);
    }
    expect(await postCount()).toBe(before);
  },
  "E1-append": async () => {
    const before = await entryCount("p-memo-walk");
    for (const who of [...GUESTY, "left"] as const) {
      const b = await as(who);
      await sameAnswer(b, "memo_append", ["p-memo-walk", { body: bold("손님이 이음") }], DENY);
      const u = await sameAnswer(b, "memo_entry_update", ["p-memo-walk-e2", { body: bold("손님이 고침") }]);
      expect(u.ok).toBe(false);
      const d = await sameAnswer(b, "memo_entry_delete", ["p-memo-walk-e2"]);
      expect(d.ok).toBe(false);
    }
    expect(await entryCount("p-memo-walk")).toBe(before);
    expect(text((await sql`select body from app.memo_entries where id = 'p-memo-walk-e2'`)[0])).not.toContain("손님");
  },
  "E1-todo": async () => {
    const before = await postCount();
    for (const who of [...GUESTY, "left"] as const) {
      const b = await as(who);
      await sameAnswer(b, "todo_add", ["b-todo", { title: "손님 항목" }], DENY);
      await sameAnswer(b, "todo_check", [["p-todo-4"], true], DENY);
      await sameAnswer(b, "todo_update", ["p-todo-4", { title: "손님이 고침" }], DENY);
    }
    expect(await postCount()).toBe(before);
    expect((await sql`select data->>'done' as d, title from app.posts where id = 'p-todo-4'`)[0]).toEqual({ d: "false", title: "모임 공지 초안 쓰기" });
  },
  "E1-album": async () => {
    const before = await postCount();
    for (const who of [...GUESTY, "left"] as const) {
      const b = await as(who);
      const r = await sameAnswer(b, "album_upload", ["b-album", { vis: "all", items: [ITEM("f-seed-8")] }]); // 못 보는 앨범(멤버부터)
      expect(r.ok).toBe(false);
    }
    await setBoard("b-album", { view: "all" });
    for (const who of [...GUESTY, "left"] as const) {
      const b = await as(who);
      await sameAnswer(b, "album_upload", ["b-album", { vis: "all", items: [ITEM("f-seed-8")] }], DENY);
    }
    expect(await postCount()).toBe(before);
  },
  "E5-album": async () => {
    for (const who of ["member2", "co", "owner"] as const) {
      const b = await as(who, "all");
      for (const input of [{ desc: "남이 고침" }, { tags: ["남"] }, { vis: "private" }, { thumb: { zoom: 200, x: 10, y: 10 } }]) await sameAnswer(b, "album_update", ["p-album-group-1", input], DENY);
    }
    // 못 읽는 사진(남의 비공개)은 없음 · 주인은 남의 비공개 사진을 읽지만 고치지는 못함
    await sameAnswer(await as("member2"), "album_update", ["p-사진-private", { desc: "x" }], NOTFOUND);
    await sameAnswer(await as("owner"), "album_update", ["p-사진-private", { desc: "x" }], DENY);
    expect((await sql`select title, tags, vis from app.posts where id = 'p-album-group-1'`)[0]).toEqual({ title: "소풍 가는 길", tags: ["소풍"], vis: "all" });
  },
  "E5-tag": async () => {
    const o = await as("owner");
    // 내 사진(창가) + 남의 사진(멤버 1의 소풍) → 내 것에만 붙고 남의 것은 수만
    await sameAnswer(o, "album_tag_add", [["p-album-extra-4", "p-album-group-1"], ["새태그"]], { ok: true, data: { changed: 1, skipped: 1 } });
    expect((await sql`select tags from app.posts where id = 'p-album-group-1'`)[0]!.tags).toEqual(["소풍"]);
    expect((await sql`select tags from app.posts where id = 'p-album-extra-4'`)[0]!.tags).toContain("새태그");
    // 못 읽는 사진이 하나라도 섞이면 통째로 없음(멤버 2에게 멤버 1의 비공개 사진)
    const m2 = await as("member2");
    await sameAnswer(m2, "album_tag_add", [["p-album-extra-1", "p-사진-private"], ["섞임"]], NOTFOUND);
    expect((await sql`select tags from app.posts where id = 'p-album-extra-1'`)[0]!.tags).not.toContain("섞임");
    // 한 사진의 태그 수를 넘으면 통째로 거절
    const many = Array.from({ length: TAG_MAX.perPost }, (_, i) => `많은${i}`);
    const o2 = await as("owner"); // 가짜 문의 "지금 보는 사람"은 하나라 다시 주인으로
    await sameAnswer(o2, "album_tag_add", [["p-album-extra-4", "p-album-extra-8"], many], { ok: false, error: "invalid", fields: ["tags"] });
    expect((await sql`select tags from app.posts where id = 'p-album-extra-8'`)[0]!.tags).not.toContain("많은0");
    // 앨범이 아닌 글 · 빈 태그 · 손님
    await sameAnswer(o2, "album_tag_add", [["p-일기-all"], ["x"]], NOTFOUND);
    await sameAnswer(o2, "album_tag_add", [["p-album-extra-4"], []], { ok: false, error: "invalid", fields: ["tags"] });
  },
  E10: async () => {
    for (const who of ["member2", "co", "owner"] as const) {
      const b = await as(who, "all");
      for (const input of [{ title: "남이 고침" }, { status: "done" }, { pinned: false }, { tags: ["남"] }, { vis: "member" }, { align: "justify" }]) await sameAnswer(b, "memo_update", ["p-memo-walk", input], DENY);
    }
    expect((await sql`select title, pinned, vis, tags, data->>'status' as s from app.posts where id = 'p-memo-walk'`)[0]).toEqual({ title: "가을 산책 이야기", pinned: true, vis: "all", tags: ["산책"], s: "open" });
  },
  "E10-entry": async () => {
    for (const who of ["member2", "co", "owner"] as const) {
      const b = await as(who, "all");
      await sameAnswer(b, "memo_entry_update", ["p-memo-walk-e3", { body: bold("남이 고침") }], DENY); // 멤버 1의 낱장
    }
    // 지우기: 멤버 2는 남의 낱장 거절 · 공동 작성자는 주인의 낱장 거절 · 주인은 멤버 1의 낱장 됨(관리 기록 한 줄)
    await sameAnswer(await as("member2"), "memo_entry_delete", ["p-memo-walk-e3"], DENY);
    await sameAnswer(await as("co", "all"), "memo_entry_delete", ["p-memo-walk-e4"], DENY);
    await sameAnswer(await as("owner"), "memo_entry_delete", ["p-memo-walk-e3"], { ok: true, data: { count: 1 } });
    // 내 낱장 지우기는 기록에 안 남아요(멤버 2의 낱장을 멤버 2가)
    await sameAnswer(await as("member2"), "memo_entry_delete", ["p-memo-walk-e2"], { ok: true, data: { count: 1 } });
    await auditSame(["memo.remove"]);
    expect((await sql`select meta from app.audit_log where id > ${auditBefore}`).map((r) => r.meta)).toEqual([{ count: 1 }]);
    // 찾기용 글에서도 빠짐
    const st = (await sql`select search_text from app.posts where id = 'p-memo-walk'`)[0]!.search_text as string;
    expect(st).not.toContain("해 질 무렵");
    expect(getDb().posts.find((p) => p.id === "p-memo-walk")!.search_text).toBe(st);
  },
  E11: async () => {
    const before = await entryCount("p-memo-done");
    for (const who of ["member1", "member2", "co", "owner"] as const) {
      const b = await as(who, "all");
      await sameAnswer(b, "memo_append", ["p-memo-done", { body: bold("완결 뒤에 이음") }], { ok: false, error: "blocked", reason: "memo_done" });
    }
    expect(await entryCount("p-memo-done")).toBe(before);
  },
  "E11-first": async () => {
    for (const who of ["member1", "co", "owner"] as const) {
      const b = await as(who, "all");
      await sameAnswer(b, "memo_entry_delete", ["p-memo-walk-e1"], DENY);
    }
    expect(await entryCount("p-memo-walk")).toBe(4);
  },
  E12: async () => {
    // 쓸 수 있는 멤버는 남이 넣은 항목도 체크 · 고치기(주인의 항목 · 멤버 1의 항목)
    const m2 = await as("member2");
    await sameAnswer(m2, "todo_check", [["p-todo-4", "p-todo-5"], true], { ok: true, data: { count: 2 } });
    await bothOk(m2, "todo_update", "p-todo-4", { title: "멤버 2가 고침", body: bold("**굵게**"), links: ["example.com/a"] });
    const [row] = await sql`select title, data from app.posts where id = 'p-todo-4'`;
    const f = getDb().posts.find((p) => p.id === "p-todo-4")!;
    expect(row!.title).toBe(f.title);
    expect(norm({ ...(row!.data as object), done_at: "t" })).toEqual(norm({ ...(f.data as object), done_at: "t" }));
    await sameAnswer(await as("co", "all"), "todo_check", [["p-todo-4"], false], { ok: true, data: { count: 1 } });
    await sameAnswer(await as("owner"), "todo_check", [["p-todo-5"], false], { ok: true, data: { count: 1 } });
    // 쓸 수 없게 바꾸면 거절 · 하나라도 안 되는 항목이 섞이면 통째로 안 함(위시 항목은 그대로)
    await setBoard("b-todo", { write: "co" });
    const m1 = await as("member1");
    await sameAnswer(m1, "todo_check", [["p-wish-1", "p-todo-4"], true], DENY);
    expect((await sql`select data->>'done' as d from app.posts where id = 'p-wish-1'`)[0]!.d).toBe("false");
    await sameAnswer(m1, "todo_add", ["b-todo", { title: "못 쓰는 게시판" }], DENY);
  },
  "E12-update": async () => {
    await setBoard("b-todo", { write: "co" });
    await sameAnswer(await as("member2"), "todo_update", ["p-todo-5", { title: "못 고침" }], DENY);
    const w = await sameAnswer(await as("world_only"), "todo_update", ["p-wish-1", { title: "못 봄" }]);
    expect(w.ok).toBe(false);
    expect((await sql`select title from app.posts where id = 'p-todo-5'`)[0]!.title).toBe("그림 연습 한 장");
  },
  D12: async () => {
    // 고정: 산책(전체 공개) + 비밀번호 · 비공개(멤버 1) · 겨울 준비(멤버 공개 · 멤버 2) = 넷
    for (const id of ["p-memo-pw", "p-memo-private", "p-memo-winter"]) await setPinned(id, true);
    // 멤버 2가 읽을 수 있는 고정은 둘(산책 · 겨울) → 하나 더 고정 됨(못 보는 고정이 있어도 거절로 드러나지 않음)
    const m2 = await as("member2");
    await bothOk(m2, "memo_update", "p-memo-weekend", { pinned: true });
    // 주인은 다섯 다 읽어요 → 한도(MEMO_PIN_MAX)를 넘어 막힘
    const o = await as("owner");
    await sameAnswer(o, "memo_update", ["p-memo-done", { pinned: true }], { ok: false, error: "blocked", reason: "pin_full" });
    // 멤버 1도 다섯 다 읽어요(자기 비밀번호 · 비공개) → 새 메모를 고정하며 올리기 막힘
    const m1 = await as("member1");
    await sameAnswer(m1, "memo_create", ["b-memo", MEMO({ pinned: true })], { ok: false, error: "blocked", reason: "pin_full" });
    // 고정을 푸는 것 · 이미 고정된 것을 고치는 것은 늘 됨
    await bothOk(m1, "memo_update", "p-memo-walk", { title: "고정된 채 고침" });
    await bothOk(m1, "memo_update", "p-memo-private", { pinned: false });
    expect(MEMO_PIN_MAX).toBe(4);
  },
  G3: async () => {
    const m2 = await as("member2");
    const ref = { album_post: "p-album-group-2" };
    const [s0, f0] = await both(m2, "file_url", ref);
    expect([s0.ok, f0.ok]).toEqual([true, true]);
    // 쓴 사람이 그 사진을 비공개로 좁힘 → 다음 요청부터 그 칸만 빈칸
    const m1 = await as("member1");
    await bothOk(m1, "album_update", "p-album-group-2", { vis: "private" });
    for (const who of [...GUESTY, "member2"] as const) {
      const b = await as(who);
      await sameAnswer(b, "file_url", [ref], NOTFOUND);
      await sameAnswer(b, "file_original", [ref], NOTFOUND);
    }
    // 휴지통으로 보낸 사진도
    await bothOk(await as("member1"), "post_trash", ["p-album-group-3"]);
    const m2b = await as("member2");
    await sameAnswer(m2b, "file_url", [{ album_post: "p-album-group-3" }], NOTFOUND);
    // 묶어 받기도 그 칸만 빈칸(서버에만 있는 문)
    const batch = (await m2b.call("file_urls", [ref, { album_post: "p-album-group-3" }, { album_post: "p-album-group-1" }])).body;
    expect(batch.ok).toBe(true);
    const urls = batch.data as unknown[];
    expect([urls[0], urls[1]]).toEqual([null, null]);
    expect(urls[2]).not.toBeNull();
    // 쓴 사람 · 주인은 그대로 읽어요
    expect((await (await as("member1")).call("file_url", ref)).body.ok).toBe(true);
  },
  G4: async () => {
    await setBoard("b-album", { view: "all" });
    const m1 = await as("member1");
    const files = [await looseFile("u-mem1"), await looseFile("u-mem1"), await looseFile("u-mem1")];
    const [s, f] = await bothOk(m1, "album_upload", "b-album", { vis: "all", group: true, items: files.map((x, i) => ITEM(x, { desc: `묶음 ${i + 1}` })) });
    const sIds = (s.data as { ids: string[] }).ids;
    const fIds = (f.data as { ids: string[] }).ids;
    // 둘째 사진만 멤버 공개로
    await m1.call("album_update", sIds[1], { vis: "member" });
    await fake("album_update", fIds[1], { vis: "member" });
    for (const who of GUESTY) {
      const b = await as(who);
      const [ls, lf] = await both(b, "list_posts", "b-album", { all: true });
      // 멤버 공개 사진은 잠금 칸(번호 · 종류뿐 — D1)으로만 — 그림 · 설명 · 태그 0
      const lockOnly = (r: R, id: string) => {
        const row = (r.data as { rows: Record<string, unknown>[] }).rows.find((x) => x.id === id);
        if (row) expect(Object.keys(row).sort(), `${who} 잠금 칸`).toEqual(["id", "lock", "vis"].filter((k) => k in row).sort());
        if (row) expect("lock" in row).toBe(true);
      };
      lockOnly(ls, sIds[1]!);
      lockOnly(lf, fIds[1]!);
      expect(text(ls)).not.toContain("묶음 2");
      expect(text(lf)).not.toContain("묶음 2");
      const cell = (r: R, ids: string[]) => ((r.data as { rows: { id: string; group_ids?: string[] }[] }).rows.find((x) => ids.includes(x.id))?.group_ids ?? []).map((g) => ids.indexOf(g));
      expect(cell(ls, sIds)).toEqual([0, 2]);
      expect(cell(lf, fIds)).toEqual([0, 2]);
      expect((await b.call("get_post", sIds[1])).body).toEqual(DENY);
      expect(await fake("get_post", fIds[1])).toEqual(DENY);
      const [ps, pf] = await both(b, "list_album_photos", {});
      expect(text(ps)).not.toContain(sIds[1]!);
      expect(text(pf)).not.toContain(fIds[1]!);
      const gs = (await b.call("get_post", sIds[0])).body;
      expect(text(gs)).not.toContain(sIds[1]!); // 묶음의 사진 번호(group_ids)에도 없음
      expect(text(gs)).not.toContain("묶음 2");
    }
    // 멤버는 셋 다
    const m2 = await as("member2");
    const g = (await m2.call("get_post", sIds[0])).body;
    expect((g.data as { group_ids: string[] }).group_ids).toEqual(sIds);
  },
  "G8-c": async () => {
    const studio = ["p-작업-all", "p-작업-member"];
    const hiddenFor = (who: Person) => (who === "co" ? ["p-memo-pw", "p-memo-private"] : who === "member2" ? ["p-memo-pw", "p-memo-private", ...studio] : ["p-memo-pw", "p-memo-private", "p-memo-winter", ...studio]);
    for (const who of [...GUESTY, "member2", "co"] as const) {
      const b = await as(who, "all");
      for (const id of hiddenFor(who)) {
        const r = await sameAnswer(b, "list_memo_entries", [id]);
        expect(r.ok, `${who} ${id}`).toBe(false);
        expect(text(r)).not.toContain("CANARY-");
      }
      // 없는 타래 · 다른 종류
      await sameAnswer(b, "list_memo_entries", ["p-없는-글"], NOTFOUND);
      await sameAnswer(b, "list_memo_entries", ["p-일기-all"], NOTFOUND);
    }
    // 읽을 수 있는 타래는 같은 낱장(손님 · 공동 작성자)
    for (const who of ["guest", "co"] as const) {
      const b = await as(who, "all");
      const [s, f] = await both(b, "list_memo_entries", "p-memo-walk");
      expect(entryShape(s)).toEqual(entryShape(f));
      expect((s.data as unknown[]).length).toBe(4);
    }
  },
  Z21: async () => {
    // 손님 쪽은 거절
    for (const who of ["guest", "pending", "rejected"] as const) await sameAnswer(await as(who), "memo_seen", ["p-memo-walk", "2026-11-16T01:00:00.000Z"], DENY);
    // 못 읽는 타래는 없음 · 때 모양이 아니면 값이 틀림
    const m2 = await as("member2");
    await sameAnswer(m2, "memo_seen", ["p-memo-private", "2026-11-16T01:00:00.000Z"], NOTFOUND);
    await sameAnswer(m2, "memo_seen", ["p-memo-walk", "어제"], { ok: false, error: "invalid", fields: ["at"] });
    // 목록이 싣는 본 곳: 멤버 1은 산책 타래를 둘째 낱장까지 · 멤버 2는 승인한 때 · 손님은 칸 없음
    const seenIn = (r: R, id: string) => (r.data as { rows: { id: string; memo?: { seen?: string } }[] }).rows.find((x) => x.id === id)?.memo?.seen;
    const m1 = await as("member1");
    const [l1s, l1f] = await both(m1, "list_posts", "b-memo", {});
    expect(seenIn(l1s, "p-memo-walk")).toBe("2026-11-15T06:00:00.000Z");
    expect(seenIn(l1f, "p-memo-walk")).toBe("2026-11-15T06:00:00.000Z");
    expect(norm(l1s)).toEqual(norm(l1f));
    const m2b = await as("member2");
    const [l2s, l2f] = await both(m2b, "list_posts", "b-memo", {});
    expect(seenIn(l2s, "p-memo-walk")).toBe("2026-11-04T09:00:00.000Z"); // 승인한 때(남의 본 곳은 안 실림)
    expect(norm(l2s)).toEqual(norm(l2f));
    const g = await as("guest");
    const [gs, gf] = await both(g, "list_posts", "b-memo", {});
    expect(seenIn(gs, "p-memo-walk")).toBeUndefined();
    expect(norm(gs)).toEqual(norm(gf));
    // 앞으로만 · 마지막 낱장까지만
    const m1b = await as("member1");
    await sameAnswer(m1b, "memo_seen", ["p-memo-walk", "2026-11-16T01:00:00.000Z"], { ok: true, data: { seen: "2026-11-16T01:00:00.000Z", noticed: 1 } });
    await sameAnswer(m1b, "memo_seen", ["p-memo-walk", "2026-11-15T04:00:00.000Z"], { ok: true, data: { seen: "2026-11-16T01:00:00.000Z" } });
    await sameAnswer(m1b, "memo_seen", ["p-memo-walk", "2099-01-01T00:00:00.000Z"], { ok: true, data: { seen: "2026-11-16T01:00:00.000Z" } });
    expect((await sql`select count(*)::int as n from app.memo_seen where member_id = 'u-mem1'`)[0]!.n).toBe(1);
    // 다른 기기에서도 같은 본 곳
    const other = new Browser();
    await other.signIn("member1");
    const lo = (await other.call("get_post", "p-memo-walk")).body;
    expect((lo.data as { memo: { seen: string } }).memo.seen).toBe("2026-11-16T01:00:00.000Z");
    // 주인의 목록에는 멤버 1의 본 곳이 안 실려요(자기 것 = 승인한 때)
    const o = await as("owner");
    expect(seenIn((await o.call("list_posts", "b-memo", {})).body, "p-memo-walk")).toBe("2026-11-01T09:00:00.000Z");
  },
};

describe("정답지 — B7 줄(서버 문 · 가짜 문)", () => {
  const lines = SHEET.filter((l) => l.since === "B7" && !l.via.includes("inner"));

  it("B7에서 켠 줄마다 해 보는 일이 있고, 해 보는 일마다 정답지 줄이 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(lines.map((l) => l.id).sort());
  });

  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!());
});

describe("되는 쪽(B7) — 서버 문과 가짜 문이 같은 답", () => {
  it("메모: 쓰던 글 → 새 메모(사진 · 쓰던 글 지워짐) → 잇기 → 낱장 고치기 → 타래 고치기(완결) — 낱장 · 목록 · 찾기가 가짜 문과 같아요", async () => {
    const m1 = await as("member1");
    await bothOk(m1, "draft_save", "b-memo", null, { title: "쓰던 타래", memo: { body: bold("쓰는 중"), photos: [], bg: null } });
    const photo = await looseFile("u-mem1");
    const [s, f] = await bothOk(m1, "memo_create", "b-memo", MEMO({ title: "같이 쓰는 타래", tags: ["함께"], first: { body: bold("**첫** 메모"), photos: [{ file: photo }], bg: "#dde7f3" } }));
    await sameAnswer(m1, "draft_get", ["b-memo"], { ok: true, data: null });
    expect((await sql`select state, post_id from app.files where id = ${photo}`)[0]).toEqual({ state: "post", post_id: idOf(s) });
    const m2 = await as("member2");
    const as2 = (await m2.call("memo_append", idOf(s), { body: bold("이어 쓴 메모") })).body;
    await fake("memo_append", idOf(f), { body: bold("이어 쓴 메모") });
    expect(as2.ok).toBe(true);
    // 남의 사진 번호를 끼워 잇기 — 거절(그 타래의 것 · 내가 올린 것만)
    const theirs = await looseFile("u-mem1");
    expect((await m2.call("memo_append", idOf(s), { body: bold("남의 사진"), photos: [{ file: theirs }] })).body).toEqual({ ok: false, error: "invalid", fields: ["image"] });
    expect(await fake("memo_append", idOf(f), { body: bold("남의 사진"), photos: [{ file: theirs }] })).toEqual({ ok: false, error: "invalid", fields: ["image"] });
    expect((await m2.call("memo_append", idOf(s), { body: bold("타래 사진"), photos: [{ file: photo }] })).body.ok).toBe(true); // 이 타래의 사진은 됨
    await fake("memo_append", idOf(f), { body: bold("타래 사진"), photos: [{ file: photo }] });
    await m2.call("memo_entry_update", idOf(as2), { body: bold("고친 메모") });
    const fe = getDb().memo_entries.find((e) => e.post_id === idOf(f) && e.author_id === "u-mem2")!;
    await fake("memo_entry_update", fe.id, { body: bold("고친 메모") });
    const m1b = await as("member1");
    for (const input of [{ title: "다 쓴 타래", status: "done", align: "justify" }, { title: "다 쓴 타래" }]) {
      // 상태 · 글 정렬을 안 보내면 그대로(둘째)
      expect((await m1b.call("memo_update", idOf(s), input)).body).toEqual({ ok: true, data: { id: idOf(s) } });
      expect(await fake("memo_update", idOf(f), input)).toEqual({ ok: true, data: { id: idOf(f) } });
    }
    const ls = (await m1b.call("list_memo_entries", idOf(s))).body;
    const lf = await fake("list_memo_entries", idOf(f));
    expect(entryShape(ls)).toEqual(entryShape(lf));
    expect((ls.data as unknown[]).length).toBe(3);
    const [srow] = await sql`select title, search_text, data from app.posts where id = ${idOf(s)}`;
    const frow = getDb().posts.find((p) => p.id === idOf(f))!;
    expect([srow!.title, srow!.search_text, srow!.data]).toEqual([frow.title, frow.search_text, frow.data]);
    // 찾기: 고친 낱장의 말로 찾혀요(서버 · 가짜 같은 수)
    const [qs, qf] = await both(m1b, "list_posts", "b-memo", { q: "고친 메모" });
    expect((qs.data as { total: number }).total).toBe((qf.data as { total: number }).total);
    expect((qs.data as { total: number }).total).toBe(1);
    // 완결한 타래에는 못 이어요
    const m2c = await as("member2");
    expect((await m2c.call("memo_append", idOf(s), { body: bold("늦음") })).body).toEqual({ ok: false, error: "blocked", reason: "memo_done" });
    expect(await fake("memo_append", idOf(f), { body: bold("늦음") })).toEqual({ ok: false, error: "blocked", reason: "memo_done" });
    await auditSame([]);
  });

  it("비밀번호 타래: 올림 → 손님이 풂 → 쓴 사람이 비밀번호를 바꾸면 다시 물음(판 번호) · 비공개로 바꿔도 판이 올라요", async () => {
    const m1 = await as("member1");
    const s = (await m1.call("memo_create", "b-memo", MEMO({ vis: "password", password: "abcdef" }))).body;
    expect(s.ok).toBe(true);
    const id = idOf(s);
    const g = new Browser();
    expect((await g.call("post_unlock", id, "abcdef")).body.ok).toBe(true);
    expect((await g.call("list_memo_entries", id)).body.ok).toBe(true);
    expect((await m1.call("memo_update", id, { title: "제목만" })).body.ok).toBe(true);
    expect((await g.call("list_memo_entries", id)).body.ok).toBe(true);
    expect((await m1.call("memo_update", id, { vis: "password", password: "ghijkl" })).body.ok).toBe(true);
    expect((await sql`select rev from app.post_secrets where post_id = ${id}`)[0]!.rev).toBe(2);
    expect((await g.call("list_memo_entries", id)).body).toEqual(DENY);
    expect((await sql`select pw_hash from app.post_secrets where post_id = ${id}`)[0]!.pw_hash).not.toContain("ghijkl");
  });

  it("앨범: 묶음으로 올리기 → 고치기 → 태그 붙이기 — 글 · 목록 · 사진이 가짜 문과 같아요 · 그림이 아닌 파일 · 남의 사진은 통째로 거절", async () => {
    const m1 = await as("member1");
    const files = [await looseFile("u-mem1"), await looseFile("u-mem1")];
    const [s, f] = await bothOk(m1, "album_upload", "b-album", { vis: "member", group: true, items: files.map((x, i) => ITEM(x, { desc: `줄 하나\n줄 둘 ${i}`, tags: ["묶음"] })) });
    const sIds = (s.data as { ids: string[] }).ids;
    const fIds = (f.data as { ids: string[] }).ids;
    expect((await sql`select count(*)::int as n from app.files where id = any(${files}) and state = 'post'`)[0]!.n).toBe(2);
    expect((await m1.call("album_update", sIds[0], { desc: "고친 설명", thumb: { zoom: 150, x: 20, y: 30 } })).body).toEqual({ ok: true, data: { id: sIds[0] } });
    expect((await fake("album_update", fIds[0], { desc: "고친 설명", thumb: { zoom: 150, x: 20, y: 30 } })).ok).toBe(true);
    expect((await m1.call("album_tag_add", sIds, ["더한태그"])).body).toEqual({ ok: true, data: { changed: 2, skipped: 0 } });
    await fake("album_tag_add", fIds, ["더한태그"]);
    const strip = (r: R) => norm({ ...(r.data as object), id: "x", created_at: "t", updated_at: "t", prev: null, next: null, group_ids: ((r.data as { group_ids?: unknown[] }).group_ids ?? []).length, data: { ...((r.data as { data: { group?: string } }).data ?? {}), group: "g", img: "i" } });
    for (const i of [0, 1]) {
      const gs = (await m1.call("get_post", sIds[i])).body;
      const gf = await fake("get_post", fIds[i]);
      expect(strip(gs)).toEqual(strip(gf));
    }
    // 그림이 아닌 파일(영상) · 남이 올린 사진 · 같은 사진 두 번 · 앨범 글을 가리키는 사진 · 너무 많은 장 — 통째로 거절(사진은 그대로 떠돌아요)
    const video = await looseFile("u-mem1", "video/mp4");
    const mine = await looseFile("u-mem1");
    const other = await looseFile("u-mem2");
    const before = await postCount();
    await sameAnswer(m1, "album_upload", ["b-album", { vis: "member", items: [ITEM(mine), ITEM(video)] }], { ok: false, error: "invalid", fields: ["image"] });
    await sameAnswer(m1, "album_upload", ["b-album", { vis: "member", items: [ITEM(mine), ITEM(other)] }], { ok: false, error: "invalid", fields: ["image"] });
    await sameAnswer(m1, "album_upload", ["b-album", { vis: "member", items: [ITEM(mine), ITEM(mine)] }], { ok: false, error: "invalid", fields: ["image"] });
    await sameAnswer(m1, "album_upload", ["b-album", { vis: "member", items: [{ img: { album_post: "p-album-extra-3" } }] }], { ok: false, error: "invalid", fields: ["image"] });
    await sameAnswer(m1, "album_upload", ["b-album", { vis: "member", items: Array.from({ length: 31 }, () => ITEM(mine)) }], { ok: false, error: "invalid", fields: ["items"] });
    await sameAnswer(m1, "album_upload", ["b-album", { vis: "secret", items: [ITEM(mine)] }], { ok: false, error: "invalid", fields: ["vis"] });
    expect(await postCount()).toBe(before);
    expect((await sql`select state from app.files where id = ${mine}`)[0]!.state).toBe("temp");
    // 앨범이 아닌 게시판 · 넓은 공개 범위
    await sameAnswer(m1, "album_upload", ["b-diary", { vis: "all", items: [ITEM(mine)] }], NOTFOUND);
    await sameAnswer(m1, "album_upload", ["b-album", { vis: "all", items: [ITEM(mine)] }], { ok: false, error: "blocked", reason: "board_narrower" }); // 멤버부터 앨범에 전체 공개
    await sameAnswer(m1, "album_upload", ["b-album", { vis: "password", password: "짧", items: [ITEM(mine)] }], { ok: false, error: "invalid", fields: ["password"] });
  });

  it("투두: 넣기 → 고치기 → 체크 → 체크 풀기 — 목록이 가짜 문과 같아요 · 끝낸 때는 문이 정해요", async () => {
    const m1 = await as("member1");
    const [s, f] = await bothOk(m1, "todo_add", "b-todo", { title: "새 할 일", tags: ["생활", "#생활"] });
    expect((await m1.call("todo_update", idOf(s), { body: bold("내용"), links: ["https://example.com/x", "example.com/x"] })).body.ok).toBe(true);
    expect((await fake("todo_update", idOf(f), { body: bold("내용"), links: ["https://example.com/x", "example.com/x"] })).ok).toBe(true);
    expect((await m1.call("todo_update", idOf(s), { links: ["http://example.com"] })).body).toEqual({ ok: false, error: "invalid", fields: ["links"] });
    expect(await fake("todo_update", idOf(f), { links: ["http://example.com"] })).toEqual({ ok: false, error: "invalid", fields: ["links"] });
    expect((await m1.call("todo_check", [idOf(s)], true)).body).toEqual({ ok: true, data: { count: 1 } });
    await fake("todo_check", [idOf(f)], true);
    const [row] = await sql`select title, tags, vis, data from app.posts where id = ${idOf(s)}`;
    const frow = getDb().posts.find((p) => p.id === idOf(f))!;
    expect(row!.vis).toBe("all");
    expect(norm({ ...(row!.data as object), done_at: "t" })).toEqual(norm({ ...(frow.data as object), done_at: "t" }));
    expect(Math.abs(Date.parse((row!.data as { done_at: string }).done_at) - Date.now())).toBeLessThan(60_000);
    expect([row!.title, row!.tags]).toEqual([frow.title, frow.tags]);
    // 끝낸 때를 끼워 보내도 무시
    await m1.call("todo_update", idOf(s), { done_at: "2000-01-01T00:00:00.000Z", done: false });
    expect((await sql`select data->>'done' as d from app.posts where id = ${idOf(s)}`)[0]!.d).toBe("true");
    expect((await m1.call("todo_check", [idOf(s)], "예")).body).toEqual({ ok: false, error: "invalid", fields: ["ids"] });
  });
});

describe("동시에(B7)", () => {
  it("둘이 동시에 고정하면 한도(MEMO_PIN_MAX)를 넘지 않아요", async () => {
    // 고정 셋(산책 + 둘) → 둘이 동시에 넷째를 걸면 하나만
    await setPinned("p-memo-long", true);
    await setPinned("p-memo-idea", true);
    const m2 = await as("member2");
    const o = await as("owner");
    const [a, b] = await Promise.all([m2.call("memo_update", "p-memo-weekend", { pinned: true }), o.call("memo_update", "p-memo-done", { pinned: true })]);
    expect([a.body.ok, b.body.ok].filter(Boolean).length).toBe(1);
    expect((await sql`select count(*)::int as n from app.posts where board_id = 'b-memo' and pinned and deleted_at is null`)[0]!.n).toBe(MEMO_PIN_MAX);
  });

  it("지우는 중인 타래에 잇기 — 한쪽만(반쯤 붙지 않아요 · R17과 같은 생각)", async () => {
    const o = await as("owner");
    const m1 = await as("member1");
    for (let i = 0; i < 3; i++) {
      await sql`update app.posts set deleted_at = null, deleted_by = null where id = 'p-memo-walk'`;
      const before = await entryCount("p-memo-walk");
      const [t, c] = await Promise.all([o.call("post_trash", ["p-memo-walk"]), m1.call("memo_append", "p-memo-walk", { body: bold(`동시에 ${i}`) })]);
      expect(t.body.ok).toBe(true);
      const after = (await sql`select count(*)::int as n from app.memo_entries where post_id = 'p-memo-walk' and deleted_at is null`)[0]!.n;
      if (c.body.ok) expect(after).toBe(before + 1);
      else {
        expect(c.body).toEqual(NOTFOUND);
        expect(after).toBe(before);
      }
    }
  });

  it("같은 항목을 둘이 동시에 체크 · 체크 풀기 — 둘 다 되고 끝 모습은 하나(반쯤 섞인 모습 없음)", async () => {
    const m1 = await as("member1");
    const m2 = await as("member2");
    const [a, b] = await Promise.all([m1.call("todo_check", ["p-todo-4", "p-todo-5"], true), m2.call("todo_check", ["p-todo-5", "p-todo-4"], false)]);
    expect([a.body.ok, b.body.ok]).toEqual([true, true]);
    const done = (await sql`select data->>'done' as d from app.posts where id in ('p-todo-4', 'p-todo-5')`).map((r) => r.d);
    expect(new Set(done).size).toBe(1);
  });
});

describe("예산(24 문서 5-1) — B7의 버튼", () => {
  it("타래 열기 · 잇기 · 본 곳 적기 · 사진 올리기 · 체크가 예산 안이에요", async () => {
    const m1 = await as("member1");
    const file = await looseFile("u-mem1");
    const m = doorMeter();
    metering = m;
    await m1.call("get_post", "p-memo-walk");
    await m1.call("list_memo_entries", "p-memo-walk");
    const open = { ...m.used };
    m.reset();
    await m1.call("memo_append", "p-memo-walk", { body: bold("잇기") });
    const append = { ...m.used };
    m.reset();
    await m1.call("memo_seen", "p-memo-walk", new Date().toISOString());
    const seen = { ...m.used };
    m.reset();
    expect((await m1.call("album_upload", "b-album", { vis: "member", items: [ITEM(file)] })).body.ok).toBe(true);
    const upload = { ...m.used };
    m.reset();
    await m1.call("todo_check", ["p-todo-4", "p-todo-5"], true);
    const check = { ...m.used };
    metering = null;
    console.log(
      `[예산 B7] 타래 열기: 호출 ${open.calls}번 · DB 물음 ${open.queries}번 · DB에서 ${(open.dbBytes / KB).toFixed(1)}KB` +
        ` / 잇기: 호출 ${append.calls}번 · DB 물음 ${append.queries}번` +
        ` / 본 곳: 호출 ${seen.calls}번 · DB 물음 ${seen.queries}번` +
        ` / 사진 올리기(글 만들기): 호출 ${upload.calls}번 · DB 물음 ${upload.queries}번` +
        ` / 체크 둘: 호출 ${check.calls}번 · DB 물음 ${check.queries}번`,
    );
    expect(overBudget(open, BUDGET.screen, "타래 열기")).toEqual([]);
    for (const [x, n] of [[append, "잇기"], [seen, "본 곳"], [upload, "사진 올리기"], [check, "체크"]] as const) expect(overBudget(x, BUDGET.action, n)).toEqual([]);
  });
});
