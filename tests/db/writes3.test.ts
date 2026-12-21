import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { BASE_FONTS } from "@/lib/config/keys";
import { readCard } from "@/lib/data/card";
import { _resetAllForTests, getDb, mutate } from "@/lib/data/fake/store";
import { readPair } from "@/lib/data/pair";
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
 * 정답지 — B8(글 쓰기 ③ 프로필 · 페어)의 줄을 **서버 문**(api)과 **가짜 문**(fake)에 해 봐요.
 *
 * - via에 fake가 있는 줄은 같은 일을 가짜 문에도 하고 **답이 같은지** 견줘요(25 문서 2장 2번). 새로 생긴 번호(카드 · 페어)는
 *   두 문이 다르게 지어서, 그런 답은 번호를 빼고 견줘요.
 * - 줄마다 해 보는 일은 아래 PROBES에 줄 번호로 있어요(표를 직접 읽는 inner 줄은 inner.test.ts). B8에서 켠 줄이 여기 없으면 떨어져요.
 * - 시험마다 글 · 연결 · 사진 · 쓰던 글 · 게시판 표를 처음 모습으로 통째로 돌려놔요(같은 DB를 다른 시험 파일이 이어 써요).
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
const bad = (field: string) => ({ ok: false, error: "invalid", fields: [field] });
const GUESTY = ["guest", "pending", "rejected", "world_only"] as const;
const FONT = BASE_FONTS[1];

/** 비어 있는 칸(null · undefined)을 덜어 낸 모양 — 두 문의 답을 견줄 때 */
function norm(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(norm);
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, norm(v)]));
  return x;
}
const text = (x: unknown) => JSON.stringify(x);

async function setDelegates(spec: Spec) {
  const d = delegatesOf(spec);
  await sql`update app.home_private set delegates = ${sql.json(d)}`;
  mutate((db) => {
    db.home_private.delegates = { ...db.home_private.delegates, ...d };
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
  const strip = (r: R) => norm({ ...r, data: { ...(r.data as object), id: "x", saved_at: "t" } });
  expect(strip(s)).toEqual(strip(f));
  return [s, f];
}
const idOf = (r: R) => (r.data as { id: string }).id;

/* ── 처음 모습(글 · 연결 · 사진 · 쓰던 글 · 게시판에 닿는 표 전부) ─────── */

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
beforeAll(async () => {
  snap = await snapshotDb(sql);
  content = await snapshotContent();
});
beforeEach(async () => {
  _resetAllForTests();
  fakeAs("guest");
  store = memoryStore();
  _setStorageForTests(store);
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

const count = async (q: string, id?: string) => (await sql.unsafe(q, id ? [id] : []))[0]!.n as number;
const postCount = () => count("select count(*)::int as n from app.posts");
const linkCount = () => count("select count(*)::int as n from app.post_links");
const tagsOf = async (id: string) => (await sql`select tags from app.posts where id = ${id}`)[0]!.tags as string[];

/** 시험용 떠도는 파일(내가 올린 것) — 서버 DB · 저장소 · 가짜 자료에 같은 번호로 */
async function looseFile(owner: string, type = "image/png", id = `f-t-${Math.random().toString(36).slice(2, 8)}`) {
  await sql`insert into app.files (id, owner_id, state, type, bytes, w, h, name, variants) values (${id}, ${owner}, 'temp', ${type}, 10, 4, 3, 'a.png', '{orig,thumb}')`;
  for (const k of allKeys({ id, state: "temp", type, variants: ["orig", "thumb"] })) await store.put(k.bucket, k.key, new Uint8Array([1, 2, 3]), { type });
  mutate((db) => {
    db.files.push({ id, owner_id: owner, state: "temp", post_id: null, draft_id: null, type, bytes: 10, w: 4, h: 3, name: "a.png", created_at: new Date().toISOString() });
  });
  return id;
}
/** 가짜 자료의 카드 · 페어 묶음(두 문에 같은 값을 보내려고) */
const cardData = (id: string) => readCard(getDb().posts.find((p) => p.id === id)!.data);
const pairData = (id: string) => readPair(getDb().posts.find((p) => p.id === id)!.data);
const CARD = (over: Record<string, unknown> = {}) => ({ title: "새 캐릭터", vis: "all", tags: ["새"], card: { line: "한 줄 소개" }, ...over });
/** 서버 · 가짜에 같은 연결 줄을 더해요(시험 준비) */
async function addLink(a: string, b: string, kind: "version" | "card_log" | "related", ord = 9) {
  await sql`insert into app.post_links (a, b, kind, ord) values (${a}, ${b}, ${kind}, ${ord}) on conflict do nothing`;
  mutate((db) => {
    db.post_links.push({ a, b, kind, ord });
  });
}
/** 서버 · 가짜의 "내가 정한 순서"가 같은가 */
async function sameOrder() {
  // 차례는 자바스크립트로 맞춰 견줘요(DB마다 한글 정렬 방식이 달라서 — B4 기록 3장)
  const server = (await sql`select id, manual_ord from app.posts where board_id = 'b-card'`)
    .map((r) => [r.id as string, (r.manual_ord as number | null) ?? null] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([id, n]) => [id, n]);
  const fakeRows = getDb()
    .posts.filter((p) => p.board_id === "b-card")
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((p) => [p.id, p.manual_ord ?? null]);
  expect(server).toEqual(fakeRows);
  return server;
}

/* ── 줄마다 해 보는 일 ─────────────────────────────────────── */

const PROBES: Record<string, () => Promise<void>> = {
  E13: async () => {
    // 내 카드 + 남의 카드 → 내 것에만 바뀌고 남의 것은 수만(주인도)
    const mine: Record<string, string> = { member1: "p-card-au", member2: "p-card-ginkgo", co: "p-card-acorn", owner: "p-card-pine" };
    for (const who of ["member1", "member2", "co", "owner"] as const) {
      const other = who === "member1" ? "p-card-ginkgo" : "p-카드-all";
      const b = await as(who, "all");
      await sameAnswer(b, "card_tags", [[mine[who], other], ["바꾼태그"]], { ok: true, data: { changed: 1, skipped: 1 } });
      expect(await tagsOf(mine[who]!)).toEqual(["바꾼태그"]);
    }
    expect(await tagsOf("p-카드-all")).not.toContain("바꾼태그");
    expect(await tagsOf("p-card-ginkgo")).toEqual(["바꾼태그"]); // 멤버 2가 자기 카드를 바꾼 것만
    // 못 읽는 카드가 하나라도 섞이면 통째로 없음(멤버 2에게 멤버 1의 비공개 카드)
    const m2 = await as("member2");
    await sameAnswer(m2, "card_tags", [["p-card-ginkgo", "p-카드-private"], ["섞임"]], NOTFOUND);
    expect(await tagsOf("p-card-ginkgo")).not.toContain("섞임");
    // 카드가 아닌 글 · 빈 목록
    await sameAnswer(m2, "card_tags", [["p-일기-all"], ["x"]], NOTFOUND);
    await sameAnswer(m2, "card_tags", [[], ["x"]], bad("ids"));
  },
  "E13-order": async () => {
    const before = await sameOrder();
    for (const who of ["member1", "member2"] as const) {
      const b = await as(who, "all");
      await sameAnswer(b, "card_move", ["p-카드-all", "up"], DENY);
      await sameAnswer(b, "card_move", ["p-card-pine", "down"], DENY);
    }
    const co = await as("co", "except:boards");
    await sameAnswer(co, "card_move", ["p-카드-all", "up"], DENY);
    expect(await sameOrder()).toEqual(before);
    // 스위치를 켜면 돼요(되는 것도)
    const co2 = await as("co", "all");
    await sameAnswer(co2, "card_move", ["p-card-acorn", "down"], { ok: true, data: { done: true } });
    expect(await sameOrder()).not.toEqual(before);
  },
  "E13-font": async () => {
    for (const who of ["member1", "member2"] as const) {
      const b = await as(who, "all");
      await sameAnswer(b, "card_list_font", ["b-card", { name: FONT, body: FONT }], DENY);
    }
    await sameAnswer(await as("co", "except:boards"), "card_list_font", ["b-card", { name: FONT, body: null }], DENY);
    expect((await sql`select list_font from app.boards where id = 'b-card'`)[0]!.list_font).toBeNull();
    // 주인 · 스위치를 켠 공동 작성자는 돼요 · 기본 글꼴 넷이 아닌 값은 값이 틀림
    const o = await as("owner");
    await sameAnswer(o, "card_list_font", ["b-card", { name: "Comic Sans", body: null }], bad("font"));
    await sameAnswer(o, "card_list_font", ["b-card", { name: FONT, body: null }], { ok: true, data: { done: true } });
    expect((await sql`select list_font from app.boards where id = 'b-card'`)[0]!.list_font).toEqual({ name: FONT, body: null });
    expect(getDb().boards.find((b) => b.id === "b-card")!.list_font).toEqual({ name: FONT, body: null });
    await sameAnswer(await as("co", "all"), "card_list_font", ["b-card", { name: null, body: FONT }], { ok: true, data: { done: true } });
    // 프로필이 아닌 게시판 · 없는 게시판
    await sameAnswer(o, "card_list_font", ["b-diary", { name: FONT }], NOTFOUND);
    await sameAnswer(o, "card_list_font", ["b-없음", { name: FONT }], NOTFOUND);
  },
  E15: async () => {
    const links = await linkCount();
    const own: Record<string, string> = { member2: "p-card-ginkgo", co: "p-card-acorn" };
    for (const who of ["member2", "co"] as const) {
      const b = await as(who, "all");
      // 남의 비공개 글 · 안 푼 비밀번호 글 · 없는 글 · 포스팅이 아닌 글(카드)을 로그로
      for (const log of ["p-일기-private", "p-일기-pw", "p-없는-글", "p-카드-all"]) await sameAnswer(b, "card_update", [own[who], { logs: [log] }], bad("logs"));
      // 못 읽는 카드를 다른 버전으로
      await sameAnswer(b, "card_update", [own[who], { versions: ["p-카드-private"] }], bad("versions"));
    }
    expect(await linkCount()).toBe(links);
  },
  "E15-create": async () => {
    const before = await postCount();
    for (const who of ["member2", "co"] as const) {
      const b = await as(who, "all");
      await sameAnswer(b, "card_create", ["b-card", CARD({ logs: ["p-일기-private"] })], bad("logs"));
      await sameAnswer(b, "card_create", ["b-card", CARD({ versions: ["p-카드-private"] })], bad("versions"));
    }
    expect(await postCount()).toBe(before);
  },
  E16: async () => {
    const links = await linkCount();
    const cases: [Person, string, string][] = [
      ["member1", "p-card-au", "p-card-ginkgo"],
      ["member2", "p-card-ginkgo", "p-카드-all"],
      ["co", "p-card-acorn", "p-card-pine"],
      ["owner", "p-card-pine", "p-카드-all"], // 주인은 읽을 수 있지만 남의 카드
    ];
    for (const [who, mine, other] of cases) {
      const b = await as(who, "all");
      await sameAnswer(b, "card_update", [mine, { versions: [other] }], bad("versions"));
      // 고르는 창에도 남의 카드는 안 나와요
      const found = await sameAnswer(b, "find_cards", [{ q: "" }]);
      expect((found.data as { id: string }[]).map((x) => x.id)).not.toContain(other);
    }
    expect(await linkCount()).toBe(links);
  },
  G7: async () => {
    // 남의 비공개 카드 · 비공개 글과 이은 줄을 하나씩 더해요(멤버 2 · 공동 작성자도 못 읽는 쪽)
    await addLink("p-카드-all", "p-카드-private", "version");
    await addLink("p-카드-all", "p-일기-private", "card_log");
    for (const who of [...GUESTY, "member2", "co"] as const) {
      const b = await as(who, "all");
      const hidden = (GUESTY as readonly string[]).includes(who) ? ["p-카드-member", "p-일기-member", "p-카드-private", "p-일기-private"] : ["p-카드-private", "p-일기-private"];
      const c = await sameAnswer(b, "get_post", ["p-카드-all"]);
      expect(c.ok, `${who} 카드`).toBe(true);
      const card = (c.data as { card: { versions: { id: string }[]; logs: { id: string }[] } }).card;
      for (const h of hidden) expect(text(card), `${who} ${h}`).not.toContain(h);
      if ((GUESTY as readonly string[]).includes(who)) expect(text(c), who).not.toContain("CANARY-");
      expect(card.versions.map((x) => x.id)).toContain("p-card-au"); // 읽을 수 있는 쪽은 실림
      expect(card.logs.map((x) => x.id)).toContain("p-일기-all");
      // 다른 버전 카드 쪽에서 봐도(양쪽에 보이는 줄)
      const au = await sameAnswer(b, "get_post", ["p-card-au"]);
      for (const h of hidden) expect(text(au), `${who} ${h}`).not.toContain(h);
      // 연관 포스트(B6에서 쓰는 쪽 · 여기서 읽는 쪽을 다시)
      const d = await sameAnswer(b, "get_post", ["p-일기-all"]);
      for (const h of hidden) expect(text((d.data as { related: unknown }).related)).not.toContain(h);
    }
    // 멤버 1(쓴 사람)은 다 읽어요
    const m1 = await as("member1");
    const all = await sameAnswer(m1, "get_post", ["p-카드-all"]);
    expect((all.data as { card: { versions: { id: string }[] } }).card.versions.map((x) => x.id)).toEqual(expect.arrayContaining(["p-카드-all", "p-card-au", "p-카드-member", "p-카드-private"]));
  },
  "G3-card": async () => {
    // 멤버 1이 자기 카드 · 페어에 앨범 사진을 골라 넣어요(가리키기만 — 복사 안 함)
    const ref = { album_post: "p-album-group-2" };
    const m1 = await as("member1");
    await bothOk(m1, "card_update", "p-card-au", { card: { ...cardData("p-card-au"), full: ref } });
    await bothOk(m1, "pair_update", "p-페어-all", { pair: { ...pairData("p-페어-all"), main: { img: ref, crops: {} } } });
    const m2 = await as("member2");
    const [s0, f0] = await both(m2, "file_url", ref);
    expect([s0.ok, f0.ok]).toEqual([true, true]);
    // 쓴 사람이 그 앨범 사진을 비공개로 좁힘 → 다음 요청부터 그 칸만 없음(카드 · 페어는 그대로 읽혀요)
    await bothOk(await as("member1"), "album_update", "p-album-group-2", { vis: "private" });
    for (const who of [...GUESTY, "member2"] as const) {
      const b = await as(who);
      await sameAnswer(b, "file_url", [ref], NOTFOUND);
      // 카드 · 페어는 그대로 읽혀요(고친 때만 문마다 달라서 됨 / 안 됨만 견줘요)
      for (const id of ["p-card-au", "p-페어-all"]) {
        const [gs, gf] = await both(b, "get_post", id);
        expect([gs.ok, gf.ok], `${who} ${id}`).toEqual([true, true]);
      }
    }
    // 휴지통으로 보낸 앨범 사진도
    await bothOk(await as("member1"), "album_update", "p-album-group-2", { vis: "member" });
    await bothOk(await as("member1"), "post_trash", ["p-album-group-2"]);
    await sameAnswer(await as("member2"), "file_url", [ref], NOTFOUND);
    // 쓴 사람의 카드도 이제 그 칸만 없음(휴지통 글의 사진은 아무도 안 받아요)
    await sameAnswer(await as("member1"), "file_url", [ref], NOTFOUND);
  },
  Z23: async () => {
    const before = await postCount();
    const order = await sameOrder();
    for (const who of [...GUESTY, "left"] as const) {
      const b = await as(who);
      expect((await sameAnswer(b, "card_create", ["b-card", CARD()])).ok, `${who} 새 카드`).toBe(false);
      expect((await sameAnswer(b, "card_update", ["p-카드-all", { title: "손님이 고침" }])).ok).toBe(false);
      const t = await sameAnswer(b, "card_tags", [["p-카드-all"], ["손님"]]);
      expect(!t.ok || (t.data as { changed: number }).changed === 0, `${who} 태그`).toBe(true);
      expect((await sameAnswer(b, "card_move", ["p-카드-all", "up"])).ok).toBe(false);
      expect((await sameAnswer(b, "card_list_font", ["b-card", { name: FONT }])).ok).toBe(false);
    }
    expect(await postCount()).toBe(before);
    expect(await sameOrder()).toEqual(order);
    expect((await sql`select title, tags from app.posts where id = 'p-카드-all'`)[0]).toEqual({ title: getDb().posts.find((p) => p.id === "p-카드-all")!.title, tags: getDb().posts.find((p) => p.id === "p-카드-all")!.tags });
    expect((await sql`select list_font from app.boards where id = 'b-card'`)[0]!.list_font).toBeNull();
  },
  "Z23-edit": async () => {
    for (const who of ["member2", "co", "owner"] as const) {
      const b = await as(who, "all");
      for (const input of [{ title: "남이 고침" }, { tags: ["남"] }, { vis: "private" }, { card: { line: "남이 고침" } }, { logs: [] }, { versions: [] }]) await sameAnswer(b, "card_update", ["p-카드-all", input], DENY);
    }
    // 못 읽는 카드는 없음 · 주인은 읽지만 못 고침
    await sameAnswer(await as("member2"), "card_update", ["p-카드-private", { title: "x" }], NOTFOUND);
    await sameAnswer(await as("owner"), "card_update", ["p-카드-private", { title: "x" }], DENY);
    const row = (await sql`select title, vis from app.posts where id = 'p-카드-all'`)[0]!;
    expect(row.vis).toBe("all");
    expect(row.title).not.toBe("남이 고침");
  },
  "Z23-kind": async () => {
    const m1 = await as("member1");
    const before = await postCount();
    const video = await looseFile("u-mem1", "video/mp4");
    const font = await looseFile("u-mem1", "font/woff2");
    const theirs = await looseFile("u-mem2");
    for (const f of [video, font, theirs]) {
      await sameAnswer(m1, "card_create", ["b-card", CARD({ card: { full: { file: f } } })], bad("image"));
      await sameAnswer(m1, "card_update", ["p-card-au", { card: { ...cardData("p-card-au"), head: { img: { file: f }, crop: { zoom: 100, x: 50, y: 50 } } } }], bad("image"));
      // 쓰던 글 저장도 같은 규칙
      await sameAnswer(m1, "draft_save", ["b-card", null, { title: "쓰는 중", card: { data: { full: { file: f } } } }], bad("image"));
    }
    expect(await postCount()).toBe(before);
    expect((await sql`select state from app.files where id = any(${[video, font, theirs]})`).map((r) => r.state)).toEqual(["temp", "temp", "temp"]);
  },
  Z24: async () => {
    for (const who of GUESTY) await sameAnswer(await as(who), "find_cards", [{ q: "" }], DENY);
    for (const who of ["member1", "co", "owner"] as const) {
      const b = await as(who, "all");
      const r = await sameAnswer(b, "find_cards", [{ q: "" }]);
      const ids = (r.data as { id: string }[]).map((x) => x.id);
      expect(ids.length, who).toBeGreaterThan(0);
      const authors = (await sql`select distinct author_id from app.posts where id = any(${ids})`).map((x) => x.author_id);
      expect(authors, `${who} 내 카드만`).toEqual([{ member1: "u-mem1", co: "u-co", owner: "u-owner" }[who]]);
    }
    // 멤버 1: 이름 · 버전 이름으로 찾기 · 지금 카드 빼기 · 휴지통 카드 빼기
    const m1 = await as("member1");
    const r = await sameAnswer(m1, "find_cards", [{ q: "판타지" }]);
    expect((r.data as { id: string }[]).map((x) => x.id)).toEqual(["p-card-au"]);
    await sameAnswer(m1, "find_cards", [{ q: "판타지", exclude: "p-card-au" }], { ok: true, data: [] });
    await bothOk(m1, "post_trash", ["p-card-au"]);
    const t = await sameAnswer(await as("member1"), "find_cards", [{ q: "" }]);
    expect((t.data as { id: string }[]).map((x) => x.id)).not.toContain("p-card-au");
  },
  Z25: async () => {
    const before = await postCount();
    for (const who of [...GUESTY, "left"] as const) {
      const b = await as(who);
      expect((await sameAnswer(b, "pair_create", ["b-pair", { title: "손님 페어" }])).ok, `${who} 새 페어`).toBe(false);
      expect((await sameAnswer(b, "pair_update", ["p-페어-all", { title: "손님이 고침" }])).ok).toBe(false);
    }
    expect(await postCount()).toBe(before);
    expect((await sql`select title from app.posts where id = 'p-페어-all'`)[0]!.title).toBe(getDb().posts.find((p) => p.id === "p-페어-all")!.title);
  },
  "Z25-edit": async () => {
    for (const who of ["member2", "co", "owner"] as const) {
      const b = await as(who, "all");
      for (const input of [{ title: "남이 고침" }, { tags: ["남"] }, { vis: "private" }, { pair: { ...pairData("p-페어-all"), memo: "남이 고침" } }]) await sameAnswer(b, "pair_update", ["p-페어-all", input], DENY);
    }
    await sameAnswer(await as("member2"), "pair_update", ["p-페어-private", { title: "x" }], NOTFOUND);
    await sameAnswer(await as("owner"), "pair_update", ["p-페어-private", { title: "x" }], DENY);
    expect((await sql`select data->>'memo' as m from app.posts where id = 'p-페어-all'`)[0]!.m).not.toBe("남이 고침");
  },
  "Z25-kind": async () => {
    const m1 = await as("member1");
    const img = await looseFile("u-mem1");
    const font = await looseFile("u-mem1", "font/woff2");
    const video = await looseFile("u-mem1", "video/mp4");
    const theirs = await looseFile("u-mem2");
    const base = pairData("p-페어-all");
    const withMain = (file: string) => ({ ...base, main: { img: { file }, crops: {} } });
    const withFont = (file: string) => ({ ...base, card: { ...base.card, name_font: { file, name: "내 글꼴" } } });
    await sameAnswer(m1, "pair_update", ["p-페어-all", { pair: withMain(font) }], bad("image"));
    await sameAnswer(m1, "pair_update", ["p-페어-all", { pair: withMain(video) }], bad("image"));
    await sameAnswer(m1, "pair_update", ["p-페어-all", { pair: withFont(img) }], bad("font"));
    await sameAnswer(m1, "pair_update", ["p-페어-all", { pair: withMain(theirs) }], bad("image"));
    expect((await sql`select state from app.files where id = any(${[img, font, video, theirs]})`).map((r) => r.state)).toEqual(["temp", "temp", "temp", "temp"]);
    // 맞는 종류면 돼요(되는 것도) — 그림 칸에 그림 · 글꼴 칸에 글꼴
    await bothOk(m1, "pair_update", "p-페어-all", { pair: { ...withMain(img), card: { ...base.card, name_font: { file: font, name: "내 글꼴" } } } });
    expect((await sql`select state, post_id from app.files where id = any(${[img, font]}) order by id`).map((r) => [r.state, r.post_id])).toEqual([
      ["post", "p-페어-all"],
      ["post", "p-페어-all"],
    ]);
  },
};

describe("정답지 — B8 줄(서버 문 · 가짜 문)", () => {
  const lines = SHEET.filter((l) => l.since === "B8" && !l.via.includes("inner"));

  it("B8에서 켠 줄마다 해 보는 일이 있고, 해 보는 일마다 정답지 줄이 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(lines.map((l) => l.id).sort());
  });

  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!());
});

describe("되는 쪽(B8) — 서버 문과 가짜 문이 같은 답", () => {
  it("프로필: 쓰던 글 → 올리기(그림 · 로그 · 다른 버전 · 쓰던 글 지워짐) → 바로 고치기 → 쓰기 화면에서 고치기 — 글 · 연결이 가짜 문과 같아요", async () => {
    const m1 = await as("member1");
    const photo = await looseFile("u-mem1");
    await bothOk(m1, "draft_save", "b-card", null, { title: "쓰던 카드", card: { data: { full: { file: photo } }, logs: ["p-일기-all"], versions: [] } });
    expect((await sql`select state from app.files where id = ${photo}`)[0]!.state).toBe("draft");
    const input = CARD({ title: "새 카드", tags: ["판타지"], card: { full: { file: photo }, aff: "가을 학원", line: "한 줄" }, logs: ["p-일기-all", "p-일기-member"], versions: ["p-카드-all", "p-card-au"] });
    const [s, f] = await bothOk(m1, "card_create", "b-card", input);
    await sameAnswer(m1, "draft_get", ["b-card"], { ok: true, data: null });
    expect((await sql`select state, post_id from app.files where id = ${photo}`)[0]).toEqual({ state: "post", post_id: idOf(s) });
    const strip = (r: R) => norm({ ...(r.data as object), id: "x", created_at: "t", updated_at: "t", prev: null, next: null, card: { ...((r.data as { card: object }).card ?? {}), versions: ((r.data as { card: { versions: { title: string }[] } }).card.versions ?? []).map((v) => v.title) } });
    const gs = (await m1.call("get_post", idOf(s))).body;
    const gf = await fake("get_post", idOf(f));
    expect(strip(gs)).toEqual(strip(gf));
    expect((gs.data as { card: { logs: unknown[]; versions: unknown[] } }).card.logs.length).toBe(2);
    expect((gs.data as { card: { versions: unknown[] } }).card.versions.length).toBe(3);
    // 이으면 양쪽 카드에 같이 보여요
    const other = (await m1.call("get_post", "p-card-au")).body;
    expect(text(other)).toContain(idOf(s));
    // 바로 고치기(공개 범위 · 비밀번호 안 보냄) — 보내지 않은 칸은 그대로
    expect((await m1.call("card_update", idOf(s), { card: { ...cardData(idOf(f)), line: "고친 한 줄" } })).body).toEqual({ ok: true, data: { id: idOf(s) } });
    expect((await fake("card_update", idOf(f), { card: { ...cardData(idOf(f)), line: "고친 한 줄" } })).ok).toBe(true);
    // 쓰기 화면에서 고치기: 고치던 내용을 저장해 두고 [고친 내용 저장] → 고치던 내용은 지워져요 · 다른 버전 줄을 하나로
    const editing = { title: "고치는 중", card: { data: cardData(idOf(f)) } };
    expect((await m1.call("draft_save", "b-card", idOf(s), editing)).body.ok).toBe(true);
    expect((await fake("draft_save", "b-card", idOf(f), editing)).ok).toBe(true);
    await m1.call("card_update", idOf(s), { title: "다 고친 카드", vis: "member", tags: [], logs: [], versions: ["p-card-au"], fromWriter: true });
    await fake("card_update", idOf(f), { title: "다 고친 카드", vis: "member", tags: [], logs: [], versions: ["p-card-au"], fromWriter: true });
    expect((await sql`select count(*)::int as n from app.drafts where post_id = ${idOf(s)}`)[0]!.n).toBe(0);
    const [srow] = await sql`select title, vis, tags, search_text, data from app.posts where id = ${idOf(s)}`;
    const frow = getDb().posts.find((p) => p.id === idOf(f))!;
    expect([srow!.title, srow!.vis, srow!.tags, srow!.search_text, norm(srow!.data)]).toEqual([frow.title, frow.vis, frow.tags, frow.search_text, norm(frow.data)]);
    const links = (await sql`select b, kind from app.post_links where a = ${idOf(s)} order by kind, ord`).map((r) => [r.b, r.kind]);
    expect(links).toEqual(getDb().post_links.filter((l) => l.a === idOf(f)).sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : a.ord - b.ord)).map((l) => [l.b, l.kind]));
    expect(links).toEqual([["p-card-au", "version"]]);
    // 손님은 멤버 공개로 바꾼 카드를 못 읽고, 다른 버전 카드에서도 이 카드 줄이 빠져요
    const g = await as("guest");
    expect(text((await g.call("get_post", "p-card-au")).body)).not.toContain(idOf(s));
  });

  it("프로필: 비밀번호 카드 — 손님이 풂 → 쓴 사람이 비밀번호를 바꾸면 다시 물음(판 번호) · 넓은 공개 범위는 막힘", async () => {
    const m1 = await as("member1");
    const s = (await m1.call("card_create", "b-card", CARD({ vis: "password", password: "abcdef" }))).body;
    expect(s.ok).toBe(true);
    const id = idOf(s);
    const g = new Browser();
    expect((await g.call("post_unlock", id, "abcdef")).body.ok).toBe(true);
    expect((await g.call("get_post", id)).body.ok).toBe(true);
    expect((await m1.call("card_update", id, { card: { line: "제목만 아닌 고침" } })).body.ok).toBe(true);
    expect((await g.call("get_post", id)).body.ok).toBe(true);
    expect((await m1.call("card_update", id, { vis: "password", password: "ghijkl" })).body.ok).toBe(true);
    expect((await sql`select rev from app.post_secrets where post_id = ${id}`)[0]!.rev).toBe(2);
    expect((await g.call("get_post", id)).body.ok).toBe(false);
    // 멤버부터 게시판에 전체 공개 카드(넓은 공개 범위) — 막힘
    await sql`update app.boards set view = 'member' where id = 'b-card'`;
    mutate((db) => {
      db.boards.find((b) => b.id === "b-card")!.view = "member";
    });
    await sameAnswer(await as("member1"), "card_create", ["b-card", CARD({ vis: "all" })], { ok: false, error: "blocked", reason: "board_narrower" });
  });

  it("프로필: 내가 정한 순서 — 주인이 몇 번 옮겨도 서버 · 가짜 같은 차례 · 못 읽는 카드는 건너뛰고 자리 그대로", async () => {
    const o = await as("owner");
    for (const [id, dir] of [
      ["p-card-pine", "up"],
      ["p-card-pine", "up"],
      ["p-카드-all", "down"],
      ["p-card-acorn", "up"],
      ["p-카드-all", "nope"],
    ] as const)
      await sameAnswer(o, "card_move", [id, dir]);
    const after = await sameOrder();
    expect(after.filter(([, n]) => n !== null).length).toBeGreaterThan(0);
    // 공동 작성자(멤버 1의 비공개 카드를 못 읽음): 이웃이 비공개 카드면 건너뛰어요
    const co = await as("co", "all");
    for (const [id, dir] of [
      ["p-카드-pw", "down"],
      ["p-카드-member", "up"],
      ["p-card-au", "up"],
    ] as const)
      await sameAnswer(co, "card_move", [id, dir]);
    await sameOrder();
    const priv = (await sql`select manual_ord from app.posts where id = 'p-카드-private'`)[0]!.manual_ord;
    expect(priv).toBe(after.find(([id]) => id === "p-카드-private")![1]);
  });

  it("페어: 만들기(번호 · 처음 공개 범위) → 고치기 — 글이 가짜 문과 같아요 · 쓴 사람 · 번호는 문이 정해요", async () => {
    const m1 = await as("member1");
    const [s, f] = await bothOk(m1, "pair_create", "b-pair", { title: "새 페어", frame: "full", author_id: "u-owner", no: "99" });
    const [srow] = await sql`select author_id, vis, title, data, search_text from app.posts where id = ${idOf(s)}`;
    const frow = getDb().posts.find((p) => p.id === idOf(f))!;
    expect(srow!.author_id).toBe("u-mem1");
    expect([srow!.vis, srow!.title, srow!.search_text, norm(srow!.data)]).toEqual([frow.vis, frow.title, frow.search_text, norm(frow.data)]);
    expect((srow!.data as { no: string }).no).not.toBe("99");
    // 손님 쪽이 세는 페어 수는 자기가 읽을 수 있는 것만(멤버 2와 멤버 1의 번호가 다를 수 있어요)
    const m2 = await as("member2");
    const [s2, f2] = await bothOk(m2, "pair_create", "b-pair", { title: "멤버 2 페어" });
    expect((await sql`select data->>'no' as n from app.posts where id = ${idOf(s2)}`)[0]!.n).toBe((getDb().posts.find((p) => p.id === idOf(f2))!.data as { no: string }).no);
    await sameAnswer(m2, "pair_create", ["b-pair", { title: "  " }], bad("title"));
    await sameAnswer(m2, "pair_create", ["b-pair", { title: "x", frame: "모르는 틀" }], bad("frame"));
    await sameAnswer(m2, "pair_create", ["b-card", { title: "x" }], NOTFOUND);
    // 고치기 — 태그 · 소개 · 비밀번호
    const m1b = await as("member1");
    const data = { ...pairData(idOf(f)), intro: "고친 소개", memo: "고친 메모" };
    expect((await m1b.call("pair_update", idOf(s), { tags: ["여름"], pair: data, vis: "password", password: "abcdef" })).body).toEqual({ ok: true, data: { id: idOf(s) } });
    expect((await fake("pair_update", idOf(f), { tags: ["여름"], pair: data, vis: "password", password: "abcdef" })).ok).toBe(true);
    const [s3] = await sql`select tags, vis, data, search_text from app.posts where id = ${idOf(s)}`;
    const f3 = getDb().posts.find((p) => p.id === idOf(f))!;
    expect([s3!.tags, s3!.vis, s3!.search_text, norm(s3!.data)]).toEqual([f3.tags, f3.vis, f3.search_text, norm(f3.data)]);
    expect((await sql`select pw_hash from app.post_secrets where post_id = ${idOf(s)}`)[0]!.pw_hash).not.toContain("abcdef");
  });
});

describe("동시에(B8)", () => {
  it("둘이 동시에 카드 차례를 옮겨도 번호가 겹치지 않아요(그 게시판 줄을 붙잡음)", async () => {
    const o = await as("owner");
    const co = await as("co", "all");
    for (let i = 0; i < 3; i++) {
      const [a, b] = await Promise.all([o.call("card_move", "p-card-pine", i % 2 ? "down" : "up"), co.call("card_move", "p-card-acorn", "up")]);
      expect([a.body.ok, b.body.ok]).toEqual([true, true]);
      const ords = (await sql`select manual_ord from app.posts where board_id = 'b-card'`).map((r) => r.manual_ord as number);
      expect(new Set(ords).size, "겹친 번호").toBe(ords.length);
    }
  });

  it("같은 카드를 둘이 동시에 다른 버전으로 이어도 줄은 하나씩만(반쯤 섞인 모습 없음)", async () => {
    const m1 = await as("member1");
    const m1b = new Browser();
    await m1b.signIn("member1");
    const [a, b] = await Promise.all([m1.call("card_update", "p-card-au", { versions: ["p-카드-all"] }), m1b.call("card_update", "p-card-au", { versions: ["p-카드-all", "p-카드-member"] })]);
    expect([a.body.ok, b.body.ok]).toEqual([true, true]);
    const rows = (await sql`select a, b from app.post_links where kind = 'version' and a = 'p-card-au'`).map((r) => r.b as string);
    expect([["p-카드-all"], ["p-카드-all", "p-카드-member"]].map((x) => x.join())).toContain(rows.sort().join());
  });
});

describe("예산(24 문서 5-1) — B8의 버튼", () => {
  it("카드 올리기 · 바로 고치기 · 태그 바꾸기 · 순서 옮기기 · 다른 버전 고르기 · 페어 만들기 · 고치기가 예산 안이에요", async () => {
    const m1 = await as("member1");
    const photo = await looseFile("u-mem1");
    const m = doorMeter();
    metering = m;
    const used: [string, typeof m.used][] = [];
    const take = (name: string) => {
      used.push([name, { ...m.used }]);
      m.reset();
    };
    const c = (await m1.call("card_create", "b-card", CARD({ card: { full: { file: photo } }, logs: ["p-일기-all"], versions: ["p-card-au"] }))).body;
    expect(c.ok).toBe(true);
    take("카드 올리기");
    expect((await m1.call("card_update", idOf(c), { card: { full: { file: photo }, line: "고침" } })).body.ok).toBe(true);
    take("바로 고치기");
    expect((await m1.call("card_tags", [idOf(c), "p-card-au"], ["태그"])).body.ok).toBe(true);
    take("태그 바꾸기");
    await m1.call("find_cards", { q: "" });
    take("다른 버전 고르기");
    const o = await as("owner");
    m.reset();
    expect((await o.call("card_move", "p-card-pine", "up")).body.ok).toBe(true);
    take("순서 옮기기");
    const p = (await m1.call("pair_create", "b-pair", { title: "예산 페어" })).body;
    take("페어 만들기");
    expect((await m1.call("pair_update", idOf(p), { pair: { memo: "고침" } })).body.ok).toBe(true);
    take("페어 고치기");
    metering = null;
    console.log(`[예산 B8] ${used.map(([n, u]) => `${n}: 호출 ${u.calls}번 · DB 물음 ${u.queries}번 · DB에서 ${(u.dbBytes / KB).toFixed(1)}KB`).join(" / ")}`);
    for (const [n, u] of used) expect(overBudget(u, BUDGET.action, n)).toEqual([]);
  });
});
