import postgres, { type Sql } from "postgres";
import { describe, expect, it } from "vitest";
import type { Result } from "@/lib/data/types";
import { GUEST, FORBIDDEN, NOT_FOUND, defineDoor, invalid, type DoorList, type ViewerResolver } from "@/lib/server/door";
import { handleDoorRequest } from "@/lib/server/handle";
import { newId } from "@/lib/server/ids";
import { MSG_MAX } from "@/lib/world/limits";
import { claimRequest, finishRequest, isRequestKey, isRetryable, lockInOrder, pruneRequests } from "@/lib/world/server/once";
import { applyMigrations } from "../../db/runner.mjs";
import { MIGRATIONS, withScratchDb } from "./helpers";

/**
 * 실험(D8 10장 V2-3 · V2-4 · 28 문서 6-3 · 6-4) — W0-③: 세계형의 "동시에 눌러도 한 번만" 틀을 **V1의 문 틀 위에서** 해 봐요.
 *
 * - 세계 표는 아직 없어요(W1 ~). 그래서 시험마다 새 DB에 **연습용 표**(세계 · 방 · 캐릭터 · 메시지 … 이름만 진짜와 같고 칸은 실험에 필요한 만큼)를 만들고,
 *   **연습용 문**(시험 안에서만 — 진짜 문 목록에는 없어요)을 진짜 문 틀(`handleDoorRequest` — 문 하나 = 거래 하나)로 두드려요.
 * - 진짜인 것: 요청 번호표 표(app.w_requests — 0018) · 번호표와 잠금의 차례 틀(lib/world/server/once.ts) · 문 틀.
 * - 볼 줄(10 문서 3장 G "틀리기 쉬운 다섯 곳" ① ② ③ · D7 R7 · R9 · R10 · R15 · D11 R26): 아래 시험 이름마다.
 * - 숫자(걸린 시간 · CPU · 크기)는 이 컴퓨터(DB가 같은 컴퓨터)의 값이에요 — D11-W0-3에 적어요. Vercel의 값은 따로 재요.
 * - 새 DB를 만들 수 없는 곳(자동 시험의 Supabase 묶음)에서는 건너뛰어요(PostgreSQL 16 묶음 · 작업 공간에서 돌아요).
 */

const STUBS = `
  create table app.w_worlds (id text primary key, status text not null default 'live', seats int not null default 0);
  create table app.w_world_state (id text primary key, day int not null default 1);
  create table app.w_rooms (id text primary key, world_id text not null, place text not null default 'p1', mode text not null default 'all',
    seq bigint not null default 0, a_seq bigint not null default 0, done_at timestamptz);
  create table app.w_characters (id text primary key, world_id text not null, owner_id text, busy_room text);
  create table app.w_room_chars (room_id text not null, character_id text not null, primary key (room_id, character_id));
  create table app.w_messages (id text primary key, room_id text not null, seq bigint not null, a_seq bigint, kind text not null default 'chat',
    character_id text, speaker_name text, author_id text, body text, scope text not null default 'room', card jsonb,
    created_at timestamptz not null default clock_timestamp(), unique (room_id, seq));
  create table app.w_message_targets (message_id text not null, character_id text not null, primary key (message_id, character_id));
  create index w_message_targets_char on app.w_message_targets (character_id, message_id);
  create table app.w_runs (id text primary key, room_id text not null, kind text not null, character_id text, started_at timestamptz not null default now());
  create unique index w_runs_one_entry on app.w_runs (room_id) where kind = 'entry';
  create table app.w_counters (entry_id text not null, character_id text not null, n int not null default 0, primary key (entry_id, character_id));
  create table app.w_day_marks (room_id text not null, day int not null, primary key (room_id, day));
`;

const MEMBERS = ["u1", "u2", "u3", "u4", "u5", "u6", "gm"];
const key = () => `k_${newId()}${newId()}`.slice(0, 40);

type Send = { key: string; room: string; char: string; body: string; scope: "room" | "chars" | "gm"; to: string[]; kind: string; card: unknown };

/** 방의 차례 번호를 매기며 줄 하나를 넣어요(방 줄을 고치는 것이 곧 방 잠금) — 연습용 */
async function putMessage(tx: postgres.TransactionSql, m: Omit<Send, "key">, author: string): Promise<{ id: string; n: number | null } | null> {
  const [r] = await tx`
    update app.w_rooms set seq = seq + 1, a_seq = a_seq + ${m.scope === "room" ? 1 : 0}
    where id = ${m.room} and done_at is null returning seq, a_seq`;
  if (!r) return null;
  const id = newId();
  await tx`
    insert into app.w_messages (id, room_id, seq, a_seq, kind, character_id, speaker_name, author_id, body, scope, card)
    values (${id}, ${m.room}, ${r.seq}, ${m.scope === "room" ? r.a_seq : null}, ${m.kind}, ${m.char}, ${m.char}, ${author}, ${m.body}, ${m.scope}, ${m.card ? tx.json(m.card as never) : null})`;
  if (m.scope === "chars" && m.to.length) await tx`insert into app.w_message_targets ${tx(m.to.map((c) => ({ message_id: id, character_id: c })))}`;
  return { id, n: m.scope === "room" ? Number(r.a_seq) : null };
}

const str = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= 4000;

/** 연습용 문 — 진짜 문 목록에는 없어요. 이름은 세계 문의 약속대로 w_로 시작(D11 4장 9번) */
const doors: DoorList = {
  /** 대화 글 보내기: 번호표 → 방 잠금(차례 번호) → 그 방에 든 내 캐릭터인지 → 줄 넣기 */
  w_x_send: defineDoor<Send, { id: string; n: number | null }>({
    name: "w_x_send",
    mode: "write",
    open: "signed_in",
    input: (a) => {
      const [k, room, char, body, scope, to, kind, card] = a;
      if (!isRequestKey(k) || !str(room) || !str(char) || !str(body)) return { ok: false, fail: invalid("args") };
      const sc = scope === "chars" || scope === "gm" ? scope : "room";
      return { ok: true, value: { key: k, room, char, body, scope: sc, to: Array.isArray(to) ? (to.filter(str) as string[]) : [], kind: str(kind) ? kind : "chat", card: card ?? null } };
    },
    run: async (ctx, i) => {
      const me = ctx.viewer.id!;
      const claim = await claimRequest(ctx.tx, me, i.key, "w_x_send");
      if (!claim.fresh) return "mismatch" in claim ? invalid("key") : { ok: true, data: claim.result as { id: string; n: number | null } };
      const put = await putMessage(ctx.tx, i, me);
      if (!put) return NOT_FOUND; // 없는 방 · 완료한 방
      const [mine] = await ctx.tx`
        select 1 as ok from app.w_room_chars rc join app.w_characters c on c.id = rc.character_id
        where rc.room_id = ${i.room} and rc.character_id = ${i.char} and c.owner_id = ${me}`;
      if (!mine) return FORBIDDEN; // 넣은 줄 · 올린 번호 · 번호표까지 통째로 없던 일
      await finishRequest(ctx.tx, me, i.key, put);
      return { ok: true, data: put };
    },
  }),

  /** 일차 넘기기: "지금 N일차일 때만 N+1로" + 방마다 알림 줄은 한 번만 */
  w_x_day: defineDoor<{ world: string; room: string; seen: number }, { day: number }>({
    name: "w_x_day",
    mode: "write",
    open: "signed_in",
    input: (a) => (str(a[0]) && str(a[1]) && Number.isInteger(a[2]) ? { ok: true, value: { world: a[0], room: a[1], seen: a[2] as number } } : { ok: false, fail: invalid("args") }),
    run: async (ctx, i) => {
      // 일차는 세계 줄이 아니라 "그 밖"의 표에(잠금의 차례 — once.ts 머리말). 조건부 고치기 한 문장이 곧 잠금이에요
      const [r] = await ctx.tx`update app.w_world_state set day = day + 1 where id = ${i.world} and day = ${i.seen} returning day`;
      if (!r) return { ok: false, error: "blocked", reason: "late" };
      await ctx.tx`insert into app.w_day_marks (room_id, day) select id, ${r.day} from app.w_rooms where world_id = ${i.world} and done_at is null on conflict do nothing`;
      return { ok: true, data: { day: r.day as number } };
    },
  }),

  /** 진입 누르기: 번호표 → 방 · 캐릭터를 차례대로 잠금 → 방에 도는 흐름이 없나 · 캐릭터가 다른 방에 안 묶였나 → 횟수 → (기다리는 흐름이면) 묶기 */
  w_x_press: defineDoor<{ key: string; room: string; char: string; entry: string; wait: boolean }, { run: string | null }>({
    name: "w_x_press",
    mode: "write",
    open: "signed_in",
    input: (a) => (isRequestKey(a[0]) && str(a[1]) && str(a[2]) && str(a[3]) ? { ok: true, value: { key: a[0], room: a[1], char: a[2], entry: a[3], wait: a[4] === true } } : { ok: false, fail: invalid("args") }),
    run: async (ctx, i) => {
      const me = ctx.viewer.id!;
      const claim = await claimRequest(ctx.tx, me, i.key, "w_x_press");
      if (!claim.fresh) return "mismatch" in claim ? invalid("key") : { ok: true, data: claim.result as { run: string | null } };
      const got = await lockInOrder(ctx.tx, { rooms: [i.room], chars: [i.char] });
      if (!got.rooms.length || !got.chars.length) return NOT_FOUND;
      const [busyRoom] = await ctx.tx`select id from app.w_runs where room_id = ${i.room} and kind = 'entry'`;
      if (busyRoom) return { ok: false, error: "blocked", reason: "room_busy" }; // 〈방금 다른 진입이 시작됐어요〉 — 횟수는 안 깎여요
      const [c] = await ctx.tx`select busy_room from app.w_characters where id = ${i.char} and owner_id = ${me}`;
      if (!c) return FORBIDDEN;
      if (c.busy_room && c.busy_room !== i.room) return { ok: false, error: "blocked", reason: "char_busy" };
      await ctx.tx`insert into app.w_counters (entry_id, character_id, n) values (${i.entry}, ${i.char}, 1) on conflict (entry_id, character_id) do update set n = app.w_counters.n + 1`;
      let run: string | null = null;
      if (i.wait) {
        run = newId();
        await ctx.tx`insert into app.w_runs (id, room_id, kind, character_id) values (${run}, ${i.room}, 'entry', ${i.char})`;
        await ctx.tx`update app.w_characters set busy_room = ${i.room} where id = ${i.char}`;
      }
      await putMessage(ctx.tx, { room: i.room, char: i.char, body: `${i.char}이(가) ${i.entry}을(를) 눌렀어요`, scope: "room", to: [], kind: "sys", card: null }, me);
      const out = { run };
      await finishRequest(ctx.tx, me, i.key, out);
      return { ok: true, data: out };
    },
  }),

  /** 흐름 끝(강제로 끝내기와 같은 길): 방 · 캐릭터 잠금 → 흐름 줄 지우기 → 캐릭터 풀기 */
  w_x_end: defineDoor<{ room: string }, null>({
    name: "w_x_end",
    mode: "write",
    open: "signed_in",
    input: (a) => (str(a[0]) ? { ok: true, value: { room: a[0] } } : { ok: false, fail: invalid("args") }),
    run: async (ctx, i) => {
      const runs = await ctx.tx`select character_id from app.w_runs where room_id = ${i.room}`;
      await lockInOrder(ctx.tx, { rooms: [i.room], chars: runs.map((r) => r.character_id as string).filter(Boolean) });
      const gone = await ctx.tx`delete from app.w_runs where room_id = ${i.room} returning character_id`;
      if (gone.length) await ctx.tx`update app.w_characters set busy_room = null where id = any(${gone.map((g) => g.character_id as string)}) and busy_room = ${i.room}`;
      return { ok: true, data: null };
    },
  }),

  /** 사람을 새 방으로 떼어 보내기([이동 · 누른 사람]): "원래 방에서 빼기 + 새 방 만들기 + 넣기"를 한 번에. fail이면 중간에 틀려 봐요 */
  w_x_split: defineDoor<{ room: string; chars: string[]; place: string; fail: boolean }, { room: string }>({
    name: "w_x_split",
    mode: "write",
    open: "signed_in",
    input: (a) => (str(a[0]) && Array.isArray(a[1]) && a[1].every(str) && str(a[2]) ? { ok: true, value: { room: a[0], chars: a[1] as string[], place: a[2], fail: a[3] === true } } : { ok: false, fail: invalid("args") }),
    run: async (ctx, i) => {
      const got = await lockInOrder(ctx.tx, { rooms: [i.room], chars: i.chars });
      if (!got.rooms.length) return NOT_FOUND;
      const out = await ctx.tx`delete from app.w_room_chars where room_id = ${i.room} and character_id = any(${i.chars}) returning character_id`;
      if (out.length !== i.chars.length) return { ok: false, error: "blocked", reason: "not_in_room" };
      const [src] = await ctx.tx`select world_id, mode from app.w_rooms where id = ${i.room}`;
      const fresh = newId();
      await ctx.tx`insert into app.w_rooms (id, world_id, place, mode) values (${fresh}, ${src!.world_id}, ${i.place}, ${src!.mode})`;
      if (i.fail) throw new Error("mid-move failure");
      await ctx.tx`insert into app.w_room_chars ${ctx.tx(i.chars.map((c) => ({ room_id: fresh, character_id: c })))}`;
      return { ok: true, data: { room: fresh } };
    },
  }),

  /** 두 캐릭터 사이의 일(주기 · 교환): 캐릭터 둘을 차례대로 잠가요. 방은 안 잠가요 */
  w_x_pair: defineDoor<{ a: string; b: string }, null>({
    name: "w_x_pair",
    mode: "write",
    open: "signed_in",
    input: (x) => (str(x[0]) && str(x[1]) ? { ok: true, value: { a: x[0], b: x[1] } } : { ok: false, fail: invalid("args") }),
    run: async (ctx, i) => {
      const got = await lockInOrder(ctx.tx, { chars: [i.a, i.b] });
      return got.chars.length === 2 ? { ok: true, data: null } : NOT_FOUND;
    },
  }),

  /** 방 둘 + 캐릭터 여럿(방 옮기기 · 내보내기): 주는 차례와 상관없이 틀이 차례를 잡아요 */
  w_x_multi: defineDoor<{ rooms: string[]; chars: string[] }, null>({
    name: "w_x_multi",
    mode: "write",
    open: "signed_in",
    input: (x) => (Array.isArray(x[0]) && Array.isArray(x[1]) ? { ok: true, value: { rooms: x[0].filter(str) as string[], chars: x[1].filter(str) as string[] } } : { ok: false, fail: invalid("args") }),
    run: async (ctx, i) => {
      await lockInOrder(ctx.tx, { rooms: i.rooms, chars: i.chars });
      await ctx.tx`update app.w_rooms set place = place where id = any(${i.rooms})`;
      return { ok: true, data: null };
    },
  }),

  /** (길 B의 받는 쪽) 새 줄만 읽기: 내가 읽을 수 있는 줄 가운데 마지막으로 받은 때 뒤의 것 — 서버 그대로 읽고 문이 거름 */
  w_x_since: defineDoor<{ room: string; after: string; limit: number }, { rows: unknown[] }>({
    name: "w_x_since",
    mode: "read",
    open: "signed_in",
    reads: "server",
    input: (a) => (str(a[0]) && typeof a[1] === "string" ? { ok: true, value: { room: a[0], after: a[1] || "1970-01-01T00:00:00Z", limit: 50 } } : { ok: false, fail: invalid("args") }),
    run: async (ctx, i) => ({ ok: true, data: { rows: await visibleSince(ctx.tx, ctx.viewer.id!, i.room, i.after, i.limit) } }),
  }),
};

/** 사람마다 거른 메시지 목록(V2-4): 방 전체 줄 + 내 캐릭터가 받는 줄 + (GM이면) 전부. 쓴 계정 · 차례 번호는 안 실어요(X1-06) */
async function visibleSince(tx: postgres.TransactionSql | Sql, who: string, room: string, after: string, limit: number) {
  return tx`
    select m.id, m.kind, m.speaker_name, m.body, m.scope, m.card, m.created_at
    from app.w_messages m
    where m.room_id = ${room} and m.created_at > ${after}
      and (
        m.scope = 'room'
        or ${who} = 'gm'
        or (m.scope = 'chars' and exists (
              select 1 from app.w_message_targets t join app.w_characters c on c.id = t.character_id
              where t.message_id = m.id and c.owner_id = ${who}))
      )
    order by m.created_at, m.id
    limit ${limit}`;
}

const viewerOf: ViewerResolver = async (_tx, headers) => ({ viewer: { ...GUEST, id: headers.get("x-who"), role: headers.get("x-who") ? "member" : "guest" }, ready: true, session: null, stale: false });

function caller(sql: Sql) {
  return async <T>(who: string, name: string, args: unknown[]): Promise<{ status: number; body: Result<T> }> => {
    const req = new Request(`http://home.test/api/door/${name}`, {
      method: "POST",
      headers: { "content-type": "application/json", host: "home.test", origin: "http://home.test", "sec-fetch-site": "same-origin", "x-who": who },
      body: JSON.stringify({ args }),
    });
    const res = await handleDoorRequest(req, name, { doors, db: () => sql, viewer: viewerOf, log: () => {} });
    return { status: res.status, body: res.status === 200 ? ((await res.json()) as Result<T>) : ({ ok: false, error: "invalid", reason: `http_${res.status}` } as Result<T>) };
  };
}

/** 시험마다 새 DB: 변경 전부 + 사람 몇 + 연습용 표 + 세계 하나 · 방 셋 · 캐릭터 여섯 */
async function lab<T>(fn: (env: { sql: Sql; url: string; call: ReturnType<typeof caller>; pool: (max: number) => Sql }) => Promise<T>): Promise<T | null> {
  return withScratchDb(async (sql, url) => {
    await applyMigrations(sql, { dir: MIGRATIONS, engine: "exp" });
    for (const [n, id] of MEMBERS.entries()) {
      await sql`insert into app.members (id, login_id, nickname, name_key, role, applied_at, approved_at) values (${id}, ${`login${n}x`}, ${`사람${n}`}, ${`k${n}`}, 'member', now(), now())`;
    }
    // 연습용 표의 이름이 진짜 표와 겹쳐요(0019부터) — 이 빈 DB에서만 진짜 것을 치우고 연습용을 만들어요
    await sql`drop table if exists app.w_room_marks, app.w_world_state, app.w_message_gm, app.w_runs, app.w_counters, app.w_flag_values, app.w_flag_defs, app.w_entries cascade`; // 0028(W4-①) · 0029(W4-②)의 표 — 실험이 같은 이름의 표를 따로 만들어요
    await sql`drop table app.w_message_targets, app.w_messages, app.w_room_chars, app.w_rooms, app.w_char_drafts, app.w_characters, app.w_invite_claims, app.w_invites, app.w_world_people, app.w_world_private, app.w_worlds cascade`;
    await sql.unsafe(STUBS);
    await sql`insert into app.w_worlds (id) values ('w1')`;
    await sql`insert into app.w_world_state (id, day) values ('w1', 1)`;
    await sql`insert into app.w_rooms (id, world_id) values ('r1', 'w1'), ('r2', 'w1'), ('r3', 'w1')`;
    await sql`insert into app.w_characters ${sql(["u1", "u2", "u3", "u4", "u5", "u6"].map((u, n) => ({ id: `c${n + 1}`, world_id: "w1", owner_id: u })))}`;
    // r1 = c1 ~ c6 전원 · r2 = c1 · c2(같은 캐릭터가 두 방에) · r3 = c3 · c4
    await sql`insert into app.w_room_chars ${sql([...[1, 2, 3, 4, 5, 6].map((n) => ({ room_id: "r1", character_id: `c${n}` })), { room_id: "r2", character_id: "c1" }, { room_id: "r2", character_id: "c2" }, { room_id: "r3", character_id: "c3" }, { room_id: "r3", character_id: "c4" }])}`;
    const pools: Sql[] = [];
    const pool = (max: number) => {
      const p = postgres(url, { max, prepare: false, onnotice: () => {} });
      pools.push(p);
      return p;
    };
    try {
      return await fn({ sql, url, call: caller(sql), pool });
    } finally {
      await Promise.all(pools.map((p) => p.end()));
    }
  });
}

const n = async (sql: Sql, q: string) => ((await sql.unsafe(q))[0]!.n as number);

describe("실험 W0-③ — 동시에 눌러도 한 번만(V1의 문 틀 위에서)", () => {
  it("요청 번호표(R15): 같은 번호표로 100번이 한꺼번에 와도 줄은 하나 · 100번 모두 같은 답 / 거절로 끝난 번호표는 다시 쓸 수 있어요", async () => {
    await lab(async ({ sql, call, pool }) => {
      const small = pool(3); // 서버의 연결 수와 같게(lib/server/db.ts max 3)
      const c3 = caller(small);
      const k = key();
      const all = await Promise.all(Array.from({ length: 100 }, () => c3<{ id: string; n: number }>("u1", "w_x_send", [k, "r1", "c1", "같은 글"])));
      expect(all.every((r) => r.status === 200 && r.body.ok)).toBe(true);
      const ids = new Set(all.map((r) => (r.body.ok ? r.body.data.id : "")));
      expect(ids.size, "100번의 답이 가리키는 줄").toBe(1);
      expect(await n(sql, "select count(*)::int as n from app.w_messages"), "실제로 생긴 줄").toBe(1);
      expect(await n(sql, "select seq::int as n from app.w_rooms where id = 'r1'"), "차례 번호도 한 번만 오름").toBe(1);

      // 거절로 끝난 요청(남의 캐릭터로 보냄): 줄 · 차례 번호 · 번호표가 통째로 없던 일 → 같은 번호표로 바르게 다시 보내면 됨
      const k2 = key();
      const bad = await call("u2", "w_x_send", [k2, "r1", "c1", "남의 캐릭터로"]);
      expect(bad.body).toEqual({ ok: false, error: "forbidden" });
      expect(await n(sql, "select count(*)::int as n from app.w_requests"), "거절된 번호표는 안 남아요").toBe(1);
      expect(await n(sql, "select seq::int as n from app.w_rooms where id = 'r1'")).toBe(1);
      const retry = await call("u2", "w_x_send", [k2, "r1", "c2", "내 캐릭터로 다시"]);
      expect(retry.body.ok).toBe(true);

      // 같은 번호표를 다른 문에 들고 오면 값이 틀린 요청 · 번호표 모양이 아니면 문 앞에서 거절 · 남의 번호표와는 안 겹침(사람마다 따로)
      expect((await call("u1", "w_x_press", [k, "r1", "c1", "e1", false])).body).toMatchObject({ ok: false, error: "invalid" });
      expect((await call("u1", "w_x_send", ["short", "r1", "c1", "x"])).body).toMatchObject({ ok: false, error: "invalid" });
      expect((await call("u3", "w_x_send", [k, "r1", "c3", "남과 같은 번호표"])).body.ok).toBe(true);

      // 오래된 번호표 지우기(날마다 도는 일의 걸음)
      await sql`update app.w_requests set created_at = now() - interval '3 days' where key = ${k}`;
      const gone = await sql.begin((tx) => pruneRequests(tx, new Date()));
      expect(gone).toBe(2);
      return true;
    });
  }, 60_000);

  it("한꺼번에 100개(연결 3개): 서로 다른 사람의 글 100개가 다 들어가고 · 차례 번호가 1 ~ 100으로 빈틈 · 겹침 없이 · 멈추지 않아요(D10 2장 ⑤)", async () => {
    await lab(async ({ sql, pool }) => {
      const c3 = caller(pool(3));
      const t0 = performance.now();
      const all = await Promise.all(Array.from({ length: 100 }, (_, i) => c3<{ id: string; n: number }>(`u${(i % 6) + 1}`, "w_x_send", [key(), "r1", `c${(i % 6) + 1}`, `글 ${i}`])));
      const ms = performance.now() - t0;
      expect(all.every((r) => r.body.ok)).toBe(true);
      const seqs = (await sql`select seq::int as s, a_seq::int as a from app.w_messages where room_id = 'r1' order by seq`).map((r) => [r.s, r.a]);
      expect(seqs.map((x) => x[0])).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
      expect(seqs.map((x) => x[1])).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
      // 차례 번호의 차례 = 저장된 때의 차례(같은 방에서는 방 줄이 한 줄로 세워요)
      const order = (await sql`select seq::int as s from app.w_messages where room_id = 'r1' order by created_at, seq`).map((r) => r.s as number);
      expect(order).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
      console.log(`[W0-③] 한꺼번에 100개(연결 3) ${Math.round(ms)}ms`);
      return true;
    });
  }, 60_000);

  it("일차 넘기기(R7): 50번이 한꺼번에 '1일차 → 2일차'를 불러도 한 번만 오르고 · 방마다 알림 줄도 한 번만", async () => {
    await lab(async ({ sql, pool }) => {
      const c = caller(pool(4));
      const all = await Promise.all(Array.from({ length: 50 }, (_, i) => c<{ day: number }>(`u${(i % 6) + 1}`, "w_x_day", ["w1", i % 2 ? "r1" : "r2", 1])));
      expect(all.filter((r) => r.body.ok).length, "된 요청").toBe(1);
      expect(all.filter((r) => !r.body.ok && r.body.error === "blocked" && r.body.reason === "late").length, "늦은 요청").toBe(49);
      expect(await n(sql, "select day as n from app.w_world_state where id = 'w1'")).toBe(2);
      expect(await n(sql, "select count(*)::int as n from app.w_day_marks"), "방 셋에 한 줄씩").toBe(3);
      return true;
    });
  }, 60_000);

  it("한 방에 흐름 하나(R9 · 시안 오류 1): 여섯 캐릭터가 한꺼번에 다른 진입을 눌러도 하나만 돌고 · 늦은 쪽 횟수는 안 깎이고 · 끝내면 다시 눌려요", async () => {
    await lab(async ({ sql, call, pool }) => {
      const c = caller(pool(4));
      const press = () => Promise.all([1, 2, 3, 4, 5, 6].map((i) => c<{ run: string | null }>(`u${i}`, "w_x_press", [key(), "r1", `c${i}`, `e${i}`, true])));
      const first = await press();
      expect(first.filter((r) => r.body.ok).length, "돈 진입").toBe(1);
      expect(first.filter((r) => !r.body.ok && r.body.reason === "room_busy").length, "〈방금 다른 진입이 시작됐어요〉").toBe(5);
      expect(await n(sql, "select count(*)::int as n from app.w_runs")).toBe(1);
      expect(await n(sql, "select coalesce(sum(n), 0)::int as n from app.w_counters"), "깎인 횟수는 한 사람 것만").toBe(1);
      expect(await n(sql, "select count(*)::int as n from app.w_messages where kind = 'sys'"), "'눌렀어요' 줄도 하나").toBe(1);
      // 누른 캐릭터 = 그때 그 캐릭터(줄 · 횟수 · 묶임이 모두 같은 캐릭터)
      const [who] = await sql`select r.character_id as run, m.character_id as msg, (select character_id from app.w_counters limit 1) as cnt, (select id from app.w_characters where busy_room = 'r1') as busy from app.w_runs r, app.w_messages m where m.kind = 'sys'`;
      expect(new Set([who!.run, who!.msg, who!.cnt, who!.busy]).size).toBe(1);
      // 대화는 잠기지 않아요
      expect((await call("u2", "w_x_send", [key(), "r1", "c2", "진행 중에도 말은 해요"])).body.ok).toBe(true);
      // 끝내면 풀리고 다시 하나만
      expect((await call("gm", "w_x_end", ["r1"])).body.ok).toBe(true);
      expect(await n(sql, "select count(*)::int as n from app.w_characters where busy_room is not null")).toBe(0);
      const second = await press();
      expect(second.filter((r) => r.body.ok).length).toBe(1);
      return true;
    });
  }, 60_000);

  it("캐릭터 하나에 행동 하나(R10): 같은 캐릭터가 두 방에서 한꺼번에 눌러도 한 방에서만 돌고 · 다른 캐릭터는 그 방에서 눌려요", async () => {
    await lab(async ({ sql, pool }) => {
      const c = caller(pool(4));
      for (let round = 0; round < 10; round++) {
        await sql`delete from app.w_runs`;
        await sql`update app.w_characters set busy_room = null`;
        const [a, b] = await Promise.all([c("u1", "w_x_press", [key(), "r1", "c1", "eA", true]), c("u1", "w_x_press", [key(), "r2", "c1", "eB", true])]);
        const ok = [a, b].filter((r) => r.body.ok).length;
        expect(ok, `${round}번째: 된 쪽`).toBe(1);
        expect([a, b].filter((r) => !r.body.ok && r.body.reason === "char_busy").length, "다른 방 잠금의 까닭").toBe(1);
        expect(await n(sql, "select count(*)::int as n from app.w_runs")).toBe(1);
      }
      // c1이 묶인 방이 아닌 쪽에서 c2는 눌려요(그 캐릭터만 묶여요 — 시안 오류 1 "다른 방 잠금")
      const [free] = await sql`select id from app.w_rooms where id in ('r1', 'r2') and id not in (select room_id from app.w_runs)`;
      expect((await c("u2", "w_x_press", [key(), free!.id as string, "c2", "eC", true])).body.ok).toBe(true);
      return true;
    });
  }, 60_000);

  it("떼어 보내기가 중간에 틀리면 통째로 없던 일(R26 · 틀리기 쉬운 곳 ②) · 되면 한 번에", async () => {
    await lab(async ({ sql, call }) => {
      const before = await sql`select room_id, character_id from app.w_room_chars order by 1, 2`;
      const bad = await call("u3", "w_x_split", ["r1", ["c3", "c4"], "p9", true]);
      expect(bad.status).toBe(500);
      expect(await sql`select room_id, character_id from app.w_room_chars order by 1, 2`).toEqual(before);
      expect(await n(sql, "select count(*)::int as n from app.w_rooms")).toBe(3);
      const ok = await call<{ room: string }>("u3", "w_x_split", ["r1", ["c3", "c4"], "p9", false]);
      expect(ok.body.ok).toBe(true);
      const fresh = ok.body.ok ? ok.body.data.room : "";
      expect((await sql`select character_id from app.w_room_chars where room_id = ${fresh} order by 1`).map((r) => r.character_id)).toEqual(["c3", "c4"]);
      expect(await n(sql, "select count(*)::int as n from app.w_room_chars where room_id = 'r1'")).toBe(4);
      return true;
    });
  }, 60_000);

  it("잠금의 차례: 방 · 캐릭터를 뒤섞어 잠그는 요청 300개(연결 4개)가 서로 기다리다 멈추지 않아요 — DB가 끊은 요청 0", async () => {
    await lab(async ({ sql, pool }) => {
      const logs: string[] = [];
      const small = pool(4);
      const call4 = async (who: string, name: string, args: unknown[]) => {
        const req = new Request(`http://home.test/api/door/${name}`, { method: "POST", headers: { "content-type": "application/json", host: "home.test", origin: "http://home.test", "sec-fetch-site": "same-origin", "x-who": who }, body: JSON.stringify({ args }) });
        return (await handleDoorRequest(req, name, { doors, db: () => small, viewer: viewerOf, log: (l) => void logs.push(l) })).status;
      };
      let seed = 7;
      const rnd = (k: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff), seed % k);
      const jobs: Promise<number>[] = [];
      for (let i = 0; i < 300; i++) {
        const a = rnd(6) + 1;
        const b = rnd(6) + 1;
        const kind = rnd(5);
        if (kind === 0) jobs.push(call4(`u${a}`, "w_x_send", [key(), "r1", `c${a}`, `글 ${i}`]));
        else if (kind === 1) jobs.push(call4(`u${a}`, "w_x_press", [key(), rnd(2) ? "r1" : "r2", `c${a}`, `e${i % 4}`, false]));
        else if (kind === 2) jobs.push(call4(`u${a}`, "w_x_pair", [`c${a}`, `c${b}`])); // (a, b)와 (b, a)가 섞여 와요
        else if (kind === 3) jobs.push(call4("gm", "w_x_multi", [rnd(2) ? ["r2", "r1", "r3"] : ["r3", "r1"], rnd(2) ? [`c${a}`, `c${b}`] : [`c${b}`, `c${a}`]]));
        else jobs.push(call4("gm", "w_x_day", ["w1", "r1", 1]));
      }
      const t0 = performance.now();
      const statuses = await Promise.all(jobs);
      const ms = performance.now() - t0;
      expect(statuses.filter((s) => s !== 200), "서버 오류로 끝난 요청").toEqual([]);
      expect(logs.filter((l) => /40P01|40001/.test(l)), "DB가 끊은 요청(서로 기다림)").toEqual([]);
      expect(await n(sql, "select count(*)::int as n from pg_locks where not granted"), "끝난 뒤 기다리는 잠금").toBe(0);
      console.log(`[W0-③] 뒤섞인 300개(연결 4) ${Math.round(ms)}ms · 끊긴 요청 0`);
      return true;
    });
  }, 90_000);

  it("(대조) 차례를 안 지키고 거꾸로 잠그면 DB가 한쪽을 끊어요 — 그래서 틀이 차례를 쥐어요 · 그런 오류는 '한 번 더'로 알아봐요", async () => {
    await lab(async ({ pool }) => {
      const p = pool(2);
      let aHas!: () => void;
      let bHas!: () => void;
      const aReady = new Promise<void>((r) => (aHas = r));
      const bReady = new Promise<void>((r) => (bHas = r));
      const naive = (first: string, second: string, mine: () => void, other: Promise<void>) =>
        p.begin(async (tx) => {
          await tx`select id from app.w_rooms where id = ${first} for update`;
          mine();
          await other;
          await tx`select id from app.w_rooms where id = ${second} for update`;
          return "ok";
        });
      const res = await Promise.allSettled([naive("r1", "r2", aHas, bReady), naive("r2", "r1", bHas, aReady)]);
      const failed = res.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
      expect(failed.length, "끊긴 쪽").toBe(1);
      expect((failed[0]!.reason as { code?: string }).code).toBe("40P01");
      expect(isRetryable(failed[0]!.reason)).toBe(true);
      return true;
    });
  }, 30_000);
});

describe("실험 W0-③ — 재기(28 문서 6-4): 메시지 하나의 CPU · DB 크기 · 사람마다 거른 목록의 빠르기", () => {
  it("메시지 · 카드 하나의 DB 크기 / 보내기 문 하나의 시간과 CPU / 5,000줄 방에서 새 줄만 읽기", async () => {
    await lab(async ({ sql, call }) => {
      // ── 보내기 문 하나(문 틀 전체: 값 검사 → 거래 → 번호표 → 방 잠금 → 줄 → 답) — 차례로 300번 ──
      const body200 = "가을 숲길을 걸으며 오늘 있었던 일을 천천히 떠올려 봤어요. ".repeat(6).slice(0, 200);
      for (let i = 0; i < 20; i++) await call("u1", "w_x_send", [key(), "r1", "c1", body200]); // 데우기
      const cpu0 = process.cpuUsage();
      const t0 = performance.now();
      const N = 300;
      for (let i = 0; i < N; i++) await call(`u${(i % 6) + 1}`, "w_x_send", [key(), "r1", `c${(i % 6) + 1}`, body200]);
      const ms = (performance.now() - t0) / N;
      const cpu = process.cpuUsage(cpu0);
      const cpuMs = (cpu.user + cpu.system) / 1000 / N;

      // ── 길 B의 받는 쪽: 새 줄만 읽는 가벼운 문 하나(같은 틀) ──
      const cpuR0 = process.cpuUsage();
      const tR0 = performance.now();
      for (let i = 0; i < N; i++) await call("u2", "w_x_since", ["r1", new Date(Date.now() - 5).toISOString()]);
      const msR = (performance.now() - tR0) / N;
      const cpuR = process.cpuUsage(cpuR0);
      const cpuRMs = (cpuR.user + cpuR.system) / 1000 / N;

      // ── 크기: 대사 50자 · 200자 · 지문 1,000자 · 카드(판정 · 전투) 각 1,000줄 ──
      const card = (i: number): unknown => ({ v: 1, t: "judge", title: "수색 판정", who: `c${(i % 6) + 1}`, stat: "관찰", dc: 12, dice: [3, 5], total: 8 + (i % 9), result: i % 3 ? "성공" : "실패", text: hangul(70) });
      const battle = (i: number): unknown => ({ v: 1, t: "combat", round: (i % 9) + 1, foes: [{ n: "감염된 사슴", hp: 40 - (i % 30), max: 40 }, { n: "울음꾼", hp: 22, max: 30 }], acts: [1, 2, 3, 4].map((k) => ({ c: `c${k}`, act: "attack", dmg: (i + k) % 11, line: hangul(30) })), left: 120 });
      // 되풀이되는 글은 DB가 눌러 담아 실제보다 작게 나와요 → 지어낸 무작위 한글로(나쁜 쪽 — 실제 글은 이보다 조금 작아요)
      let hs = 12345;
      const hangul = (len: number) => {
        let out = "";
        for (let k = 0; k < len; k++) {
          hs = (hs * 1103515245 + 12345) & 0x7fffffff;
          out += k % 7 === 6 ? " " : String.fromCharCode(0xac00 + (hs % 11172));
        }
        return out;
      };
      const kinds: Array<[string, (i: number) => { body: string; card: unknown }]> = [
        ["대사 50자", () => ({ body: hangul(50), card: null })],
        ["대사 200자", () => ({ body: hangul(200), card: null })],
        ["지문 1,000자", () => ({ body: hangul(1000), card: null })],
        ["가장 긴 글 5,000자(MSG_MAX)", () => ({ body: hangul(MSG_MAX), card: null })],
        ["판정 카드", (i) => ({ body: "", card: card(i) })],
        ["전투 카드", (i) => ({ body: "", card: battle(i) })],
      ];
      const sizes: string[] = [];
      for (const [label, make] of kinds) {
        await sql`truncate app.w_messages`;
        const rows = Array.from({ length: 1000 }, (_, i) => {
          const m = make(i);
          return { id: `m${label.length}-${i}`, room_id: "r2", seq: 100000 + i, a_seq: i, kind: m.card ? "card" : "chat", character_id: "c1", speaker_name: "이름", author_id: "u1", body: m.body, scope: "room", card: m.card ? sql.json(m.card as never) : null };
        });
        await sql`insert into app.w_messages ${sql(rows)}`;
        await sql`vacuum analyze app.w_messages`;
        const [r] = await sql`select pg_total_relation_size('app.w_messages')::int as total, pg_relation_size('app.w_messages')::int as heap, (select avg(pg_column_size(m.*))::int from app.w_messages m) as row`;
        sizes.push(`${label} = 줄 ${r!.row}B · 색인까지 ${Math.round((r!.total as number) / 1000)}B`);
      }

      // ── 5,000줄 방(귓속말 10% · GM만 2%)에서 새 줄 50개 · 처음 50개를 사람마다 걸러 읽기 ──
      await sql`truncate app.w_messages, app.w_message_targets`;
      const big = Array.from({ length: 5000 }, (_, i) => ({
        id: `b${i}`,
        room_id: "r1",
        seq: 200000 + i,
        a_seq: i,
        kind: "chat",
        character_id: `c${(i % 6) + 1}`,
        speaker_name: "이름",
        author_id: `u${(i % 6) + 1}`,
        body: body200,
        scope: i % 50 === 0 ? "gm" : i % 10 === 3 ? "chars" : "room",
        created_at: new Date(Date.UTC(2026, 0, 1) + i * 1000),
      }));
      for (let i = 0; i < big.length; i += 500) await sql`insert into app.w_messages ${sql(big.slice(i, i + 500))}`;
      const targets = big.filter((m) => m.scope === "chars").map((m, i) => ({ message_id: m.id, character_id: `c${(i % 6) + 1}` }));
      for (let i = 0; i < targets.length; i += 500) await sql`insert into app.w_message_targets ${sql(targets.slice(i, i + 500))}`;
      await sql`create index if not exists w_messages_room_time on app.w_messages (room_id, created_at, id)`;
      await sql`analyze app.w_messages`;
      await sql`analyze app.w_message_targets`;
      const mid = async (fn: () => Promise<unknown>) => {
        const t: number[] = [];
        for (let i = 0; i < 40; i++) {
          const s = performance.now();
          await fn();
          t.push(performance.now() - s);
        }
        t.sort((a, b) => a - b);
        return t[Math.floor(t.length / 2)]!;
      };
      const tail = new Date(Date.UTC(2026, 0, 1) + 4950 * 1000).toISOString();
      const head = "1970-01-01T00:00:00Z";
      const timings: string[] = [];
      for (const who of ["u2", "gm", "u9"]) {
        const a = await mid(() => visibleSince(sql, who, "r1", tail, 50));
        const b = await mid(() => visibleSince(sql, who, "r1", head, 50));
        timings.push(`${who === "u9" ? "구경꾼" : who === "gm" ? "GM" : "참여자"} 새 줄 ${a.toFixed(2)}ms · 처음 50줄 ${b.toFixed(2)}ms`);
      }
      // 걸러진 것이 맞는지: 참여자 u2 = 방 전체 + c2가 받은 귓속말만 · 구경꾼 = 방 전체만 · GM = 전부
      const all = async (who: string) => (await visibleSince(sql, who, "r1", head, 100000)).length;
      const roomN = big.filter((m) => m.scope === "room").length;
      const c2N = targets.filter((t) => t.character_id === "c2").length;
      expect(await all("u9")).toBe(roomN);
      expect(await all("u2")).toBe(roomN + c2N);
      expect(await all("gm")).toBe(5000);
      const leak = await visibleSince(sql, "u2", "r1", head, 100000);
      expect(leak.every((m) => !("seq" in m) && !("author_id" in m)), "차례 번호 · 쓴 계정은 안 실려요").toBe(true);

      console.log(
        `[W0-③ 재기] 보내기 문 하나 ${ms.toFixed(2)}ms · CPU ${cpuMs.toFixed(2)}ms / 새 줄 읽기 문 하나 ${msR.toFixed(2)}ms · CPU ${cpuRMs.toFixed(2)}ms(이 컴퓨터 · DB가 같은 컴퓨터)\n` +
          `[W0-③ 재기] 크기(1,000줄 평균): ${sizes.join(" / ")}\n` +
          `[W0-③ 재기] 5,000줄 방: ${timings.join(" / ")}`,
      );
      expect(cpuMs).toBeLessThan(20); // 터무니없이 느려지면 알아채려고(재는 값이라 넉넉하게)
      return true;
    });
  }, 180_000);
});
