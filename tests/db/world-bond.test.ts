import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { TransactionSql } from "postgres";
import { takeSnapshot } from "../../db/snapshot.mjs";
import { applyBackup } from "@/lib/server/backup/apply";
import { pickBackup, tableCols } from "@/lib/server/backup/read";
import { GUEST } from "@/lib/server/door";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { GachaCard, SkillCard } from "@/lib/world/flowCards";
import { LAB_SKILL } from "@/lib/world/labBond";
import { BOND, SKILL } from "@/lib/world/limits";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { BondView, CharView, DrawLook, EntryView, MsgPage, PlayView } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { addChar, addPic, goodChar, tempPic } from "../seed/charSeed";
import { P, R, addRoom, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { addBag, seedState } from "../seed/stateSeed";
import { PERSON_ID } from "../seed/people";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect, rolledBack } from "./helpers";
import { fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W7-⑤ "유대 · 스킬 · 뽑기"(D11-W7-5).
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2) · 세엣(사망 — world_only). 장소 연습실을 열어 단계 셋 · 협동 스킬 둘 · 뽑기 표 셋이 놓여 있어요(R.open = 장터).
 * 시험 자료의 캐릭터는 모두 스킬 글("응급처치")을 적어 둔 채라 효과는 GM이 붙여야 해요.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const NONE = { ok: false, error: "notfound" };
const FORBID = { ok: false, error: "forbidden" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const INVALID = expect.objectContaining({ ok: false, error: "invalid" });
let seq = 0;
const key = () => `t-bnd${String(++seq).padStart(16, "0")}`;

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
const msgs = async (who: Person, room: string = R.open) => (await good<MsgPage>(who, "w_msgs", room, null)).lines;
const texts = async (who: Person, room: string = R.open) => (await msgs(who, room)).map((l) => l.text);
const placeOf = async (k: string) => (await sql`select id from app.w_places where world_id = ${W.guest} and data ->> 'lab_key' = ${k}`)[0]!.id as string;
const entryOf = async (name: string) => (await sql`select id from app.w_entries where world_id = ${W.guest} and name = ${name}`)[0]!.id as string;
const press = async (who: Person, name: string, char: string | null, room: string = R.open) => call(who, "w_press", room, await entryOf(name), char, 1, key());
const putAt = (room: string, place: string | null) => sql`update app.w_rooms set place_id = ${place} where id = ${room}`;
const rules = async () => (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as Record<string, unknown>;
const setSys = async (o: Record<string, boolean>) => { const r = await rules(); await sql`update app.w_world_private set rules = ${sql.json({ ...r, sys: { ...(r.sys as object), ...o } } as never)} where world_id = ${W.guest}`; };
const listOf = async (kind: string, name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = ${kind} and name = ${name}`)[0]!.id as string;
const setList = async (kind: string, name: string, o: object) => sql`update app.w_list_items set data = data || ${sql.json(o as never)} where id = ${await listOf(kind, name)}`;
let ord = 50;
const put = async (char: string, name: string, n = 1): Promise<string> => {
  const id = `b-${++ord}`;
  await addBag(sql, id, char, await listOf("item", name), { n, ord: ++ord });
  return id;
};
const countOf = async (char: string, name: string) => Number((await sql`select coalesce(sum(n), 0)::int as n from app.w_inventory where character_id = ${char} and item_id = ${await listOf("item", name)}`)[0]!.n);
const state = async (char: string) => (await sql`select * from app.w_char_state where character_id = ${char}`)[0]! as Record<string, unknown>;
const setBar = (char: string, o: { hp?: number; men?: number; money?: number }) => sql`update app.w_char_state set ${sql(o as { hp: number })} where character_id = ${char}`;

/* ── 유대 ── */
const pair = (x: string, y: string) => (x < y ? [x, y] : [y, x]) as [string, string];
const bondDb = async (x: string, y: string) => { const [a, b] = pair(x, y); return Number((await sql`select n from app.w_bonds where a = ${a} and b = ${b}`)[0]?.n ?? 0); };
const setBond = (x: string, y: string, n: number) => { const [a, b] = pair(x, y); return sql`insert into app.w_bonds (world_id, a, b, n) values (${W.guest}, ${a}, ${b}, ${n}) on conflict (a, b) do update set n = ${n}`; };
const bv = (who: Person = "co", char: string = P.one, room: string | null = R.open) => good<BondView>(who, "w_bond", char, room);
/* ── 스킬 ── */
const eff = (k: string, v: number, o: object = {}) => ({ k, pick: "", tg: "me", parts: [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const RAW = { n: "응급처치", ...LAB_SKILL.data, eff: [eff("hp", 10, { tg: "pick" })] };
/** 첫 스킬을 고쳐요(없으면 새로) */
const setRaw = async (raw: object, char: string = P.one, who: Person = "member1") => { const id = await skillId(char); return call(who, "w_skill_set", char, id === "no-skill" ? null : id, raw, key()); };
const addSkill = async (raw: object, char: string = P.one) => (await good<{ id: string }>("member1", "w_skill_set", char, null, raw, key())).id;
const skillSet = async (raw: object = RAW, char: string = P.one, who: Person = "member1") => {
  const r = await setRaw(raw, char, who);
  expect(r.ok, `스킬 효과 붙이기 ${JSON.stringify(r)}`).toBe(true);
  return r;
};
const skillId = async (char: string = P.one) => ((await sql`select id from app.w_list_items where kind = 'skill' and owner_char = ${char} order by ord, name, id`)[0]?.id ?? "no-skill") as string;
const castIt = async (o: { who?: Person; char?: string; what?: string; to?: string | null; room?: string; k?: string } = {}) =>
  call(o.who ?? "co", "w_skill_use", o.room ?? R.open, o.char ?? P.one, o.what ?? (await skillId()), o.to === undefined ? P.two : o.to, o.k ?? key());
const usedOf = async () => (await sql`select n from app.w_counters where world_id = ${W.guest} and k like 'k:%'`).map((r) => Number(r.n));
/* ── 뽑기 ── */
const drawLine = async (who: Person = "co", st: "open" | "done" = "open", room: string = R.open) => (await msgs(who, room)).filter((l) => l.kind === "gacha" && (l.flow as GachaCard).st === st).at(-1)!;
const drawAs = (what: string, who: Person = "co", char: string = P.one, k = key(), room: string = R.open) => call(who, "w_draw", room, char, what, k);
const look = (who: Person, id: string, room: string = R.open) => call(who, "w_draw_look", room, id);

/** 바뀐 것이 없나(가방 · 상태 · 유대 · 천장 · 횟수 · 스킬 · 대화 줄) */
async function no(r: () => Promise<unknown>, want: unknown, why: string): Promise<void> {
  const shot = async () => JSON.stringify([
    await sql`select * from app.w_inventory order by id`, await sql`select * from app.w_claims order by 1`, await sql`select character_id, hp, men, money from app.w_char_state order by 1`, await sql`select * from app.w_bonds order by a, b`,
    await sql`select * from app.w_gacha_pity order by 1, 2, 3`, await sql`select k, n from app.w_counters order by 1`, await sql`select id, name, data from app.w_list_items where kind = 'skill' order by 1`, await sql`select id, body from app.w_messages order by 1`, await sql`select world_id, member_id, bond_pins from app.w_prefs order by 1, 2`,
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
  browsers = new Map();
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await sql`delete from app.notifications`;
  await seedWorlds(sql);
  await seedPlay(sql);
  await seedState(sql);
  env.set();
  _setRollForTests((_a, max) => max);
  process.env.WORLD_LAB = "1";
  await good("member1", "w_lab", R.open, "places", null, key());
  for (const c of [P.one, P.two]) await sql`delete from app.w_inventory where character_id = ${c}`;
  await sql`delete from app.w_effects`;
  await sql`delete from app.w_bonds`;
  for (const c of [P.one, P.two]) await sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${c}, ${W.guest}, 50, 0, 100, 100) on conflict (character_id) do update set hp = 50, pol = 0, men = 100, money = 100`;
  await putAt(R.open, await placeOf("market"));
  // 협동 스킬을 누구와든 쓰는 세계로 — "페어끼리만"은 페어 시험이 봐요(tests/db/world-pair.test.ts)
  await sql`update app.w_world_private set rules = rules || '{"pair": {"n": 2, "coop": "all"}}'::jsonb where world_id = ${W.guest}`;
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
  "P5-pity": async () => {
    await press("co", "보급 상자를 뜯는다", P.one);
    expect(Number((await sql`select n from app.w_gacha_pity where character_id = ${P.one}`)[0]?.n ?? 0)).toBeGreaterThanOrEqual(0);
    await sql`insert into app.w_gacha_pity (world_id, character_id, table_id, n) values (${W.guest}, ${P.one}, ${await listOf("gacha", "행운 상자")}, 3)`;
    await setBar(P.one, { money: 77 });
    await press("co", "행운 상자 앞에 선다", P.one);
    const l = await drawLine();
    // 다른 참여자는 자기 몫만 · 구경꾼과 참여자가 아닌 홈 주인은 0줄
    expect(((await look("co2", l.id)).data as DrawLook).rows.map((r) => r.id)).toEqual([P.two]);
    for (const who of peopleOf(line("P5-pity")).filter((w) => w !== "co2")) expect(JSON.stringify(await look(who, l.id)), who).not.toMatch(/77|"left":/);
    // 주인 · GM 쪽은 봐요
    expect(((await look("co", l.id)).data as DrawLook).rows).toEqual([{ id: P.one, n: "하나", mine: true, left: 2, have: expect.stringContaining("77"), why: null }]);
    expect(((await look("member1", l.id)).data as DrawLook).rows.map((r) => [r.id, r.mine, r.left])).toEqual([[P.one, false, 2], [P.two, false, 5]]);
    // 모두가 보는 카드에는 남은 수가 없어요 · 표도 바깥 열쇠로는 안 열려요
    expect(Object.keys(l.flow as object).sort()).toEqual(["cost", "fx", "n", "name", "place", "rates", "rows", "st", "sure", "t", "table", "v", "who"]);
    await expect(sql.begin(async (tx) => { await tx`set local role app_reader`; return tx`select * from app.w_gacha_pity`; })).rejects.toThrow(/permission denied/);
  },
  Y198: async () => {
    const NO = "CANARY-SK";
    await sql`update app.w_characters set skill_req = ${sql.json({ n: `${NO} 신청`, d: `${NO} 신청 글` })} where id = ${P.one}`;
    await skillSet({ ...RAW, n: `${NO} 하나` });
    await addSkill({ ...RAW, n: `${NO} 둘`, eff: [eff("stat", 2, { pick: "s1", dur: "always" })], cost: "none" });
    await sql`update app.w_list_items set data = data || ${sql.json({ pic: `f-${NO}`, say: `${NO} 대사`, desc: `${NO} 설명` })} where kind = 'skill' and owner_char = ${P.one}`;
    const seen = async (who: Person) => [await call(who, "w_char_get", P.one), await call(who, "w_play", W.guest)];
    const fxOf = async (who: Person) => (await good<PlayView>(who, "w_play", W.guest)).chars.find((c) => c.id === P.one)!.face.fx.map((f) => [f.id, f.from, f.amt]);
    for (const who of peopleOf(line("Y198"))) {
      expect(JSON.stringify(await seen(who)), who).not.toContain(NO);
      expect(await good<CharView>(who, "w_char_get", P.one), who).toMatchObject({ skill: null, skills: [], skillRaws: [], skillTab: false });
      expect(await fxOf(who), who).toEqual([["sk:0", "스킬 효과", 2]]);
    }
    for (const who of ["co", "member1", "member2"] as const) expect(await good<CharView>(who, "w_char_get", P.one), who).toMatchObject({ skill: { n: `${NO} 신청` }, skillTab: true, skills: [{ n: `${NO} 하나`, say: `${NO} 대사` }, { n: `${NO} 둘` }] });
    // 실시간 소식 — 상태가 바뀌어 겉이 방에 갈 때도 같은 이름
    const news = async () => {
      await sql`delete from realtime.messages`;
      expect((await call("co", "w_item_use", R.open, P.one, await put(P.one, "행운 부적", 1), null, key())).ok).toBe(true);
      const all = JSON.stringify(await sentAll(sql));
      expect(all).toContain("sk:");
      return all;
    };
    expect(await news()).not.toContain(NO);
    // 대화방에서 쓰면 지금처럼 모두에게
    await castIt({ what: (await sql`select id from app.w_list_items where name = ${`${NO} 하나`}`)[0]!.id as string });
    expect(JSON.stringify(await msgs("guest"))).toContain(`${NO} 하나`);
    // 공개로 바꾸면 모두에게 — 주인의 대사만 빼고 · 바꾸는 사람은 GM 쪽만
    for (const who of ["co", "guest"] as const) expect((await call(who, "w_save", W.guest, { skillOpen: { from: false, to: true } }, key())).ok, who).toBe(false);
    await good("member2", "w_save", W.guest, { skillOpen: { from: false, to: true } }, key());
    for (const who of peopleOf(line("Y198"))) {
      const c = await good<CharView>(who, "w_char_get", P.one);
      expect([c.skillTab, c.skill?.n, c.skills.map((k) => k.n), c.skills.map((k) => k.say)], who).toEqual([true, `${NO} 신청`, [`${NO} 하나`, `${NO} 둘`], ["", ""]]);
      expect((await fxOf(who)).at(-1)!.slice(1), who).toEqual([`${NO} 둘`, 2]);
    }
    expect(await news()).toContain(`${NO} 둘`);
  },
  Y139: async () => {
    await skillSet();
    const id = await skillId();
    // 남의 스킬 · 없는 번호 · 다른 종류의 목록 줄
    await skillSet(RAW, P.two);
    for (const what of [await skillId(P.two), "no-such", await listOf("gacha", "보급 상자"), await listOf("coop_skill", "등 맞대기")]) await no(() => castIt({ what }), stop("skill_none"), what);
    for (const who of ["co2", "guest", "member1", "owner"] as const) await no(() => castIt({ who, what: id }), FORBID, who);
    // 방에 없음 · 사망 · 다른 방 사람에게 · 사망한 사람에게 · 아무도 안 고름
    await no(() => castIt({ room: R.gm }), stop("not_in_room"), "방에 없음");
    await no(() => castIt({ who: "world_only", char: P.dead }), stop("char_dead"), "사망");
    await addRoom(sql, "r-b2", "옆방", { made_by: PERSON_ID.co!, chars: [P.one] });
    await no(() => castIt({ room: "r-b2" }), stop("target_gone"), "다른 방 사람에게");
    for (const to of [P.dead, P.shut, "no-such"]) await no(() => castIt({ to }), stop("target_gone"), to);
    await no(() => castIt({ to: null }), stop("need_target"), "안 고름");
    // 바뀔 것 없음 · 비용 모자람
    await sql`update app.w_char_state set hp = 100 where character_id = ${P.two}`;
    await no(() => castIt(), stop("no_change"), "바뀔 것 없음");
    await setBar(P.two, { hp: 50 });
    await setBar(P.one, { hp: 5 });
    await no(() => castIt(), stop("skill_cost"), "비용 모자람");
    await setBar(P.one, { hp: 50 });
    // 다른 방에 묶임
    await sql`insert into app.w_runs (id, world_id, room_id, entry_id, presser, bound, data) values ('run-x', ${W.guest}, 'r-b2', 'e-x', ${P.one}, ${[P.one]}, ${sql.json({ snap: [] })})`;
    await no(() => castIt(), stop("char_busy"), "묶임");
    await sql`delete from app.w_runs`;
    // 횟수 끝
    expect([(await castIt()).ok, (await castIt()).ok, await usedOf(), (await state(P.one)).hp]).toEqual([true, true, [2], 40]);
    await no(() => castIt(), stop("skill_cnt"), "오늘 횟수 끝");
    expect((await bv()).skill!.list[0]).toMatchObject({ why: "skill_cnt", day: true, cnt: "하루 2회 · 오늘 2번 씀" });
    // 늘 붙어 있는 것 · 전투용
    await skillSet({ ...RAW, eff: [eff("stat", 1, { pick: "s1", dur: "always" })], cost: "none" });
    await no(() => castIt({ to: null }), stop("skill_always"), "늘 붙음");
    await skillSet({ ...RAW, cost: "none", cnt: "bat" });
    await no(() => castIt({ to: null }), stop("skill_bat"), "전투용");
    // 효과를 안 붙인 스킬
    await sql`update app.w_list_items set data = data || '{"eff": []}' where id = ${id}`;
    await no(() => castIt({ to: null }), stop("skill_none"), "효과 없음");
    await skillSet();
    await setSys({ bond: false });
    await no(() => castIt(), stop("bond_off"), "꺼진 시스템");
    expect(await call("co", "w_bond", P.one, R.open)).toEqual(stop("bond_off"));
  },
  Y140: async () => {
    for (const who of peopleOf(line("Y140"))) await no(() => setRaw(RAW, P.one, who), who === "guest" ? expect.objectContaining({ ok: false }) : expect.objectContaining({ ok: false }), who);
    const item = await listOf("item", "뽑기 토큰");
    const bads: [string, object][] = [
      ["이름 없음", { ...RAW, n: "  " }], ["효과 없음", { ...RAW, eff: [] }], ["네 줄", { ...RAW, eff: Array(4).fill(eff("hp", 1)) }], ["없는 스탯", { ...RAW, eff: [eff("stat", 1, { pick: "s-none", dur: "turn", durN: 2 })] }],
      ["없는 게이지", { ...RAW, eff: [eff("gauge", 5, { pick: "g-none" })] }], ["모르는 효과", { ...RAW, eff: [eff("money", 999)] }], ["늘 붙는 것을 남에게", { ...RAW, eff: [eff("stat", 1, { pick: "s1", dur: "always", tg: "room" })], cost: "none" }],
      ["섞음", { ...RAW, eff: [eff("stat", 1, { pick: "s1", dur: "always" }), eff("hp", 5)] }], ["없는 아이템 비용", { ...RAW, cost: "item", costI: "i-none", costN: 1 }], ["아이템이 아닌 줄", { ...RAW, cost: "item", costI: await listOf("gacha", "보급 상자"), costN: 1 }],
      ["글", "x" as never], ["빔", null as never],
    ];
    for (const [n, raw] of bads) await no(() => setRaw(raw), INVALID, n);
    expect((await skillSet({ ...RAW, cost: "item", costI: item, costN: 1 }, P.one, "member2")).ok, "공동 GM").toBe(true);
    // 붙이기 전에는 서버도 승인을 거절 · 붙이면 승인돼요 · 캐릭터 보기에도 그 까닭이
    await addChar(sql, { id: "c-w", owner: PERSON_ID.member1!, name: "네엣", world: W.guest, state: "wait" });
    await sql`update app.w_characters set owner_id = ${PERSON_ID.pending ?? PERSON_ID.owner!} where id = 'c-w'`;
    const asked = async () => (await good<CharView>("member1", "w_char_get", "c-w"));
    const v = await asked();
    expect(v.can).toMatchObject({ skill: true, need: true });
    expect(await call("member1", "w_char_decide", "c-w", v.asked, true, null, key())).toEqual(stop("skill_need"));
    expect((await sql`select state from app.w_characters where id = 'c-w'`)[0]!.state).toBe("wait");
    expect((await skillSet(RAW, "c-w")).ok).toBe(true);
    const v2 = await asked();
    expect([v2.can.need, v2.skills[0]!.n, v2.skill]).toEqual([false, "응급처치", v.skill]);
    const r = await call("member1", "w_char_decide", "c-w", v2.asked, true, null, key());
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
  },
  "Y140-del": async () => {
    await skillSet();
    await skillSet(RAW, P.two);
    const [id, other] = [await skillId(), await skillId(P.two)];
    for (const who of peopleOf(line("Y140-del"))) await no(() => call(who, "w_skill_del", P.one, id, key()), expect.objectContaining({ ok: false }), who);
    for (const x of [other, "no-such", await listOf("gacha", "보급 상자")]) await no(() => call("member1", "w_skill_del", P.one, x, key()), stop("skill_none"), x);
    await no(() => call("member1", "w_skill_del", P.one, null, key()), INVALID, "번호 없음");
    // 고치기도 남의 스킬 번호로는 안 돼요
    await no(() => call("member1", "w_skill_set", P.one, other, RAW, key()), stop("skill_none"), "남의 스킬 고치기");
    // 떼면 그림 파일도 같이 · 캐릭터 사진과 다른 스킬의 그림은 남아요
    const two = await addSkill({ ...RAW, n: "둘째" });
    for (const f of ["f-a", "f-b"]) await tempPic(sql, f, PERSON_ID.co!);
    await good("co", "w_skill_pic", P.one, id, { file: "f-a" }, key());
    await good("co", "w_skill_pic", P.one, two, { file: "f-b" }, key());
    expect((await bv()).skill!.list.map((k) => k.pic)).toEqual(["f-a", "f-b"]);
    await good("member1", "w_skill_del", P.one, id, key());
    expect([(await bv()).skill!.list.map((k) => [k.n, k.pic]), (await sql`select id from app.files where w_ref = ${P.one}`).map((f) => f.id)]).toEqual([[["둘째", "f-b"]], ["f-b"]]);
  },
  "Y141-text": async () => {
    await skillSet();
    await skillSet(RAW, P.two);
    const id = await skillId();
    const put = (who: Person, o: unknown, skill: string = id, char: string = P.one) => call(who, "w_skill_text", char, skill, o, key());
    const T = { say: "조금만 참아", desc: "붕대를 감는다" };
    for (const who of peopleOf(line("Y141-text"))) await no(() => put(who, T), who === "guest" ? expect.objectContaining({ ok: false }) : FORBID, who);
    await no(async () => put("co", T, await skillId(P.two)), stop("skill_none"), "남의 스킬 번호");
    await no(() => put("co", { ...T, say: "가".repeat(SKILL.say + 1) }), INVALID, "너무 긴 대사");
    await no(() => put("co", { ...T, desc: "가".repeat(SKILL.desc + 1) }), INVALID, "너무 긴 설명");
    for (const x of [null, "글", { say: 3, desc: "" }]) await no(() => put("co", x), INVALID, JSON.stringify(x));
    expect((await put("co", T)).ok).toBe(true);
    // 대사만 가려지는지 보려고 스킬을 공개한 세계로(공개하지 않은 세계는 Y198)
    await sql`update app.w_world_private set rules = rules || '{"skillOpen": true}'::jsonb where world_id = ${W.guest}`;
    const see = async (who: Person) => (await good<CharView>(who, "w_char_get", P.one)).skills.map((k) => [k.say, k.desc]);
    for (const who of ["co", "member1"] as const) expect(await see(who), who).toEqual([[T.say, T.desc]]);
    for (const who of ["co2", "guest"] as const) expect(await see(who), who).toEqual([["", T.desc]]);
    // GM이 효과를 고쳐도 주인의 글은 남고 · 주인은 비울 수 있어요
    await skillSet({ ...RAW, n: "빠른 응급처치" });
    expect(await see("co")).toEqual([[T.say, T.desc]]);
    expect((await put("co", { say: " ", desc: "" })).ok).toBe(true);
    expect(await see("co")).toEqual([["", ""]]);
  },
  Y141: async () => {
    await skillSet();
    for (const [id, who] of [["f-one", "co"], ["f-two", "co2"], ["f-gm", "member1"]] as const) await tempPic(sql, id, PERSON_ID[who]!);
    const pic = async (who: Person, file: string | null, char: string = P.one) => call(who, "w_skill_pic", char, await skillId(char), file && { file }, key());
    await no(() => pic("co2", "f-two"), FORBID, "남의 캐릭터");
    await no(() => pic("member1", "f-gm"), FORBID, "GM이 넣기");
    await no(() => pic("guest", "f-one"), expect.objectContaining({ ok: false }), "손님");
    await no(() => pic("co", "f-two"), INVALID, "남이 올린 그림");
    await no(() => pic("co", "no-such"), INVALID, "없는 그림");
    await no(() => pic("co2", "f-two", P.two), stop("skill_none"), "효과를 붙이기 전");
    expect((await pic("co", "f-one")).ok).toBe(true);
    expect((await sql`select state, world_id, w_ref from app.files where id = 'f-one'`)[0]).toEqual({ state: "w_char", world_id: W.guest, w_ref: P.one });
    // GM이 효과를 고쳐도 · 캐릭터 사진을 바꾸고 지워도 스킬 그림은 남아요
    await skillSet({ ...RAW, n: "빠른 응급처치" });
    await tempPic(sql, "f-face", PERSON_ID.co!);
    expect((await call("co", "w_char_edit", P.one, { pic: { file: "f-face" } }, key())).ok).toBe(true);
    expect((await call("co", "w_char_edit", P.one, { pic: null }, key())).ok).toBe(true);
    expect([(await sql`select id from app.files where w_ref = ${P.one} order by 1`).map((f) => f.id), (await bv()).skill!.list[0]!.pic]).toEqual([["f-one"], "f-one"]);
    // 쓰면 대화방에 같이 · 바꾸면 옛 그림은 지워져요(캐릭터 사진은 남음)
    await castIt();
    const l = (await msgs("co2")).filter((x) => x.kind === "skill").at(-1)!;
    expect(l.flow as SkillCard).toEqual({ v: 1, t: "skill", who: { id: P.one, n: "하나" }, name: "빠른 응급처치", pic: "f-one", head: '하나 — 스킬 "빠른 응급처치" 사용', say: "", desc: "", fx: ["두울 체력 +10 (60 / 100)"] });
    await tempPic(sql, "f-face2", PERSON_ID.co!);
    await good("co", "w_char_edit", P.one, { pic: { file: "f-face2" } }, key());
    expect((await pic("co", null)).ok).toBe(true);
    expect((await sql`select id from app.files where w_ref = ${P.one}`).map((f) => f.id)).toEqual(["f-face2"]);
    // 승인 전 캐릭터의 그림 주소 — 주인과 GM 쪽만
    await addChar(sql, { id: "c-w", owner: PERSON_ID.co2!, name: "네엣", world: W.guest, state: "wait" });
    await skillSet(RAW, "c-w");
    await addPic(sql, "f-w", "c-w", PERSON_ID.co2!, W.guest);
    await sql`update app.w_list_items set data = data || '{"pic": "f-w"}' where owner_char = 'c-w'`;
    for (const who of ["co", "guest", "owner"] as const) expect(await call(who, "file_url", { file: "f-w" }), who).toEqual(NONE);
    for (const who of ["co2", "member1"] as const) expect((await call(who, "file_url", { file: "f-w" })).ok, who).toBe(true);
  },
  Y142: async () => {
    await setBond(P.one, P.two, 35);
    await skillSet();
    await good("co", "w_bond_pin", P.one, P.two, true);
    // 구경꾼 — 유대만(스킬 · 고정 0 · 아직 안 열린 협동 스킬의 이름 0)
    const g = await good<BondView>("guest", "w_bond", P.one, R.open);
    expect(g).toMatchObject({ own: false, can: false, skill: null, pins: [], others: [{ id: P.dead, v: 0, stage: "낯섦", open: [] }, { id: P.two, v: 35, stage: "믿음", open: [0, 1] }] });
    expect(g.coops.map((c) => c.n)).toEqual(["둥글게 모여", "등 맞대기"]);
    expect(JSON.stringify([g, await good("co", "w_bond", P.one, R.open)])).not.toContain("겹친 숨");
    // GM에게도 고정한 사람은 0 · 스킬은 보여요
    expect(await good<BondView>("member1", "w_bond", P.one, R.open)).toMatchObject({ own: false, can: false, pins: [], skill: { list: [{ n: "응급처치" }] } });
    expect((await bv()).pins).toEqual([P.two]);
    // 세계 안을 못 읽는 사람 — 없는 캐릭터와 같은 답 · 표도 0줄
    await sql`update app.w_worlds set spec = 'no' where id = ${W.guest}`;
    for (const who of ["guest", "owner"] as const) expect(await call(who, "w_bond", P.one, R.open), who).toEqual(await call(who, "w_bond", "no-such", R.open));
    const rows = async (id: string | null) => sql.begin(async (tx) => { await tx`select set_config('app.viewer_id', ${id ?? ""}, true)`; await tx`set local role app_reader`; return (await tx`select * from app.w_bonds`).length; });
    expect(await rows(null)).toBe(0);
  },
  "Y142-pin": async () => {
    for (const who of peopleOf(line("Y142-pin"))) await no(() => call(who, "w_bond_pin", P.one, P.two, true), who === "guest" ? FORBID : NONE, who);
    for (const w of ["no-such", P.one, P.shut]) await no(() => call("co", "w_bond_pin", P.one, w, true), NONE, w);
    await no(() => call("co", "w_bond_pin", P.one, P.two, "x"), INVALID, "모양이 틀림");
    expect(await good("co", "w_bond_pin", P.one, P.two, true)).toEqual({ pins: [P.two] });
    expect(await good("co", "w_bond_pin", P.one, P.two, true)).toEqual({ pins: [P.two] });
    expect(await good("co", "w_bond_pin", P.one, P.dead, true)).toEqual({ pins: [P.two, P.dead] });
    expect(await good("co", "w_bond_pin", P.one, P.two, false)).toEqual({ pins: [P.dead] });
    // 고정하는 사람 수의 끝
    for (let i = 0; i < BOND.pins; i++) await addChar(sql, { id: `c-pin${i}`, owner: PERSON_ID.member2!, name: `고정${i}`, world: W.guest });
    await sql`update app.w_prefs set bond_pins = ${sql.json({ [P.one]: Array.from({ length: BOND.pins }, (_, i) => `c-pin${i}`) })} where member_id = ${PERSON_ID.co!} and world_id = ${W.guest}`;
    await no(() => call("co", "w_bond_pin", P.one, P.two, true), stop("pins_full"), "끝까지 고정함");
    expect((await call("co", "w_bond_pin", P.one, "c-pin0", true)).ok, "이미 고정한 사람").toBe(true);
    // 다른 사람의 화면 설정에는 0
    expect((await sql`select member_id from app.w_prefs where bond_pins <> '{}'`).map((r) => r.member_id)).toEqual([PERSON_ID.co]);
  },
  Y143: async () => {
    await press("co", "행운 상자 앞에 선다", P.one);
    const l = await drawLine();
    for (const who of ["co2", "guest", "member1"] as const) await no(() => drawAs(l.id, who), FORBID, who);
    await no(() => drawAs(l.id, "world_only", P.dead), stop("char_dead"), "사망");
    await no(() => drawAs(l.id, "co", P.one, key(), R.duo), stop("draw_gone"), "다른 방의 카드");
    await no(() => drawAs("no-such"), stop("draw_gone"), "없는 카드");
    // 받는 사람이 아님 · 모자람
    await press("co", "뽑기 기계를 찾아간다", P.one);
    const m = await drawLine();
    await no(() => drawAs(m.id, "co2", P.two), stop("draw_gone"), "받는 사람이 아님");
    await put(P.one, "뽑기 토큰", 1);
    await no(() => drawAs(m.id), stop("draw_cost"), "두 번 뽑는데 토큰 하나");
    await setBar(P.one, { money: 9 });
    await no(() => drawAs(l.id), stop("draw_cost"), "화폐 모자람");
    await setBar(P.one, { money: 100 });
    // 장소를 떠남
    await putAt(R.open, await placeOf("rest"));
    await no(() => drawAs(l.id), stop("draw_away"), "떠난 뒤");
    await putAt(R.open, await placeOf("market"));
    // 화면이 덧붙인 값은 버려요
    expect(await call("co", "w_draw", R.open, P.one, l.id, key(), { cost: 0, item: "x" })).toMatchObject({ ok: true, data: { res: { win: true } } });
    expect((await state(P.one)).money).toBe(90);
    const d = await drawLine("co", "done");
    await no(() => drawAs(d.id), stop("draw_gone"), "결과 카드로");
    // 그사이 표가 바뀌었으면 안 뽑고 카드만 새로 — 다시 누르면 새 비용으로
    await setList("gacha", "행운 상자", { costN: 30 });
    expect(await drawAs(l.id)).toMatchObject({ ok: true, data: { res: { win: false } } });
    expect([(await state(P.one)).money, ((await msgs("co")).find((x) => x.id === l.id)!.flow as GachaCard).cost]).toEqual([90, expect.stringContaining("30")]);
    expect(await drawAs(l.id)).toMatchObject({ ok: true, data: { res: { win: true } } });
    expect((await state(P.one)).money).toBe(60);
    // 보상으로 바뀜 · 숨김 · 끔
    await sql`update app.w_list_items set hidden = true where id = ${await listOf("gacha", "행운 상자")}`;
    await no(() => drawAs(l.id), stop("draw_gone"), "숨긴 표");
    await setSys({ gacha: false });
    await no(() => drawAs(m.id), stop("gacha_off"), "꺼진 시스템");
  },
  Y144: async () => {
    const chat = (await msgs("co")).find((l) => l.kind === "chat")!.id;
    await press("co", "행운 상자 앞에 선다", P.one);
    const l = await drawLine();
    for (const who of peopleOf(line("Y144"))) {
      for (const id of [await listOf("gacha", "뽑기 기계"), chat, "no-such"]) expect(await call(who, "w_draw_look", R.open, id), `${who} ${id}`).toEqual(who === "guest" ? expect.objectContaining({ ok: false }) : NONE);
      const all = JSON.stringify([await good(who, "w_play", W.guest), await good(who, "w_msgs", R.open, null), await good(who, "w_entries", R.open)]);
      expect(all, who).not.toMatch(/황금 만두|"w":|"costN"|costI|autoW/);
    }
    expect(await look("co2", l.id, R.duo)).toEqual(NONE);
    // 숨긴 물건은 확률표에 안 나오고 나오지도 않아요
    await sql`update app.w_list_items set hidden = true where id = ${await listOf("item", "은빛 열쇠고리")}`;
    await press("co", "보급 상자를 뜯는다", P.one);
    const d = (await drawLine("co", "done")).flow as GachaCard;
    expect(JSON.stringify(d)).not.toContain("은빛 열쇠고리");
    expect(Math.round(d.rates.reduce((a, r) => a + r.p, 0))).toBe(100);
  },
  R39: async () => {
    await press("co", "행운 상자 앞에 선다", P.one);
    const l = await drawLine();
    await setBar(P.one, { money: 15 });
    const got = await Promise.all([drawAs(l.id), drawAs(l.id)]);
    expect([got.filter((g) => g.ok).length, (await state(P.one)).money, (await msgs("co")).filter((x) => x.kind === "gacha").length]).toEqual([1, 5, 2]);
    await setBar(P.one, { money: 100 });
    const k = key();
    const twice = await Promise.all([drawAs(l.id, "co", P.one, k), drawAs(l.id, "co", P.one, k)]);
    expect(await drawAs(l.id, "co", P.one, k)).toEqual(twice.find((g) => g.ok));
    expect([(await state(P.one)).money, (await msgs("co")).filter((x) => x.kind === "gacha").length]).toEqual([90, 3]);
  },
  R41: async () => {
    await skillSet({ ...RAW, cntN: 1 });
    const got = await Promise.all([castIt(), castIt()]);
    expect([got.filter((g) => g.ok).length, await usedOf(), (await state(P.one)).hp, (await state(P.two)).hp]).toEqual([1, [1], 45, 60]);
    await skillSet({ ...RAW, cntN: 5 });
    const k = key();
    const twice = await Promise.all([castIt({ k }), castIt({ k })]);
    expect(await castIt({ k })).toEqual(twice.find((g) => g.ok));
    expect([await usedOf(), (await state(P.two)).hp]).toEqual([[2], 70]);
  },
};

describe("정답지 — W7-⑤(유대 · 스킬 · 뽑기)", () => {
  for (const l of SHEET.filter((x) => x.since === "W7-5" || x.id === "Y198")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("유대", () => {
  it("같이 판정하면 굴린 사람끼리 올라요 — 줄은 단계 · 협동 스킬이 바뀔 때만", async () => {
    const roll = async () => {
      expect((await press("co", "수레를 함께 민다", P.one)).ok).toBe(true);
      const block = (await sql`select data -> 'wait' ->> 'block' as b from app.w_runs where room_id = ${R.open}`)[0]!.b as string;
      for (const [who, c] of [["co", P.one], ["co2", P.two]] as const) expect((await call(who, "w_answer", R.open, block, { t: "roll" }, c, key())).ok, who).toBe(true);
    };
    await roll();
    const up = await bondDb(P.one, P.two);
    expect(up).toBe((await bv()).set.upChk);
    expect((await texts("co")).some((t) => t.includes("하나 · 두울 유대"))).toBe(false);
    await setBond(P.one, P.two, 29);
    await roll();
    expect(await bondDb(P.one, P.two)).toBe(29 + up);
    expect((await texts("guest")).filter((t) => t.includes("하나 · 두울 유대"))).toEqual([expect.stringMatching(/^하나 · 두울 유대 \+\d+ \(3\d\) · "믿음" 달성 · 협동 스킬 "등 맞대기" 해금$/)]);
  });
  it("[효과: 유대]는 방 사람끼리 · 0 아래로 안 내려감 · 유대 조건은 같은 방 누구와든 · 퀘스트 보상", async () => {
    const names = async () => (await good<EntryView>("co", "w_entries", R.open)).chips[P.one]!;
    await putAt(R.open, await placeOf("rest"));
    expect((await names()).find((c) => c.name === "서로의 비밀을 털어놓는다")!.lock).not.toBeNull();
    for (let i = 0; i < 3; i++) expect((await press("co", "모닥불 앞에서 이야기한다", P.one)).ok).toBe(true);
    // 사망한 세엣과는 안 올라요
    expect([await bondDb(P.one, P.two), await bondDb(P.one, P.dead)]).toEqual([30, 0]);
    expect((await names()).find((c) => c.name === "서로의 비밀을 털어놓는다")!.lock).toBeNull();
    for (let i = 0; i < 3; i++) await press("co", "말다툼을 벌인다", P.one);
    expect(await bondDb(P.one, P.two)).toBe(0);
    expect((await texts("member1")).some((t) => t.includes("유대 이미 최대치")), "이미 0").toBe(true);
    expect((await texts("co")).some((t) => t.includes("유대 이미 최대치"))).toBe(false);
    await putAt(R.open, await placeOf("market"));
    await press("co", "함께 하는 청소를 맡는다", P.one);
    await putAt(R.open, await placeOf("rest"));
    expect((await bv("co2", P.two)).others.find((o) => o.id === P.one)!.v).toBe(await bondDb(P.one, P.two));
  });
  it("끄면 GM에게만 한 줄 · 값은 그대로 남아서 켜면 다시 보여요", async () => {
    await setBond(P.one, P.two, 40);
    await setSys({ bond: false });
    await putAt(R.open, await placeOf("rest"));
    await press("co", "모닥불 앞에서 이야기한다", P.one);
    expect([await bondDb(P.one, P.two), (await texts("member1")).some((t) => t.includes("시스템 꺼짐 — 유대 건너뜀")), (await texts("co")).some((t) => t.includes("꺼짐"))]).toEqual([40, true, false]);
    expect((await good<PlayView>("co", "w_play", W.guest)).panes.bond).toBe(false);
    await setSys({ bond: true });
    expect((await bv()).others.find((o) => o.id === P.two)!.v).toBe(40);
  });
});

describe("스킬", () => {
  it("붙이면 주인에게 알림(이름 0) · 늘 붙는 효과는 모두의 상태 칸과 판정에 · 글이 바뀌지 않으면 그대로", async () => {
    await skillSet({ ...RAW, eff: [eff("stat", 2, { pick: "s1", dur: "always" })], cost: "none" });
    const note = (await sql`select * from app.notifications where kind = 'w_skill'`)[0]!;
    expect(note.to_id).toBe(PERSON_ID.co);
    expect(JSON.stringify(note)).not.toMatch(/하나|응급처치/);
    for (const who of ["guest", "co2", "co"] as const) expect((await good<PlayView>(who, "w_play", W.guest)).chars.find((c) => c.id === P.one)!.face.fx.map((f) => [f.from, f.k, f.amt]), who).toEqual([["스킬 효과", "stat", 2]]);
    // 늘 붙는 효과는 걸린 효과 표에 적히지 않아요
    expect((await sql`select 1 from app.w_effects`).length).toBe(0);
  });
  it("거절된 뒤 다시 신청: 스킬 글이 그대로면 붙인 효과도 그대로 · 글을 바꿨으면 지워져서 다시 붙여야 승인돼요", async () => {
    await sql`update app.w_worlds set approve = 'need' where id = ${W.closed}`;
    await addChar(sql, { id: "c-re", owner: PERSON_ID.co!, name: "네엣", world: W.closed, state: "wait" });
    const asked = async () => (await good<CharView>("member1", "w_char_get", "c-re")).asked;
    const reject = async () => good("member1", "w_char_decide", "c-re", await asked(), false, "다시요", key());
    const redo = (d: string) => good("co", "w_char_make", W.closed, "c-re", goodChar("네엣", { skill: { n: "응급처치", d } }), key());
    await skillSet(RAW, "c-re");
    await reject();
    await redo("네엣 스킬");
    expect((await good<CharView>("member1", "w_char_get", "c-re")).can.need, "글이 그대로").toBe(false);
    await reject();
    await redo("전혀 다른 스킬이에요");
    expect([await skillId("c-re"), (await good<CharView>("member1", "w_char_get", "c-re")).can.need]).toEqual(["no-skill", true]);
  });
  it("나가면 스킬 · 유대 · 천장 · 고정이 사라져요 · 세계를 지우면 같이", async () => {
    await skillSet();
    await setBond(P.one, P.two, 12);
    await sql`insert into app.w_gacha_pity (world_id, character_id, table_id, n) values (${W.guest}, ${P.one}, ${await listOf("gacha", "보급 상자")}, 3)`;
    await good("co", "w_bond_pin", P.one, P.two, true);
    await good("co", "w_leave", W.guest, key());
    expect([await skillId(), await bondDb(P.one, P.two), (await sql`select 1 from app.w_gacha_pity`).length, (await sql`select 1 from app.w_prefs where bond_pins <> '{}'`).length]).toEqual(["no-skill", 0, 0, 0]);
    await setBond(P.two, P.dead, 5);
    await sql`delete from app.w_worlds where id = ${W.guest}`;
    expect((await sql`select 1 from app.w_bonds`).length).toBe(0);
  });
});

describe("스킬 여럿 · 쓸 때 나오는 글(확정 2026-12-24)", () => {
  const cards = async (who: Person = "guest") => (await msgs(who)).filter((l) => l.kind === "skill");
  it("GM이 셋을 붙이면 셋 다 보이고 · 하나씩 쓰고 · 횟수는 스킬마다 따로 세요", async () => {
    await skillSet({ ...RAW, cntN: 1 });
    const b = await addSkill({ ...RAW, n: "기합", eff: [eff("hp", 3)], cost: "none", cntN: 1 });
    await addSkill({ ...RAW, n: "끈기", eff: [eff("stat", 2, { pick: "s1", dur: "always" })], cost: "none" });
    await addSkill({ ...RAW, n: "근성", eff: [eff("stat", 1, { pick: "s1", dur: "always" })], cost: "none" });
    expect((await bv()).skill!.list.map((k) => [k.n, k.kind, k.why])).toEqual([["응급처치", "use", null], ["기합", "use", null], ["끈기", "always", "skill_always"], ["근성", "always", "skill_always"]]);
    expect((await castIt({ what: b, to: null })).ok).toBe(true);
    await no(() => castIt({ what: b, to: null }), stop("skill_cnt"), "기합은 끝");
    expect((await bv()).skill!.list.map((k) => k.why)).toEqual([null, "skill_cnt", "skill_always", "skill_always"]);
    expect((await castIt()).ok, "응급처치는 아직").toBe(true);
    // 늘 붙는 스킬 둘이 같이 더해져요(모두에게 같은 겉)
    for (const who of ["guest", "co"] as const) expect((await good<PlayView>(who, "w_play", W.guest)).chars.find((c) => c.id === P.one)!.face.fx.map((f) => [f.from, f.amt]), who).toEqual([["스킬 효과", 2], ["스킬 효과", 1]]);
    expect((await good<CharView>("member1", "w_char_get", P.one)).skillRaws.map((r) => r.n)).toEqual(["응급처치", "기합", "끈기", "근성"]);
    expect((await good<CharView>("guest", "w_char_get", P.one)).skillRaws).toEqual([]);
  });
  it("세계의 대사 → 대사 → 설명 → 바뀐 것 차례로 · 비운 것은 안 나와요 · 세계의 대사는 GM만 정해요", async () => {
    const say = "(닉네임) 이 (스킬)로 세상을 엽니다.";
    for (const who of ["co", "guest"] as const) expect((await call(who, "w_save", W.guest, { skillSay: { from: "", to: say } }, key())).ok, who).toBe(false);
    await good("member1", "w_save", W.guest, { skillSay: { from: "", to: say } }, key());
    await skillSet({ ...RAW, n: "봄볕", eff: [eff("hp", 7)], cost: "none", cntN: 3 });
    const id = await skillId();
    await good("co", "w_skill_text", P.one, id, { say: "신나는 봄 시간", desc: "봄볕의\n봄볕" }, key());
    await castIt({ to: null });
    const a = (await cards()).at(-1)!;
    expect(a.flow).toMatchObject({ head: "하나가 봄볕으로 세상을 엽니다.", say: "신나는 봄 시간", desc: "봄볕의\n봄볕", fx: ["체력 +7 (57 / 100)"] });
    expect(a.text).toBe('하나가 봄볕으로 세상을 엽니다.\n"신나는 봄 시간"\n봄볕의\n봄볕\n체력 +7 (57 / 100)');
    await good("co", "w_skill_text", P.one, id, { say: "", desc: "봄볕" }, key());
    await castIt({ to: null });
    expect((await cards()).at(-1)!.text).toBe("하나가 봄볕으로 세상을 엽니다.\n봄볕\n체력 +7 (64 / 100)");
    // 여러 사람에게 걸리면 사람마다 한 줄
    await skillSet({ ...RAW, n: "봄볕", eff: [eff("hp", 7, { tg: "room" })], cost: "none", cntN: 9 });
    await castIt({ to: null });
    expect(((await cards()).at(-1)!.flow as SkillCard).fx).toEqual(["하나 체력 +7 (71 / 100)", "두울 체력 +7 (57 / 100)"]);
  });
  it("안전 끝까지는 붙고 그 뒤는 거절돼요", async () => {
    await skillSet();
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data, owner_char, ord) select 'sk-' || i, ${W.guest}, 'skill', '스킬' || i, 'k' || i, ${sql.json(LAB_SKILL.data as never)}, ${P.one}, i + 1 from generate_series(1, ${SKILL.per - 1}) i`;
    expect((await bv()).skill!.list.length).toBe(SKILL.per);
    await no(() => call("member1", "w_skill_set", P.one, null, RAW, key()), stop("skill_full"), "끝");
    expect((await skillSet({ ...RAW, n: "고치기는 돼요" })).ok).toBe(true);
  });
});

describe("뽑기", () => {
  it("보상이면 결과가 바로 · 가방에 들어감 · 천장은 끝에 꼭 · 분류 전체에서도 나와요", async () => {
    // 늘 첫 줄(천장이 없으면 붕대만)
    _setRollForTests(() => 1);
    for (let i = 0; i < 4; i++) await press("co", "보급 상자를 뜯는다", P.one);
    const cards = (await msgs("guest")).filter((l) => l.kind === "gacha").map((l) => l.flow as GachaCard);
    expect(cards.map((c) => [c.st, c.who[0]!.id, c.rows.reduce((a, r) => a + r.t, 0)])).toEqual(Array(4).fill(["done", P.one, 3]));
    expect(await countOf(P.one, "은빛 열쇠고리"), "열 번째는 천장").toBe(1);
    expect(Number((await sql`select n from app.w_gacha_pity where character_id = ${P.one}`)[0]!.n)).toBe(2);
    await press("co2", "행운 상자 앞에 선다", P.two);
    const l = await drawLine("co2");
    expect((l.flow as GachaCard).rates[0]!.n).toMatch(/가운데 하나$/);
    expect((await drawAs(l.id, "co2", P.two)).ok).toBe(true);
    expect((await state(P.two)).money).toBe(90);
    expect(Number((await sql`select sum(n) as n from app.w_inventory where character_id = ${P.two}`)[0]!.n)).toBeGreaterThan(0);
  });
  it("행운 부적은 다음 뽑기 한 번에만 — 카드의 확률은 그대로", async () => {
    const charm = await put(P.one, "행운 부적", 1);
    expect((await call("co", "w_item_use", R.open, P.one, charm, null, key())).ok).toBe(true);
    expect((await sql`select 1 from app.w_effects where character_id = ${P.one}`).length).toBe(1);
    await press("co", "보급 상자를 뜯는다", P.one);
    expect((await sql`select 1 from app.w_effects where character_id = ${P.one}`).length).toBe(0);
  });
});

describe("홈 백업 — 유대 · 스킬 · 천장", () => {
  it("들어가고 되돌아와요 · 고정한 사람은 화면 설정이라 안 넣어요 · 틀린 줄은 버려요", async () => {
    await setBond(P.one, P.two, 33);
    await skillSet();
    await good("co", "w_skill_text", P.one, await skillId(), { say: "참아", desc: "붕대" }, key());
    await addSkill({ ...RAW, n: "기합" });
    const gc = await listOf("gacha", "보급 상자");
    await sql`insert into app.w_gacha_pity (world_id, character_id, table_id, n) values (${W.guest}, ${P.one}, ${gc}, 4)`;
    await good("co", "w_bond_pin", P.one, P.two, true);
    const cut = (await sql.begin("isolation level repeatable read read only", (tx) => takeSnapshot(tx))) as unknown as { data: Record<string, Record<string, unknown>[]> };
    expect([cut.data.w_bonds!.length, cut.data.w_gacha_pity!.length, "w_prefs" in cut.data]).toEqual([1, 1, false]);
    const cols = await tableCols(sql);
    const run = async (data: typeof cut.data, see: (tx: TransactionSql) => Promise<void>, how: "replace" | "merge" = "replace") => {
      const picked = pickBackup(JSON.parse(JSON.stringify(data)), cols, true)!;
      await rolledBack(sql, async (tx) => {
        if (how === "merge") await tx`delete from app.w_worlds where id = ${W.guest}`;
        await tx`delete from app.w_bonds`;
        await applyBackup({ tx, store: () => memoryStore(), afterCommit: () => {} }, picked, { mode: how, same: true, viewer: { ...GUEST, id: PERSON_ID.owner, role: "owner" as const }, uploads: new Map(), now: new Date(), cols });
        await see(tx);
      });
      return picked.skipped;
    };
    for (const how of ["replace", "merge"] as const) expect(await run(cut.data, async (tx) => {
      expect((await tx`select a, b, n from app.w_bonds`).map((r) => ({ ...r }))).toEqual([{ a: pair(P.one, P.two)[0], b: pair(P.one, P.two)[1], n: 33 }]);
      expect((await tx`select character_id, table_id, n from app.w_gacha_pity`).map((r) => ({ ...r }))).toEqual([{ character_id: P.one, table_id: gc, n: 4 }]);
      expect((await tx`select name, owner_char, data ->> 'say' as say, data ->> 'desc' as d from app.w_list_items where kind = 'skill' order by ord`).map((r) => ({ ...r }))).toEqual([{ name: "응급처치", owner_char: P.one, say: "참아", d: "붕대" }, { name: "기합", owner_char: P.one, say: null, d: null }]);
    }, how), how).toBe(0);
    // 틀린 줄: 끝을 넘음 · 차례가 거꾸로 · 다른 세계의 캐릭터 · 없는 표 · 남의 세계 캐릭터의 스킬
    const bad = JSON.parse(JSON.stringify(cut.data)) as typeof cut.data;
    const [b0, p0] = [bad.w_bonds![0]!, bad.w_gacha_pity![0]!];
    bad.w_bonds = [{ ...b0, n: 5000 }, { ...b0, a: b0.b, b: b0.a }, { ...b0, b: P.shut }, { ...b0, a: b0.a, b: b0.a }];
    bad.w_gacha_pity = [{ ...p0, n: -3 }, { ...p0, table_id: "no-such" }, { ...p0, character_id: P.shut }];
    for (const x of bad.w_list_items!) if (x.kind === "skill") x.owner_char = P.shut;
    await run(bad, async (tx) => {
      for (const r of await tx`select a, b, n from app.w_bonds`) expect([r.a < r.b, Number(r.n) <= 999, r.b !== P.shut && r.a !== P.shut]).toEqual([true, true, true]);
      expect((await tx`select 1 from app.w_gacha_pity where character_id = ${P.shut} or n < 0`).length).toBe(0);
      expect((await tx`select 1 from app.w_list_items where kind = 'skill'`).length).toBe(0);
    });
  });
});
