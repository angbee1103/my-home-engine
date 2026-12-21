import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { BOARDS, CANARY, FAKE_POST_PASSWORD, PEOPLE, buildSeed } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, setSession, writeRaw } from "@/lib/data/fake/store";
import { LOCAL_KEYS } from "@/lib/config/keys";
import { MEMO_PIN_MAX, TODO_LINKS } from "@/lib/config/limits";
import { plainText } from "@/lib/richtext/blocks";
import { boldBlocks } from "@/lib/data/fake/seedMemoTodo";
import { readMemo } from "@/lib/data/memo";
import { readTodo, checkTodoLinks } from "@/lib/data/todo";
import type { ListRow, PostItem, Result } from "@/lib/data/types";

/**
 * F9 — 메모형(타래 · 낱장 · 이어 쓰기 · 완결 막힘 · 맨 앞 고정) · 투두/위시형(넣기 · 체크 · 완료 · 고치기)의 가짜 문.
 * D4 4-3 · 4-6 · D2 8장 · D7 E1 · E10 · E11 · E12의 "화면 쪽" 절반이에요(서버 쪽은 백엔드 때 같은 줄로).
 */

type Who = "guest" | keyof typeof PEOPLE;
function as(who: Who) {
  setSession({ id: who === "guest" ? null : PEOPLE[who], keepLogin: false });
  clearPasses();
}
const ok = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(`실패: ${JSON.stringify(r)}`);
  return r.data;
};
const isOpen = (r: ListRow): r is PostItem => !("lock" in r);
const MEMO = "b-memo";
const WISH = "b-wish";
const first = (text: string) => ({ body: boldBlocks(text), photos: [], bg: null });
const entry = first;

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("메모 목록 (list_posts · D4 4-3)", () => {
  it("맨 앞 고정 타래는 문에서 맨 앞으로 · pins로 알려요", async () => {
    const r = ok(await door.list_posts(MEMO));
    const rows = r.rows.filter(isOpen);
    expect(rows[0]!.id).toBe("p-memo-walk");
    expect(rows[0]!.pinned).toBe(true);
    expect(r.pins).toBeGreaterThanOrEqual(1);
  });

  it("상태로 거르기(진행 중 · 완결) — 잠금 줄은 거를 때 빠져요", async () => {
    const done = ok(await door.list_posts(MEMO, { status: "done" }));
    expect(done.rows.every((x) => isOpen(x) && x.id === "p-memo-done")).toBe(true);
    const open = ok(await door.list_posts(MEMO, { status: "open" }));
    expect(open.rows.some((x) => isOpen(x) && x.id === "p-memo-done")).toBe(false);
    expect(open.rows.some((x) => !isOpen(x))).toBe(false);
  });

  it("타래마다 낱장 수 · 마지막 때를 알려요(못 읽는 타래는 잠금 줄 — 수 없음)", async () => {
    const r = ok(await door.list_posts(MEMO, { all: true }));
    const walk = r.rows.find((x) => x.id === "p-memo-walk") as PostItem;
    expect(walk.memo?.count).toBe(4);
    const lock = r.rows.find((x) => x.id === "p-memo-winter");
    expect(lock && "lock" in lock).toBe(true);
    expect(Object.keys(lock!).sort()).toEqual(["id", "lock", "vis"]);
  });
});

describe("낱장 읽기 (list_memo_entries · D7 E1)", () => {
  it("손님: 멤버 공개 타래의 낱장은 하나도 안 받아요(카나리아 없음)", async () => {
    const r = await door.list_memo_entries("p-memo-winter");
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toMatch(new RegExp(CANARY));
  });

  it("비밀번호 타래: 비밀번호를 넣기 전에는 권한 없음 · 넣은 뒤에 받아요", async () => {
    const before = await door.list_memo_entries("p-memo-pw");
    expect(before.ok === false && before.error).toBe("forbidden");
    ok(await door.post_unlock("p-memo-pw", FAKE_POST_PASSWORD));
    expect(ok(await door.list_memo_entries("p-memo-pw")).length).toBeGreaterThan(0);
  });

  it("비공개 타래: 쓴 사람 · 주인만(공동 작성자 · 다른 멤버는 없는 것처럼)", async () => {
    as("member1");
    expect((await door.list_memo_entries("p-memo-private")).ok).toBe(true);
    as("owner");
    expect((await door.list_memo_entries("p-memo-private")).ok).toBe(true);
    for (const who of ["co", "member2", "world", "pending", "guest"] as const) {
      as(who);
      const r = await door.list_memo_entries("p-memo-private");
      expect(r.ok, who).toBe(false);
      expect(JSON.stringify(r)).not.toMatch(new RegExp(CANARY));
    }
  });

  it("낱장은 쓴 때 차례 · 첫 메모 표시 · 굵게만", async () => {
    const list = ok(await door.list_memo_entries("p-memo-walk"));
    expect(list[0]!.first).toBe(true);
    expect(list.slice(1).every((e) => !e.first)).toBe(true);
    const times = list.map((e) => e.created_at);
    expect([...times].sort()).toEqual(times);
  });
});

describe("새 메모 · 타래 고치기 (memo_create · memo_update)", () => {
  it("멤버가 새 메모를 쓰면 첫 메모가 낱장 하나 · 쓴 사람은 문이 정해요", async () => {
    as("member2");
    const { id } = ok(await door.memo_create(MEMO, { title: "새 타래", tags: ["산책"], vis: "all", first: first("첫 줄 **굵게**"), author_id: PEOPLE.owner } as never));
    const list = ok(await door.list_memo_entries(id));
    expect(list).toHaveLength(1);
    expect(list[0]!.author_id).toBe(PEOPLE.member2);
    expect(getDb().posts.find((p) => p.id === id)!.author_id).toBe(PEOPLE.member2);
  });

  it("태그는 하나까지 · 첫 메모가 비면 안 돼요", async () => {
    as("member1");
    const two = await door.memo_create(MEMO, { title: "태그 둘", tags: ["가", "나"], vis: "all", first: first("내용") });
    expect(two.ok === false && two.error).toBe("invalid");
    const empty = await door.memo_create(MEMO, { title: "빈 메모", vis: "all", first: first("") });
    expect(empty.ok === false && empty.error).toBe("invalid");
  });

  it("손님 · 승인 대기는 새 메모를 못 써요", async () => {
    for (const who of ["guest", "pending"] as const) {
      as(who);
      const r = await door.memo_create(MEMO, { title: "x", vis: "all", first: first("x") });
      expect(r.ok, who).toBe(false);
    }
  });

  it(`맨 앞 고정은 게시판마다 ${MEMO_PIN_MAX}개까지(pin_full)`, async () => {
    as("member1");
    const have = getDb().posts.filter((p) => p.board_id === MEMO && p.pinned && !p.deleted_at).length;
    for (let i = have; i < MEMO_PIN_MAX; i++) ok(await door.memo_create(MEMO, { title: `고정 ${i}`, vis: "all", pinned: true, first: first("x") }));
    const over = await door.memo_create(MEMO, { title: "하나 더", vis: "all", pinned: true, first: first("x") });
    expect(over.ok === false && over.error).toBe("blocked");
    const mine = ok(await door.memo_create(MEMO, { title: "고정 안 함", vis: "all", first: first("x") }));
    const up = await door.memo_update(mine.id, { pinned: true });
    expect(up.ok === false && up.error).toBe("blocked");
  });

  it("F23 나-07: 고정 수는 보는 사람이 읽을 수 있는 타래만 세요 — 목록의 (N/4)와 문이 같은 숫자", async () => {
    as("member2");
    const base = ok(await door.list_posts(MEMO)).pins ?? 0;
    for (let i = base; i < MEMO_PIN_MAX; i++) ok(await door.memo_create(MEMO, { title: `남의 비공개 고정 ${i}`, vis: "private", pinned: true, first: first("x") }));
    as("member1");
    const mineSees = ok(await door.list_posts(MEMO)).pins ?? 0;
    expect(mineSees).toBeLessThan(MEMO_PIN_MAX);
    // 화면에 (N/4)로 보이면 고정할 수 있어요 — 못 보는 고정 때문에 막히지 않아요
    for (let i = mineSees; i < MEMO_PIN_MAX; i++) ok(await door.memo_create(MEMO, { title: `내 고정 ${i}`, vis: "all", pinned: true, first: first("x") }));
    expect(ok(await door.list_posts(MEMO)).pins).toBe(MEMO_PIN_MAX);
    const over = await door.memo_create(MEMO, { title: "하나 더", vis: "all", pinned: true, first: first("x") });
    expect(over.ok === false && over.error).toBe("blocked");
  });

  it("타래 고치기(제목 · 상태 · 고정)는 시작한 사람만 — 주인도 남의 타래는 못 고쳐요(D3 12장 5번)", async () => {
    as("member2");
    const r = await door.memo_update("p-memo-walk", { title: "바꿈" });
    expect(r.ok).toBe(false);
    as("owner");
    expect((await door.memo_update("p-memo-walk", { status: "done" })).ok).toBe(false);
    as("member1");
    ok(await door.memo_update("p-memo-walk", { status: "done" }));
    expect(readMemo(getDb().posts.find((p) => p.id === "p-memo-walk")!.data).status).toBe("done");
  });
});

describe("이어 쓰기 · 낱장 (memo_append · entry_update · entry_delete · D7 E10 · E11 · E12)", () => {
  it("완결한 타래에는 못 이어 써요(막힘 memo_done)", async () => {
    as("member1");
    const r = await door.memo_append("p-memo-done", entry("더 쓰기"));
    expect(r.ok === false && r.error === "blocked" && r.reason).toBe("memo_done");
  });

  it("이어 쓰면 맨 끝에 붙고 검색에도 걸려요", async () => {
    as("member2");
    const { id } = ok(await door.memo_append("p-memo-walk", entry("새로 이은 낱장 반딧불")));
    const list = ok(await door.list_memo_entries("p-memo-walk"));
    expect(list.at(-1)!.id).toBe(id);
    const found = ok(await door.list_posts(MEMO, { q: "반딧불" }));
    expect(found.rows.some((x) => x.id === "p-memo-walk")).toBe(true);
  });

  it("손님은 이어 쓸 수 없어요", async () => {
    const r = await door.memo_append("p-memo-walk", entry("손님"));
    expect(r.ok).toBe(false);
  });

  it("낱장 고치기는 쓴 사람만 — 주인도 남의 낱장은 못 고쳐요", async () => {
    const list = ok(await door.list_memo_entries("p-memo-walk"));
    const m2 = list.find((e) => e.author_id === PEOPLE.member2)!;
    as("owner");
    expect((await door.memo_entry_update(m2.id, { body: boldBlocks("주인이 고침") })).ok).toBe(false);
    as("member2");
    ok(await door.memo_entry_update(m2.id, { body: boldBlocks("내가 고침") }));
    const after = ok(await door.list_memo_entries("p-memo-walk")).find((e) => e.id === m2.id)!;
    expect(plainText(after.body)).toBe("내가 고침");
    expect(after.edited).toBe(true);
  });

  it("첫 메모는 따로 못 지워요 · 주인은 멤버 낱장을 지울 수 있고 되살릴 수 있어요", async () => {
    const list = ok(await door.list_memo_entries("p-memo-walk"));
    as("member1");
    expect((await door.memo_entry_delete(list[0]!.id)).ok).toBe(false);
    const m2 = list.find((e) => e.author_id === PEOPLE.member2)!;
    as("owner");
    ok(await door.memo_entry_delete(m2.id));
    expect(ok(await door.list_memo_entries("p-memo-walk")).some((e) => e.id === m2.id)).toBe(false);
    ok(await door.trash_restore([m2.id]));
    expect(ok(await door.list_memo_entries("p-memo-walk")).some((e) => e.id === m2.id)).toBe(true);
  });

  it("공동 작성자는 주인의 낱장을 못 지워요 · 다른 멤버는 남의 낱장을 못 지워요", async () => {
    const list = ok(await door.list_memo_entries("p-memo-walk"));
    const own = list.find((e) => e.author_id === PEOPLE.owner)!;
    const m2 = list.find((e) => e.author_id === PEOPLE.member2)!;
    as("co");
    expect((await door.memo_entry_delete(own.id)).ok).toBe(false);
    ok(await door.memo_entry_delete(m2.id));
    as("member1");
    const m1Other = list.find((e) => e.author_id === PEOPLE.owner)!;
    expect((await door.memo_entry_delete(m1Other.id)).ok).toBe(false);
  });

  it("못 읽는 타래의 낱장 번호로는 고치기 · 지우기 다 없는 것처럼", async () => {
    as("member1");
    const priv = getDb().memo_entries.find((e) => e.post_id === "p-memo-private")!;
    as("co");
    expect((await door.memo_entry_update(priv.id, { body: boldBlocks("x") })).ok === false).toBe(true);
    const r = await door.memo_entry_delete(priv.id);
    expect(r.ok === false && r.error).toBe("notfound");
  });

  it("휴지통 줄: 낱장은 memo_entry로 · 주인에게만 보여요", async () => {
    const list = ok(await door.list_memo_entries("p-memo-walk"));
    const m2 = list.find((e) => e.author_id === PEOPLE.member2)!;
    as("owner");
    ok(await door.memo_entry_delete(m2.id));
    const trash = ok(await door.trash_list());
    expect(trash.some((t) => t.id === m2.id && t.kind === "memo_entry")).toBe(true);
  });
});

describe("투두 / 위시 (todo_add · todo_update · todo_check · D4 4-6)", () => {
  it("넣으면 목록 맨 위 · 공개 범위는 게시판을 따라가요(vis all)", async () => {
    as("member2");
    const { id } = ok(await door.todo_add(BOARDS.todo, { title: "새 할 일", tags: ["생활"] }));
    const r = ok(await door.list_posts(BOARDS.todo, { todo: "open" }));
    expect(r.rows[0]!.id).toBe(id);
    expect(getDb().posts.find((p) => p.id === id)!.vis).toBe("all");
  });

  it("손님 · 승인 대기 · 세계 전용 멤버는 못 넣어요", async () => {
    for (const who of ["guest", "pending", "world"] as const) {
      as(who);
      expect((await door.todo_add(BOARDS.todo, { title: "x" })).ok, who).toBe(false);
    }
  });

  it("쓸 수 있는 사람이면 남의 항목도 체크 · 고치기(D2 8장 13번)", async () => {
    as("member2");
    ok(await door.todo_check(["p-todo-5"], true));
    expect(readTodo(getDb().posts.find((p) => p.id === "p-todo-5")!.data).done).toBe(true);
    ok(await door.todo_update("p-todo-5", { body: boldBlocks("**고침**"), links: ["example.org/a"] }));
    const t = readTodo(getDb().posts.find((p) => p.id === "p-todo-5")!.data);
    expect(t.links).toEqual(["https://example.org/a"]);
  });

  it("여러 개 체크는 하나라도 안 되면 통째로 안 해요", async () => {
    as("member1");
    const r = await door.todo_check(["p-todo-4", "없는-항목"], true);
    expect(r.ok).toBe(false);
    expect(readTodo(getDb().posts.find((p) => p.id === "p-todo-4")!.data).done).toBe(false);
  });

  it("탭 수 counts · 완료 탭은 완료한 때 최신순 · 쪽 없이 다", async () => {
    const r = ok(await door.list_posts(BOARDS.todo, { todo: "done" }));
    expect(r.counts!.done).toBe(r.rows.length);
    const at = r.rows.filter(isOpen).map((p) => readTodo(p.data).done_at!);
    expect([...at].sort().reverse()).toEqual(at);
    const open = ok(await door.list_posts(BOARDS.todo, { todo: "open" }));
    expect(open.counts).toEqual(r.counts);
    expect(open.rows.filter(isOpen).every((p) => !readTodo(p.data).done)).toBe(true);
  });

  it("체크 풀기 → 다시 할 일로 · 완료한 때는 지워져요", async () => {
    as("member1");
    ok(await door.todo_check(["p-todo-d1"], false));
    const t = readTodo(getDb().posts.find((p) => p.id === "p-todo-d1")!.data);
    expect(t.done).toBe(false);
    expect(t.done_at).toBeNull();
  });

  it("위시 게시판은 멤버부터 — 손님에게는 목록도 안 보여요", async () => {
    const r = await door.list_posts(WISH);
    expect(r.ok).toBe(false);
    as("member1");
    expect(ok(await door.list_posts(WISH, { todo: "open" })).rows.length).toBeGreaterThan(0);
  });

  it(`링크는 https만 · ${TODO_LINKS}개까지 · 같은 것은 하나로`, () => {
    expect(checkTodoLinks(["javascript:alert(1)"]).ok).toBe(false);
    expect(checkTodoLinks(["http://example.com"]).ok).toBe(false);
    const many = Array.from({ length: TODO_LINKS + 1 }, (_, i) => `https://example.com/${i}`);
    expect(checkTodoLinks(many).ok).toBe(false);
    const dup = checkTodoLinks(["https://example.com/a", "example.com/a"]);
    expect(dup.ok && dup.value).toEqual(["https://example.com/a"]);
  });

  it("post_create는 메모 · 투두를 받지 않아요(제 문으로)", async () => {
    as("owner");
    const r = await door.post_create(BOARDS.todo, { title: "x", vis: "all", tags: [], body: boldBlocks("x") } as never);
    expect(r.ok).toBe(false);
  });
});

describe("옛 자료 바꾸기 7 → 8 (직접 쓴 글 그대로)", () => {
  it("옛 메모 글의 첫 메모는 낱장으로 · 투두 본문은 서식 글로 · 바꾼 목록 모양은 그대로", () => {
    const seed = buildSeed() as unknown as Record<string, unknown>;
    const old = structuredClone(seed);
    old.v = 7;
    delete old.memo_entries;
    old.boards = (old.boards as { id: string; kind: string; todo_mode?: unknown; list_theme?: string | null }[])
      .filter((b) => b.id !== MEMO && b.id !== WISH)
      .map((b) => {
        if (b.kind === "todo") {
          delete b.todo_mode;
          b.list_theme = "os";
        }
        return b;
      });
    const posts = (old.posts as { id: string; board_id: string; kind: string; author_id: string; created_at: string; data: unknown }[]).filter((p) => p.board_id !== MEMO && p.board_id !== WISH && !/^p-todo-(\d{2}|[4-9]|d\d)$/.test(p.id));
    for (const p of posts) {
      if (p.kind === "memo") p.data = { first: "옛 첫 메모" };
      if (p.kind === "todo") p.data = { body: "옛 본문", done: false };
    }
    const studio = posts.find((p) => p.kind === "memo")!;
    studio.data = { first: "직접 쓴 메모" };
    old.posts = posts;
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify(old));
    const d = getDb();
    expect(d.v).toBe(31);
    const mine = d.memo_entries.filter((e) => e.post_id === studio.id);
    expect(mine).toHaveLength(1);
    expect(plainText(mine[0]!.body)).toBe("직접 쓴 메모");
    expect(mine[0]!.author_id).toBe(studio.author_id);
    const todoBoard = d.boards.find((b) => b.id === BOARDS.todo)!;
    expect(todoBoard.todo_mode).toBe("todo");
    expect(todoBoard.list_theme).toBe("os");
    expect(d.boards.some((b) => b.id === MEMO) && d.boards.some((b) => b.id === WISH)).toBe(true);
    const t1 = d.posts.find((p) => p.id === "p-todo-1")!;
    expect(plainText(readTodo(t1.data).body)).toBe("옛 본문");
  });
});
