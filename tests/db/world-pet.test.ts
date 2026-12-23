import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { TransactionSql } from "postgres";
import { takeSnapshot } from "../../db/snapshot.mjs";
import { applyBackup } from "@/lib/server/backup/apply";
import { pickBackup, tableCols } from "@/lib/server/backup/read";
import { GUEST } from "@/lib/server/door";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { _setRollForTests } from "@/lib/world/server/sheet";
import { wakeResponse } from "@/lib/world/server/wake";
import { LAB_GAUGE_NAME, LAB_PET_NAME, type LabGaugeKey, type LabPetKey } from "@/lib/world/labLive";
import type { CharBag, EntryView, MsgPage, PetView, PlayView, WorldDetail } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { P, R, addRoom, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { addBag, seedState } from "../seed/stateSeed";
import { PERSON_ID } from "../seed/people";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect, rolledBack } from "./helpers";
import { fakeLiveEnv } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W7-④ "펫 · 생존 게이지"(D11-W7-4) + 장면 14.
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2) · 세엣(사망). 장소 연습실을 열어 게이지 넷 · 펫 셋 · 물건 · 진입이 놓여 있어요(R.open = 장터).
 * 하나 · 두울은 R.open에 같이 있고, 두울은 R.gm(모두)에도 있어요.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const NONE = { ok: false, error: "notfound" };
const FORBID = { ok: false, error: "forbidden" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
let seq = 0;
const key = () => `t-pet${String(++seq).padStart(16, "0")}`;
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
const texts = async (who: Person, room: string = R.open) => (await good<MsgPage>(who, "w_msgs", room, null)).lines.map((l) => l.text);
const press = async (who: Person, name: string, char: string | null, room: string = R.open) => call(who, "w_press", room, await entryOf(name), char, 1, key());
const placeOf = async (k: string) => (await sql`select id from app.w_places where world_id = ${W.guest} and data ->> 'lab_key' = ${k}`)[0]!.id as string;
const entryOf = async (name: string) => (await sql`select id from app.w_entries where world_id = ${W.guest} and name = ${name}`)[0]!.id as string;
const putAt = (room: string, place: string | null) => sql`update app.w_rooms set place_id = ${place} where id = ${room}`;
const rules = async () => (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as Record<string, unknown>;
const setSys = async (o: Record<string, boolean>) => { const r = await rules(); await sql`update app.w_world_private set rules = ${sql.json({ ...r, sys: { ...(r.sys as object), ...o } } as never)} where world_id = ${W.guest}`; };
const listOf = async (kind: string, name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = ${kind} and name = ${name}`)[0]!.id as string;
const setList = async (kind: string, name: string, o: object) => sql`update app.w_list_items set data = data || ${sql.json(o as never)} where id = ${await listOf(kind, name)}`;
const G = (k: LabGaugeKey) => listOf("gauge", LAB_GAUGE_NAME[k]);
const petId = (k: LabPetKey) => listOf("pet", LAB_PET_NAME[k]);
let ord = 50;
const put = async (char: string, name: string, n = 1, o: Parameters<typeof addBag>[4] = {}): Promise<string> => {
  const id = `b-${++ord}`;
  await addBag(sql, id, char, await listOf("item", name), { n, ord: ++ord, ...o });
  return id;
};
const countOf = async (char: string, name: string) => Number((await sql`select coalesce(sum(n), 0)::int as n from app.w_inventory where character_id = ${char} and item_id = ${await listOf("item", name)}`)[0]!.n);
const state = async (char: string) => (await sql`select * from app.w_char_state where character_id = ${char}`)[0]! as Record<string, unknown>;
const pet = async (char: string = P.one) => (await sql`select * from app.w_pets where character_id = ${char}`)[0] as Record<string, unknown> | undefined;
const face = async (char: string, who: Person = "co") => (await good<PlayView>(who, "w_play", W.guest)).chars.find((c) => c.id === char)!.face;
const gv = async (char: string, k: LabGaugeKey, who: Person = "co") => (await face(char, who)).gauges!.find((g) => g.n === LAB_GAUGE_NAME[k])!.v;
/** 게이지의 값과 셈한 때를 직접(o.h = 몇 시간 전까지 셈했나) */
const setG = async (char: string, k: LabGaugeKey, v: number, h = 0) => {
  const now = await sql`select gauges from app.w_char_state where character_id = ${char}`;
  const d = Number((await sql`select coalesce(max(day_n), 0) as d from app.w_world_state where world_id = ${W.guest}`)[0]!.d);
  const g = { ...((now[0]?.gauges as object) ?? {}), [await G(k)]: { v, t: Date.now() - h * H, d } };
  await sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money, gauges) values (${char}, ${W.guest}, 100, 0, 100, 0, ${sql.json(g)}) on conflict (character_id) do update set gauges = excluded.gauges`;
};
const pv = (who: Person = "co", char: string = P.one, room: string | null = R.open) => good<PetView>(who, "w_pet", char, room);
const spend = (who: Person, char: string, row: string, pick: string | null = null, room: string = R.open) => call(who, "w_item_use", room, char, row, pick, key());
const feed = (what: string, who: Person = "co", char: string = P.one, room: string = R.open, k = key()) => call(who, "w_pet_feed", room, char, what, k);
const dog = () => press("co", "떠돌이 개에게 손을 내민다", P.one);
const crow = (who: Person = "co", char: string = P.one) => press(who, "까마귀를 부른다", char);
const nextDay = (who: Person = "member1", room: string = R.open, day = 1) => call(who, "w_press", room, "e-day", null, day, key());
const hungry = (char: string, h: number) => sql`update app.w_pets set hung_at = hung_at - ${h} * interval '1 hour', alert_at = alert_at - ${h} * interval '1 hour' where character_id = ${char}`;
const bell = async (who: Person) => (await sql`select count from app.notifications where to_id = ${PERSON_ID[who as "co"]!} and kind = 'w_pet' and read_at is null`).map((r) => Number(r.count));
const look = (who: Person, room: string | null) =>
  sql`insert into app.w_prefs (world_id, member_id, here_room, here_at) values (${W.guest}, ${PERSON_ID[who as "co"]!}, ${room}, now()) on conflict (world_id, member_id) do update set here_room = ${room}, here_at = now()`;
/** 바뀐 것이 없나(가방 · 펫 · 상태 · 받을 것 · 대화 줄) */
async function no(r: () => Promise<unknown>, want: unknown, why: string): Promise<void> {
  const shot = async () => JSON.stringify([await sql`select * from app.w_inventory order by id`, await sql`select * from app.w_pets order by id`, await sql`select * from app.w_claims order by 1`, await sql`select character_id, hp, money, gauges from app.w_char_state order by 1`, (await sql`select count(*)::int as n from app.w_messages`)[0]!.n]);
  const before = await shot();
  expect(await r(), why).toEqual(want);
  expect(await shot(), why).toBe(before);
}
const WAKE_KEY = "wake-test-key-0123456789-abcdefghijk";
const wake = async (now?: Date) => {
  const work: Promise<unknown>[] = [];
  const r = await wakeResponse(new Request("http://localhost/api/cron/world", { method: "POST", headers: { authorization: `Bearer ${WAKE_KEY}` } }), { db: () => sql as never, now, log: () => undefined, background: (w) => void work.push(w) });
  await Promise.all(work);
  return { status: r.status, body: await r.text() };
};
const due = async (now = new Date()) => (await sql`select id from app.w_due_worlds(${now}, 50) as id`).map((r) => r.id as string);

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
  await sql`update app.w_char_state set hp = 100, pol = 0, men = 100 where world_id = ${W.guest}`;
  await putAt(R.open, await placeOf("market"));
  await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values ('e-day', ${W.guest}, null, '하루가 간다', 'act', 1, ${sql.json({ hide: "gm", blocks: [{ id: "dd1", t: "time", v: { mode: "day" } }] })})`;
  await sql`insert into app.home_secrets (name, value) values ('wake_key', ${WAKE_KEY}) on conflict (name) do update set value = ${WAKE_KEY}`;
});
afterAll(async () => {
  env.clear();
  delete process.env.WORLD_LAB;
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql`delete from app.home_secrets where name = 'wake_key'`;
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  "P5-pet": async () => {
    expect((await dog()).ok).toBe(true);
    expect((await call("co", "w_pet_name", R.open, P.one, "CANARYPET", key())).ok).toBe(true);
    for (const room of [R.open, null]) for (const who of peopleOf(line("P5-pet"))) expect(await call(who, "w_pet", P.one, room), who).toEqual(who === "guest" ? FORBID : NONE);
    expect(await call("co2", "w_pet", P.one, R.open)).toEqual(await call("co2", "w_pet", "no-such", R.open));
    // 주인 · GM 쪽은 봐요(GM은 못 눌러요)
    expect((await pv()).pet).toMatchObject({ n: "CANARYPET", kind: "떠돌이 개", stage: "강아지", hp: 30, max: 30, grow: 0 });
    for (const who of ["member1", "member2"] as const) expect(await pv(who)).toMatchObject({ can: false, pet: { n: "CANARYPET" } });
    // 이름 · 체력 · 번호가 다른 사람의 어느 화면에도 없음(버프의 출처는 "펫 효과"로만)
    const id = (await pet())!.id as string;
    for (const who of ["co2", "guest", "owner"] as const) {
      const all = JSON.stringify([await good(who, "w_play", W.guest), await good(who, "w_msgs", R.open, null)]);
      expect(all, who).not.toContain("CANARYPET");
      expect(all, who).not.toContain(id);
    }
    expect((await face(P.one, "guest")).fx.filter((f) => f.id.startsWith("pet:")).map((f) => [f.from, f.k, f.amt])).toEqual([["펫 효과", "roll_search", 1]]);
    expect(await call("co2", "w_bag", P.one)).toEqual(NONE);
    expect((await good<CharBag>("co", "w_bag", P.one)).pet).toMatchObject({ n: "CANARYPET", hp: 30 });
    // 얻은 줄은 방 모두
    expect((await texts("guest")).some((t) => t.includes('펫 "떠돌이 개"를 얻었어요'))).toBe(true);
  },
  Y11: async () => {
    const egg = await put(P.one, "이불에 싼 바구니", 2);
    expect((await spend("co", P.one, egg)).ok).toBe(true);
    expect([(await pet())!.pet_id, await countOf(P.one, "이불에 싼 바구니")]).toEqual([await petId("cat"), 1]);
    await no(() => spend("co", P.one, egg), stop("pet_have"), "이미 함께하는 펫");
    // 놓아주면 다시 쓸 수 있어요
    await good("co", "w_pet_free", R.open, P.one, key());
    expect((await spend("co", P.one, egg)).ok).toBe(true);
  },
  Y134: async () => {
    await dog();
    const jerky = await listOf("item", "육포");
    for (const c of [P.one, P.two]) await put(c, "육포", 3);
    await sql`update app.w_pets set hp = 5`;
    const doors = (who: Person, char: string, room: string) => [
      ["먹이", () => feed(jerky, who, char, room)], ["이름", () => call(who, "w_pet_name", room, char, "가", key())],
      ["버프", () => call(who, "w_pet_buff", room, char, P.two, key())], ["놓아주기", () => call(who, "w_pet_free", room, char, key())],
    ] as const;
    // 남의 펫 · GM 모드 · 구경꾼
    for (const who of ["co2", "guest", "member1", "owner"] as const) for (const [n, f] of doors(who, P.one, R.open)) await no(f, FORBID, `${who} ${n}`);
    // 방에 없음 · 사망 · 펫이 없음
    for (const [n, f] of doors("co", P.one, R.gm)) await no(f, stop("not_in_room"), `방에 없음 ${n}`);
    for (const [n, f] of doors("world_only", P.dead, R.open)) await no(f, stop("char_dead"), `사망 ${n}`);
    for (const [n, f] of doors("co2", P.two, R.open)) await no(f, stop("pet_none"), `펫 없음 ${n}`);
    // 버프 줄 사람: 다른 방 · 사망 · 없는 캐릭터
    await addRoom(sql, "r-p2", "옆방", { made_by: PERSON_ID.co!, chars: [P.one] });
    await no(() => call("co", "w_pet_buff", "r-p2", P.one, P.two, key()), stop("pet_who"), "그 방에 없는 사람");
    for (const to of [P.dead, P.shut, "no-such"]) await no(() => call("co", "w_pet_buff", R.open, P.one, to, key()), stop("pet_who"), to);
    // 다른 방의 진행에 묶임
    await sql`insert into app.w_runs (id, world_id, room_id, entry_id, presser, bound, data) values ('run-x', ${W.guest}, 'r-p2', 'e-x', ${P.one}, ${[P.one]}, ${sql.json({ snap: [] })})`;
    for (const [n, f] of doors("co", P.one, R.open)) await no(f, stop("char_busy"), `묶임 ${n}`);
    await sql`delete from app.w_runs`;
    await setSys({ pet: false });
    for (const [n, f] of doors("co", P.one, R.open)) await no(f, stop("pet_off"), `꺼진 시스템 ${n}`);
    expect(await call("co", "w_pet", P.one, R.open)).toEqual(stop("pet_off"));
    expect((await face(P.one)).fx.filter((f) => f.id.startsWith("pet:"))).toEqual([]);
  },
  "Y134-name": async () => {
    await dog();
    for (const v of ["가".repeat(13), 5, null, {}]) await no(() => call("co", "w_pet_name", R.open, P.one, v, key()), expect.objectContaining({ ok: false, error: "invalid" }), String(v));
    const before = (await texts("co")).length;
    expect(await good("co", "w_pet_name", R.open, P.one, "  바둑\n이\u200b ", key())).toMatchObject({ res: { win: true } });
    expect(String((await pet())!.name)).toMatch(/^바둑 ?이$/);
    await good("co", "w_pet_name", R.open, P.one, "", key());
    expect([(await pv()).pet!.n, (await texts("co")).length]).toEqual(["떠돌이 개", before]);
  },
  "Y134-free": async () => {
    await dog();
    for (const who of ["co2", "guest", "member1", "owner"] as const) await no(() => call(who, "w_pet_free", R.open, P.one, key()), FORBID, who);
    const before = (await texts("co")).length;
    const k = key();
    const a = await call("co", "w_pet_free", R.open, P.one, k);
    expect([a.ok, await pet(), (await texts("co")).length]).toEqual([true, undefined, before]);
    // 같은 번호표로 한 번 더 — 그 사이 얻은 새 펫은 그대로
    await dog();
    expect(await call("co", "w_pet_free", R.open, P.one, k)).toEqual(a);
    expect(await pet()).toBeDefined();
  },
  Y135: async () => {
    await dog();
    await sql`update app.w_pets set hp = 5`;
    const [jerky, can, ice] = [await listOf("item", "육포"), await listOf("item", "통조림"), await listOf("item", "얼음물")];
    await put(P.one, "얼음물", 1);
    await no(() => feed(ice), stop("pet_feed"), "먹이가 아님");
    await no(() => feed(jerky), stop("pet_feed"), "없는 물건");
    await no(() => feed("no-such"), stop("pet_feed"), "모르는 번호");
    const dogId = await petId("dog");
    await no(() => feed(dogId), stop("pet_feed"), "아이템이 아닌 줄");
    // 교환에 건 것
    const row = await put(P.one, "육포", 1);
    await good("co", "w_trade_offer", R.open, P.one, row, P.two, 1, "", key());
    await no(() => feed(jerky), stop("pet_feed"), "교환에 건 것");
    await sql`delete from app.w_trades`;
    // 장착 중
    await sql`update app.w_inventory set slot = 'weapon', slot_at = 0 where id = ${row}`;
    await no(() => feed(jerky), stop("pet_feed"), "장착 중");
    await sql`update app.w_inventory set slot = null, slot_at = 0 where id = ${row}`;
    // 퀘스트가 잠근 것
    const q = (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = 'quest' order by ord limit 1`)[0]!.id as string;
    await setList("quest", (await sql`select name from app.w_list_items where id = ${q}`)[0]!.name as string, { goals: [{ k: "give", x: jerky, c: 1 }] });
    await sql`insert into app.w_quests (world_id, character_id, quest_id, st, got_at) values (${W.guest}, ${P.one}, ${q}, 'got', now())`;
    await no(() => feed(jerky), stop("pet_feed"), "퀘스트가 잠근 것");
    await sql`delete from app.w_quests`;
    expect((await feed(jerky)).ok).toBe(true);
    // 체력도 성장도 다 참
    await sql`update app.w_pets set hp = 30, grow = 30`;
    await put(P.one, "통조림", 1);
    await no(() => feed(can), stop("pet_full"), "다 참");
    expect((await pv()).pet).toMatchObject({ full: true, stage: "다 자란 개", pct: 100 });
  },
  Y136: async () => {
    await dog();
    await sql`update app.w_pets set hp = 5`;
    await put(P.one, "육포", 1);
    // 문이 받는 칸은 방 · 캐릭터 · 무엇 · 번호표뿐 — 덧붙인 값은 버려져요
    await good("co", "w_pet_feed", R.open, P.one, await listOf("item", "육포"), key(), { hp: 999, grow: 999 }, 999);
    expect([(await pet())!.hp, (await pet())!.grow]).toEqual([15, 10]);
    for (const what of [{ item: "x", hp: 999 }, ["a"], 3]) await no(() => feed(what as never), expect.objectContaining({ ok: false, error: "invalid" }), JSON.stringify(what));
    const can = await put(P.one, "통조림", 1);
    await setG(P.one, "hunger", 10);
    await good("co", "w_item_use", R.open, P.one, can, null, key(), { gauge: 100 });
    expect(await gv(P.one, "hunger")).toBe(50); // 10 + 40(전투 밖에서 물건 쓰기는 턴이 아니에요)
  },
  Y137: async () => {
    await crow();
    await good("co", "w_pet_name", R.open, P.one, "CANARYPET", key());
    const lines = (await texts("co")).length;
    // 까마귀: 체력 10 · 1시간마다 −4 → 두 번이면 2(30% 아래) · 세 번이면 0
    await hungry(P.one, 2);
    await look("co", R.open);
    await good("co2", "w_due", W.guest);
    expect([(await pet())!.hp, (await pet())!.low, await bell("co"), await bell("co2")], "보고 있는 주인에게는 0").toEqual([2, true, [], []]);
    await sql`update app.w_pets set hp = 10, low = false, hung_at = now()`;
    await sql`update app.w_prefs set here_at = now() - interval '1 day'`;
    await hungry(P.one, 2);
    await sql`update app.w_pets set alert_at = now()`;
    await good("co2", "w_due", W.guest);
    expect([await bell("co"), await bell("co2"), await bell("member1")]).toEqual([[1], [], []]);
    // 같은 배고픔은 한 번만
    await good("co2", "w_due", W.guest);
    expect(await bell("co")).toEqual([1]);
    // 떠남도 한 번
    await hungry(P.one, 1);
    await good("co2", "w_due", W.guest);
    expect([(await pet())!.hp, await bell("co")]).toEqual([0, [2]]);
    // 알림의 글 · 줄에 펫 · 캐릭터의 이름 0 · 대화방 줄 0
    const note = (await sql`select * from app.notifications where kind = 'w_pet'`)[0]!;
    expect(JSON.stringify(note)).not.toMatch(/CANARYPET|까마귀|하나/);
    expect((await texts("co")).length).toBe(lines);
    expect(await pv()).toMatchObject({ pet: null, gone: "CANARYPET" });
  },
  Y138: async () => {
    const [yard, store] = [await placeOf("yard"), await placeOf("store")];
    await putAt(R.open, yard);
    await setG(P.one, "hunger", 50);
    await setG(P.two, "hunger", 5);
    const move = () => call("co", "w_move", R.open, store, yard, key());
    await no(move, stop("move_cost"), "두울의 배고픔이 모자람");
    const pin = (await good<{ list: { id: string; cost: string; lack: { name: string; what: string; have: number; need: number }[] }[] }>("co", "w_places", W.guest, R.open, P.one)).list.find((p) => p.id === store)!;
    expect([pin.cost.includes("배고픔 10"), pin.lack]).toEqual([true, [{ name: "두울", what: "배고픔", have: 5, need: 10 }]]);
    await setG(P.two, "hunger", 10);
    expect((await move()).ok).toBe(true);
    expect([await gv(P.one, "hunger"), await gv(P.two, "hunger")]).toEqual([35, 0]); // 비용 10 + 옮기는 턴 5
  },
  "R25-gauge": async () => {
    await setG(P.one, "mood", 60);
    await setG(P.two, "mood", 60);
    await addRoom(sql, "r-p2", "다른 방", { made_by: PERSON_ID.co!, chars: [P.one] });
    const got = await Promise.all([nextDay("member1", R.open), nextDay("member2", "r-p2")]);
    expect(got.some((g) => g.ok)).toBe(true);
    const n = Number((await sql`select day_n from app.w_world_state where world_id = ${W.guest}`)[0]!.day_n);
    const day = Number((await sql`select day from app.w_world_state where world_id = ${W.guest}`)[0]!.day);
    expect(n).toBe(day - 1);
    expect([await gv(P.one, "mood"), await gv(P.two, "mood")]).toEqual([60 - 20 * n, 60 - 20 * n]);
    // 한 번 더 넘어가면 한 번 더(두 번째부터는 있던 줄을 고치는 길이에요)
    await setG(P.one, "mood", 100);
    expect((await nextDay("member1", R.open, day)).ok).toBe(true);
    expect([Number((await sql`select day_n from app.w_world_state where world_id = ${W.guest}`)[0]!.day_n), await gv(P.one, "mood")]).toEqual([n + 1, 80]);
    await setG(P.one, "mood", 60 - 20 * n);
    // 다시 봐도 그대로
    await good("co", "w_due", W.guest);
    await good("co", "w_bag", P.one);
    expect(await gv(P.one, "mood")).toBe(60 - 20 * n);
    // GM이 일차 숫자를 건너뛰어 올려도 한 번이 아니라 "넘어간 수"로 — 숫자만 바꾸면 안 깎여요
    await sql`update app.w_world_state set day = day + 5 where world_id = ${W.guest}`;
    await good("co", "w_due", W.guest);
    expect(await gv(P.one, "mood")).toBe(60 - 20 * n);
  },
  "R25-pet": async () => {
    await setList("pet", LAB_PET_NAME.dog, { hunger: { when: "day", every: 1, amt: 7 } });
    await dog();
    await addRoom(sql, "r-p2", "다른 방", { made_by: PERSON_ID.co!, chars: [P.one] });
    await Promise.all([nextDay("member1", R.open), nextDay("member2", "r-p2")]);
    const n = Number((await sql`select day_n from app.w_world_state where world_id = ${W.guest}`)[0]!.day_n);
    expect(n).toBeGreaterThanOrEqual(1);
    await Promise.all([good("co", "w_due", W.guest), good("co2", "w_due", W.guest)]);
    expect((await pet())!.hp).toBe(30 - 7 * n);
  },
  R38: async () => {
    await dog();
    await sql`update app.w_pets set hp = 1`;
    const jerky = await listOf("item", "육포");
    await put(P.one, "육포", 1);
    const got = await Promise.all([feed(jerky), feed(jerky)]);
    expect(got.filter((g) => g.ok).length).toBe(1);
    expect([(await pet())!.hp, await countOf(P.one, "육포")]).toEqual([11, 0]);
    await put(P.one, "육포", 2);
    const k = key();
    const twice = await Promise.all([feed(jerky, "co", P.one, R.open, k), feed(jerky, "co", P.one, R.open, k)]);
    expect(twice.filter((g) => g.ok).length).toBeGreaterThanOrEqual(1);
    expect(await feed(jerky, "co", P.one, R.open, k)).toEqual(twice.find((g) => g.ok));
    expect([(await pet())!.hp, await countOf(P.one, "육포")]).toEqual([21, 1]);
  },
  R40: async () => {
    const egg = await put(P.one, "이불에 싼 바구니", 1);
    const [a, b] = await Promise.all([dog(), spend("co", P.one, egg)]);
    const [pets, claims, eggs] = [await sql`select pet_id from app.w_pets where character_id = ${P.one} and hp > 0`, await sql`select item_id from app.w_claims where character_id = ${P.one} and pet`, await countOf(P.one, "이불에 싼 바구니")];
    expect(pets.length).toBe(1);
    // 얻기가 먼저면 알은 막히고 그대로 · 알이 먼저면 얻기의 펫은 〈받을 것〉에(진행이 늦었다고 거절될 수도)
    if (pets[0]!.pet_id === (await petId("dog"))) expect([a.ok, b.ok, claims.length, eggs]).toEqual([true, false, 0, 1]);
    else expect([b.ok, claims.length, eggs]).toEqual([true, a.ok ? 1 : 0, 0]);
  },
};

describe("정답지 — W7-④(펫 · 생존 게이지)", () => {
  for (const l of SHEET.filter((x) => x.since === "W7-4")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("생존 게이지", () => {
  it("이름은 GM이 정한 그대로 모두가 봐요 · 턴마다 줄고 · 0이 되면 효과가 나고 0인 동안 차례마다 또 · 그 줄은 주인과 GM 쪽에게만", async () => {
    await setG(P.one, "hunger", 10);
    for (const who of ["guest", "co2", "owner"] as const) expect((await face(P.one, who)).gauges!.map((g) => g.n), who).toEqual(["배고픔", "체온", "기분", "땔감"]);
    await press("co", "구호 상자를 연다", P.one);
    expect([await gv(P.one, "hunger"), (await state(P.one)).hp]).toEqual([5, 100]);
    await press("co", "구호 상자를 연다", P.one);
    expect([await gv(P.one, "hunger"), (await state(P.one)).hp], "0이 됨").toEqual([0, 95]);
    await press("co", "구호 상자를 연다", P.one);
    expect((await state(P.one)).hp, "0인 채로 또").toBe(90);
    const mine = (await texts("co")).filter((t) => t.includes("배고픔"));
    expect(mine).toEqual(["하나 — 배고픔이 0이 됐어요 · 체력 −5 (95 / 100)", "하나 — 배고픔 0 · 체력 −5 (90 / 100)"]);
    expect((await texts("member1")).filter((t) => t.includes("배고픔"))).toEqual(mine);
    for (const who of ["co2", "guest", "owner"] as const) expect((await texts(who)).filter((t) => t.includes("배고픔")), who).toEqual([]);
    // 두울은 자기 턴이 아니라 그대로
    expect(await gv(P.two, "hunger")).toBe(100);
  });
  it("실제 시간마다: 볼 때 밀린 만큼 · 0인 동안만 힘 −2 · 채우면 바로 사라짐 · 방을 안 열어도 세계를 열면 셈해요", async () => {
    const stat = (await face(P.one)).stats;
    const s = Object.keys(stat)[0]!;
    await setG(P.one, "warm", 25, 2.5);
    await good("co2", "w_due", W.guest);
    expect(await gv(P.one, "warm")).toBe(5);
    await setG(P.one, "warm", 15, 2.5);
    await good("co2", "w_due", W.guest);
    const f = await face(P.one, "guest");
    expect([f.gauges!.find((g) => g.n === "체온")!.v, f.fx.filter((x) => x.id.startsWith("gz:")).map((x) => [x.from, x.k, x.amt])]).toEqual([0, [["체온", "stat", -2]]]);
    expect(f.stats[(f.fx.find((x) => x.id.startsWith("gz:"))!.pick || s) as keyof typeof f.stats]).toBe(stat[(f.fx.find((x) => x.id.startsWith("gz:"))!.pick || s) as keyof typeof stat]! - 2);
    const row = await put(P.one, "핫팩", 1);
    expect((await spend("co", P.one, row)).ok).toBe(true);
    const g = await face(P.one);
    expect([g.gauges!.find((x) => x.n === "체온")!.v, g.gauges!.find((x) => x.n === "기분")!.v, g.fx.filter((x) => x.id.startsWith("gz:")).length]).toEqual([60, 70, 0]);
  });
  it("쉬는 동안에는 안 줄어요(쉬는 중에 아무도 안 열어도 · 다시 시작해도) — 쉬기 전 몫은 그대로 세요", async () => {
    await setG(P.one, "warm", 80);
    await good("member1", "w_status", W.guest, "live", "rest", key());
    // 다섯 시간 쉬었어요
    await sql`update app.w_world_state set rest_at = rest_at - interval '5 hours' where world_id = ${W.guest}`;
    await setG(P.one, "warm", 80, 6.1); // 쉬기 한 시간 남짓 앞까지 셈해 둔 것
    await good("co", "w_due", W.guest);
    expect(await gv(P.one, "warm"), "쉬는 중").toBe(80);
    await good("member1", "w_status", W.guest, "rest", "live", key());
    await good("co", "w_due", W.guest);
    expect(await gv(P.one, "warm"), "쉬기 앞의 한 시간만").toBe(70);
    expect(Number((await sql`select rest_ms from app.w_world_state where world_id = ${W.guest}`)[0]!.rest_ms)).toBeGreaterThan(4.9 * H);
  });
  it("시스템을 끄면 막대도 효과도 없고, 다시 켜면 켠 때부터 세요(며칠 치가 한꺼번에 안 깎임)", async () => {
    await crow();
    await setG(P.one, "warm", 50, 0);
    const sys = (await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!.sys;
    const off = { ...sys, gauge: false, pet: false };
    await good("member1", "w_save", W.guest, { sys: { from: sys, to: off } }, key());
    expect((await rules()).sys).toMatchObject({ gauge: false, pet: false });
    expect((await face(P.one)).gauges ?? []).toEqual([]);
    await setG(P.one, "warm", 50, 40);
    await hungry(P.one, 40);
    await good("member1", "w_save", W.guest, { sys: { from: off, to: sys } }, key());
    await good("co", "w_due", W.guest);
    expect([await gv(P.one, "warm"), (await pet())!.hp]).toEqual([50, 10]);
  });
  it("사망한 캐릭터는 멈춰요 · 게이지도 펫도", async () => {
    await crow();
    await setG(P.one, "warm", 50, 3);
    await hungry(P.one, 9);
    await sql`update app.w_characters set body = 'dead' where id = ${P.one}`;
    await good("co2", "w_due", W.guest);
    expect([await gv(P.one, "warm"), (await pet())!.hp, await due()]).toEqual([50, 10, []]);
  });
  it("[효과] · 아이템의 '생존 게이지 ±'는 채우기도 빼기도 · 다 찬 게이지만 채우는 아이템은 안 써져요", async () => {
    await setG(P.one, "warm", 100);
    await press("co", "찬바람을 맞는다", P.one);
    expect(await gv(P.one, "warm")).toBe(40);
    expect((await texts("co2")).some((t) => t.includes("체온 −60 (40 / 100)"))).toBe(true);
    await setG(P.one, "hunger", 50);
    const ice = await put(P.one, "얼음물", 1);
    expect((await spend("co", P.one, ice)).ok).toBe(true);
    expect([await gv(P.one, "hunger"), await gv(P.one, "warm")]).toEqual([70, 0]); // −45는 0에서 멈춤
    await setG(P.one, "hunger", 100);
    const can = await put(P.one, "통조림", 1);
    await no(() => spend("co", P.one, can), stop("no_change"), "다 찬 배고픔");
    // 목록에서 숨긴 게이지는 GM에게만 한 줄
    await sql`update app.w_list_items set hidden = true where id = ${await G("warm")}`;
    await press("co", "찬바람을 맞는다", P.one);
    expect((await texts("member1")).some((t) => t.includes("목록에 없는 게이지"))).toBe(true);
    expect((await texts("co")).some((t) => t.includes("목록에 없는 게이지"))).toBe(false);
  });
  it("잠자기마다 — [시간 넘기기]의 '잠자기로 치기'에서 그 방 사람만 · 체력이 차는 것은 아직(GM에게만 한 줄)", async () => {
    await putAt(R.open, await placeOf("rest"));
    await setG(P.one, "wood", 50);
    await setG(P.two, "wood", 20);
    expect((await press("co", "한숨 잔다", P.one)).ok).toBe(true);
    expect([await gv(P.one, "wood"), await gv(P.two, "wood"), (await state(P.two)).hp]).toEqual([25, 0, 90]);
    expect((await texts("member1")).some((t) => t.includes("잠자기의 체력 회복은 아직"))).toBe(true);
    expect((await texts("co")).some((t) => t.includes("잠자기의 체력"))).toBe(false);
  });
});

describe("장면 14 — 펫", () => {
  it("이미 있으면 〈받을 것〉에 맡겨지고(그 사람에게만 한 줄) · 놓아주면 받을 수 있어요", async () => {
    await dog();
    await crow();
    expect([(await pet())!.pet_id, (await sql`select pet from app.w_claims where character_id = ${P.one}`).length]).toEqual([await petId("dog"), 1]);
    const line = '하나는 이미 함께하는 펫이 있어서 "까마귀"를 받을 것에 맡아 뒀어요.';
    expect([(await texts("co")).includes(line), (await texts("member1")).includes(line), (await texts("co2")).includes(line)]).toEqual([true, true, false]);
    const c = (await good<CharBag>("co", "w_bag", P.one)).claims[0]!;
    expect([c.n, c.pet]).toEqual(["까마귀", { free: false }]);
    await no(() => call("co", "w_claim_take", P.one, c.id, key()), stop("pet_have"), "아직 함께하는 펫이 있음");
    await good("co", "w_pet_free", R.open, P.one, key());
    expect((await good<CharBag>("co", "w_bag", P.one)).claims[0]!.pet).toEqual({ free: true });
    expect((await call("co", "w_claim_take", P.one, c.id, key())).ok).toBe(true);
    expect([(await pet())!.pet_id, (await pet())!.hp, (await good<CharBag>("co", "w_bag", P.one)).claims]).toEqual([await petId("crow"), 10, []]);
  });
  it("소환 판정: 굴린 줄이 뜨고 실패하면 못 얻어요", async () => {
    _setRollForTests((n) => n);
    expect((await crow()).ok).toBe(true);
    expect([await pet(), (await texts("co2")).some((t) => t.includes('펫 "까마귀"를 얻지 못했어요'))]).toEqual([undefined, true]);
    _setRollForTests((_n, m) => m);
    expect((await crow()).ok).toBe(true);
    expect((await pet())!.pet_id).toBe(await petId("crow"));
  });
  it("배고픔으로 체력 0이면 떠나고(펫창에 이름만) · 새 펫을 얻을 수 있어요 · 턴마다 배고픈 펫은 주인의 턴에만", async () => {
    const egg = await put(P.one, "이불에 싼 바구니", 1);
    await spend("co", P.one, egg);
    const hp0 = Number((await pet())!.hp);
    await press("co2", "구호 상자를 연다", P.two);
    expect((await pet())!.hp).toBe(hp0);
    await press("co", "구호 상자를 연다", P.one);
    expect((await pet())!.hp).toBe(hp0 - 3);
    for (let i = 0; i < 5; i++) await press("co", "구호 상자를 연다", P.one);
    expect([(await pet())!.hp, await pv()]).toMatchObject([0, { pet: null, gone: "길고양이" }]);
    expect((await face(P.one)).fx.filter((f) => f.id.startsWith("pet:"))).toEqual([]);
    await dog();
    expect(await pet()).toMatchObject({ pet_id: await petId("dog"), hp: 30, grow: 0, low: false, name: "" });
  });
  it("먹이로 자라면 방에 한 줄 · 먹인 줄은 그 사람과 GM에게만 · 단계마다 버프가 바뀌어요 · 함께 조사해도 자라요", async () => {
    // 펫이 없는 캐릭터에게는 "펫과 골목을 뒤진다"가 안 보여요
    const chips = async (c: string, who: Person) => (await good<EntryView>(who, "w_entries", R.open)).chips[c]!.map((x) => x.name);
    expect(await chips(P.one, "co")).not.toContain("펫과 골목을 뒤진다");
    await dog();
    expect([(await chips(P.one, "co")).includes("펫과 골목을 뒤진다"), (await chips(P.two, "co2")).includes("펫과 골목을 뒤진다")]).toEqual([true, false]);
    await press("co", "펫과 골목을 뒤진다", P.one);
    expect((await pet())!.grow).toBe(5);
    await put(P.one, "육포", 3);
    const jerky = await listOf("item", "육포");
    expect(await good("co", "w_pet_feed", R.open, P.one, jerky, key())).toMatchObject({ res: { win: true } });
    expect((await pet())!.grow).toBe(15);
    expect((await texts("co2")).filter((t) => t.includes("자랐어요"))).toEqual(['"떠돌이 개"가 어린 개로 자랐어요.']);
    expect([(await texts("co")).some((t) => t.includes("육포를 줬어요")), (await texts("member1")).some((t) => t.includes("육포를 줬어요")), (await texts("co2")).some((t) => t.includes("육포를 줬어요"))]).toEqual([true, true, false]);
    expect((await face(P.one)).fx.filter((f) => f.id.startsWith("pet:")).map((f) => [f.k, f.amt])).toEqual([["roll_search", 2]]);
    await sql`update app.w_pets set grow = 30`;
    expect((await face(P.one)).fx.filter((f) => f.id.startsWith("pet:")).map((f) => f.k)).toEqual(["roll_search", "stat"]);
  });
  it("버프 줄 사람: 같은 방에 있을 때만 그 사람에게 · 다른 방에 있으면 주인에게 · 그 사람이 죽으면 주인에게", async () => {
    await dog();
    const has = async (c: string) => (await face(c, "guest")).fx.some((f) => f.id.startsWith("pet:"));
    await good("co", "w_pet_buff", R.open, P.one, P.two, key());
    expect([await has(P.one), await has(P.two)]).toEqual([false, true]);
    expect((await pv()).pet!.to).toEqual({ id: P.two, n: "두울", away: false });
    // 두울이 지금 있는 방이 다른 방이면
    await sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money, at_room) values (${P.two}, ${W.guest}, 100, 0, 100, 0, ${R.gm}) on conflict (character_id) do update set at_room = ${R.gm}`;
    expect([await has(P.one), await has(P.two), (await pv()).pet!.to.away]).toEqual([true, false, true]);
    await sql`update app.w_char_state set at_room = null where character_id = ${P.two}`;
    expect([await has(P.one), await has(P.two)]).toEqual([false, true]);
    await sql`update app.w_characters set body = 'dead' where id = ${P.two}`;
    expect([await has(P.one), await has(P.two)]).toEqual([true, false]);
    await sql`update app.w_characters set body = 'ok' where id = ${P.two}`;
    await good("co", "w_pet_buff", R.open, P.one, P.one, key());
    expect([(await pet())!.buff_to, await has(P.one)]).toEqual([null, true]);
  });
  it("버프가 진짜 판정에 더해져요(받는 사람이 안 실린 방에서도)", async () => {
    await setList("pet", LAB_PET_NAME.dog, { byS: false, buff: [{ k: "roll_search", pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v: 7 }], min: null, max: null, unit: "n", dur: "always", cond: "none" }] });
    await dog();
    await good("co", "w_pet_buff", R.open, P.one, P.two, key());
    await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values ('e-sr', ${W.guest}, null, '둘러본다', 'search', 2, ${sql.json({ blocks: [{ id: "sr1", t: "roll", v: { kind: "search", dc: 5, who: "presser" }, br: [{ k: "ok", ch: [] }, { k: "fail", ch: [] }] }] })})`;
    const roll = async (who: Person, c: string) => { await call(who, "w_press", R.open, "e-sr", c, 1, key()); const l = (await good<MsgPage>(who, "w_msgs", R.open, null)).lines; return JSON.stringify(l.at(-1)) + JSON.stringify(l.at(-2)); };
    expect(await roll("co2", P.two)).toContain('"bonus":7,');
    expect(await roll("co", P.one)).toContain('"bonus":0,');
  });
  it("1분 예약: 알릴 때가 된 펫이 있는 세계만 부르고 · 알리고 나면 안 불러요 · 쉬는 중에는 0 · 배고픔을 끈 펫은 영영 부르지 않아요", async () => {
    await crow();
    expect([await due(), await due(new Date(Date.now() + 1.9 * H)), await due(new Date(Date.now() + 2.1 * H))]).toEqual([[], [], [W.guest]]);
    await hungry(P.one, 2.5);
    expect(await due()).toEqual([W.guest]);
    expect(await wake()).toMatchObject({ status: 200 });
    expect([(await pet())!.hp, await bell("co"), await due()]).toEqual([2, [1], []]);
    await good("member1", "w_status", W.guest, "live", "rest", key());
    await sql`update app.w_world_state set rest_at = rest_at - interval '9 hours' where world_id = ${W.guest}`;
    await hungry(P.one, 20);
    expect(await due(), "쉬는 세계는 부르지도 않아요").toEqual([]);
    await wake();
    expect((await pet())!.hp).toBe(2);
    await hungry(P.one, -20);
    await good("member1", "w_status", W.guest, "rest", "live", key());
    expect(await due()).toEqual([]);
    await hungry(P.one, 12);
    await setList("pet", LAB_PET_NAME.crow, { hunger: { when: "none" } });
    expect(await due()).toEqual([W.guest]);
    await wake();
    expect([(await pet())!.hp, await due()]).toEqual([2, []]);
  });
  it("세계에서 나가면 펫도 게이지도 사라져요 · 세계를 지우면 같이", async () => {
    await dog();
    await setG(P.one, "warm", 10);
    await good("co", "w_leave", W.guest, key());
    expect(await pet()).toBeUndefined();
    await crow("co2", P.two);
    expect(await pet(P.two)).toBeDefined();
    await sql`delete from app.w_worlds where id = ${W.guest}`;
    expect(await sql`select 1 from app.w_pets`).toEqual([]);
  });
});

describe("홈 백업 — 펫 · 게이지", () => {
  it("펫 · 게이지 · 맡아 둔 펫이 들어가고 되돌아와요 — 셈은 들여놓은 때부터(며칠 뒤에 되돌려도 안 깎임) · 틀린 줄은 버려요", async () => {
    await crow();
    await good("co", "w_pet_name", R.open, P.one, "까미", key());
    await good("co", "w_pet_buff", R.open, P.one, P.two, key());
    await dog(); // 〈받을 것〉에
    await setG(P.one, "warm", 33);
    await hungry(P.one, 0.5);
    const cut = await sql.begin("isolation level repeatable read read only", (tx) => takeSnapshot(tx)) as unknown as { data: Record<string, Record<string, unknown>[]> };
    expect(cut.data.w_pets).toHaveLength(1);
    const old = Date.now() - 100 * H;
    for (const p of cut.data.w_pets!) Object.assign(p, { hung_at: new Date(old).toISOString(), alert_at: new Date(old + 2 * H).toISOString() });
    for (const s of cut.data.w_char_state!) for (const g of Object.values((s.gauges ?? {}) as Record<string, { t: number }>)) g.t = old;
    const good1 = cut.data.w_pets![0]!;
    const cols = await tableCols(sql);
    const run = async (data: typeof cut.data, look: (tx: TransactionSql) => Promise<void>, how: "replace" | "merge" = "replace") => {
      const picked = pickBackup(JSON.parse(JSON.stringify(data)), cols, true)!;
      await rolledBack(sql, async (tx) => {
        if (how === "merge") await tx`delete from app.w_worlds where id = ${W.guest}`;
        await tx`delete from app.w_pets`;
        await applyBackup({ tx, store: () => memoryStore(), afterCommit: () => {} }, picked, { mode: how, same: true, viewer: { ...GUEST, id: PERSON_ID.owner, role: "owner" as const }, uploads: new Map(), now: new Date(), cols });
        await look(tx);
      });
      return picked.skipped;
    };
    const warm = await G("warm");
    for (const how of ["replace", "merge"] as const) expect(await run(cut.data, async (tx) => {
      const [p] = await tx`select * from app.w_pets`;
      expect(p).toMatchObject({ name: "까미", hp: 10, buff_to: P.two, note: null });
      expect(Math.abs(Date.now() - (p!.hung_at as Date).getTime())).toBeLessThan(60_000);
      expect((p!.alert_at as Date).getTime() - (p!.hung_at as Date).getTime()).toBe(2 * H);
      const [s] = await tx`select gauges from app.w_char_state where character_id = ${P.one}`;
      const g = (s!.gauges as Record<string, { v: number; t: number }>)[warm]!;
      expect([g.v, Math.abs(Date.now() - g.t) < 60_000]).toEqual([33, true]);
      expect((await tx`select 1 from app.w_claims where character_id = ${P.one} and pet`).length).toBe(1);
    }, how), how).toBe(0);
    // 틀린 줄: 체력이 끝을 넘음 · 없는 펫 종류 · 다른 세계의 캐릭터 · 남의 세계 사람에게 버프
    const bad = JSON.parse(JSON.stringify(cut.data)) as typeof cut.data;
    bad.w_pets = [{ ...good1, id: "x1", hp: 5000 }, { ...good1, id: "x2", pet_id: "no-such" }, { ...good1, id: "x3", character_id: P.shut }, { ...good1, buff_to: P.shut }];
    await run(bad, async (tx) => {
      const got = await tx`select id, buff_to from app.w_pets`;
      expect(got.length).toBeLessThanOrEqual(1);
      expect(got.every((p) => p.buff_to === null)).toBe(true);
    });
  });
});
