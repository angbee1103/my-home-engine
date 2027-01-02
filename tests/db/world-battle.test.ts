import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { BattleAct, BattleCard } from "@/lib/world/battleCard";
import { COMBAT_SET_0, HEAL_SET_0 } from "@/lib/world/battleSet";
import { LAB_CATS } from "@/lib/world/labBattle";
import { LISTS_0 } from "@/lib/world/items";
import { dueWorlds, noteDue } from "@/lib/world/server/letters";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { CharBag, EntryView, MsgPage, PlayView } from "@/lib/world/types";
import type { Tx } from "@/lib/server/db";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { P, R, addRoom, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { B, I, addBag, eff, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { MIGRATIONS, connect } from "./helpers";
import { fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W8-① "회복 · 전투 뼈대 · 총과 탄환"(D11-W8-1).
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2) · 세엣(사망 — world_only). 주사위는 늘 가장 큰 수예요(시험마다 바꿔 끼워요).
 * 처음 모습: 하나 = 권총을 낌 · 권총 탄환 3 · 산탄 2 · 붕대 / 두울 = 맨손. 적 = 멧돼지(체력 40 · 공격 5) 하나.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const FORBID = { ok: false, error: "forbidden" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const NO = expect.objectContaining({ ok: false });
let seq = 0;
const key = () => `t-btl${String(++seq).padStart(16, "0")}`;
const E = { boar: "en-boar", hard: "en-hard" } as const;
const G = { gun: "it-gun", ammo: "it-ammo", shell: "it-shell" } as const;
const ENTRY = "e-fight";
const BLOCK = "bt1";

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
const cards = async (who: Person = "co", room: string = R.open) => (await msgs(who, room)).flatMap((l) => (l.flow?.t === "battle" ? [l.flow] : []));
const card = async (who: Person = "co"): Promise<BattleCard> => (await cards(who)).at(-1)!;
const view = (who: Person, room: string = R.open) => good<EntryView>(who, "w_entries", room);
const rules = async () => (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as Record<string, unknown>;
const setRules = async (o: object) => { const r = await rules(); await sql`update app.w_world_private set rules = ${sql.json({ ...r, ...o } as never)} where world_id = ${W.guest}`; };
const setCombat = async (o: object) => setRules({ combat: { ...COMBAT_SET_0, ...o } });
const setSys = async (o: Record<string, boolean>) => setRules({ sys: { ...((await rules()).sys as object), ...o } });
const hp = async (char: string) => Number((await sql`select hp from app.w_char_state where character_id = ${char}`)[0]?.hp ?? 100);
const setHp = (char: string, n: number) => sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${char}, ${W.guest}, ${n}, 0, 100, 0) on conflict (character_id) do update set hp = ${n}`;
const body = async (char: string) => (await sql`select body from app.w_characters where id = ${char}`)[0]!.body as string;
const count = async (char: string, item: string) => Number((await sql`select coalesce(sum(n), 0)::int as n from app.w_inventory where character_id = ${char} and item_id = ${item}`)[0]!.n);
const run = async (room: string = R.open) => (await sql`select * from app.w_runs where room_id = ${room}`)[0];
const list = (id: string, kind: string, name: string, data: object) => sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values (${id}, ${W.guest}, ${kind}, ${name}, ${name}, ${sql.json(data as never)})`;
const text = (id: string, t: string) => ({ id, t: "text", v: { body: [{ t }] } });
const setFight = async (foes: { n: string; c: string }[], o: object = {}, br: object[] = [{ k: "win", ch: [text("bw", "이김")] }, { k: "lose", ch: [text("bl", "짐")] }, { k: "flee", ch: [text("bf", "튐")] }]) =>
  sql`update app.w_entries set data = ${sql.json({ blocks: [{ id: BLOCK, t: "battle", v: { foes, fstat: "s1", fdc: 5, intro: "풀숲이 흔들려요", ...o }, br }, text("bn", "다음 글")] } as never)} where id = ${ENTRY}`;
const press = (who: Person = "co", char: string | null = P.one, room: string = R.open) => call(who, "w_press", room, ENTRY, char, 1, key());
const act = async (who: Person, char: string | null, a: BattleAct | object, o: { round?: number; k?: string; room?: string } = {}) => {
  const round = o.round ?? ((await run(o.room))?.data as { wait?: { round?: number } } | undefined)?.wait?.round ?? 1;
  return call(who, "w_answer", o.room ?? R.open, BLOCK, { t: "battle", round, a }, char, o.k ?? key());
};
const HIT: BattleAct = { t: "hit", foe: null };
const SHOT: BattleAct = { t: "gun", foe: null, ammo: G.ammo };
/** 바뀐 것이 없나 */
async function no(r: () => Promise<unknown>, want: unknown, why: string): Promise<void> {
  const shot = async () => JSON.stringify([
    await sql`select * from app.w_inventory order by id`, await sql`select character_id, hp, pol, men, money from app.w_char_state order by 1`, await sql`select id, body from app.w_characters order by 1`, await sql`select room_id, data from app.w_runs order by 1`,
    await sql`select id, body, card from app.w_messages order by 1`, await sql`select * from app.w_pets order by id`, await sql`select rules from app.w_world_private order by world_id`,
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
  // 앞에 돈 시험 파일이 남긴 실시간 기록을 이 시험의 것으로 세지 않게(파일 차례는 때마다 달라요)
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
  await sql`delete from app.w_inventory where id <> ${B.band}`;
  await sql`delete from app.w_effects`;
  await setRules({ lists: { cats: [...LISTS_0.cats, ...LAB_CATS] } });
  for (const c of [P.one, P.two]) await setHp(c, 100);
  const num = (v: number) => [{ sign: 1, kind: "num", v }];
  await list(E.boar, "enemy", "멧돼지", { hp: 40, atk: num(5), atkN: 1, inT: "콧김을 뿜어요", atkT: [{ t: "들이받아요" }], dieT: "쓰러져요" });
  await list(E.hard, "enemy", "곰", { hp: 500, atk: num(200), atkN: 5 });
  await list(G.ammo, "item", "권총 탄환", { cat: "cammo", rar: "r1", d: "", say: "", eff: [], when: "any", stack: 20, ammo: { dmg: { n: 1, m: 20, add: 10 } } });
  await list(G.shell, "item", "산탄", { cat: "cammo", rar: "r1", d: "", say: "", eff: [], when: "any", stack: 20, ammo: { dmg: { n: 0, m: 0, add: 40 } } });
  await list(G.gun, "item", "권총", { cat: "cgun", rar: "r1", d: "", say: "", eff: [], when: "any", stack: 1, gun: { am: [G.ammo], hit: { n: 1, m: 4, add: 2 } } });
  await addBag(sql, "g-gun", P.one, G.gun, { slot: "gun", ord: 10 });
  await addBag(sql, "g-ammo", P.one, G.ammo, { n: 3, ord: 11 });
  await addBag(sql, "g-shell", P.one, G.shell, { n: 2, ord: 12 });
  await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values (${ENTRY}, ${W.guest}, null, '숲길', 'act', 1, '{}')`;
  await setFight([{ n: E.boar, c: "1" }]);
});
afterAll(async () => {
  env.clear();
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  "P4-bat": async () => {
    await press();
    expect((await act("co", P.one, SHOT)).ok).toBe(true);
    // 낸 사람은 "냈어요"만 — 카드의 사람 칸에는 번호 · 이름 · 막대 · 상태뿐
    for (const who of ["co", ...peopleOf(line("P4-bat"))] as Person[]) {
      const c = await card(who);
      expect(c.party.map((p) => [p.id, p.st, Object.keys(p).sort().join()]), who).toEqual([[P.one, "in", "bars,id,n,st"], [P.two, "think", "bars,id,n,st"]]);
      if (who !== "co") expect(JSON.stringify([await call(who, "w_msgs", R.open, null), await call(who, "w_entries", R.open)]), who).not.toMatch(/it-ammo|권총/);
    }
    // 실시간 · GM 덧칸에도 0
    expect(JSON.stringify(await sentAll(sql))).not.toMatch(/it-ammo|권총/);
    expect((await sql`select 1 from app.w_message_gm where data::text ~ 'it-ammo'`).length).toBe(0);
    // 결과가 나면 줄로 다 보여요
    await act("co2", P.two, HIT);
    expect((await card("guest")).res.map((l) => l.t).join("\n")).toContain("권총 사격");
  },
  R11: async () => {
    await setFight([{ n: E.hard, c: "1" }]);
    await sql`update app.w_list_items set data = data || '{"atk": [{"sign": 1, "kind": "num", "v": 1}], "atkN": 1}' where id = ${E.hard}`;
    await press();
    await act("co", P.one, HIT);
    // 마지막 제출이 두 기기에서 동시에
    await Promise.all([act("co2", P.two, HIT, { round: 1 }), act("co2", P.two, HIT, { round: 1 })]);
    expect([(await cards()).map((c) => [c.round, c.st]), (await cards())[1]!.prev.filter((l) => l.t.startsWith("두울 → 곰")).length]).toEqual([[[1, "done"], [2, "wait"]], 1]);
    // 마지막 제출과 제한시간 끝이 동시에
    await act("co", P.one, HIT);
    await sql`update app.w_runs set data = jsonb_set(data, '{wait,ends}', to_jsonb(${Date.now() - 1000}::bigint)), deadline = now() - interval '1 second'`;
    await Promise.all([act("co2", P.two, HIT, { round: 2 }), call("guest", "w_tick", R.open, key()), call("co", "w_tick", R.open, key())]);
    expect((await cards()).map((c) => [c.round, c.st])).toEqual([[1, "done"], [2, "done"], [3, "wait"]]);
    expect(((await run())!.data as { wait: { foes: { hp: number }[] } }).wait.foes[0]!.hp).toBeGreaterThan(0);
  },
  R44: async () => {
    await press();
    const k = key();
    const [a, b] = [await act("co", P.one, SHOT, { round: 1, k }), await act("co", P.one, SHOT, { round: 1, k })];
    expect([a.ok, b.ok]).toEqual([true, true]);
    await Promise.all([act("co", P.one, SHOT, { round: 1 }), act("co", P.one, SHOT, { round: 1 })]);
    expect(await count(P.one, G.ammo), "낼 때는 안 줄어요").toBe(3);
    await act("co2", P.two, { t: "flee" });
    expect(await count(P.one, G.ammo), "결과가 날 때 한 발").toBe(2);
    expect(await count(P.one, G.shell)).toBe(2);
  },
  R45: async () => {
    await press();
    await sql`delete from app.notifications`;
    await act("co", P.one, HIT);
    const now = new Date();
    expect((await sql`select warn_at from app.w_runs`)[0]!.warn_at, "시작하면 2분 전이 적혀요").toBeInstanceOf(Date);
    expect(await sql.begin((tx) => dueWorlds(tx as unknown as Tx, now))).toEqual([]);
    await sql`update app.w_runs set warn_at = now() - interval '1 second'`;
    expect(await sql.begin((tx) => dueWorlds(tx as unknown as Tx, now))).toEqual([W.guest]);
    // 두 곳에서 같이 — 한 번만 · 안 낸 두울의 주인에게만
    const got = await Promise.all([1, 2].map(() => sql.begin((tx) => noteDue(tx as unknown as Tx, [W.guest], now, null))));
    expect(got.flat()).toEqual([PERSON_ID.co2]);
    expect((await sql`select to_id, kind from app.notifications`).map((n) => [n.to_id, n.kind])).toEqual([[PERSON_ID.co2, "w_battle"]]);
    expect(JSON.stringify(await sql`select * from app.notifications`)).not.toMatch(/멧돼지|두울/);
    expect(await sql.begin((tx) => dueWorlds(tx as unknown as Tx, now))).toEqual([]);
    // 끈 사람 · 그 방을 보고 있는 사람은 0
    for (const o of [{ kinds: { w_battle: false } }, { kinds: {}, here: true }] as { kinds: object; here?: boolean }[]) {
      await sql`delete from app.notifications`;
      await sql`insert into app.w_prefs (world_id, member_id, since, kinds, here_room, here_at) values (${W.guest}, ${PERSON_ID.co2!}, now(), ${sql.json(o.kinds as never)}, ${o.here ? R.open : null}, ${o.here ? now : null})
        on conflict (world_id, member_id) do update set kinds = excluded.kinds, here_room = excluded.here_room, here_at = excluded.here_at`;
      await sql`update app.w_runs set warn_at = now() - interval '1 second'`;
      expect(await sql.begin((tx) => noteDue(tx as unknown as Tx, [W.guest], now, null)), JSON.stringify(o)).toEqual([]);
      expect((await sql`select 1 from app.notifications`).length).toBe(0);
    }
  },
  Y149: async () => {
    for (const row of ["g-ammo", "g-shell"]) await no(() => call("co", "w_item_use", R.open, P.one, row, null, key()), stop("item_kind"), row);
    await no(() => call("co", "w_item_equip", R.open, P.one, "g-ammo", null, key()), stop("item_kind"), "탄환 장착");
    await good("co", "w_item_unequip", R.open, P.one, "g-gun", key());
    const row = (await sql`select id from app.w_inventory where item_id = ${G.gun}`)[0]!.id as string;
    await no(() => call("co", "w_item_use", R.open, P.one, row, null, key()), stop("item_kind"), "총 쓰기");
    // 가방 창에는 맞는 탄환 · 지금 수 · 피해가 떠요 / 총기 칸은 규칙 끝에
    const bag = await good<CharBag>("co", "w_bag", P.one);
    expect(bag.bag.find((b) => b.item === G.gun)).toMatchObject({ m: "gun", gun: { ammo: ["권총 탄환"], have: 3, hit: { n: 1, m: 4, add: 2 } } });
    expect(bag.bag.find((b) => b.item === G.ammo)).toMatchObject({ m: "ammo", ammo: { guns: ["권총"], dmg: { n: 1, m: 20, add: 10 } } });
    await good("co", "w_item_equip", R.open, P.one, row, null, key());
    expect((await good<PlayView>("co", "w_play", W.guest)).rules.eq.at(-1)).toMatchObject({ id: "gun", n: "총기", c: 1 });
  },
  Y150: async () => {
    await press();
    const gun = (ammo: string | null) => act("co", P.one, { t: "gun", foe: null, ammo });
    for (const x of [G.shell, "no-such", I.band, null]) await no(() => gun(x), stop("bad_pick"), String(x));
    await no(() => act("co2", P.two, SHOT), stop("bad_pick"), "총을 안 낌");
    // 교환에 건 탄환은 빼고 세요 — 다 걸었으면 타격만
    await sql`insert into app.w_messages (id, room_id, seq, kind, speaker_name, body, scope) values ('m-tr', ${R.open}, 900, 'trade', '', '교환', 'chars')`;
    await sql`insert into app.w_trades (id, world_id, room_id, message_id, from_char, to_char, row_id, n) values ('tr-1', ${W.guest}, ${R.open}, 'm-tr', ${P.one}, ${P.two}, 'g-ammo', 3)`;
    await no(() => gun(G.ammo), stop("bad_pick"), "교환에 건 탄환");
    expect((await gun(null)).ok, "탄환이 없으면 타격").toBe(true);
    await act("co2", P.two, { t: "flee" });
    expect(await count(P.one, G.ammo)).toBe(3);
    expect((await card()).prev.map((l) => l.t).join("\n")).toContain("권총 타격");
  },
  Y151: async () => {
    // 두울은 다른 방에만 있다가 전투가 시작된 뒤에 들어와요(전투에 없는 사람)
    await sql`delete from app.w_room_chars where room_id = ${R.open} and character_id = ${P.two}`;
    await press();
    await sql`insert into app.w_room_chars (room_id, character_id) values (${R.open}, ${P.two})`;
    await no(() => act("co2", P.two, HIT), stop("not_yours"), "전투에 없는 사람");
    await no(() => act("co2", P.one, HIT), FORBID, "남의 캐릭터");
    await no(() => act("world_only", P.dead, HIT), stop("char_dead"), "사망");
    await no(() => act("member1", null, HIT), stop("not_yours"), "GM 모드");
    for (const who of ["guest", "owner", "member1"] as const) await no(() => act(who, P.one, HIT), NO, who);
    // 도주한 사람
    await sql`delete from app.w_runs`;
    await press();
    await act("co", P.one, { t: "flee" });
    await act("co2", P.two, HIT);
    expect((await card()).party.map((p) => p.st)).toEqual(["fled", "think"]);
    await no(() => act("co", P.one, HIT), stop("not_yours"), "도주한 사람");
    // 풀려서 다른 방에서 움직일 수 있어요
    expect((await run())!.bound).toEqual([P.two]);
  },
  Y152: async () => {
    await press();
    await no(() => act("co", P.one, HIT, { round: 2 }), stop("late"), "다른 라운드");
    await no(() => act("co", P.one, { t: "hit", foe: "f9" }), stop("bad_pick"), "없는 적");
    await no(() => act("co", P.one, { t: "heal", k: "hp", to: P.dead, lv: 0 }), stop("bad_pick"), "사망한 사람 회복");
    await no(() => act("co", P.one, { t: "heal", k: "hp", to: P.two, lv: 7 }), stop("bad_pick"), "없는 단계");
    await no(() => act("co", P.one, { t: "heal", k: "men", to: P.two, lv: 0 }), stop("bad_pick"), "꺼진 상태");
    await no(() => act("co2", P.two, { t: "item", row: B.band, to: null }), stop("item_gone"), "남의 가방 줄");
    await list("it-map", "item", "지도 조각", { cat: "c1", rar: "r1", d: "", say: "", eff: [eff("flag_on", 0, { parts: [], pick: "no" })], when: "any", stack: 5 });
    await addBag(sql, "g-map", P.one, "it-map", { ord: 20 });
    await no(() => act("co", P.one, { t: "item", row: "g-map", to: null }), NO, "플래그를 켜는 물건");
    for (const bad of [{ t: "nope" }, { t: "heal", k: "money", to: P.one, lv: 0 }, { t: "gun", ammo: 5 }, null]) await no(() => act("co", P.one, bad as object), expect.objectContaining({ ok: false, error: "invalid" }), JSON.stringify(bad));
    // 화면이 덧붙인 값은 무시
    await act("co", P.one, { ...SHOT, dmg: 9999, n: 50, left: 99 } as object);
    await act("co2", P.two, { t: "flee" });
    const c = await card();
    expect([c.foes[0]!.hp, await count(P.one, G.ammo)]).toEqual([10, 2]);
    // 쓰러진 적(둘째 적은 살아 있음)
    await sql`update app.w_runs set data = jsonb_set(data, '{wait,foes}', (data #> '{wait,foes}') || jsonb_build_array(jsonb_set(jsonb_set(data #> '{wait,foes,0}', '{id}', '"f2"'), '{hp}', '0')))`;
    await no(() => act("co", P.one, { t: "hit", foe: "f2" }), stop("bad_pick"), "쓰러진 적");
  },
  Y153: async () => {
    await press();
    await act("co", P.one, SHOT);
    const mine = (await view("co")).battle!;
    expect(mine.mine).toMatchObject([{ id: P.one, act: SHOT, gun: { n: "권총", ammo: [{ id: G.ammo, c: 3 }] } }]);
    expect(mine.mine[0]!.items!.map((x) => x.n)).toEqual(["붕대"]);
    for (const who of peopleOf(line("Y153"))) {
      const v = await call(who, "w_entries", R.open);
      expect(JSON.stringify(v), who).not.toMatch(/it-ammo|권총|붕대/);
      expect((await call(who, "w_bag", P.one)).ok && who !== "member1", who).toBe(false);
    }
    expect((await view("co2")).battle!.mine.map((m) => m.id)).toEqual([P.two]);
    await expect(sql.begin(async (tx) => { await tx`set local role app_reader`; return tx`select data from app.w_runs`; })).rejects.toThrow(/permission denied/);
  },
  Y154: async () => {
    await press();
    const pause = (who: Person, on: boolean, char: string | null = null) => call(who, "w_answer", R.open, BLOCK, { t: "pause", on }, char, key());
    for (const who of peopleOf(line("Y154"))) await no(() => pause(who, true), NO, who);
    await no(() => pause("co", true, P.one), stop("not_yours"), "내 캐릭터로");
    const left0 = Number(((await run())!.data as { wait: { ends: number } }).wait.ends) - Date.now();
    expect((await pause("member2", true)).ok, "공동 GM").toBe(true);
    await no(() => pause("member1", true), stop("late"), "이미 멈춤");
    await no(() => act("co", P.one, HIT), stop("battle_paused"), "멈춘 동안");
    const c = await card();
    expect([c.st, c.ends, Math.abs(c.left! - left0) < 5000]).toEqual(["pause", null, true]);
    expect((await run())!.warn_at).toBeNull();
    // 멈춘 동안은 시간이 안 가요
    await sql`update app.w_runs set updated_at = now() - interval '2 hours'`;
    expect((await call("co", "w_tick", R.open, key())).ok).toBe(true);
    expect((await card()).st).toBe("pause");
    expect((await pause("member1", false)).ok).toBe(true);
    expect([(await card()).st, (await texts()).filter((t) => t.startsWith("[전투 ")).length]).toEqual(["wait", 2]);
  },
  Y155: async () => {
    await setSys({ pet: true });
    await press();
    await no(() => call("co", "w_item_use", R.open, P.one, B.band, null, key()), stop("in_battle"), "쓰기");
    await no(() => call("co", "w_item_unequip", R.open, P.one, "g-gun", key()), stop("in_battle"), "해제");
    await no(() => call("co", "w_heal", R.open, P.one, "hp", P.one, 0, key()), stop("in_battle"), "회복 창");
    await no(() => call("co", "w_skill_use", R.open, P.one, "no", null, key()), stop("in_battle"), "스킬");
    expect((await call("co", "w_item_drop", R.open, P.one, "g-shell", 1, key())).ok, "버리기는 돼요").toBe(true);
    // 도주한 사람이 싸우는 사람에게
    await act("co", P.one, { t: "flee" });
    await act("co2", P.two, HIT);
    await setHp(P.two, 40);
    await no(() => call("co", "w_heal", R.open, P.one, "hp", P.two, 0, key()), stop("in_battle"), "싸우는 사람에게");
    await addBag(sql, "g-kit", P.one, I.kit, { ord: 30 });
    await no(() => call("co", "w_item_use", R.open, P.one, "g-kit", P.two, key()), stop("in_battle"), "싸우는 사람에게 물건");
    await setHp(P.one, 40);
    await no(() => call("co2", "w_heal", R.open, P.two, "hp", P.one, 0, key()), stop("in_battle"), "싸우는 사람이 회복 창으로 도주한 사람을");
    expect((await call("co", "w_heal", R.open, P.one, "hp", P.one, 0, key())).ok, "도주한 자기에게는 돼요").toBe(true);
  },
  Y156: async () => {
    await setHp(P.one, 40);
    await setHp(P.two, 40);
    const go = (who: Person, o: { char?: string; to?: string; k?: string; lv?: number; room?: string } = {}) => call(who, "w_heal", o.room ?? R.open, o.char ?? P.one, o.k ?? "hp", o.to ?? P.two, o.lv ?? 0, key());
    for (const who of ["co2", "guest", "member1", "owner"] as const) await no(() => go(who), FORBID, who);
    await no(() => go("world_only", { char: P.dead }), stop("char_dead"), "사망");
    await no(() => go("co", { room: R.gm }), stop("not_in_room"), "방에 없음");
    for (const to of [P.dead, P.shut, "no-such"]) await no(() => go("co", { to }), stop("target_gone"), to);
    await addRoom(sql, "r-b2", "옆방", { made_by: PERSON_ID.co!, chars: [P.one] });
    await no(() => go("co", { room: "r-b2" }), stop("target_gone"), "다른 방 사람");
    await no(() => go("co", { lv: 3 }), stop("bad_pick"), "없는 단계");
    await no(() => go("co", { lv: 9 }), NO, "범위 밖 단계");
    await no(() => go("co", { k: "men" }), stop("heal_off"), "꺼진 상태");
    await setHp(P.two, 100);
    await no(() => go("co"), stop("no_change"), "이미 가득");
    await setHp(P.two, 40);
    await sql`insert into app.w_runs (id, world_id, room_id, entry_id, presser, bound, data) values ('run-x', ${W.guest}, 'r-b2', 'e-x', ${P.one}, ${[P.one]}, ${sql.json({ snap: [] })})`;
    await no(() => go("co"), stop("char_busy"), "다른 방에 묶임");
    await sql`delete from app.w_runs`;
    // 됨: 지능 + 1D4(가장 큰 수) — 값은 서버가
    const s4 = Number((await sql`select stats ->> 's4' as v from app.w_characters where id = ${P.one}`)[0]!.v);
    await good("co", "w_heal", R.open, P.one, "hp", P.two, 0, key());
    const plus = Number(((await sql`select traits ->> 't1' as v from app.w_characters where id = ${P.one}`)[0]!.v as string | null) ?? 0);
    expect(await hp(P.two)).toBe(40 + s4 + 4 + plus);
    expect((await texts("guest")).at(-1)).toMatch(/^\[회복\] 하나 → 두울 · 체력 1단계 — 지능/);
    await setRules({ heal: { ...HEAL_SET_0, hp: { ...HEAL_SET_0.hp, who: "off" } } });
    await no(() => go("co"), stop("heal_off"), "못 함");
    await setRules({ heal: HEAL_SET_0 });
    await setSys({ heal: false });
    await no(() => go("co"), stop("heal_off"), "꺼진 시스템");
    expect((await good<PlayView>("co", "w_play", W.guest)).heals).toEqual([]);
  },
  Y157: async () => {
    const save = (who: Person, k: string, to: unknown, from: unknown) => call(who, "w_save", W.guest, { [k]: { from, to } }, key());
    const c = { ...COMBAT_SET_0, turn: 5, crHow: "both", crPct: 20 };
    for (const who of peopleOf(line("Y157"))) await no(() => save(who, "combatSet", c, COMBAT_SET_0), NO, who);
    await sql`insert into app.w_places (id, world_id, name, kind, data) values ('pl-far', ${W.closed}, '남의 곳', 'normal', '{}'), ('pl-home', ${W.guest}, '쉼터', 'camp', '{}')`;
    for (const [why, v] of [["남의 세계 장소", { wipe: "faint", wipeTo: "pl-far" }], ["장소 없이 깨어남", { wipe: "faint", wipeTo: "" }], ["없는 스탯", { atk: "s-none" }], ["없는 도주 스탯", { flee: "s-none" }], ["주사위만은 블록에서만", { flee: "_dice" }], ["범위 밖 시간", { turn: 61 }], ["범위 밖 확률", { crPct: 51 }], ["모르는 값", { miss: "run" }], ["모르는 칸", { boss: true }]] as const)
      await no(() => save("member1", "combatSet", { ...c, ...v }, COMBAT_SET_0), NO, why);
    for (const [why, v] of [["모르는 주사위", { dice: ["9D99"] }], ["단계 여섯", { dice: Array(6).fill("1D4") }], ["없는 스탯", { stat: "zz" }]] as const)
      await no(() => save("member1", "healSet", { ...HEAL_SET_0, hp: { ...HEAL_SET_0.hp, ...v } }, HEAL_SET_0), NO, why);
    expect(await save("member1", "combatSet", { ...c, wipe: "faint", wipeTo: "pl-home" }, COMBAT_SET_0)).toMatchObject({ ok: true, data: { saved: true } });
    expect(await save("member2", "healSet", { ...HEAL_SET_0, pol: { ...HEAL_SET_0.pol, where: "out" } }, HEAL_SET_0)).toMatchObject({ ok: true, data: { saved: true } });
    expect((await rules()).combat).toEqual({ ...c, wipe: "faint", wipeTo: "pl-home" });
  },
  Y158: async () => {
    // 썩은 만두로 사망 — 전투 밖에서도 그 자리에서
    await list("it-bad", "item", "썩은 만두", { cat: "c1", rar: "r1", d: "", say: "", eff: [eff("hp", -90)], when: "any", stack: 5 });
    await addBag(sql, "g-bad", P.one, "it-bad", { n: 2, ord: 20 });
    await setHp(P.one, 60);
    await good("co", "w_trade_offer", R.open, P.one, B.band, P.two, 1, "아무거나", key());
    expect((await sql`select 1 from app.w_trades`).length).toBe(1);
    await good("co", "w_item_use", R.open, P.one, "g-bad", null, key());
    expect([await body(P.one), await hp(P.one), (await sql`select 1 from app.w_trades`).length]).toEqual(["dead", 0, 0]);
    expect((await texts("guest")).at(-1)).toBe("[사망] 하나 — 이 방의 글은 계속 열람 가능.");
    await no(() => press(), stop("char_dead"), "진입");
    await no(() => call("co", "w_item_use", R.open, P.one, "g-bad", null, key()), stop("char_dead"), "물건");
    await no(() => call("co", "w_heal", R.open, P.one, "hp", P.two, 0, key()), stop("char_dead"), "회복");
    await no(() => call("co", "w_msg_send", R.open, { t: "char", id: P.one }, "안녕", {}, key()), NO, "말하기");
    expect((await msgs("co")).length, "읽기는 돼요").toBeGreaterThan(0);
    expect((await sql`select 1 from app.w_room_chars where room_id = ${R.open} and character_id = ${P.one}`).length, "방에 남아요").toBe(1);
  },
  "Y11-bat": async () => {
    await setSys({ pet: true });
    await list("pt-dog", "pet", "강아지", { hp: 20, role: "buff", buff: [], hunger: { when: "none" }, feeds: [] });
    await sql`insert into app.w_pets (id, world_id, character_id, pet_id, name, hp, grow, got_at, hung_at, hung_day) values ('pp-1', ${W.guest}, ${P.one}, 'pt-dog', '콩', 20, 0, now(), now(), 0)`;
    await press();
    await no(() => call("co", "w_pet_free", R.open, P.one, key()), stop("in_battle"), "전투 중 놓아주기");
  },
};

describe("정답지 — 세계형 W8-①", () => {
  const mine = SHEET.filter((l) => l.since === "W8-1");
  it("줄마다 해 보는 일이 있어요", () => expect(mine.map((l) => l.id).sort()).toEqual(Object.keys(PROBES).sort()));
  for (const l of mine) it(`${l.id}: ${l.say}`, () => PROBES[l.id]!());
});

describe("전투 — 진짜 문으로", () => {
  it("시작 → 쏘기 · 공격 → 이김: 지문 · 탄환 · 피해 · 갈래 · 다음 글 · 알림", async () => {
    await press();
    expect((await texts()).slice(-3)).toEqual(["풀숲이 흔들려요", "콧김을 뿜어요", "[전투] 라운드 1 — 멧돼지"]);
    // 시작 알림은 싸우는 캐릭터의 주인에게(누른 나는 빼고)
    expect((await sql`select to_id from app.notifications where kind = 'w_battle'`).map((n) => n.to_id)).toEqual([PERSON_ID.co2]);
    await act("co", P.one, { t: "gun", foe: "f1", ammo: G.ammo });
    await act("co2", P.two, { t: "hit", foe: "f1" });
    const c = await card();
    expect([c.st, c.end, c.foes[0]!.hp, c.round]).toEqual(["over", "win", 0, 1]);
    expect(c.res.map((l) => l.t)).toEqual([expect.stringMatching(/^하나 → 멧돼지 · 권총 사격 — 10 \+ 1D20 \(20\) · 피해 30 · 체력 10 \/ 40 · 권총 탄환 2발 남음$/), expect.stringMatching(/^두울 → 멧돼지 — .*크리티컬!$/), "멧돼지 — 쓰러져요"]);
    expect((await texts()).slice(-2)).toEqual(["이김", "다음 글"]);
    expect([await run(), await hp(P.one), await hp(P.two)]).toEqual([undefined, 100, 100]);
  });
  it("대성공 · 대실패를 켠 세계의 쏘기: 최대 피해 · 빗나감(탄환은 줄어요) / 끈 세계는 늘 탄환 피해", async () => {
    await setFight([{ n: E.hard, c: "1" }]);
    await sql`update app.w_list_items set data = data || '{"atk": [{"sign": 1, "kind": "num", "v": 1}], "atkN": 1}' where id = ${E.hard}`;
    await sql`delete from app.w_room_chars where room_id = ${R.open} and character_id = ${P.two}`;
    await setRules({ critOn: true, critHi: 10, fumLo: 2 });
    await press();
    const shoot = async (aim: number) => { _setRollForTests((n, m) => (m === 10 ? aim : n)); await act("co", P.one, SHOT); return (await card()).prev.find((l) => l.t.includes("사격"))!.t; };
    expect(await shoot(10)).toContain("급소 명중! 최대 피해 · 피해 30");
    expect(await shoot(2)).toContain("빗나감 · 권총 탄환 1발 남음");
    expect(await shoot(5)).toContain("10 + 1D20 (1) · 피해 11");
    expect(await count(P.one, G.ammo)).toBe(0);
    _setRollForTests((n, m) => n * m);
    await act("co", P.one, { t: "gun", foe: null, ammo: null });
    expect((await card()).prev[0]!.t).toBe("하나 → 곰 · 권총 타격 — 2 + 1D4 (4) = 피해 6 · 체력 453 / 500");
  });
  it("시간 끝: 안 낸 사람은 공격 안 함 / 그대로 받음", async () => {
    for (const [miss, want] of [["skip", "미제출, 공격 포기"], ["hit", "미제출, 방어 포기"]] as const) {
      await setCombat({ miss });
      await sql`delete from app.w_runs`;
      await press();
      await act("co", P.one, HIT);
      await sql`update app.w_runs set data = jsonb_set(data, '{wait,ends}', to_jsonb(${Date.now() - 1}::bigint))`;
      expect(await call("guest", "w_tick", R.open, key())).toEqual(NO);
      await good("co", "w_tick", R.open, key());
      const c = await card();
      expect([c.round, c.prev.some((l) => l.t.startsWith("두울 — 시간 내 ") && l.t.includes(want))]).toEqual([2, true]);
    }
  });
  it("모두 사망: 지면 갈래 · 되살아나지 않아요 / 지면이 비고 '정한 장소에서 깨어남'이면 방째 그곳에서", async () => {
    await setFight([{ n: E.hard, c: "1" }]);
    await press();
    await act("co", P.one, HIT);
    await act("co2", P.two, HIT);
    expect([await body(P.one), await body(P.two), (await card()).end]).toEqual(["dead", "dead", "lose"]);
    expect(await texts()).toContain("짐");
    expect((await sql`select 1 from app.w_runs`).length, "방이 안 잠겨요").toBe(0);
    // 되살려 두고 — 규칙대로 깨어나기
    await sql`update app.w_characters set body = 'ok' where id in (${P.one}, ${P.two})`;
    for (const c of [P.one, P.two]) await setHp(c, 100);
    await sql`insert into app.w_places (id, world_id, name, kind, data) values ('pl-home', ${W.guest}, '쉼터', 'camp', '{"text": "따뜻해요."}')`;
    await setCombat({ wipe: "faint", wipeTo: "pl-home", wipeHp: 15 });
    await setFight([{ n: E.hard, c: "1" }], {}, [{ k: "win", ch: [] }]);
    await press();
    await act("co", P.one, HIT);
    await act("co2", P.two, HIT);
    expect([await body(P.one), await body(P.two), await hp(P.one), await hp(P.two), (await sql`select place_id from app.w_rooms where id = ${R.open}`)[0]!.place_id]).toEqual(["ok", "ok", 15, 15, "pl-home"]);
    expect((await texts()).filter((t) => t.includes("의식 회복"))).toEqual(["하나 · 두울 — 쉼터에서 의식 회복 (체력 15)"]);
  });
  it("도주: 성공한 사람만 · 남은 사람이 모두 사망해도 도주 성공자가 있으면 '도주하면'", async () => {
    await setFight([{ n: E.hard, c: "1" }]);
    await press();
    await act("co", P.one, { t: "flee" });
    await act("co2", P.two, HIT);
    expect([(await card()).end, await body(P.one), await body(P.two)]).toEqual(["flee", "ok", "dead"]);
    expect(await texts()).toContain("튐");
  });
  it("회복 횟수를 정한 세계 — 전투의 회복 행동도 한 번을 쓰고 · 다 쓰면 거절(Y215)", async () => {
    await setRules({ acts: { ...((await rules()).acts as object), heal: 1 } });
    await setHp(P.one, 20);
    await press();
    await act("co2", P.two, { t: "heal", k: "hp", to: P.one, lv: 0 });
    await act("co", P.one, HIT);
    expect((await sql`select acts from app.w_char_state where character_id = ${P.two}`)[0]!.acts).toEqual({ heal: 1 });
    await no(() => act("co2", P.two, { t: "heal", k: "hp", to: P.one, lv: 0 }), stop("heal_none"), "다 씀");
  });
  it("전투 중 회복 · 아이템 — 같은 셈 · 물건은 하나 줄어요 / 아이템을 끈 세계는 막힘", async () => {
    await setHp(P.one, 50);
    await setHp(P.two, 50);
    await press();
    await act("co", P.one, { t: "item", row: B.band, to: null });
    await act("co2", P.two, { t: "heal", k: "hp", to: P.one, lv: 0 });
    const c = await card();
    expect(c.prev.map((l) => l.t)).toEqual(expect.arrayContaining([expect.stringMatching(/^하나 — 붕대 사용 · 체력 \+10/), expect.stringMatching(/^\[회복\] 두울 → 하나 · 체력 1단계/)]));
    expect(await count(P.one, I.band)).toBe(9);
    await setCombat({ item: false });
    await no(() => act("co", P.one, { t: "item", row: B.band, to: null }), stop("bad_pick"), "아이템을 끈 세계");
    expect((await view("co")).battle!.mine[0]!.items).toBeNull();
  });
  it("방에서 빠지면 남은 사람으로 바로 결과 · 모두 빠지면 결과 없이 끝 / 강제로 끝내기", async () => {
    await press();
    await act("co", P.one, HIT);
    await good("member1", "w_room_chars", R.open, { remove: [P.two] }, key());
    const c = await card("member1");
    expect([c.round, c.party.map((p) => p.st)]).toEqual([2, ["think", "gone"]]);
    await good("member1", "w_run_end", R.open, key());
    expect([(await card()).st, await run()]).toEqual(["void", undefined]);
  });
  it("판정이 끝나기 전 새 방에서 온 옛 화면 · 진행 중 표시 · 전투 중에는 다른 진입과 이동이 막혀요", async () => {
    await press();
    expect((await view("member1")).run).toMatchObject({ wait: "battle" });
    expect(await press("co2", P.two)).toEqual(stop("room_busy"));
    expect((await view("co")).busy).not.toBeNull();
  });
  it("0044는 여러 번 돌려도 같아요 · 새 칸은 서버만", async () => {
    const file = readFileSync(join(MIGRATIONS, "0044_w_battle.sql"), "utf8");
    for (let i = 0; i < 2; i++) await sql.unsafe(file);
    expect((await sql`select 1 from information_schema.columns where table_schema = 'app' and table_name = 'w_runs' and column_name = 'warn_at'`).length).toBe(1);
  });
});
