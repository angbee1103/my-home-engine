import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BODY_MAX, COMMENT_MAX, GUEST_FLOOD, GUEST_NAME_MAX, TAG_MAX, TITLE_MAX } from "@/lib/config/limits";
import { FAKE_POST_PASSWORD } from "@/lib/data/fake/seed";
import { _resetAllForTests, getDb, mutate } from "@/lib/data/fake/store";
import type { BoardRow } from "@/lib/data/types";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { allKeys } from "@/lib/server/files/keys";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { BUDGET, KB, doorMeter, overBudget } from "../budget/meter";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { CANARY_B1 } from "../seed/people";
import { LOGIN, browserKit, fake, fakeAs, restoreDb, snapshotDb, type Browser, type R, type Snap } from "./browser";
import { connect } from "./helpers";
import { memoryStore, type MemStore } from "./memStore";

/**
 * 정답지 — B6(글 쓰기 ① 포스팅 · 댓글 · 쓰던 글 · 휴지통)의 줄을 **서버 문**(api)과 **가짜 문**(fake)에 해 봐요.
 *
 * - via에 fake가 있는 줄은 같은 일을 가짜 문에도 하고 **답이 같은지** 견줘요(25 문서 2장 2번). 새로 생긴 번호(글 · 댓글)는
 *   두 문이 다르게 지어서, 그런 답은 번호를 빼고 견줘요.
 * - 줄마다 해 보는 일은 아래 PROBES에 줄 번호로 있어요(표를 직접 읽는 inner 줄은 inner.test.ts). B6에서 켠 줄이 여기 없으면 떨어져요.
 * - 이 묶음의 문은 글 · 댓글 · 쓰던 글 · 휴지통을 바꿔요. 시험마다 그 표들을 처음 모습으로 통째로 돌려놔요(같은 DB를 다른 시험 파일이 이어 써요).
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
const blocks = (s: string) => ({ v: 1, blocks: [{ t: "p", c: [{ text: s }] }] });
const POST = (over: Record<string, unknown> = {}) => ({ title: "새 글", vis: "all", tags: ["새"], blocks: blocks("새 본문"), ...over });
const nick = (id: string) => getDb().members.find((m) => m.id === id)!.nickname;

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
/** 글 줄의 칸을 서버 · 가짜 둘 다 같게(시험 준비) */
async function setPost(id: string, patch: { deleted_at?: string | null; deleted_by?: string | null; comments_on?: boolean }) {
  if (patch.comments_on !== undefined) {
    await sql`update app.posts set data = jsonb_set(data, '{comments,on}', ${sql.json(patch.comments_on)}) where id = ${id}`;
    mutate((db) => {
      const p = db.posts.find((x) => x.id === id)!;
      const d = p.data as { comments?: { on?: boolean } };
      p.data = { ...p.data, comments: { ...(d.comments ?? {}), on: patch.comments_on } } as typeof p.data;
    });
  }
  if (patch.deleted_at !== undefined) {
    await sql`update app.posts set deleted_at = ${patch.deleted_at}, deleted_by = ${patch.deleted_by ?? null} where id = ${id}`;
    mutate((db) => {
      Object.assign(db.posts.find((x) => x.id === id)!, { deleted_at: patch.deleted_at, deleted_by: patch.deleted_by ?? null });
    });
  }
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
  const strip = (r: R) => norm({ ...r, data: { ...(r.data as object), id: "x", saved_at: "t" } });
  expect(strip(s)).toEqual(strip(f));
  return [s, f];
}
const idOf = (r: R) => (r.data as { id: string }).id;

/** 휴지통 목록을 견줄 때 — 같은 때 지운 줄의 차례는 두 문이 달라요(가짜 = 넣은 차례 · 서버 = 번호 차례) */
const SEED_IDS = new Set<string>();
const trashSet = (r: R) =>
  r.ok
    ? [...(r.data as { id: string; deleted_at: string }[])]
        // 이 시험에서 새로 지운 줄은 두 문이 지운 때(밀리초) · 새 번호가 달라요 — 분까지 · "새 줄"로 견줘요
        .map((x) => norm({ ...x, id: SEED_IDS.has(x.id) ? x.id : "새 줄", deleted_at: x.deleted_at.slice(0, 16) }))
        .sort((a, b) => text(a).localeCompare(text(b)))
    : r;
async function sameTrash(b: Browser) {
  const [s, f] = await both(b, "trash_list");
  expect(trashSet(s), "휴지통 목록").toEqual(trashSet(f));
  if (s.ok) {
    const at = (s.data as { deleted_at: string }[]).map((x) => x.deleted_at);
    expect(at).toEqual([...at].sort().reverse()); // 최근에 지운 것부터
  }
  return s;
}

/* ── 처음 모습(글 · 댓글 · 쓰던 글 · 휴지통에 닿는 표 전부) ─────── */

const CONTENT = ["boards", "posts", "post_secrets", "post_links", "comments", "memo_entries", "drafts", "files", "log_heads", "log_chunks", "log_speakers"] as const;
type ContentSnap = Record<(typeof CONTENT)[number], unknown[]>;
async function snapshotContent(): Promise<ContentSnap> {
  const out = {} as ContentSnap;
  for (const t of CONTENT) out[t] = ((await sql`select coalesce(jsonb_agg(x), '[]'::jsonb) as j from ${sql(`app.${t}`)} x`)[0]!.j as unknown[]) ?? [];
  return out;
}
async function restoreContent(s: ContentSnap) {
  await sql.begin(async (tx) => {
    await tx`delete from app.post_passes`;
    for (const t of ["log_speakers", "log_chunks", "log_heads", "files", "drafts", "comments", "memo_entries", "post_links", "post_secrets", "posts", "boards"]) await tx`delete from ${tx(`app.${t}`)}`;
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
  for (const t of ["boards", "posts", "comments", "memo_entries"] as const) for (const r of content[t] as { id: string }[]) SEED_IDS.add(r.id);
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
const postCount = async () => (await sql`select count(*)::int as n from app.posts`)[0]!.n as number;
const commentCount = async () => (await sql`select count(*)::int as n from app.comments`)[0]!.n as number;

/** 시험용 떠도는 그림(내가 올린 것) — 서버 DB · 저장소 · 가짜 자료에 같은 번호로 */
async function looseImage(owner: string, id = `f-t-${Math.random().toString(36).slice(2, 8)}`) {
  await sql`insert into app.files (id, owner_id, state, type, bytes, w, h, name, variants) values (${id}, ${owner}, 'temp', 'image/png', 10, 4, 3, 'a.png', '{orig,thumb}')`;
  for (const k of allKeys({ id, state: "temp", type: "image/png", variants: ["orig", "thumb"] })) await store.put(k.bucket, k.key, new Uint8Array([1, 2, 3]), { type: "image/png" });
  mutate((db) => {
    db.files.push({ id, owner_id: owner, state: "temp", post_id: null, draft_id: null, type: "image/png", bytes: 10, w: 4, h: 3, name: "a.png", created_at: new Date().toISOString() });
  });
  return id;
}

/* ── 줄마다 해 보는 일 ─────────────────────────────────────── */

const PROBES: Record<string, () => Promise<void>> = {
  E1: async () => {
    const before = await postCount();
    for (const who of [...GUESTY, "left"] as const) {
      const b = await as(who);
      await sameAnswer(b, "post_create", ["b-diary", POST()], DENY);
      await sameAnswer(b, "draft_save", ["b-diary", null, { title: "쓰던 것" }], DENY);
      await sameAnswer(b, "draft_get", ["b-diary"], DENY);
      await sameAnswer(b, "post_trash", [["p-일기-all"]], DENY);
    }
    expect(await postCount()).toBe(before);
    expect((await sql`select count(*)::int as n from app.drafts`)[0]!.n).toBe(2); // 시험 자료의 멤버 1 쓰던 글뿐
  },
  E2: async () => {
    await setBoard("b-log", { write: "co" });
    const before = await postCount();
    for (const who of ["member1", "member2"] as const) {
      const b = await as(who);
      await sameAnswer(b, "post_create", ["b-log", POST()], DENY); // 쓸 수 있는 사람이 공동 작성자부터
      await sameAnswer(b, "post_create", ["b-studio", POST()], DENY); // 못 보는 게시판
      await sameAnswer(b, "post_create", ["b-old", POST()], NOTFOUND); // 지운 게시판
      await sameAnswer(b, "post_create", ["b-link", POST()], NOTFOUND); // 바깥 링크
      await sameAnswer(b, "post_create", ["b-없는-게시판", POST()], NOTFOUND);
      await sameAnswer(b, "post_create", ["b-album", POST({ vis: "member" })], { ok: false, error: "invalid", fields: ["kind"] }); // 앨범은 그 문으로만
    }
    expect(await postCount()).toBe(before);
  },
  E3: async () => {
    const me = await as("member1");
    const forged = POST({ author_id: "u-owner", created_at: "2000-01-01T00:00:00.000Z", id: "p-내-번호", board_id: "b-log" });
    const [s, f] = await bothOk(me, "post_create", "b-diary", forged);
    const [row] = await sql`select id, board_id, author_id, created_at from app.posts where id = ${idOf(s)}`;
    expect(row!.id).not.toBe("p-내-번호");
    expect(row!.board_id).toBe("b-diary");
    expect(row!.author_id).toBe("u-mem1");
    expect(Date.now() - (row!.created_at as Date).getTime()).toBeLessThan(60_000);
    const fp = getDb().posts.find((p) => p.id === idOf(f))!;
    expect([fp.author_id, fp.board_id]).toEqual(["u-mem1", "b-diary"]);
    // 고칠 때 게시판을 바꿔 보내도 글은 제자리
    await me.call("post_update", "p-일기-all", { ...POST({ title: "고친 제목" }), board_id: "b-log", author_id: "u-owner" });
    await fake("post_update", "p-일기-all", { ...POST({ title: "고친 제목" }), board_id: "b-log", author_id: "u-owner" });
    expect((await sql`select board_id, author_id, title from app.posts where id = 'p-일기-all'`)[0]).toEqual({ board_id: "b-diary", author_id: "u-mem1", title: "고친 제목" });
    expect(getDb().posts.find((p) => p.id === "p-일기-all")!.board_id).toBe("b-diary");
  },
  E4: async () => {
    await setBoard("b-log", { view: "member" });
    const narrower = { ok: false, error: "blocked", reason: "board_narrower" };
    for (const who of ["member1", "co", "owner"] as const) {
      const b = await as(who, "all");
      await sameAnswer(b, "post_create", ["b-log", POST({ vis: "all" })], narrower);
      await bothOk(b, "post_create", "b-log", POST({ vis: "member" }));
    }
    await setBoard("b-log", { view: "co" });
    const co = await as("co", "all");
    await sameAnswer(co, "post_create", ["b-log", POST({ vis: "member" })], narrower);
    // 게시판을 나중에 좁혀도 제목 · 본문 고치기는 됨(공개 범위를 안 바꾸면) · 넓히는 것만 막힘
    await setBoard("b-diary", { view: "member" });
    const me = await as("member1");
    await bothOk(me, "post_update", "p-일기-all", POST({ title: "좁힌 뒤 고침", vis: "all" }));
    await sameAnswer(me, "post_update", ["p-일기-member", POST({ vis: "all" })], narrower);
  },
  E5: async () => {
    for (const who of ["member2", "co", "owner"] as const) {
      const b = await as(who, "all");
      await sameAnswer(b, "post_update", ["p-일기-all", POST({ title: "남이 고침" })], DENY);
    }
    // 비밀번호를 풀었어도 남의 글은 못 고쳐요
    const m2 = await as("member2");
    expect((await m2.call("post_unlock", "p-일기-pw", FAKE_POST_PASSWORD)).body.ok).toBe(true);
    const [s] = await both(m2, "post_update", "p-일기-pw", POST({ title: "푼 뒤 고침", vis: "password" }));
    expect(s).toEqual(DENY);
    expect((await sql`select title from app.posts where id = 'p-일기-all'`)[0]!.title).toBe(getDb().posts.find((p) => p.id === "p-일기-all")!.title);
  },
  E6: async () => {
    const m2 = await as("member2");
    await sameAnswer(m2, "post_trash", [["p-일기-all"]], DENY);
    const co = await as("co", "all");
    const ownerPost = getDb().posts.find((p) => p.author_id === "u-owner" && p.board_id === "b-diary" && !p.deleted_at && p.vis === "all")!.id;
    await sameAnswer(co, "post_trash", [[ownerPost]], DENY);
    await sameAnswer(co, "post_trash", [["p-일기-private"]], NOTFOUND);
    // 공동 작성자 · 주인이 남의 글을 지우면 관리 기록 한 줄(지운 수만)
    const other = getDb().posts.find((p) => p.author_id === "u-mem2" && p.board_id === "b-diary" && !p.deleted_at && p.vis === "all")!.id;
    await sameAnswer(co, "post_trash", [[other]], { ok: true, data: { count: 1 } });
    const o = await as("owner");
    await sameAnswer(o, "post_trash", [["p-일기-all", ownerPost]], { ok: true, data: { count: 2 } });
    await auditSame(["post.remove", "post.remove"]);
    expect((await sql`select meta from app.audit_log where id > ${auditBefore} order by id`).map((r) => r.meta)).toEqual([{ count: 1 }, { count: 1 }]);
  },
  E7: async () => {
    const theirs = getDb().posts.find((p) => p.author_id === "u-mem2" && p.board_id === "b-diary" && !p.deleted_at && p.vis === "all")!.id;
    const ownerPost = getDb().posts.find((p) => p.author_id === "u-owner" && p.board_id === "b-diary" && !p.deleted_at && p.vis === "all")!.id;
    const me = await as("member1");
    await sameAnswer(me, "post_trash", [["p-일기-all", theirs]], DENY);
    const co = await as("co", "all");
    await sameAnswer(co, "post_trash", [[theirs, ownerPost]], DENY);
    expect((await sql`select count(*)::int as n from app.posts where id = any(${["p-일기-all", theirs, ownerPost]}) and deleted_at is not null`)[0]!.n).toBe(0);
    expect(getDb().posts.filter((p) => [theirs, ownerPost, "p-일기-all"].includes(p.id) && p.deleted_at).length).toBe(0);
  },
  E8: async () => {
    for (const who of ["owner", "co", "member2"] as const) {
      const b = await as(who, "all");
      const r = await sameAnswer(b, "draft_get", ["b-diary"], { ok: true, data: null });
      expect(text(r)).not.toContain(CANARY_B1.draft);
      // 남의 글의 고치던 내용 자리는 거절(쓴 사람만 — post.edit)
      const e = await sameAnswer(b, "draft_get", ["b-diary", "p-일기-all"], DENY);
      expect(text(e)).not.toContain(CANARY_B1.draft);
    }
    // 본인은 받아요(서버 — 가짜 자료에는 이 쓰던 글이 없어요)
    const me = await as("member1");
    expect(text((await me.call("draft_get", "b-diary")).body)).toContain(CANARY_B1.draft);
  },
  "E8-c": async () => {
    for (const who of GUESTY) {
      const b = await as(who);
      await sameAnswer(b, "draft_discard", ["b-diary"], DENY);
    }
    const m2 = await as("member2");
    await sameAnswer(m2, "draft_discard", ["b-diary"], { ok: true, data: { done: true } });
    await sameAnswer(m2, "draft_discard", ["b-diary", "p-일기-all"], DENY);
    expect((await sql`select count(*)::int as n from app.drafts where owner_id = 'u-mem1'`)[0]!.n).toBe(2);
  },
  E9: async () => {
    const me = await as("member1");
    const before = (await sql`select title, data, updated_at from app.posts where id = 'p-일기-all'`)[0];
    await bothOk(me, "draft_save", "b-diary", "p-일기-all", { title: "고치던 제목", body: "고치던 본문", blocks: blocks("고치던 본문"), tags: ["고침"], vis: "all" });
    expect((await sql`select title, data, updated_at from app.posts where id = 'p-일기-all'`)[0]).toEqual(before);
    const g = await as("guest");
    const post = await sameAnswer(g, "get_post", ["p-일기-all"]);
    expect(text(post)).not.toContain("고치던");
    // 다른 기기(다른 브라우저 · 다른 곳)에서 이어 쓰기
    const other = new Browser();
    await other.signIn("member1");
    const got = (await other.call("draft_get", "b-diary", "p-일기-all")).body;
    expect((got.data as { data: { title: string } }).data.title).toBe("고치던 제목");
  },
  F1: async () => {
    await setPost("p-diary-extra-2", { comments_on: false });
    const before = await commentCount();
    for (const who of ["guest", "member1", "owner"] as const) {
      const b = await as(who);
      const name = who === "guest" ? { guest_name: "지나가는 이" } : {};
      await sameAnswer(b, "comment_create", ["p-기록-all", { body: "끈 게시판", ...name }], DENY);
      await sameAnswer(b, "comment_create", ["p-diary-extra-2", { body: "끈 글", ...name }], DENY);
      await sameAnswer(b, "comment_create", ["p-사진-all", { body: "앨범 글", ...name }]);
      await sameAnswer(b, "list_comments", ["p-기록-all"], { ok: true, data: [] });
    }
    expect(await commentCount()).toBe(before);
  },
  F2: async () => {
    for (const who of [...GUESTY, "member2", "co"] as const) {
      const b = await as(who, "all");
      for (const id of ["p-일기-member", "p-일기-pw", "p-일기-private"]) {
        const canRead = (id === "p-일기-member" && (who === "member2" || who === "co"));
        const r = await sameAnswer(b, "list_comments", [id]);
        if (!canRead) {
          expect(r, `${who} ${id}`).toEqual(NOTFOUND);
          await sameAnswer(b, "comment_create", [id, { body: "몰래", guest_name: "몰래" }]);
        }
      }
      const list = await sameAnswer(b, "list_posts", ["b-diary", {}]);
      const rows = (list.data as { rows: { id: string; comment_count?: number | null; lock?: string }[] }).rows;
      for (const row of rows) if (row.lock) expect(row.comment_count ?? 0, `${who} 잠금 줄의 댓글 수`).toBe(0);
    }
    expect((await sql`select count(*)::int as n from app.comments where body = '몰래'`)[0]!.n).toBe(0);
  },
  F3: async () => {
    const g = await as("guest");
    const member = nick("u-mem1");
    const taken = { ok: false, error: "invalid", fields: ["guest_name_taken"] };
    await sameAnswer(g, "comment_create", ["p-일기-all", { body: "안녕", guest_name: member }], taken);
    await sameAnswer(g, "comment_create", ["p-일기-all", { body: "안녕", guest_name: ` ${member}​ ` }], taken);
    // 도배: GUEST_FLOOD.max번까지는 되고 그다음은 막힘
    for (let i = 0; i < GUEST_FLOOD.max; i++) await bothOk(g, "comment_create", "p-일기-all", { body: `손님 댓글 ${i}`, guest_name: "나그네" });
    await sameAnswer(g, "comment_create", ["p-일기-all", { body: "또", guest_name: "나그네" }], { ok: false, error: "blocked", reason: "flood" });
    expect((await sql`select count(*)::int as n from app.comments where guest_name = '나그네' and body like '손님 댓글%'`)[0]!.n).toBe(GUEST_FLOOD.max);
    // 서버는 접속한 곳으로 세요 — 다른 곳의 손님은 그대로 써요(서버라서 달라진 것)
    const other = new Browser();
    expect((await other.call("comment_create", "p-일기-all", { body: "다른 곳", guest_name: "다른 손님" })).body.ok).toBe(true);
    // 승인 대기 · 세계 전용 멤버도 손님처럼 이름 칸(닮은 이름 막힘)
    const p = await as("pending");
    await sameAnswer(p, "comment_create", ["p-일기-all", { body: "안녕", guest_name: member }], taken);
  },
  F4: async () => {
    for (const who of GUESTY) {
      const b = await as(who);
      await sameAnswer(b, "comment_update", ["c-2", { body: "손님이 고침" }], DENY);
      await sameAnswer(b, "comment_update", ["c-1", { body: "손님이 고침" }], DENY);
      await sameAnswer(b, "comment_delete", ["c-2"], DENY);
      await sameAnswer(b, "comment_delete", ["c-1"], DENY);
      await sameAnswer(b, "comment_create", ["p-일기-all", { body: "사진", guest_name: "나그네", photo: { file: "f-아무거나" } }], DENY);
    }
    expect((await sql`select body, deleted_at from app.comments where id = 'c-2'`)[0]).toEqual({ body: "지나가다 들렀어요", deleted_at: null });
  },
  F5: async () => {
    for (const who of ["member2", "co", "owner"] as const) {
      const b = await as(who, "all");
      await sameAnswer(b, "comment_update", ["c-4", { body: "남이 고침" }], DENY);
    }
    expect((await sql`select body from app.comments where id = 'c-4'`)[0]!.body).toBe("좋아요");
  },
  F6: async () => {
    const me = await as("member1");
    await sameAnswer(me, "comment_delete", ["c-1"], DENY); // 내 글에 달린 남의 댓글
    const co = await as("co", "all");
    await sameAnswer(co, "comment_delete", ["c-3"], DENY); // 주인의 댓글
    expect((await sql`select count(*)::int as n from app.comments where id in ('c-1', 'c-3') and deleted_at is not null`)[0]!.n).toBe(0);
    // 주인이 남의 댓글을 지우면 답글도 같이 · 관리 기록 한 줄
    const o = await as("owner");
    await sameAnswer(o, "comment_delete", ["c-1"], { ok: true, data: { count: 2 } });
    await sameAnswer(co, "comment_delete", ["c-2"], { ok: true, data: { count: 1 } }); // 손님 댓글은 주인 · 공동 작성자
    await auditSame(["comment.remove", "comment.remove"]);
    await sameAnswer(o, "list_comments", ["p-일기-all"]);
  },
  F7: async () => {
    const me = await as("member1");
    const [s, f] = await bothOk(me, "comment_create", "p-일기-all", { body: "답글의 답글", parent_id: "c-4" });
    expect((await sql`select parent_id from app.comments where id = ${idOf(s)}`)[0]!.parent_id).toBe("c-1");
    expect(getDb().comments.find((c) => c.id === idOf(f))!.parent_id).toBe("c-1");
    await sameAnswer(me, "comment_create", ["p-일기-all", { body: "다른 글의 댓글에", parent_id: "c-5" }], { ok: false, error: "invalid", fields: ["parent_id"] });
    const o = await as("owner");
    await o.call("comment_delete", "c-3");
    await fake("comment_delete", "c-3");
    fakeAs("member1");
    await sameAnswer(me, "comment_create", ["p-일기-all", { body: "지운 댓글에", parent_id: "c-3" }], { ok: false, error: "invalid", fields: ["parent_id"] });
    // 목록은 댓글 아래 답글이 차례대로(새 번호는 빼고 견줌)
    const [ls, lf] = await both(me, "list_comments", "p-일기-all");
    const shape = (r: R) => (r.data as { parent_id: string | null; body: string }[]).map((c) => [c.parent_id, c.body]);
    expect(shape(ls)).toEqual(shape(lf));
  },
  J1: async () => {
    const m2 = await as("member2");
    const list = await sameTrash(m2);
    expect((list.data as { deleted_by: string }[]).every((x) => x.deleted_by === "u-mem2")).toBe(true);
    await sameAnswer(m2, "trash_restore", [["b-old"]], NOTFOUND);
    await sameAnswer(m2, "trash_purge", [["b-old"]], NOTFOUND);
    const other = getDb().comments.find((c) => c.deleted_at && c.deleted_by !== "u-mem2")?.id ?? "b-old";
    await sameAnswer(m2, "trash_restore", [[other]], NOTFOUND);
    expect((await sql`select deleted_at is not null as d from app.boards where id = 'b-old'`)[0]!.d).toBe(true);
    // 내가 지운 것은 되살려요
    await sameAnswer(m2, "trash_restore", [["p-일기-trashed"]], { ok: true, data: { count: 1 } });
  },
  J2: async () => {
    const me = await as("member1");
    await sameAnswer(me, "post_trash", [["p-일기-private"]], { ok: true, data: { count: 1 } });
    const co = await as("co", "all");
    const list = await sameTrash(co);
    expect((list.data as { id: string }[]).map((x) => x.id)).not.toContain("p-일기-private");
    expect(text(list)).not.toMatch(/비공개 글/);
    await sameAnswer(co, "trash_purge", [["p-일기-private"]], NOTFOUND);
    await sameAnswer(co, "trash_restore", [["p-일기-private"]], NOTFOUND);
    await sameAnswer(co, "trash_empty", []);
    expect((await sql`select deleted_at is not null as d from app.posts where id = 'p-일기-private'`)[0]!.d).toBe(true);
    // 게시판 줄의 글 수에도 안 셈 — 지운 게시판 안의 비공개 글
    await sql`update app.posts set board_id = 'b-old' where id = 'p-일기-member'`;
    mutate((db) => {
      db.posts.find((p) => p.id === "p-일기-member")!.board_id = "b-old";
    });
    await sameTrash(await as("owner"));
  },
  J3: async () => {
    const withPhoto = getDb().files.find((f) => f.state === "post" && getDb().posts.find((p) => p.id === f.post_id && p.board_id === "b-diary" && p.vis === "all" && !p.deleted_at))!;
    const owner = await as("owner");
    await sameAnswer(owner, "post_trash", [[withPhoto.post_id, "p-일기-all"]], { ok: true, data: { count: 2 } });
    for (const who of ["guest", "member1", "co", "owner"] as const) {
      const b = await as(who, "all");
      await sameAnswer(b, "get_post", ["p-일기-all"], NOTFOUND);
      await sameAnswer(b, "list_comments", ["p-일기-all"], NOTFOUND);
      await sameAnswer(b, "file_url", [{ file: withPhoto.id }], NOTFOUND);
      await sameAnswer(b, "file_original", [{ file: withPhoto.id }], NOTFOUND);
    }
  },
  J4: async () => {
    await setPost("p-old-1", { deleted_at: "2026-11-20T00:00:00.000Z", deleted_by: "u-mem1" });
    const inTrash = { ok: false, error: "blocked", reason: "board_in_trash" };
    for (const who of ["owner", "co"] as const) {
      const b = await as(who, "all");
      await sameAnswer(b, "trash_restore", [["p-old-1"]], inTrash);
    }
    // 게시판을 되살리면 메뉴 맨 아래로 · 같은 이름이 있으면 뒤에 2
    const o = await as("owner");
    await bothOk(o, "board_create", { name: "옛 게시판", kind: "posting" });
    await sameAnswer(o, "trash_restore", [["b-old"]], { ok: true, data: { count: 1 } });
    const [ms, mf] = await both(o, "list_boards");
    const names = (r: R) => (r.data as { name: string }[]).map((x) => x.name);
    expect(names(ms)).toEqual(names(mf));
    expect((ms.data as { id: string; name: string }[]).at(-1)).toMatchObject({ id: "b-old", name: "옛 게시판 2" });
    await sameAnswer(o, "trash_restore", [["p-old-1"]], { ok: true, data: { count: 1 } });
    await auditSame(["board.create", "board.restore"]);
  },
  J6: async () => {
    const co = await as("co", "all");
    await sameAnswer(co, "trash_purge", [["b-old"]], DENY);
    const emptied = await sameAnswer(co, "trash_empty", []);
    expect((emptied.data as { kept_boards: number }).kept_boards).toBeGreaterThan(0);
    expect((await sql`select count(*)::int as n from app.boards where id = 'b-old'`)[0]!.n).toBe(1);
    expect((await sql`select count(*)::int as n from app.posts where deleted_at is not null`)[0]!.n).toBe(0);
    const o = await as("owner");
    await sameAnswer(o, "trash_empty", [], { ok: true, data: { count: 1, kept_boards: 0 } });
    expect((await sql`select count(*)::int as n from app.boards where id = 'b-old'`)[0]!.n).toBe(0);
    expect((await sql`select count(*)::int as n from app.posts where board_id = 'b-old'`)[0]!.n).toBe(0);
    await auditSame(["trash.empty", "trash.empty"]);
  },
  "I3-trash": async () => {
    const co = await as("co", "except:trash");
    const list = await sameTrash(co);
    expect((list.data as unknown[]).length).toBe(0); // 공동 작성자가 지운 것이 없어요
    await sameAnswer(co, "trash_restore", [["b-old"]], NOTFOUND);
    await sameAnswer(co, "trash_purge", [["p-일기-trashed"]], NOTFOUND);
    await sameAnswer(co, "trash_empty", [], DENY);
    // 내가 지운 것은 됨
    const mine = getDb().posts.find((p) => p.author_id === "u-co" && !p.deleted_at && p.board_id === "b-diary")!.id;
    await sameAnswer(co, "post_trash", [[mine]], { ok: true, data: { count: 1 } });
    await sameAnswer(co, "trash_restore", [[mine]], { ok: true, data: { count: 1 } });
  },
  "I3-x-empty": async () => {
    const before = (await sql`select count(*)::int as n from app.posts where deleted_at is not null`)[0]!.n;
    for (const spec of ["only:trash", "only:backup"] as const) {
      const co = await as("co", spec);
      await sameAnswer(co, "trash_empty", [], DENY);
    }
    expect((await sql`select count(*)::int as n from app.posts where deleted_at is not null`)[0]!.n).toBe(before);
  },
  L5: async () => {
    const me = await as("member1");
    // 서식 글의 모르는 조각은 글자만 남겨요
    const odd = { v: 1, blocks: [{ t: "table", rows: [[{ text: "표 안 글자" }]] }, { t: "p", c: [{ text: "<script>alert(1)</script>" }] }] };
    const [s] = await bothOk(me, "post_create", "b-diary", POST({ blocks: odd }));
    const stored = text((await sql`select data from app.posts where id = ${idOf(s)}`)[0]!.data);
    expect(stored).not.toContain('"table"');
    await sameAnswer(me, "post_create", ["b-diary", POST({ posting: { settings: { bg: { mode: "color", color: "red" } } } })], { ok: false, error: "invalid", fields: ["bg"] });
    await sameAnswer(me, "post_create", ["b-diary", POST({ posting: { settings: { bgm: { url: "https://example.com/a.mp3" } } } })], { ok: false, error: "invalid", fields: ["bgm"] });
    // 남의 사진 · 남의 글 사진을 끼워 넣기 — 거절
    const theirs = getDb().files.find((f) => f.state === "post" && f.owner_id !== "u-mem1")!.id;
    await sameAnswer(me, "post_create", ["b-diary", POST({ blocks: { v: 1, blocks: [{ t: "img", img: { file: theirs } }] } })], { ok: false, error: "invalid", fields: ["image"] });
    const loose = await looseImage("u-mem2");
    await sameAnswer(me, "post_create", ["b-diary", POST({ posting: { cover: { img: { file: loose }, pc: { zoom: 100, x: 50, y: 50 }, mob: { zoom: 100, x: 50, y: 50 } } } })], { ok: false, error: "invalid", fields: ["image"] });
    // 영상 줄에 그림 파일 — 거절
    const mine = await looseImage("u-mem1");
    await sameAnswer(me, "post_create", ["b-diary", POST({ blocks: { v: 1, blocks: [{ t: "video", file: mine }] } })], { ok: false, error: "invalid", fields: ["video"] });
    // 쓰던 글 · 댓글도 같은 규칙
    await sameAnswer(me, "draft_save", ["b-diary", null, { title: "x", blocks: { v: 1, blocks: [{ t: "img", img: { file: theirs } }] } }], { ok: false, error: "invalid", fields: ["image"] });
    await sameAnswer(me, "comment_create", ["p-일기-all", { body: "사진", photo: { file: loose } }], { ok: false, error: "invalid", fields: ["image"] });
  },
  L7: async () => {
    const g = await as("guest");
    const long = (n: number) => "가".repeat(n + 1);
    await sameAnswer(g, "comment_create", ["p-일기-all", { body: long(COMMENT_MAX), guest_name: "나그네" }], { ok: false, error: "invalid", fields: ["body"], long: ["body"] });
    await sameAnswer(g, "comment_create", ["p-일기-all", { body: "   ", guest_name: "나그네" }], { ok: false, error: "invalid", fields: ["body"] });
    await sameAnswer(g, "comment_create", ["p-일기-all", { body: "안녕", guest_name: long(GUEST_NAME_MAX) }], { ok: false, error: "invalid", fields: ["guest_name"], long: ["guest_name"] });
    await sameAnswer(g, "comment_create", ["p-일기-all", { body: "안녕", guest_name: " " }], { ok: false, error: "invalid", fields: ["guest_name"] });
    const me = await as("member1");
    await sameAnswer(me, "post_create", ["b-diary", POST({ title: long(TITLE_MAX) })], { ok: false, error: "invalid", fields: ["title"], long: ["title"] });
    await sameAnswer(me, "post_create", ["b-diary", POST({ title: "  " })], { ok: false, error: "invalid", fields: ["title"] });
    await sameAnswer(me, "post_create", ["b-diary", POST({ tags: Array.from({ length: TAG_MAX.perPost + 1 }, (_, i) => `t${i}`) })], { ok: false, error: "invalid", fields: ["tags"], long: ["tags"] });
    await sameAnswer(me, "post_create", ["b-diary", POST({ title: long(TITLE_MAX), tags: [long(TAG_MAX.length)] })], { ok: false, error: "invalid", fields: ["title", "tags"], long: ["title", "tags"] });
    await sameAnswer(me, "post_create", ["b-diary", POST({ blocks: blocks(long(BODY_MAX)) })], { ok: false, error: "invalid", fields: ["body"], long: ["body"] });
    await sameAnswer(me, "post_create", ["b-diary", POST({ vis: "password", password: "123" })], { ok: false, error: "invalid", fields: ["password"] });
    await sameAnswer(me, "comment_update", ["c-4", { body: long(COMMENT_MAX) }], { ok: false, error: "invalid", fields: ["body"], long: ["body"] });
    await sameAnswer(me, "draft_save", ["b-diary", null, { title: long(TITLE_MAX) }], { ok: false, error: "invalid", fields: ["title"], long: ["title"] });
  },
  R17: async () => {
    const o = await as("owner");
    const me = await as("member1");
    // 같은 순간: 주인이 글을 지우고 · 멤버가 댓글을 씀 — 댓글이 됐으면 줄이 있고, 지운 뒤에 닿았으면 없음
    for (let i = 0; i < 4; i++) {
      await sql`update app.posts set deleted_at = null, deleted_by = null where id = 'p-일기-all'`;
      const [t, c] = await Promise.all([o.call("post_trash", ["p-일기-all"]), me.call("comment_create", "p-일기-all", { body: `동시에 ${i}` })]);
      expect(t.body.ok).toBe(true);
      const rows = (await sql`select count(*)::int as n from app.comments where body = ${`동시에 ${i}`}`)[0]!.n;
      if (c.body.ok) expect(rows).toBe(1);
      else {
        expect(c.body).toEqual(NOTFOUND);
        expect(rows).toBe(0);
      }
    }
    // 지운 뒤의 요청은 없음
    expect((await me.call("comment_create", "p-일기-all", { body: "늦은 댓글" })).body).toEqual(NOTFOUND);
    expect((await me.call("post_update", "p-일기-all", POST())).body).toEqual(NOTFOUND);
    expect((await me.call("draft_save", "b-diary", "p-일기-all", { title: "늦은 고침" })).body).toEqual(NOTFOUND);
    // 게시판을 지우는 순간
    await o.call("board_delete", "b-diary");
    expect((await me.call("post_create", "b-diary", POST())).body).toEqual(NOTFOUND);
    expect((await me.call("comment_create", "p-diary-extra-3", { body: "게시판 지운 뒤" })).body).toEqual(NOTFOUND);
  },
  R18: async () => {
    const o = await as("owner");
    const live = (await sql`select count(*)::int as n from app.posts where deleted_at is null`)[0]!.n;
    expect((await o.call("post_trash", ["p-일기-all", "p-diary-extra-1", "p-없는-글"])).body).toEqual(NOTFOUND);
    expect((await sql`select count(*)::int as n from app.posts where deleted_at is null`)[0]!.n).toBe(live);
    const trashed = (await sql`select count(*)::int as n from app.posts where deleted_at is not null`)[0]!.n;
    expect((await o.call("trash_purge", ["p-일기-trashed", "p-없는-글"])).body).toEqual(NOTFOUND);
    expect((await o.call("trash_restore", ["p-일기-trashed", "p-일기-all"])).body).toEqual(NOTFOUND); // 살아 있는 글은 휴지통에 없어요
    expect((await sql`select count(*)::int as n from app.posts where deleted_at is not null`)[0]!.n).toBe(trashed);
    // 둘이 겹쳐서 하나가 도중에 사라짐: 한쪽은 통째로 되고 다른 쪽은 통째로 안 됨
    const [a, b] = await Promise.all([o.call("trash_purge", ["p-기록-trashed", "p-일기-trashed"]), o.call("trash_purge", ["p-일기-trashed"])]);
    const oks = [a.body.ok, b.body.ok];
    expect(oks).toContain(true);
    if (!a.body.ok) expect((await sql`select count(*)::int as n from app.posts where id = 'p-기록-trashed'`)[0]!.n).toBe(1);
  },
  R21: async () => {
    const o = await as("owner");
    const co = await as("co", "all");
    for (let i = 0; i < 3; i++) {
      const id = `p-r21-${i}`;
      await sql`
        insert into app.posts (id, board_id, kind, author_id, title, vis, data, deleted_at, deleted_by)
        values (${id}, 'b-diary', 'posting', 'u-mem2', '겹침', 'all', '{}'::jsonb, now(), 'u-mem2')`;
      await sql`insert into app.comments (id, post_id, author_id, body) values (${`c-r21-${i}`}, ${id}, 'u-mem1', '겹침 댓글')`;
      const [r, p] = await Promise.all([o.call("trash_restore", [id]), co.call("trash_purge", [id])]);
      expect([r.body.ok, p.body.ok].filter(Boolean).length, `${i}번째`).toBe(1);
      const [row] = await sql`select deleted_at from app.posts where id = ${id}`;
      const comments = (await sql`select count(*)::int as n from app.comments where post_id = ${id}`)[0]!.n;
      if (r.body.ok) {
        expect(row!.deleted_at).toBeNull(); // 되살아났고
        expect(comments).toBe(1);
        expect(p.body).toEqual(NOTFOUND); // 늦은 영구 삭제는 없음(휴지통에 없어요)
      } else {
        expect(row).toBeUndefined(); // 통째로 지워짐
        expect(comments).toBe(0);
        expect(r.body).toEqual(NOTFOUND);
      }
    }
  },
};

describe("정답지 — B6 줄(서버 문 · 가짜 문)", () => {
  const lines = SHEET.filter((l) => l.since === "B6" && !l.via.includes("inner"));

  it("B6에서 켠 줄마다 해 보는 일이 있고, 해 보는 일마다 정답지 줄이 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(lines.map((l) => l.id).sort());
  });

  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!());
});

describe("되는 쪽(B6) — 서버 문과 가짜 문이 같은 답", () => {
  it("멤버: 쓰던 글 저장 → 다른 기기에서 받기 → 올리기(쓰던 글 지워짐) → 글 보기 · 목록이 가짜 문과 같아요", async () => {
    const me = await as("member1");
    const input = { title: "쓰는 중", vis: "member", tags: ["가을"], body: "본문", blocks: blocks("쓰는 중인 본문"), posting: { settings: { frame: false, comments: { on: true, photos: false } }, related: ["p-diary-extra-1", "p-일기-member"] } };
    await bothOk(me, "draft_save", "b-diary", null, input);
    const [ds, df] = await both(me, "draft_get", "b-diary");
    expect(norm({ ...(ds.data as object), saved_at: "t" })).toEqual(norm({ ...(df.data as object), saved_at: "t" }));
    const [s, f] = await bothOk(me, "post_create", "b-diary", { ...input, title: "올린 글", posting: input.posting });
    await sameAnswer(me, "draft_get", ["b-diary"], { ok: true, data: null });
    const strip = (r: R) => norm({ ...r, data: { ...(r.data as object), id: "x", created_at: "t", updated_at: "t", prev: null, next: null } });
    const [gs, gf] = [(await me.call("get_post", idOf(s))).body, await fake("get_post", idOf(f))];
    expect(strip(gs)).toEqual(strip(gf));
    // 손님은 멤버 공개 글을 못 읽어요 · 연관 포스트도 읽을 수 있는 것만
    const g = await as("guest");
    expect((await g.call("get_post", idOf(s))).body).toEqual(DENY);
  });

  it("비밀번호 글: 올림 → 손님이 풂 → 쓴 사람이 비밀번호를 바꾸면 다시 물음(판 번호 · X1-13) · 비밀번호는 지문으로만", async () => {
    const me = await as("member1");
    const s = (await me.call("post_create", "b-diary", POST({ vis: "password", password: "abcdef" }))).body;
    expect(s.ok).toBe(true);
    const id = idOf(s);
    const [sec] = await sql`select pw_hash, rev from app.post_secrets where post_id = ${id}`;
    expect(sec!.pw_hash).not.toContain("abcdef");
    expect(sec!.rev).toBe(1);
    const g = new Browser();
    expect((await g.call("post_unlock", id, "abcdef")).body.ok).toBe(true);
    expect((await g.call("get_post", id)).body.ok).toBe(true);
    // 제목만 고치면(비밀번호 칸을 비움) 그대로 열림
    expect((await me.call("post_update", id, POST({ title: "제목만", vis: "password", password: "" }))).body.ok).toBe(true);
    expect((await g.call("get_post", id)).body.ok).toBe(true);
    // 비밀번호를 바꾸면 그 순간 다시 물음
    expect((await me.call("post_update", id, POST({ vis: "password", password: "ghijkl" }))).body.ok).toBe(true);
    expect((await sql`select rev from app.post_secrets where post_id = ${id}`)[0]!.rev).toBe(2);
    expect((await g.call("get_post", id)).body).toMatchObject({ ok: false, error: "locked" });
    // 전체 공개로 바꿨다 다시 비밀번호로 — 새 비밀번호를 꼭 써야 해요(옛 비밀번호가 되살아나지 않게)
    expect((await me.call("post_update", id, POST({ vis: "all" }))).body.ok).toBe(true);
    expect((await me.call("post_update", id, POST({ vis: "password", password: "" }))).body).toEqual({ ok: false, error: "invalid", fields: ["password"] });
  });

  it("사진: 쓰던 글에 넣으면 그 쓰던 글의 것 → 빼면 다시 떠도는 사진 → 올리면 글의 것 · 버리면 줄과 저장소 파일이 같이 지워져요", async () => {
    const me = await as("member1");
    const a = await looseImage("u-mem1");
    const b = await looseImage("u-mem1");
    const img = (id: string) => ({ t: "img", img: { file: id } });
    await bothOk(me, "draft_save", "b-diary", null, { title: "사진", blocks: { v: 1, blocks: [img(a), img(b)] } });
    expect((await sql`select id, state from app.files where id in (${a}, ${b}) order by id`).map((r) => r.state)).toEqual(["draft", "draft"]);
    await bothOk(me, "draft_save", "b-diary", null, { title: "사진", blocks: { v: 1, blocks: [img(a)] } });
    expect((await sql`select state from app.files where id = ${b}`)[0]!.state).toBe("temp");
    // 버리기 → 그 쓰던 글에만 든 사진(a)은 줄 · 저장소 파일이 같이 지워짐
    const keysA = allKeys({ id: a, state: "draft", type: "image/png", variants: ["orig", "thumb"] });
    expect(keysA.every((k) => store.objects.has(`${k.bucket}/${k.key}`))).toBe(true);
    await sameAnswer(me, "draft_discard", ["b-diary"], { ok: true, data: { done: true } });
    expect((await sql`select count(*)::int as n from app.files where id = ${a}`)[0]!.n).toBe(0);
    expect(keysA.some((k) => store.objects.has(`${k.bucket}/${k.key}`))).toBe(false);
    // 남은 떠도는 사진(b)으로 글 올리기 → 글의 것 · 손님이 그 사진을 받음
    const [s] = await bothOk(me, "post_create", "b-diary", POST({ blocks: { v: 1, blocks: [img(b)] } }));
    expect((await sql`select state, post_id from app.files where id = ${b}`)[0]).toEqual({ state: "post", post_id: idOf(s) });
    const g = new Browser();
    expect((await g.call("file_url", { file: b })).body.ok).toBe(true);
    // 영구 삭제 → 사진 줄 · 저장소 파일도
    await me.call("post_trash", [idOf(s)]);
    const o = await as("owner");
    expect((await o.call("trash_purge", [idOf(s)])).body).toEqual({ ok: true, data: { count: 1 } });
    expect((await sql`select count(*)::int as n from app.files where id = ${b}`)[0]!.n).toBe(0);
    expect(allKeys({ id: b, state: "post", type: "image/png", variants: ["orig", "thumb"] }).some((k) => store.objects.has(`${k.bucket}/${k.key}`))).toBe(false);
  });

  it("나란히 놓은 사진 · 사진 크기: 그대로 저장되고 · 붙이기 규칙도 한 장씩 다 봐요(남의 사진은 막힘 · 비공개 글이면 손님은 못 받음)", async () => {
    const me = await as("member1");
    const [a, b, c] = [await looseImage("u-mem1"), await looseImage("u-mem1"), await looseImage("u-mem1")];
    const blocks = [
      { t: "row", imgs: [{ file: a }, { file: b }], w: 80 },
      { t: "img", img: { file: c }, w: 40 },
    ];
    const [s] = await bothOk(me, "post_create", "b-diary", POST({ vis: "private", blocks: { v: 1, blocks } }));
    const got = (await me.call("get_post", idOf(s))).body as { ok: true; data: { data: { body: { blocks: unknown[] } } } };
    expect(got.data.data.body.blocks).toEqual(blocks);
    expect((await sql`select distinct state, post_id from app.files where id in (${a}, ${b}, ${c})`).map((r) => ({ ...r }))).toEqual([{ state: "post", post_id: idOf(s) }]);
    const g = new Browser();
    for (const id of [a, b, c]) {
      for (const door of ["file_url", "file_original"] as const) {
        expect((await me.call(door, { file: id })).body.ok).toBe(true);
        expect((await g.call(door, { file: id })).body.ok).toBe(false);
      }
    }
    const theirs = await looseImage("u-mem2");
    await sameAnswer(me, "post_create", ["b-diary", POST({ blocks: { v: 1, blocks: [{ t: "row", imgs: [{ file: a }, { file: theirs }] }] } })], { ok: false, error: "invalid", fields: ["image"] });
  });

  it("댓글: 쓰기 → 고치기(· 수정됨) → 지우기 → 휴지통에서 되살리기 — 목록이 가짜 문과 같아요", async () => {
    const me = await as("member1");
    const [s, f] = await bothOk(me, "comment_create", "p-일기-all", { body: "새 댓글" });
    await me.call("comment_update", idOf(s), { body: "고친 댓글" });
    await fake("comment_update", idOf(f), { body: "고친 댓글" });
    const shape = (r: R) => (r.data as { body: string; edited: boolean; name: string; guest: boolean; author_is_owner: boolean }[]).map((c) => [c.body, c.edited, c.name, c.guest, c.author_is_owner]);
    const [ls, lf] = await both(me, "list_comments", "p-일기-all");
    expect(shape(ls)).toEqual(shape(lf));
    await me.call("comment_delete", idOf(s));
    await fake("comment_delete", idOf(f));
    await sameTrash(me);
    expect((await me.call("trash_restore", [idOf(s)])).body).toEqual({ ok: true, data: { count: 1 } });
    expect((await fake("trash_restore", [idOf(f)])).ok).toBe(true);
    const [ls2, lf2] = await both(me, "list_comments", "p-일기-all");
    expect(shape(ls2)).toEqual(shape(lf2));
    await auditSame([]); // 내 댓글은 기록에 안 남아요
  });

  it("휴지통 목록: 사람마다 · 맡기기마다 가짜 문과 같아요(같은 때 지운 줄의 차례만 빼고)", async () => {
    for (const who of ["member1", "member2", "co", "owner"] as const) {
      for (const spec of ["all", "except:trash"] as const) await sameTrash(await as(who, spec));
    }
    for (const who of GUESTY) await sameAnswer(await as(who), "trash_list", [], DENY);
  });
});

describe("연관 포스트는 양쪽(2026-12-19 · 26 문서 8장) — 서버 = 가짜", () => {
  const titles = (r: R) => (r.ok ? (r.data as { related: { title: string }[] }).related.map((x) => x.title) : r);
  async function sameRelated(b: Browser, id: string) {
    const [s, f] = await both(b, "get_post", id);
    expect(titles(s), `연관 포스트 ${id}`).toEqual(titles(f));
    return titles(s) as string[];
  }

  it("묶인 글에도 보이고 · 빼면 양쪽에서 빠지고 · 못 읽는 글이 묶어 둔 줄은 남고 · 묶인 수가 넘어도 고쳐져요", async () => {
    const m1 = await as("member1");
    expect(await sameRelated(m1, "p-diary-extra-1")).toContain("일기 누구나 보는 글"); // 묶어 둔 쪽(seed: p-일기-all → extra-1)
    const m2 = await as("member2");
    const [a] = await bothOk(m2, "post_create", "b-diary", POST({ title: "묶어 온 글", posting: { related: ["p-일기-all"] } }));
    const [h] = await bothOk(m2, "post_create", "b-diary", POST({ title: "남의 비공개", vis: "private", posting: { related: ["p-일기-all"] } }));
    const aId = idOf(a);
    const hId = idOf(h);
    const fakeId = (t: string) => getDb().posts.find((p) => p.title === t)!.id;
    const m1b = await as("member1");
    const now = await sameRelated(m1b, "p-일기-all");
    expect(now.at(-1)).toBe("묶어 온 글");
    expect(now).not.toContain("남의 비공개");
    // member1이 고치며 "묶어 온 글"을 뺌 — 남은 차례 그대로
    const server = ((await m1b.call("get_post", "p-일기-all")).body.data as { related: { id: string; title: string }[] }).related;
    const keep = server.filter((x) => x.title !== "묶어 온 글").map((x) => x.id);
    const s = (await m1b.call("post_update", "p-일기-all", { title: "고친 글", vis: "all", blocks: blocks("x"), posting: { related: keep } })).body;
    const f = await fake("post_update", "p-일기-all", { title: "고친 글", vis: "all", blocks: blocks("x"), posting: { related: keep } });
    expect(s.ok, text(s)).toBe(true);
    expect(f.ok, text(f)).toBe(true);
    const m2b = await as("member2");
    expect(titles((await m2b.call("get_post", aId)).body)).toEqual([]);
    expect(titles(await fake("get_post", fakeId("묶어 온 글")))).toEqual([]);
    expect(titles((await m2b.call("get_post", hId)).body)).toEqual(["고친 글"]); // 못 읽던 줄은 그대로
    expect(titles(await fake("get_post", fakeId("남의 비공개")))).toEqual(["고친 글"]);
  });
});

describe("예산(24 문서 5-1) — B6의 버튼", () => {
  it("올리기 · 임시저장 · 댓글 쓰기 · 휴지통 목록이 예산 안이에요", async () => {
    const me = await as("member1");
    const owner = new Browser();
    await owner.signIn("owner");
    const m = doorMeter();
    metering = m;
    await me.call("draft_save", "b-diary", null, { title: "임시", blocks: blocks("본문") });
    const save = { ...m.used };
    m.reset();
    await me.call("post_create", "b-diary", POST({ posting: { related: ["p-diary-extra-1"] } }));
    const post = { ...m.used };
    m.reset();
    await me.call("comment_create", "p-일기-all", { body: "댓글" });
    const comment = { ...m.used };
    m.reset();
    await owner.call("trash_list");
    const trash = { ...m.used };
    metering = null;
    console.log(
      `[예산 B6] 임시저장: 호출 ${save.calls}번 · DB 물음 ${save.queries}번 · DB에서 ${(save.dbBytes / KB).toFixed(1)}KB` +
        ` / 올리기: 호출 ${post.calls}번 · DB 물음 ${post.queries}번 · DB에서 ${(post.dbBytes / KB).toFixed(1)}KB` +
        ` / 댓글: 호출 ${comment.calls}번 · DB 물음 ${comment.queries}번` +
        ` / 휴지통 목록: 호출 ${trash.calls}번 · DB 물음 ${trash.queries}번 · DB에서 ${(trash.dbBytes / KB).toFixed(1)}KB`,
    );
    expect(overBudget(save, BUDGET.action, "임시저장")).toEqual([]);
    expect(overBudget(post, BUDGET.action, "올리기")).toEqual([]);
    expect(overBudget(comment, BUDGET.action, "댓글")).toEqual([]);
    expect(overBudget(trash, BUDGET.screen, "휴지통 목록")).toEqual([]);
  });
});
