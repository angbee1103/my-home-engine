import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { BaseView, CraftView, EntryView, FarmView, MsgPage, PlayView, StoreView, WorldDetail } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { addChar } from "../seed/charSeed";
import { addBag, seedState } from "../seed/stateSeed";
import { PERSON_ID } from "../seed/people";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect } from "./helpers";
import { canSend, fakeLiveEnv } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W7-② "거점 · 공동 창고"(D11-W7-2) · 장면 15.
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2) · 세엣(사망). 장소 연습실을 열면 베이스캠프 둘(장터 · 쉼터)과 시설 넷이 놓여요.
 * 하나 · 두울은 R.open에 같이 있고, 하나는 R.duo에도 · 두울은 R.gm에도 있어요. 처음에는 R.open이 장터에 있어요.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const NONE = { ok: false, error: "notfound" };
const FORBID = { ok: false, error: "forbidden" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
let seq = 0;
const key = () => `t-base--${String(++seq).padStart(14, "0")}`;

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
const texts = async (who: Person, room: string = R.open) => (await good<MsgPage>(who, "w_msgs", room, null)).lines.map((l) => l.text);
const press = (who: Person, entry: string, char: string | null, room: string = R.open) => call(who, "w_press", room, entry, char, 1, key());
const placeOf = async (k: string) => (await sql`select id from app.w_places where world_id = ${W.guest} and data ->> 'lab_key' = ${k}`)[0]!.id as string;
const entryOf = async (name: string) => (await sql`select id from app.w_entries where world_id = ${W.guest} and name = ${name}`)[0]!.id as string;
const setState = (char: string, o: { money?: number; hp?: number }) =>
  sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${char}, ${W.guest}, ${o.hp ?? 100}, 0, 100, ${o.money ?? 0})
      on conflict (character_id) do update set money = ${o.money ?? 0}, hp = ${o.hp ?? 100}`;
const putAt = (room: string, place: string) => sql`update app.w_rooms set place_id = ${place} where id = ${room}`;
const rules = async () => (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as Record<string, unknown>;
const setRules = async (o: Record<string, unknown>) => sql`update app.w_world_private set rules = ${sql.json({ ...(await rules()), ...o } as never)} where world_id = ${W.guest}`;
const setSys = async (o: Record<string, boolean>) => setRules({ sys: { ...((await rules()).sys as object), ...o } });
const listOf = async (kind: string, name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = ${kind} and name = ${name}`)[0]!.id as string;
const setList = async (kind: string, name: string, o: Record<string, unknown>) => sql`update app.w_list_items set data = data || ${sql.json(o as never)} where id = ${await listOf(kind, name)}`;
const countOf = async (char: string, name: string) => Number((await sql`select coalesce(sum(n), 0)::int as n from app.w_inventory where character_id = ${char} and item_id = ${await listOf("item", name)}`)[0]!.n);
let ord = 50;
const put = async (char: string, name: string, n: number, id = `b-${++ord}`): Promise<string> => {
  await addBag(sql, id, char, await listOf("item", name), { n, ord: ++ord });
  return id;
};
const empty = (char: string) => sql`delete from app.w_inventory where character_id = ${char}`;
const fac = (name: string) => listOf("facility", name);
const base = (who: Person = "co", char: string = P.one, room: string | null = R.open) => call(who, "w_base", char, room);
const store = (who: Person = "co", char: string = P.one, room: string | null = R.open) => call(who, "w_store", char, room);
const bv = (who: Person = "co", char: string = P.one, room: string | null = R.open) => good<BaseView>(who, "w_base", char, room);
const sv = (who: Person = "co", char: string = P.one, room: string | null = R.open) => good<StoreView>(who, "w_store", char, room);
const face = async (name: string, who: Person = "co", char: string = P.one, room: string = R.open) => (await bv(who, char, room)).facs.find((f) => f.n === name)!;
const build = async (name: string, o: { who?: Person; char?: string | null; room?: string; pay?: string; key?: string } = {}) => call(o.who ?? "co", "w_base_build", o.room ?? R.open, o.char === undefined ? P.one : o.char, await fac(name), o.pay ?? "inv", o.key ?? key());
type Mv = { who?: Person; char?: string | null; room?: string; key?: string };
const putIn = (row: string, n: number, o: Mv = {}) => call(o.who ?? "co", "w_store_put", o.room ?? R.open, o.char === undefined ? P.one : o.char, row, n, o.key ?? key());
const takeOut = (row: string, n: number, o: Mv = {}) => call(o.who ?? "co", "w_store_take", o.room ?? R.open, o.char === undefined ? P.one : o.char, row, n, o.key ?? key());
const dropBox = (rows: unknown, o: Mv = {}) => call(o.who ?? "co", "w_store_drop", o.room ?? R.open, o.char === undefined ? P.one : o.char, rows, o.key ?? key());
const answer = (who: Person, id: string, act: string, k = key()) => call(who, "w_ask_answer", id, act, k);
const lvs = async () => Object.fromEntries((await sql`select i.name, p.name as at, l.lv from app.w_facility_levels l join app.w_list_items i on i.id = l.facility_id join app.w_places p on p.id = l.place_id order by 1, 2`).map((r) => [`${r.name}@${r.at}`, r.lv]));
/** 바로 그 레벨로(문을 거치지 않고) */
const setLv = async (name: string, place: string, lv: number) =>
  sql`insert into app.w_facility_levels (world_id, facility_id, place_id, lv) values (${W.guest}, ${await fac(name)}, ${await placeOf(place)}, ${lv}) on conflict (facility_id, place_id) do update set lv = ${lv}`;
const box = async () => (await sql`select s.id, i.name, s.n, s.left_n from app.w_storage s join app.w_list_items i on i.id = s.item_id where s.world_id = ${W.guest} order by s.ord, s.id`) as unknown as { id: string; name: string; n: number; left_n: number | null }[];
/** 창고에 바로 넣어 두기(문을 거치지 않고) */
const stock = async (name: string, n: number, id = `s-${++ord}`): Promise<string> => {
  await sql`insert into app.w_storage (id, world_id, item_id, n, ord) values (${id}, ${W.guest}, ${await listOf("item", name)}, ${n}, ${++ord})`;
  return id;
};
const askId = async () => (await sql`select message_id from app.w_asks order by created_at desc, id desc limit 1`)[0]?.message_id as string | undefined;
const cardSt = async (id: string) => ((await sql`select card from app.w_messages where id = ${id}`)[0]!.card as { st: string }).st;
const money = async (char: string) => Number((await sql`select money from app.w_char_state where character_id = ${char}`)[0]!.money);
const setBox = (o: object) => setRules({ box: { n: 50, where: "any", take: "all", ...o } });
/**
 * 여럿을 "정말 같은 때"로 — 세계 상태 줄(거점 · 창고의 잠금 자리)을 시험이 먼저 쥐고, 요청이 모두 그 앞에서 기다리는 것을 본 뒤 놓아요.
 * 잠금이 빠지면 쥐고 있는 동안 지나가 버려서 여기서 떨어져요
 */
async function atOnce<T>(jobs: (() => Promise<T>)[]): Promise<T[]> {
  await sql`insert into app.w_world_state (world_id) values (${W.guest}) on conflict (world_id) do nothing`;
  let open = 0;
  const run = await sql.begin(async (tx) => {
    await tx`select 1 from app.w_world_state where world_id = ${W.guest} for update`;
    const all = jobs.map((f) => f().finally(() => void open++));
    await new Promise((r) => setTimeout(r, 700));
    expect(open, "잠금을 안 기다리고 지나간 요청").toBe(0);
    return { all };
  });
  return Promise.all(run.all);
}
/** 하나에게 짓는 재료를 넉넉히 */
const rich = async (char: string = P.one) => {
  await put(char, "고철", 20);
  await put(char, "나무판자", 20);
  await put(char, "천 조각", 5);
};
const OK = { ok: true, data: { settled: false } };
const ASKED = { ok: true, data: { settled: false, asked: true } };
const did = (st: string) => ({ ok: true, data: { settled: false, st } });
/** 바뀐 것이 없나(가방 · 돈 · 레벨 · 창고 · 기록 · 부탁 · 줄 수) */
async function still(f: () => Promise<unknown>): Promise<void> {
  const shot = async () => JSON.stringify([await sql`select * from app.w_inventory order by id`, await sql`select * from app.w_claims order by 1`, await lvs(), await box(), await sql`select id from app.w_storage_log order by 1`, await sql`select id from app.w_asks order by 1`, await sql`select character_id, money, acts from app.w_char_state order by 1`, (await sql`select count(*)::int as n from app.w_messages`)[0]!.n]);
  const before = await shot();
  await f();
  expect(await shot()).toBe(before);
}
const no = async (r: () => Promise<unknown>, want: unknown, why: string) => still(async () => expect(await r(), why).toEqual(want));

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
  await setState(P.one, { money: 50 });
  await setState(P.two, { money: 50 });
  env.set();
  _setRollForTests((_a, max) => max);
  process.env.WORLD_LAB = "1";
  await good("member1", "w_lab", R.open, "places", null, key());
  await empty(P.one);
  await empty(P.two);
  await putAt(R.open, await placeOf("market"));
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
  Y113: async () => {
    await stock("고철", 3);
    await setLv("작업대", "market", 1);
    await rich();
    expect(await putIn((await sv()).mine.find((r) => r.n === "고철")!.id, 2)).toEqual(OK);
    for (const who of peopleOf(line("Y113"))) for (const room of [R.open, null]) for (const f of [base, store]) expect(await f(who, P.one, room), who).toEqual(who === "guest" || who === "member1" ? expect.anything() : NONE);
    // 손님 = 로그인부터 · GM 쪽(멤버 1)은 보기만
    for (const f of [base, store]) expect(await f("guest", P.one)).toEqual(FORBID);
    expect([(await bv("member1")).can, (await bv("member1")).gm, (await sv("member1")).can, (await sv("member1")).log.length]).toEqual([false, true, false, 1]);
    // 남의 캐릭터 · 없는 캐릭터 = 같은 답
    for (const f of [base, store]) for (const c of [P.one, "no-such", P.shut]) expect(await f("co2", c), c).toEqual(c === P.shut ? expect.objectContaining({ ok: false }) : NONE);
    // 구경꾼에게 가는 것 어디에도 시설 이름 · 창고의 것이 없음(걸린 효과는 "시설 효과"로만 · 진입 줄 · 플레이 화면)
    for (const who of ["guest", "owner"] as const) {
      const all = JSON.stringify(await Promise.all([call(who, "w_play", W.guest), call(who, "w_msgs", R.open, null), call(who, "w_entries", R.open), call(who, "w_get", W.guest)]));
      expect(all, who).not.toMatch(/공동 창고에|"base":true|"storage":true|고철/);
    }
    expect((await good<PlayView>("co", "w_play", W.guest)).panes).toMatchObject({ base: true, storage: true });
    // 창고 꺼내기 부탁 카드도 0(다른 참여자에게도)
    await setBox({ take: "gm" });
    expect(await takeOut((await box())[0]!.id, 1)).toEqual(ASKED);
    for (const who of ["co", "member1"] as const) expect((await texts(who)).at(-1), who).toMatch(/꺼내기 요청/);
    for (const who of ["co2", "guest", "owner"] as const) expect(JSON.stringify(await call(who, "w_msgs", R.open, null)), who).not.toMatch(/꺼내기 요청/);
  },
  "Y113-store": async () => {
    const id = await stock("고철", 3);
    await takeOut(id, 1);
    for (const who of ["guest", "owner"] as const) for (const room of [R.open, null]) expect(await store(who, P.one, room), who).toEqual(who === "guest" ? FORBID : NONE);
    expect(await store("co2", P.one)).toEqual(await store("co2", "no-such"));
    // 참여자는 누구나 자기 캐릭터로 · 어느 방에서나(방 없이는 보기만)
    const v = await sv("co2", P.two, null);
    expect([v.can, v.rows.map((r) => [r.n, r.c]), v.log.map((l) => [l.who, l.k])]).toEqual([false, [["고철", 2]], [["하나", "take"]]]);
  },
  Y114: async () => {
    const flag = (await sql`select id from app.w_flag_defs where world_id = ${W.guest} limit 1`)[0]!.id as string;
    await sql`update app.w_flag_defs set name = 'CANARY-FLAG' where id = ${flag}`;
    await setList("facility", "텃밭", { conds: [{ what: "flag", name: flag, st: "on", cmp: "eq", val: 0 }] });
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data, hidden) values ('fc-hid', ${W.guest}, 'facility', 'CANARY-HID', 'canary-hid', ${sql.json({ maxLv: 1 })}, true)`;
    const v = await bv();
    // 장터: 작업대 · 텃밭 · 의무실(화로는 쉼터에만)
    expect(v.facs.map((f) => f.n)).toEqual(["작업대", "텃밭", "의무실"]);
    expect(v.facs[1]).toMatchObject({ cond: "no", need: "" });
    expect(v.facs[2]).toMatchObject({ cond: "no", need: "작업대 2레벨부터 건설 가능", who: "gm" });
    expect(JSON.stringify(v)).not.toMatch(/CANARY|화로|작업대 밑을 살핀다|장터 쪽 연기/);
    // "잠김"으로 둔 진입만 알려 줘요
    expect(v.facs[0]!.next).toMatchObject({ lv: 1, news: ["작업대 앞에 앉는다"], items: [{ n: "고철", need: 2 }], coin: 0 });
    await setLv("작업대", "market", 1);
    expect((await face("작업대")).next).toMatchObject({ lv: 2, news: ["무기를 손질한다"] });
    await rich();
    for (const id of ["fc-hid", await fac("화로"), "no-such", await listOf("item", "고철")]) await no(() => call("co", "w_base_build", R.open, P.one, id, "inv", key()), stop("base_gone"), id);
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values ('fc-shut', ${W.closed}, 'facility', '남의 것', '남의 것', ${sql.json({ maxLv: 1 })})`;
    await no(() => call("co", "w_base_build", R.open, P.one, "fc-shut", "inv", key()), stop("base_gone"), "다른 세계");
    // 지은 줄에도 "숨김" 진입의 이름은 없음
    expect(await build("작업대")).toEqual(OK);
    const all = JSON.stringify([await texts("co"), await texts("co2")]);
    expect(all).toContain('새 진입 \\"무기를 손질한다\\" 해금');
    expect(all).not.toMatch(/작업대 밑을 살핀다/);
  },
  Y115: async () => {
    await no(() => build("작업대"), stop("base_cost"), "비용 모자람");
    await rich();
    await no(() => build("작업대", { pay: "box" }), stop("base_cost"), "창고에는 없음");
    await no(() => build("의무실"), stop("base_cond"), "조건");
    await no(() => build("의무실", { pay: "box" }), stop("base_cond"), "조건이 먼저");
    await no(() => build("화로"), stop("base_gone"), "여기 못 짓는 시설");
    await no(() => build("작업대", { char: P.two }), FORBID, "남의 캐릭터");
    await no(() => build("작업대", { who: "member1", char: null }), FORBID, "GM 모드");
    await still(async () => {
      expect((await build("작업대", { pay: "all" })).ok, "없는 곳").toBe(false);
      expect((await build("작업대", { who: "member1" })).ok, "GM이 남의 캐릭터로").toBe(false);
      expect((await build("작업대", { who: "guest" })).ok, "구경꾼").toBe(false);
      expect((await build("작업대", { who: "world_only", char: P.dead })).ok, "사망").toBe(false);
      expect((await build("작업대", { room: R.gm })).ok, "방에 없음").toBe(false);
      expect((await build("작업대", { room: R.done })).ok, "완료한 방").toBe(false);
    });
    await sql`insert into app.w_runs (id, world_id, room_id, entry_id, presser, bound, data, created_at, updated_at) values ('run-x', ${W.guest}, ${R.duo}, ${await entryOf("재료 꾸러미를 챙긴다")}, ${P.one}, ${[P.one]}, '{}'::jsonb, now(), now())`;
    await no(() => build("작업대"), stop("char_busy"), "묶임");
    await sql`delete from app.w_runs where id = 'run-x'`;
    // 베이스캠프가 아닌 곳 · 장소가 없는 방
    await putAt(R.open, await placeOf("yard"));
    await no(() => build("작업대"), stop("base_place"), "마당");
    expect(await bv()).toMatchObject({ place: null, facs: [] });
    await sql`update app.w_rooms set place_id = null where id = ${R.open}`;
    await no(() => build("작업대"), stop("base_place"), "장소 없음");
    await putAt(R.open, await placeOf("market"));
    await setSys({ base: false });
    await no(() => build("작업대"), stop("base_off"), "꺼짐");
    expect(await base()).toEqual(stop("base_off"));
    await setSys({ base: true });
    // 못 내는 곳(의무실 = 내 가방에서만) · 최대 레벨 · 돈
    await setLv("작업대", "market", 2);
    await no(() => build("의무실", { pay: "box" }), stop("base_pay"), "못 내는 곳");
    await setState(P.one, { money: 9 });
    await no(() => build("작업대"), stop("base_cost"), "돈 모자람");
    expect((await face("작업대")).pays.map((p) => p.why)).toEqual(["코인 부족 (9/10)", expect.stringContaining("공동 창고 — 고철 0/3")]);
    await setLv("작업대", "market", 3);
    await no(() => build("작업대"), stop("base_max"), "최대");
    expect(await face("작업대")).toMatchObject({ lv: 3, next: null, pays: [] });
    // 공동 창고를 끈 세계 = 창고에서는 못 냄
    await setSys({ storage: false });
    await no(() => build("텃밭", { pay: "box" }), stop("base_pay"), "창고 꺼짐");
  },
  Y116: async () => {
    await rich();
    const id = await fac("작업대");
    expect(await call("co", "w_base_build", R.open, P.one, id, "inv", key(), { lv: 3, cost: 0, eff: [{ k: "hp", v: 999 }] })).toEqual(OK);
    expect([await lvs(), await countOf(P.one, "고철"), await countOf(P.one, "나무판자")]).toEqual([{ "작업대@장터": 1 }, 18, 20]);
    await call("co", "w_base_build", R.open, P.one, id, "inv", key(), 3);
    expect([await lvs(), await countOf(P.one, "고철"), await countOf(P.one, "나무판자")]).toEqual([{ "작업대@장터": 2 }, 18, 18]);
    await call("co", "w_base_build", R.open, P.one, id, "inv", key());
    expect([await lvs(), await countOf(P.one, "고철"), await countOf(P.one, "나무판자"), await money(P.one)]).toEqual([{ "작업대@장터": 3 }, 15, 16, 40]);
    expect((await texts("co2")).slice(-3)).toEqual([
      '하나 — 작업대 건설 완료 · 제작 성공률 +5% · 새 진입 "작업대 앞에 앉는다" 해금',
      '하나 — 작업대 2레벨 달성 · 등급 확률 +5% · 새 진입 "무기를 손질한다" 해금',
      "하나 — 작업대 3레벨 달성 · 등급 확률 +10% · 제작 성공률 +10%",
    ]);
  },
  Y117: async () => {
    const make = async (n: string) => call("co", "w_craft_make", R.open, P.one, await listOf("recipe", n), key());
    const plant = async (camp: boolean) => call("co", "w_farm_plant", R.open, P.one, await listOf("farm", "상추"), 0, camp, key());
    const reap = (id: string, d = "reap") => call("co", `w_farm_${d}`, R.open, P.one, id, key());
    await put(P.one, "고철", 9);
    await put(P.one, "상추 모종", 3);
    await setLv("작업대", "rest", 3);
    await setLv("텃밭", "rest", 1);
    await no(() => make("칼날 갈기"), stop("craft_fac"), "다른 베이스캠프의 레벨");
    await no(() => plant(true), stop("farm_slot"), "다른 베이스캠프의 텃밭(이곳에는 칸이 없음)");
    await setLv("작업대", "market", 1);
    expect((await make("철판 두드리기")).ok, "1레벨짜리").toBe(true);
    await no(() => make("칼날 갈기"), stop("craft_fac"), "레벨 모자람");
    expect((await good<CraftView>("co", "w_craft", P.one, R.open)).recipes.find((r) => r.n === "칼날 갈기")!.why).toBeTruthy();
    await setLv("작업대", "market", 2);
    expect((await make("칼날 갈기")).ok, "2레벨").toBe(true);
    // 상추 = 텃밭에서만 — 데리고 다니는 칸에는 안 됨
    await setLv("텃밭", "market", 1);
    await no(() => plant(false), stop("farm_fac"), "데리고 다니는 칸");
    expect(await plant(true)).toEqual(OK);
    const f = await good<FarmView>("co", "w_farm", P.one, R.open);
    expect([f.crop.plots.every((p) => p.p === null), f.camp?.crop.plots.map((p) => p.p?.n ?? null)]).toEqual([true, ["상추", null, null]]);
    const [p] = await sql`select id, place_id from app.w_farm_slots where character_id = ${P.one}`;
    expect(p!.place_id).toBe(await placeOf("market"));
    // 떠나면 돌보기 · 거두기 · 비우기 = 거절 · 돌아오면 됨
    await sql`update app.w_farm_slots set from_at = from_at - interval '3 hours', ends_at = ends_at - interval '3 hours'`;
    await putAt(R.open, await placeOf("rest"));
    for (const d of ["reap", "care", "clear"]) await no(() => reap(p!.id as string, d), stop("farm_away"), d);
    const away = await good<FarmView>("co", "w_farm", P.one, R.open);
    expect([away.camp?.crop.plots.every((x) => x.p === null), away.away]).toEqual([true, [{ place: "장터", n: 1 }]]);
    expect((await make("칼날 갈기")).ok, "쉼터는 3레벨이라 됨").toBe(true);
    await putAt(R.open, await placeOf("market"));
    expect((await reap(p!.id as string)).ok).toBe(true);
    expect(await countOf(P.one, "상추")).toBe(3);
  },
  Y118: async () => {
    const [here, hide, wp, stash, smoke] = [await entryOf("작업대 앞에 앉는다"), await entryOf("의무실에서 쉰다"), await entryOf("무기를 손질한다"), await entryOf("작업대 밑을 살핀다"), await entryOf("장터 쪽 연기를 본다")];
    const chips = async () => Object.fromEntries((await good<EntryView>("co", "w_entries", R.open)).chips[P.one]!.map((c) => [c.name, c.lock]));
    await setLv("작업대", "rest", 3);
    const c0 = await chips();
    expect([c0["작업대 앞에 앉는다"], c0["무기를 손질한다"], "의무실에서 쉰다" in c0, "작업대 밑을 살핀다" in c0]).toEqual(["작업대 — 아직 짓지 않음", "제대로 된 작업대가 필요하다.", false, false]);
    await no(() => press("co", here, P.one), stop("entry_locked"), "안 지은 시설 진입");
    await no(() => press("co", wp, P.one), stop("entry_locked"), "레벨 조건");
    await no(() => press("co", stash, P.one), NONE, "숨김 조건 = 없는 진입");
    await no(() => press("co", hide, P.one), NONE, "숨김 시설 진입");
    await setLv("작업대", "market", 2);
    const c1 = await chips();
    expect([c1["작업대 앞에 앉는다"], c1["무기를 손질한다"], c1["작업대 밑을 살핀다"]]).toEqual([null, null, null]);
    expect((await press("co", here, P.one)).ok).toBe(true);
    const last = (await good<MsgPage>("co", "w_msgs", R.open, null)).lines.at(-1)!;
    expect([last.kind, last.text, last.flow]).toEqual(["base", "[시설] 작업대 · 2레벨", expect.objectContaining({ t: "base", what: "craft" })]);
    // 고른 베이스캠프(장터)의 레벨은 마당에서도 봐요
    await putAt(R.open, await placeOf("yard"));
    expect("장터 쪽 연기를 본다" in (await chips())).toBe(true);
    // 거점을 끄면 모두 안 맞음
    await setSys({ base: false });
    expect("장터 쪽 연기를 본다" in (await chips())).toBe(false);
    await no(() => press("co", smoke, P.one), NONE, "꺼진 세계");
    await putAt(R.open, await placeOf("market"));
    await still(async () => {
      expect((await press("co", here, P.one)).ok).toBe(false);
      expect(await press("co", wp, P.one)).toEqual(stop("entry_locked"));
    });
    // 숨긴 시설의 이름은 잠긴 까닭에도 없음
    await setSys({ base: true });
    await sql`update app.w_list_items set hidden = true where id = ${await fac("작업대")}`;
    expect((await chips())["작업대 앞에 앉는다"]).toBe("지금은 사용할 수 없는 시설");
  },
  Y119: async () => {
    await put(P.one, "이름표", 1, "b-tag");
    await put(P.one, "버섯", 4, "b-mush");
    await no(() => putIn("b-tag", 1), stop("item_nogive"), "주고받기를 끈 물건");
    await no(() => putIn("b-mush", 5), stop("item_gone"), "가진 것보다 많이");
    await no(() => putIn("no-such", 1), stop("item_gone"), "없는 줄");
    await still(async () => { for (const n of [0, -1, 1.5, "1", null, 1000]) expect((await call("co", "w_store_put", R.open, P.one, "b-mush", n, key())).ok, String(n)).toBe(false); });
    // 퀘스트가 잠근 만큼
    const q = await listOf("quest", "할머니의 장부");
    await sql`update app.w_list_items set data = data || ${sql.json({ goals: [{ k: "give", x: await listOf("item", "버섯"), c: 3 }] })} where id = ${q}`;
    await press("co", await entryOf("할머니의 부탁을 듣는다"), P.one);
    await no(() => putIn("b-mush", 2), stop("item_quest"), "퀘스트가 잠금");
    expect((await sv()).mine.map((r) => [r.n, r.free, !!r.why])).toEqual([["이름표", 0, true], ["버섯", 1, false]]);
    expect(await putIn("b-mush", 1)).toEqual(OK);
    await call("co", "w_quest_quit", R.open, P.one, q, key());
    // 교환에 건 것
    expect((await call("co", "w_trade_offer", R.open, P.one, "b-mush", P.two, 3, "", key())).ok).toBe(true);
    await still(async () => expect((await putIn("b-mush", 1)).ok).toBe(false));
    await sql`delete from app.w_trades`;
    // 장착 중
    const gear = (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = 'item' and coalesce(data ->> 'slot', '') <> '' limit 1`)[0]!.id as string;
    await addBag(sql, "b-gear", P.one, gear, { n: 1, ord: 900 });
    await sql`update app.w_inventory set slot = 'e1' where id = 'b-gear'`;
    await still(async () => expect((await putIn("b-gear", 1)).ok, "장착 중").toBe(false));
    // 창고가 가득(열 칸 — 이미 한 칸에 버섯) · 같은 물건은 겹쳐서 들어가요
    await setBox({ n: 10 });
    for (let i = 0; i < 9; i++) await stock("이름표", 1);
    await put(P.one, "고철", 2, "b-scrap");
    await no(() => putIn("b-scrap", 1), stop("store_full"), "가득");
    expect(await putIn("b-mush", 1)).toEqual(OK);
    // 베이스캠프에서만
    await setBox({ where: "camp" });
    await putAt(R.open, await placeOf("yard"));
    await no(() => putIn("b-mush", 1), stop("store_camp"), "마당에서 넣기");
    await no(async () => takeOut((await box())[0]!.id, 1), stop("store_camp"), "마당에서 꺼내기");
    expect((await sv()).why).toBeTruthy();
    await putAt(R.open, await placeOf("market"));
    expect(await putIn("b-mush", 1)).toEqual(OK);
    await setBox({});
    await putAt(R.open, await placeOf("yard"));
    expect(await putIn("b-mush", 1), "어디서나").toEqual(OK);
  },
  Y120: async () => {
    const id = await stock("고철", 3);
    await no(() => takeOut("no-such", 1), stop("store_gone"), "없는 것");
    await no(() => takeOut(id, 4), stop("store_gone"), "있는 수보다 많이");
    await no(() => takeOut(id, 1, { char: P.two }), FORBID, "남의 캐릭터");
    await no(() => takeOut(id, 1, { who: "member1", char: null }), FORBID, "GM 모드");
    await still(async () => {
      expect((await takeOut(id, 1, { room: R.gm })).ok, "방에 없음").toBe(false);
      expect((await takeOut(id, 1, { who: "guest" })).ok, "구경꾼").toBe(false);
      expect((await takeOut(id, 1, { who: "member1" })).ok, "GM이 남의 캐릭터로").toBe(false);
      expect((await takeOut(id, 1, { who: "world_only", char: P.dead })).ok, "사망").toBe(false);
    });
    await setRules({ bag: 1 });
    await put(P.one, "사탕", 1);
    await no(() => takeOut(id, 1), stop("no_room"), "가방이 가득");
    await setRules({ bag: 10 });
    await setSys({ storage: false });
    await no(() => takeOut(id, 1), stop("store_off"), "꺼짐");
    expect(await store()).toEqual(stop("store_off"));
    await setSys({ storage: true });
    // 다른 세계의 창고 줄
    await sql`insert into app.w_storage (id, world_id, item_id, n) values ('s-shut', ${W.closed}, ${await listOf("item", "고철")}, 1)`;
    await no(() => takeOut("s-shut", 1), stop("store_gone"), "다른 세계");
    expect(await takeOut(id, 2)).toEqual(OK);
    expect([await countOf(P.one, "고철"), (await box()).map((r) => r.n)]).toEqual([2, [1]]);
    // 줄은 그 사람과 GM에게만 · 기록은 참여자 모두가 창고에서
    expect([(await texts("co")).at(-1), (await texts("member1")).at(-1)]).toEqual(["하나 — 공동 창고에서 고철 2개 꺼냄", "하나 — 공동 창고에서 고철 2개 꺼냄"]);
    expect(JSON.stringify(await texts("co2"))).not.toContain("공동 창고");
    expect((await sv("co2", P.two)).log.map((l) => [l.who, l.k, l.items])).toEqual([["하나", "take", [{ n: "고철", c: 2 }]]]);
  },
  Y197: async () => {
    const [a, b] = [await stock("고철", 3), await stock("천 조각", 2)];
    const [keyCat] = await sql`select x ->> 'id' as id from app.w_world_private p, jsonb_array_elements(coalesce(p.rules -> 'lists' -> 'cats', '[]'::jsonb)) x where p.world_id = ${W.guest} and x ->> 'm' = 'key'`;
    await setList("item", "이름표", { cat: keyCat?.id ?? "c4" });
    const k = await stock("이름표", 1);
    await no(() => dropBox([{ id: "no-such", n: 1 }]), stop("store_gone"), "없는 것");
    await no(() => dropBox([{ id: a, n: 4 }]), stop("store_gone"), "있는 수보다 많이");
    await no(() => dropBox([{ id: a, n: 1 }, { id: k, n: 1 }]), stop("item_key"), "하나가 중요 아이템");
    await no(() => dropBox([{ id: a, n: 1 }], { char: P.two }), FORBID, "남의 캐릭터");
    await still(async () => {
      for (const bad of [[], null, "x", [{ id: a }], [{ id: a, n: 0 }], [{ id: a, n: 1.5 }], [{ id: a, n: 1 }, { id: a, n: 1 }], [{ id: a, n: 1 }, 3]]) expect((await dropBox(bad)).ok, JSON.stringify(bad)).toBe(false);
      expect((await dropBox([{ id: a, n: 1 }], { room: R.gm })).ok, "방에 없음").toBe(false);
      expect((await dropBox([{ id: a, n: 1 }], { who: "guest" })).ok, "구경꾼").toBe(false);
      expect((await dropBox([{ id: a, n: 1 }], { who: "member1", char: null })).ok, "GM 모드").toBe(false);
    });
    // 꺼내기에 승인을 받는 세계 — 참여자는 버리기도 안 돼요
    await setBox({ take: "gm" });
    await no(() => dropBox([{ id: a, n: 1 }]), stop("store_drop_gm"), "승인이 필요한 창고");
    await setBox({ where: "camp" });
    await putAt(R.open, await placeOf("yard"));
    await no(() => dropBox([{ id: a, n: 1 }]), stop("store_camp"), "마당에서");
    await setBox({});
    await setSys({ storage: false });
    await no(() => dropBox([{ id: a, n: 1 }]), stop("store_off"), "꺼짐");
    await setSys({ storage: true });
    // 여러 줄 · 일부만 — 기록에 버린 사람이 남아요 · 가방은 그대로
    expect(await dropBox([{ id: a, n: 2 }, { id: b, n: 2 }])).toEqual(OK);
    expect([(await box()).map((r) => [r.name, r.n]), await countOf(P.one, "고철")]).toEqual([[["고철", 1], ["이름표", 1]], 0]);
    expect((await sv("co2", P.two)).log.map((l) => [l.who, l.k, l.items])).toEqual([["하나", "drop", [{ n: "고철", c: 2 }, { n: "천 조각", c: 2 }]]]);
    expect((await sv()).rows.map((r) => [r.n, r.lock])).toEqual([["고철", ""], ["이름표", "key"]]);
    expect([(await texts("co")).at(-1), JSON.stringify(await texts("co2")).includes("공동 창고")]).toEqual(["하나 — 공동 창고의 고철 ×2 · 천 조각 ×2 버림", false]);
  },
  R59: async () => {
    const id = await stock("고철", 1);
    const got = await atOnce([() => dropBox([{ id, n: 1 }]), () => takeOut(id, 1, { who: "co2", char: P.two })]);
    expect(got.filter((r) => r.ok).length).toBe(1);
    expect([await box(), await countOf(P.two, "고철")]).toEqual([[], got[1]!.ok ? 1 : 0]);
    const two = await stock("고철", 5);
    const same = key();
    expect((await atOnce([() => dropBox([{ id: two, n: 2 }], { key: same }), () => dropBox([{ id: two, n: 2 }], { key: same })])).every((r) => r.ok)).toBe(true);
    expect((await box()).map((r) => r.n)).toEqual([3]);
  },
  Y121: async () => {
    await setLv("작업대", "market", 2);
    await put(P.one, "천 조각", 1, "b-cloth");
    const again = async () => {
      expect(await build("의무실")).toEqual(ASKED);
      return (await askId())!;
    };
    const a = await again();
    // 부탁하는 동안 아무것도 안 나감 · 하나에 부탁 하나 · 방 모두에게 보임
    expect([await countOf(P.one, "천 조각"), await money(P.one), await lvs()]).toEqual([1, 50, { "작업대@장터": 2 }]);
    await no(() => build("의무실"), stop("ask_wait"), "이미 부탁함");
    expect((await face("의무실", "co2", P.two)).ask).toBe("하나");
    expect((await texts("co2")).at(-1)).toBe("[승인] 하나 — 의무실 건설 요청");
    // 비용은 GM의 덧칸에만(다른 참여자 · 부탁한 사람의 줄에는 없음)
    expect(JSON.stringify((await good<MsgPage>("member1", "w_msgs", R.open, null)).lines.at(-1))).toContain("비용: 천 조각 ×1 + 5코인 · 요청한 캐릭터의 가방에서");
    for (const who of ["co", "co2"] as const) expect(JSON.stringify((await good<MsgPage>(who, "w_msgs", R.open, null)).lines.at(-1)), who).not.toMatch(/비용/);
    expect((await sql`select count(*)::int as n from app.notifications where kind = 'w_ask' and to_id = ${PERSON_ID.member1!}`)[0]!.n).toBe(1);
    // GM 아닌 사람의 승인 · 거절 · 남의 부탁 취소
    await still(async () => {
      for (const act of ["ok", "no"]) for (const who of ["co", "co2", "guest", "owner"] as const) expect((await answer(who, a, act)).ok, `${who} ${act}`).toBe(false);
      for (const who of ["co2", "guest", "owner"] as const) expect((await answer(who, a, "cancel")).ok, who).toBe(false);
      expect(await answer("member1", "no-such", "ok")).toEqual(NONE);
      expect((await answer("member1", a, "yes")).ok).toBe(false);
    });
    // 그사이 비용이 모자라짐 = 거절 · 부탁은 그대로 — 채워지면 승인
    await setState(P.one, { money: 1 });
    await no(() => answer("member1", a, "ok"), stop("base_cost"), "비용");
    await setState(P.one, { money: 5 });
    expect(await answer("member1", a, "ok")).toEqual(did("ok"));
    expect([await countOf(P.one, "천 조각"), await money(P.one), await lvs(), await cardSt(a), await askId()]).toEqual([0, 0, { "의무실@장터": 1, "작업대@장터": 2 }, "ok", undefined]);
    await no(() => answer("member1", a, "ok"), stop("ask_gone"), "이미 답함");
    // 거절 · 취소 = 그대로
    const reset = async () => {
      await sql`delete from app.w_facility_levels where facility_id = ${await fac("의무실")}`;
      await setState(P.one, { money: 50 });
      await empty(P.one);
      await put(P.one, "천 조각", 1);
    };
    await reset();
    for (const [who, act] of [["member1", "no"], ["co", "cancel"]] as const) {
      const id = await again();
      expect(await answer(who, id, act)).toEqual(did(act));
      expect([await cardSt(id), await countOf(P.one, "천 조각"), await money(P.one), await askId()]).toEqual([act, 1, 50, undefined]);
    }
    // 그사이 다른 사람이 지음 · 장소가 바뀜 = 저절로 취소
    const b = await again();
    await setLv("의무실", "market", 1);
    expect(await answer("member1", b, "ok")).toEqual(did("void"));
    expect([await cardSt(b), await countOf(P.one, "천 조각")]).toEqual(["void", 1]);
    await reset();
    const c = await again();
    await putAt(R.open, await placeOf("rest"));
    expect(await answer("member1", c, "ok")).toEqual(did("void"));
    expect(await countOf(P.one, "천 조각")).toBe(1);
    await putAt(R.open, await placeOf("market"));
    // 부탁한 뒤 시설이 목록에서 지워짐 — 카드만 남은 것은 눌러 보면 저절로 취소로
    await sql`delete from app.w_asks`;
    expect([await answer("co", c, "cancel"), await cardSt(c)].slice(1)).toEqual(["void"]);
    const e = await again();
    await sql`delete from app.w_asks`;
    expect(await answer("member1", e, "ok")).toEqual(did("void"));
    expect(await cardSt(e)).toBe("void");
    // 방을 떠나면 저절로 취소
    const d = await again();
    await good("member1", "w_room_chars", R.open, { remove: [P.one] }, key());
    expect([await cardSt(d), await askId()]).toEqual(["void", undefined]);
  },
  "Y9-store": async () => {
    await put(P.one, "이름표", 1, "b-tag");
    await no(() => putIn("b-tag", 1), stop("item_nogive"), "주고받기를 끈 물건");
    expect((await sv()).mine[0]).toMatchObject({ n: "이름표", free: 0, why: "양도 불가 물건 — 넣기 불가" });
  },
  R33: async () => {
    // 같은 방
    await put(P.one, "고철", 2);
    await put(P.two, "고철", 2);
    const both = await Promise.all([build("작업대"), build("작업대", { who: "co2", char: P.two })]);
    expect(both.filter((r) => r.ok), JSON.stringify(both)).toHaveLength(1);
    expect(both.filter((r) => !r.ok)).toEqual([stop("base_cost")]);
    expect([await lvs(), (await countOf(P.one, "고철")) + (await countOf(P.two, "고철"))]).toEqual([{ "작업대@장터": 1 }, 2]);
    // 서로 다른 방 — 늦은 쪽은 다음 레벨의 비용으로 다시 셈
    for (const c of [P.one, P.two]) { await empty(c); await put(c, "나무판자", 2); await put(c, "고철", 3); }
    await putAt(R.gm, await placeOf("market"));
    const two = await atOnce([() => build("작업대", { room: R.open }), () => build("작업대", { who: "co2", char: P.two, room: R.gm })]);
    expect(two.map((r) => r.ok), JSON.stringify(two)).toEqual([true, true]);
    expect([await lvs(), (await countOf(P.one, "나무판자")) + (await countOf(P.two, "나무판자")), (await countOf(P.one, "고철")) + (await countOf(P.two, "고철")), (await money(P.one)) + (await money(P.two))]).toEqual([{ "작업대@장터": 3 }, 0, 3, 90]);
  },
  R34: async () => {
    await setBox({ n: 10 });
    await putAt(R.gm, await placeOf("market"));
    for (let i = 0; i < 9; i++) await stock("이름표", 1);
    await put(P.one, "고철", 1, "b-a");
    await put(P.two, "버섯", 1, "b-b");
    const both = await atOnce([() => putIn("b-a", 1), () => putIn("b-b", 1, { who: "co2", char: P.two, room: R.gm })]);
    expect(both.filter((r) => r.ok), JSON.stringify(both)).toHaveLength(1);
    expect(both.filter((r) => !r.ok)).toEqual([stop("store_full")]);
    expect((await box()).length).toBe(10);
    // 꺼내기와 거점 비용이 겹침
    await sql`delete from app.w_storage`;
    const id = await stock("고철", 3);
    const got = await atOnce([() => takeOut(id, 2), () => build("작업대", { who: "co2", char: P.two, room: R.gm, pay: "box" })]);
    expect(got.filter((r) => r.ok), JSON.stringify(got)).toHaveLength(1);
    expect((await box()).map((r) => r.n)).toEqual([1]);
    expect(Object.keys(await lvs()).length + ((await countOf(P.one, "고철")) >= 2 ? 1 : 0)).toBeGreaterThanOrEqual(1);
  },
  "R13-store": async () => {
    const id = await stock("고철", 1);
    const two = await atOnce([() => takeOut(id, 1), () => takeOut(id, 1, { who: "co2", char: P.two, room: R.gm })]);
    expect(two.filter((r) => r.ok), JSON.stringify(two)).toHaveLength(1);
    expect(two.filter((r) => !r.ok)).toEqual([stop("store_gone")]);
    expect([(await countOf(P.one, "고철")) + (await countOf(P.two, "고철")), await box()]).toEqual([1, []]);
  },
  "R15-base": async () => {
    await rich();
    const k = key();
    expect(await Promise.all([1, 2].map(() => build("작업대", { key: k })))).toEqual([OK, OK]);
    expect([await lvs(), await countOf(P.one, "고철")]).toEqual([{ "작업대@장터": 1 }, 18]);
  },
  "R15-store": async () => {
    await put(P.one, "고철", 5, "b-s");
    const [k1, k2, k3] = [key(), key(), key()];
    expect(await Promise.all([1, 2].map(() => putIn("b-s", 2, { key: k1 })))).toEqual([OK, OK]);
    expect([await countOf(P.one, "고철"), (await box()).map((r) => r.n)]).toEqual([3, [2]]);
    const id = (await box())[0]!.id;
    expect([await takeOut(id, 1, { key: k2 }), await takeOut(id, 1, { key: k2 })]).toEqual([OK, OK]);
    expect([await countOf(P.one, "고철"), (await box()).map((r) => r.n)]).toEqual([4, [1]]);
    await setBox({ take: "gm" });
    await takeOut(id, 1);
    const a = (await askId())!;
    expect([await answer("member1", a, "ok", k3), await answer("member1", a, "ok", k3)]).toEqual([did("ok"), did("ok")]);
    expect([await countOf(P.one, "고철"), await box()]).toEqual([5, []]);
  },
};

describe("정답지 — W7-②(거점 · 공동 창고) · W9-②-다 확인 고침(창고에서 바로 버리기)", () => {
  for (const l of SHEET.filter((x) => x.since === "W7-2" || x.since === "W9-2d")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("장면 15 — 거점 · 공동 창고", () => {
  it("장면 15: 베이스캠프마다 레벨이 따로 · 거점창은 지금 보는 방의 것만 · 공동 창고는 어디서나 · 시설 효과는 거기 있는 사람만", async () => {
    expect((await press("co", await entryOf("건축 자재를 챙긴다"), P.one)).ok).toBe(true);
    expect([await countOf(P.one, "고철"), await countOf(P.one, "나무판자"), await money(P.one)]).toEqual([8, 10, 80]);
    expect(await build("작업대")).toEqual(OK);
    expect(await build("작업대")).toEqual(OK);
    await putAt(R.duo, await placeOf("rest"));
    // 같은 캐릭터라도 보는 방의 베이스캠프 것
    expect([(await face("작업대")).lv, (await face("작업대", "co", P.one, R.duo)).lv, (await bv("co", P.one, R.duo)).place]).toEqual([2, 0, "쉼터"]);
    expect((await bv("co", P.one, R.duo)).facs.map((f) => f.n)).toEqual(["작업대", "텃밭", "의무실", "화로"]);
    expect(await build("작업대", { room: R.duo })).toEqual(OK);
    expect(await lvs()).toEqual({ "작업대@장터": 2, "작업대@쉼터": 1 });
    // 창고는 어느 방에서나 같은 것
    const plank = (await sv()).mine.find((r) => r.n === "나무판자")!;
    expect(await putIn(plank.id, 3)).toEqual(OK);
    expect((await sv("co", P.one, R.duo)).rows.map((r) => [r.n, r.c])).toEqual([["나무판자", 3]]);
    // 화로 = 공동 창고에서만 냄 · 기록에 남음
    await no(() => build("화로", { room: R.duo }), stop("base_pay"), "가방에서는 못 냄");
    expect(await build("화로", { room: R.duo, pay: "box" })).toEqual(OK);
    expect((await sv("co2", P.two)).log.map((l) => [l.who, l.k, l.fac])).toEqual([["하나", "pay", "화로"], ["하나", "put", ""]]);
    // 시설 효과(가장 좋은 등급 확률 +5): 장터에 있는 두울의 제작창에는 걸리고, 다른 방(장소 없음)에서는 안 걸려요
    const best = async (room: string) => (await good<CraftView>("co2", "w_craft", P.two, room)).recipes.find((r) => r.n === "만두 빚기")!.grade!.rows.at(-1)!.p;
    expect((await best(R.open)) - (await best(R.gm))).toBe(5);
  });
  it("시설이 숨겨지거나 장소 종류가 바뀌면 효과 · 레벨이 멈추고, 되돌리면 그대로예요", async () => {
    await setLv("작업대", "market", 2);
    const f = await fac("작업대");
    await sql`update app.w_list_items set hidden = true where id = ${f}`;
    expect((await bv()).facs.map((x) => x.n)).toEqual(["텃밭", "의무실"]);
    await sql`update app.w_list_items set hidden = false where id = ${f}`;
    await sql`update app.w_places set kind = 'normal' where id = ${await placeOf("market")}`;
    expect((await bv()).place).toBeNull();
    // 레벨을 보는 것 모두 0으로 — 레시피 · 진입 · 시설 효과
    await put(P.one, "고철", 3);
    expect(await call("co", "w_craft_make", R.open, P.one, await listOf("recipe", "칼날 갈기"), key())).toEqual(stop("craft_fac"));
    expect(await press("co", await entryOf("무기를 손질한다"), P.one)).toEqual(stop("entry_locked"));
    expect((await good<CraftView>("co2", "w_craft", P.two, R.open)).recipes.find((r) => r.n === "만두 빚기")!.grade!.rows.at(-1)!.p).toBe((await good<CraftView>("co2", "w_craft", P.two, R.gm)).recipes.find((r) => r.n === "만두 빚기")!.grade!.rows.at(-1)!.p);
    await sql`update app.w_places set kind = 'camp' where id = ${await placeOf("market")}`;
    expect((await face("작업대")).lv).toBe(2);
  });
  it("GM의 자기 캐릭터는 부탁 없이 바로 지어요 · 꺼내요 · 부탁은 한 캐릭터에 다섯까지", async () => {
    await addChar(sql, { id: "p-gm", owner: PERSON_ID.member1!, name: "지엠이", world: W.guest });
    await sql`insert into app.w_room_chars (room_id, character_id, added_at) values (${R.open}, 'p-gm', now())`;
    await setState("p-gm", { money: 50 });
    await setLv("작업대", "market", 2);
    await put("p-gm", "천 조각", 1);
    expect(await build("의무실", { who: "member1", char: "p-gm" })).toEqual(OK);
    await setBox({ take: "gm" });
    const id = await stock("고철", 9);
    expect(await takeOut(id, 1, { who: "member1", char: "p-gm" })).toEqual(OK);
    for (let i = 0; i < 5; i++) expect(await takeOut(id, 1), String(i)).toEqual(ASKED);
    await no(() => takeOut(id, 1), stop("ask_many"), "여섯째");
    // 다 꺼내 가서 모자라지면 저절로 취소 · 가방이 가득이면 부탁은 그대로
    const a = (await askId())!;
    await setRules({ bag: 1 });
    await put(P.one, "사탕", 1);
    await no(() => answer("member1", a, "ok"), stop("to_full"), "부탁한 사람의 가방이 가득");
    await setRules({ bag: 10 });
    await sql`delete from app.w_storage`;
    expect(await answer("member1", a, "ok")).toEqual(did("void"));
  });
  it("다시 심는 연습실 — [장소 연습실 열기]를 다시 눌러도 지어 둔 레벨 · 창고는 그대로", async () => {
    await setLv("작업대", "market", 2);
    await stock("고철", 3);
    await good("member1", "w_lab", R.open, "places", null, key());
    expect([await lvs(), (await box()).map((r) => r.n)]).toEqual([{ "작업대@장터": 2 }, [3]]);
  });
  it("세계에서 나가면 창고에 넣은 것 · 지은 것은 남고 부탁은 취소 · 세계를 지우면 다 같이", async () => {
    const n = async () => (await Promise.all(["w_facility_levels", "w_storage", "w_storage_log", "w_asks"].map(async (t) => Number((await sql.unsafe(`select count(*)::int as n from app.${t}`))[0]!.n))));
    await setLv("작업대", "market", 1);
    await put(P.one, "고철", 3, "b-s");
    await putIn("b-s", 2);
    await setBox({ take: "gm" });
    await takeOut((await box())[0]!.id, 1);
    const a = (await askId())!;
    expect(await n()).toEqual([1, 1, 1, 1]);
    await good("co", "w_leave", W.guest, key());
    expect([await n(), await cardSt(a)]).toEqual([[1, 1, 1, 0], "void"]);
    await sql`delete from app.w_worlds where id = ${W.guest}`;
    expect(await n()).toEqual([0, 0, 0, 0]);
  });
});

describe("세계 설정 — 공동 창고", () => {
  it("GM만 저장 · 서버가 다시 검사 · 칸을 줄여도 든 것은 그대로고 꺼낼 수 있어요 · 다른 규칙은 그대로", async () => {
    const g = (await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!;
    const save = (who: Person, boxSet: unknown) => call(who, "w_save", W.guest, { boxSet: { from: g.boxSet, to: boxSet } }, key());
    expect(g.boxSet).toEqual({ n: 50, where: "any", take: "all" });
    const next = { n: 10, where: "camp", take: "gm" };
    for (const who of ["co", "co2", "owner", "guest"] as const) expect((await save(who, next)).ok, who).toBe(false);
    for (const x of [{ ...next, n: 5 }, { ...next, n: 15 }, { ...next, n: 9999 }, { ...next, where: "x" }, { ...next, take: "" }, { ...next, x: 1 }, null]) expect((await save("member1", x)).ok, JSON.stringify(x)).toBe(false);
    for (let i = 0; i < 12; i++) await stock("이름표", 1);
    expect((await save("member1", next)).ok).toBe(true);
    const v = await sv();
    expect([v.slots, v.where, v.take, v.rows.length]).toEqual([10, "camp", "gm", 12]);
    expect((await rules()).sys).toMatchObject({ base: true, storage: true });
    await setBox({ n: 10 });
    expect(await takeOut(v.rows[0]!.id, 1)).toEqual(OK);
  });
});
