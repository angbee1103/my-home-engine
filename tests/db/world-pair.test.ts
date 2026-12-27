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
import { HEAL_SET_0 } from "@/lib/world/battleSet";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { BondView, EntryView, MsgPage, PlayView } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { addChar } from "../seed/charSeed";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { B, eff, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { MIGRATIONS, connect, rolledBack } from "./helpers";
import { fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W8-③-가 "페어 · 협동 스킬"(D11-W8-3).
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2) · 세엣(world_only — 여기서는 살려 둬요). 주사위는 늘 가장 큰 수예요.
 * 협동 스킬 셋: 겹친 숨(두 명 · 유대 30 · 적 전체 5 + 유대 · 체력 10 · 전투당 1회) · 발맞춤(두 명 · 유대 0 · 공격값 +4 2턴 · 하루 1번) · 둥글게(세 명 이상 · 유대 20 · 체력 = 스탯 합 · 무제한). 적 = 곰(체력 500 · 공격 1) 하나.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const FORBID = { ok: false, error: "forbidden" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const NO = expect.objectContaining({ ok: false });
const C = { breath: "cp-breath", step: "cp-step", ring: "cp-ring" } as const;
const E = { boar: "en-boar" } as const;
const ENTRY = "e-fight";
const BLOCK = "bt1";
let seq = 0;
const key = () => `t-btl${String(++seq).padStart(16, "0")}`;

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
const setSys = async (o: Record<string, boolean>) => setRules({ sys: { ...((await rules()).sys as object), ...o } });
const hp = async (char: string) => Number((await sql`select hp from app.w_char_state where character_id = ${char}`)[0]?.hp ?? 100);
const setHp = (char: string, n: number) => sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${char}, ${W.guest}, ${n}, 0, 100, 0) on conflict (character_id) do update set hp = ${n}`;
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
const lastCard = async (who: Person = "co"): Promise<BattleCard> => (await msgs(who)).flatMap((l) => (l.flow?.t === "battle" ? [l.flow] : [])).at(-1)!;
const said = async () => [...(await lastCard()).prev, ...(await lastCard()).res].map((l) => l.t).join("\n");
/** 맺기 — 신청하고 수락까지 */
const order = (x: string, y: string) => (x < y ? [x, y] : [y, x]) as [string, string];
const pair = (who: Person, char: string, mate: string, what: string, k = key()) => call(who, "w_pair", char, mate, what, k);
const tie = async (x: string, y: string) => { const [a, b] = order(x, y); await sql`insert into app.w_pairs (world_id, a, b, from_char, at) values (${W.guest}, ${a}, ${b}, ${a}, now())`; };
const setBond = async (x: string, y: string, n: number) => { const [a, b] = order(x, y); await sql`insert into app.w_bonds (world_id, a, b, n) values (${W.guest}, ${a}, ${b}, ${n}) on conflict (a, b) do update set n = ${n}`; };
const pairs = async () => (await sql`select a, b, from_char, at is not null as ok from app.w_pairs order by a, b`).map((r) => [r.a, r.b, r.from_char, r.ok]);
const pv = async (who: Person) => (await good<PlayView>(who, "w_play", W.guest)).pair;
const coop = (id: string, ...mates: string[]): BattleAct => ({ t: "coop", id, with: mates, to: [], foes: [] });
const mine = async (who: Person, char: string) => (await view(who)).battle?.mine.find((m) => m.id === char);
const HIT: BattleAct = { t: "hit", foe: null };
/** 바뀐 것이 없나 */
async function no(r: () => Promise<unknown>, want: unknown, why: string): Promise<void> {
  const shot = async () => JSON.stringify([
    await sql`select * from app.w_pairs order by a, b`, await sql`select k, n from app.w_counters order by 1`,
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
  await sql`update app.w_characters set body = 'ok' where id = ${P.dead}`;
  for (const c of [P.one, P.two, P.dead]) await setHp(c, 100);
  const num = (v: number) => [{ sign: 1, kind: "num", v }];
  await list(E.boar, "enemy", "곰", { hp: 500, atk: num(1), atkN: 1 });
  await list(C.breath, "coop_skill", "겹친 숨", { d: "숨을 맞춰요", ppl: "2", bond: 30, eff: [{ ...eff("aoe", 5), tg: "foes", parts: [...num(5), { sign: 1, kind: "bond", v: 0 }] }], cnt: "bat", cost: "bar", costB: "hp", costN: 10 });
  await list(C.step, "coop_skill", "발맞춤", { d: "", ppl: "2", bond: 0, eff: [{ ...eff("atk", 4), dur: "turn", durN: 2 }], cnt: "day", cntN: 1, cost: "none" });
  await list(C.ring, "coop_skill", "둥글게", { d: "", ppl: "3", bond: 20, eff: [{ ...eff("hp", 0), parts: [{ sign: 1, kind: "stat", v: "s1", who: "sum" }] }], cnt: "inf", cost: "none" });
  await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values (${ENTRY}, ${W.guest}, null, '숲길', 'act', 1, '{}')`;
  await setFight([{ n: E.boar, c: "1" }]);
  await setSys({ bond: true, pair: true });
});
afterAll(async () => {
  env.clear();
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  Y175: async () => {
    // 남의 캐릭터로(다섯 가지 일 모두) · 참여자가 아닌 사람
    for (const who of peopleOf(line("Y175"))) for (const what of ["ask", "yes", "no", "cancel", "end"]) await no(() => pair(who, who === "co2" ? P.one : who === "co" ? P.two : P.one, P.dead, what), NO, `${who} ${what}`);
    // 자기 자신 · 다른 세계 · 없는 캐릭터 · 모르는 일
    await no(() => pair("co", P.one, P.one, "ask"), NO, "자기 자신");
    for (const x of [P.shut, "no-such"]) await no(() => pair("co", P.one, x, "ask"), expect.objectContaining({ error: "notfound" }), x);
    await no(() => pair("co", P.one, P.two, "steal"), NO, "모르는 일");
    // 사망한 캐릭터와 · 사망한 내 캐릭터로
    await sql`update app.w_characters set body = 'dead' where id = ${P.dead}`;
    await no(() => pair("co", P.one, P.dead, "ask"), stop("target_gone"), "사망한 상대");
    await no(() => pair("world_only", P.dead, P.one, "ask"), stop("char_dead"), "사망한 나");
    // 없는 신청에 대답 · 받은 신청을 내가 취소 · 보낸 신청을 내가 수락
    for (const what of ["yes", "no", "cancel", "end"]) await no(() => pair("co", P.one, P.two, what), stop("pair_gone"), what);
    await good("co", "w_pair", P.one, P.two, "ask", key());
    await no(() => pair("co", P.one, P.two, "yes"), stop("pair_gone"), "내 신청을 내가 수락");
    await no(() => pair("co2", P.two, P.one, "cancel"), stop("pair_gone"), "받은 신청을 취소");
    await no(() => pair("co", P.one, P.two, "ask"), stop("late"), "두 번 신청");
  },
  Y176: async () => {
    await setRules({ pair: { n: 1, coop: "pair" } });
    await tie(P.one, P.two);
    await no(() => pair("co", P.one, P.dead, "ask"), stop("pair_full"), "내 칸이 참");
    // 받은 신청은 칸을 안 쓰지만, 찬 채로는 수락이 안 돼요
    await good("world_only", "w_pair", P.dead, P.one, "ask", key());
    await no(() => pair("co", P.one, P.dead, "yes"), stop("pair_full"), "찬 채로 수락");
    // 보낸 신청도 칸을 써요
    await sql`delete from app.w_pairs`;
    await good("co", "w_pair", P.one, P.two, "ask", key());
    await no(() => pair("co", P.one, P.dead, "ask"), stop("pair_full"), "보낸 신청도 한 칸");
    // GM이 칸을 줄이면 이미 맺은 것은 남고, 넘치게 만드는 수락만 막혀요
    await setRules({ pair: { n: 2, coop: "pair" } });
    await good("co", "w_pair", P.one, P.dead, "ask", key());
    await good("co2", "w_pair", P.two, P.one, "yes", key());
    await setRules({ pair: { n: 1, coop: "pair" } });
    await no(() => pair("world_only", P.dead, P.one, "yes"), stop("pair_full_to"), "줄인 뒤 상대의 칸");
    expect((await pairs()).filter((p) => p[3]).length).toBe(1);
    // 전투 중 — 신청 · 수락 · 풀기는 막히고, 거절 · 취소는 돼요
    await setRules({ pair: { n: 3, coop: "pair" } });
    await good("co2", "w_pair", P.two, P.dead, "ask", key());
    expect((await press()).ok).toBe(true);
    await no(() => pair("co", P.one, P.two, "end"), stop("pair_busy"), "전투 중 풀기");
    await no(() => pair("world_only", P.dead, P.one, "yes"), stop("pair_busy"), "전투 중 수락");
    await good("world_only", "w_pair", P.dead, P.one, "no", key());
    await good("co2", "w_pair", P.two, P.dead, "cancel", key());
    await no(() => pair("co2", P.two, P.dead, "ask"), stop("pair_busy"), "전투 중 신청");
    await good("member1", "w_run_end", R.open, key());
    // 끈 세계 · 완결한 세계
    await setSys({ pair: false });
    for (const what of ["ask", "end"]) await no(() => pair("co", P.one, P.two, what), stop("pair_off"), `끈 세계 ${what}`);
    expect(await pv("co")).toBeNull();
    await setSys({ pair: true });
    await sql`update app.w_worlds set status = 'done' where id = ${W.guest}`;
    await no(() => pair("co", P.one, P.two, "end"), stop("world_done"), "완결한 세계");
  },
  Y177: async () => {
    await good("co", "w_pair", P.one, P.two, "ask", key());
    const ask = { from: P.one, to: P.two };
    expect([(await pv("co"))!.asks, (await pv("co2"))!.asks]).toEqual([[ask], [ask]]);
    for (const who of peopleOf(line("Y177"))) expect((await pv(who))?.asks ?? [], who).toEqual([]);
    // 표를 그 사람으로 직접 읽어도
    const rows = async (id: string | null) => sql.begin(async (tx) => { await tx`select set_config('app.viewer_id', ${id ?? ""}, true)`; await tx`set local role app_reader`; return (await tx`select * from app.w_pairs`).length; });
    for (const who of peopleOf(line("Y177"))) expect(await rows(who === "guest" ? null : PERSON_ID[who as keyof typeof PERSON_ID]), who).toBe(0);
    expect([await rows(PERSON_ID.co), await rows(PERSON_ID.co2)]).toEqual([1, 1]);
    // 실시간 — 두 사람의 채널에만 · 번호도 이름도 안 실어요
    const sent = await sentAll(sql);
    expect(sent.length).toBeGreaterThan(0);
    for (const s of sent) expect([s.topic.endsWith(`:c:${P.one}`) || s.topic.endsWith(`:c:${P.two}`), s.event, Object.keys(s.payload).filter((k) => k !== "id")]).toEqual([true, "room", []]);
    // 진짜 Supabase는 보낸 글마다 스스로 메시지 번호(id)를 붙여요 — 그 번호가 두 캐릭터를 가리키지는 않아야 해요
    for (const s of sent) for (const c of [P.one, P.two]) expect(JSON.stringify(s.payload).includes(c)).toBe(false);
    // 대화방에는 아무 줄도 없어요 · 알림은 받은 사람에게만 · 이름은 안 적어요
    expect((await sql`select 1 from app.w_messages where body like '%페어%'`).length).toBe(0);
    expect((await sql`select to_id, what from app.notifications where kind = 'w_pair'`).map((n) => [n.to_id, n.what])).toEqual([[PERSON_ID.co2, "asked"]]);
    // 백업 파일에도 0
    const cut = (await sql.begin("isolation level repeatable read read only", (tx) => takeSnapshot(tx))) as unknown as { data: Record<string, unknown[]> };
    expect(cut.data.w_pairs).toEqual([]);
    // 맺으면 모두가 봐요
    await good("co2", "w_pair", P.two, P.one, "yes", key());
    for (const who of ["co", "guest", "member1", "world_only"] as const) expect(await pv(who), who).toMatchObject({ all: [order(P.one, P.two)], asks: [] });
    expect((await sql`select to_id, what from app.notifications where kind = 'w_pair' and read_at is null`).map((n) => [n.to_id, n.what])).toEqual([[PERSON_ID.co, "made"]]);
  },
  Y178: async () => {
    await setRules({ heal: { ...HEAL_SET_0, hp: { ...HEAL_SET_0.hp, who: "pair" } } });
    for (const c of [P.one, P.two]) await setHp(c, 50);
    for (const to of [P.two, P.one]) await no(() => call("co", "w_heal", R.open, P.one, "hp", to, 0, key()), stop("heal_pair"), to);
    await press();
    for (const to of [P.two, P.one]) await no(() => act("co", P.one, { t: "heal", k: "hp", to, lv: 0 }), stop("bad_pick"), `전투 ${to}`);
    expect((await mine("co", P.one))!.heals.find((h) => h.k === "hp")!.to).toEqual([]);
    await good("member1", "w_run_end", R.open, key());
    // 페어면 돼요(그래도 나 자신은 안 됨) · 페어를 끈 세계는 누구나
    await tie(P.one, P.two);
    expect((await call("co", "w_heal", R.open, P.one, "hp", P.two, 0, key())).ok).toBe(true);
    expect(await hp(P.two)).toBeGreaterThan(50);
    await no(() => call("co", "w_heal", R.open, P.one, "hp", P.one, 0, key()), stop("heal_pair"), "나 자신");
    await press();
    expect((await mine("co", P.one))!.heals.find((h) => h.k === "hp")!.to).toEqual([P.two]);
    expect((await act("co", P.one, { t: "heal", k: "hp", to: P.two, lv: 0 })).ok).toBe(true);
    await good("member1", "w_run_end", R.open, key());
    await setSys({ pair: false });
    expect((await call("co", "w_heal", R.open, P.one, "hp", P.one, 0, key())).ok).toBe(true);
  },
  Y179: async () => {
    await press();
    // 유대가 모자람 · 페어가 아님 · 혼자 · 나와 나 · 이 전투에 없는 사람 · 사람 수 · 없는 스킬
    await tie(P.one, P.two);
    await no(() => act("co", P.one, coop(C.breath, P.two)), stop("bad_pick"), "유대 모자람");
    await setBond(P.one, P.two, 40);
    await setBond(P.one, P.dead, 40);
    await no(() => act("co", P.one, coop(C.breath, P.dead)), stop("bad_pick"), "페어가 아님");
    await no(() => act("co", P.one, coop(C.breath)), NO, "혼자");
    await no(() => act("co", P.one, coop(C.breath, P.one)), stop("bad_pick"), "나와 나");
    await no(() => act("co", P.one, coop(C.breath, P.shut)), stop("bad_pick"), "이 전투에 없는 사람");
    await no(() => act("co", P.one, coop(C.breath, P.two, P.dead)), stop("bad_pick"), "두 명 스킬을 셋이");
    await no(() => act("co", P.one, coop(C.ring, P.two)), stop("bad_pick"), "세 명 스킬을 둘이");
    await no(() => act("co", P.one, coop("no-such", P.two)), stop("skill_no"), "없는 스킬");
    await no(() => act("co", P.two, coop(C.breath, P.one)), FORBID, "남의 캐릭터로");
    // 비용 모자람(체력 10을 내고 1은 남아야)
    await setHp(P.one, 10);
    await no(() => act("co", P.one, coop(C.breath, P.two)), stop("skill_no"), "비용 모자람");
    // 전투 밖 — 스킬 쓰기 문은 협동 스킬을 몰라요
    await good("member1", "w_run_end", R.open, key());
    await setHp(P.one, 100);
    await no(() => call("co", "w_skill_use", R.open, P.one, C.breath, [P.two], key()), NO, "전투 밖");
  },
  Y180: async () => {
    await tie(P.one, P.two);
    await setBond(P.one, P.two, 40);
    await press();
    expect((await act("co", P.one, coop(C.breath, P.two))).ok).toBe(true);
    // 고른 상대에게만 "같이 쓰기 대기"
    expect((await mine("co2", P.two))!.calls).toEqual([{ id: C.breath, n: "겹친 숨", from: "하나", with: [P.one] }]);
    expect((await mine("world_only", P.dead))!.calls).toEqual([]);
    for (const who of peopleOf(line("Y180"))) {
      const seen = JSON.stringify([await call(who, "w_msgs", R.open, null), await call(who, "w_entries", R.open)]);
      expect(seen, who).not.toMatch(/겹친 숨|cp-breath|같이|함께/);
    }
    expect((await lastCard()).party.filter((p) => p.st !== "think").map((p) => [p.id, p.st])).toEqual([[P.one, "in"]]);
    expect(JSON.stringify(await sentAll(sql))).not.toMatch(/겹친 숨|cp-breath/);
    expect((await sql`select 1 from app.w_message_gm where data::text ~ 'cp-breath'`).length).toBe(0);
  },
  R53: async () => {
    await setRules({ pair: { n: 1, coop: "pair" } });
    await good("co2", "w_pair", P.two, P.one, "ask", key());
    await good("world_only", "w_pair", P.dead, P.one, "ask", key());
    const got = await Promise.all([pair("co", P.one, P.two, "yes"), pair("co", P.one, P.dead, "yes")]);
    expect(got.filter((r) => r.ok).length).toBe(1);
    expect(got.find((r) => !r.ok)).toEqual(stop("pair_full"));
    expect((await pairs()).filter((p) => p[3]).length).toBe(1);
    // 수락과 신청 취소가 겹침
    for (let i = 0; i < 6; i++) {
      await sql`delete from app.w_pairs`;
      await good("co2", "w_pair", P.two, P.one, "ask", key());
      const [y, c] = await Promise.all([pair("co", P.one, P.two, "yes"), pair("co2", P.two, P.one, "cancel")]);
      expect([y.ok, c.ok].filter(Boolean).length, `${i}`).toBe(1);
      expect((await pairs()).length, `${i}`).toBe(y.ok ? 1 : 0);
    }
    // 같은 번호표로 두 번 = 한 번
    await sql`delete from app.w_pairs`;
    const k = key();
    const twice = await Promise.all([pair("co", P.one, P.two, "ask", k), pair("co", P.one, P.two, "ask", k)]);
    expect(twice.filter((r) => r.ok).length).toBeGreaterThanOrEqual(1);
    expect((await pairs()).length).toBe(1);
  },
  R54: async () => {
    await tie(P.one, P.two);
    await setBond(P.one, P.two, 40);
    await press();
    await act("co", P.one, coop(C.breath, P.two));
    await act("world_only", P.dead, HIT);
    const k = key();
    await Promise.all([act("co2", P.two, coop(C.breath, P.one), { round: 1, k }), act("co2", P.two, coop(C.breath, P.one), { round: 1, k }), act("co2", P.two, coop(C.breath, P.one), { round: 1 })]);
    expect((await texts()).filter((t) => t.includes("겹친 숨")).length, "스킬 카드 하나").toBe(1);
    expect((await said()).match(/협동 스킬 "겹친 숨"/g)).toHaveLength(1);
    // 적에게 5 + 유대 40 = 45를 한 번 · 두 사람 다 체력 10씩 한 번(적의 공격은 방어값이 막아요)
    expect(await said()).toContain("체력 −45");
    expect([await hp(P.one), await hp(P.two), await hp(P.dead)]).toEqual([90, 90, 100]);
    // 전투당 1회 — 두 사람 다 다시 못 써요
    await no(() => act("co", P.one, coop(C.breath, P.two)), stop("skill_no"), "다시 쓰기");
    await no(() => act("co2", P.two, coop(C.breath, P.one)), stop("skill_no"), "상대도");
  },
};

describe("정답지 — W8-③-가(페어 · 협동 스킬)", () => {
  const own = SHEET.filter((l) => l.since === "W8-3" && l.id in PROBES);
  it("이 묶음의 줄에 해 보는 일이 다 있어요", () => {
    expect(SHEET.filter((l) => l.since === "W8-3").map((l) => l.id).filter((id) => !(id in PROBES))).toEqual([]);
  });
  for (const l of own) it(`${l.id}: ${l.say}`, () => PROBES[l.id]!());
});

describe("페어", () => {
  it("신청 → 수락 → 풀기 · 서로 신청하면 바로 · 내 캐릭터끼리는 누르면 바로(칸은 두 쪽 다)", async () => {
    expect(await good("co", "w_pair", P.one, P.two, "ask", key())).toEqual({ st: "sent" });
    expect(await good("co2", "w_pair", P.two, P.one, "ask", key()), "서로 신청").toEqual({ st: "pair" });
    expect(await good("co", "w_pair", P.one, P.two, "end", key())).toEqual({ st: "none" });
    expect(await pairs()).toEqual([]);
    expect((await sql`select to_id, what from app.notifications where kind = 'w_pair' order by created_at, id`).map((n) => [n.to_id, n.what])).toEqual([[PERSON_ID.co2, "asked"], [PERSON_ID.co, "made"], [PERSON_ID.co2, "ended"]]);
    await addChar(sql, { id: "p-mine", world: W.guest, owner: PERSON_ID.co, name: "네엣" });
    expect(await good("co", "w_pair", P.one, "p-mine", "ask", key()), "내 캐릭터끼리").toEqual({ st: "pair" });
    await setRules({ pair: { n: 1, coop: "pair" } });
    await sql`delete from app.w_pairs`;
    await tie("p-mine", P.two);
    expect(await pair("co", P.one, "p-mine", "ask"), "상대가 되는 내 캐릭터의 칸").toEqual(stop("pair_full_to"));
    // 방이 달라도 돼요
    await sql`delete from app.w_room_chars where character_id = ${P.two}`;
    await sql`delete from app.w_pairs`;
    expect((await pair("co", P.one, P.two, "ask")).ok).toBe(true);
  });
  it("사망하면 기다리던 신청은 사라지고 맺은 페어는 남아요 · 세계에서 나가면 다 지워져요", async () => {
    await tie(P.one, P.two);
    await good("co", "w_pair", P.one, P.dead, "ask", key());
    // 하나가 전투에서 쓰러져요
    await sql`update app.w_list_items set data = data || '{"atk": [{"sign": 1, "kind": "num", "v": 900}], "atkN": 9}' where id = ${E.boar}`;
    await press();
    for (const [w, c] of [["co", P.one], ["co2", P.two], ["world_only", P.dead]] as const) if (await run()) await act(w, c, HIT);
    expect((await sql`select body from app.w_characters where id = ${P.one}`)[0]!.body).toBe("dead");
    expect((await pairs()).map((p) => [p[0], p[1], p[3]])).toEqual([[...order(P.one, P.two), true]]);
    await sql`update app.w_characters set body = 'ok' where id = ${P.two}`;
    expect((await pair("co2", P.two, P.one, "end")).ok, "사망한 상대와의 페어는 풀 수 있어요").toBe(true);
    await tie(P.one, P.two);
    await good("co2", "w_leave", W.guest, key());
    expect(await pairs()).toEqual([]);
  });
  it("유대창 — 페어 표시 · 페어끼리만인 세계의 협동 스킬 탭에는 페어만", async () => {
    await setBond(P.one, P.two, 40);
    await setBond(P.one, P.dead, 40);
    await tie(P.one, P.two);
    const v = await good<BondView>("co", "w_bond", P.one, R.open);
    expect(v.coopPair).toBe(true);
    expect(v.others.filter((o) => o.pair).map((o) => o.id)).toEqual([P.two]);
    expect(v.others.filter((o) => o.open.length).map((o) => o.id)).toEqual([P.two]);
    await setRules({ pair: { n: 2, coop: "all" } });
    const all = await good<BondView>("co", "w_bond", P.one, R.open);
    expect(all.others.filter((o) => o.open.length).map((o) => o.id).sort()).toEqual([P.dead, P.two].sort());
  });
  it("세계 설정 — 저장 · 틀린 값은 거절 · GM 쪽만", async () => {
    const save = (who: Person, to: unknown) => call(who, "w_save", W.guest, { pairSet: { from: { n: 2, coop: "pair" }, to } }, key());
    for (const to of [{ n: 0, coop: "pair" }, { n: 4, coop: "pair" }, { n: 1.5, coop: "all" }, { n: 2, coop: "none" }, { n: 2 }, { n: 2, coop: "all", x: 1 }, null]) await no(() => save("member1", to), NO, JSON.stringify(to));
    await no(() => save("co", { n: 3, coop: "all" }), NO, "참여자");
    expect(await save("member1", { n: 3, coop: "all" })).toMatchObject({ ok: true, data: { saved: true } });
    expect((await pv("co"))!.n).toBe(3);
  });
});

describe("협동 스킬", () => {
  it("한 명이라도 다른 것을 고르면 불발 — 비용 · 횟수 그대로 · 그 라운드 공격도 없음", async () => {
    await tie(P.one, P.two);
    await setBond(P.one, P.two, 40);
    await press();
    await act("co", P.one, coop(C.breath, P.two));
    await act("co2", P.two, HIT);
    await act("world_only", P.dead, HIT);
    expect(await said()).toContain('하나 — 협동 스킬 "겹친 숨" 불발 (두울 미선택)');
    expect((await said()).includes("하나 → 곰")).toBe(false);
    expect(await hp(P.one)).toBe(100);
    expect((await act("co", P.one, coop(C.breath, P.two))).ok, "횟수는 그대로").toBe(true);
  });
  it("같은 스킬이어도 같은 사람들과 골라야 — 엇갈리면 짝이 맞은 쪽만 나가요", async () => {
    await setRules({ pair: { n: 2, coop: "all" } });
    await setBond(P.one, P.two, 40);
    await setBond(P.two, P.dead, 30);
    await press();
    await act("co", P.one, coop(C.breath, P.two));
    await act("co2", P.two, coop(C.breath, P.dead));
    await act("world_only", P.dead, coop(C.breath, P.two));
    expect(await said()).toContain('하나 — 협동 스킬 "겹친 숨" 불발 (두울 미선택)');
    expect(await said()).toContain('두울 · 세엣 — 협동 스킬 "겹친 숨" · ');
    expect(await said()).toContain("체력 −35");
    expect([await hp(P.one), await hp(P.two), await hp(P.dead)]).toEqual([100, 90, 90]);
  });
  it("결과가 날 때 한 명의 비용이 모자라면 아무도 안 내요 · 대상은 먼저 낸 사람의 것", async () => {
    await tie(P.one, P.two);
    await setBond(P.one, P.two, 40);
    await press();
    await act("co", P.one, coop(C.breath, P.two));
    await act("co2", P.two, coop(C.breath, P.one));
    await setHp(P.two, 9);
    await act("world_only", P.dead, HIT);
    expect(await said()).toContain('하나 · 두울 — 협동 스킬 "겹친 숨" 불발 (두울 비용 부족)');
    expect([await hp(P.one), await hp(P.two)]).toEqual([100, 9]);
  });
  it("대상 나 = 참여한 사람 모두 · 방금 걸린 효과는 이 라운드에 안 줄어요 · 하루 횟수는 저마다", async () => {
    await tie(P.one, P.two);
    await press();
    await act("co", P.one, coop(C.step, P.two));
    await act("co2", P.two, coop(C.step, P.one));
    await act("world_only", P.dead, HIT);
    const fx = await sql`select character_id, k, amt, left_n, from_name from app.w_effects order by character_id`;
    expect(fx.map((f) => [f.character_id, f.k, Number(f.amt), Number(f.left_n), f.from_name])).toEqual([P.one, P.two].sort().map((c) => [c, "atk", 4, 2, "발맞춤"]));
    expect((await sql`select k, n from app.w_counters where k like ${`k:${C.step}:%`}`).length).toBe(2);
    await no(() => act("co", P.one, coop(C.step, P.two)), stop("skill_no"), "오늘 다 씀");
  });
  it("세 명 이상 — 한 줄로 이어져 있으면(가–나 · 나–다) 셋이 같이 · 체력은 세 사람 스탯의 합", async () => {
    await tie(P.one, P.two);
    await tie(P.two, P.dead);
    await setBond(P.one, P.two, 25);
    await press();
    await no(() => act("co", P.one, coop(C.ring, P.two, P.dead)), stop("bad_pick"), "아직 안 이어짐");
    await setBond(P.two, P.dead, 25);
    for (const c of [P.one, P.two, P.dead]) await setHp(c, 40);
    await act("co", P.one, coop(C.ring, P.two, P.dead));
    expect((await mine("world_only", P.dead))!.calls).toMatchObject([{ id: C.ring, from: "하나" }]);
    await act("co2", P.two, coop(C.ring, P.dead, P.one));
    expect((await mine("world_only", P.dead))!.calls).toMatchObject([{ id: C.ring, from: "하나 · 두울" }]);
    await act("world_only", P.dead, coop(C.ring, P.one, P.two));
    const sum = (await sql`select sum((stats ->> 's1')::int)::int as n from app.w_characters where id = any(${[P.one, P.two, P.dead]})`)[0]!.n as number;
    expect(await said()).toContain('하나 · 두울 · 세엣 — 협동 스킬 "둥글게" · ');
    for (const c of [P.one, P.two, P.dead]) expect(await hp(c), c).toBe(40 + Number(sum));
  });
  it("행동 줄 — 같이 쓸 사람이 있는 것만 · 글이 채워져요 · 유대를 끄면 없어요", async () => {
    await tie(P.one, P.two);
    await setBond(P.one, P.two, 40);
    await press();
    const m = (await mine("co", P.one))!;
    expect(m.coops.map((k) => [k.id, k.near, k.why, k.cnt])).toEqual([[C.step, [P.two], null, "하루 1회"], [C.breath, [P.two], null, "전투당 1회"]]);
    expect(m.coops[1]).toMatchObject({ cost: "체력 −10", links: [[P.one, P.two]] });
    expect((await mine("world_only", P.dead))!.coops).toEqual([]);
    await setSys({ bond: false });
    expect((await mine("co", P.one))!.coops).toEqual([]);
    await no(() => act("co", P.one, coop(C.breath, P.two)), stop("skill_no"), "유대를 끈 세계");
  });
});

describe("DB 0048 · 백업", () => {
  it("여러 번 돌려도 같아요 · 바깥 · 안쪽 읽기 역할은 못 써요", async () => {
    await tie(P.one, P.two);
    const file = readFileSync(join(MIGRATIONS, "0048_w_pairs.sql"), "utf8");
    for (let i = 0; i < 2; i++) await sql.unsafe(file);
    expect((await pairs()).length).toBe(1);
    await expect(sql.begin(async (tx) => { await tx`set local role app_reader`; return tx`delete from app.w_pairs`; })).rejects.toThrow(/permission denied/);
    for (const role of ["anon", "authenticated"]) await expect(sql.begin(async (tx) => { await tx.unsafe(`set local role ${role}`); return tx`select * from app.w_pairs`; }), role).rejects.toThrow(/permission denied/);
  });
  it("맺은 페어만 들어가고 되돌아와요 · 틀린 줄은 버려요", async () => {
    await tie(P.one, P.two);
    await good("co", "w_pair", P.one, P.dead, "ask", key());
    const cut = (await sql.begin("isolation level repeatable read read only", (tx) => takeSnapshot(tx))) as unknown as { data: Record<string, Record<string, unknown>[]> };
    expect(cut.data.w_pairs!.map((p) => [p.a, p.b])).toEqual([order(P.one, P.two)]);
    const cols = await tableCols(sql);
    const back = async (data: typeof cut.data, how: "replace" | "merge", see: (tx: TransactionSql) => Promise<void>) => {
      const picked = pickBackup(JSON.parse(JSON.stringify(data)), cols, true)!;
      await rolledBack(sql, async (tx) => {
        if (how === "merge") await tx`delete from app.w_worlds where id = ${W.guest}`;
        await tx`delete from app.w_pairs`;
        await applyBackup({ tx, store: () => memoryStore(), afterCommit: () => {} }, picked, { mode: how, same: true, viewer: { ...GUEST, id: PERSON_ID.owner, role: "owner" as const }, uploads: new Map(), now: new Date(), cols });
        await see(tx);
      });
    };
    for (const how of ["replace", "merge"] as const) await back(cut.data, how, async (tx) => expect((await tx`select a, b from app.w_pairs where at is not null`).map((r) => [r.a, r.b]), how).toEqual([order(P.one, P.two)]));
    const bad = structuredClone(cut.data);
    const p0 = bad.w_pairs![0]!;
    bad.w_pairs = [{ ...p0, at: null }, { ...p0, a: p0.b, b: p0.a }, { ...p0, b: P.shut }, { ...p0, from_char: P.dead }, { ...p0, b: p0.a }];
    await back(bad, "replace", async (tx) => expect((await tx`select 1 from app.w_pairs`).length).toBe(0));
  });
});
