import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { BattleAct, BattleCard } from "@/lib/world/battleCard";
import { COMBAT_SET_0 } from "@/lib/world/battleSet";
import type { HuntCard } from "@/lib/world/huntCard";
import { voidWaiting } from "@/lib/world/server/backup";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { EntryView, MsgPage, RunDone, TrackView } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { peopleOf, type Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { P, R, addRoom, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { B, I, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { MIGRATIONS, asReader, connect } from "./helpers";
import { fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W8-②-가 "추적자 · 드롭"(D11 8-4 · 10장 · D11-W8-2) + 기능 테스트 세계의 장면 13.
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · open 방에 하나(co) · 두울(co2) · 세엣(사망). 방은 안전한 곳(safe)에서 시작해요.
 * 장소: safe(보통) ↔ den · lair(위험) ↔ camp(베이스캠프). 추적자는 시험마다 놓아요. 주사위는 cue에 적은 차례대로(다 쓰면 가장 큰 수).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const NO = expect.objectContaining({ ok: false });
let seq = 0;
const key = () => `t-hnt${String(++seq).padStart(16, "0")}`;
const L = { safe: "pl-h-safe", den: "pl-h-den", lair: "pl-h-lair", camp: "pl-h-camp", cell: "pl-h-cell" } as const;
const E = { rat: "en-h-rat", wall: "en-h-wall" } as const;
const T = { shade: "tk-shade", hound: "tk-hound", wail: "tk-wail" } as const;
const ENTRY = "e-look";
const SECRET = /추적자 굴림|따라붙음|CANARY-TK|hunt_off/;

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
const call = async (who: Person, door: string, ...args: unknown[]) => (await (await as(who)).call(door, ...args)).body as { ok: boolean; data?: unknown; error?: string; reason?: string };
const good = async <X,>(who: Person, door: string, ...args: unknown[]): Promise<X> => {
  const r = await call(who, door, ...args);
  expect(r.ok, `${who} ${door} ${JSON.stringify(r)}`).toBe(true);
  return r.data as X;
};
const line = (id: string) => SHEET.find((l) => l.id === id)!;
const msgs = async (who: Person = "co", room: string = R.open) => (await good<MsgPage>(who, "w_msgs", room, null)).lines;
const texts = async (who: Person = "co", room: string = R.open) => (await msgs(who, room)).map((l) => l.text);
const hunts = async (who: Person = "co", room: string = R.open) => (await msgs(who, room)).flatMap((l) => (l.flow?.t === "hunt" ? [l.flow] : []));
const card = async (who: Person = "co", room: string = R.open): Promise<HuntCard> => (await hunts(who, room)).at(-1)!;
const fights = async (who: Person = "co") => (await msgs(who)).flatMap((l) => (l.flow?.t === "battle" ? [l.flow as BattleCard] : []));
const rules = async () => (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as Record<string, unknown>;
const setRules = async (o: object) => { const r = await rules(); await sql`update app.w_world_private set rules = ${sql.json({ ...r, ...o } as never)} where world_id = ${W.guest}`; };
const setSys = async (o: Record<string, boolean>) => setRules({ sys: { ...((await rules()).sys as object), ...o } });
const state = async (char: string) => (await sql`select hp, money from app.w_char_state where character_id = ${char}`)[0] as unknown as { hp: number; money: number };
const setHp = (char: string, n: number) => sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${char}, ${W.guest}, ${n}, 0, 100, 0) on conflict (character_id) do update set hp = ${n}, money = 0`;
const run = async (room: string = R.open) => (await sql`select * from app.w_runs where room_id = ${room}`)[0] as { id: string; entry_id: string; presser: string | null; bound: string[]; data: { name: string; wait: { t: string; block: string; round?: number; need?: string[] } } } | undefined;
const mark = async (room: string = R.open) => { const [m] = await sql`select hunt, hunt_rest from app.w_room_marks where room_id = ${room}`; return { chase: m?.hunt ?? null, rest: Number(m?.hunt_rest ?? 0) }; };
const placeOf = async (room: string) => (await sql`select place_id from app.w_rooms where id = ${room}`)[0]!.place_id as string | null;
const count = async (char: string, item: string) => Number((await sql`select coalesce(sum(n), 0)::int as n from app.w_inventory where character_id = ${char} and item_id = ${item}`)[0]!.n);
const list = (id: string, kind: string, name: string, data: object, o: { hidden?: boolean } = {}) =>
  sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data, hidden) values (${id}, ${W.guest}, ${kind}, ${name}, ${name}, ${sql.json(data as never)}, ${o.hidden ?? false}) on conflict (id) do update set data = excluded.data, hidden = excluded.hidden`;
const num = (v: number) => [{ sign: 1, kind: "num", v }];
/** 추적자 하나 — 처음 값: 들어올 때 · 100% · 도주만 · 성공수치 12 · 실패하면 피해 15 */
const NAME: Record<string, string> = { [T.shade]: "그림자", [T.hound]: "사냥개", [T.wail]: "울음꾼" };
const track = (id: string, o: object = {}) => list(id, "tracker", NAME[id]!, { inT: "천장에서 긁는 소리가 나요", when: "enter", pct: 100, places: [], conds: [], deal: "run", rs: "s1", rv: 12, fail: "dmg", fDmg: num(15), chase: { on: false }, ...o });
const place = (id: string, name: string, kind: string, data: object = {}) => sql`insert into app.w_places (id, world_id, name, kind, data) values (${id}, ${W.guest}, ${name}, ${kind}, ${sql.json({ pin: { m: "always", x: 10, y: 10 }, ...data } as never)})`;
const text = (id: string, t: string) => ({ id, t: "text", v: { body: [{ t }] } });
const setEntry = (blocks: object[], o: object = {}) => sql`update app.w_entries set data = ${sql.json({ blocks, ...o } as never)} where id = ${ENTRY}`;
const press = (who: Person = "co", char: string | null = P.one, room: string = R.open) => call(who, "w_press", room, ENTRY, char, 1, key());
const move = async (to: string, who: Person = "co", room: string = R.open) => call(who, "w_move", room, to, await placeOf(room), ...(who === "member1" ? ["gm", key()] : [key()]));
const roll = async (who: Person, char: string | null, o: { k?: string; room?: string; extra?: object } = {}) => call(who, "w_answer", o.room ?? R.open, (await run(o.room))?.data.wait.block ?? "b-none", { t: "roll", ...o.extra }, char, o.k ?? key());
const act = async (who: Person, char: string, a: BattleAct) => { const w = (await run())!.data.wait; return call(who, "w_answer", R.open, w.block, { t: "battle", round: w.round, a }, char, key()); };
const HIT: BattleAct = { t: "hit", foe: null };
/** 주사위 — 굴리는 차례대로(n개의 m면 · 그 수가 없으면 가장 큰 수). rolled = 굴린 모양 */
let cue: number[] = [];
let rolled: string[] = [];
const dice = (...l: number[]) => { cue = l; rolled = []; };
/** 바뀐 것이 없나 */
async function no(r: () => Promise<unknown>, want: unknown, why: string): Promise<void> {
  const shot = async () => JSON.stringify([
    await sql`select character_id, hp, pol, men, money from app.w_char_state order by 1`, await sql`select id, body from app.w_characters order by 1`, await sql`select room_id, data from app.w_runs order by 1`,
    await sql`select id, body, card from app.w_messages order by 1`, await sql`select * from app.w_room_marks order by 1`, await sql`select world_id, hunt_off from app.w_world_state order by 1`, await sql`select id from app.w_gm_log order by 1`,
  ]);
  const before = await shot();
  expect(await r(), why).toEqual(want);
  expect(await shot(), why).toBe(before);
}

beforeAll(async () => {
  snap = await snapshotDb(sql);
  _setStorageForTests(memoryStore());
});
beforeEach(async () => {
  await restoreDb(sql, snap);
  await sql`delete from realtime.messages`;
  browsers = new Map();
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await sql`delete from app.notifications`;
  await seedWorlds(sql);
  await seedPlay(sql);
  await seedState(sql);
  env.set();
  dice();
  _setRollForTests((n, m) => { rolled.push(`${n}d${m}`); return cue.length ? Math.min(n * m, cue.shift()!) : n * m; });
  await sql`delete from app.w_inventory where id <> ${B.band}`;
  await sql`delete from app.w_effects`;
  await setSys({ battle: true, ailment: true });
  for (const c of [P.one, P.two]) await setHp(c, 100);
  await sql`update app.w_characters set stats = '{"s1": 3}' where id = any(${[P.one, P.two]})`;
  await place(L.safe, "마당", "normal");
  await place(L.den, "복도", "danger");
  await place(L.lair, "지하", "danger");
  await place(L.camp, "야영지", "camp");
  await place(L.cell, "우리", "normal");
  const ids = Object.values(L);
  for (const a of ids) for (const b of ids) if (a < b) await sql`insert into app.w_place_links (world_id, a, b, dir) values (${W.guest}, ${a}, ${b}, 'both')`;
  await sql`update app.w_rooms set place_id = ${L.safe}, made_by = ${PERSON_ID.co!}, by_gm = false where id = ${R.open}`;
  await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values (${ENTRY}, ${W.guest}, null, '둘러본다', 'act', 1, '{}')`;
  await setEntry([text("t1", "둘러봤다")]);
  await list(E.rat, "enemy", "큰 쥐", { hp: 1, atk: num(1), atkN: 1 });
  await list(E.wall, "enemy", "벽", { hp: 500, atk: num(300), atkN: 5 });
});
afterAll(async () => {
  env.clear();
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  Y12: async () => {
    const drops = [{ kind: "item", ref: I.band, min: 2, max: 2, pct: 100 }, { kind: "coin", ref: "", min: 7, max: 7, pct: 100 }];
    await list(E.rat, "enemy", "큰 쥐", { hp: 1, atk: num(1), atkN: 1, drops });
    const had = [await count(P.one, I.band), await count(P.two, I.band)];
    const fight = async (foe: string) => { await setEntry([{ id: "bt", t: "battle", v: { foes: [{ n: foe, c: "1" }], fstat: "s1", fdc: 1 }, br: [] }]); await good("co", "w_press", R.open, ENTRY, P.one, 1, key()); };
    // 도주한 사람은 0 · 남은 사람만
    await fight(E.rat);
    await act("co", P.one, { t: "flee" });
    await act("co2", P.two, HIT);
    expect([await count(P.one, I.band) - had[0]!, await count(P.two, I.band) - had[1]!, (await state(P.one)).money, (await state(P.two)).money]).toEqual([0, 2, 0, 7]);
    // GM이 강제로 끝냄 = 0
    await fight(E.rat);
    await good("member1", "w_run_end", R.open, key());
    // 모두 도주 = 0
    await fight(E.rat);
    for (const [w, c] of [["co", P.one], ["co2", P.two]] as const) await act(w, c, { t: "flee" });
    // 진 전투 = 0(전멸)
    await list(E.wall, "enemy", "벽", { hp: 500, atk: num(300), atkN: 5, drops });
    await fight(E.wall);
    for (const [w, c] of [["co", P.one], ["co2", P.two]] as const) await act(w, c, HIT);
    expect([await count(P.one, I.band) - had[0]!, await count(P.two, I.band) - had[1]!, (await state(P.one)).money, (await state(P.two)).money]).toEqual([0, 2, 0, 7]);
  },
  Y13: async () => {
    await track(T.shade, { pct: 60, memo: "CANARY-TK", chase: { on: true, n: 3, unit: "turn" } });
    dice(10);
    await good("co", "w_move", R.open, L.den, L.safe, key());
    dice(9, 9);
    await roll("co", P.one);
    await roll("co2", P.two);
    expect((await mark()).chase, "따라붙음이 있는 채로").not.toBeNull();
    await sql`insert into app.w_world_state (world_id, hunt_off) values (${W.guest}, true) on conflict (world_id) do update set hunt_off = true`;
    for (const who of peopleOf(line("Y13"))) {
      const all = JSON.stringify([await call(who, "w_msgs", R.open, null), await call(who, "w_entries", R.open), await call(who, "w_play", W.guest), await call(who, "w_places", W.guest, R.open)]);
      expect(all, who).not.toMatch(SECRET);
      expect(all, who).not.toMatch(/"(pct|chase|hunt|rest|hunt_off)":/);
      expect((await call(who, "w_track", R.open)).ok, who).toBe(false);
      if (who === "guest") continue;
      for (const q of ["select * from app.w_room_marks", "select * from app.w_world_state", "select * from app.w_list_items where kind = 'tracker'"]) {
        const got = await asReader(sql, PERSON_ID[who], (tx) => tx.unsafe(q));
        expect(got.kind === "rows" ? got.rows.length : 0, `${who} ${q}`).toBe(0);
      }
    }
    // 실시간은 방 전체 채널에 0(GM 채널에만)
    const sent = (await sentAll(sql)) as { topic: string }[];
    expect(JSON.stringify(sent.filter((x) => !/:g$|:gm$|\bg\b/.test(x.topic)).map((x) => x)).includes("추적자 굴림")).toBe(false);
    // GM 쪽은 봐요
    expect((await texts("member1")).join("\n")).toMatch(/추적자 굴림 10 → 그림자 \(60%\)/);
    expect(await good<TrackView>("member2", "w_track", R.open)).toMatchObject({ off: true, rest: true, chase: { n: "그림자", left: 3, unit: "turn" }, here: [{ n: "그림자", pct: 60 }] });
  },
  Y168: async () => {
    for (const who of peopleOf(line("Y168"))) for (const off of [true, false]) await no(() => call(who, "w_track_stop", W.guest, off, key()), NO, `${who} ${off}`);
    // 다른 세계의 GM 자격으로 이 세계를 · 값이 틀림
    await no(() => call("member1", "w_track_stop", W.prep, true, key()), NO, "준비 중 · 남의 세계");
    await no(() => call("member1", "w_track_stop", W.guest, "yes", key()), NO, "틀린 값");
    // GM 쪽은 됨 · 손댄 기록 하나 · 같은 값을 또 누르면 기록이 안 늘어요
    await track(T.shade);
    expect(await good("member2", "w_track_stop", W.guest, true, key())).toEqual({ off: true });
    await good("member1", "w_track_stop", W.guest, true, key());
    expect((await sql`select what, data, actor_id from app.w_gm_log where what = 'hunt_stop'`).map((x) => [x.data, x.actor_id])).toEqual([[{ off: true }, PERSON_ID.member2]]);
    await good("co", "w_move", R.open, L.den, L.safe, key());
    expect([rolled, await run()], "멈춘 동안은 굴리지도 않아요").toEqual([[], undefined]);
    await good("member1", "w_track_stop", W.guest, false, key());
    await good("co", "w_move", R.open, L.lair, L.den, key());
    expect((await run())?.entry_id).toBe(T.shade);
  },
  Y170: async () => {
    await track(T.shade, { pct: 60, chase: { on: true, n: 3, unit: "turn" } });
    await sql`insert into app.w_world_state (world_id, hunt_off) values (${W.guest}, true) on conflict (world_id) do update set hunt_off = true`;
    for (const who of peopleOf(line("Y170"))) await no(() => call(who, "w_track", R.open), await call(who, "w_track", "no-such"), who);
    expect(await good<TrackView>("member1", "w_track", R.open)).toMatchObject({ off: true });
  },
  Y169: async () => {
    await track(T.shade);
    await good("co", "w_move", R.open, L.den, L.safe, key());
    for (const [who, char, why] of [
      ["co", P.two, "남의 캐릭터"], ["co2", P.one, "남의 캐릭터"], ["world_only", P.dead, "사망"], ["guest", P.one, "손님"], ["guest", null, "손님 · 비움"], ["co", null, "캐릭터 없이"], ["member1", null, "GM 모드"], ["member1", P.one, "GM이 남의 캐릭터로"],
      ["co", P.shut, "없는 캐릭터"],
    ] as const)
      await no(() => roll(who, char), NO, why);
    // 화면이 보낸 주사위 · 결과는 무시 — 서버가 굴린 1로 실패
    dice(1);
    await good("co", "w_answer", R.open, (await run())!.data.wait.block, { t: "roll", dice: [99], ok: true, res: "great" }, P.one, key());
    expect((await card()).party.map((p) => p.st)).toEqual(["fail", "think"]);
    await no(() => roll("co", P.one), stop("not_yours"), "이미 굴림");
    for (const a of [{ t: "join" }, { t: "pick", n: 0 }, { t: "battle", round: 1, a: HIT }]) await no(async () => call("co2", "w_answer", R.open, (await run())!.data.wait.block, a, P.two, key()), stop("bad_pick"), JSON.stringify(a));
  },
  R24: async () => {
    // 진입 하나(제한 없이 기다리는 선택지)를 누르는 것과, 다른 장소에서 들어온 사람 때문에 굴리는 추적자가 겹침 — 늘 하나만
    for (let i = 0; i < 6; i++) {
      await sql`delete from app.w_runs`;
      await sql`update app.w_room_marks set hunt_rest = 0, hunt = null`;
      await sql`delete from app.w_room_chars where room_id = ${R.open} and character_id = ${P.two}`;
      await sql`update app.w_rooms set place_id = ${L.den}, made_by = ${PERSON_ID.co2!} where id = ${R.open}`;
      await sql`delete from app.w_rooms where id = 'r-far'`;
      await addRoom(sql, "r-far", "먼 방", { chars: [P.two] });
      await sql`update app.w_rooms set place_id = ${L.safe} where id = 'r-far'`;
      await sql`update app.w_char_state set at_room = 'r-far' where character_id = ${P.two}`;
      await track(T.shade);
      await setEntry([{ id: "ch", t: "choice", v: { q: "어디로?", opts: [{ t: "왼쪽" }, { t: "오른쪽" }] }, br: [] }]);
      const [a, b] = await Promise.all([call("co2", "w_room_chars", R.open, { add: [P.two] }, key()), press("co", P.one)]);
      expect(a.ok, JSON.stringify(a)).toBe(true);
      const rows = await sql`select entry_id from app.w_runs where room_id = ${R.open}`;
      expect(rows.length).toBe(1);
      expect(rows[0]!.entry_id, b.ok ? "진입이 먼저" : "추적자가 먼저").toBe(b.ok ? ENTRY : T.shade);
      if (!b.ok) expect(b.reason).toBe("room_busy");
      expect((await msgs()).filter((l) => (l.choice?.st ?? (l.flow as { st?: string } | undefined)?.st) === "wait").length).toBe(1);
      await sql`delete from app.w_messages where room_id = ${R.open} and kind in ('choice', 'hunt')`;
    }
  },
  R49: async () => {
    await track(T.shade);
    await good("co", "w_move", R.open, L.den, L.safe, key());
    dice(1, 1, 1, 1);
    await roll("co", P.one);
    // 두 기기에서 동시에(번호표가 다름) · 같은 번호표로 두 번
    const block = (await run())!.data.wait.block;
    const go = (k: string) => call("co2", "w_answer", R.open, block, { t: "roll" }, P.two, k);
    const k = key();
    const got = await Promise.all([go(k), go(key()), go(k)]);
    expect(got.filter((r) => r.ok).length).toBeGreaterThanOrEqual(1);
    expect([(await hunts()).map((c) => [c.st, c.end]), (await state(P.one)).hp, (await state(P.two)).hp, await mark()]).toEqual([[["done", "lose"]], 85, 85, { chase: null, rest: 1 }]);
    expect((await texts()).filter((t) => t.includes("그림자 —") && t.includes("체력 −15")).length).toBe(1);
  },
};

describe("정답지 — W8-②-가", () => {
  for (const id of SHEET.filter((l) => l.since === "W8-2").map((l) => l.id)) it(`${id}: ${line(id).say}`, async () => { expect(PROBES[id], `${id}를 해 보는 일이 없어요`).toBeTypeOf("function"); await PROBES[id]!(); }, 60_000);
});

describe("추적자 — 저절로 나타나기", () => {
  it("장면 13: 지도로 이동만 해도 나타남 · 여럿이면 하나만 · 흐름 중에는 안 끼어듦 · 도주 실패 · 쫓아오기", async () => {
    // 셋을 같은 곳에: 20 · 10 · 10 — 한 번 굴려 몫으로(1 ~ 20 그림자 · 21 ~ 30 사냥개 · 31 ~ 40 울음꾼 · 나머지 없음)
    await track(T.shade, { pct: 20, places: [L.den], chase: { on: true, n: 2, unit: "move" } });
    await track(T.hound, { pct: 10, places: [L.den] });
    await track(T.wail, { pct: 10, places: [L.den] });
    const seen: (string | null)[] = [];
    for (const r of [20, 21, 30, 31, 40, 41, 100]) {
      await sql`delete from app.w_runs`;
      await sql`update app.w_rooms set place_id = ${L.safe} where id = ${R.open}`;
      await sql`update app.w_room_marks set hunt_rest = 0, hunt = null`;
      dice(r);
      await good("co", "w_move", R.open, L.den, L.safe, key());
      expect(rolled.slice(0, 1), "주사위는 한 번").toEqual(["1d100"]);
      expect(rolled.length).toBe(1);
      seen.push((await run())?.entry_id ?? null);
    }
    expect(seen).toEqual([T.shade, T.hound, T.hound, T.wail, T.wail, null, null]);
    // 흐름이 도는 중에는 이동 · 진입이 막혀요(그 방에 하나)
    await sql`update app.w_rooms set place_id = ${L.safe} where id = ${R.open}`;
    dice(5);
    await good("co", "w_move", R.open, L.den, L.safe, key());
    expect((await run())!.presser).toBeNull();
    expect((await run())!.bound.sort()).toEqual([P.one, P.two].sort());
    expect(await move(L.safe)).toEqual(stop("room_busy"));
    expect(await press()).toEqual(stop("room_busy"));
    // 하나는 실패(1 + 3 < 12) · 두울은 성공(9 + 3) → 실패한 사람에게만 피해 · 그림자가 방에 따라붙음(이동 2번)
    dice(1);
    await roll("co", P.one);
    dice(9);
    await roll("co2", P.two);
    expect([(await state(P.one)).hp, (await state(P.two)).hp, await run(), await mark()]).toEqual([85, 100, undefined, { chase: { id: T.shade, n: 2, u: "move" }, rest: 1 }]);
    // 다음 굴림 하나는 쉬고 → 다른 장소(그림자의 장소가 아님 · 안전한 곳)에서도 그림자를 먼저 따로
    dice();
    await good("co", "w_move", R.open, L.safe, L.den, key());
    expect([rolled, await mark()]).toEqual([[], { chase: { id: T.shade, n: 2, u: "move" }, rest: 0 }]);
    dice(99);
    await good("co", "w_move", R.open, L.cell, L.safe, key());
    expect([rolled, (await mark()).chase]).toEqual([["1d100"], { id: T.shade, n: 1, u: "move" }]);
    dice(20);
    await good("co", "w_move", R.open, L.safe, L.cell, key());
    expect([(await run())?.entry_id, (await mark()).chase]).toEqual([T.shade, null]);
  });

  it("확률의 합이 100을 넘으면 비율대로 · 숨긴 추적자 · 안 맞는 장소와 조건은 후보에서 빠짐", async () => {
    await track(T.shade, { pct: 100 });
    await track(T.hound, { pct: 50 });
    await track(T.wail, { pct: 50, places: [L.lair] });
    dice(100);
    await good("co", "w_move", R.open, L.den, L.safe, key());
    expect([rolled, (await run())!.entry_id]).toEqual([["1d150"], T.shade]);
    await good("member1", "w_run_end", R.open, key());
    await sql`update app.w_room_marks set hunt_rest = 0`;
    dice(101);
    await good("co", "w_move", R.open, L.lair, L.den, key());
    expect([rolled, (await run())!.entry_id], "지하에서는 셋(100 + 50 + 50)").toEqual([["1d200"], T.hound]);
    await good("member1", "w_run_end", R.open, key());
    await sql`update app.w_room_marks set hunt_rest = 0`;
    // 숨김 · 조건(방 인원 9명 이상) · 일차 → 후보 0이면 굴리지도 않아요
    await list(T.shade, "tracker", "그림자", { when: "enter", pct: 100 }, { hidden: true });
    await track(T.hound, { conds: [{ what: "room", name: "", st: "", cmp: "ge", val: 9 }] });
    await track(T.wail, { places: [], conds: [{ what: "day", name: "", st: "", cmp: "ge", val: 3 }] });
    dice();
    await good("co", "w_move", R.open, L.den, L.lair, key());
    expect([rolled, await run()]).toEqual([[], undefined]);
    // 캐릭터를 보는 조건은 읽을 때 빠져요(방을 보는 것만) → 울음꾼은 3일차부터
    await sql`insert into app.w_world_state (world_id, day) values (${W.guest}, 3) on conflict (world_id) do update set day = 3`;
    await good("co", "w_move", R.open, L.lair, L.den, key());
    expect((await run())!.entry_id).toBe(T.wail);
  });

  it("보통 장소 · 베이스캠프에서는 안 나타남 · GM 비상구로 옮기면 안 굴림 · 전투를 끈 세계 = 없음", async () => {
    await track(T.shade);
    for (const to of [L.cell, L.camp]) await good("co", "w_move", R.open, to, await placeOf(R.open), key());
    expect([rolled, await run()]).toEqual([[], undefined]);
    await good("member1", "w_move", R.open, L.den, L.camp, "gm", key());
    expect([rolled, await run()]).toEqual([[], undefined]);
    await setSys({ battle: false });
    await good("co", "w_move", R.open, L.lair, L.den, key());
    expect([rolled, await run()]).toEqual([[], undefined]);
  });

  it("머무는 동안 턴마다: 진입의 흐름이 다 끝난 뒤에 · GM이 누른 것 · 흐름 중 · 제한시간 중에는 안 굴림", async () => {
    await track(T.shade, { when: "pturn" });
    await sql`update app.w_rooms set place_id = ${L.den} where id = ${R.open}`;
    // GM이 누른 진입은 턴이 아니에요
    await good("member1", "w_press", R.open, ENTRY, null, 1, key());
    expect(await run()).toBeUndefined();
    // 기다리는 블록이 있으면 그것이 끝난 뒤에
    await setEntry([{ id: "ch", t: "choice", v: { q: "어디로?", opts: [{ t: "왼쪽" }] }, br: [] }, text("t2", "다음 글")]);
    await good<RunDone>("co", "w_press", R.open, ENTRY, P.one, 1, key());
    expect([rolled, (await run())!.entry_id]).toEqual([[], ENTRY]);
    expect(await good("co", "w_answer", R.open, "ch", { t: "pick", n: 0 }, P.one, key())).toMatchObject({ settled: false });
    expect([(await run())!.entry_id, (await run())!.presser, (await run())!.data.wait]).toEqual([T.shade, null, expect.objectContaining({ t: "hunt" })]);
    const t = await texts();
    expect(t.indexOf("다음 글")).toBeLessThan(t.indexOf("[추적자] 그림자 — 도주 판정"));
    await good("member1", "w_run_end", R.open, key());
    // 강제로 끝낸 것도 "끝남"이라 한 번 쉬고
    await setEntry([text("t1", "둘러봤다")]);
    dice();
    await good("co", "w_press", R.open, ENTRY, P.one, 1, key());
    expect([rolled, await run(), (await mark()).rest]).toEqual([[], undefined, 0]);
    // GM이 강제로 끝낸 진입은 턴을 센 뒤여도 안 굴려요
    await setEntry([{ id: "ch", t: "choice", v: { q: "어디로?", opts: [{ t: "왼쪽" }] }, br: [] }]);
    await good("co", "w_press", R.open, ENTRY, P.one, 1, key());
    await good("member1", "w_run_end", R.open, key());
    expect([rolled, await run()], "강제로 끝낸 진입").toEqual([[], undefined]);
    // 제한시간이 도는 동안은 건너뛰고, 몰아서 굴리지 않아요
    await setSys({ timer: true });
    await setEntry([{ id: "tm", t: "timer", v: { label: "폭탄", n: 5, u: "m" }, br: [] }]);
    await good("co", "w_press", R.open, ENTRY, P.one, 1, key());
    await setEntry([text("t1", "둘러봤다")]);
    await good("co", "w_press", R.open, ENTRY, P.one, 1, key());
    expect([rolled, await run()]).toEqual([[], undefined]);
    // 들어올 때 추적자는 이동에서만 · 턴마다 추적자는 이동으로는 안 굴려요
    await sql`delete from app.w_timers`;
    await good("co", "w_move", R.open, L.lair, L.den, key());
    expect([rolled, await run()]).toEqual([[], undefined]);
  });

  it("흐름 속 [이동]으로 옮겨진 방: 흐름이 끝난 뒤에 한 번 굴림", async () => {
    await track(T.shade);
    await setEntry([{ id: "mv", t: "move", v: { place: L.den, who: "room" } }, text("t2", "도착한 뒤의 글")]);
    await good("co", "w_press", R.open, ENTRY, P.one, 1, key());
    expect([rolled, (await run())!.entry_id]).toEqual([["1d100"], T.shade]);
    expect((await texts()).findIndex((x) => x === "도착한 뒤의 글")).toBeLessThan((await texts()).findIndex((x) => x.startsWith("[추적자]")));
  });

  it("다른 장소에서 그 방에 들어오면 굴림 · 같은 장소에서 · GM이 넣으면 안 굴림", async () => {
    await track(T.shade);
    await sql`update app.w_rooms set place_id = ${L.den}, made_by = ${PERSON_ID.co2!} where id = ${R.open}`;
    const far = async (at: string) => {
      await sql`delete from app.w_runs`;
      await sql`update app.w_room_marks set hunt_rest = 0`;
      await sql`delete from app.w_room_chars where room_id = ${R.open} and character_id = ${P.two}`;
      await sql`delete from app.w_rooms where id = 'r-far'`;
      await addRoom(sql, "r-far", "먼 방", { chars: [P.two] });
      await sql`update app.w_rooms set place_id = ${at} where id = 'r-far'`;
      await sql`update app.w_char_state set at_room = 'r-far' where character_id = ${P.two}`;
      dice();
    };
    await far(L.den);
    await good("co2", "w_room_chars", R.open, { add: [P.two] }, key());
    expect([rolled, await run()]).toEqual([[], undefined]);
    await far(L.safe);
    await good("member1", "w_room_chars", R.open, { add: [P.two] }, key());
    expect([rolled, await run()]).toEqual([[], undefined]);
    await far(L.safe);
    await good("co2", "w_room_chars", R.open, { add: [P.two] }, key());
    expect([(await run())?.entry_id, [...(await run())!.bound].sort()]).toEqual([T.shade, [P.one, P.two].sort()]);
  });

  it("알림은 추적자 등장 하나 — 이름 0 · 끈 사람 0", async () => {
    await track(T.shade);
    await good("co", "w_move", R.open, L.den, L.safe, key());
    expect((await sql`select to_id, kind from app.notifications`).map((n) => [n.to_id, n.kind])).toEqual([[PERSON_ID.co2, "w_tracker"]]);
    expect(JSON.stringify(await sql`select * from app.notifications`)).not.toMatch(/그림자|두울/);
    await good("member1", "w_run_end", R.open, key());
    await sql`delete from app.notifications`;
    await sql`update app.w_room_marks set hunt_rest = 0`;
    await good("co2", "w_pref_set", W.guest, { kind: { key: "w_tracker", on: false } }, key());
    await good("co", "w_move", R.open, L.lair, L.den, key());
    expect((await run())?.entry_id).toBe(T.shade);
    expect((await sql`select 1 from app.notifications`).length).toBe(0);
  });
});

describe("추적자 — 도주에 실패하면 · 싸우기 · 블록으로 부르기", () => {
  it("상태이상 · 끌려감(실패한 사람만 새 방으로) · 시간이 끝나면 안 굴린 사람은 저절로", async () => {
    await list("ai-h", "ailment", "출혈", { mark: "혈", dur: "turn", durN: 3, auto: 0, stack: "no", tick: "turn", eff: [], cureI: [], cureA: "" });
    await track(T.shade, { fail: "ail", fAil: "ai-h" });
    await good("co", "w_move", R.open, L.den, L.safe, key());
    dice(1);
    await roll("co", P.one);
    // 두울은 안 굴림 → 시간 끝
    await sql`update app.w_runs set data = jsonb_set(data, '{wait,ends}', to_jsonb(${Date.now() - 1000}::bigint)), deadline = now() - interval '1 second'`;
    dice(9);
    await Promise.all([call("co2", "w_tick", R.open, key()), call("co", "w_tick", R.open, key())]);
    expect((await sql`select character_id, ail_id from app.w_char_ails`).map((x) => [x.character_id, x.ail_id])).toEqual([[P.one, "ai-h"]]);
    const c = await card();
    expect([c.st, c.end, c.party.map((p) => p.st)]).toEqual(["done", "flee", ["fail", "ok"]]);
    expect(c.res[1]!.t).toContain("자동 판정");
    // 끌려감
    await track(T.hound, { fail: "drag", fPl: L.cell });
    await sql`delete from app.w_list_items where id = ${T.shade}`;
    await sql`update app.w_room_marks set hunt_rest = 0`;
    await good("co", "w_move", R.open, L.lair, L.den, key());
    dice(1);
    await roll("co", P.one);
    dice(9);
    await roll("co2", P.two);
    const [cell] = await sql`select r.id, array_agg(rc.character_id) as chars from app.w_rooms r join app.w_room_chars rc on rc.room_id = r.id where r.place_id = ${L.cell} group by r.id`;
    expect(cell!.chars).toEqual([P.one]);
    expect([await placeOf(R.open), await run(), await run(cell!.id as string)]).toEqual([L.lair, undefined, undefined]);
    // 끌려갈 곳이 없으면 그 자리에 · GM에게만 한 줄
    await track(T.hound, { fail: "drag", fPl: "pl-none" });
    await sql`update app.w_room_marks set hunt_rest = 0`;
    await good("co", "w_move", R.open, L.den, L.lair, key());
    dice(1);
    await roll("co2", P.two);
    expect([(await texts("member1")).join("\n").includes("끌려갈 장소 없음"), (await texts("co2")).join("\n").includes("끌려갈 장소 없음")]).toEqual([true, false]);
  });

  it("피해로 체력이 0이면 그 자리에서 사망 · 기다리던 사람이 방을 떠나면 남은 사람으로", async () => {
    await setHp(P.one, 10);
    await track(T.shade);
    await good("co", "w_move", R.open, L.den, L.safe, key());
    dice(1);
    await roll("co", P.one);
    expect((await state(P.one)).hp, "모두 굴린 뒤에 벌").toBe(10);
    await good("co", "w_room_chars", R.open, { remove: [P.two] }, key());
    expect([(await sql`select body from app.w_characters where id = ${P.one}`)[0]!.body, await run(), (await card("member1")).st]).toEqual(["dead", undefined, "done"]);
  });

  it("싸울 수도: 추적자의 이름과 그림으로 전투 · 도주는 추적자의 판정 칸 · 이기면 드롭 · 도주하면 따라붙음", async () => {
    await list(E.rat, "enemy", "큰 쥐", { hp: 30, atk: num(1), atkN: 1, inT: "쥐가 울어요", drops: [{ kind: "coin", min: 5, max: 5, pct: 100 }] });
    await track(T.shade, { deal: "fight", foe: E.rat, rv: 100, chase: { on: true, n: 3, unit: "turn" } });
    await good("co", "w_move", R.open, L.den, L.safe, key());
    const b = (await fights())[0]!;
    expect([b.foes.map((f) => [f.n, f.hp]), (await texts()).includes("쥐가 울어요"), (await texts()).includes("천장에서 긁는 소리가 나요"), (await texts()).includes("[추적자] 그림자 — 등장")]).toEqual([[["그림자", 30]], false, true, true]);
    const v = await good<EntryView>("co", "w_entries", R.open);
    expect([v.battle!.mine[0]!.flee.dc, v.busy]).toEqual([100, { name: null }]);
    // 도주 성공수치 100 = 못 도망감 → 둘 다 때려서 이김
    await act("co", P.one, { t: "flee" });
    await act("co2", P.two, HIT);
    await sql`update app.w_runs set data = jsonb_set(data, '{wait,foes,0,hp}', '1')`;
    await act("co", P.one, HIT);
    await act("co2", P.two, HIT);
    expect([await run(), (await state(P.one)).money, (await state(P.two)).money, await mark()]).toEqual([undefined, 5, 5, { chase: null, rest: 1 }]);
    // 이번엔 도주 → 따라붙음(3턴)
    await track(T.shade, { deal: "fight", foe: E.rat, rv: 1, pct: 40, chase: { on: true, n: 3, unit: "turn" } });
    await sql`update app.w_room_marks set hunt_rest = 0`;
    dice(40);
    await good("co", "w_move", R.open, L.lair, L.den, key());
    for (const [w, c] of [["co", P.one], ["co2", P.two]] as const) await act(w, c, { t: "flee" });
    expect(await mark()).toEqual({ chase: { id: T.shade, n: 3, u: "turn" }, rest: 1 });
    // 진입 한 번 = 한 턴: 쉼 → 굴림(안 걸림) · 베이스캠프에서는 못 따라오지만 남은 수는 줄어요
    await good("co", "w_press", R.open, ENTRY, P.one, 1, key());
    dice(41);
    await good("co", "w_press", R.open, ENTRY, P.one, 1, key());
    expect([rolled, (await mark()).chase]).toEqual([["1d100"], { id: T.shade, n: 2, u: "turn" }]);
    dice();
    await good("co", "w_move", R.open, L.camp, L.lair, key());
    expect([rolled, (await mark()).chase]).toEqual([[], { id: T.shade, n: 1, u: "turn" }]);
    await good("co", "w_press", R.open, ENTRY, P.one, 1, key());
    expect([rolled, (await mark()).chase, await run()]).toEqual([[], null, undefined]);
  });

  it("전멸: 정한 장소에서 깨어나는 세계 — 끌려가는 추적자면 그곳에서 · 다음 굴림은 쉼", async () => {
    await setRules({ combat: { ...COMBAT_SET_0, wipe: "faint", wipeTo: L.camp, wipeHp: 20 } });
    await track(T.shade, { deal: "fight", foe: E.wall, fail: "drag", fPl: L.cell });
    await good("co", "w_move", R.open, L.den, L.safe, key());
    for (const [w, c] of [["co", P.one], ["co2", P.two]] as const) await act(w, c, HIT);
    expect([await placeOf(R.open), (await state(P.one)).hp, await run(), await mark()]).toEqual([L.cell, 20, undefined, { chase: null, rest: 1 }]);
  });

  it("[전투] 블록의 적 자리에 추적자: 도주만이면 도주 카드 → 도주하면 / 지면 갈래 · 이기면은 안 돎 · 다른 적과 안 섞임 · 끝난 뒤 바로 또 안 나타남", async () => {
    await track(T.shade, { when: "pturn" });
    await sql`update app.w_rooms set place_id = ${L.den} where id = ${R.open}`;
    const br = [{ k: "win", ch: [text("w", "이김")] }, { k: "lose", ch: [text("l", "짐")] }, { k: "flee", ch: [text("f", "튐")] }];
    await setEntry([{ id: "bt", t: "battle", v: { foes: [{ n: T.shade, c: "3" }, { n: E.rat, c: "1" }], fstat: "s2", fdc: 1, intro: "불이 꺼졌다" }, br }, text("n", "다음 글")]);
    for (const [d, want] of [[9, "튐"], [1, "짐"]] as const) {
      await good("co", "w_press", R.open, ENTRY, P.one, 1, key());
      expect([(await run())!.data.wait.t, (await fights()).length]).toEqual(["hunt", 0]);
      expect((await card()).how).toMatch(/ ≥ 12$/);
      dice(d, d);
      await roll("co", P.one);
      await roll("co2", P.two);
      const t = await texts();
      expect([t.includes(want), t.includes("이김"), t.at(-1), await run()]).toEqual([true, false, "다음 글", undefined]);
      await sql`delete from app.w_messages where kind = 'acct'`;
      expect((await mark()).rest, "흐름 끝의 굴림을 쉬었어요").toBe(0);
    }
    expect((await texts("member1")).join("\n")).toContain("추적자만 등장");
    // 멈춤 스위치가 켜져 있어도 블록으로는 나와요
    await good("member1", "w_track_stop", W.guest, true, key());
    await good("co", "w_press", R.open, ENTRY, P.one, 1, key());
    expect((await run())!.data.wait.t).toBe("hunt");
  });
});

describe("드롭", () => {
  it("줄마다 · 적마다 · 사람마다 따로 굴림 · 분류 전체 · 없는 아이템은 건너뜀 · 가방이 가득 차면 〈받을 것〉 · 보상 유대", async () => {
    await setSys({ bond: true });
    await setRules({ bagN: 1 });
    const [bag] = await sql`select data ->> 'cat' as cat from app.w_list_items where id = ${I.band}`;
    await list("it-h-gem", "item", "수정", { cat: "c3", rar: "r1", d: "", say: "", eff: [], when: "any", stack: 99 });
    await list("it-h-hid", "item", "숨긴 열쇠", { cat: "c3", rar: "r1", d: "", say: "", eff: [], when: "any", stack: 99 }, { hidden: true });
    await list(E.rat, "enemy", "큰 쥐", { hp: 1, atk: num(1), atkN: 1, rewB: 4, drops: [{ kind: "item", ref: "it-h-hid", min: 1, max: 1, pct: 100 }, { kind: "item", ref: "it-h-gem", min: 1, max: 3, pct: 50 }, { kind: "cat", ref: String(bag!.cat), min: 1, max: 1, pct: 100 }, { kind: "item", ref: "it-none", min: 1, max: 1, pct: 100 }, { kind: "coin", min: 1, max: 10, pct: 100 }] });
    await setEntry([{ id: "bt", t: "battle", v: { foes: [{ n: E.rat, c: "2" }], fstat: "s1", fdc: 1 }, br: [] }]);
    await good("co", "w_press", R.open, ENTRY, P.one, 1, key());
    await act("co", P.one, { t: "hit", foe: "f1" });
    await act("co2", P.two, { t: "hit", foe: "f2" });
    const c = (await fights()).at(-1)!;
    const got = c.res.filter((l) => l.t.includes("획득")).map((l) => l.t);
    expect(got.length).toBe(2);
    expect([(await state(P.one)).money, (await state(P.two)).money]).toEqual([20, 20]);
    // 주사위가 늘 가장 커서 50%짜리는 0 · 분류 전체는 적마다 하나씩
    expect(got.join()).not.toMatch(/수정|it-none|숨긴 열쇠/);
    const claims = await sql`select character_id, src, n from app.w_claims where src = 'drop'`;
    const total = Number((await sql`select coalesce(sum(n), 0)::int as n from app.w_inventory where id <> ${B.band}`)[0]!.n) + claims.reduce((a, x) => a + Number(x.n), 0);
    expect(total).toBeGreaterThanOrEqual(4);
    const keep = (await texts("co")).filter((t) => t.includes("받을 것에 보관"));
    expect((await texts("co2")).filter((t) => t.includes("받을 것에 보관") && keep.includes(t)).length, "남의 〈받을 것〉은 안 보여요").toBe(0);
    expect(Number((await sql`select n from app.w_bonds`)[0]!.n)).toBeGreaterThanOrEqual(8);
  });
});

describe("DB 변경 0046 · 백업", () => {
  it("여러 번 돌려도 같음 · 바깥에서 읽는 길 0 · 틀린 값은 DB가 막음", async () => {
    const file = readFileSync(join(MIGRATIONS, "0046_w_hunt.sql"), "utf8");
    await sql.unsafe(file);
    await sql.unsafe(file);
    await sql`insert into app.w_room_marks (room_id, world_id) values (${R.open}, ${W.guest}) on conflict do nothing`;
    await expect(sql`update app.w_room_marks set hunt = '[]'::jsonb`).rejects.toThrow();
    await expect(sql`update app.w_room_marks set hunt_rest = -1`).rejects.toThrow();
  });
  it("백업의 진행 중 카드(전투 · 도주 판정)는 중단으로", () => {
    const base = { v: 1, run: "r", block: "b", n: "그림자", how: "", bad: "dmg", party: [], res: [], end: "" };
    const st = (kind: string, card: object) => (voidWaiting({ kind, card, deleted_at: null }).card as { st: string; ends: unknown });
    expect(st("hunt", { ...base, t: "hunt", st: "wait", ends: "2026-01-01" })).toMatchObject({ st: "void", ends: null });
    expect(st("hunt", { ...base, t: "hunt", st: "done", end: "flee" })).toMatchObject({ st: "done", end: "flee" });
    for (const s of ["wait", "pause"]) expect(st("battle", { v: 1, t: "battle", run: "r", block: "b", round: 2, st: s, ends: "x", left: 5, foes: [], party: [], prev: [], res: [], end: "" })).toMatchObject({ st: "void", ends: null, left: null });
  });

  it("연습실: 두 연습실을 열면 고른 장소 · 끌려갈 곳이 이어지고 · 플래그를 켜야 위험 지역에 저절로 나타나요", async () => {
    process.env.WORLD_LAB = "1";
    try {
      await good("member1", "w_lab", R.open, "blocks", null, key());
      const tk = async () => (await sql`select name, data from app.w_list_items where world_id = ${W.guest} and kind = 'tracker' order by ord`) as unknown as { name: string; data: { places: string[]; fPl?: string; fAil?: string; foe?: string; conds: unknown[] } }[];
      expect((await tk()).map((t) => [t.name, t.data.places.length])).toEqual([["따라오는 발소리", 0], ["끌고 가는 손", 0], ["굶주린 사냥개", 0]]);
      await good("member1", "w_lab", R.open, "places", null, key());
      const at = Object.fromEntries((await sql`select id, data ->> 'lab_key' as k from app.w_places where world_id = ${W.guest} and data ? 'lab_key'`).map((r) => [r.k as string, r.id as string]));
      const [step, hand, hunter] = await tk();
      expect(step!.data.places).toEqual([at.alley, at.swamp]);
      expect([hand!.data.places, hand!.data.fPl]).toEqual([[at.rad], at.iso]);
      expect((await sql`select kind from app.w_list_items where id = any(${[hunter!.data.fAil!, hunter!.data.foe!]}) order by kind`).map((r) => r.kind)).toEqual(["ailment", "enemy"]);
      // 다시 열어도 이어진 채 · 줄은 그대로 셋
      await good("member1", "w_lab", R.open, "blocks", null, key());
      expect((await tk()).map((t) => t.data.places.length)).toEqual([2, 1, 0]);
      const entry = async (name: string) => (await sql`select id from app.w_entries where world_id = ${W.guest} and name = ${name}`)[0]!.id as string;
      // 플래그가 꺼져 있으면 늪에 가도 안 나타나요
      await sql`update app.w_rooms set place_id = ${at.yard!} where id = ${R.open}`;
      await sql`delete from app.w_place_links where world_id = ${W.guest}`;
      await sql`insert into app.w_place_links (world_id, a, b, dir) values (${W.guest}, ${at.yard!}, ${at.swamp!}, 'both')`;
      await good("co", "w_move", R.open, at.swamp, at.yard, key());
      expect(await hunts()).toHaveLength(0);
      await good("co", "w_move", R.open, at.yard, at.swamp, key());
      await good("co", "w_press", R.open, await entry("추적자 · 저절로 나타나기 켜고 끄기"), P.one, 1, key());
      await good("co", "w_move", R.open, at.swamp, at.yard, key());
      expect(await card()).toMatchObject({ st: "wait", n: "따라오는 발소리" });
    } finally {
      delete process.env.WORLD_LAB;
    }
  });
});
