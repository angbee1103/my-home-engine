import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { ActFillView, CharBag, EntryView, MsgPage, PlacesView, PlayView, WorldDetail } from "@/lib/world/types";
import { addChar } from "../seed/charSeed";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { P, R, addRoom, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { seedState } from "../seed/stateSeed";
import { PERSON_ID } from "../seed/people";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect } from "./helpers";
import { canSend, fakeLiveEnv } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W5-③-가 "시간"(시간대 · 행동 횟수 · 장소 효과 — D11-W5-3).
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2) · 세엣(사망). 장소 연습실을 열면 시간대 낮 · 밤 · 탐색 하루 2번이 놓여요.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const NONE = { ok: false, error: "notfound" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
/** 연습실이 같이 켜 두는 훈련 횟수(교육 — W6-②) · 여기서는 아무도 안 써요 */
const TRAIN = { k: "train", left: 5, max: 5 };
let seq = 0;
const key = () => `t-time-${String(++seq).padStart(14, "0")}`;
const H = 3_600_000;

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
const texts = async (who: Person, room: string) => (await good<MsgPage>(who, "w_msgs", room, null)).lines.map((l) => l.text);
const press = (who: Person, entry: string, char: string | null, room: string = R.open) => call(who, "w_press", room, entry, char, 1, key());
const move = (who: Person, room: string, to: string, from: string | null) => call(who, "w_move", room, to, from, key());
const entries = (who: Person, room: string = R.open) => good<EntryView>(who, "w_entries", room);
const chipNames = (v: EntryView, char: string) => (v.chips[char] ?? []).map((c) => c.name);
const placeOf = async (k: string) => (await sql`select id from app.w_places where world_id = ${W.guest} and data ->> 'lab_key' = ${k}`)[0]!.id as string;
const entryOf = async (name: string) => (await sql`select id from app.w_entries where world_id = ${W.guest} and name = ${name}`)[0]!.id as string;
const tzOf = async (room: string) => Number((await sql`select tz from app.w_rooms where id = ${room}`)[0]!.tz);
const stateOf = async (char: string) => (await sql`select hp, money, acts, acts_at, place_at, at_room from app.w_char_state where character_id = ${char}`)[0]!;
const setState = (char: string, o: { money?: number; hp?: number }) =>
  sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${char}, ${W.guest}, ${o.hp ?? 100}, 0, 100, ${o.money ?? 0})
      on conflict (character_id) do update set money = ${o.money ?? 0}, hp = ${o.hp ?? 100}`;
const putAt = (room: string, place: string) => sql`update app.w_rooms set place_id = ${place} where id = ${room}`;
const rules = async () => (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as Record<string, unknown>;
const setRules = async (o: Record<string, unknown>) => sql`update app.w_world_private set rules = ${sql.json({ ...(await rules()), ...o } as never)} where world_id = ${W.guest}`;
const setDay = (day: number) =>
  sql`insert into app.w_world_state (world_id, day, updated_at) values (${W.guest}, ${day}, now()) on conflict (world_id) do update set day = excluded.day`;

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
  _setRollForTests(null);
  process.env.WORLD_LAB = "1";
  await good("member1", "w_lab", R.open, "places", null, key());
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
  Y77: async () => {
    const dig = await entryOf("잔해 뒤지기");
    expect((await press("co", dig, P.one)).ok).toBe(true);
    expect((await press("co", dig, P.one)).ok).toBe(true);
    const chip = (await entries("co")).chips[P.one]!.find((c) => c.name === "잔해 뒤지기")!;
    expect([chip.act, chip.lock]).toEqual([{ k: "explore", n: 1 }, "행동 횟수(탐색) 없음"]);
    const before = await texts("co", R.open);
    const st = await stateOf(P.one);
    expect(await press("co", dig, P.one)).toEqual(stop("act_none"));
    expect(await texts("co", R.open)).toEqual(before);
    expect((await stateOf(P.one)).acts).toEqual(st.acts);
    // 다른 사람의 행동 횟수는 그대로
    expect((await stateOf(P.two)).acts ?? {}).toEqual({});
    // GM 각성제처럼 채우면 다시 돼요(GM 채우기)
    await good("member1", "w_act_fill", W.guest, key());
    expect((await press("co", dig, P.one)).ok).toBe(true);
  },
  "R12-act": async () => {
    const [yard, store] = [await placeOf("yard"), await placeOf("store")];
    const dig = await entryOf("잔해 뒤지기");
    await press("co", dig, P.one);
    await press("co", dig, P.one);
    const [a, b] = [await stateOf(P.one), await stateOf(P.two)];
    const got = await move("co", R.open, store, yard);
    expect(got).toMatchObject({ ok: false, error: "blocked" });
    expect((await sql`select place_id from app.w_rooms where id = ${R.open}`)[0]!.place_id).toBe(yard);
    const [a2, b2] = [await stateOf(P.one), await stateOf(P.two)];
    expect([a2.acts, a2.money]).toEqual([a.acts, a.money]);
    expect([b2.acts, b2.money]).toEqual([b.acts, b.money]);
    // 채우면 둘 다 하나씩 내고 옮겨요
    await good("member1", "w_act_fill", W.guest, key());
    expect((await move("co", R.open, store, yard)).ok).toBe(true);
    expect([(await stateOf(P.one)).acts, (await stateOf(P.two)).acts]).toEqual([{ explore: 1 }, { explore: 1 }]);
  },
  "P5-acts": async () => {
    const [yard, store] = [await placeOf("yard"), await placeOf("store")];
    const dig = await entryOf("잔해 뒤지기");
    await press("co", dig, P.one);
    await press("co", dig, P.one);
    // 상태 칸: 주인 · GM 쪽만
    expect((await good<CharBag>("co", "w_bag", P.one)).acts).toEqual([{ k: "explore", left: 0, max: 2 }, TRAIN]);
    expect((await good<CharBag>("member1", "w_bag", P.one)).acts).toEqual([{ k: "explore", left: 0, max: 2 }, TRAIN]);
    for (const who of peopleOf(line("P5-acts"))) {
      const r = await call(who, "w_bag", P.one);
      expect(r.ok, who).toBe(false);
      expect(JSON.stringify(r)).not.toContain("explore");
    }
    // 쓴 뒤의 줄은 누른 사람(과 GM 쪽)에게만
    expect((await texts("co", R.open)).some((t) => t.startsWith("행동 횟수(탐색) 1 사용"))).toBe(true);
    expect((await texts("co2", R.open)).some((t) => t.includes("사용 · 남은 횟수"))).toBe(false);
    // 진입 줄은 내 캐릭터 것만
    expect(Object.keys((await entries("co2")).chips)).toEqual([P.two]);
    // 지도의 모자란 사람 줄 — 남의 캐릭터는 수 없이 "모자람"만
    const lackOf = async (who: Person, room: string) => (await good<PlacesView>(who, "w_places", W.guest, room)).list.find((p) => p.id === store)!.lack;
    expect(await lackOf("co", R.open)).toEqual([{ name: "하나", what: "행동 횟수(탐색)", have: 0, need: 1 }]);
    // 두울이 만든 방(하나 · 두울) — 두울에게 하나의 수는 안 가요
    await addRoom(sql, "r-t4", "두울의 방", { made_by: PERSON_ID.co2!, chars: [P.one, P.two] });
    await putAt("r-t4", yard);
    expect(await lackOf("co2", "r-t4")).toEqual([{ name: "하나", what: "행동 횟수(탐색)", have: -1, need: 1 }]);
    expect(yard).toBeTruthy();
  },
  Y78: async () => {
    const stars = await entryOf("별자리를 본다");
    expect(chipNames(await entries("co"), P.one)).not.toContain("별자리를 본다");
    expect(((await entries("member1")).gm ?? []).map((c) => c.name)).not.toContain("별자리를 본다");
    expect(chipNames(await entries("guest"), P.one)).not.toContain("별자리를 본다");
    expect(await press("co", stars, P.one)).toEqual(NONE);
    expect(await press("member1", stars, null)).toEqual(NONE);
    // 밤이 되면 나타나요
    expect((await press("co", await entryOf("밤까지 기다린다"), P.one)).ok).toBe(true);
    expect(chipNames(await entries("co"), P.one)).toContain("별자리를 본다");
    expect((await press("co", stars, P.one)).ok).toBe(true);
  },
  Y79: async () => {
    await addRoom(sql, "r-t2", "옆방", { made_by: PERSON_ID.co2!, chars: [P.two] });
    await putAt("r-t2", await placeOf("yard"));
    await setDay(3);
    expect((await press("co", await entryOf("쉬기"), P.one)).ok).toBe(true);
    expect([await tzOf(R.open), await tzOf("r-t2")]).toEqual([1, 0]);
    expect(Number((await sql`select day from app.w_world_state where world_id = ${W.guest}`)[0]!.day)).toBe(3);
    expect(await texts("co", R.open)).toContain("밤이 되었다.");
    expect(await texts("co2", "r-t2")).not.toContain("밤이 되었다.");
    const p = await good<PlayView>("co2", "w_play", W.guest);
    expect([p.rooms.find((r) => r.id === R.open)!.tz, p.rooms.find((r) => r.id === "r-t2")!.tz]).toEqual(["밤", "낮"]);
    // 한 바퀴 — 다시 낮, 일차는 그대로
    expect((await press("co", await entryOf("쉬기"), P.one)).ok).toBe(true);
    expect(await tzOf(R.open)).toBe(0);
    expect(Number((await sql`select day from app.w_world_state where world_id = ${W.guest}`)[0]!.day)).toBe(3);
    // 정한 시간대가 지금과 같으면 그대로 · GM에게만 한 줄
    await press("co", await entryOf("밤까지 기다린다"), P.one);
    const n = (await texts("co", R.open)).length;
    await press("co", await entryOf("밤까지 기다린다"), P.one);
    expect(await tzOf(R.open)).toBe(1);
    expect((await texts("member1", R.open)).some((t) => t.startsWith("시간대 변경 없음"))).toBe(true);
    expect((await texts("co", R.open)).length).toBe(n + 1); // 누른 줄 하나만
  },
  Y80: async () => {
    const g = (await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!;
    const save = (who: Person, patch: Record<string, unknown>) => call(who, "w_save", W.guest, Object.fromEntries(Object.entries(patch).map(([k, to]) => [k, { from: (g.time as Record<string, unknown>)[k], to }])), key());
    expect(g.time.tzOn).toBe(true);
    expect(await save("member1", { tzOn: false })).toEqual(stop("rules_locked"));
    expect(await save("member1", { tzN: ["낮", "밤", "새벽"] })).toEqual(stop("rules_locked"));
    expect(await save("member1", { tzN: ["낮", ""] })).toMatchObject({ ok: false, error: "invalid" });
    for (const who of ["co", "guest", "owner"] as Person[]) expect((await save(who, { tzN: ["아침", "밤"] })).ok, who).toBe(false);
    // 이름은 돼요
    expect((await save("member1", { tzN: ["아침", "한밤"] })).ok).toBe(true);
    expect((await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!.time.tzN).toEqual(["아침", "한밤"]);
  },
  Y81: async () => {
    const rad = await placeOf("rad");
    await putAt(R.open, rad);
    const t0 = Date.now() - 3 * H - 60_000;
    const pat = { p: rad, t: t0, l: t0, c: [0] };
    for (const c of [P.one, P.dead]) await sql`update app.w_char_state set place_at = ${sql.json(pat as never)}, at_room = ${R.open} where character_id = ${c}`;
    const deadHp = (await sql`select hp from app.w_char_state where character_id = ${P.dead}`)[0]?.hp;
    // 두 사람이 같은 때에 봐요(같은 방의 다른 진입 누름 · 차례대로)
    const dig = await entryOf("계측기를 본다");
    const got = await Promise.all([press("co", dig, P.one), press("co2", dig, P.two)]);
    expect(got.filter((g) => g.ok).length).toBeGreaterThanOrEqual(1);
    expect(Number((await stateOf(P.one)).hp)).toBe(97);
    expect((await texts("co", R.open)).filter((t) => t.startsWith("방사능 구역: ")).length).toBe(1);
    // 사망한 캐릭터는 안 받아요
    expect((await sql`select hp from app.w_char_state where character_id = ${P.dead}`)[0]?.hp).toBe(deadHp);
    // 쉬는 중에는 안 흘러요 — 쉰 시간은 빼고 세요
    await sql`update app.w_worlds set status = 'rest' where id = ${W.guest}`;
    const t1 = Date.now() - 5 * H;
    await sql`update app.w_char_state set place_at = ${sql.json({ p: rad, t: t1, l: t1, c: [0] } as never)}, hp = 90 where character_id = ${P.one}`;
    await good("member1", "w_act_fill", W.guest, key()); // 어떤 문이든 판을 다시 실어요
    await press("co", dig, P.one);
    expect(Number((await stateOf(P.one)).hp)).toBe(90);
    const after = (await stateOf(P.one)).place_at as { t: number; l: number };
    expect(after.t).toBeGreaterThan(t1 + 4 * H);
  },
  Y83: async () => {
    const dig = await entryOf("잔해 뒤지기");
    await press("co", dig, P.one);
    for (const who of peopleOf(line("Y83"))) expect((await call(who, "w_act_fill", W.guest, key())).ok, who).toBe(false);
    expect((await stateOf(P.one)).acts).toEqual({ explore: 1 });
    expect(await good<{ n: number }>("member2", "w_act_fill", W.guest, key())).toEqual({ n: 1 });
    expect((await stateOf(P.one)).acts).toEqual({});
    expect(await good<{ n: number }>("member1", "w_act_fill", W.guest, key())).toEqual({ n: 0 });
    expect(Number((await sql`select count(*)::int as n from app.w_gm_log where world_id = ${W.guest} and what = 'act_fill'`)[0]!.n)).toBe(2);
    expect((await texts("co", R.open)).filter((t) => t === "GM — 모든 캐릭터의 행동 횟수 충전").length).toBe(1);
    // 준비 중인 세계 = 거절(세계 줄도 안 바뀜)
    expect((await call("member1", "w_act_fill", W.prep, key())).ok).toBe(false);
  },
  Y84: async () => {
    const dig = await entryOf("잔해 뒤지기");
    await press("co", dig, P.one);
    await press("co", dig, P.one);
    await press("co2", dig, P.two);
    // 창: GM 쪽만 · 그 밖은 없는 것과 같은 답(남은 수 0)
    const view = await good<ActFillView>("member1", "w_act_view", R.open);
    expect(view.kinds).toEqual([{ k: "explore", max: 2 }, { k: "train", max: 5 }]);
    expect(view.room.map((c) => [c.name, c.acts])).toEqual([["하나", [{ k: "explore", left: 0, max: 2 }, TRAIN]], ["두울", [{ k: "explore", left: 1, max: 2 }, TRAIN]]]);
    expect(view.world).toBe(2);
    expect((await good<ActFillView>("member2", "w_act_view", R.open)).room.length).toBe(2);
    for (const who of peopleOf(line("Y84"))) {
      const r = await call(who, "w_act_view", R.open);
      // 로그인 안 한 사람 = 로그인 필요 · 그 밖은 없는 것과 같은 답 — 어느 쪽이든 남은 수 0
      expect(r, who).toEqual(who === "guest" ? { ok: false, error: "forbidden" } : NONE);
      expect(JSON.stringify(r)).not.toContain("explore");
      expect((await call(who, "w_act_fill", W.guest, { chars: [P.one], add: { explore: 1 } }, key())).ok, who).toBe(false);
    }
    // 고른 사람만 · n번 — 하나는 1번만(남은 1), 두울은 그대로
    expect(await good<{ n: number }>("member1", "w_act_fill", W.guest, { chars: [P.one], add: { explore: 1 } }, key())).toEqual({ n: 1 });
    expect([(await stateOf(P.one)).acts, (await stateOf(P.two)).acts]).toEqual([{ explore: 1 }, { explore: 1 }]);
    // 쓴 것보다 많이 채워도 하루 끝까지만
    expect(await good<{ n: number }>("member2", "w_act_fill", W.guest, { chars: [P.one, P.two], add: { explore: 9 } }, key())).toEqual({ n: 2 });
    expect([(await stateOf(P.one)).acts, (await stateOf(P.two)).acts]).toEqual([{}, {}]);
    expect((await good<ActFillView>("member1", "w_act_view", R.open)).room.map((c) => c.acts[0]!.left)).toEqual([2, 2]);
    // 줄 — 이름만(숫자 0) · 방의 모두가 읽어요
    const got = await texts("co2", R.open);
    expect(got).toContain("GM — 하나의 행동 횟수 충전");
    expect(got).toContain("GM — 하나 · 두울의 행동 횟수 충전");
    expect(got.filter((t) => t.startsWith("GM이 ") && /\d/.test(t))).toEqual([]);
    // 사망 · 남의 세계 · 없는 캐릭터 · 틀린 양 = 값이 틀림(아무것도 안 바뀜)
    for (const pick of [{ chars: [P.dead], add: { explore: 1 } }, { chars: [P.shut], add: { explore: 1 } }, { chars: ["p-nobody"], add: { explore: 1 } }, { chars: [P.one], add: { explore: 0 } }, { chars: [P.one], add: { sleep: 1 } }, { chars: [], add: { explore: 1 } }, { chars: [P.one], add: {} }])
      expect((await call("member1", "w_act_fill", W.guest, pick, key())).ok, JSON.stringify(pick)).toBe(false);
    expect(Number((await sql`select count(*)::int as n from app.w_gm_log where world_id = ${W.guest} and what = 'act_fill'`)[0]!.n)).toBe(2);
  },
  Y85: async () => {
    const [yard, store, f2] = [await placeOf("yard"), await placeOf("store"), await placeOf("f2")];
    // GM의 캐릭터 하나를 이 방에(GM이면서 플레이)
    await addChar(sql, { id: "p-gmc", owner: PERSON_ID.member1!, name: "지엠캐", world: W.guest });
    await sql`insert into app.w_room_chars (room_id, character_id, added_at) values (${R.open}, 'p-gmc', now())`;
    await setState("p-gmc", { money: 50 });
    const dig = await entryOf("잔해 뒤지기");
    await press("co", dig, P.one);
    await press("co", dig, P.one);
    const logs = async () => Number((await sql`select count(*)::int as n from app.w_gm_log where world_id = ${W.guest} and what = 'room_move'`)[0]!.n);
    const asChar = (who: Person, to: string, from: string | null) => call(who, "w_move", R.open, to, from, "char", key());
    const asGm = (who: Person, to: string, from: string | null) => call(who, "w_move", R.open, to, from, "gm", key());
    // 캐릭터 모드: 연결 안 된 곳 · 비용 모자람 = 참여자처럼 거절 · 아무것도 안 바뀜
    expect(await asChar("member1", f2, yard)).toMatchObject({ ok: false });
    expect(await asChar("member1", store, yard)).toMatchObject({ ok: false, error: "blocked" });
    expect((await sql`select place_id from app.w_rooms where id = ${R.open}`)[0]!.place_id).toBe(yard);
    expect(await logs()).toBe(0);
    // GM 쪽이 아닌 사람이 'GM 모드'를 보내도 검사 그대로
    expect(await asGm("co", store, yard)).toMatchObject({ ok: false, error: "blocked" });
    // 채운 뒤 캐릭터 모드 = 모두 비용을 내요(GM 캐릭터도) · 손댄 기록 0
    await good("member1", "w_act_fill", W.guest, key());
    expect((await asChar("member1", store, yard)).ok).toBe(true);
    expect([(await stateOf(P.one)).acts, (await stateOf("p-gmc")).acts]).toEqual([{ explore: 1 }, { explore: 1 }]);
    expect(await logs()).toBe(0);
    // GM 모드 = 비상구 그대로(검사 · 비용 없이 · 손댄 기록)
    expect((await asGm("member1", f2, store)).ok).toBe(true);
    expect((await stateOf("p-gmc")).acts).toEqual({ explore: 1 });
    expect(await logs()).toBe(1);
    // 지도 겉: 캐릭터 모드면 GM 쪽도 참여자가 보는 지도(GM 표시 0)
    expect((await good<PlacesView>("member1", "w_places", W.guest, R.open, null, "char")).gm).toBeFalsy();
    expect((await good<PlacesView>("member1", "w_places", W.guest, R.open, null)).gm).toBe(true);
  },
  R25: async () => {
    await setRules({ refillBase: "day", refill: "day" });
    await setDay(1);
    const dig = await entryOf("잔해 뒤지기");
    await press("co", dig, P.one);
    await press("co", dig, P.one);
    expect(await press("co", dig, P.one)).toEqual(stop("act_none"));
    // 일차가 넘어갔어요 — 두 방에서 거의 같이 눌러도 채우기는 한 번
    await setDay(2);
    await addRoom(sql, "r-t3", "다른 방", { made_by: PERSON_ID.co!, chars: [P.one] });
    await putAt("r-t3", await placeOf("yard"));
    const both = await Promise.all([press("co", dig, P.one, R.open), press("co", dig, P.one, "r-t3")]);
    expect(both.every((g) => g.ok)).toBe(true);
    expect((await stateOf(P.one)).acts).toEqual({ explore: 2 });
    expect((await stateOf(P.one)).acts_at).toBe("d:2");
    // GM이 일차를 낮췄다가 다시 올려도 같은 일차에서는 또 안 채워져요
    await setDay(1);
    expect(await press("co", dig, P.one)).toEqual(stop("act_none"));
    await setDay(2);
    expect(await press("co", dig, P.one)).toEqual(stop("act_none"));
    await setDay(3);
    expect((await press("co", dig, P.one)).ok).toBe(true);
    expect((await stateOf(P.one)).acts_at).toBe("d:3");
  },
};

describe("정답지 — W5-③-가(시간대 · 행동 횟수 · 장소 효과)", () => {
  for (const l of SHEET.filter((x) => x.since === "W5-3")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("시간 연습실", () => {
  it("장소 효과 — 들어올 때(약초밭) · 턴마다(유독 늪) · 머무는 동안(쉼터) · 장소 카드에 효과 줄", async () => {
    const [yard, herb, swamp, rest] = [await placeOf("yard"), await placeOf("herb"), await placeOf("swamp"), await placeOf("rest")];
    await sql`update app.w_char_state set hp = 50 where character_id = any(${[P.one, P.two]})`;
    const card = (await good<PlacesView>("co", "w_places", W.guest, R.open)).list.find((p) => p.id === swamp)!;
    expect(card.fx).toEqual([{ when: "턴마다", text: "체력 −3" }]);
    expect((await move("co", R.open, herb, yard)).ok).toBe(true);
    expect([Number((await stateOf(P.one)).hp), Number((await stateOf(P.two)).hp)]).toEqual([55, 55]);
    expect((await texts("co", R.open)).some((t) => t.startsWith("약초밭: "))).toBe(true);
    expect((await move("co", R.open, yard, herb)).ok).toBe(true);
    expect((await move("co", R.open, swamp, yard)).ok).toBe(true);
    const hp = Number((await stateOf(P.one)).hp);
    expect((await press("co", await entryOf("숨을 고른다"), P.one)).ok).toBe(true);
    expect(Number((await stateOf(P.one)).hp)).toBe(hp - 3);
    expect(Number((await stateOf(P.two)).hp)).toBe(hp); // 두울의 턴이 아니라서
    // 머무는 동안 — 쉼터에서만 주스탯 +1(떠나면 끝)
    expect((await move("co", R.open, yard, swamp)).ok).toBe(true);
    expect((await move("co", R.open, rest, yard)).ok).toBe(true);
    const stat = async () => {
      const c = (await good<PlayView>("co", "w_play", W.guest)).chars.find((x) => x.id === P.one)!;
      const id = Object.keys(c.stats)[0]!;
      return (c.face.stats[id] ?? 0) - (c.stats[id] ?? 0);
    };
    await press("co", await entryOf("숨을 고른다"), P.one).catch(() => null); // 쉼터엔 없는 진입(없음) — 판을 다시 싣는 길만
    expect(await stat()).toBe(1);
    expect((await move("co", R.open, yard, rest)).ok).toBe(true);
    expect(await stat()).toBe(0);
  });
  it("[잃기] · [얻기]의 행동 횟수 — 진짜 문으로 2/2 → 1/2 → 0/2(막힘) → 1/2 · 숫자는 그 사람과 GM에게만(P5)", async () => {
    const [slope, dig] = [await entryOf("가파른 비탈 앞에 선다"), await entryOf("잔해 뒤지기")];
    const pick = async (i: number) => {
      expect((await press("co", slope, P.one)).ok).toBe(true);
      const block = (await sql`select data -> 'wait' ->> 'block' as b from app.w_runs where room_id = ${R.open}`)[0]!.b as string;
      expect(await call("co", "w_answer", R.open, block, { t: "pick", n: i }, P.one, key())).toMatchObject({ ok: true });
      return (await good<CharBag>("co", "w_bag", P.one)).acts.find((a) => a.k === "explore");
    };
    expect(await pick(0)).toEqual({ k: "explore", left: 1, max: 2 });
    expect(await pick(0)).toEqual({ k: "explore", left: 0, max: 2 });
    expect(await press("co", dig, P.one)).toEqual(stop("act_none"));
    expect(await pick(1)).toEqual({ k: "explore", left: 1, max: 2 });
    expect((await press("co", dig, P.one)).ok).toBe(true);
    const line = (t: string) => t.includes("행동 횟수(탐색) 1 잃음 · 남은 횟수 0 / 2");
    expect([(await texts("co", R.open)).some(line), (await texts("member1", R.open)).some(line), (await texts("co2", R.open)).some((t) => t.includes("남은 횟수"))]).toEqual([true, true, false]);
  });
  it("[효과]로 하루 최대가 0이 되면 무제한이 아니라 막혀요 — 진입 · 상태 칸 0 / 0(확인 고침 2027-01-02)", async () => {
    const dig = await entryOf("잔해 뒤지기");
    await sql`update app.w_entries set data = jsonb_set(data, '{blocks}', ${sql.json([{ id: "cap", t: "effect", v: { list: [{ k: "act_max", pick: "explore", tg: "me", parts: [{ sign: -1, kind: "num", v: 2 }], min: null, max: null, unit: "n", dur: "day", cond: "none" }], who: "presser" } }] as never)}) where id = ${dig}`;
    expect((await press("co", dig, P.one)).ok).toBe(true);
    expect((await good<CharBag>("co", "w_bag", P.one)).acts).toContainEqual({ k: "explore", left: 0, max: 0 });
    expect(await press("co", dig, P.one)).toEqual(stop("act_none"));
  });
  it("각성제 · 에너지 바 — 행동 횟수 채우기 · 오늘 하루 +1", async () => {
    const dig = await entryOf("잔해 뒤지기");
    await press("co", dig, P.one);
    await press("co", dig, P.one);
    const item = async (name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = 'item' and name = ${name}`)[0]!.id as string;
    await sql`insert into app.w_inventory (id, world_id, character_id, item_id, n, ord) values ('b-bar', ${W.guest}, ${P.one}, ${await item("에너지 바")}, 1, 1), ('b-pill', ${W.guest}, ${P.one}, ${await item("각성제")}, 1, 2)`;
    expect((await call("co", "w_item_use", R.open, P.one, "b-bar", null, key())).ok).toBe(true);
    expect((await good<CharBag>("co", "w_bag", P.one)).acts).toEqual([{ k: "explore", left: 1, max: 3 }, TRAIN]);
    expect((await call("co", "w_item_use", R.open, P.one, "b-pill", null, key())).ok).toBe(true);
    expect((await good<CharBag>("co", "w_bag", P.one)).acts).toEqual([{ k: "explore", left: 3, max: 3 }, TRAIN]);
  });
});
