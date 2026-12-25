import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { fxLines } from "@/lib/world/bagView";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { BondView, CharView, FaceNews, MsgPage, PlayView } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { addChar } from "../seed/charSeed";
import { P, R, addRoom, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { seedState } from "../seed/stateSeed";
import { PERSON_ID } from "../seed/people";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect } from "./helpers";
import { canSend, fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W7-⑦ "효과 창과 조합"(D11-W7-5 12-7 · D11-W7-7): 고른 여러 명 · 말이 안 되는 조합 · 아직 안 되는 효과 · 겹 묶음의 겉.
 * 셈만의 시험은 tests/unit/world-fx-window.test.ts. 세계는 W.guest(GM = 멤버 1) · 참여자: 하나(co) · 두울(co2) — 둘 다 R.open에.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
let seq = 0;
const key = () => `t-fxw${String(++seq).padStart(16, "0")}`;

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
type Fx = { character_id: string; k: string; pick: string; amt: number; left_n: number | null; ord: number };
const fxAll = async () => (await sql`select character_id, k, pick, amt::float as amt, left_n, ord from app.w_effects order by character_id, ord, id`) as unknown as Fx[];
const play = async (who: Person = "guest") => good<PlayView>(who, "w_play", W.guest);
const face = async (char: string = P.one, who: Person = "guest") => (await play(who)).chars.find((c) => c.id === char)!.face;
const texts = async (who: Person = "guest") => (await good<MsgPage>(who, "w_msgs", R.open, null)).lines.filter((l) => l.kind === "skill").map((l) => (l.flow as { fx: string[] }).fx);
const hp = async () => Object.fromEntries(((await sql`select character_id, hp from app.w_char_state where character_id = any(${[P.one, P.two]})`) as unknown as { character_id: string; hp: number }[]).map((x) => [x.character_id, x.hp]));
const eff = (k: string, v: number, o: object = {}) => ({ k, pick: "", tg: "me", parts: v ? [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }] : [], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const RAW = { n: "둘러앉기", eff: [eff("hp", 10, { tg: "picks", tgN: 2 })], cnt: "day", cntN: 3, cost: "bar", costB: "men", costI: "", costA: "explore", costN: 5, stack: 5 };
const setSkill = (raw: object, id: string | null = null, who: Person = "member1", char: string = P.one) => call(who, "w_skill_set", char, id, raw, key());
const put = async (raw: object, char: string = P.one) => (await good<{ id: string }>("member1", "w_skill_set", char, null, raw, key())).id;
const cast = (id: string, to: unknown, o: { who?: Person; room?: string; k?: string } = {}) => call(o.who ?? "co", "w_skill_use", o.room ?? R.open, P.one, id, to, o.k ?? key());
const stop = (reason: string) => expect.objectContaining({ ok: false, reason });
const BAD = expect.objectContaining({ ok: false });
/** 거절이면 아무것도 안 바뀌어요(상태 · 걸린 효과 · 횟수 · 유대 · 스킬 · 대화 줄) */
async function no(r: () => Promise<unknown>, want: unknown, why: string): Promise<void> {
  const shot = async () => JSON.stringify([await sql`select character_id, hp, pol, men, money from app.w_char_state order by 1`, await fxAll(), await sql`select k, n from app.w_counters order by 1`, await sql`select * from app.w_bonds order by a, b`, await sql`select id, name, data from app.w_list_items where kind = 'skill' order by 1`, await sql`select id, body from app.w_messages order by 1`]);
  const was = await shot();
  expect(await r(), why).toEqual(want);
  expect(await shot(), why).toBe(was);
}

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
  Y145: async () => {
    // 정신력을 켠 세계로(비용) · 이 방에 세 번째 캐릭터를 하나 더
    const id = await put({ ...RAW, cost: "bar", costB: "hp" });
    await addRoom(sql, "r-b3", "옆방", { made_by: PERSON_ID.co2!, chars: [P.two] });
    await sql`insert into app.w_room_chars (room_id, character_id, added_at) values (${R.open}, ${P.dead}, now()) on conflict do nothing`;
    for (const [n, to] of [["다른 방 캐릭터", [P.one, P.shut]], ["사망자", [P.two, P.dead]], ["없는 번호", [P.one, "no-such"]], ["다른 방 하나만", [P.shut]]] as const) await no(() => cast(id, to), stop("target_gone"), n);
    for (const [n, to] of [["같은 번호 두 번", [P.two, P.two]], ["글자가 아님", [P.two, 3]], ["물건", { a: P.two }], ["너무 긴 목록", Array.from({ length: 100 }, (_, i) => `c-${i}`)]] as const) await no(() => cast(id, to), BAD, n);
    await addChar(sql, { id: "p-three", owner: PERSON_ID.co2!, name: "다섯", world: W.guest });
    await sql`insert into app.w_room_chars (room_id, character_id, added_at) values (${R.open}, 'p-three', now())`;
    await no(() => cast(id, [P.one, P.two, "p-three"]), stop("target_many"), "정한 수를 넘게");
    for (const to of [null, []]) await no(() => cast(id, to), stop("need_target"), "아무도 안 고름");
    // 여러 명 스킬이 아닌데 목록 — 한 명 스킬 · 안 고르는 스킬
    const one = await put({ ...RAW, n: "한 명", eff: [eff("hp", 10, { tg: "pick" })], cost: "none" });
    const all = await put({ ...RAW, n: "모두", eff: [eff("hp", 10, { tg: "room" })], cost: "none" });
    for (const sk of [one, all]) for (const to of [[P.two], [P.one, P.two]]) await no(() => cast(sk, to), stop("target_many"), `${sk} 목록`);
    // 남의 스킬 · 방에 없는 사람이 보냄
    const other = await put(RAW, P.two);
    await no(() => cast(other, [P.two]), stop("skill_none"), "남의 스킬");
    for (const who of ["co2", "guest", "member1", "owner"] as const) await no(() => cast(id, [P.two], { who }), BAD, who);
    // 되는 것: 덜 골라도 · 번호 하나로 보내도(옛 화면) · 횟수와 비용은 한 번씩
    const start = await hp();
    expect((await cast(id, [P.two])).ok).toBe(true);
    expect((await cast(id, P.two)).ok).toBe(true);
    expect((await cast(id, [P.one, P.two])).ok).toBe(true);
    expect(await hp()).toEqual({ [P.one]: start[P.one]! - 15 + 10, [P.two]: start[P.two]! + 30 });
    expect((await sql`select n from app.w_counters where k like ${`k:${id}:%`}`).map((r) => Number(r.n))).toEqual([3]);
    expect((await texts()).at(-1)).toEqual(["하나 체력 +10 (45 / 100)", "두울 체력 +10 (80 / 100)"]);
    await no(() => cast(id, [P.two]), stop("skill_cnt"), "오늘 횟수 끝");
  },
  Y146: async () => {
    const id = await put(RAW);
    const bad: [string, object[]][] = [
      ["제작 + 적", [eff("craft_rate", 5, { unit: "p", dur: "next", tg: "foe1" })]], ["판정 + 적 여러", [eff("roll_search", 5, { dur: "turn", durN: 1, tg: "foeN", tgN: 2 })]], ["스탯 + 적 전체", [eff("stat", -2, { pick: "s1", dur: "turn", durN: 1, tg: "foes" })]],
      ["적 공격력 낮추기 + 나", [eff("foe_atk_down", 5, { dur: "turn", durN: 2 })]], ["여러 적에게 피해 + 방 전원", [eff("aoe", 5, { tg: "room" })]], ["펫 공격 + 한 명", [eff("pet_atk", 5, { tg: "pick" })]],
      ["제작 성공률 빼기", [eff("craft_rate", -5, { unit: "p", dur: "next" })]], ["뽑기 운 빼기", [eff("gacha_luck", -5, { unit: "p", dur: "next" })]], ["판정의 %", [eff("roll_search", 5, { unit: "p", dur: "turn", durN: 1 })]], ["말하기 막기", [eff("stun", 0, { pick: "talk", dur: "turn", durN: 1 })]],
      ["늘 붙는 주사위", [eff("stat", 1, { pick: "s1", dur: "always", parts: [{ sign: 1, kind: "dice", v: 1, m: 6 }] })]], ["스탯 계속", [eff("stat", 1, { pick: "s1", dur: "perm" })]],
      ["한 명 + 여러 명", [eff("hp", 5, { tg: "pick" }), eff("hp", 5, { tg: "picks", tgN: 2 })]], ["여러 명의 수가 다름", [eff("hp", 5, { tg: "picks", tgN: 3 }), eff("hp", 5, { tg: "picks", tgN: 2 })]], ["적 한 마리 + 여러 마리", [eff("hp", -5, { tg: "foe1" }), eff("hp", -5, { tg: "foeN", tgN: 2 })]],
      ["한 명까지", [eff("hp", 5, { tg: "picks", tgN: 1 })]], ["백 명", [eff("hp", 5, { tg: "picks", tgN: 100 })]], ["수 없음", [eff("hp", 5, { tg: "picks" })]],
    ];
    for (const [n, list] of bad) for (const at of [id, null]) await no(() => setSkill({ ...RAW, eff: list }, at), BAD, n);
    for (const stack of [0, 100, "2"]) await no(() => setSkill({ ...RAW, stack }, id), BAD, `겹 ${stack}`);
    for (const who of peopleOf(line("Y146")).filter((x) => x !== "member1")) await no(() => setSkill({ ...RAW, n: "몰래" }, id, who), BAD, who);
    // 같은 효과 줄 둘 · 적에게 하는 것 · 아군을 다치게 하는 것은 돼요
    const twin = [eff("stat", 2, { pick: "s1", dur: "turn", durN: 3 }), { ...eff("stat", 1, { pick: "s1", dur: "turn", durN: 3 }), parts: [{ sign: 1, kind: "dice", v: 1, m: 6 }] }];
    for (const list of [twin, [eff("atk", 5, { dur: "turn", durN: 2, tg: "foes" })], [eff("hp", -30, { tg: "room" })], [eff("pol_slow", -50, { unit: "p", dur: "turn", durN: 2 })]]) expect((await setSkill({ ...RAW, eff: list }, id)).ok, JSON.stringify(list)).toBe(true);
  },
};

describe("정답지 — W7-⑦(효과 창과 조합)", () => {
  for (const l of SHEET.filter((x) => x.since === "W7-7")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

const bond = (who: Person = "co") => good<BondView>(who, "w_bond", P.one, R.open);
describe("쓰는 창 · 겉", () => {
  it("창에는 몇 명까지 고르는지 · 아직 안 되는 효과가 든 스킬은 까닭과 함께 못 쓰고 횟수와 비용도 그대로", async () => {
    const many = await put({ ...RAW, cost: "none" });
    const soon = await put({ ...RAW, n: "강타", eff: [eff("hp", 5), eff("atk", 5, { dur: "turn", durN: 2 })], cost: "none" });
    // 아직 안 되는 효과 — 변이(W8-②)뿐이라 창에서는 못 고르고, 저장된 줄에만 있을 수 있어요
    await sql`update app.w_list_items set data = jsonb_set(data, '{eff,1}', ${sql.json(eff("mut_cure", 0, { parts: [] }) as never)}) where id = ${soon}`;
    const bat = await put({ ...RAW, n: "결전", eff: [eff("hp", 5)], cnt: "bat", cost: "none" });
    const list = (await bond()).skill!.list;
    const of = (id: string) => list.find((k) => k.id === id)!;
    expect([of(many).aims, of(many).eff, of(many).why]).toEqual([2, "체력 +10 · 고른 여러 명 (2명까지)", null]);
    expect([of(soon).kind, of(soon).why, of(soon).when, of(bat).kind, of(bat).why]).toEqual(["later", "skill_later", "아직 못 써요", "bat", "skill_bat"]);
    await no(() => cast(soon, null), stop("skill_later"), "아직 안 됨");
    await no(() => cast(bat, null), stop("skill_bat"), "전투용");
    const v = await good<CharView>("member1", "w_char_get", P.one);
    expect(v.skills.map((s) => [s.n, s.kind, s.cnt])).toContainEqual(["강타", "later", "하루 3회"]);
  });
  it("같은 번호표로 두 번 · 두 기기에서 동시에 — 고른 여러 명도 횟수만큼만", async () => {
    const id = await put({ ...RAW, cost: "none", cntN: 1 });
    const k = key();
    await Promise.all([cast(id, [P.one, P.two], { k }), cast(id, [P.one, P.two], { k })]);
    expect(await hp()).toEqual({ [P.one]: 60, [P.two]: 60 });
    const two = await put({ ...RAW, n: "한 번 더", cost: "none", cntN: 1 });
    const got = await Promise.all([cast(two, [P.one, P.two]), cast(two, [P.two])]);
    expect(got.filter((g) => g.ok).length).toBe(1);
  });
  it("겹의 번호가 겉에 실려요 — 화면을 열 때와 실시간으로 온 것이 같고 · 스킬 번호는 안 나가요", async () => {
    const id = await put({ ...RAW, eff: [eff("stat", 2, { pick: "s1", dur: "turn", durN: 3, tg: "picks", tgN: 2 }), { ...eff("stat", 1, { pick: "s1", dur: "turn", durN: 3, tg: "picks", tgN: 2 }) }], cnt: "inf", cost: "none", stack: 2 });
    for (const to of [[P.one, P.two], [P.one], [P.one]]) expect((await cast(id, to)).ok).toBe(true);
    const mine = await face();
    expect([mine.fx.length, new Set(mine.fx.map((f) => f.cast![1])).size, new Set(mine.fx.map((f) => f.cast![0])).size]).toEqual([4, 2, 1]);
    expect(fxLines(mine.fx).map((l) => [l.f.amt, l.n, l.f.from])).toEqual([[6, 2, "둘러앉기"]]);
    expect(fxLines((await face(P.two)).fx).map((l) => [l.f.amt, l.n])).toEqual([[3, 1]]);
    const news = (await sentAll(sql)).filter((s) => s.event === "char").at(-1)!.payload as { c: FaceNews[] };
    expect(news.c.find((c) => c.id === P.one)!.face.fx).toEqual(mine.fx);
    for (const x of [JSON.stringify(mine), JSON.stringify(news)]) expect(x).not.toContain(id);
  });
});

describe("전에 저장된 것", () => {
  it("이제 못 고르는 효과 줄은 읽을 때 빠지고, 늘 붙는 주사위와 '− 숫자 + 스탯'은 그대로예요", async () => {
    const id = await put({ ...RAW, cost: "none" });
    const old = (list: object[]) => sql`update app.w_list_items set data = data || ${sql.json({ eff: list } as never)} where id = ${id}`;
    const shown = async () => (await good<CharView>("member1", "w_char_get", P.one)).skills.find((s) => s.id === id)?.eff ?? null;
    await old([eff("roll_search", 5, { unit: "p", dur: "turn", durN: 1 }), eff("stat", 1, { pick: "s1", dur: "perm" }), eff("hp", 3)]);
    expect(await shown()).toBe("체력 +3 · 나");
    await old([eff("craft_rate", 5, { unit: "p", dur: "next", tg: "foe1" })]);
    expect([await shown(), (await good<CharView>("member1", "w_char_get", P.one)).skillRaws.find((r) => r.id === id)!.eff.length], "GM에게는 고칠 수 있게 남아요").toEqual([null, 1]);
    await old([eff("stat", 1, { pick: "s1", dur: "always", parts: [{ sign: 1, kind: "dice", v: 1, m: 6 }] })]);
    expect((await face()).fx.map((f) => f.amt)).toEqual([4]);
    const s1 = (await play()).chars.find((c) => c.id === P.one)!.stats.s1!;
    await old([eff("hp", 0, { parts: [{ sign: -1, kind: "num", v: 20 }, { sign: 1, kind: "stat", v: "s1", mul: 1, who: "me" }] })]);
    expect((await cast(id, null)).ok).toBe(true);
    expect((await hp())[P.one]).toBe(50 - 20 + s1);
  });
  it("판정 보너스가 %인 특성: 다른 설정은 그대로 저장되고 · 특성을 저장하려 하면 막혀요 · 특성 목록은 안 바뀌어요", async () => {
    const raw = (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as { traits?: unknown[] };
    const traits = [{ id: "t1", n: "감각", d: "", e: "roll_search", u: "p", v: 5 }];
    await sql`update app.w_world_private set rules = ${sql.json({ ...raw, traits } as never)} where world_id = ${W.guest}`;
    expect((await play()).rules.traits.map((t) => t.n)).toEqual(["감각"]);
    expect(await call("member1", "w_save", W.guest, { traits: { from: traits, to: [{ ...traits[0], n: "직감" }] } }, key()), "고칠 것").toMatchObject({ ok: false, error: "invalid", fields: ["traits"] });
    expect(await call("member1", "w_save", W.guest, { money: { from: 0, to: 7 } }, key()), "다른 칸").toMatchObject({ ok: true });
    expect((await call("member1", "w_save", W.guest, { traits: { from: traits, to: [{ ...traits[0], u: "n" }] } }, key()))).toMatchObject({ ok: true });
    expect(((await sql`select rules -> 'traits' as t from app.w_world_private where world_id = ${W.guest}`)[0]!.t as { u: string }[])[0]!.u).toBe("n");
  });
});

describe("연습실", () => {
  it("스킬 글을 안 적은 이 방 캐릭터에게 '둘러앉기'가 붙고, 세 명까지 골라 써요 · 다시 놓아도 하나", async () => {
    await sql`update app.w_characters set skill_req = null where id = any(${[P.one, P.two]})`;
    for (let i = 0; i < 2; i++) await good("member1", "w_lab", R.open, "places", null, key());
    const mine = (await sql`select id, owner_char from app.w_list_items where kind = 'skill' and name = '둘러앉기' and world_id = ${W.guest} order by owner_char`) as unknown as { id: string; owner_char: string }[];
    expect(mine.map((x) => x.owner_char)).toEqual([P.one, P.two]);
    expect((await cast(mine[0]!.id, [P.one, P.two])).ok).toBe(true);
    expect([await hp(), (await fxAll()).map((f) => [f.character_id, f.amt])]).toEqual([{ [P.one]: 53, [P.two]: 53 }, [[P.one, 1], [P.two, 1]]]);
  });
});
