import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Viewer } from "@/lib/auth/types";
import type { Result } from "@/lib/data/types";
import { GUEST, NOT_FOUND, defineDoor, fixedViewer, invalid, type DoorList } from "@/lib/server/door";
import { handleDoorRequest, type HandleDeps } from "@/lib/server/handle";
import { connect } from "./helpers";

/**
 * 서버 문의 공통 틀을 진짜 DB로(25 문서 6장 B0 · 실험 12의 고른 길).
 * 시험용 문 몇 개를 시험 안에서만 만들어 봐요(진짜 문 목록에는 없어요).
 */
const sql = connect(8);
const SCHEMA = "t_door";

beforeAll(async () => {
  await sql.unsafe(`
    drop schema if exists ${SCHEMA} cascade;
    create schema ${SCHEMA};
    create table ${SCHEMA}.notes (id serial primary key, body text not null);
    create table ${SCHEMA}.audit (id serial primary key, what text not null);
    create table ${SCHEMA}.counters (k text primary key, n int not null);
  `);
});
afterAll(async () => {
  await sql.unsafe(`drop schema if exists ${SCHEMA} cascade`);
  await sql.end();
});
beforeEach(async () => {
  await sql.unsafe(`truncate ${SCHEMA}.notes, ${SCHEMA}.audit, ${SCHEMA}.counters restart identity`);
});

const MEMBER: Viewer = { ...GUEST, id: "m1", role: "member" };
const TRIES = 5;
const ran: string[] = [];

const doors: DoorList = {
  /** 쓰기 문: 글 한 줄 + 기록 한 줄. body가 "half"면 글만 쓰고 거절로 끝내 봐요 · "boom"이면 오류 */
  note_add: defineDoor<{ body: string }, { id: number }>({
    name: "note_add",
    mode: "write",
    open: "signed_in",
    input: (args) => (typeof args[0] === "string" && args[0].length > 0 && args[0].length <= 20 ? { ok: true, value: { body: args[0] } } : { ok: false, fail: invalid("body") }),
    run: async (ctx, input) => {
      const [row] = await ctx.tx`insert into t_door.notes (body) values (${input.body}) returning id`;
      if (input.body === "half") return NOT_FOUND;
      if (input.body === "boom") throw new Error("secret-detail-CANARY-900 from db");
      await ctx.tx`insert into t_door.audit (what) values (${`note:${row!.id}`})`;
      ctx.afterCommit(async () => void ran.push(`after:${row!.id}`));
      return { ok: true, data: { id: row!.id as number } };
    },
  }),
  /** 읽기 문 */
  note_count: defineDoor<null, { n: number }>({
    name: "note_count",
    mode: "read",
    open: "anyone",
    reads: "server", // 시험용 표라 읽기 규칙이 없어요
    input: () => ({ ok: true, value: null }),
    run: async (ctx) => {
      const [row] = await ctx.tx`select count(*)::int as n from t_door.notes`;
      return { ok: true, data: { n: row!.n as number } };
    },
  }),
  /** 읽기 문인데 쓰려고 함 — 틀이 막아야 해요 */
  note_sneaky: defineDoor<null, null>({
    name: "note_sneaky",
    mode: "read",
    open: "anyone",
    reads: "server", // 서버 그대로 읽는 문이어도 "읽기만"인 거래라 못 써요
    input: () => ({ ok: true, value: null }),
    run: async (ctx) => {
      await ctx.tx`insert into t_door.notes (body) values ('x')`;
      return { ok: true, data: null };
    },
  }),
  /** 틀린 횟수 세기: 먼저 올리고(문의 일보다 앞 · 거래 밖 — 거절로 끝나도 남음) 나서 확인(X1-18) */
  guess: defineDoor<{ word: string }, { right: true }>({
    name: "guess",
    mode: "write",
    open: "anyone",
    input: (args) => ({ ok: true, value: { word: String(args[0]) } }),
    guard: async (pre) => {
      const [c] = await pre.db`insert into t_door.counters (k, n) values ('guess', 1) on conflict (k) do update set n = t_door.counters.n + 1 returning n`;
      return (c!.n as number) > TRIES ? { ok: false, error: "blocked", reason: "locked", left: 0 } : null;
    },
    run: async (ctx, input) => {
      await ctx.tx`insert into t_door.audit (what) values ('compared')`; // 이 문이 실제로 "견줘 본" 횟수를 세려고
      if (input.word !== "right") return { ok: false, error: "blocked", reason: "wrong" };
      return { ok: true, data: { right: true } };
    },
  }),
};

function call(name: string, args: unknown[], viewer: Viewer = MEMBER, extra: Partial<HandleDeps> = {}) {
  const req = new Request(`http://home.test/api/door/${name}`, {
    method: "POST",
    headers: { "content-type": "application/json", host: "home.test", origin: "http://home.test", "sec-fetch-site": "same-origin" },
    body: JSON.stringify({ args }),
  });
  return handleDoorRequest(req, name, { doors, db: () => sql, viewer: fixedViewer(viewer), log: () => {}, ...extra });
}
const body = async <T>(res: Response) => (await res.json()) as Result<T>;
const count = async (table: string) => ((await sql.unsafe(`select count(*)::int as n from ${SCHEMA}.${table}`))[0]!.n as number);

describe("서버 문의 공통 틀 — DB와 함께", () => {
  it("되면 한 번에 다 저장돼요(글 + 기록) · 저장이 끝난 뒤의 일이 돌아요", async () => {
    ran.length = 0;
    const res = await call("note_add", ["안녕"]);
    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ ok: true, data: { id: 1 } });
    expect(await count("notes")).toBe(1);
    expect(await count("audit")).toBe(1);
    expect(ran).toEqual(["after:1"]);
  });

  it("문이 거절 · 없음으로 끝나면 그 안에서 쓴 것은 통째로 없던 일이 돼요(D7 R18)", async () => {
    ran.length = 0;
    const res = await call("note_add", ["half"]);
    expect(res.status).toBe(200);
    expect(await body(res)).toEqual({ ok: false, error: "notfound" });
    expect(await count("notes")).toBe(0);
    expect(ran).toEqual([]);
  });

  it("문 안에서 오류가 나도 통째로 없던 일 · 응답에는 정해진 글만(DB · 오류의 글 0 — S12)", async () => {
    const logged: string[] = [];
    const res = await call("note_add", ["boom"], MEMBER, { log: (l) => void logged.push(l) });
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).toBe('{"error":"server"}');
    expect(await count("notes")).toBe(0);
    // 서버 기록에도 오류의 글(값이 섞일 수 있어요)은 안 남고 종류 · 자리만
    expect(logged.join("\n")).toContain("door=note_add");
    expect(logged.join("\n")).not.toContain("CANARY-900");
    expect(logged.join("\n")).not.toContain("secret-detail");
  });

  it("DB가 낸 오류(없는 표)도 응답에는 정해진 글만 — 표 이름이 안 나가요", async () => {
    const logged: string[] = [];
    const bad: DoorList = {
      bad: defineDoor<null, null>({ name: "bad", mode: "read", open: "anyone", reads: "server", input: () => ({ ok: true, value: null }), run: async (ctx) => {
        await ctx.tx`select * from t_door.no_such_table_canary`;
        return { ok: true, data: null };
      } }),
    };
    const res = await call("bad", [], GUEST, { doors: bad, log: (l) => void logged.push(l) });
    expect(res.status).toBe(500);
    expect(await res.text()).toBe('{"error":"server"}');
    expect(logged.join("\n")).toContain("code=42P01");
    expect(logged.join("\n")).not.toContain("no_such_table_canary");
  });

  it("연결이 둘뿐이어도 한꺼번에 몰린 요청이 서로 기다리다 멈추지 않아요", async () => {
    const small = connect(2);
    try {
      const all = await Promise.all(Array.from({ length: 40 }, () => call("guess", ["wrong"], GUEST, { db: () => small })));
      expect(all.every((r) => r.status === 200)).toBe(true);
    } finally {
      await small.end();
    }
  });

  it("값 검사에서 떨어지면 문은 돌지 않아요(화면 검사를 건너뛴 값 — L5)", async () => {
    expect(await body(await call("note_add", ["x".repeat(21)]))).toEqual({ ok: false, error: "invalid", fields: ["body"] });
    expect(await body(await call("note_add", [42]))).toMatchObject({ ok: false, error: "invalid" });
    expect(await count("notes")).toBe(0);
  });

  it("로그인한 사람만 부르는 문을 손님이 부르면 틀이 바로 거절해요(L3) · 손님에게 열린 문은 돼요", async () => {
    expect(await body(await call("note_add", ["hi"], GUEST))).toEqual({ ok: false, error: "forbidden" });
    expect(await count("notes")).toBe(0);
    expect(await body(await call("note_count", [], GUEST))).toEqual({ ok: true, data: { n: 0 } });
  });

  it("읽기 문은 DB를 바꿀 수 없어요(바꾸려 하면 서버 오류 · 저장 0)", async () => {
    const res = await call("note_sneaky", [], GUEST);
    expect(res.status).toBe(500);
    expect(await count("notes")).toBe(0);
  });

  it("없음 세 응답이 똑같아요 — 상태 · 머리말 · 몸(실험 29의 견주는 법)", async () => {
    const a = await call("note_add", ["half"]);
    const b = await call("note_add", ["half"], { ...MEMBER, id: "m2" });
    expect(a.status).toBe(b.status);
    expect([...a.headers.entries()].sort()).toEqual([...b.headers.entries()].sort());
    expect(await a.text()).toBe(await b.text());
  });

  it("틀린 횟수는 먼저 올리고 나서 확인해요 — 한꺼번에 100번 보내도 정한 횟수만큼만 견줘 봐요(X1-18 · D7 R20)", async () => {
    const all = await Promise.all(Array.from({ length: 100 }, () => call("guess", ["wrong"], GUEST)));
    expect(all.every((r) => r.status === 200)).toBe(true);
    const answers = await Promise.all(all.map((r) => body(r)));
    const reasons = answers.map((r) => (!r.ok ? r.reason : "ok"));
    expect(reasons.filter((r) => r === "wrong").length).toBe(TRIES); // 실제로 견줘 본 것은 다섯 번뿐
    expect(reasons.filter((r) => r === "locked").length).toBe(100 - TRIES);
    // 세는 줄은 거절로 끝난 요청의 것도 남아 있어요(거래 밖에서 먼저 저장)
    expect(((await sql`select n from t_door.counters where k = 'guess'`)[0]!.n as number)).toBe(100);
    // 문 안에서 쓴 것(견줘 본 기록)은 거절로 끝나서 없던 일이 됐어요
    expect(await count("audit")).toBe(0);
  });

  it("동시에 50번 불러도 저장은 그만큼 · 반쯤 된 것 0", async () => {
    const all = await Promise.all(Array.from({ length: 50 }, (_, i) => call("note_add", [i % 5 === 0 ? "half" : `n${i}`])));
    expect(all.every((r) => r.status === 200)).toBe(true);
    expect(await count("notes")).toBe(40);
    expect(await count("audit")).toBe(40);
  });
});
