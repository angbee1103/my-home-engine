import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POSTPW_LOCK } from "@/lib/config/limits";
import { FAKE_POST_PASSWORD } from "@/lib/data/fake/seed";
import { _resetAllForTests, getDb, mutate } from "@/lib/data/fake/store";
import type { BoardRow } from "@/lib/data/types";
import { _setHashCostForTests } from "@/lib/server/password";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { BUDGET, KB, doorMeter, overBudget } from "../budget/meter";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { LOGIN, browserKit, fake, fakeAs, restoreDb, snapshotDb, type Browser, type R, type Snap } from "./browser";
import { ROOT, connect } from "./helpers";

/**
 * 정답지 — B4(게시판과 글 읽기 · 비밀번호 글 · 제어판 › 게시판)의 줄을 **서버 문**(api)과 **가짜 문**(fake)에 해 봐요.
 *
 * - via에 fake가 있는 줄은 같은 일을 가짜 문에도 하고 **답이 같은지** 견줘요(25 문서 2장 2번).
 *   견줄 때 "비어 있는 칸"(null)과 "칸 없음"은 같은 것으로 봐요 — 가짜 자료의 줄은 칸이 없고 DB의 줄은 null인 칸(대표 그림 ·
 *   내가 정한 순서 · 꾸밈 …)이 있어서예요(화면은 둘을 같게 다뤄요).
 * - 줄마다 해 보는 일은 아래 PROBES에 줄 번호로 있어요(표를 직접 읽는 inner 줄은 inner.test.ts). B4에서 켠 줄이 여기 없으면 떨어져요.
 * - 시험이 DB를 바꾸면 끝날 때 처음 모습으로 돌려놔요(같은 DB를 다른 시험 파일이 이어 써요).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);

let metering: ReturnType<typeof doorMeter> | null = null;
const { Browser } = browserKit(sql, () => metering);

type Spec = "all" | "none" | `only:${string}` | `except:${string}`;
const DENY = { ok: false, error: "forbidden" };
const NOTFOUND = { ok: false, error: "notfound" };
const GUESTY = ["guest", "pending", "rejected", "world_only"] as const;
const MEMBER_BOARDS = ["b-album", "b-studio", "b-wish"];
const LOGIN_IDS = Object.values(LOGIN);

/** 비어 있는 칸(null · undefined)을 덜어 낸 모양 — 두 문의 답을 견줄 때 */
function norm(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(norm);
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, norm(v)]));
  return x;
}
const text = (x: unknown) => JSON.stringify(x);
const rowsOf = (r: R) => ((r.data as { rows?: Record<string, unknown>[] } | undefined)?.rows ?? []) as Record<string, unknown>[];
const idsOf = (r: R) => rowsOf(r).map((x) => x.id as string);
/** 가짜 자료의 표식 낱말 — 그 글의 숨길 칸(제목 · 본문 · 태그)에 심은 것 */
const canariesOf = (postId: string): string[] => {
  const p = getDb().posts.find((x) => x.id === postId)!;
  return [`${p.title} ${p.search_text} ${p.tags.join(" ")}`.match(/CANARY-\d+/g) ?? []].flat();
};

/** 공동 작성자의 맡기기 값을 서버 · 가짜 둘 다 같게 */
async function setDelegates(spec: Spec) {
  const d = delegatesOf(spec);
  await sql`update app.home_private set delegates = ${sql.json(d)}`;
  mutate((db) => {
    db.home_private.delegates = { ...db.home_private.delegates, ...d };
  });
}

/** 게시판 칸을 서버 · 가짜 둘 다 같게 바꿔요(시험 준비) */
async function setBoard(id: string, patch: Partial<BoardRow>) {
  await sql`update app.boards set ${sql(patch as Record<string, unknown>, ...Object.keys(patch))} where id = ${id}`;
  mutate((db) => {
    Object.assign(db.boards.find((b) => b.id === id)!, patch);
  });
}

/** 그 사람으로 — 서버는 로그인한 브라우저 하나 · 가짜는 그 사람으로 갈아입기 */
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

/* ── 처음 모습(게시판 · 글 · 글 비밀 · 통과표) ─────────────── */

type BoardSnap = { boards: Record<string, unknown>[]; posts: Record<string, unknown>[]; secrets: Record<string, unknown>[] };
async function snapshotBoards(): Promise<BoardSnap> {
  return {
    boards: [...(await sql`select * from app.boards`)],
    posts: [...(await sql`select id, board_id, vis, deleted_at, deleted_by, title from app.posts`)],
    secrets: [...(await sql`select post_id, pw_hash, rev from app.post_secrets`)],
  };
}
async function restoreBoards(s: BoardSnap) {
  await sql`delete from app.post_passes`;
  await sql`delete from app.boards where id <> all(${s.boards.map((b) => b.id as string)})`;
  for (const b of s.boards) {
    const row: Record<string, unknown> = { ...b };
    for (const k of ["list_font", "look", "icon"]) if (row[k] !== null) row[k] = sql.json(row[k] as never);
    const cols = Object.keys(row).filter((c) => c !== "id");
    await sql`update app.boards set ${sql(row, ...cols)} where id = ${b.id as string}`;
  }
  for (const p of s.posts) await sql`update app.posts set board_id = ${p.board_id as string}, vis = ${p.vis as string}, deleted_at = ${p.deleted_at as Date | null}, deleted_by = ${p.deleted_by as string | null}, title = ${p.title as string} where id = ${p.id as string}`;
  for (const x of s.secrets) await sql`update app.post_secrets set pw_hash = ${x.pw_hash as string}, rev = ${x.rev as number} where post_id = ${x.post_id as string}`;
}

let snap: Snap;
let bsnap: BoardSnap;
beforeAll(async () => {
  snap = await snapshotDb(sql);
  bsnap = await snapshotBoards();
});
beforeEach(() => {
  _resetAllForTests();
  fakeAs("guest");
});
afterEach(async () => {
  metering = null;
  await restoreBoards(bsnap);
  await restoreDb(sql, snap);
});
afterAll(async () => {
  await restoreBoards(bsnap);
  await restoreDb(sql, snap);
  await sql.end();
});

/** 제어판 › 게시판의 문 전부(인자는 그럴듯한 값 — 권한에서 먼저 걸려야 해요) */
const CONTROL: [string, unknown[]][] = [
  ["board_admin_list", []],
  ["board_create", [{ name: "새 게시판", kind: "posting" }]],
  ["link_create", [{ name: "새 링크", url: "https://example.org" }]],
  ["board_update", ["b-diary", { name: "바꾼 이름" }]],
  ["board_order", [["b-link", "b-diary"]]],
  ["board_delete", ["b-diary"]],
  ["link_delete", ["b-link"]],
  ["board_look", ["b-diary", { colors: { mode: "theme" }, back: { mode: "theme", img: null } }]],
];
const boardsNow = async () => (await sql`select id, name, ord, view, deleted_at, look from app.boards order by id`).map((r) => ({ ...r }));

/* ── 줄마다 해 보는 일 ─────────────────────────────────────── */

const PROBES: Record<string, () => Promise<void>> = {
  C1: async () => {
    for (const who of [...GUESTY, "left"] as const) {
      const b = await as(who);
      const list = await sameAnswer(b, "list_boards", []);
      const ids = (list.data as { id: string; name: string }[]).map((x) => x.id);
      for (const m of MEMBER_BOARDS) expect(ids, `${who} 메뉴`).not.toContain(m);
      expect(text(list)).not.toMatch(/사진첩|작업실|위시/);
      for (const m of MEMBER_BOARDS) {
        await sameAnswer(b, "get_board", [m], DENY);
        await sameAnswer(b, "list_posts", [m, {}], DENY);
      }
      await sameAnswer(b, "get_post", ["p-사진-all"], DENY);
    }
  },
  C2: async () => {
    for (const who of ["member1", "member2"] as const) {
      const b = await as(who);
      const list = await sameAnswer(b, "list_boards", []);
      expect((list.data as { id: string }[]).map((x) => x.id)).not.toContain("b-studio");
      expect((list.data as { id: string }[]).map((x) => x.id)).toContain("b-album"); // 멤버부터는 보여요
      await sameAnswer(b, "get_board", ["b-studio"], DENY);
      await sameAnswer(b, "list_posts", ["b-studio", { q: "작업" }], DENY);
      await sameAnswer(b, "get_post", ["p-작업-all"], DENY);
    }
  },
  C3: async () => {
    await setBoard("b-diary", { view: "co" });
    const b = await as("member1");
    await sameAnswer(b, "get_post", ["p-일기-all"], DENY); // 자기 글이어도 게시판이 먼저
    await sameAnswer(b, "list_posts", ["b-diary", { q: "일기" }], DENY);
    const list = await sameAnswer(b, "list_boards", []);
    expect((list.data as { id: string }[]).map((x) => x.id)).not.toContain("b-diary");
  },
  C4: async () => {
    for (const who of GUESTY) {
      const b = await as(who);
      const r = await sameAnswer(b, "get_post", ["p-일기-member"], DENY);
      for (const c of canariesOf("p-일기-member")) expect(text(r)).not.toContain(c);
      const list = await sameAnswer(b, "list_posts", ["b-diary", { all: true }]);
      const lock = rowsOf(list).find((x) => x.id === "p-일기-member");
      expect(lock).toEqual({ lock: "member", id: "p-일기-member", vis: "member" });
      for (const c of [...canariesOf("p-일기-member"), "멤버 댓글"]) expect(text(list)).not.toContain(c);
    }
  },
  "C5-a": async () => {
    for (const who of [...GUESTY, "member2", "co"] as const) {
      const b = await as(who);
      const r = await sameAnswer(b, "get_post", ["p-일기-pw"]);
      expect(r).toMatchObject({ ok: false, error: "locked", lock: { lock: "password", id: "p-일기-pw", vis: "password", title: "일기 비밀번호 글" } });
      expect(Object.keys((r as { lock: object }).lock).sort()).toEqual(["created_at", "id", "lock", "title", "vis"]);
      for (const c of [...canariesOf("p-일기-pw"), "비밀번호 글 댓글"]) expect(text(r)).not.toContain(c);
    }
  },
  C6: async () => {
    // 손님: 틀린 비밀번호 POSTPW_LOCK번 → 잠김(맞는 비밀번호도 거절). 가짜 문과 답이 같아요
    const g = await as("guest");
    for (let i = 1; i <= POSTPW_LOCK.tries; i++) {
      const r = await sameAnswer(g, "post_unlock", ["p-일기-pw", "wrong-pw"]);
      expect(r).toMatchObject({ ok: false, error: "blocked", left: POSTPW_LOCK.tries - i });
    }
    await sameAnswer(g, "post_unlock", ["p-일기-pw", FAKE_POST_PASSWORD], { ok: false, error: "blocked", reason: "locked", left: 0 });
    await sameAnswer(g, "get_post", ["p-일기-pw"]); // 여전히 잠금 줄
    // 다른 브라우저(다른 곳)의 손님은 자기 횟수로 — 맞히면 그 브라우저의 그 글만 열려요
    const other = new Browser();
    expect((await other.call("post_unlock", "p-일기-pw", FAKE_POST_PASSWORD)).body).toEqual({ ok: true, data: { id: "p-일기-pw" } });
    expect(other.passToken, "통과 쿠키").toMatch(/^[A-Za-z0-9_-]{43}$/);
    const opened = (await other.call("get_post", "p-일기-pw")).body;
    expect(opened).toMatchObject({ ok: true, data: { id: "p-일기-pw", open: true } });
    for (const c of canariesOf("p-일기-pw")) expect(text(opened)).toContain(c);
    expect((await other.call("get_post", "p-기록-pw")).body).toMatchObject({ ok: false, error: "locked" }); // 다른 비밀번호 글은 그대로
    expect((await g.call("get_post", "p-일기-pw")).body).toMatchObject({ ok: false, error: "locked" }); // 다른 브라우저는 그대로
    expect((await new Browser(other.ip).call("get_post", "p-일기-pw")).body).toMatchObject({ ok: false, error: "locked" }); // 같은 곳이어도 쿠키가 없으면
    // 목록에서도 그 브라우저만 그 글이 열린 줄로(가짜 문은 같은 탭의 통과표로 — 같은 답)
    const m = await as("member2");
    await sameAnswer(m, "post_unlock", ["p-일기-pw", FAKE_POST_PASSWORD], { ok: true, data: { id: "p-일기-pw" } });
    const after = await sameAnswer(m, "list_posts", ["b-diary", { all: true }]);
    expect(rowsOf(after).find((x) => x.id === "p-일기-pw")).toMatchObject({ open: true });
    await sameAnswer(m, "get_post", ["p-일기-pw"]);
    // DB에는 쿠키 글자가 아니라 지문만
    const [row] = await sql`select key_hash from app.post_passes limit 1`;
    expect(row!.key_hash).not.toBe(other.passToken);
  },
  C7: async () => {
    const hide = ["p-일기-private", "p-일기-owner-private", "p-일기-left-private"];
    for (const who of ["guest", "member2", "co"] as const) {
      const b = await as(who);
      for (const args of [{}, { q: "비공개" }, { tag: canariesOf("p-일기-private")[0] }, { sort: "name" }, { all: true }] as const) {
        const r = await sameAnswer(b, "list_posts", ["b-diary", args]);
        for (const id of hide) expect(idsOf(r)).not.toContain(id);
        for (const id of hide) for (const c of canariesOf(id)) expect(text(r), `${who} ${text(args)}`).not.toContain(c);
      }
      await sameAnswer(b, "get_post", ["p-일기-private"], NOTFOUND);
      const near = await sameAnswer(b, "get_post", ["p-일기-all"]);
      expect(text(near)).not.toContain("p-일기-private");
    }
  },
  C8: async () => {
    for (const who of ["co", "co2"] as const) {
      const b = await as(who, "all");
      for (const id of ["p-일기-owner-private", "p-일기-left-private", "p-사진-owner-private"]) {
        expect((await b.call("get_post", id)).body, `${who} ${id}`).toEqual(NOTFOUND);
        if (who === "co") await sameAnswer(b, "get_post", [id], NOTFOUND);
      }
      const list = (await b.call("list_posts", "b-diary", { all: true })).body;
      expect(idsOf(list)).not.toContain("p-일기-owner-private");
      expect(idsOf(list)).not.toContain("p-일기-left-private");
    }
  },
  C9: async () => {
    for (const who of ["guest", "member2", "co"] as const) {
      const b = await as(who);
      const three = await Promise.all(["p-일기-private", "p-일기-trashed", "p-없는-글-0000"].map((id) => b.call("get_post", id)));
      const shape = (x: (typeof three)[number]) => ({ status: x.status, body: x.body, headers: [...x.headers.entries()].filter(([k]) => k !== "set-cookie") });
      expect(shape(three[1]!), `${who} 휴지통 글`).toEqual(shape(three[0]!));
      expect(shape(three[2]!), `${who} 없는 글`).toEqual(shape(three[0]!));
      expect(three[0]!.body).toEqual(NOTFOUND);
      for (const id of ["p-일기-private", "p-일기-trashed", "p-없는-글-0000"]) await sameAnswer(b, "get_post", [id], NOTFOUND);
    }
  },
  C10: async () => {
    const b = await as("owner");
    for (const id of ["p-일기-private", "p-일기-left-private", "p-사진-private"]) {
      const r = await sameAnswer(b, "get_post", [id]);
      expect(r).toMatchObject({ ok: true, data: { id, open: true } });
    }
    const left = (await b.call("get_post", "p-일기-left-private")).body;
    expect(left).toMatchObject({ data: { author_id: null, author_name: null, author_is_owner: false } }); // 나간 멤버
  },
  C11: async () => {
    await setBoard("b-diary", { in_menu: false });
    const b = await as("guest");
    const r = await sameAnswer(b, "get_board", ["b-diary"]);
    expect(r).toMatchObject({ ok: true, data: { id: "b-diary", in_menu: false } });
    await sameAnswer(b, "list_posts", ["b-diary", {}]);
  },
  C12: async () => {
    const g = await as("guest");
    expect((await g.call("get_post", "p-일기-all")).body.ok).toBe(true);
    await setBoard("b-diary", { view: "member" });
    for (const who of ["guest", "pending"] as const) {
      const b = await as(who);
      await sameAnswer(b, "list_posts", ["b-diary", {}], DENY);
      await sameAnswer(b, "get_post", ["p-일기-all"], DENY);
    }
    expect((await g.call("get_post", "p-일기-all")).body).toEqual(DENY); // 열어 둔 브라우저도 다음 요청부터
  },
  C13: async () => {
    for (const who of ["guest", "member1", "co", "owner"] as const) {
      const b = await as(who);
      await sameAnswer(b, "get_post", ["p-old-1"], NOTFOUND);
      await sameAnswer(b, "get_board", ["b-old"], NOTFOUND);
      await sameAnswer(b, "list_posts", ["b-old", {}], NOTFOUND);
      const list = await sameAnswer(b, "list_boards", []);
      expect(text(list)).not.toContain("b-old");
    }
  },
  C14: async () => {
    const m = await as("member1");
    const seen = await m.call("list_posts", "b-diary", { all: true });
    const one = await m.call("get_post", "p-일기-member");
    expect(text(seen.body)).toContain("p-일기-member");
    for (const r of [seen, one]) expect(r.headers.get("cache-control")).toBe("private, no-store");
    const g = new Browser(m.ip); // 같은 곳(같은 와이파이)의 손님
    const again = await g.call("list_posts", "b-diary", { all: true });
    expect(again.headers.get("cache-control")).toBe("private, no-store");
    expect(rowsOf(again.body).find((x) => x.id === "p-일기-member")).toEqual({ lock: "member", id: "p-일기-member", vis: "member" });
    expect((await g.call("get_post", "p-일기-member")).body).toEqual(DENY);
    for (const c of canariesOf("p-일기-member")) expect(text(again.body)).not.toContain(c);
  },
  C15: async () => {
    // 글 · 게시판 주소의 화면은 서버가 그릴 때 글 내용을 싣지 않아요 — 제목은 화면이 "볼 수 있을 때만" 정해요(lib/shell/title.ts)
    const files: string[] = [];
    const walk = (d: string) => {
      for (const n of readdirSync(d)) {
        const p = join(d, n);
        if (statSync(p).isDirectory()) walk(p);
        else files.push(p);
      }
    };
    walk(join(ROOT, "app/b"));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/generateMetadata|export const metadata|openGraph|lib\/server|lib\/data\/server/);
    }
    const layout = readFileSync(join(ROOT, "app/layout.tsx"), "utf8");
    // 페이지 표시(meta)는 robots 하나뿐이에요(B14부터 검색 로봇 스위치를 따라 generateMetadata로) — 제목 · 미리보기 글은 0
    const meta = (layout.match(/export async function generateMetadata\(\)[^{]*\{([\s\S]*?)\n\}/)?.[1] ?? "").replace(/\/\/.*$/gm, "");
    expect(meta).toContain("robots");
    expect(meta).not.toMatch(/\btitle\s*:|openGraph|description\s*:/);
    const title = readFileSync(join(ROOT, "lib/shell/title.ts"), "utf8");
    expect(title).toContain("useDocTitle");
  },
  C16: async () => {
    const g = new Browser();
    const open = async () => (await g.call("get_post", "p-일기-pw")).body;
    expect((await g.call("post_unlock", "p-일기-pw", FAKE_POST_PASSWORD)).body.ok).toBe(true);
    expect((await open()).ok).toBe(true);
    // ① 쓴 사람이 비밀번호 · 공개 범위를 바꿈 = 판 번호가 올라감(쓰는 문은 B6 — 여기서는 DB에서 바로 올려요)
    await sql`update app.post_secrets set rev = rev + 1 where post_id = 'p-일기-pw'`;
    expect(await open()).toMatchObject({ ok: false, error: "locked" });
    expect(rowsOf((await g.call("list_posts", "b-diary", { all: true })).body).find((x) => x.id === "p-일기-pw")).toMatchObject({ lock: "password" });
    expect((await g.call("post_unlock", "p-일기-pw", FAKE_POST_PASSWORD)).body.ok).toBe(true);
    expect((await open()).ok).toBe(true);
    // ② POSTPW_OPEN이 지남
    await sql`update app.post_passes set until = now() - interval '1 second'`;
    expect(await open()).toMatchObject({ ok: false, error: "locked" });
    expect((await g.call("post_unlock", "p-일기-pw", FAKE_POST_PASSWORD)).body.ok).toBe(true);
    // ③ 로그아웃하면 그 브라우저의 통과표 · 쿠키를 지워요(X1-80)
    const out = await g.call("sign_out", null);
    expect(out.headers.getSetCookie().some((c) => c.startsWith("__Host-v2p=;") && c.includes("Max-Age=0"))).toBe(true);
    expect(g.passToken).toBeNull();
    expect(await open()).toMatchObject({ ok: false, error: "locked" });
    expect(await sql`select 1 from app.post_passes`).toHaveLength(0);
  },

  D1: async () => {
    for (const who of GUESTY) {
      const b = await as(who);
      for (const board of ["b-diary", "b-pair", "b-card", "b-session", "b-memo"]) {
        const r = await sameAnswer(b, "list_posts", [board, { all: true }]);
        for (const row of rowsOf(r).filter((x) => x.lock === "member")) expect(Object.keys(row).sort(), `${who} ${board}`).toEqual(["id", "lock", "vis"]);
      }
    }
  },
  D2: async () => {
    for (const who of [...GUESTY, "member2"] as const) {
      const b = await as(who);
      for (const board of ["b-diary", "b-pair", "b-card", "b-session", "b-memo"]) {
        const r = await sameAnswer(b, "list_posts", [board, { all: true }]);
        const locks = rowsOf(r).filter((x) => x.lock === "password");
        expect(locks.length, `${who} ${board}`).toBeGreaterThan(0);
        for (const row of locks) expect(Object.keys(row).sort()).toEqual(["created_at", "id", "lock", "title", "vis"]);
        for (const c of canariesOf(board === "b-diary" ? "p-일기-pw" : board === "b-card" ? "p-카드-pw" : "p-세션-pw")) expect(text(r)).not.toContain(c);
      }
    }
  },
  D3: async () => {
    for (const who of [...GUESTY, "member2"] as const) {
      const b = await as(who);
      const r = await sameAnswer(b, "list_posts", ["b-log", { all: true }]);
      expect(rowsOf(r).filter((x) => x.lock)).toEqual([]);
      expect((r.data as { all: number }).all).toBe(rowsOf(r).length);
      expect(idsOf(r)).not.toContain("p-기록-private");
    }
  },
  D4: async () => {
    const boards = ["b-diary", "b-log", "b-album", "b-studio", "b-pair", "b-card", "b-todo", "b-session", "b-memo", "b-wish", "b-old", "b-link", "b-없음"];
    const inputs = [{}, { page: 2 }, { q: "글" }, { tag: "산책" }, { sort: "name" }, { sort: "old", device: "mobile" }, { status: "done" }, { todo: "done" }, { all: true }];
    for (const who of ["guest", "member2", "co", "owner"] as const) {
      const b = await as(who, "all");
      for (const board of boards) for (const args of inputs) await sameAnswer(b, "list_posts", [board, args]);
    }
  },
  D5: async () => {
    for (const who of ["guest", "member2"] as const) {
      const b = await as(who);
      const r = await sameAnswer(b, "list_posts", ["b-diary", {}]);
      const tags = (r.data as { tags: { name: string }[] }).tags.map((t) => t.name);
      const hidden = (who === "guest" ? ["p-일기-member", "p-일기-pw", "p-일기-private"] : ["p-일기-pw", "p-일기-private"]).flatMap(canariesOf);
      for (const c of hidden) expect(tags, `${who} 태그`).not.toContain(c);
      for (const id of ["p-일기-pw", "p-일기-private"]) {
        const tag = getDb().posts.find((p) => p.id === id)!.tags[0]!;
        const byTag = await sameAnswer(b, "list_posts", ["b-diary", { tag }]);
        expect(rowsOf(byTag)).toEqual([]);
      }
    }
  },
  D6: async () => {
    for (const who of ["guest", "member2"] as const) {
      const b = await as(who);
      const byTitle = await sameAnswer(b, "list_posts", ["b-diary", { q: "일기 비밀번호" }]);
      expect(rowsOf(byTitle)).toEqual([expect.objectContaining({ lock: "password", id: "p-일기-pw" })]);
      for (const c of canariesOf("p-일기-pw")) expect(rowsOf(await sameAnswer(b, "list_posts", ["b-diary", { q: c }]))).toEqual([]);
      expect(rowsOf(await sameAnswer(b, "list_posts", ["b-diary", { q: "비밀번호를 푼 사람만" }]))).toEqual([]); // 본문의 말
    }
    // 쓴 사람은 본문으로도 찾아요(되는 것도)
    const me = await as("member1");
    expect(idsOf(await sameAnswer(me, "list_posts", ["b-diary", { q: "비밀번호를 푼 사람만" }]))).toEqual(["p-일기-pw"]);
  },
  D7: async () => {
    for (const who of GUESTY) {
      const b = await as(who);
      expect(rowsOf(await sameAnswer(b, "list_posts", ["b-diary", { q: "멤버 글" }]))).toEqual([]);
    }
  },
  D8: async () => {
    for (const who of ["member2", "co"] as const) {
      const b = await as(who);
      for (const q of ["비공개", "주인만", ...canariesOf("p-일기-private")]) {
        const f = await sameAnswer(b, "find_posts", [{ q }]);
        expect(text(f)).not.toMatch(/p-일기-private|p-일기-owner-private|p-일기-left-private/);
        const l = await sameAnswer(b, "list_posts", ["b-diary", { q }]);
        expect(idsOf(l)).not.toContain("p-일기-private");
      }
      await sameAnswer(b, "find_posts", [{ ids: ["p-일기-private", "p-일기-all", "p-일기-pw"] }]);
      expect((await b.call("find_posts", { ids: ["p-일기-private"] })).body).toEqual({ ok: true, data: [] });
    }
    // 손님 · 승인 대기는 찾는 창을 못 써요(글을 쓰는 사람만)
    for (const who of ["guest", "pending"] as const) await sameAnswer(await as(who), "find_posts", [{ q: "일기" }], DENY);
  },
  D9: async () => {
    for (const who of ["guest", "member2"] as const) {
      const b = await as(who);
      for (const id of ["p-일기-all", "p-diary-extra-1", "p-diary-extra-9"]) {
        const r = await sameAnswer(b, "get_post", [id]);
        const d = r.data as { prev: { id: string } | null; next: { id: string } | null };
        const skip = ["p-일기-pw", "p-일기-private", "p-일기-owner-private", "p-일기-left-private", "p-일기-trashed", ...(who === "guest" ? ["p-일기-member"] : [])];
        for (const n of [d.prev, d.next]) if (n) expect(skip, `${who} ${id}`).not.toContain(n.id);
      }
    }
  },
  D10: async () => {
    for (const who of GUESTY) {
      const b = await as(who);
      for (const board of ["b-session", "b-card", "b-pair"]) {
        const r = await sameAnswer(b, "list_posts", [board, { all: true }]);
        for (const row of rowsOf(r).filter((x) => x.lock)) expect(text(row)).not.toMatch(/"(img|cover|file|data|face|thumb)"/);
      }
    }
    const m = await as("member2");
    const album = await sameAnswer(m, "list_posts", ["b-album", { all: true }]);
    const locks = rowsOf(album).filter((x) => x.lock);
    expect(locks.length).toBeGreaterThan(0);
    for (const row of locks) expect(text(row)).not.toMatch(/"(img|cover|file|data|group_ids|thumb)"/);
  },
  D11: async () => {
    for (const who of ["guest", "member2"] as const) {
      const b = await as(who);
      expect(rowsOf(await sameAnswer(b, "list_posts", ["b-log", { q: "기록 비밀번호" }]))).toEqual([]);
    }
    expect(idsOf(await sameAnswer(await as("owner"), "list_posts", ["b-log", { q: "기록 비밀번호" }]))).toEqual(["p-기록-pw"]);
  },
  D13: async () => {
    const g = await as("guest");
    expect(idsOf(await sameAnswer(g, "list_posts", ["b-diary", { q: "은행잎" }]))).toContain("p-일기-all"); // 본문의 말
    expect(idsOf(await sameAnswer(g, "list_posts", ["b-diary", { q: "맑음 3" }]))).toEqual(["p-diary-extra-3"]);
    const m = await as("member2");
    expect(idsOf(await sameAnswer(m, "list_posts", ["b-diary", { q: "멤버에게만" }]))).toEqual(["p-일기-member"]); // 멤버 공개 글은 멤버에게 본문으로
    const o = await as("owner");
    expect(idsOf(await sameAnswer(o, "list_posts", ["b-diary", { q: canariesOf("p-일기-pw")[0] }]))).toEqual(["p-일기-pw"]);
  },
  D14: async () => {
    const co = await as("co", "all");
    const a = await sameAnswer(co, "board_admin_list", []);
    const diary = (a.data as { id: string; count: number }[]).find((x) => x.id === "b-diary")!;
    const o = await as("owner");
    const b = await sameAnswer(o, "board_admin_list", []);
    const diaryO = (b.data as { id: string; count: number }[]).find((x) => x.id === "b-diary")!;
    expect(diaryO.count - diary.count, "공동 작성자에게는 남의 비공개 글 셋(멤버 1 · 주인 · 나간 멤버) + 안 푼 비밀번호 글이 안 세져요").toBe(4);
    expect((a.data as { id: string }[]).map((x) => x.id)).not.toContain("b-old");
    // 게시판을 지울 때 알려 주는 글 수도 같은 셈(가짜 문도 공동 작성자로 다시 갈아입고)
    fakeAs("co");
    const del = await sameAnswer(co, "board_delete", ["b-diary"]);
    expect(del).toEqual({ ok: true, data: { count: diary.count } });
  },

  B2: async () => {
    for (const who of ["guest", "member1", "co", "owner"] as const) {
      const b = await as(who, "all");
      for (const board of ["b-diary", "b-card", "b-memo"]) {
        const r = await sameAnswer(b, "list_posts", [board, { all: true }]);
        for (const id of LOGIN_IDS) expect(text(r), `${who} ${board}`).not.toContain(`"${id}"`);
        for (const row of rowsOf(r).filter((x) => !x.lock)) expect(Object.keys(row)).not.toEqual(expect.arrayContaining(["author_login", "author_role", "login_id"]));
      }
    }
    const o = await as("owner");
    const r = await sameAnswer(o, "list_posts", ["b-diary", { all: true }]);
    expect(rowsOf(r).find((x) => x.id === "p-일기-left-private")).toMatchObject({ author_id: null, author_name: null });
    expect(rowsOf(r).find((x) => x.id === "p-diary-extra-1")).toMatchObject({ author_is_owner: true });
  },
  "A14-b": async () => {
    const o = await as("owner");
    await sameAnswer(o, "board_create", [{ name: "세계", kind: "world" }], { ok: false, error: "invalid", fields: ["kind"] });
    const r = await sameAnswer(o, "board_update", ["b-diary", { kind: "world" }]);
    expect(r).toMatchObject({ ok: false, error: "invalid" });
    expect((await sql`select count(*)::int as n from app.boards where kind = 'world'`)[0]!.n).toBe(0);
  },
  "R20-b": async () => {
    const ip = "203.0.113.77";
    const tries = Array.from({ length: 100 }, (_, i) => new Browser(ip).call("post_unlock", "p-일기-pw", i === 50 ? FAKE_POST_PASSWORD : `wrong-${i}`));
    const got = await Promise.all(tries);
    const answers = got.map((g) => g.body);
    const compared = answers.filter((a) => a.ok || a.reason === "wrong");
    expect(compared.length, "실제로 견줘 본 수").toBeLessThanOrEqual(POSTPW_LOCK.tries);
    expect(answers.filter((a) => a.ok).length + answers.filter((a) => a.reason === "locked").length + answers.filter((a) => a.reason === "wrong").length).toBe(100);
    expect(answers.filter((a) => a.reason === "locked").length).toBeGreaterThanOrEqual(100 - POSTPW_LOCK.tries);
  },

  "I1-b": async () => {
    for (const who of ["guest", "pending", "rejected", "world_only", "member1"] as const) {
      const b = await as(who);
      const before = await boardsNow();
      for (const [door, args] of CONTROL) await sameAnswer(b, door, args, DENY);
      expect(await boardsNow(), `${who} — 아무것도 안 바뀜`).toEqual(before);
    }
  },
  "I1-c": async () => {
    for (const who of ["guest", "member1"] as const) await sameAnswer(await as(who), "board_order", [["b-link", "b-diary"]], DENY);
  },
  "I1-d": async () => {
    for (const who of ["guest", "member1"] as const) await sameAnswer(await as(who), "link_create", [{ name: "링크", url: "https://example.org" }], DENY);
  },
  "I1-e": async () => {
    for (const who of ["guest", "member1"] as const) await sameAnswer(await as(who), "link_delete", ["b-link"], DENY);
    expect(await sql`select 1 from app.boards where id = 'b-link'`).toHaveLength(1);
  },
  "I3-boards": async () => {
    const co = await as("co", "except:boards");
    const before = await boardsNow();
    for (const [door, args] of CONTROL) await sameAnswer(co, door, args, DENY);
    expect(await boardsNow()).toEqual(before);
    expect((await co.call("member_list")).body.ok, "다른 스위치의 문은 됨").toBe(true);
  },
  "I3-perm": async () => {
    const co = await as("co", "except:perm");
    await sameAnswer(co, "board_update", ["b-diary", { view: "member" }], DENY);
    await sameAnswer(co, "board_update", ["b-diary", { show_pw: "hide" }], DENY);
    await sameAnswer(co, "board_delete", ["b-diary"], DENY);
    const ok = await sameAnswer(co, "board_update", ["b-diary", { name: "일기장" }]);
    expect(ok).toMatchObject({ ok: true, data: { name: "일기장", view: "all" } });
  },
  "I3-x-perm": async () => {
    const co = await as("co", "only:perm");
    await sameAnswer(co, "board_update", ["b-diary", { view: "member" }], DENY);
    await sameAnswer(co, "board_delete", ["b-diary"], DENY);
    expect((await sql`select view, deleted_at from app.boards where id = 'b-diary'`)[0]).toEqual({ view: "all", deleted_at: null });
  },
  "I4-b": async () => {
    const co = await as("co", "except:boards");
    await sameAnswer(co, "board_look", ["b-diary", { colors: { mode: "theme" }, back: { mode: "theme", img: null } }], DENY);
    await sameAnswer(co, "get_board", ["b-diary"]); // 보기는 그대로 돼요
  },
};

describe("정답지 — B4 줄(서버 문 · 가짜 문)", () => {
  const lines = SHEET.filter((l) => l.since === "B4" && !l.via.includes("inner"));

  it("B4에서 켠 줄마다 해 보는 일이 있고, 해 보는 일마다 정답지 줄이 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(lines.map((l) => l.id).sort());
  });

  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!());
});

describe("되는 쪽(B4) — 서버 문과 가짜 문이 같은 답", () => {
  it("사람마다 · 글마다 글 한 편의 답이 같아요(열림 · 잠김 · 권한 없음 · 없음)", async () => {
    const ids = [...getDb().posts.map((p) => p.id), "p-없는-글"];
    for (const who of ["guest", "pending", "member1", "member2", "co", "owner"] as const) {
      const b = await as(who, "all");
      for (const id of ids) await sameAnswer(b, "get_post", [id]);
    }
  });

  it("사람마다 게시판 목록 · 게시판 하나 · 제어판 게시판 목록의 답이 같아요", async () => {
    for (const who of ["guest", "pending", "world_only", "member1", "co", "owner"] as const) {
      const b = await as(who, "all");
      await sameAnswer(b, "list_boards", []);
      for (const id of getDb().boards.map((x) => x.id)) await sameAnswer(b, "get_board", [id]);
      await sameAnswer(b, "board_admin_list", []);
    }
  });

  it("주인: 만들기 · 링크 · 고치기 · 순서 · 꾸밈 · 지우기 — 답 · 관리 기록이 가짜 문과 같아요", async () => {
    const o = await as("owner");
    const before = (await sql`select coalesce(max(id), 0)::int as n from app.audit_log`)[0]!.n as number;
    const [mk, mkF] = await both(o, "board_create", { name: "새 게시판", kind: "memo" });
    expect(mk.ok && mkF.ok).toBe(true);
    const sid = (mk.data as { id: string }).id;
    const fid = (mkF.data as { id: string }).id;
    const strip = (r: R) => norm({ ...r, data: { ...(r.data as object), id: "x", ord: 0 } });
    expect(strip(mk)).toEqual(strip(mkF));
    await sameAnswer(o, "board_create", [{ name: " 새 게시판 ", kind: "posting" }], { ok: false, error: "invalid", fields: ["name_taken"] });
    await sameAnswer(o, "board_create", [{ name: "일기", kind: "posting" }], { ok: false, error: "invalid", fields: ["name_taken"] });
    const [ln, lnF] = await both(o, "link_create", { name: "새 링크", url: "https://example.org/a", new_tab: false });
    expect(strip(ln)).toEqual(strip(lnF));
    await sameAnswer(o, "link_create", [{ name: "나쁜 링크", url: "javascript:alert(1)" }], { ok: false, error: "invalid", fields: ["url"] });
    // 이름 · 권한 고치기(권한 칸이 실제로 바뀐 때만 관리 기록)
    const u1 = (await o.call("board_update", sid, { name: "메모장", view: "member", show_pw: "hide" })).body;
    const u1F = await fake("board_update", fid, { name: "메모장", view: "member", show_pw: "hide" });
    expect(strip(u1)).toEqual(strip(u1F));
    expect((await o.call("board_update", sid, { view: "member" })).body.ok).toBe(true); // 같은 값 = 기록 없음
    await fake("board_update", fid, { view: "member" });
    await sameAnswer(o, "board_update", ["b-diary", { list_theme: "thumb", per_pc: 12 }]);
    await sameAnswer(o, "board_update", ["b-link", { url: "https://example.net" }]);
    await sameAnswer(o, "board_update", ["b-diary", { name: "기록" }], { ok: false, error: "invalid", fields: ["name_taken"] });
    // 꾸밈: 색 · 바탕은 됨 · 새 사진 붙이기는 B5부터(가짜 문은 그 사진이 내가 올린 떠도는 그림인지 봐요 — 여기선 없는 번호)
    await sameAnswer(o, "board_look", ["b-diary", { colors: { mode: "theme" }, back: { mode: "theme", img: null } }]);
    await sameAnswer(o, "board_look", ["b-diary", { colors: { mode: "theme" }, back: { mode: "photo", img: { file: "f-없음" } } }]);
    // 순서: 메뉴 전부를 새 차례로
    const live = ((await o.call("board_admin_list")).body.data as { id: string }[]).map((x) => x.id);
    const order = [...live].reverse();
    expect((await o.call("board_order", order)).body).toEqual({ ok: true, data: { done: true } });
    const after = ((await o.call("list_boards")).body.data as { id: string }[]).map((x) => x.id);
    expect(after).toEqual(order);
    await sameAnswer(o, "board_order", [order.slice(1)], { ok: false, error: "invalid", fields: ["ids"] });
    // 지우기 · 링크 지우기
    expect((await o.call("board_delete", sid)).body).toEqual({ ok: true, data: { count: 0 } });
    await fake("board_delete", fid);
    expect((await o.call("link_delete", (ln.data as { id: string }).id)).body.ok).toBe(true);
    expect((await o.call("get_board", sid)).body).toEqual(NOTFOUND);
    const server = (await sql`select action, target_label, meta from app.audit_log where id > ${before} order by id`).map((r) => [r.action, r.target_label, r.meta]);
    const fakeLog = getDb().audit_log.map((r) => [r.action, r.target_label, r.meta]);
    expect(server).toEqual(fakeLog);
    expect(server.map((r) => r[0])).toEqual(["board.create", "board.perm", "board.delete"]);
    expect(server[1]![2]).toEqual({ fields: ["view", "show_pw"] });
  });

  it("둘이 동시에 같은 이름의 게시판을 만들면 한쪽만 · 메뉴가 꽉 차면 막혀요", async () => {
    const [a, b] = [await as("owner"), await as("co", "all")];
    const two = await Promise.all([a.call("board_create", { name: "같은 이름", kind: "posting" }), b.call("board_create", { name: "같은 이름", kind: "album" })]);
    expect(two.map((r) => r.body.ok).sort()).toEqual([false, true]);
    expect(two.find((r) => !r.body.ok)!.body).toEqual({ ok: false, error: "invalid", fields: ["name_taken"] });
    expect((await sql`select count(*)::int as n from app.boards where name = '같은 이름'`)[0]!.n).toBe(1);
  });

  it("글 비밀번호 풀기: 없는 글 · 남의 비공개 글 · 비밀번호 글이 아닌 글은 잠김이 아니라 없음 · 권한 없음(가짜 문과 같은 차례)", async () => {
    const g = await as("guest");
    await sameAnswer(g, "post_unlock", ["p-일기-private", "123456"], NOTFOUND);
    await sameAnswer(g, "post_unlock", ["p-없는-글", "123456"], NOTFOUND);
    await sameAnswer(g, "post_unlock", ["p-사진-pw", "123456"], DENY); // 게시판을 못 봄
    await sameAnswer(g, "post_unlock", ["p-일기-all", "123456"], { ok: true, data: { id: "p-일기-all" } }); // 이미 열림
    const me = await as("member1");
    await sameAnswer(me, "post_unlock", ["p-일기-pw", "wrong"], { ok: true, data: { id: "p-일기-pw" } }); // 쓴 사람은 이미 열림
  });
});

describe("예산(24 문서 5-1) — B4의 화면 · 첫 실측", () => {
  it("게시판 목록 화면 · 글 보기 화면 · 비밀번호 풀기 버튼이 예산 안이에요", async () => {
    const b = await as("member1");
    const m = doorMeter();
    metering = m;
    // 게시판 목록 화면: 지금 보는 사람 · 홈 · 메뉴(게시판 목록) · 게시판 · 글 목록
    for (const [name, args] of [["get_viewer", []], ["get_home", []], ["list_boards", []], ["get_board", ["b-diary"]], ["list_posts", ["b-diary", {}]]] as const) await b.call(name, ...args);
    const list = { ...m.used };
    m.reset();
    for (const [name, args] of [["get_post", ["p-일기-all"]]] as const) await b.call(name, ...args);
    const post = { ...m.used };
    m.reset();
    await new Browser().call("post_unlock", "p-일기-pw", FAKE_POST_PASSWORD);
    const unlock = { ...m.used };
    metering = null;
    console.log(
      `[예산 B4] 목록 화면: 호출 ${list.calls}번 · DB 물음 ${list.queries}번 · DB에서 ${(list.dbBytes / KB).toFixed(1)}KB · 브라우저로 ${(list.outBytes / KB).toFixed(1)}KB` +
        ` / 글 보기: 호출 ${post.calls}번 · DB 물음 ${post.queries}번 · DB에서 ${(post.dbBytes / KB).toFixed(1)}KB · 브라우저로 ${(post.outBytes / KB).toFixed(1)}KB` +
        ` / 비밀번호 풀기: 호출 ${unlock.calls}번 · DB 물음 ${unlock.queries}번`,
    );
    expect(overBudget(list, BUDGET.screen, "목록 화면")).toEqual([]);
    expect(overBudget(post, BUDGET.screen, "글 보기")).toEqual([]);
    expect(overBudget(unlock, BUDGET.action, "비밀번호 풀기")).toEqual([]);
  });
});
