import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { BattleAct, BattleCard } from "@/lib/world/battleCard";
import { LAB_CATS } from "@/lib/world/labBattle";
import { LISTS_0 } from "@/lib/world/items";
import { tickWorld } from "@/lib/world/server/lively";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { BondView, CharBag, EntryView, MsgPage, PlayView, WorldDetail } from "@/lib/world/types";
import type { Tx } from "@/lib/server/db";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { B, I, addBag, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import type { TransactionSql } from "postgres";
import { takeSnapshot } from "../../db/snapshot.mjs";
import { applyBackup } from "@/lib/server/backup/apply";
import { pickBackup, tableCols } from "@/lib/server/backup/read";
import { GUEST } from "@/lib/server/door";
import { connect, rolledBack } from "./helpers";
import { fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W8-①-나 "부활 · 상태이상 · 전투 스킬 · 싸우는 펫"(D11-W8-1b).
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2) · 세엣(사망 — world_only). 주사위는 늘 가장 큰 수예요(시험마다 바꿔 끼워요).
 * 상태이상 = 출혈(턴마다 −3 · 세 겹까지 · 붕대로 풀림) · 중독(실제 30분마다 −10 · 2시간) · 골절(풀 때까지 첫 주스탯 −2). 숫자의 셈은 tests/unit/world-ail.test.ts
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const FORBID = { ok: false, error: "forbidden" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const NO = expect.objectContaining({ ok: false });
let seq = 0;
const key = () => `t-ail${String(++seq).padStart(16, "0")}`;
const FX = (k: string, v: number | null, o: object = {}) => ({ k, pick: "", tg: "me", parts: v === null ? [] : [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const ITEM = { cat: "c1", rar: "r1", d: "", say: "", when: "any", stack: 10 };
const A = { bleed: "ai-bleed", poison: "ai-poison", bone: "ai-bone" } as const;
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
/** 걸기 — 진입 하나의 [효과] 블록으로(누른 사람에게) */
const infect = async (id: string, who: Person = "co", char: string = P.one, room: string = R.open) => {
  await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values (${`e-${id}`}, ${W.guest}, null, ${id}, 'act', 5, ${sql.json({ blocks: [{ id: "fx1", t: "effect", v: { list: [FX("ail_add", null, { pick: id })], who: "presser" } }] } as never)}) on conflict (id) do nothing`;
  return good(who, "w_press", room, `e-${id}`, char, 1, key());
};
const ails = async (char: string = P.one) => (await sql`select ail_id, n, left_n from app.w_char_ails where character_id = ${char} order by ord`).map((r) => [r.ail_id, r.n, r.left_n]);
const kill = async (char: string = P.one) => { await setHp(char, 0); await sql`update app.w_characters set body = 'dead' where id = ${char}`; };
const back = (who: Person, char: string = P.one, how: "gm" | "self" = "self", room: string = R.open, k = key()) => call(who, "w_revive", room, char, how, k);
const skillOf = async (char: string, id: string, eff: object[], o: object = {}) => sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data, owner_char) values (${id}, ${W.guest}, 'skill', ${id}, ${id}, ${sql.json({ eff, cnt: "inf", cost: "none", stack: 1, use: "any", ...o } as never)}, ${char})`;
const cast = (id: string, to: string[] = [], foes: string[] = []): BattleAct => ({ t: "skill", id, to, foes });
const petOf = async (char: string, o: { hp?: number; grow?: number } = {}) => {
  await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values ('pt-wolf', ${W.guest}, 'pet', '늑대', '늑대', ${sql.json({ hp: 30, role: "atk", atk: [{ sign: 1, kind: "num", v: 4 }], buff: [], hunger: { when: "none" }, feeds: [{ item: I.band, grow: 1, hp: 1 }], stages: [{ n: "새끼", a: 0 }, { n: "어른", a: 20 }], withN: 5 } as never)}) on conflict do nothing`;
  await sql`insert into app.w_pets (id, world_id, character_id, pet_id, name, hp, grow, got_at, hung_at, hung_day) values (${`pp-${char}`}, ${W.guest}, ${char}, 'pt-wolf', '콩', ${o.hp ?? 30}, ${o.grow ?? 0}, now(), now(), 0)`;
};
/** 바뀐 것이 없나 */
async function no(r: () => Promise<unknown>, want: unknown, why: string): Promise<void> {
  const shot = async () => JSON.stringify([
    await sql`select * from app.w_inventory order by id`, await sql`select character_id, hp, pol, men, money from app.w_char_state order by 1`, await sql`select id, body from app.w_characters order by 1`, await sql`select room_id, data from app.w_runs order by 1`,
    await sql`select id, body, card from app.w_messages order by 1`, await sql`select * from app.w_pets order by id`, await sql`select * from app.w_char_ails order by 2, 3`, await sql`select k, n from app.w_counters order by 1`, await sql`select rules from app.w_world_private order by world_id`,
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
  const fx = (k: string, v: number | null, o: object = {}) => FX(k, v, o);
  await list(A.bleed, "ailment", "출혈", { mark: "혈", dur: "turn", durN: 3, stack: "up", stackN: 3, tick: "turn", eff: [fx("hp", -3)], cureI: [{ i: I.band }], cureA: "상처를 누른다" });
  await list(A.poison, "ailment", "중독", { mark: "독", dur: "hour", durN: 2, stack: "time", tick: "min", tickN: 30, eff: [fx("hp", -10)], cureI: [], cureA: "" });
  await list(A.bone, "ailment", "골절", { mark: "골", dur: "cure", stack: "no", tick: "turn", eff: [fx("stat", -2, { pick: "s1", dur: "always" })], cureI: [], cureA: "" });
  await list("it-shot", "item", "부활약", { ...ITEM, eff: [fx("revive", null, { tg: "pick" })] });
  await list("it-tonic", "item", "보통약", { ...ITEM, eff: [fx("hp", 10, { tg: "pick" })] });
  await list("it-bomb", "item", "비밀 폭탄", { ...ITEM, when: "bat", eff: [fx("aoe", 8, { tg: "foes" })] });
  await setSys({ ailment: true, pet: true, bond: true });
  await setRules({ revive: "self", reviveV: 50, skill: true });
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
  "Y10-a": async () => {
    await addBag(sql, "g-shot", P.one, "it-shot", { n: 2, ord: 20 });
    await addBag(sql, "g-tonic", P.one, "it-tonic", { n: 2, ord: 21 });
    const take = (row: string, to: string | null) => call("co", "w_item_use", R.open, P.one, row, to, key());
    // 가방의 겉 — 부활약만 "사망한 사람을 골라요"
    expect((await good<CharBag>("co", "w_bag", P.one)).bag.filter((x) => x.back).map((x) => [x.id, x.aim])).toEqual([["g-shot", true]]);
    await no(() => take("g-tonic", P.dead), stop("target_gone"), "보통 아이템을 사망한 사람에게");
    await no(() => take("g-shot", P.two), stop("target_gone"), "부활약을 산 사람에게");
    await no(() => take("g-shot", P.one), stop("target_gone"), "부활약을 나에게");
    // 다른 방의 사망한 캐릭터
    await sql`delete from app.w_room_chars where room_id = ${R.open} and character_id = ${P.dead}`;
    await no(() => take("g-shot", P.dead), stop("target_gone"), "다른 방");
    await sql`insert into app.w_room_chars (room_id, character_id) values (${R.open}, ${P.dead})`;
    await setRules({ revive: "off" });
    await no(() => take("g-shot", P.dead), NO, "부활을 끈 세계");
    await setRules({ revive: "gm" });
    expect((await take("g-shot", P.dead)).ok, "GM만인 세계에서도 아이템은 돼요").toBe(true);
    expect([await body(P.dead), await hp(P.dead), await count(P.one, "it-shot")]).toEqual(["ok", 50, 1]);
    expect((await texts("guest")).at(-1)).toContain("세엣 부활 (체력 50)");
  },
  Y159: async () => {
    await no(() => back("co"), stop("late"), "살아 있는 캐릭터");
    await kill();
    for (const who of ["co2", "guest", "world_only"] as const) await no(() => back(who), FORBID, who);
    await sql`update app.w_rooms set done_at = now() where id = ${R.open}`;
    await no(() => back("co"), stop("room_done"), "완료한 방");
    await sql`update app.w_rooms set done_at = null where id = ${R.open}`;
    await no(() => back("co", P.one, "self", R.gm), NO, "든 방이 아님");
    for (const mode of ["gm", "off"]) { await setRules({ revive: mode }); await no(() => back("co"), stop("revive_off"), mode); }
    await setRules({ revive: "self" });
    // 두울이 그 방에서 싸우는 중
    await press("co2", P.two);
    await no(() => back("co"), stop("revive_busy"), "전투 중");
    await sql`delete from app.w_runs`;
    await good("co", "w_revive", R.open, P.one, "self", key());
    expect([await body(P.one), await hp(P.one), (await texts("guest")).at(-1)]).toEqual(["ok", 50, "하나 — 부활 (체력 50)"]);
    expect((await good<PlayView>("guest", "w_play", W.guest)).chars.find((c) => c.id === P.one)!.body).toBe("ok");
  },
  Y160: async () => {
    await kill();
    for (const who of peopleOf(line("Y160"))) await no(() => back(who, P.one, "gm"), FORBID, who);
    await setRules({ revive: "off" });
    await no(() => back("member1", P.one, "gm"), stop("revive_off"), "끈 세계의 GM");
    await setRules({ revive: "gm" });
    expect((await back("member2", P.one, "gm")).ok, "공동 GM").toBe(true);
    expect(await body(P.one)).toBe("ok");
  },
  Y161: async () => {
    await infect(A.bleed);
    await expect(sql.begin(async (tx) => { await tx`set local role app_reader`; return tx`select * from app.w_char_ails`; })).rejects.toThrow(/permission denied/);
    const face = async (who: Person) => (await good<PlayView>(who, "w_play", W.guest)).chars.find((c) => c.id === P.one)!.face.ails;
    for (const who of ["co2", "guest", "member1"] as const) expect(await face(who), who).toMatchObject([{ n: "출혈", mark: "혈", lv: 1, act: "상처를 누른다" }]);
    await sql`update app.w_worlds set spec = 'no' where id = ${W.guest}`;
    for (const who of ["guest", "owner"] as const) expect(JSON.stringify(await call(who, "w_play", W.guest)), who).not.toContain("출혈");
  },
  Y162: async () => {
    await infect(A.bleed);
    for (const who of ["co", ...peopleOf(line("Y162"))] as Person[]) {
      const c = (await good<PlayView>(who, "w_play", W.guest)).chars.find((x) => x.id === P.one)!;
      expect(JSON.stringify(c.face.ails), who).not.toMatch(/붕대|it-band|cureI/);
    }
    expect(JSON.stringify((await sentAll(sql)).map((x) => (x.payload as { c?: { face?: { ails?: unknown } }[] }).c?.map((y) => y.face?.ails)))).not.toMatch(/붕대|cureI/);
    // 내 가방의 답 — 가진 것만
    expect((await good<CharBag>("co", "w_bag", P.one)).cures).toEqual({ [A.bleed]: ["붕대"] });
    await sql`delete from app.w_inventory where item_id = ${I.band}`;
    expect((await good<CharBag>("co", "w_bag", P.one)).cures).toBeUndefined();
  },
  Y163: async () => {
    await skillOf(P.one, "sk-once", [FX("dodge", 50, { unit: "p", dur: "bat" })], { cnt: "bat", cost: "bar", costB: "hp", costN: 5 });
    await skillOf(P.one, "sk-out", [FX("hp", 5)], { use: "out" });
    await skillOf(P.one, "sk-stay", [FX("atk", 1, { dur: "always" })]);
    await skillOf(P.one, "sk-foe", [FX("hp", -5, { tg: "foeN", tgN: 1 })]);
    await skillOf(P.one, "sk-one", [FX("hp", 5, { tg: "pick" })]);
    await skillOf(P.one, "sk-up", [FX("revive", null, { tg: "pick" })], { cnt: "world" });
    await skillOf(P.two, "sk-two", [FX("hp", 5)]);
    await setFight([{ n: E.boar, c: "2" }]);
    await press();
    const go = (a: BattleAct) => act("co", P.one, a);
    for (const id of ["sk-two", "no-such", "sk-out", "sk-stay"]) await no(() => go(cast(id)), stop("skill_no"), id);
    for (const [why, a] of [["다른 전투의 적", cast("sk-foe", [], ["f9"])], ["정한 수를 넘음", cast("sk-foe", [], ["f1", "f2"])], ["사망한 사람", cast("sk-one", [P.dead])], ["다른 방 사람", cast("sk-one", [P.shut])], ["산 사람을 부활", cast("sk-up", [P.two])], ["안 고름", cast("sk-one")]] as const) await no(() => go(a), stop("bad_pick"), why);
    await setHp(P.one, 5);
    await no(() => go(cast("sk-once")), stop("skill_no"), "비용이 모자람");
    await setHp(P.one, 100);
    expect((await go(cast("sk-once"))).ok).toBe(true);
    expect(await hp(P.one), "낼 때는 비용이 안 나가요").toBe(100);
    await act("co2", P.two, HIT);
    expect(await hp(P.one)).toBeLessThan(100);
    await no(() => go(cast("sk-once")), stop("skill_no"), "이미 쓴 전투당 1회");
    // 세계당 1회 — 결과가 날 때 세요
    await go(cast("sk-up", [P.dead]));
    await act("co2", P.two, HIT);
    expect([await body(P.dead), Number((await sql`select n from app.w_counters where k like 'k:sk-up:%'`)[0]!.n)]).toEqual(["ok", 1]);
  },
  Y164: async () => {
    await skillOf(P.one, "sk-all", [FX("aoe", 9, { tg: "foes" }), FX("foe_ail", null, { tg: "foes", pick: A.bleed }), FX("stun", null, { pick: "battle", tg: "foes", dur: "turn", durN: 1 })]);
    await skillOf(P.one, "sk-n", [FX("hp", -7, { tg: "foeN", tgN: 2 })]);
    await addBag(sql, "g-bomb", P.one, "it-bomb", { n: 3, ord: 20 });
    await setFight([{ n: E.boar, c: "2" }]);
    const ours = async () => [await hp(P.one), await hp(P.two), await ails(P.one), await ails(P.two), (await sql`select k from app.w_effects`).map((f) => f.k)];
    await press();
    await act("co", P.one, cast("sk-all"));
    await act("co2", P.two, { t: "flee" });
    // 적은 이번 차례를 쉬어서 우리 편의 체력도 그대로
    expect([(await card()).foes.map((f) => [f.hp, f.ails?.[0]?.n]), await ours()]).toEqual([[[31, "출혈"], [31, "출혈"]], [100, 100, [], [], []]]);
    await act("co", P.one, { t: "item", row: "g-bomb", to: null });
    expect((await card()).foes.map((f) => f.hp)).toEqual([20, 20]);
    expect((await ours()).slice(1)).toEqual([100, [], [], []]);
    // 전투 밖 — 적이 대상인 스킬 · 물건은 못 써요
    await sql`delete from app.w_runs`;
    await no(() => call("co", "w_skill_use", R.open, P.one, "sk-n", null, key()), stop("skill_bat"), "전투 밖 스킬");
    await no(() => call("co", "w_item_use", R.open, P.one, "g-bomb", null, key()), stop("item_bat"), "전투 밖 물건");
  },
  Y165: async () => {
    await skillOf(P.one, "sk-secret", [FX("hp", -5, { tg: "foe1" })], { say: "비밀 대사" });
    await press();
    await act("co", P.one, cast("sk-secret", [], ["f1"]));
    for (const who of peopleOf(line("Y165"))) {
      const seen = JSON.stringify([await call(who, "w_msgs", R.open, null), await call(who, "w_entries", R.open)]);
      expect(seen, who).not.toMatch(/sk-secret|비밀 대사/);
    }
    expect(JSON.stringify(await sentAll(sql))).not.toMatch(/sk-secret/);
    // 시스템 › 스킬 창에서는 까닭과 함께 막혀요
    expect((await good<BondView>("co", "w_bond", P.one, R.open)).skill!.list.map((k) => k.why)).toEqual(["in_battle"]);
    expect((await view("co")).battle!.mine[0]).toMatchObject({ act: { t: "skill", id: "sk-secret", foes: ["f1"] }, skills: [{ id: "sk-secret", why: null, foes: 1, eff: "체력 −5 · 적 1마리" }] });
    await act("co2", P.two, HIT);
    expect((await card("guest")).prev.map((l) => l.t).join("\n")).toContain('하나 — 스킬 "sk-secret" · ');
    // 결과가 나면 스킬 카드(대사 · 설명)가 먼저, 결과가 든 라운드 카드가 뒤에 — 결과 줄에는 대사가 없어요
    const seen = (await msgs("guest")).slice(-2);
    expect(seen.map((l) => l.kind)).toEqual(["skill", "battle"]);
    expect(seen[0]!.flow).toMatchObject({ t: "skill", name: "sk-secret", say: "비밀 대사", fx: [] });
    expect(JSON.stringify(seen[1])).not.toContain("비밀 대사");
  },
  Y166: async () => {
    await petOf(P.one);
    await press();
    await no(() => call("co", "w_pet_free", R.open, P.one, key()), stop("in_battle"), "놓아주기");
    await no(() => call("co", "w_pet_feed", R.open, P.one, I.band, key()), stop("in_battle"), "먹이");
    expect((await card("guest")).party[0]!.pet).toEqual({ n: "콩", hp: 30, max: 30 });
  },
  Y167: async () => {
    await sql`update app.w_worlds set per_char = 1, approve = 'auto', max_people = 20 where id = ${W.guest}`;
    await setRules({ skill: false });
    const me = async () => (await good<WorldDetail>("co", "w_get", W.guest));
    const raw = async (name: string) => { const r = (await good<{ rules: { stats: { id: string }[]; traits: { id: string }[]; total: number; pf: { id: string }[] } }>("co", "w_char_desk", W.guest, null)).rules; const each = Math.floor(r.total / r.stats.length); return { name, pic: null, profile: Object.fromEntries(r.pf.map((f) => [f.id, ""])), stats: Object.fromEntries(r.stats.map((s, i) => [s.id, each + (i === 0 ? r.total - each * r.stats.length : 0)])), traits: Object.fromEntries(r.traits.map((t) => [t.id, 1])), skill: null }; };
    const made = async (name: string) => call("co", "w_char_make", W.guest, null, await raw(name), key());
    await kill();
    await setRules({ newChar: false });
    expect((await me()).used).toBe(1);
    await no(() => made("다섯"), stop("char_full"), "끈 세계");
    await setRules({ newChar: true });
    expect([(await me()).used, (await me()).mine.length]).toEqual([0, 1]);
    const got = await made("다섯");
    expect(got, JSON.stringify(got)).toMatchObject({ ok: true });
    await no(() => made("여섯"), stop("char_full"), "이미 새로 제작 완료");
    // 부활해서 둘이 되어도 둘 다 그대로 · 더는 못 만들어요
    expect((await back("co")).ok).toBe(true);
    expect((await me()).used).toBe(2);
  },
  R46: async () => {
    await skillOf(P.one, "sk-once", [FX("hp", -6, { tg: "foes" })], { cnt: "bat" });
    await setFight([{ n: E.boar, c: "1" }]);
    await press();
    const k = key();
    expect([(await act("co", P.one, cast("sk-once"), { round: 1, k })).ok, (await act("co", P.one, cast("sk-once"), { round: 1, k })).ok]).toEqual([true, true]);
    await Promise.all([act("co", P.one, cast("sk-once"), { round: 1 }), act("co", P.one, cast("sk-once"), { round: 1 })]);
    await act("co2", P.two, { t: "flee" });
    expect([(await card()).foes[0]!.hp, (await card()).prev.filter((l) => l.t.includes("sk-once")).length]).toEqual([34, 1]);
    await no(() => act("co", P.one, cast("sk-once")), stop("skill_no"), "다음 라운드");
  },
  R47: async () => {
    await kill();
    await addBag(sql, "g-shot", P.two, "it-shot", { n: 1, ord: 20 });
    const all = await Promise.all([back("co"), back("member1", P.one, "gm"), back("co"), call("co2", "w_item_use", R.open, P.two, "g-shot", P.one, key())]);
    expect(all.filter((r) => r.ok).length, JSON.stringify(all)).toBe(1);
    expect([await body(P.one), await hp(P.one), (await texts()).filter((t) => t.includes("— 부활")).length]).toEqual(["ok", 50, 1]);
    expect(await count(P.two, "it-shot"), "아이템으로 살린 것이 아니면 그대로").toBe(all[3]!.ok ? 0 : 1);
  },
  R48: async () => {
    await infect(A.poison);
    expect(await ails()).toEqual([[A.poison, 1, null]]);
    // 65분이 지난 것처럼 — 30분마다라 두 번
    await sql`update app.w_char_ails set until_at = until_at - interval '65 minutes', tick_at = tick_at - interval '65 minutes', auto_at = auto_at - interval '65 minutes'`;
    const tick = () => sql.begin((tx) => tickWorld(tx as unknown as Tx, W.guest, new Date()));
    await Promise.all([tick(), tick(), call("co", "w_due", W.guest), call("guest", "w_play", W.guest), call("co2", "w_tick", R.open, key())]);
    expect(await hp(P.one)).toBe(80);
    await tick();
    expect(await hp(P.one)).toBe(80);
    // 남은 시간은 그대로 55분쯤
    const [r] = await sql`select extract(epoch from until_at - now())::int as s from app.w_char_ails`;
    expect(Math.abs(Number(r!.s) - 55 * 60)).toBeLessThan(60);
  },
};

describe("정답지 — 세계형 W8-①-나", () => {
  const mine = SHEET.filter((l) => l.since === "W8-1b");
  it("줄마다 해 보는 일이 있어요", () => expect(mine.map((l) => l.id).sort()).toEqual(Object.keys(PROBES).sort()));
  for (const l of mine) it(`${l.id}: ${l.say}`, () => PROBES[l.id]!());
});

describe("상태이상 — 진짜 문으로", () => {
  it("걸기 → 턴마다 깎임 → 겹 → 붕대로 풀림: 상태 칸 · 대화방 줄 · 스탯", async () => {
    await infect(A.bleed);
    expect([await ails(), await hp(P.one), (await texts("guest")).at(-1)]).toEqual([[[A.bleed, 1, 3]], 100, "하나 — 출혈"]);
    await infect(A.bleed);
    // 두 번째 누를 때 한 겹이 깎고(−3) 한 겹 더 · 길이는 처음부터(이 진입에서는 안 줄어요)
    expect([await ails(), await hp(P.one)]).toEqual([[[A.bleed, 2, 3]], 97]);
    expect((await texts("guest")).some((t) => t.startsWith("하나 — 출혈 · 체력 −3"))).toBe(true);
    await infect(A.bone);
    expect(await hp(P.one)).toBe(91);
    const c = (await good<PlayView>("guest", "w_play", W.guest)).chars.find((x) => x.id === P.one)!;
    expect([c.face.ails!.map((a) => [a.n, a.lv, a.left]), c.face.stats.s1! - c.stats.s1!, c.face.fx]).toEqual([[["출혈", 2, 2], ["골절", 1, null]], -2, []]);
    expect(c.face.ails![0]!.eff).toBe("턴마다 체력 −3");
    await good("co", "w_item_use", R.open, P.one, B.band, P.one, key());
    expect((await ails()).map((a) => a[0])).toEqual([A.bone]);
    expect((await texts("guest")).at(-1)).toContain("출혈 해제");
  });
  it("실제 시간으로 0이 되면 사망 — 다음에 방을 볼 때 그 자리에서 · 걸려 있던 것은 모두 풀려요", async () => {
    await infect(A.poison);
    await infect(A.bone);
    await setHp(P.one, 15);
    await sql`update app.w_char_ails set until_at = until_at - interval '65 minutes', tick_at = tick_at - interval '65 minutes', auto_at = auto_at - interval '65 minutes'`;
    expect((await view("co2")).late).toBe(true);
    await good("co2", "w_tick", R.open, key());
    expect([await body(P.one), await hp(P.one), await ails(), (await texts("guest")).at(-1)]).toEqual(["dead", 0, [], "[사망] 하나 — 이 방의 글은 계속 열람 가능."]);
  });
  it("쉬는 세계에서는 안 깎이고 다시 열면 이어서 · 시스템을 끄면 안 보이고 효과도 멈춤 · 다시 켜면 그때부터", async () => {
    await infect(A.poison);
    await infect(A.bone);
    await good("member1", "w_status", W.guest, "live", "rest", key());
    await sql`update app.w_world_state set rest_at = now() - interval '10 hours' where world_id = ${W.guest}`;
    await sql`update app.w_char_ails set until_at = until_at - interval '10 hours', tick_at = tick_at - interval '10 hours', auto_at = auto_at - interval '10 hours'`;
    await sql.begin((tx) => tickWorld(tx as unknown as Tx, W.guest, new Date()));
    expect([await hp(P.one), (await ails()).length]).toEqual([100, 2]);
    await good("member1", "w_status", W.guest, "rest", "live", key());
    await sql.begin((tx) => tickWorld(tx as unknown as Tx, W.guest, new Date()));
    expect([await hp(P.one), (await ails()).length]).toEqual([100, 2]);
    const face = async () => { const c = (await good<PlayView>("guest", "w_play", W.guest)).chars.find((x) => x.id === P.one)!; return [c.face.ails?.length ?? 0, c.face.stats.s1! - c.stats.s1!]; };
    expect(await face()).toEqual([2, -2]);
    const sys = (await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!.sys;
    await good("member1", "w_save", W.guest, { sys: { from: sys, to: { ...sys, ailment: false } } }, key());
    expect(await face()).toEqual([0, 0]);
    await sql`update app.w_char_ails set until_at = until_at - interval '5 hours', tick_at = tick_at - interval '5 hours', auto_at = auto_at - interval '5 hours'`;
    await good("member1", "w_save", W.guest, { sys: { from: { ...sys, ailment: false }, to: sys } }, key());
    await sql.begin((tx) => tickWorld(tx as unknown as Tx, W.guest, new Date()));
    expect([await hp(P.one), await face()]).toEqual([100, [2, -2]]);
  });
  it("세계를 나가면 사라지고 · 상태이상을 목록에서 지우면 걸린 것도 · 세계를 지우면 같이", async () => {
    await infect(A.bleed);
    await infect(A.bleed, "co2", P.two);
    await infect(A.bone, "co2", P.two);
    await good("co", "w_leave", W.guest, key());
    expect([await ails(P.one), (await ails(P.two)).length]).toEqual([[], 2]);
    await sql`delete from app.w_list_items where id = ${A.bone}`;
    expect((await ails(P.two)).map((a) => a[0])).toEqual([A.bleed]);
    await sql`delete from app.w_worlds where id = ${W.guest}`;
    expect(await sql`select 1 from app.w_char_ails`).toEqual([]);
  });
  it("홈 백업: 들어가고 되돌아와요 — 남은 시간은 들여놓은 때부터 · 틀린 줄은 버려요", async () => {
    await infect(A.poison);
    await infect(A.bleed);
    await infect(A.bleed);
    const cut = await sql.begin("isolation level repeatable read read only", (tx) => takeSnapshot(tx)) as unknown as { data: Record<string, Record<string, unknown>[]> };
    expect(cut.data.w_char_ails).toHaveLength(2);
    const ago = (v: unknown) => (v ? new Date(Date.parse(String(v)) - 100 * 3_600_000).toISOString() : null);
    for (const a of cut.data.w_char_ails!) Object.assign(a, { until_at: ago(a.until_at), tick_at: ago(a.tick_at), auto_at: ago(a.auto_at) });
    const cols = await tableCols(sql);
    const run = async (data: typeof cut.data, look: (tx: TransactionSql) => Promise<void>) => {
      const picked = pickBackup(JSON.parse(JSON.stringify(data)), cols, true)!;
      await rolledBack(sql, async (tx) => {
        await tx`delete from app.w_worlds where id = ${W.guest}`;
        await applyBackup({ tx, store: () => memoryStore(), afterCommit: () => {} }, picked, { mode: "merge", same: true, viewer: { ...GUEST, id: PERSON_ID.owner, role: "owner" as const }, uploads: new Map(), now: new Date(), cols });
        await look(tx);
      });
      return picked.skipped;
    };
    expect(await run(cut.data, async (tx) => {
      const rows = await tx`select ail_id, n, left_n, extract(epoch from until_at - now())::int as s from app.w_char_ails order by ord`;
      expect(rows.map((r) => [r.ail_id, r.n, r.left_n])).toEqual([[A.poison, 1, null], [A.bleed, 2, 3]]);
      expect(Math.abs(Number(rows[0]!.s) - 7200)).toBeLessThan(120);
    })).toBe(0);
    const bad = JSON.parse(JSON.stringify(cut.data)) as typeof cut.data;
    const one = bad.w_char_ails!.find((a) => a.ail_id === A.bleed)!;
    bad.w_char_ails = [{ ...one, n: 500 }, { ...one, ail_id: "no-such" }, { ...one, character_id: P.shut }, { ...one, ail_id: I.band }, { ...one, left_n: 3, until_at: new Date().toISOString() }];
    await run(bad, async (tx) => expect((await tx`select 1 from app.w_char_ails`).length).toBe(0));
  });
});

describe("전투의 끝 — 진짜 문으로", () => {
  it("이긴 전투: 유대 · 펫 성장 · 퀘스트 처치가 DB에 · 처치 수가 퀘스트창에", async () => {
    await petOf(P.one);
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values ('qs-hunt', ${W.guest}, 'quest', '멧돼지 사냥', '멧돼지 사냥', ${sql.json({ d: "", from: "block", goals: [{ k: "kill", x: E.boar, c: 3 }], rewC: 5, rep: "again" } as never)})`;
    await sql`insert into app.w_quests (world_id, character_id, quest_id, st, prog, via) values (${W.guest}, ${P.one}, 'qs-hunt', 'got', '{}', 'give')`;
    await setSys({ quest: true });
    await setFight([{ n: E.boar, c: "2" }]);
    await sql`update app.w_list_items set data = data || '{"hp": 5}' where id = ${E.boar}`;
    await press();
    await act("co", P.one, { t: "hit", foe: "f1" });
    await act("co2", P.two, { t: "hit", foe: "f2" });
    expect((await card()).end).toBe("win");
    expect([
      (await sql`select grow from app.w_pets`)[0]!.grow, (await sql`select n from app.w_bonds`).map((r) => r.n), (await sql`select prog from app.w_quests`)[0]!.prog,
    ]).toEqual([5, [3], [`kill:${E.boar}--2`]]);
    expect(JSON.stringify(await good("co", "w_quests", P.one, R.open))).toContain('"have":2,"need":3');
    // 유대창의 "오르는 법"에도
    expect((await good<BondView>("co", "w_bond", P.one, R.open)).set).toMatchObject({ upBat: 3 });
  });
  it("연습실: 상태이상 넷 · 약 넷 · 스킬 일곱 · 몸 상태 진입 여섯이 놓이고, 다시 열어도 하나씩", async () => {
    process.env.WORLD_LAB = "1";
    await setRules({ revive: "off" });
    await sql`update app.w_characters set skill_req = null where world_id = ${W.guest}`;
    await sql`delete from app.w_list_items where kind = 'ailment'`;
    for (let i = 0; i < 2; i++) await good("member1", "w_lab", R.open, "blocks", null, key());
    const kinds = async (kind: string) => (await sql`select name from app.w_list_items where world_id = ${W.guest} and kind = ${kind} order by ord, name`).map((r) => r.name as string);
    expect(await kinds("ailment")).toEqual(["출혈", "골절", "중독", "기절"]);
    expect((await sql`select count(*)::int as n from app.w_list_items where kind = 'skill' and owner_char = ${P.one}`)[0]!.n).toBe(7);
    expect((await sql`select count(*)::int as n from app.w_entries where name like '몸 상태%'`)[0]!.n).toBe(6);
    expect([(await rules()).revive, ((await rules()).sys as Record<string, boolean>).ailment]).toEqual(["self", true]);
    // 스킬 글을 적은 캐릭터: 아직 하나도 안 붙었으면 그대로 두고(GM이 붙이기 전) · 하나라도 붙었으면 연습 스킬도
    const skillsOf = async () => (await sql`select count(*)::int as n from app.w_list_items where kind = 'skill' and owner_char = ${P.one}`)[0]!.n as number;
    await sql`update app.w_characters set skill_req = ${sql.json({ n: "매듭", d: "묶어요" })} where id = ${P.one}`;
    await sql`delete from app.w_list_items where kind = 'skill' and owner_char = ${P.one}`;
    await good("member1", "w_lab", R.open, "blocks", null, key());
    expect(await skillsOf()).toBe(0);
    await list("sk-mine", "skill", "매듭", { eff: [], cnt: "inf" });
    await sql`update app.w_list_items set owner_char = ${P.one} where id = 'sk-mine'`;
    await good("member1", "w_lab", R.open, "blocks", null, key());
    expect(await skillsOf()).toBe(8);
    // [1시간 지남] — 실제 시간 상태이상이 그만큼
    const e = (await sql`select id from app.w_entries where name like '몸 상태 · 중독%'`)[0]!.id as string;
    await good("co", "w_press", R.open, e, P.one, 1, key());
    await good("member1", "w_lab", R.open, "hour", P.one, key());
    expect(await hp(P.one)).toBe(90);
    delete process.env.WORLD_LAB;
  });
});
