import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { Sheet } from "@/lib/world/engine/types";
import { TRY } from "@/lib/world/limits";
import type { MsgLine } from "@/lib/world/types";
import type { SparAskIn } from "@/lib/world/spars";
import { load } from "@/lib/world/try/board";
import type { How, TryBase, TryChar, TryReq } from "@/lib/world/try/form";
import { rebase, startTry, type TryState } from "@/lib/world/try/state";
import { step } from "@/lib/world/try/step";
import { dice, tapeOf } from "@/lib/world/try/tape";
import { tryWorld, type TryWorld } from "@/lib/world/try/world";
import { TY } from "@/lib/world/textTry";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { eff, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { diceOf, rngOf } from "../world/fuzz/gen";
import { Sim, makeWorld, nextStep, type DriveState, type Req, type Res } from "../world/fuzz/sim";
import { ENTRY, PAL, digest, fuzzBoard, seedFuzz } from "./fuzzWorld";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect } from "./helpers";
import { memoryStore } from "./memStore";

/**
 * 시험 플레이(W9-⑤-나 · D11-W9-5 5장) — ① 자료를 주는 문은 그 세계의 GM · 공동 GM만(Y212) ② 아무 흔적도 안 남음(P17) ③ **놀 때와 같은 결과**:
 * 무작위 세계를 DB에 심고, 문이 준 자료로 만든 시험 플레이와 메모리 판(tests/db/world-fuzz.test.ts가 진짜 문과 똑같다고 지키는 것)에 같은 요청 · 같은 주사위를 줘서 답 · 판 · 줄을 견줘요.
 * 긴 판: FUZZ_TRY_N=300 npm run test:db -- tests/db/world-try.test.ts
 */
const N = Number(process.env.FUZZ_TRY_N ?? 24);
const FROM = Number(process.env.FUZZ_SEED ?? 1);
const sql = connect(8);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
let snap: Snap;
let browsers = new Map<string, Browser>();
async function as(who: Person): Promise<Browser> {
  if (who === "guest" || who === "left") return new Browser();
  const had = browsers.get(who);
  if (had) return had;
  const b = new Browser();
  await b.signIn(who as keyof typeof LOGIN, false);
  browsers.set(who, b);
  return b;
}
type Ans = { ok: boolean; data?: unknown; error?: string; reason?: string };
const call = async (who: Person, door: string, ...args: unknown[]) => (await (await as(who)).call(door, ...args)).body as Ans;
const good = async <T,>(who: Person, door: string, ...args: unknown[]): Promise<T> => {
  const r = await call(who, door, ...args);
  expect(r.ok, `${who} ${door} ${JSON.stringify(r)}`).toBe(true);
  return r.data as T;
};
const peopleOf = (n: string): Person[] => SHEET.find((l) => l.id === n)!.who as Person[];
/** 세계형 표 전부의 모습(한 글자라도 바뀌면 달라져요) */
async function shape(): Promise<Record<string, string>> {
  const tables = await sql`select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and c.relkind = 'r' and c.relname like 'w\\_%' order by 1`;
  const out: Record<string, string> = {};
  for (const { t } of tables) out[t as string] = ((await sql`select coalesce(md5(string_agg(x::text, '|' order by x::text)), '') as h from ${sql(`app.${t as string}`)} x`)[0]!.h as string) ?? "";
  return out;
}

beforeAll(async () => {
  snap = await snapshotDb(sql);
  _setStorageForTests(memoryStore());
});
afterAll(async () => {
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});
async function plain(): Promise<void> {
  await restoreDb(sql, snap);
  browsers = new Map();
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await seedWorlds(sql);
  await seedPlay(sql);
  await seedState(sql);
}

describe("시험 플레이의 자료 — 누가 · 흔적", () => {
  beforeEach(async () => {
    await plain();
    await sql`insert into app.w_flag_defs (id, world_id, name, scope) values ('f-tr', ${W.guest}, 'CANARY-TR 플래그', 'world')`;
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, hidden, data) values ('it-tr', ${W.guest}, 'item', 'CANARY-TR 물건', 'canary-tr 물건', true, ${sql.json({ cat: "c1", use: "self", effs: [eff("hp", 5)] } as never)})`;
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, owner_char, data) values ('sk-tr', ${W.guest}, 'skill', 'CANARY-TR 스킬', 'canary-tr 스킬', ${P.one}, '{}')`;
    await sql`insert into app.w_flag_values (world_id, flag_id) values (${W.guest}, 'f-tr') on conflict do nothing`;
  });
  const ARGS: Record<string, unknown[]> = { Y212: ["w_try_base", W.guest], "Y212-more": ["w_try_more", W.guest, 0], "Y212-char": ["w_try_char", W.guest, P.one] };
  for (const [id, [door, ...args]] of Object.entries(ARGS))
    it(`${id}: ${SHEET.find((l) => l.id === id)!.say}`, async () => {
      for (const who of peopleOf(id)) {
        const r = await call(who, door as string, ...args);
        expect(r.ok, `${who}`).toBe(false);
        expect(JSON.stringify(r), who).not.toContain("CANARY");
      }
      const before = await shape();
      for (const who of ["member1", "member2"] as const) expect(JSON.stringify(await good(who, door as string, ...args)), who).toContain("CANARY-TR");
      expect(await shape()).toEqual(before);
    });
  it("Y212-char: 다른 세계의 캐릭터 · 없는 번호 · 이상한 값은 없는 캐릭터 — 그 세계의 GM이어도", async () => {
    expect(await call("member1", "w_try_char", W.guest, P.shut)).toMatchObject({ ok: false, error: "notfound" });
    expect(await call("member1", "w_try_char", W.guest, "no-such")).toMatchObject({ ok: false, error: "notfound" });
    for (const bad of [null, 1, {}, ""]) expect((await call("member1", "w_try_char", W.guest, bad)).ok).toBe(false);
    for (const bad of [null, -1, 1.5, "0", 1e9]) expect((await call("member1", "w_try_more", W.guest, bad)).ok).toBe(false);
  });
  it("준비 중인 세계는 복사할 캐릭터가 없어요 · 자료는 줘요", async () => {
    await sql`update app.w_worlds set status = 'prep' where id = ${W.guest}`;
    expect((await good<TryBase>("member1", "w_try_base", W.guest)).chars).toEqual([]);
    expect(await call("member1", "w_try_char", W.guest, P.one)).toMatchObject({ ok: false, error: "notfound" });
  });
  it("목록이 크면 나눠서 — 이어 받으면 빠짐 · 겹침 없이 전부", async () => {
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, ord, data) select 'big-' || i, ${W.guest}, 'item', '물건 ' || i, '물건 ' || i, i, jsonb_build_object('memo', repeat('가', 30000)) from generate_series(1, 120) i`;
    const first = await good<TryBase>("member1", "w_try_base", W.guest);
    expect(first.next).not.toBeNull();
    expect(JSON.stringify(first.list).length).toBeLessThan(TRY.load * 1.2 + 50_000);
    const all = [...first.list];
    for (let next = first.next; next !== null; ) {
      const more = await good<Pick<TryBase, "list" | "next">>("member1", "w_try_more", W.guest, next);
      expect(more.list.length).toBeGreaterThan(0);
      all.push(...more.list);
      next = more.next;
    }
    const want = await sql`select id from app.w_list_items where world_id = ${W.guest} and kind <> 'skill'`;
    expect(all.map((r) => r.id).sort()).toEqual(want.map((r) => r.id as string).sort());
  });
  it("P17: 시험에서 누르고 · 전투하고 · 물건을 쓰고 · 플래그를 켜고 · 일차를 넘겨도 — 세계형 표 전부가 한 글자도 안 바뀌고 · 서버를 부른 적도 없어요", async () => {
    await seedAgain(3);
    const t = await good<TryBase>("member1", "w_try_base", W.guest);
    const w = tryWorld(t, t.entries, t.flags);
    const before = await shape();
    const real = globalThis.fetch;
    let asked = 0;
    globalThis.fetch = (() => { asked++; throw new Error("서버를 불렀어요"); }) as never;
    try {
      let st = startTry(w, { judge: "ok", luck: "roll", place: PAL.places!.here, entry: "", who: "even", mates: 2, stats: {}, bars: {}, bag: [], copy: "", day: 1, tz: 0, lv: {}, on: [] }, null, Date.now());
      const how: How = { judge: "ok", luck: "roll" };
      const go = (q: TryReq) => { const r = step(w, st, q, how); if (r.ok) st = r.st; return r.ok; };
      expect(go({ t: "press", entry: ENTRY, char: "try-me", force: true })).toBe(true);
      expect(go({ t: "flag", key: PAL.flags.world, on: true })).toBe(true);
      expect(go({ t: "put", puts: [{ k: "bar", at: "try-me", x: "hp", was: st.sheets.get("try-me")!.bars.hp, to: 10 } as never] })).toBe(true);
      go({ t: "end" });
      expect(go({ t: "wait", ms: 86_400_000 })).toBe(true);
      expect(go({ t: "day", to: 9 })).toBe(true);
      expect(st.lines.length).toBeGreaterThan(0);
    } finally {
      globalThis.fetch = real;
    }
    expect(asked).toBe(0);
    expect(await shape()).toEqual(before);
  });
});

describe("시험용 자리는 서버에 없어요", () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : /\.tsx?$/.test(f.name) ? [join(dir, f.name)] : []));
  it("서버의 세계형 코드는 시험의 판정(rig) · 시험 엔진을 안 써요(모양만 가져와요) — 정한 결과로 놀 때의 주사위를 바꿀 길이 없게", () => {
    for (const f of files("lib/world/server")) {
      const s = readFileSync(f, "utf8");
      expect(/\brig\b/.test(s), f).toBe(false);
      for (const m of s.matchAll(/import (type )?[^;]*from "[^"]*(?:\/try\/|textRig|engine\/rig)[^"]*"/g)) expect(m[1], `${f}: ${m[0]}`).toBe("type ");
    }
    expect(/\brig\b/.test(readFileSync("lib/world/kit/make.ts", "utf8"))).toBe(false);
  });
  it("시험 엔진은 문(lib/world/data)도 서버 것도 안 가져와요", () => {
    for (const f of files("lib/world/try")) expect(/from "[^"]*(\/data|\/server\/|lib\/data)[^"]*"/.test(readFileSync(f, "utf8")), f).toBe(false);
  });
});

/* ── 놀 때와 같은 결과 ── */

async function seedAgain(seed: number): Promise<void> {
  await restoreDb(sql, snap);
  browsers = new Map();
  await seedFuzz(sql, seed, 1);
}
/** 문이 준 자료로 그 방의 모습을 그대로 — 캐릭터는 진짜 번호로 · 걸어 둔 것(교환 · 같이 하는 퀘스트)도 남겨서 */
async function sameRoom(w: TryWorld, t: TryBase, now: number): Promise<TryState> {
  const st = startTry(w, { judge: "roll", luck: "roll", place: PAL.places!.here, entry: "", who: "even", mates: 0, stats: {}, bars: {}, bag: [], copy: "", day: t.day, tz: 0, lv: {}, on: t.on }, null, now);
  const room = st.rooms[0]!;
  const ids = (await sql`select character_id as id from app.w_room_chars where room_id = ${R.open} order by added_at, character_id`).map((r) => r.id as string);
  st.sheets.clear();
  const skills: TryChar["skills"] = [];
  const held = await fuzzBoard(sql);
  for (const id of ids) {
    const got = await good<TryChar>("member1", "w_try_char", W.guest, id);
    const s: Sheet = rebase(got, id, now, 0);
    st.sheets.set(id, { ...s, held: got.sheet.held, money: got.sheet.money, dareC: got.sheet.dareC, pat: got.sheet.pat, quests: got.sheet.quests });
    skills.push(...got.skills);
    for (const f of got.flags) st.on.add(`${f}@${id}`);
  }
  st.skills = skills;
  st.pairs = (await sql`select a, b from app.w_pairs where world_id = ${W.guest} and at is not null`).map((x) => [x.a as string, x.b as string]);
  room.chars = held.b.chars.map((c) => c.id);
  return st;
}
async function one(seed: number): Promise<{ steps: number; cut: string }> {
  await seedAgain(seed);
  const t = await good<TryBase>("member1", "w_try_base", W.guest);
  expect(t.next).toBeNull();
  const w = tryWorld(t, t.entries, t.flags);
  const start = await fuzzBoard(sql);
  const sim = new Sim(makeWorld(seed), null, PAL, start.b, start.kit, start.entry);
  const now0 = (sim.now = Date.now());
  let st = await sameRoom(w, t, now0);
  const how: How = { judge: "roll", luck: "roll" };
  const map = new Map<string, string>([[sim.board.room, st.rooms[0]!.id]]);
  const first = st.rooms[0]!.id;
  const back = () => new Map([...map].map(([a, b]) => [b, a]));
  const view = (room: string) => load({ w, s: structuredClone(st), by: tapeOf([], how, () => 1) }, room).b;
  const r = rngOf(seed * 7919 + 13);
  const ds: DriveState = { left: r.int(1, 3), joined: 0 };
  let steps = 0;
  let cut = "";
  const at = (what: string) => `씨앗 ${seed} · ${steps}번째 걸음 · ${what}`;
  expect(digest(view(first)), at("처음 모습")).toEqual(digest(sim.board));
  const sameRow = (char: string | null, item: string | undefined, row: string): string => (item === undefined ? row : (st.sheets.get(char ?? "")?.bag.find((x) => x.item === item && x.slot === null)?.id ?? row));
  const itemAt = (char: string | null, row: string | undefined) => (row === undefined ? undefined : sim.board.sheets.get(char ?? "")?.bag.find((x) => x.id === row)?.item);
  for (;;) {
    // 대련은 사람 줄의 단추로 신청해요 — 시험 플레이에는 그 단추가 없어서, 대련을 켠 세계(다섯에 하나)는 **신청만 빼고** 끝까지 견줘요(9단계 뒤 검토 — 전에는 첫 신청에서 그만뒀어요)
    const s = nextStep(sim, r, ds, { mutate: false, spar: false });
    if (!s) break;
    if (++steps > 400) throw new Error(at("400걸음 안에 안 끝났어요"));
    const req: Req = s.t === "req" ? s.req : { t: "end" };
    if (s.t === "deadend") sim.deadEnds.push(s.what);
    if (req.t === "spar" || req.t === "crowd") { cut = req.t; break; } // 이제 안 나와요(위에서 뺐어요) — 나오면 그만둔 것으로 세서 아래가 잡아요
    if (s.t === "req" && s.adv) sim.now += s.adv;
    st.now = sim.now;
    st.at = map.get(sim.board.room)!;
    const auto = sim.board.run && sim.board.run.entry !== ENTRY ? (sim.board.run.wait?.block ?? null) : null;
    const act = req.t === "answer" ? req.act : null;
    const row = act?.t === "battle" && act.a.t === "item" ? act.a.row : undefined;
    const bet = act?.t === "yes" ? (act as { dare?: SparAskIn["bet"] }).dare?.i?.row : undefined;
    if (bet !== undefined) { cut = "spar"; break; }
    const item = req.t === "answer" ? itemAt(req.char, row) : undefined;
    const roll = diceOf(rngOf(seed * 31 + steps));
    const q: TryReq =
      req.t === "press" ? { t: "press", entry: ENTRY, char: req.char ?? "" }
      : req.t === "answer" ? { t: "answer", char: req.char, block: auto !== null && req.block === auto ? st.rooms.find((x) => x.id === st.at)!.run!.wait!.block : req.block, act: row !== undefined ? ({ ...act, a: { ...(act as { a: object }).a, row: sameRow(req.char, item, row) } } as never) : req.act }
      : req.t === "mut" ? req : req.t === "tick" ? { t: "tick" } : req.t === "end" ? { t: "end" } : { t: "timer" };
    // GM이 누르기 · 지난 날짜로 누르기는 시험에 없어요 — 메모리 판에도 안 보내요
    if (req.t === "press" && (req.char === null || req.day !== sim.board.day)) continue;
    const mem = sim.request(req, diceOf(rngOf(seed * 31 + steps)));
    const got = step(w, st, q, how, [], { roll, one: true });
    const mine: Res = got.ok ? { ok: true, settled: got.settled === true } : "no" in got ? { ok: false, why: got.no.why === "gone" ? "notfound" : got.no.why } : { ok: false, why: "ask" };
    expect(mine, at(`답 — ${JSON.stringify(req)}`)).toEqual(mem.ok || mem.why !== "forbidden" ? mem : { ok: false, why: "not_in_room" });
    if (got.ok) st = got.st;
    // 새 방 짝짓기 — 장소 · 든 캐릭터로
    const fresh = st.rooms.filter((x) => ![...map.values()].includes(x.id));
    for (const m of sim.made.filter((x) => !map.has(x))) {
      const look = (p: string | null, c: readonly string[]) => JSON.stringify([p, [...c].sort()]);
      const x = sim.rooms.get(m)!;
      const i = Math.max(0, fresh.findIndex((y) => look(y.place, y.chars) === look(x.place, x.chars)));
      expect(fresh.length, at("새 방 수")).toBeGreaterThan(0);
      map.set(m, fresh.splice(i, 1)[0]!.id);
    }
    expect(fresh, at("남는 방")).toEqual([]);
    expect(digest(view(map.get(sim.board.room)!)), at(`판의 모습 — ${JSON.stringify(req)}`)).toEqual(digest(sim.board));
    for (const [m, x] of sim.rooms) { const y = st.rooms.find((z) => z.id === map.get(m))!; expect([y.place, [...y.chars].sort()], at(`방 ${m}`)).toEqual([x.place, [...x.chars].sort()]); }
  }
  // 횟수 · 대화의 줄(시험에서만 나오는 줄은 빼고)
  const asSim = (k: string) => k.replace(/:r:([^:]+)/, (x, m: string) => (back().has(m) ? `:r:${back().get(m)}` : x));
  const byKey = ([a]: [string, number], [b]: [string, number]) => (a < b ? -1 : 1);
  const mineCounts = [...st.counts].filter(([, n]) => n > 0).map(([k, n]): [string, number] => [asSim(k), n]).sort(byKey);
  expect(mineCounts, at("횟수")).toEqual([...sim.board.counts].filter(([k, n]) => n > 0 && !start.b.counts.has(k)).sort(byKey));
  const stOf = (c: unknown) => (c && typeof c === "object" && "st" in c ? ((c as { st: string }).st ?? null) : null);
  for (const [m, id] of map) {
    const mineL = st.lines.filter((x) => x.room === id && !(x.l.gm && "entry" in x.l.gm && x.l.gm.entry === TY.mark)).map((x) => [x.l.kind, x.l.scope, [...x.l.to].sort(), x.l.text, stOf(cardOf(x.l))]);
    const born = sim.born.get(m) ?? 0;
    const want = sim.log.filter((l, i) => l.room === m || (l.room === "*" && i >= born)).map((l) => [l.kind, l.scope, l.to, l.text, l.st]);
    // 시험은 마지막 TRY.lines줄만 들고 있어요
    expect(mineL, at(`대화의 줄 — ${m}`)).toEqual(st.lines.length < TRY.lines ? want : want.slice(-mineL.length));
  }
  return { steps, cut };
}
/** 줄의 카드 — 종류마다 다른 칸에 있어요 */
const cardOf = (l: MsgLine): unknown => l.flow ?? l.choice ?? l.judge ?? l.give ?? null;

describe("시험 플레이 = 놀 때", () => {
  it("주사위는 눈의 범위 안", () => {
    for (let i = 0; i < 500; i++) expect(dice(2, 6)).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < 500; i++) expect(dice(1, 20)).toBeLessThanOrEqual(20);
  });
  it(`씨앗 ${FROM} ~ ${FROM + N - 1}: 같은 요청 · 같은 주사위면 답 · 판 · 줄이 같아요`, async () => {
    let steps = 0;
    const cuts: Record<string, number> = {};
    for (let seed = FROM; seed < FROM + N; seed++) {
      const got = await one(seed);
      steps += got.steps;
      if (got.cut) cuts[got.cut] = (cuts[got.cut] ?? 0) + 1;
    }
    console.log(`[시험 플레이 견주기] 씨앗 ${N}개 · 걸음 ${steps} · 도중에 그만둔 것 ${JSON.stringify(cuts)}`);
    expect(steps).toBeGreaterThan(N * 2);
    expect(cuts).toEqual({});
  }, 60_000 + N * 4_000);
});
