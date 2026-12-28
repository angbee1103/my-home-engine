import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { TransactionSql } from "postgres";
import { takeSnapshot } from "../../db/snapshot.mjs";
import { applyBackup } from "@/lib/server/backup/apply";
import { pickBackup, tableCols } from "@/lib/server/backup/read";
import { GUEST } from "@/lib/server/door";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { BattleAct, BattleCard } from "@/lib/world/battleCard";
import { LAB_CATS } from "@/lib/world/labBattle";
import { LISTS_0 } from "@/lib/world/items";
import { SPAR_SET_0 } from "@/lib/world/spars";
import type { SparAskCard } from "@/lib/world/sparCard";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { CharBag, EntryView, MsgPage, PlayView } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { addChar } from "../seed/charSeed";
import { PERSON_ID } from "../seed/people";
import { P, R, addRoom, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { B, I, addBag, addFx, addItem, eff, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { MIGRATIONS, connect, rolledBack } from "./helpers";
import { fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W8-③-나 "대련"(D11-W8-3 1-3 · 2장 ④ ⑤ · 6장).
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2) · 세엣(world_only — 여기서는 살려 둬요). 주사위는 늘 가장 큰 수예요(시험마다 바꿔 끼워요).
 * 처음 모습: 하나 = 붕대 10(b-band) · 약초 3 · 권총을 낌 · 권총 탄환 5 · 돈 100 / 두울 = 약초 2 · 돈 100. 가상 체력 · 3턴 · 안 걸기가 신청의 처음 값이에요.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const NO = expect.objectContaining({ ok: false });
const G = { gun: "it-gun", ammo: "it-ammo" } as const;
let seq = 0;
const key = () => `t-spr${String(++seq).padStart(16, "0")}`;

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
const good = async <T,>(who: Person, door: string, ...args: unknown[]): Promise<T> => {
  const r = await call(who, door, ...args);
  expect(r.ok, `${who} ${door} ${JSON.stringify(r)}`).toBe(true);
  return r.data as T;
};
const line = (id: string) => SHEET.find((l) => l.id === id)!;
const peopleOf = (l: (typeof SHEET)[number]): Person[] => (Array.isArray(l.who) ? (l.who as Person[]) : [l.who as Person]);
const msgs = async (who: Person, room: string = R.open) => (await good<MsgPage>(who, "w_msgs", room, null)).lines;
const texts = async (who: Person = "co", room: string = R.open) => (await msgs(who, room)).map((l) => l.text);
const view = (who: Person, room: string = R.open) => good<EntryView>(who, "w_entries", room);
const rules = async () => (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as Record<string, unknown>;
const setRules = async (o: object) => { const r = await rules(); await sql`update app.w_world_private set rules = ${sql.json({ ...r, ...o } as never)} where world_id = ${W.guest}`; };
const setSpar = (o: object) => setRules({ spar: { ...SPAR_SET_0, ...o } });
const setSys = async (o: Record<string, boolean>) => setRules({ sys: { ...((await rules()).sys as object), ...o } });
const hp = async (char: string) => Number((await sql`select hp from app.w_char_state where character_id = ${char}`)[0]?.hp ?? 100);
const setState = (char: string, o: { hp?: number; money?: number } = {}) =>
  sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${char}, ${W.guest}, ${o.hp ?? 100}, 0, 100, ${o.money ?? 100}) on conflict (character_id) do update set hp = ${o.hp ?? 100}, money = ${o.money ?? 100}, pol = 0, men = 100`;
const money = async (char: string) => Number((await sql`select money from app.w_char_state where character_id = ${char}`)[0]!.money);
const count = async (char: string, item: string) => Number((await sql`select coalesce(sum(n), 0)::int as n from app.w_inventory where character_id = ${char} and item_id = ${item}`)[0]!.n);
const body = async (char: string) => (await sql`select body from app.w_characters where id = ${char}`)[0]!.body as string;
const run = async (room: string = R.open) => (await sql`select * from app.w_runs where room_id = ${room}`)[0];
const locks = async () => (await sql`select character_id, k, row_id, n from app.w_spar_offers order by character_id, k`).map((r) => [r.character_id, r.k, r.row_id, Number(r.n)]);
const bagOf = (who: Person, char: string) => good<CharBag>(who, "w_bag", char);

type Want = { row?: string; c?: number; coin?: number };
const betOf = (x: Want = {}) => ({ i: x.row ? { row: x.row, c: x.c ?? 1 } : null, coin: x.coin ?? 0 });
type Ask = Want & { real?: boolean; max?: number; memo?: string; room?: string; k?: string };
const ask = (who: Person = "co", char: string = P.one, to: string = P.two, o: Ask = {}) => call(who, "w_spar", o.room ?? R.open, char, to, { real: o.real ?? false, max: o.max ?? 3, memo: o.memo ?? "", bet: betOf(o) }, o.k ?? key());
const wait = async (room: string = R.open) => ((await run(room))?.data as { wait?: { t: string; block: string; round?: number } } | undefined)?.wait;
const answer = async (who: Person, char: string | null, a: object, k = key(), room: string = R.open) => call(who, "w_answer", room, (await wait(room))?.block ?? "none", a, char, k);
const yes = (who: Person = "co2", char: string = P.two, x: Want = {}, k = key()) => answer(who, char, { t: "yes", on: true, dare: betOf(x) }, k);
const act = async (who: Person, char: string | null, a: BattleAct | object, o: { round?: number; k?: string } = {}) => answer(who, char, { t: "battle", round: o.round ?? (await wait())?.round ?? 1, a }, o.k ?? key());
const HIT: BattleAct = { t: "hit", foe: null };
const YIELD = { t: "yield" };
/** 신청하고 수락까지 */
const start = async (a: Ask = {}, b: Want = {}) => {
  expect(await ask("co", P.one, P.two, a)).toMatchObject({ ok: true });
  expect(await yes("co2", P.two, b)).toMatchObject({ ok: true });
};
const both = async (a: BattleAct | object = HIT, b: BattleAct | object = HIT) => { expect(await act("co", P.one, a)).toMatchObject({ ok: true }); expect(await act("co2", P.two, b)).toMatchObject({ ok: true }); };
const askCard = async (who: Person = "co"): Promise<SparAskCard> => (await msgs(who)).flatMap((l) => (l.flow?.t === "sparask" ? [l.flow] : [])).at(-1)!;
const lastCard = async (who: Person = "co"): Promise<BattleCard> => (await msgs(who)).flatMap((l) => (l.flow?.t === "battle" ? [l.flow] : [])).at(-1)!;
const said = async () => [...(await lastCard()).prev, ...(await lastCard()).res].map((l) => l.t).join("\n");
const list = (id: string, kind: string, name: string, data: object, owner: string | null = null) => sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data, owner_char) values (${id}, ${W.guest}, ${kind}, ${name}, ${name}, ${sql.json(data as never)}, ${owner})`;
const shot = async () => JSON.stringify([
  await sql`select * from app.w_spar_offers order by character_id, k`, await sql`select k, n from app.w_counters order by 1`, await sql`select * from app.w_effects order by id`, await sql`select * from app.w_claims order by 1`,
  await sql`select * from app.w_inventory order by id`, await sql`select character_id, hp, pol, men, money, acts from app.w_char_state order by 1`, await sql`select id, body from app.w_characters order by 1`, await sql`select room_id, data from app.w_runs order by 1`,
  await sql`select id, body, card from app.w_messages order by 1`, await sql`select rules from app.w_world_private order by world_id`,
]);
/** 바뀐 것이 없나 */
async function no(r: () => Promise<unknown>, want: unknown, why: string): Promise<void> {
  const before = await shot();
  expect(await r(), why).toEqual(want);
  expect(await shot(), why).toBe(before);
}
const mutate = async (char: string) => {
  const r = await rules();
  await setRules({ bars: { ...(r.bars as object), pol: { on: true, n: "오염도", start: 0, end: "mut", mut: "그림자", grace: 24, mutE: [] } } });
  await sql`update app.w_characters set body = 'mutated' where id = ${char}`;
  await sql`update app.w_char_state set pol = 100, mut = ${sql.json({ bar: "pol", from: Date.now(), until: Date.now() + 86_400_000 } as never)}, bars_at = ${sql.json({ hp: 100, pol: 100, men: 100 } as never)} where character_id = ${char}`;
};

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
  _setRollForTests((n, m) => n * m);
  await sql`delete from app.w_inventory where id <> ${B.band} and id <> ${B.herb}`;
  await sql`delete from app.w_effects`;
  await sql`update app.w_characters set body = 'ok' where id = ${P.dead}`;
  await setRules({ lists: { cats: [...LISTS_0.cats, ...LAB_CATS] } });
  for (const c of [P.one, P.two, P.dead]) await setState(c);
  await list(G.ammo, "item", "권총 탄환", { cat: "cammo", rar: "r1", d: "", say: "", eff: [], when: "any", stack: 20, ammo: { dmg: { n: 1, m: 20, add: 10 } } });
  await list(G.gun, "item", "권총", { cat: "cgun", rar: "r1", d: "", say: "", eff: [], when: "any", stack: 1, gun: { am: [G.ammo], hit: { n: 1, m: 4, add: 2 } } });
  await addBag(sql, "g-gun", P.one, G.gun, { slot: "gun", ord: 10 });
  await addBag(sql, "g-ammo", P.one, G.ammo, { n: 5, ord: 11 });
  await addBag(sql, "h-two", P.two, I.herb, { n: 2, ord: 1 });
  await setSpar({});
});
afterAll(async () => {
  env.clear();
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  Y181: async () => {
    // 남의 캐릭터로 — 구경꾼 · 손님 · GM 쪽도
    for (const who of peopleOf(line("Y181"))) await no(() => ask(who, who === "co" ? P.two : P.one, who === "co" ? P.one : P.two), NO, `${who} 남의 캐릭터로`);
    // 자기 자신 · 내 캐릭터끼리 · 이 방에 없는 · 다른 세계 · 없는 캐릭터
    await no(() => ask("co", P.one, P.one), NO, "자기 자신");
    await addChar(sql, { id: "p-mine", world: W.guest, owner: PERSON_ID.co, name: "네엣" });
    await sql`insert into app.w_room_chars (room_id, character_id, added_at) values (${R.open}, 'p-mine', now())`;
    for (const to of ["p-mine", P.shut, "no-such"]) await no(() => ask("co", P.one, to), stop("spar_who"), to);
    await no(() => ask("co", P.one, P.two, { room: R.secret }), stop("spar_who"), "이 방에 없는 상대");
    await no(() => ask("co2", P.two, P.one, { room: R.secret }), NO, "내가 없는 방에서");
    // 사망 · 변이(두 쪽 다)
    await sql`update app.w_characters set body = 'dead' where id = ${P.dead}`;
    await no(() => ask("co", P.one, P.dead), stop("spar_who"), "사망한 상대");
    await no(() => ask("world_only", P.dead, P.one), NO, "사망한 나");
    const r0 = await rules();
    await mutate(P.dead);
    await no(() => ask("co", P.one, P.dead), stop("spar_who"), "변이한 상대");
    await no(() => ask("world_only", P.dead, P.one), stop("spar_mut"), "변이한 나");
    await sql`update app.w_world_private set rules = ${sql.json(r0 as never)} where world_id = ${W.guest}`;
    await sql`update app.w_characters set body = 'ok' where id = ${P.dead}`;
    await sql`update app.w_char_state set pol = 0, mut = null where character_id = ${P.dead}`;
    // 틀린 모양
    for (const x of [null, {}, { real: false, max: 11, bet: betOf() }, { real: "no", max: 3, bet: betOf() }, { real: false, max: -1, bet: betOf() }, { real: false, max: 1.5, bet: betOf() }]) await no(() => call("co", "w_spar", R.open, P.one, P.two, x, key()), NO, JSON.stringify(x));
    // 막은 세계
    await setSpar({ real: false });
    await no(() => ask("co", P.one, P.two, { real: true }), stop("spar_real"), "실제 상태를 막음");
    await setSpar({ dare: false });
    await no(() => ask("co", P.one, P.two, { coin: 5 }), stop("spar_dare"), "걸기를 막음");
    await setSpar({});
    // 진행이 도는 방 · 신청이 기다리는 방 · 다른 방에서 묶인 나
    await good("co", "w_spar", R.open, P.one, P.two, { real: false, max: 3, memo: "", bet: betOf() }, key());
    await no(() => ask("co2", P.two, P.dead), stop("room_busy"), "신청이 기다리는 방");
    await addRoom(sql, "r-two", "둘째 방", { made_by: PERSON_ID.co!, chars: [P.one, P.dead] });
    await no(() => ask("co", P.one, P.dead, { room: "r-two" }), stop("char_busy"), "다른 방에서 신청 중");
    // 신청받은 사람은 아직 안 묶여요
    await addRoom(sql, "r-three", "셋째 방", { made_by: PERSON_ID.co2!, chars: [P.two, P.dead] });
    expect((await ask("co2", P.two, P.dead, { room: "r-three" })).ok).toBe(true);
    // 그래서 먼저 온 신청은 이제 수락할 수 없어요
    await no(() => yes(), stop("char_busy"), "다른 방에서 신청 중인 사람의 수락");
    for (const room of [R.open, "r-three"]) await good("member1", "w_run_end", room, key());
    // 끈 세계 · 완결한 세계
    for (const off of [{ spar: false }, { battle: false }] as Record<string, boolean>[]) {
      await setSys(off);
      await no(() => ask(), stop("spar_off"), JSON.stringify(off));
      expect((await good<PlayView>("co", "w_play", W.guest)).spar).toBeUndefined();
      await setSys({ spar: true, battle: true });
    }
    await sql`update app.w_worlds set status = 'done' where id = ${W.guest}`;
    await no(() => ask(), stop("world_done"), "완결한 세계");
  },
  Y182: async () => {
    await good("co", "w_spar", R.open, P.one, P.two, { real: false, max: 3, memo: "", bet: betOf({ coin: 5 }) }, key());
    const charOf = (who: Person) => (who === "co" ? P.one : who === "co2" ? P.two : who === "world_only" ? P.dead : null);
    // 신청한 사람은 수락 · 거절 못 하고, 받은 사람은 취소 못 해요 · 셋째 · 구경꾼 · GM은 아무것도
    for (const on of [true, false]) await no(() => answer("co", P.one, { t: "yes", on }), NO, "신청한 사람의 대답");
    await no(() => answer("co2", P.two, { t: "drop" }), NO, "받은 사람의 취소");
    for (const who of ["world_only", "guest", "member1", "owner"] as const)
      for (const c of [charOf(who), P.one, P.two]) for (const a of [{ t: "yes", on: true }, { t: "yes", on: false }, { t: "drop" }]) await no(() => answer(who, c, a), NO, `${who} ${c} ${JSON.stringify(a)}`);
    for (const [who, c] of [["co", P.two], ["co2", P.one]] as const) await no(() => answer(who, c, { t: "yes", on: true }), NO, `${who} 남의 캐릭터로`);
    // 신청 중에는 행동도 항복도 없어요
    await no(() => act("co", P.one, YIELD, { round: 1 }), NO, "시작 전 항복");
    expect((await yes()).ok).toBe(true);
    for (const who of peopleOf(line("Y182")))
      for (const c of [P.one, P.two, P.dead, null]) if (charOf(who) !== c || who === "world_only" || who === "guest" || who === "member1") for (const a of [HIT, YIELD]) await no(() => act(who, c, a), NO, `${who} ${c} ${JSON.stringify(a)}`);
    // 도주 · 협동 · 상대에게 회복 · 상대를 고른 척 다른 사람
    for (const a of [{ t: "flee" }, { t: "coop", id: "x", with: [P.two], to: [], foes: [] }, { t: "heal", k: "hp", to: P.two, lv: 0 }, { t: "hit", foe: P.dead }, { t: "hit", foe: P.one }, { t: "item", row: B.band, to: P.one }]) await no(() => act("co", P.one, a), NO, JSON.stringify(a));
    // 전투에서는 항복이 없어요
    await good("member1", "w_run_end", R.open, key());
    const num = (v: number) => [{ sign: 1, kind: "num", v }];
    await list("en-bear", "enemy", "곰", { hp: 500, atk: num(1), atkN: 1 });
    await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values ('e-f', ${W.guest}, null, '숲길', 'act', 1, ${sql.json({ blocks: [{ id: "b1", t: "battle", v: { foes: [{ n: "en-bear", c: "1" }], fstat: "s1", fdc: 5, intro: "" }, br: [] }] } as never)})`;
    await good("co", "w_press", R.open, "e-f", P.one, 1, key());
    await no(() => act("co", P.one, YIELD), stop("bad_pick"), "전투에서 항복");
  },
  "Y9-spar": async () => {
    await addItem(sql, "i-tie", "묶인 부적", { cat: "c1", give: false });
    await addBag(sql, "b-tie", P.one, "i-tie", { ord: 20 });
    await addBag(sql, "b-tie2", P.two, "i-tie", { ord: 20 });
    await addBag(sql, "b-key", P.one, I.key, { ord: 21 });
    await addBag(sql, "b-worn", P.one, I.pipe, { slot: "e1", ord: 22 });
    await addBag(sql, "b-worn2", P.two, I.pipe, { slot: "e1", ord: 22 });
    const bad: [Want, unknown, string][] = [[{ row: "b-tie" }, stop("item_nogive"), "주고받기를 끈 물건"], [{ row: "b-key" }, stop("item_nogive"), "중요 아이템"], [{ row: "b-worn" }, NO, "장착 중"], [{ row: B.band, c: 11 }, NO, "가진 것보다 많이"], [{ row: "h-two" }, NO, "남의 가방"], [{ row: "none" }, NO, "없는 줄"],
      [{ coin: 105 }, stop("no_money"), "없는 돈"], [{ coin: 7 }, NO, "5씩이 아님"], [{ coin: -5 }, NO, "음수"], [{ row: B.band, c: 0 }, NO, "0개"]];
    for (const [x, want, why] of bad) await no(() => ask("co", P.one, P.two, x), want, why);
    // 교환에 걸린 만큼은 못 걸어요
    await good("co", "w_trade_offer", R.open, P.one, B.band, P.dead, 8, "", key());
    await no(() => ask("co", P.one, P.two, { row: B.band, c: 3 }), stop("item_held"), "교환에 건 것");
    // 진행 중인 퀘스트에 건넬 것
    await list("qs-1", "quest", "약초 배달", { from: "mpc", goals: [{ k: "give", x: I.herb, c: 2 }] });
    await sql`insert into app.w_quests (world_id, character_id, quest_id, st, got_at) values (${W.guest}, ${P.one}, 'qs-1', 'got', now())`;
    const q = await ask("co", P.one, P.two, { row: B.herb, c: 3 });
    expect(q, "퀘스트가 잠근 것").toEqual(stop("item_quest"));
    expect(await locks()).toEqual([]);
    // 남은 둘은 돼요
    expect((await ask("co", P.one, P.two, { row: B.band, c: 2, coin: 100 })).ok).toBe(true);
    // 수락하는 쪽도 같은 검사
    for (const [x, want, why] of [[{ row: "b-tie2" }, stop("item_nogive"), "주고받기를 끈 물건"], [{ row: "b-worn2" }, NO, "장착 중"], [{ row: "h-two", c: 3 }, NO, "많이"], [{ coin: 105 }, stop("no_money"), "없는 돈"], [{ coin: 3 }, NO, "5씩이 아님"]] as [Want, unknown, string][]) await no(() => yes("co2", P.two, x), want, `수락 ${why}`);
    // 이긴 쪽 자리 — 가방이 한 칸뿐인 세계에서 다른 물건을 걸면
    await good("co", "w_answer", R.open, (await wait())!.block, { t: "drop" }, P.one, key());
    await setRules({ bag: 1 });
    await no(() => ask("co", P.one, P.two, { row: B.band, c: 1 }), stop("to_full"), "상대 가방이 참");
  },
  Y183: async () => {
    process.env.WORLD_LAB = "1";
    try {
      await good("member1", "w_lab", R.open, "places", null, key());
      const placeOf = async (k: string) => (await sql`select id from app.w_places where world_id = ${W.guest} and data ->> 'lab_key' = ${k}`)[0]!.id as string;
      const idOf = async (kind: string, name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = ${kind} and name = ${name}`)[0]!.id as string;
      // 다른 방(하나 혼자)에서 — 대화방이 어디든 잠긴 것은 잠긴 것
      await setRules({ box: { n: 50, where: "any", take: "all" } });
      await sql`update app.w_rooms set place_id = ${await placeOf("market")} where id = any(${[R.duo, R.secret]})`;
      await sql`update app.w_rooms set tz = 0 where id = any(${[R.duo, R.secret]})`;
      const gran = await idOf("mpc", "상인 할머니");
      const e = (await sql`select id from app.w_entries where world_id = ${W.guest} and name = '상인 할머니'`)[0]!.id as string;
      await good("co", "w_press", R.duo, e, P.one, 1, key());
      await sql`update app.w_list_items set data = data || ${sql.json({ buy: [{ i: I.band, p: 5 }] } as never)} where id = ${gran}`;
      await sql`update app.w_list_items set data = data || ${sql.json({ sell: 5 } as never)} where id = ${I.band}`;
      await good("co", "w_spar", R.open, P.one, P.two, { real: false, max: 3, memo: "", bet: betOf({ row: B.band, c: 10, coin: 95 }) }, key());
      expect(await locks()).toEqual([[P.one, "coin", null, 95], [P.one, "item", B.band, 10]]);
      const v = await bagOf("co", P.one);
      expect([v.money, v.dare, v.bag.find((i) => i.id === B.band)!.held]).toEqual([5, 95, 10]);
      // 남에게는 대련에 건 돈의 자리가 없어요(카드의 글만)
      expect(JSON.stringify(await call("co2", "w_play", W.guest))).not.toContain('"dare":95');
      const jobs = (when: string): [string, () => Promise<unknown>][] => [
        [`쓰기 ${when}`, () => call("co", "w_item_use", R.duo, P.one, B.band, null, key())],
        [`버리기 ${when}`, () => call("co", "w_item_drop", R.duo, P.one, B.band, 1, key())],
        [`주기 ${when}`, () => call("co", "w_give", R.secret, P.one, B.band, P.dead, 1, key())],
        [`교환 ${when}`, () => call("co", "w_trade_offer", R.secret, P.one, B.band, P.dead, 1, "", key())],
        [`편지 ${when}`, () => call("co", "w_letter_send", R.duo, P.one, { to: P.dead, title: "가", body: "나", row: B.band, n: 1, at: null }, key())],
        [`공동 창고 ${when}`, () => call("co", "w_store_put", R.duo, P.one, B.band, 1, key())],
        [`팔기 ${when}`, () => call("co", "w_shop_sell", R.duo, gran, P.one, B.band, key())],
        [`사기 ${when}`, async () => { const m = await good<{ shop?: { rows?: { item: string; p: number }[] } }>("co", "w_mpc", R.duo, gran, P.one); void m; return call("co", "w_shop_buy", R.duo, gran, P.one, await idOf("item", "사탕"), 5, key()); }],
      ];
      const want = (why: string) => (why.startsWith("사기") ? stop("no_money") : stop("item_held"));
      // 겉의 문(다른 방에서 묶임)만이 아니라 잠금 스스로도 막나 — 묶임을 지우고 한 번 더
      const loose = () => sql`update app.w_runs set bound = '{}' where room_id = ${R.open}`;
      for (const [why, job] of jobs("신청 중")) await no(job, stop("char_busy"), why);
      await loose();
      for (const [why, job] of jobs("신청 중 · 잠금만")) await no(job, want(why), why);
      expect((await yes()).ok).toBe(true);
      for (const [why, job] of jobs("대련 중")) await no(job, stop("char_busy"), why);
      await loose();
      for (const [why, job] of jobs("대련 중 · 잠금만")) await no(job, want(why), why);
      // GM이 물건을 거둬 가도 정산이 안 깨져요(있는 만큼만) — 끝나면 풀려요
      await good("member1", "w_run_end", R.open, key());
      expect(await locks()).toEqual([]);
      await setState(P.one, { hp: 50 });
      expect(await call("co", "w_item_use", R.duo, P.one, B.band, null, key()), "풀린 뒤").toMatchObject({ ok: true });
      expect((await call("co", "w_store_put", R.duo, P.one, B.band, 1, key())).ok, "풀린 뒤 창고").toBe(true);
      // 장착 — 건 장비는 다른 방에서도 못 껴요
      await addBag(sql, "b-pipe2", P.one, I.pipe, { ord: 30 });
      expect((await ask("co", P.one, P.two, { row: "b-pipe2" })).ok).toBe(true);
      await loose();
      await no(() => call("co", "w_item_equip", R.duo, P.one, "b-pipe2", null, key()), stop("item_held"), "장착");
      await good("member1", "w_run_end", R.open, key());
      expect((await call("co", "w_item_equip", R.duo, P.one, "b-pipe2", null, key())).ok, "풀린 뒤 장착").toBe(true);
    } finally { delete process.env.WORLD_LAB; }
  },
  Y184: async () => {
    const num = (v: number) => [{ sign: 1, kind: "num", v }];
    await setRules({ bars: { hp: { on: true, n: "체력", start: 100 }, pol: { on: true, n: "오염도", start: 0 }, men: { on: true, n: "정신력", start: 100 } } });
    await list("ai-bleed", "ailment", "출혈", { d: "", eff: [eff("hp", -3)], dur: "turn", durN: 9, stack: 3 });
    await sql`insert into app.w_char_ails (world_id, character_id, ail_id, n, left_n, tick_at, auto_at) values (${W.guest}, ${P.two}, 'ai-bleed', 1, 5, now(), now())`;
    await addFx(sql, "x-buff", P.two, { k: "def", pick: "", amt: 1, from: "단단한 마음", ends: "turn", left: 4 });
    // 한 대에 40씩 깎는 스킬(비용 = 체력 10 · 정신력 7) — 가상 체력에서는 체력 비용이 가상에서 나가요
    await list("sk-blow", "skill", "큰 한 방", { eff: [{ ...eff("dmg", 40), tg: "foe", parts: num(40) }], cnt: "day", cntN: 5, cost: "bar", costB: "hp", costN: 10, stack: 1, use: "any" }, P.one);
    await setState(P.one, { hp: 60 });
    await setState(P.two, { hp: 35 });
    const real = async () => JSON.stringify([await sql`select character_id, hp, pol, men, money from app.w_char_state order by 1`, await sql`select character_id, ail_id, n, left_n from app.w_char_ails order by 1, 2`, await sql`select * from app.w_effects order by id`, await sql`select id, body from app.w_characters order by 1`]);
    const before = await real();
    await start({ max: 0 });
    // 시작 = 둘 다 100
    expect((await lastCard()).party.map((p) => p.bars.map((x) => [x.k, x.v]))).toEqual([[["hp", 100]], [["hp", 100]]]);
    await both({ t: "gun", foe: null, ammo: G.ammo }, HIT);
    expect(await count(P.one, G.ammo), "쏜 탄환은 진짜로").toBe(4);
    let i = 0;
    while (await run()) { await both(); expect(++i).toBeLessThan(30); }
    expect((await lastCard()).spar).toMatchObject({ real: false });
    expect(await real(), "체력 · 상태이상 · 효과 · 몸 = 그대로").toBe(before);
    expect(await count(P.one, I.band)).toBe(10);
  },
  Y185: async () => {
    await setSpar({ day: 1 });
    const cnt = async () => (await sql`select k, n from app.w_counters where k like 's:spar:%' order by 1`).map((r) => [String(r.k).split(":")[3], Number(r.n)]);
    // 거절 · 취소 · 신청만으로는 안 세요
    await ask();
    await answer("co2", P.two, { t: "yes", on: false });
    await ask();
    await answer("co", P.one, { t: "drop" });
    expect(await cnt()).toEqual([]);
    await start();
    expect(await cnt()).toEqual([[P.one, 1], [P.two, 1]]);
    await good("member1", "w_run_end", R.open, key());
    await no(() => ask(), stop("spar_day"), "내 횟수를 다 씀");
    // 상대가 다 쓴 것은 신청 때 안 알려요 — 수락에서 막혀요
    await good("world_only", "w_spar", R.open, P.dead, P.two, { real: false, max: 3, memo: "", bet: betOf() }, key());
    await no(() => yes(), stop("spar_day"), "수락하는 사람의 횟수");
    await good("member1", "w_run_end", R.open, key());
    // 행동 횟수(탐색 — 남은 0)
    await setSpar({ act: "search", actN: 1 });
    await setRules({ acts: { search: 1 } });
    const v = (await good<PlayView>("co", "w_play", W.guest)).spar;
    expect(v).toMatchObject({ act: "search", actN: 1 });
    const left = async (c: string) => ((await sql`select acts from app.w_char_state where character_id = ${c}`)[0]!.acts as Record<string, number> | null) ?? {};
    await start();
    const [a, b] = [await left(P.one), await left(P.two)];
    await good("member1", "w_run_end", R.open, key());
    await no(() => ask(), stop("act_none"), `행동 횟수가 모자람 ${JSON.stringify([a, b])}`);
    await good("world_only", "w_spar", R.open, P.dead, P.two, { real: false, max: 3, memo: "", bet: betOf() }, key());
    await no(() => yes(), stop("act_none"), "수락하는 사람의 행동 횟수");
  },
  "Y12-spar": async () => {
    await list("qs-k", "quest", "처치", { from: "mpc", goals: [{ k: "kill", x: P.two, c: 1 }] });
    await sql`insert into app.w_quests (world_id, character_id, quest_id, st, got_at) values (${W.guest}, ${P.one}, 'qs-k', 'got', now())`;
    const q = async () => JSON.stringify(await sql`select * from app.w_quests order by 1, 2, 3`);
    const [before, items] = [await q(), await sql`select character_id, item_id, sum(n)::int as n from app.w_inventory where item_id <> ${G.ammo} group by 1, 2 order by 1, 2`];
    await start({ real: true, max: 0 });
    let i = 0;
    while (await run()) { await both({ t: "gun", foe: null, ammo: G.ammo }, YIELD); expect(++i).toBeLessThan(5); }
    await setState(P.two, { hp: 5 });
    await start({ real: true, max: 0 });
    await both({ t: "gun", foe: null, ammo: G.ammo }, HIT);
    expect(await run(), "쓰러져서 끝").toBeUndefined();
    expect(await q()).toBe(before);
    expect(await sql`select character_id, item_id, sum(n)::int as n from app.w_inventory where item_id <> ${G.ammo} group by 1, 2 order by 1, 2`).toEqual(items);
    expect((await sql`select 1 from app.w_claims`).length).toBe(0);
  },
  "P19-spar": async () => {
    await start({ row: B.band, c: 2, coin: 10 }, { coin: 5 });
    expect((await locks()).length).toBe(3);
    const read = (id: string | null) => sql.begin(async (tx) => { await tx`select set_config('app.viewer_id', ${id ?? ""}, true)`; await tx`set local role app_reader`; return tx`select * from app.w_spar_offers`; });
    for (const id of [null, ...Object.values(PERSON_ID)]) expect(await read(id ?? null).then((r) => r.length, () => 0), String(id)).toBe(0);
    for (const role of ["anon", "authenticated"]) await expect(sql.begin(async (tx) => { await tx.unsafe(`set local role ${role}`); return tx`select * from app.w_spar_offers`; }), role).rejects.toThrow(/permission denied/);
  },
  R55: async () => {
    for (let i = 0; i < 6; i++) {
      expect((await ask("co", P.one, P.two, { coin: 20 })).ok).toBe(true);
      const block = (await wait())!.block;
      const go = (who: Person, char: string, a: object, k = key()) => call(who, "w_answer", R.open, block, a, char, k);
      const k = key();
      const got = i % 2 ? await Promise.all([go("co2", P.two, { t: "yes", on: true, dare: betOf({ coin: 5 }) }), go("co", P.one, { t: "drop" })]) : await Promise.all([go("co2", P.two, { t: "yes", on: true, dare: betOf({ coin: 5 }) }, k), go("co2", P.two, { t: "yes", on: true, dare: betOf({ coin: 5 }) }, k), go("co2", P.two, { t: "yes", on: true, dare: betOf({ coin: 5 }) })]);
      if (i % 2) expect(got.filter((r) => r.ok).length, `${i}`).toBe(1);
      const on = (await wait())?.t === "battle";
      expect(await locks(), `${i}`).toEqual(on ? [[P.one, "coin", null, 20], [P.two, "coin", null, 5]] : []);
      expect((await askCard()).st, `${i}`).toBe(on ? "on" : "cancel");
      expect((await msgs("co")).filter((l) => l.flow?.t === "battle" && l.flow.st === "wait").length, `${i}`).toBe(on ? 1 : 0);
      if (on) await good("member1", "w_run_end", R.open, key());
      expect([await locks(), await money(P.one), await money(P.two)]).toEqual([[], 100, 100]);
    }
  },
  R56: async () => {
    for (let i = 0; i < 6; i++) {
      await sql`update app.w_inventory set n = 10 where id = ${B.band}`;
      await sql`delete from app.w_inventory where character_id = ${P.two} and item_id = ${I.band}`;
      await setState(P.one);
      await start({ row: B.band, c: 10, coin: 100 });
      await act("co", P.one, YIELD);
      const k = key();
      const n = (await wait())!.round!;
      // 끝 두 번 · 다른 방에서 붕대 쓰기 · 버리기
      const [, , use, drop] = await Promise.all([act("co2", P.two, HIT, { round: n, k }), act("co2", P.two, HIT, { round: n, k }), call("co", "w_item_use", R.duo, P.one, B.band, null, key()), call("co", "w_item_drop", R.duo, P.one, B.band, 1, key())]);
      expect([use.ok, drop.ok], `${i}`).toEqual([false, false]);
      expect(await run(), `${i}`).toBeUndefined();
      expect([await count(P.one, I.band), await count(P.two, I.band), await money(P.one), await money(P.two)], `${i}`).toEqual([0, 10, 0, 100 + (i + 1) * 100]);
      expect(await locks()).toEqual([]);
      await sql`insert into app.w_inventory (id, world_id, character_id, item_id, n, ord) values (${B.band}, ${W.guest}, ${P.one}, ${I.band}, 10, 1) on conflict (id) do update set n = 10, character_id = ${P.one}`;
    }
  },
};

describe("정답지 — W8-③-나(대련)", () => {
  const own = SHEET.filter((l) => l.since === "W8-3b" && l.id in PROBES);
  it("이 묶음의 줄에 해 보는 일이 다 있어요", () => {
    expect(SHEET.filter((l) => l.since === "W8-3b").map((l) => l.id).filter((id) => !(id in PROBES))).toEqual([]);
  });
  for (const l of own) it(`${l.id}: ${l.say}`, () => PROBES[l.id]!());
});

describe("대련 — 신청에서 끝까지", () => {
  it("카드와 결과는 방 전체에 · 낸 행동은 결과 전에 아무에게도 · 알림은 신청받은 사람에게만", async () => {
    await good("co", "w_spar", R.open, P.one, P.two, { real: false, max: 2, memo: "  지는 쪽이\n설거지 ", bet: betOf({ row: B.band, c: 2, coin: 10 }) }, key());
    expect((await sql`select to_id from app.notifications where kind = 'w_battle'`).map((n) => n.to_id)).toEqual([PERSON_ID.co2]);
    for (const who of ["co", "co2", "world_only", "guest", "member1", "owner"] as const) expect(await askCard(who), who).toMatchObject({ st: "wait", memo: "지는 쪽이 설거지", max: 2, real: false, bets: { me: "붕대 ×2 · 10코인", to: null } });
    expect((await yes("co2", P.two, { row: "h-two", coin: 5 })).ok).toBe(true);
    expect(await askCard("guest")).toMatchObject({ st: "on", bets: { to: "약초 · 5코인" } });
    await act("co", P.one, { t: "gun", foe: null, ammo: G.ammo });
    for (const who of ["co2", "world_only", "guest", "member1", "owner"] as const) expect(JSON.stringify([await call(who, "w_msgs", R.open, null), await call(who, "w_entries", R.open)]), who).not.toMatch(/"t":"gun"|it-ammo/);
    expect((await lastCard("guest")).party.map((p) => [p.id, p.st])).toEqual([[P.one, "in"], [P.two, "think"]]);
    expect(JSON.stringify(await sentAll(sql))).not.toMatch(/it-ammo|"yield"/);
  });
  it("턴이 끝나면 준 피해가 많은 쪽 · 이긴 쪽이 다 받음 · 카드 둘 다 끝남", async () => {
    await start({ max: 1, row: B.band, c: 2, coin: 10 }, { row: "h-two", c: 2, coin: 5 });
    await both({ t: "gun", foe: null, ammo: G.ammo }, HIT);
    expect(await run()).toBeUndefined();
    const c = await lastCard("guest");
    expect(c.st).toBe("over");
    const win = c.spar!.win;
    expect(["하나", "두울"]).toContain(win);
    expect(await askCard("guest")).toMatchObject({ st: "end", win });
    const w = win === "하나";
    expect([await count(P.one, I.band), await count(P.two, I.band), await count(P.one, I.herb), await count(P.two, I.herb), await money(P.one), await money(P.two)]).toEqual(w ? [10, 0, 5, 0, 105, 95] : [8, 2, 3, 2, 90, 110]);
    expect(await said()).toContain("걸린 것 획득");
    expect(await locks()).toEqual([]);
  });
  it("항복 = 짐 · 둘 다 항복 = 무승부(각자에게) · 시간이 끝나면 볼 때 계산", async () => {
    await start({ coin: 50 });
    await both(YIELD, HIT);
    expect([await money(P.one), await money(P.two)]).toEqual([50, 150]);
    expect(await said()).toContain("[대련 끝] 하나 항복 → 두울 승리");
    await start({ coin: 50 }, { coin: 50 });
    await both(YIELD, YIELD);
    expect([await money(P.one), await money(P.two)]).toEqual([50, 150]);
    expect((await askCard()).win).toBe("");
    // 신청을 아무도 안 받으면 거절로
    await ask("co", P.one, P.two, { coin: 5 });
    await sql`update app.w_runs set data = jsonb_set(data, '{wait,ends}', '1') where room_id = ${R.open}`;
    await good("co2", "w_tick", R.open, key());
    expect([(await askCard()).st, await locks(), await run()]).toEqual(["no", [], undefined]);
  });
  it("실제 상태 — 쓰러지면 기절(체력 1 · 사망 아님) · 규칙대로면 사망 · 진 쪽의 것은 이긴 쪽에", async () => {
    await setState(P.two, { hp: 5 });
    await start({ real: true, max: 0 }, { coin: 100 });
    await both({ t: "gun", foe: null, ammo: G.ammo }, HIT);
    expect([await run(), await hp(P.two), await body(P.two), await money(P.one), await money(P.two)]).toEqual([undefined, 1, "ok", 200, 0]);
    await setSpar({ down: "rule" });
    await setState(P.two, { hp: 5 });
    await start({ real: true, max: 0 }, { row: "h-two", c: 2 });
    await both({ t: "gun", foe: null, ammo: G.ammo }, HIT);
    expect([await run(), await body(P.two), await count(P.one, I.herb), await locks()]).toEqual([undefined, "dead", 5, []]);
    expect(await said()).toContain("하나 승리");
  });
  it("GM이 강제로 끝냄 · 방을 떠남 · 캐릭터가 세계를 나감 = 결과 없이 각자", async () => {
    const back = async (why: string) => { expect([await run(), await locks(), await money(P.one), await count(P.one, I.band)], why).toEqual([undefined, [], 100, 10]); };
    await start({ coin: 50, row: B.band, c: 3 }, { coin: 5 });
    await good("member1", "w_run_end", R.open, key());
    await back("강제로 끝내기");
    expect([(await askCard()).st, (await lastCard()).st]).toEqual(["void", "void"]);
    await ask("co", P.one, P.two, { coin: 50 });
    await good("member1", "w_run_end", R.open, key());
    await back("신청 중 강제로 끝내기");
    expect((await askCard()).st).toBe("void");
    // 신청받은 사람이 세계를 나감
    await ask("co", P.one, P.two, { coin: 50 });
    await good("co2", "w_leave", W.guest, key());
    await view("co");
    await back("상대가 나감");
    expect((await askCard()).st).toBe("void");
    // 건 사람이 세계를 나가면 그 줄도 없어요
    await good("co", "w_spar", R.open, P.one, P.dead, { real: false, max: 3, memo: "", bet: betOf({ coin: 5 }) }, key());
    await good("co", "w_leave", W.guest, key());
    expect(await locks()).toEqual([]);
  });
  it("방을 지우거나 세계를 완결해도 잠금이 안 남아요", async () => {
    await start({ coin: 50 }, { coin: 5 });
    await good("member1", "w_status", W.guest, "live", "done", key());
    expect([await locks(), await run()]).toEqual([[], undefined]);
    expect([(await askCard()).st, (await lastCard()).st]).toEqual(["void", "void"]);
  });
  it("진 쪽 물건이 들어갈 자리가 없으면 〈받을 것〉으로(싸우는 사이에 가방이 참)", async () => {
    await start({ row: B.band, c: 10 });
    await setRules({ bag: 1 });
    await both(YIELD, HIT);
    expect((await sql`select character_id, item_id, n, src from app.w_claims`).map((r) => [r.character_id, r.item_id, Number(r.n), r.src])).toEqual([[P.two, I.band, 10, "spar"]]);
    expect([await count(P.one, I.band), await count(P.two, I.band)]).toEqual([0, 0]);
    expect(await said()).toContain("〈받을 것〉에 보관");
  });
  it("유대 +N은 끝까지 한 대련에만 · 강제로 끝내면 안 올라요", async () => {
    await setSys({ bond: true });
    await setSpar({ bond: 3 });
    const bond = async () => (await sql`select n from app.w_bonds`).map((r) => Number(r.n));
    await start();
    await good("member1", "w_run_end", R.open, key());
    expect(await bond()).toEqual([]);
    await start();
    await both(YIELD, HIT);
    expect(await bond()).toEqual([3]);
  });
  it("세계 설정 — 저장 · 틀린 값은 거절 · GM 쪽만", async () => {
    const save = (who: Person, to: unknown) => call(who, "w_save", W.guest, { sparSet: { from: SPAR_SET_0, to } }, key());
    for (const x of [{ day: 21 }, { day: -1 }, { actN: 0 }, { bond: 21 }, { bond: 1.5 }, { down: "die" }, { act: "sleep" }, { real: 1 }, { more: true }]) await no(() => save("member1", { ...SPAR_SET_0, ...x }), NO, JSON.stringify(x));
    await no(() => save("co", { ...SPAR_SET_0, day: 2 }), NO, "참여자");
    expect(await save("member1", { ...SPAR_SET_0, real: false, day: 2, bond: 5 })).toMatchObject({ ok: true, data: { saved: true } });
    expect((await good<PlayView>("co", "w_play", W.guest)).spar).toMatchObject({ real: false, day: 2, bond: 5 });
  });
});

describe("DB 0049 · 백업", () => {
  it("여러 번 돌려도 같아요 · 걸린 물건의 줄이 없어지면 잠금도", async () => {
    await start({ row: B.band, c: 2, coin: 10 });
    const file = readFileSync(join(MIGRATIONS, "0049_w_spar.sql"), "utf8");
    for (let i = 0; i < 2; i++) await sql.unsafe(file);
    expect((await locks()).length).toBe(2);
    await rolledBack(sql, async (tx) => {
      await tx`delete from app.w_inventory where id = ${B.band}`;
      expect((await tx`select 1 from app.w_spar_offers where k = 'item'`).length).toBe(0);
      await tx`delete from app.w_worlds where id = ${W.guest}`;
      expect((await tx`select 1 from app.w_spar_offers`).length).toBe(0);
    });
  });
  it("잠금은 백업에 안 들어가고, 되돌린 홈에는 걸린 것이 풀린 채로 · 카드는 끝난 진행으로", async () => {
    await start({ row: B.band, c: 2, coin: 10 });
    const cut = (await sql.begin("isolation level repeatable read read only", (tx) => takeSnapshot(tx))) as unknown as { data: Record<string, Record<string, unknown>[]> };
    expect(cut.data.w_spar_offers).toBeUndefined();
    const cols = await tableCols(sql);
    const picked = pickBackup(JSON.parse(JSON.stringify(cut.data)), cols, true)!;
    await rolledBack(sql, async (tx: TransactionSql) => {
      await applyBackup({ tx, store: () => memoryStore(), afterCommit: () => {} }, picked, { mode: "replace", same: true, viewer: { ...GUEST, id: PERSON_ID.owner, role: "owner" as const }, uploads: new Map(), now: new Date(), cols });
      expect((await tx`select 1 from app.w_spar_offers`).length).toBe(0);
      expect((await tx`select n from app.w_inventory where item_id = ${I.band} and character_id = ${P.one}`).map((r) => Number(r.n))).toEqual([10]);
      expect((await tx`select card ->> 'st' as st from app.w_messages where kind in ('sparask', 'battle') and room_id = ${R.open}`).map((r) => r.st)).toEqual(["void", "void"]);
    });
  });
});

describe("앞 묶음의 고침", () => {
  it("변이 전투를 신청한 사람이 방을 떠나면 신청 카드도 끝난 진행으로(전에는 대기로 남았어요)", async () => {
    await mutate(P.one);
    const r = await call("co", "w_mut_fight", R.open, P.one, null, [P.two], key());
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
    await good("co", "w_leave", W.guest, key());
    const st = (await msgs("co2")).flatMap((l) => (l.flow?.t === "mutask" ? [l.flow.st] : []));
    expect(st).toEqual(["void"]);
  });
});
