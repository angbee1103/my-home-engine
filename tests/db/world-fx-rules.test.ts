import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { takeSnapshot } from "../../db/snapshot.mjs";
import { applyBackup } from "@/lib/server/backup/apply";
import { pickBackup, tableCols } from "@/lib/server/backup/read";
import { GUEST } from "@/lib/server/door";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { CharView, MsgPage, PlayView } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { addBag, seedState } from "../seed/stateSeed";
import { PERSON_ID } from "../seed/people";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { MIGRATIONS, asReader, connect, rolledBack } from "./helpers";
import { canSend, fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W7-⑥ "효과 규칙"(D11-W7-5 12-7 · D11-W7-6): 턴이 줄어드는 때 · "다음 N번" · 일차로 끝나기 · 겹.
 * 셈만의 시험은 tests/unit/world-fx-rules.test.ts. 세계는 W.guest(GM = 멤버 1) · 참여자: 하나(co) · 두울(co2) — 둘 다 R.open에.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
let seq = 0;
const key = () => `t-fxr${String(++seq).padStart(16, "0")}`;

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
const call = async (who: Person, door: string, ...args: unknown[]) => (await (await as(who)).call(door, ...args)).body;
const good = async <T,>(who: Person, door: string, ...args: unknown[]): Promise<T> => {
  const r = await call(who, door, ...args);
  expect(r.ok, `${who} ${door} ${JSON.stringify(r)}`).toBe(true);
  return r.data as T;
};
const line = (id: string) => SHEET.find((l) => l.id === id)!;
const peopleOf = (l: (typeof SHEET)[number]): Person[] => (Array.isArray(l.who) ? (l.who as Person[]) : [l.who as Person]);
const listOf = async (kind: string, name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = ${kind} and name = ${name}`)[0]!.id as string;
let ord = 50;
const put = async (char: string, name: string, n = 1): Promise<string> => {
  const id = `b-${++ord}`;
  await addBag(sql, id, char, await listOf("item", name), { n, ord: ++ord });
  return id;
};
const eat = async (name: string, who: Person = "co", char: string = P.one) => good(who, "w_item_use", R.open, char, await put(char, name), null, key());
const entry = async (id: string, blocks: unknown[], kind = "act") =>
  sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values (${id}, ${W.guest}, null, ${`진입 ${id}`}, ${kind}, ${++ord}, ${sql.json({ blocks } as never)})`;
const press = (id: string, who: Person = "co", char: string | null = P.one, day: number | null = null) => call(who, "w_press", R.open, id, char, day, key());
type Fx = { k: string; pick: string; amt: number; ends: string; left_n: number | null; uses_n: number | null; day_n: number | null; ord: number };
const fxOf = async (char: string = P.one) => (await sql`select k, pick, amt::float as amt, ends, left_n, uses_n, day_n, ord from app.w_effects where character_id = ${char} order by ord, id`) as unknown as Fx[];
const play = async (who: Person = "guest") => good<PlayView>(who, "w_play", W.guest);
const faceFx = async (who: Person = "guest", char: string = P.one) => (await play(who)).chars.find((c) => c.id === char)!.face.fx;
const msgs = async (who: Person = "guest") => (await good<MsgPage>(who, "w_msgs", R.open, null)).lines;
const bonuses = async () => (await msgs()).flatMap((l) => (l.kind === "judge" ? ((l.flow ?? l.judge) as { rolls: { bonus: number; stat: number }[] }).rolls.map((r) => r.bonus) : []));
const dayN = async () => Number((await sql`select coalesce(max(day_n), 0) as n from app.w_world_state where world_id = ${W.guest}`)[0]!.n);
const dayNow = async () => Number((await sql`select coalesce(max(day), 1) as n from app.w_world_state where world_id = ${W.guest}`)[0]!.n);
const eff = (k: string, v: number, o: object = {}) => ({ k, pick: "", tg: "me", parts: v ? [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }] : [], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const roll = { id: "j1", t: "roll", v: { kind: "search", stat: "s1", dc: 8 } };
const RAW = { n: "기합", eff: [eff("stat", 2, { pick: "s1", dur: "turn", durN: 3 })], cnt: "inf", cntN: 1, cost: "none", costB: "hp", costI: "", costA: "explore", costN: 1, stack: 3 };
const setSkill = (raw: object, id: string | null = null, who: Person = "member1") => call(who, "w_skill_set", P.one, id, raw, key());
const cast = (id: string, k = key()) => call("co", "w_skill_use", R.open, P.one, id, null, k);
const passDay = async () => { const d = await dayNow(); const r = await press("e-day", "co2", P.two, d); expect(r.ok, JSON.stringify(r)).toBe(true); };

beforeAll(async () => {
  snap = await snapshotDb(sql);
  await canSend(sql);
  _setStorageForTests(memoryStore());
});
beforeEach(async () => {
  await restoreDb(sql, snap);
  browsers = new Map();
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await seedWorlds(sql);
  await seedPlay(sql);
  await seedState(sql);
  env.set();
  _setRollForTests((_a, max) => max);
  process.env.WORLD_LAB = "1";
  await good("member1", "w_lab", R.open, "give", P.one, key());
  await good("member1", "w_lab", R.open, "places", null, key());
  for (const c of [P.one, P.two]) await sql`delete from app.w_inventory where character_id = ${c}`;
  await sql`delete from app.w_effects`;
  for (const c of [P.one, P.two]) await sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${c}, ${W.guest}, 50, 0, 100, 100) on conflict (character_id) do update set hp = 50, pol = 0, men = 100, money = 100`;
  await sql`update app.w_rooms set place_id = null where id = ${R.open}`;
  await entry("e-roll", [roll], "search");
  await entry("e-day", [{ id: "dd1", t: "time", v: { mode: "day" } }]);
  await entry("e-wait", [{ id: "cc1", t: "choice", v: { q: "?", opts: [{ t: "가" }, { t: "나" }], who: "presser" } }]);
  await sql`delete from realtime.messages`;
});
afterAll(async () => {
  env.clear();
  delete process.env.WORLD_LAB;
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  Y147: async () => {
    await eat("이야기 책갈피");
    await eat("이야기 책갈피", "co2", P.two);
    expect((await faceFx("guest", P.two)).map((f) => f.ends)).toEqual(["story"]);
    // 다른 방 · 다른 사람이 일차를 넘긴 바로 뒤, 아직 아무도 그 캐릭터를 안 실은 순간에도 겉에 없어요(줄은 남아 있게 일부러 수만 올려요)
    await sql`insert into app.w_world_state (world_id, day_n) values (${W.guest}, 1) on conflict (world_id) do update set day_n = app.w_world_state.day_n + 1`;
    expect((await fxOf()).length).toBe(1);
    for (const who of ["guest", "co", "member1"] as const) expect((await play(who)).chars.flatMap((c) => c.face.fx), who).toEqual([]);
    const inner = async (who: Person, world: string) => { const got = await asReader(sql, PERSON_ID[who], (tx) => tx.unsafe(`select * from app.w_char_faces('${world}')`)); return got.kind === "rows" ? (got.rows as { fx: unknown[] }[]) : []; };
    const raw = await inner("co", W.guest);
    expect([raw.length > 1, raw.flatMap((r) => r.fx)]).toEqual([true, []]);
    // 구경이 막힌 세계의 겉은 세계 밖 사람 · 승인 대기 · 참여자가 아닌 홈 주인에게 0줄(함수를 다시 만든 뒤에도)
    for (const who of ["guest", "pending", "owner"] as const) expect(await inner(who, W.closed), who).toEqual([]);
    expect(await sql`select has_function_privilege('public', 'app.w_char_faces(text)', 'execute') as p`).toEqual([{ p: false }]);
  },
  Y148: async () => {
    const r = await setSkill({ ...RAW, stack: 3 });
    const id = (r.data as { id: string }).id;
    const data = async () => (await sql`select data from app.w_list_items where id = ${id}`)[0]!.data;
    const was = await data();
    for (const stack of [0, 100, -1, 2.5, "3", null]) expect((await setSkill({ ...RAW, stack }, id)).ok, `겹 ${stack}`).toBe(false);
    for (const durN of [0, 100, "2"]) expect((await setSkill({ ...RAW, eff: [eff("roll_search", 1, { dur: "next", durN })] }, id)).ok, `다음 ${durN}번`).toBe(false);
    for (const who of peopleOf(line("Y148")).filter((x) => x !== "member1")) expect((await setSkill({ ...RAW, stack: 9 }, id, who)).ok, who).toBe(false);
    expect(await data()).toEqual(was);
    // 쓸 때 같이 보낸 값은 무시
    expect((await call("co", "w_skill_use", R.open, P.one, id, null, key(), { uses: 99, left: 99, stack: 99, day: 99 })).ok).toBe(true);
    expect(await fxOf()).toMatchObject([{ left_n: 3, uses_n: null, day_n: null }]);
  },
  R42: async () => {
    // 판정은 늘 실패(1) · 확률은 100%라 성공
    await eat("솜씨 시럽");
    expect(await fxOf()).toMatchObject([{ k: "craft_rate", ends: "next", uses_n: 2 }]);
    _setRollForTests(() => 1);
    const rec = await listOf("recipe", "횃불 묶기");
    await sql`update app.w_list_items set data = data || '{"succ": 99}'::jsonb where id = ${rec}`;
    const mats = (await sql`select data -> 'mats' as m from app.w_list_items where id = ${rec}`)[0]!.m as { i: string; c: number }[];
    for (const m of mats) await addBag(sql, `b-${++ord}`, P.one, m.i, { n: Math.min(10, m.c * 3), ord: ++ord });
    const make = (k = key()) => call("co", "w_craft_make", R.open, P.one, rec, k);
    const got = await Promise.all([make(), make()]);
    expect(got.map((g) => (g.data as { res: { win: boolean } } | undefined)?.res.win), JSON.stringify(got)).toEqual([true, true]);
    expect(await fxOf(), "두 번 쓰고 없어짐").toEqual([]);
    const third = await make();
    expect((third.data as { res: { win: boolean } }).res.win, "세 번째에는 안 붙음").toBe(false);
    // 같은 번호표로 두 번이면 한 번만 줄어요
    await eat("솜씨 시럽");
    for (const m of mats) await addBag(sql, `b-${++ord}`, P.one, m.i, { n: Math.min(10, m.c * 3), ord: ++ord });
    const k = key();
    await Promise.all([make(k), make(k)]);
    await make(k);
    expect((await fxOf()).map((f) => [f.k, f.uses_n])).toEqual([["craft_rate", null]]);
  },
  R43: async () => {
    const id = ((await setSkill(RAW)).data as { id: string }).id;
    for (let i = 0; i < 3; i++) expect((await cast(id)).ok).toBe(true);
    const first = Math.min(...(await fxOf()).map((f) => f.ord));
    const got = await Promise.all([cast(id), cast(id)]);
    expect(got.map((g) => g.ok)).toEqual([true, true]);
    const now = await fxOf();
    expect([now.length, now.some((f) => f.ord === first), new Set(now.map((f) => f.ord)).size]).toEqual([3, false, 3]);
    expect((await play()).chars.find((c) => c.id === P.one)!.face.stats.s1! - (await play()).chars.find((c) => c.id === P.one)!.stats.s1!).toBe(6);
  },
};

describe("정답지 — W7-⑥(효과 규칙)", () => {
  for (const l of SHEET.filter((x) => x.since === "W7-6")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("턴이 줄어드는 때(B1)", () => {
  it("1턴 판정 보너스 물건이 그 진입의 판정에 붙고 사라져요 · 기다리는 흐름에서는 끝날 때 줄어요", async () => {
    await eat("집중 사탕");
    await good("co", "w_press", R.open, "e-roll", P.one, null, key());
    expect([await bonuses(), await fxOf()]).toEqual([[5], []]);
    await eat("집중 사탕");
    await good("co", "w_press", R.open, "e-wait", P.one, null, key());
    expect([(await fxOf()).map((f) => f.left_n), (await sql`select jsonb_array_length(data -> 'turn') as n from app.w_runs where room_id = ${R.open}`)[0]!.n]).toEqual([[1], 1]);
    await good("co", "w_answer", R.open, "cc1", { t: "pick", n: 0 }, P.one, key());
    expect(await fxOf()).toEqual([]);
  });
  it("함정의 1턴 기절이 다음 누름을 막고 풀려요", async () => {
    await entry("e-trap", [{ id: "tt1", t: "effect", v: { list: [eff("stun", 0, { pick: "all", dur: "turn", durN: 1 })], who: "presser" } }]);
    await good("co", "w_press", R.open, "e-trap", P.one, null, key());
    expect(await fxOf()).toMatchObject([{ k: "stun", left_n: 1 }]);
    expect(await good("co", "w_press", R.open, "e-roll", P.one, null, key())).toMatchObject({ stuck: true });
    expect([await fxOf(), await bonuses()]).toEqual([[], []]);
    await good("co", "w_press", R.open, "e-roll", P.one, null, key());
    expect((await bonuses()).length).toBe(1);
  });
  it("남은 1턴 장비가 그 진입의 판정에 붙고 사라져요", async () => {
    const id = await put(P.one, "쇠파이프");
    await good("co", "w_item_equip", R.open, P.one, id, null, key());
    await sql`update app.w_inventory set left_n = 1 where character_id = ${P.one} and slot is not null`;
    await good("co", "w_press", R.open, "e-roll", P.one, null, key());
    const s1 = (await play()).chars.find((c) => c.id === P.one)!.stats.s1!;
    expect((await msgs()).flatMap((l) => (l.kind === "judge" ? ((l.flow ?? l.judge) as { rolls: { stat: number }[] }).rolls.map((r) => r.stat) : []))).toEqual([s1 + 2]);
    expect([await fxOf(), (await sql`select 1 from app.w_inventory where character_id = ${P.one}`).length]).toEqual([[], 0]);
  });
});

describe("다음 N번", () => {
  it("겉에 남은 번이 보이고 · 두 번째 주스탯 보너스는 첫 번째 스탯 판정에서 안 줄어요", async () => {
    await eat("감각 연고");
    expect((await faceFx()).map((f) => [f.k, f.pick, f.ends, f.uses])).toEqual([["roll_stat", "s2", "next", 2]]);
    await good("co", "w_press", R.open, "e-roll", P.one, null, key());
    expect((await fxOf()).map((f) => f.uses_n)).toEqual([2]);
    await entry("e-roll2", [{ ...roll, id: "j2", v: { ...roll.v, stat: "s2" } }], "search");
    await good("co", "w_press", R.open, "e-roll2", P.one, null, key());
    expect([await bonuses(), (await fxOf()).map((f) => f.uses_n)]).toEqual([[0, 3], [null]]);
    expect((await faceFx())[0]).not.toHaveProperty("uses");
    await good("co", "w_press", R.open, "e-roll2", P.one, null, key());
    expect(await fxOf()).toEqual([]);
  });
  it("전에 '3턴'으로 저장된 제작 스킬은 '다음 3번'으로 걸려요", async () => {
    const id = ((await setSkill(RAW)).data as { id: string }).id;
    await sql`update app.w_list_items set data = data || ${sql.json({ eff: [eff("craft_rate", 20, { unit: "p", dur: "turn", durN: 3 })] } as never)} where id = ${id}`;
    expect((await good<CharView>("member1", "w_char_get", P.one)).skills.find((s) => s.id === id)!.eff).toContain("다음 3번");
    expect((await cast(id)).ok).toBe(true);
    expect(await fxOf()).toMatchObject([{ k: "craft_rate", ends: "next", uses_n: 3, left_n: null }]);
  });
});

describe("일차로 끝나는 효과(B4 · T4)", () => {
  it("다른 방 사람의 것까지 일차가 넘어가면 줄이 지워지고 화면 소식도 가요(게이지 · 펫을 끈 세계도) · 그 흐름에서 새로 건 것은 남아요", async () => {
    const r = (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as { sys: object };
    await sql`update app.w_world_private set rules = ${sql.json({ ...r, sys: { ...r.sys, gauge: false, pet: false } } as never)} where world_id = ${W.guest}`;
    await eat("이야기 책갈피");
    await eat("이야기 책갈피", "co2", P.two);
    const n0 = await dayN();
    expect((await fxOf()).map((f) => [f.ends, f.day_n])).toEqual([["story", n0]]);
    // 하나를 다른 방으로 — 두울이 이 방에서 일차를 넘겨요
    await sql`update app.w_entries set data = ${sql.json({ blocks: [{ id: "dd1", t: "time", v: { mode: "day" } }, { id: "dd2", t: "effect", v: { list: [eff("stat", 1, { pick: "s2", dur: "story" })], who: "presser" } }] } as never)} where id = 'e-day'`;
    await sql`delete from app.w_room_chars where room_id = ${R.open} and character_id = ${P.one}`;
    await sql`delete from realtime.messages`;
    await passDay();
    expect([await dayN(), await fxOf(), (await fxOf(P.two)).map((f) => [f.pick, f.day_n])]).toEqual([n0 + 1, [], [["s2", n0 + 1]]]);
    expect((await sentAll(sql)).some((s) => s.event === "char")).toBe(true);
    expect((await faceFx("guest", P.two)).map((f) => f.pick)).toEqual(["s2"]);
    await passDay();
    expect((await fxOf(P.two)).map((f) => f.day_n)).toEqual([n0 + 2]);
  });
  it("'오늘 하루'는 행동 횟수를 세계 일차로 채우는 세계에서만 일차로", async () => {
    await entry("e-act", [{ id: "aa1", t: "effect", v: { list: [eff("act_max", 1, { pick: "search", dur: "day" })], who: "presser" } }]);
    await good("co", "w_press", R.open, "e-act", P.one, null, key());
    expect((await fxOf()).map((f) => [f.ends, f.day_n])).toEqual([["time", null]]);
    await sql`delete from app.w_effects`;
    await sql`update app.w_world_private set rules = rules || '{"refillBase": "day"}'::jsonb where world_id = ${W.guest}`;
    await good("co", "w_press", R.open, "e-act", P.one, null, key());
    expect((await fxOf()).map((f) => [f.ends, f.day_n])).toEqual([["story", await dayN()]]);
    await passDay();
    expect(await fxOf()).toEqual([]);
  });
});

describe("DB의 검사 · 백업", () => {
  it("0043은 전부터 걸려 있던 '다음 스토리까지'에 지금의 일차 수를 채워요 · 여러 번 돌려도 같아요 · GM 창에는 겹 수가 그대로", async () => {
    await eat("이야기 책갈피");
    const file = readFileSync(join(MIGRATIONS, "0043_w_fx_rules.sql"), "utf8");
    await sql`update app.w_effects set day_n = null where character_id = ${P.one}`;
    await sql.unsafe(file);
    await sql.unsafe(file);
    expect((await fxOf()).map((f) => [f.ends, f.day_n])).toEqual([["story", await dayN()]]);
    expect((await setSkill(RAW)).ok).toBe(true);
    expect((await good<CharView>("member1", "w_char_get", P.one)).skillRaws.map((r) => [r.n, r.stack])).toEqual([["기합", 3]]);
  });
  it("남은 번은 '다음 N번'에만 · 일차 수는 '다음 스토리까지'에만", async () => {
    const add = (o: Record<string, unknown>) => rolledBack(sql, (tx) => tx`insert into app.w_effects ${tx({ id: "f-x", world_id: W.guest, character_id: P.one, k: "stat", pick: "s1", ctx: "item", ends: "next", ...o } as never)}`);
    await add({ uses_n: 2 });
    await add({ ends: "story", day_n: 0 });
    for (const o of [{ uses_n: 0 }, { ends: "perm", uses_n: 2 }, { ends: "perm", day_n: 1 }, { ends: "story", day_n: -1 }]) await expect(add(o), JSON.stringify(o)).rejects.toThrow(/violates check/);
  });
  it("새 칸도 백업에 들어가고 그대로 돌아와요 · 옛 백업의 '다음 스토리까지'는 지금부터 다음 일차까지로 · 틀린 줄은 버려요", async () => {
    await eat("감각 연고");
    await eat("이야기 책갈피");
    await passDay();
    await eat("이야기 책갈피");
    const was = await fxOf();
    expect(was.map((f) => [f.uses_n, f.day_n])).toEqual([[2, null], [null, await dayN()]]);
    const cut = (await sql.begin("isolation level repeatable read read only", (tx) => takeSnapshot(tx))) as unknown as { data: Record<string, Record<string, unknown>[]> };
    const cols = await tableCols(sql);
    const back = async (edit: (r: Record<string, unknown>) => Record<string, unknown>) => {
      const data = JSON.parse(JSON.stringify(cut.data)) as typeof cut.data;
      data.w_effects = data.w_effects!.map(edit);
      let got: Fx[] = [];
      await rolledBack(sql, async (tx: TransactionSql) => {
        await applyBackup({ tx, store: () => memoryStore(), afterCommit: () => {} }, pickBackup(data, cols, true)!, { mode: "replace", same: true, viewer: { ...GUEST, id: PERSON_ID.owner, role: "owner" as const }, uploads: new Map(), now: new Date(), cols });
        got = (await tx`select k, pick, amt::float as amt, ends, left_n, uses_n, day_n, ord from app.w_effects where character_id = ${P.one} order by ord, id`) as unknown as Fx[];
      });
      return got;
    };
    expect(await back((r) => r)).toEqual(was);
    expect((await back((r) => { const { uses_n, day_n, ...x } = r; void uses_n; void day_n; return x; })).map((f) => [f.ends, f.uses_n, f.day_n])).toEqual([["next", null, null], ["story", null, await dayN()]]);
    expect((await back((r) => (r.ends === "next" ? { ...r, uses_n: 0 } : { ...r, uses_n: 3 }))).length).toBe(0);
  });
});
