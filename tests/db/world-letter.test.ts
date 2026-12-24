import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { homeUrl } from "../../scripts/db/homeUrl.mjs";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { wakeResponse } from "@/lib/world/server/wake";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { EntryView, GrowthView, LettersView, MsgLine, MsgPage, PlayView, RadioView, WakeLook, WorldDetail } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { P, R, addRoom, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { addChar } from "../seed/charSeed";
import { addBag, seedState } from "../seed/stateSeed";
import { PERSON_ID } from "../seed/people";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect } from "./helpers";
import { canSend, fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W7-③ "편지 · 통신 · 성장 · 제때 오는 알림"(D11-W7-3).
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2) · 세엣(사망). 장소 연습실을 열어 편지 · 훈련 진입과 물건이 놓여 있어요(R.open = 장터).
 * 하나 · 두울은 R.open에 같이 있고, 하나는 R.duo(참여자만) · R.hide(숨김)에도 · 두울은 R.gm(모두)에도 있어요.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const NONE = { ok: false, error: "notfound" };
const FORBID = { ok: false, error: "forbidden" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const DONE = { ok: true, data: { done: true } };
let seq = 0;
const key = () => `t-letter${String(++seq).padStart(14, "0")}`;
const H = 3_600_000;

let snap: Snap;
let live = false;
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
const radioLines = (l: MsgLine[]) => l.flatMap((x) => (x.flow?.t === "radio" ? [x.flow] : []));
const press = (who: Person, entry: string, char: string | null, room: string = R.open) => call(who, "w_press", room, entry, char, 1, key());
const placeOf = async (k: string) => (await sql`select id from app.w_places where world_id = ${W.guest} and data ->> 'lab_key' = ${k}`)[0]!.id as string;
const entryOf = async (name: string) => (await sql`select id from app.w_entries where world_id = ${W.guest} and name = ${name}`)[0]!.id as string;
const setMoney = (char: string, money: number) =>
  sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${char}, ${W.guest}, 100, 0, 100, ${money}) on conflict (character_id) do update set money = ${money}`;
const moneyOf = async (char: string) => Number((await sql`select money from app.w_char_state where character_id = ${char}`)[0]!.money);
const putAt = (room: string, place: string | null) => sql`update app.w_rooms set place_id = ${place} where id = ${room}`;
const rules = async () => (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as Record<string, unknown>;
const setRules = async (o: Record<string, unknown>) => sql`update app.w_world_private set rules = ${sql.json({ ...(await rules()), ...o } as never)} where world_id = ${W.guest}`;
const setSys = async (o: Record<string, boolean>) => setRules({ sys: { ...((await rules()).sys as object), ...o } });
const setLetter = (o: object) => setRules({ letter: { when: "now", m: 30, att: true, ...o } });
const COMM = { n: "무전기", use: "any", item: "", pl: [] as string[], lim: "none", day: 5, coin: 5, bat: "", fx: "bubble" };
const setComm = (o: object) => setRules({ comm: { ...COMM, ...o } });
const itemOf = async (name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = 'item' and name = ${name}`)[0]!.id as string;
const countOf = async (char: string, name: string) => Number((await sql`select coalesce(sum(n), 0)::int as n from app.w_inventory where character_id = ${char} and item_id = ${await itemOf(name)}`)[0]!.n);
let ord = 50;
const put = async (char: string, name: string, n: number, o: Parameters<typeof addBag>[4] = {}): Promise<string> => {
  const id = `b-${++ord}`;
  await addBag(sql, id, char, await itemOf(name), { n, ord: ++ord, ...o });
  return id;
};
const empty = (char: string) => sql`delete from app.w_inventory where character_id = ${char}`;
/** 다른 방의 진행에 묶어요 / 풀어요 */
const bind = (char: string, room: string) => sql`insert into app.w_runs (id, world_id, room_id, entry_id, presser, bound, data) values ('run-x', ${W.guest}, ${room}, 'e-x', ${char}, ${[char]}, ${sql.json({ snap: [] })})`;
const here = (who: Person, room: string | null) =>
  sql`insert into app.w_prefs (world_id, member_id, here_room, here_at) values (${W.guest}, ${PERSON_ID[who as "co"]!}, ${room}, now()) on conflict (world_id, member_id) do update set here_room = ${room}, here_at = now()`;

type LO = { who?: Person; char?: string; room?: string; to?: string; title?: string; body?: string; row?: string | null; n?: number; at?: string | null; key?: string };
const send = (o: LO = {}) =>
  call(o.who ?? "co", "w_letter_send", o.room ?? R.open, o.char ?? P.one, { to: o.to ?? P.two, title: o.title ?? "CANARY-LT 제목", body: o.body ?? "CANARY-LB 내용", row: o.row ?? null, n: o.n ?? 1, at: o.at ?? null }, o.key ?? key());
const box = (who: Person = "co2", char: string = P.two, room: string | null = R.open) => call(who, "w_letters", char, room);
const lv = (who: Person = "co2", char: string = P.two, room: string | null = R.open) => good<LettersView>(who, "w_letters", char, room);
const rows = async () => (await sql`select * from app.w_letters where world_id = ${W.guest} order by sent_at, id`) as unknown as Record<string, unknown>[];
const last = async () => (await rows()).at(-1)!;
/** 그 편지가 h시간 뒤(앞이면 음수)에 도착하는 것으로 */
const arrive = (id: string, h: number) => sql`update app.w_letters set arrive_at = now() + ${h} * interval '1 hour', wait_room = null, noted = false where id = ${id}`;
const letterDue = async (who: Person, char: string) => (await good<EntryView>(who, "w_entries", R.open)).due[char]?.letter ?? 0;
const bell = async (who: Person, kind = "w_hand") => (await sql`select count from app.notifications where to_id = ${PERSON_ID[who as "co"]!} and kind = ${kind} and read_at is null`).map((r) => Number(r.count));
const radio = (to: string, text = "들리나요 여기는 장터", o: { who?: Person; char?: string; room?: string; key?: string } = {}) => call(o.who ?? "co", "w_radio_send", o.room ?? R.open, o.char ?? P.one, to, text, o.key ?? key());
const rv = (who: Person = "co", char: string = P.one, room: string | null = R.open) => good<RadioView>(who, "w_radio", char, room);
/** 바뀐 것이 없나 */
async function still(f: () => Promise<unknown>): Promise<void> {
  const shot = async () =>
    JSON.stringify([await sql`select * from app.w_inventory order by id`, await sql`select * from app.w_claims order by 1`, await rows(), await sql`select character_id, money from app.w_char_state order by 1`, (await sql`select count(*)::int as n from app.w_messages`)[0]!.n, await sql`select * from app.w_counters order by 1, 2`, (await sql`select count(*)::int as n from app.notifications`)[0]!.n]);
  const before = await shot();
  await f();
  expect(await shot()).toBe(before);
}
const no = async (r: () => Promise<unknown>, want: unknown, why: string) => still(async () => expect(await r(), why).toEqual(want));
const wake = async (auth: string | null, now?: Date) => {
  const work: Promise<unknown>[] = [];
  const r = await wakeResponse(new Request("http://localhost/api/cron/world", { method: "POST", headers: auth === null ? {} : { authorization: auth } }), { db: () => sql as never, now, log: () => undefined, background: (w) => void work.push(w) });
  await Promise.all(work);
  return { status: r.status, body: await r.text(), cache: r.headers.get("cache-control") };
};
/** 진짜 확장이 있는 DB(자동 시험의 Supabase 묶음)인가 — 거기서는 흉내를 안 만들고 안 지워요(tests/db/wake-real.test.ts가 진짜로 봐요) */
const realCron = async () => (await sql`select 1 from pg_available_extensions where name in ('pg_cron', 'pg_net')`).length > 0;
const noFake = async () => {
  if (!(await realCron())) await sql.unsafe("drop schema if exists cron cascade; drop schema if exists net cascade");
};
const WAKE_KEY = "wake-test-key-0123456789-abcdefghijk";

beforeAll(async () => {
  snap = await snapshotDb(sql);
  live = await canSend(sql);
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
  await setMoney(P.one, 50);
  await setMoney(P.two, 50);
  env.set();
  _setRollForTests((_a, max) => max);
  process.env.WORLD_LAB = "1";
  await good("member1", "w_lab", R.open, "places", null, key());
  await empty(P.one);
  await empty(P.two);
  await putAt(R.open, await placeOf("market"));
  await sql`insert into app.home_secrets (name, value) values ('wake_key', ${WAKE_KEY}) on conflict (name) do update set value = ${WAKE_KEY}`;
  await sql`update app.w_wake set url = null, st = 'off', asked_at = null, hit_at = null, miss = 0`;
});
afterAll(async () => {
  env.clear();
  delete process.env.WORLD_LAB;
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql`delete from app.home_secrets where name = 'wake_key'`;
  await sql`update app.w_wake set url = null, st = 'off', asked_at = null, hit_at = null, miss = 0`;
  await noFake();
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  "P7-letter": async () => {
    await put(P.one, "사탕", 3);
    const row = (await lv("co", P.one)).bag[0]!.row;
    expect((await send({ row, n: 2 })).ok).toBe(true);
    const id = (await last()).id as string;
    for (const room of [R.open, null]) {
      for (const who of peopleOf(line("P7-letter"))) expect(await box(who, P.one, room), who).toEqual(who === "guest" ? FORBID : expect.objectContaining({ ok: false }));
      for (const who of ["co2", "owner"] as const) expect(await box(who, P.one, room), who).toEqual(NONE);
      expect(await box("co2", P.one, room)).toEqual(await box("co2", "no-such", room));
    }
    // 읽음 표시 · 받기도 — 보낸 사람(하나)조차 남의 편지함에서는 없는 편지
    for (const who of ["co", "owner", "member1", "world_only"] as const) await no(() => call(who, "w_letter_read", id), NONE, who);
    for (const who of ["co", "owner", "member1", "world_only"] as const) await no(() => call(who, "w_letter_take", id, key()), NONE, who);
    // 편지의 글이 어디에도 없음: 다른 참여자(세엣) · 구경꾼의 대화 줄 · 플레이 화면 · 진입 줄 · 알림
    for (const who of ["world_only", "guest", "owner"] as const) {
      const all = JSON.stringify(await Promise.all([call(who, "w_play", W.guest), call(who, "w_msgs", R.open, null), call(who, "w_entries", R.open), call(who, "w_get", W.guest)]));
      expect(all, who).not.toMatch(/CANARY-L/);
    }
    for (const who of ["guest", "owner"] as const) expect(JSON.stringify(await call(who, "w_play", W.guest)), who).not.toMatch(/"letter":true|"comm":true|"growth":true/);
    expect((await good<PlayView>("co", "w_play", W.guest)).panes).toMatchObject({ letter: true, comm: true, growth: true });
    expect(JSON.stringify(await sql`select * from app.notifications`)).not.toMatch(/CANARY|하나|사탕/);
    // 받는 사람 · 보낸 사람 · GM 쪽은 봄
    expect((await lv()).inbox.map((l) => [l.title, l.who, l.item, l.read, l.taken])).toEqual([["CANARY-LT 제목", "하나", { n: "사탕", c: 2 }, false, false]]);
    expect((await lv("co", P.one)).sent.map((l) => [l.title, l.who])).toEqual([["CANARY-LT 제목", "두울"]]);
    expect((await lv("member1")).inbox).toHaveLength(1);
  },
  "P14-comm": async () => {
    await put(P.one, "사탕", 1);
    const row = (await lv("co", P.one)).bag[0]!.row;
    await bind(P.one, R.duo);
    expect((await lv("co", P.one)).busy).toBe(true);
    expect(await send()).toEqual({ ok: true, data: { arrive: expect.any(String) } });
    expect(await radio(R.gm)).toEqual(DONE);
    await no(() => send({ row }), stop("char_busy"), "물건은 막힘");
    await sql`delete from app.w_runs where id = 'run-x'`;
    expect((await send({ row })).ok).toBe(true);
  },
  Y122: async () => {
    await setLetter({ when: "min", m: 30 });
    await put(P.one, "사탕", 1);
    const at = Date.parse(((await send({ row: (await lv("co", P.one)).bag[0]!.row })).data as { arrive: string }).arrive);
    expect(Math.abs(at - Date.now() - 30 * 60_000)).toBeLessThan(5000);
    const id = (await last()).id as string;
    // 받는 사람: 목록 · 딱지 · 읽음 표시 · 받기 · 실시간 = 0
    const v = await lv();
    expect([v.inbox, await letterDue("co2", P.two)]).toEqual([[], 0]);
    expect(JSON.stringify(v)).not.toMatch(/CANARY-L/);
    expect((await good<EntryView>("co2", "w_entries", R.open)).dueNext).toBeNull();
    await no(() => call("co2", "w_letter_read", id), NONE, "읽음 표시");
    await no(() => call("co2", "w_letter_take", id, key()), NONE, "받기");
    if (live) expect(JSON.stringify(await sentAll(sql))).not.toMatch(/CANARY-L(?!ATE)/); // 실시간 기록은 파일끼리 이어져요 — 다른 파일의 "CANARY-LATE"는 아니에요
    // 보낸 사람 · GM에게는 가는 중
    expect((await lv("co", P.one)).sent[0]).toMatchObject({ came: false, arrive: new Date(at).toISOString(), read: null, taken: null });
    expect((await lv("member1")).inbox[0]).toMatchObject({ came: false });
    // 받는 캐릭터의 주인이 GM이어도 0
    await addChar(sql, { id: "p-gm", owner: PERSON_ID.member1!, name: "지엠이", world: W.guest });
    expect((await send({ to: "p-gm" })).ok).toBe(true);
    expect([(await lv("member1", "p-gm", null)).inbox, (await lv("member2", "p-gm", null)).inbox.length]).toEqual([[], 1]);
    // 도착하면 바로 보임 · 읽으면 딱지가 사라지고, 보낸 사람은 읽었는지 모름
    await arrive(id, -1);
    expect([(await lv()).inbox.map((l) => l.came), await letterDue("co2", P.two)]).toEqual([[true], 1]);
    expect(await call("co2", "w_letter_read", id)).toEqual(DONE);
    expect([(await lv()).inbox[0]!.read, await letterDue("co2", P.two), (await lv("co", P.one)).sent.find((l) => l.id === id)]).toEqual([true, 0, expect.objectContaining({ read: null, taken: null, came: true })]);
  },
  "Y122-read": async () => {
    await send();
    const id = (await last()).id as string;
    for (const who of peopleOf(line("Y122-read"))) await no(() => call(who, "w_letter_read", id), who === "guest" ? FORBID : NONE, who);
    for (const x of ["no-such", null, 3, ""]) await no(() => call("co2", "w_letter_read", x), NONE, String(x));
    await arrive(id, 1);
    await no(() => call("co2", "w_letter_read", id), NONE, "아직 안 옴");
    await arrive(id, -1);
    expect([await call("co2", "w_letter_read", id), await call("co2", "w_letter_read", id)]).toEqual([DONE, DONE]);
    expect([(await last()).read_at !== null, (await lv("co", P.one)).sent[0]!.read]).toEqual([true, null]);
  },
  Y123: async () => {
    await addChar(sql, { id: "p-gone", owner: null, name: "나간이", world: W.guest });
    await sql`update app.w_characters set owner_id = null where id = 'p-gone'`;
    for (const [o, want, why] of [
      [{ who: "co2" }, FORBID, "남의 캐릭터로"], [{ who: "member1" }, FORBID, "GM이 남의 캐릭터로"], [{ who: "owner" }, FORBID, "구경꾼"], [{ who: "guest" }, FORBID, "손님"],
      [{ to: P.one }, stop("letter_to"), "자기 자신"], [{ to: P.shut }, stop("letter_to"), "다른 세계"], [{ to: "p-gone" }, stop("letter_to"), "나간 캐릭터"], [{ to: "no-such" }, stop("letter_to"), "없는 캐릭터"],
      [{ who: "world_only", char: P.dead }, stop("char_dead"), "사망"], [{ room: R.gm }, stop("not_in_room"), "그 방에 없음"], [{ room: R.done }, stop("room_done"), "완료한 방"],
    ] as [LO, unknown, string][]) await no(() => send(o), want, why);
    for (const o of [{ title: "" }, { title: "   " }, { title: "가".repeat(31) }, { body: "" }, { body: " \n " }, { body: "가".repeat(501) }, { n: 0 }, { n: 1.5 }, { at: "내일" }] as LO[]) await no(() => send(o), expect.objectContaining({ ok: false, error: "invalid" }), JSON.stringify(o).slice(0, 40));
    await setSys({ letter: false });
    await no(() => send(), stop("letter_off"), "꺼진 시스템");
    expect(await box()).toEqual(stop("letter_off"));
    await setSys({ letter: true });
    // 하루 50통
    await sql`insert into app.w_letters (id, world_id, from_kind, from_char, from_name, to_char, title, body, sent_at, arrive_at) select 'lx-' || i, ${W.guest}, 'char', ${P.one}, '하나', ${P.two}, '가', '나', now(), now() from generate_series(1, 50) i`;
    await no(() => send(), stop("letter_many"), "하루 끝");
    await sql`update app.w_letters set sent_at = now() - interval '25 hours'`;
    expect((await send()).ok).toBe(true);
    // 사망한 캐릭터에게도 글은 가요
    expect((await send({ to: P.dead })).ok).toBe(true);
    await sql`update app.w_worlds set status = 'done' where id = ${W.guest}`;
    await no(() => send(), stop("world_done"), "완결한 세계");
  },
  Y124: async () => {
    const [candy, pipe] = [await put(P.one, "사탕", 3), "b-worn"];
    await addBag(sql, pipe, P.one, "i-pipe", { slot: "e1", ord: 99 });
    const other = await put(P.two, "사탕", 2);
    await no(() => send({ row: candy, n: 4 }), stop("item_gone"), "가진 수보다 많이");
    await no(() => send({ row: pipe }), stop("item_gone"), "장착 중");
    await no(() => send({ row: other }), stop("item_gone"), "남의 가방");
    // 교환에 둘을 걸었으면 하나만
    await good("co", "w_trade_offer", R.open, P.one, candy, P.two, 2, "", key());
    await no(() => send({ row: candy, n: 2 }), stop("item_held"), "교환에 건 것");
    expect((await lv("co", P.one)).bag).toEqual([{ row: candy, n: "사탕", c: 1 }]);
    await sql`delete from app.w_trades`;
    // 진행 중인 퀘스트에 건넬 사탕 하나는 잠김
    const quest = (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = 'quest' and name = '오늘의 단것'`)[0]!.id as string;
    await sql`insert into app.w_quests (world_id, character_id, quest_id, st, got_at) values (${W.guest}, ${P.one}, ${quest}, 'got', now())`;
    await no(() => send({ row: candy, n: 3 }), stop("item_quest"), "퀘스트가 잠근 것");
    expect((await lv("co", P.one)).bag[0]!.c).toBe(2);
    await no(() => send({ row: candy, to: P.dead }), stop("target_gone"), "사망한 사람에게 물건");
    await setLetter({ att: false });
    await no(() => send({ row: candy }), stop("letter_att"), "물건을 못 넣는 세계");
    expect((await lv("co", P.one)).bag).toEqual([]);
    await setLetter({});
    expect((await send({ row: candy, n: 2 })).ok).toBe(true);
    expect([await countOf(P.one, "사탕"), (await last()).n]).toEqual([1, 2]);
  },
  Y125: async () => {
    const row = await put(P.one, "사탕", 5);
    await send({ row, n: 3 });
    const id = (await last()).id as string;
    const take = (who: Person = "co2", x = id) => call(who, "w_letter_take", x, key());
    for (const who of ["co", "guest", "member1", "owner"] as const) await no(() => take(who), who === "guest" ? FORBID : NONE, who);
    await no(() => take("co2", "no-such"), NONE, "없는 편지");
    await arrive(id, 1);
    await no(() => take(), NONE, "도착 전");
    await arrive(id, -1);
    // 가방이 가득 — 물건은 편지에 그대로
    await setRules({ bag: 1 });
    await put(P.two, "이름표", 1);
    await no(() => take(), stop("no_room"), "가방이 가득");
    await setRules({ bag: 10 });
    await sql`update app.w_characters set body = 'dead' where id = ${P.two}`;
    await no(() => take(), stop("char_dead"), "사망");
    // 사망해도 읽을 수는 있음
    expect([(await lv()).inbox.length, (await lv()).dead, (await call("co2", "w_letter_read", id)).ok]).toEqual([1, true, true]);
    await sql`update app.w_characters set body = 'ok' where id = ${P.two}`;
    expect((await take()).ok).toBe(true);
    expect([await countOf(P.two, "사탕"), (await lv()).inbox[0]!.taken]).toEqual([3, true]);
    await no(() => take(), stop("letter_gone"), "이미 받음");
    await send();
    const plain = (await last()).id as string;
    await no(() => take("co2", plain), stop("letter_gone"), "물건 없는 편지");
  },
  Y126: async () => {
    const soon = () => new Date(Date.now() + 2 * H).toISOString();
    // 바로 · N분 뒤인 세계에서는 화면이 보낸 때를 안 봐요
    const got = (await send({ at: soon() })).data as { arrive: string };
    expect(Math.abs(Date.parse(got.arrive) - Date.now())).toBeLessThan(5000);
    // 보낸 이를 덧붙여도 그 캐릭터의 이름으로
    await call("co", "w_letter_send", R.open, P.one, { to: P.two, title: "가", body: "나", row: null, n: 1, at: null, from: P.two, from_name: "시스템", arrive_at: soon(), kind: "mpc" }, key());
    expect(await last()).toMatchObject({ from_char: P.one, from_name: "하나", from_kind: "char" });
    await setLetter({ when: "pick" });
    for (const [at, why] of [[new Date(Date.now() - 60_000).toISOString(), "지난 때"], [new Date(Date.now() + 31 * 24 * H).toISOString(), "30일 넘음"]] as const) await no(() => send({ at }), stop("letter_when"), why);
    const at = soon();
    expect(await send({ at })).toEqual({ ok: true, data: { arrive: at } });
    expect((await lv()).inbox.every((l) => l.arrive !== at)).toBe(true);
    expect(Date.parse(((await send()).data as { arrive: string }).arrive)).toBeLessThanOrEqual(Date.now());
  },
  Y127: async () => {
    // 두울이 볼 수 없는 방: 참여자만(secret · duo) · 숨김(hide) · 완료(done) · 볼 수 없는 장소의 모두 방 · 다른 세계
    const lab = await placeOf("secret");
    await addRoom(sql, "r-lab", "CANARY-RL 숨은 방", { made_by: PERSON_ID.member1!, by_gm: true });
    await putAt("r-lab", lab);
    const v = await rv("co2", P.two);
    expect(v.rooms.map((r) => r.name)).toEqual(["GM의 방"]);
    expect(JSON.stringify(v)).not.toMatch(/CANARY/);
    for (const to of [R.secret, R.duo, R.hide, R.done, "r-lab", R.shut, "no-such", R.open]) await no(() => radio(to, "가", { who: "co2", char: P.two }), NONE, to);
    // 하나는 자기가 든 참여자만 방은 보이고 · 숨긴 방은 자기가 들어 있어도 안 나와요
    expect((await rv()).rooms.map((r) => r.name).sort()).toEqual(["CANARY-RS", "CANARY-RT", "GM의 방"]);
    await no(() => radio(R.hide), NONE, "숨긴 방");
    // 자기가 들어 있어도 완료한 방이면 없는 방과 같은 답
    await no(() => radio(R.done), NONE, "완료한 방");
    // 남의 캐릭터의 무전 창은 GM에게도 없음
    for (const who of ["co2", "member1", "owner"] as const) expect(await call(who, "w_radio", P.one, R.open), who).toEqual(NONE);
  },
  Y128: async () => {
    await sql`insert into app.w_room_chars (room_id, character_id, added_at) values (${R.duo}, ${P.two}, now())`;
    // 참여자만 방 → 모두 방: 받는 방에는 "비공개 대화방" · 모두 방 → 참여자만 방: 보낸 방에도 이름 0
    expect(await radio(R.gm, "가나다", { room: R.duo })).toEqual(DONE);
    expect(await radio(R.duo, "라마바")).toEqual(DONE);
    // 숨긴 방에서 → "다른 곳"
    expect(await radio(R.gm, "사아자", { room: R.hide })).toEqual(DONE);
    // 아직 안 보이는 장소의 모두 방에서 → "다른 곳"
    await addRoom(sql, "r-lab", "CANARY-RL 숨은 방", { made_by: PERSON_ID.member1!, by_gm: true, chars: [P.one] });
    await putAt("r-lab", await placeOf("secret"));
    expect(await radio(R.gm, "차카타", { room: "r-lab" })).toEqual(DONE);
    expect(radioLines(await msgs("co2", R.gm)).map((c) => [c.dir, c.kind, c.room])).toEqual([["in", "closed", ""], ["in", "hidden", ""], ["in", "hidden", ""]]);
    expect(radioLines(await msgs("guest", R.open)).map((c) => [c.dir, c.kind, c.room])).toEqual([["out", "closed", ""]]);
    for (const who of peopleOf(line("Y128"))) for (const room of [R.gm, R.open]) expect(JSON.stringify(radioLines(await msgs(who, room))), who).not.toMatch(/CANARY-R[SHTLD]|r-duo|r-hide|r-lab/);
    expect((await msgs("co2", R.gm)).map((l) => l.text)).toEqual(expect.arrayContaining(["[무전] 하나 · 비공개 대화방에서 · 가나다", "[무전] 하나 · 다른 곳에서 · 차카타"]));
    // 모두가 볼 수 있는 방이면 이름이 보임
    await radio(R.gm, "파하");
    expect(radioLines(await msgs("co2", R.gm)).at(-1)).toMatchObject({ kind: "open", room: "CANARY-RO" });
  },
  Y129: async () => {
    const [handy, cell] = [await itemOf("무전기"), await itemOf("배터리")];
    // 자격
    for (const [o, want, why] of [
      [{ who: "co2" }, FORBID, "남의 캐릭터"], [{ who: "member1" }, FORBID, "GM"], [{ who: "guest" }, FORBID, "구경꾼"], [{ who: "owner" }, FORBID, "홈 주인"], [{ who: "world_only", char: P.dead }, stop("char_dead"), "사망"], [{ room: R.gm }, stop("not_in_room"), "그 방에 없음"],
    ] as [Parameters<typeof radio>[2], unknown, string][]) await no(() => radio(R.gm === o!.room ? R.open : R.gm, "가", o), want, why);
    for (const t of ["", "   ", "가".repeat(81)]) await no(() => radio(R.gm, t), expect.objectContaining({ ok: false, error: "invalid" }), t.slice(0, 3));
    // 받는 방에 아무도 없음
    await addRoom(sql, "r-none", "빈 방", { made_by: PERSON_ID.member1!, by_gm: true });
    await no(() => radio("r-none"), stop("comm_empty"), "빈 방");
    // 수단 — 보내는 쪽 · 받는 쪽
    await setComm({ use: "item", item: handy });
    await no(() => radio(R.gm), stop("comm_item"), "나에게 없음");
    await put(P.one, "무전기", 1);
    await no(() => radio(R.gm), stop("comm_noitem"), "받는 쪽에 없음");
    expect((await rv()).rooms.find((r) => r.id === R.gm)!.far).toBe("comm_noitem");
    await put(P.two, "무전기", 1);
    expect(await radio(R.gm)).toEqual(DONE);
    expect(await countOf(P.one, "무전기")).toBe(1);
    // 장소
    const [market, yard] = [await placeOf("market"), await placeOf("yard")];
    await setComm({ use: "place", pl: [market, yard] });
    await no(() => radio(R.gm), stop("comm_far"), "안 닿는 곳");
    await putAt(R.gm, yard);
    expect(await radio(R.gm)).toEqual(DONE);
    await putAt(R.open, await placeOf("rest"));
    await no(() => radio(R.gm), stop("comm_here"), "여기서는 안 닿음");
    await putAt(R.open, market);
    // 하루 횟수
    await setComm({ lim: "day", day: 2 });
    for (let i = 0; i < 2; i++) expect(await radio(R.gm)).toEqual(DONE);
    await no(() => radio(R.gm), stop("comm_day"), "하루 두 번");
    expect(await rv()).toMatchObject({ used: 2, why: "comm_day" });
    await sql`update app.w_counters set k = regexp_replace(k, '\\d{4}-\\d\\d-\\d\\d$', '2020-01-01') where k like 'r:comm:%'`;
    expect(await radio(R.gm)).toEqual(DONE);
    // 화폐
    await setComm({ lim: "coin", coin: 30 });
    expect(await radio(R.gm)).toEqual(DONE);
    expect(await moneyOf(P.one)).toBe(20);
    await no(() => radio(R.gm), stop("no_money"), "돈이 모자람");
    // 배터리(교환에 건 것은 안 셈)
    await setComm({ lim: "bat", bat: cell });
    await no(() => radio(R.gm), stop("comm_bat"), "배터리 없음");
    const b = await put(P.one, "배터리", 1);
    await good("co", "w_trade_offer", R.open, P.one, b, P.two, 1, "", key());
    await no(() => radio(R.gm), stop("comm_bat"), "교환에 건 배터리");
    await sql`delete from app.w_trades`;
    expect(await radio(R.gm)).toEqual(DONE);
    expect(await countOf(P.one, "배터리")).toBe(0);
    await setSys({ comm: false });
    await no(() => radio(R.gm), stop("comm_off"), "꺼진 시스템");
    expect(await call("co", "w_radio", P.one, R.open)).toEqual(stop("comm_off"));
  },
  Y130: async () => {
    await setComm({ fx: "static" });
    _setRollForTests(() => 1);
    const text = "CANARYWORD 들립니까 여기는 병원 삼층";
    expect(await radio(R.gm, text)).toEqual(DONE);
    const got = radioLines(await msgs("co2", R.gm)).at(-1)!;
    expect([got.fx, got.text.includes("▒"), got.text.length]).toEqual([true, true, text.length]);
    for (const who of peopleOf(line("Y130"))) expect(JSON.stringify(await call(who, "w_msgs", R.gm, null)), who).not.toMatch(/CANARYWORD|들립니까/);
    for (const who of ["co2", "guest"] as const) expect(JSON.stringify(await call(who, "w_play", W.guest)), who).not.toMatch(/CANARYWORD/);
    expect(JSON.stringify(await sql`select * from app.notifications`)).not.toMatch(/CANARYWORD/);
    if (live) for (const s of await sentAll(sql)) if (JSON.stringify(s).includes("CANARYWORD")) expect(s.topic.includes((await sql`select rt_key from app.w_rooms where id = ${R.open}`)[0]!.rt_key as string)).toBe(true);
    // 다시 받아도 같은 자리 · 보낸 방과 GM 덧칸에는 원래 글
    expect(radioLines(await msgs("co2", R.gm)).at(-1)!.text).toBe(got.text);
    expect(radioLines(await msgs("co2", R.open)).at(-1)).toMatchObject({ dir: "out", text, fx: false });
    expect(JSON.stringify((await msgs("member1", R.gm)).at(-1)!.gm)).toContain(text);
  },
  Y131: async () => {
    for (const who of peopleOf(line("Y131"))) expect(await call(who, "w_growth", P.one, R.open), who).toEqual(who === "guest" ? FORBID : who === "member1" ? expect.objectContaining({ ok: true }) : NONE);
    expect(await call("co2", "w_growth", P.one, R.open)).toEqual(await call("co2", "w_growth", "no-such", R.open));
    // 지금 방(장터)의 훈련 · 마당처럼 이어진 곳만이 아니라 지도에 보이는 곳(쉼터)의 훈련
    const v = async () => (await good<GrowthView>("co", "w_growth", P.one, R.open)).where.map((w) => `${w.place}:${w.name}:${w.n}`).sort();
    expect(await v()).toEqual(["쉼터:쉼터 앞을 달린다:1", "장터:눈썰미를 기른다:1"]);
    // 해금 전 장소로 옮기면 · 숨긴 진입(조건이 안 맞음)이면 안 나옴 · 잠긴 진입이면 이름만
    const [run, aim, lab] = [await entryOf("쉼터 앞을 달린다"), await entryOf("눈썰미를 기른다"), await placeOf("secret")];
    const flag = (await sql`select id from app.w_flag_defs where world_id = ${W.guest} order by id limit 1`)[0]!.id as string;
    await sql`update app.w_flag_defs set name = 'CANARY-FLAG' where id = ${flag}`;
    const cond = { conds: [{ what: "flag", name: flag, st: "on", cmp: "eq", val: 0 }], lock: "" };
    await sql`update app.w_entries set place_id = ${lab} where id = ${run}`;
    await sql`update app.w_entries set data = data || ${sql.json({ ...cond, hide: "hide" })} where id = ${aim}`;
    expect(await v()).toEqual([]);
    await sql`update app.w_entries set place_id = ${await placeOf("rest")}, data = data || ${sql.json({ ...cond, hide: "hide" })} where id = ${run}`;
    expect(await v()).toEqual([]);
    await sql`update app.w_entries set data = data || ${sql.json({ hide: "lock" })} where id = any(${[run, aim]})`;
    expect(await v()).toHaveLength(2);
    expect(JSON.stringify(await good<GrowthView>("co", "w_growth", P.one, R.open))).not.toMatch(/CANARY/);
    // 연결된 곳만 지도에 — 이어지지 않은 곳의 훈련은 안 나옴
    await sql`delete from app.w_place_links where world_id = ${W.guest}`;
    await setRules({ map: { ...((await rules()).map as object), near_only: true } });
    expect(await v()).toEqual(["장터:눈썰미를 기른다:1"]);
  },
  Y133: async () => {
    const mail = async (to: string = P.two) => {
      await setLetter({ when: "min", m: 30 });
      expect((await send({ to })).ok).toBe(true);
      await arrive((await last()).id as string, -1);
    };
    const go = () => wake(`Bearer ${WAKE_KEY}`);
    await mail();
    await mail();
    expect((await go()).status).toBe(200);
    expect(await bell("co2")).toEqual([2]);
    const [n] = await sql`select * from app.notifications where kind = 'w_hand'`;
    expect([n!.ref_kind, n!.ref_id, n!.actor_id]).toEqual(["world", W.guest, null]);
    const seen = JSON.stringify(await good("co2", "list_notifications", 1).catch(() => null)) + JSON.stringify(n);
    expect(seen).not.toMatch(/CANARY|하나|두울/);
    // 두 번째 부름에는 새로 안 옴
    await go();
    expect(await bell("co2")).toEqual([2]);
    await sql`delete from app.notifications`;
    // 끈 사람
    await good("co2", "w_pref_set", W.guest, { kind: { key: "w_hand", on: false } });
    await mail();
    await go();
    expect(await bell("co2")).toEqual([]);
    await good("co2", "w_pref_set", W.guest, { kind: { key: "w_hand", on: true } });
    // 지금 그 세계를 보고 있는 사람(딱지로 봄)
    await here("co2", R.open);
    await mail();
    await go();
    expect([await bell("co2"), await letterDue("co2", P.two)]).toEqual([[], 4]);
    await sql`update app.w_prefs set here_at = now() - interval '1 day'`;
    // 완결한 세계 · 꺼진 시스템 — 표시도 안 하고 그대로(다시 열면 그때)
    for (const [off, on] of [
      [() => sql`update app.w_worlds set status = 'done' where id = ${W.guest}`, () => sql`update app.w_worlds set status = 'live' where id = ${W.guest}`],
      [() => setSys({ letter: false }), () => setSys({ letter: true })],
      [() => sql`update app.w_home set use_world = false`, () => sql`update app.w_home set use_world = true`],
    ] as const) {
      await mail();
      await off();
      expect((await sql`select * from app.w_due_worlds(now(), 9)`).length).toBe(0);
      await go();
      await call("co", "w_due", W.guest); // 누가 그 세계를 열어도 마찬가지
      expect([await bell("co2"), (await last()).noted]).toEqual([[], false]);
      await on();
      await go();
      expect(await bell("co2")).toEqual([1]);
      await sql`delete from app.notifications`;
    }
    // 나간 사람 — 편지가 같이 없어져서 갈 것도 없음
    await mail();
    await good("co2", "w_leave", W.guest, key());
    await go();
    expect([await bell("co2"), (await rows()).length]).toEqual([[], 0]);
  },
  Y132: async () => {
    await setLetter({ when: "min", m: 30 });
    await send();
    await arrive((await last()).id as string, -1);
    for (const auth of [null, "", "Bearer ", "Bearer wrong", `Basic ${WAKE_KEY}`, WAKE_KEY, `Bearer ${WAKE_KEY}x`]) {
      const r = await wake(auth);
      expect([r.status, r.body, r.cache], String(auth)).toEqual([401, JSON.stringify({ error: "unauthorized" }), "private, no-store"]);
    }
    expect([await bell("co2"), (await last()).noted, (await sql`select hit_at from app.w_wake`)[0]!.hit_at]).toEqual([[], false, null]);
    expect(await wake(`Bearer ${WAKE_KEY}`)).toEqual({ status: 200, body: JSON.stringify({ ok: true }), cache: "private, no-store" });
    expect([await bell("co2"), (await sql`select hit_at from app.w_wake`)[0]!.hit_at]).toEqual([[1], expect.any(Date)]);
    // 비밀 값이 없는 홈(빌드 전)에서는 무엇을 보내도 거절
    await sql`delete from app.home_secrets where name = 'wake_key'`;
    for (const auth of [`Bearer ${WAKE_KEY}`, "Bearer "]) expect((await wake(auth)).status).toBe(401);
  },
  "Y132-look": async () => {
    for (const who of peopleOf(line("Y132-look"))) {
      if (who === "co") await sql`update app.home_private set delegates = ${sql.json({ ...delegatesOf("all"), world: false })}`;
      expect((await call(who, "w_wake_look")).ok, who).toBe(false);
    }
    await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
    await sql`update app.w_wake set url = 'https://canary.example', st = 'ok', hit_at = now()`;
    for (const who of ["owner", "co"] as const) {
      const v = await good<WakeLook>(who, "w_wake_look");
      expect(v, who).toEqual({ st: "ok", code: "", hit: expect.any(String) });
      expect(JSON.stringify(v)).not.toMatch(/canary|wake-test/);
    }
    await sql`update app.w_wake set url = null, st = 'denied:42501'`;
    expect(await good<WakeLook>("owner", "w_wake_look")).toMatchObject({ st: "denied", code: "42501" });
  },
  "Y9-letter": async () => {
    const row = await put(P.one, "이름표", 1);
    await no(() => send({ row }), stop("item_nogive"), "주고받기를 끈 물건");
    expect((await lv("co", P.one)).bag).toEqual([]);
  },
  R35: async () => {
    const row = await put(P.one, "사탕", 4);
    await send({ row, n: 4 });
    const id = (await last()).id as string;
    const got = await Promise.all(Array.from({ length: 6 }, () => call("co2", "w_letter_take", id, key())));
    expect([got.filter((r) => r.ok).length, await countOf(P.two, "사탕")]).toEqual([1, 4]);
    for (const r of got.filter((x) => !x.ok)) expect(r).toEqual(stop("letter_gone"));
    const row2 = await put(P.one, "사탕", 1);
    await send({ row: row2 });
    const [id2, k] = [(await last()).id as string, key()];
    const two = await Promise.all([call("co2", "w_letter_take", id2, k), call("co2", "w_letter_take", id2, k)]);
    expect([two.map((r) => r.ok), await countOf(P.two, "사탕")]).toEqual([[true, true], 5]);
  },
  R36: async () => {
    for (let i = 0; i < 4; i++) {
      await empty(P.one);
      await empty(P.two);
      await sql`delete from app.w_letters`;
      await sql`delete from app.w_storage`;
      const row = await put(P.one, "사탕", 1);
      const got = await Promise.all([send({ row }), call("co", "w_give", R.open, P.one, row, P.two, 1, key()), call("co", "w_store_put", R.open, P.one, row, 1, key())]);
      expect(got.filter((r) => r.ok).length, JSON.stringify(got)).toBe(1);
      const n = (await countOf(P.one, "사탕")) + (await countOf(P.two, "사탕")) + (await rows()).filter((l) => l.item_id).length + Number((await sql`select coalesce(sum(n), 0)::int as n from app.w_storage`)[0]!.n);
      expect(n).toBe(1);
    }
  },
  R37: async () => {
    for (let i = 0; i < 4; i++) {
      await sql`delete from app.notifications`;
      await sql`delete from app.w_letters`;
      await setLetter({ when: "min", m: 30 });
      for (let j = 0; j < 3; j++) await send({ title: `가${j}` });
      await sql`update app.w_letters set arrive_at = now() - interval '1 minute'`;
      await Promise.all([wake(`Bearer ${WAKE_KEY}`), call("co", "w_due", W.guest), wake(`Bearer ${WAKE_KEY}`), call("member1", "w_due", W.guest)]);
      expect(await bell("co2")).toEqual([3]);
    }
  },
  "R15-letter": async () => {
    const [k, r] = [key(), key()];
    const row = await put(P.one, "사탕", 5);
    const [a, b] = [await send({ row, n: 2, key: k }), await send({ row, n: 2, key: k })];
    expect([b, (await rows()).length, await countOf(P.one, "사탕")]).toEqual([a, 1, 3]);
    await setComm({ lim: "coin", coin: 10 });
    const [c, d] = [await radio(R.gm, "가", { key: r }), await radio(R.gm, "가", { key: r })];
    expect([c, d, await moneyOf(P.one), radioLines(await msgs("co2", R.gm)).length]).toEqual([DONE, DONE, 40, 1]);
  },
};

describe("정답지 — W7-③(편지 · 통신 · 성장 · 제때 오는 알림)", () => {
  for (const l of SHEET.filter((x) => x.since === "W7-3")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("편지 — 도착하는 때", () => {
  it("다음 시간대: 보낸 방의 시간대가 바뀔 때만 · 일차가 넘어가면 · 방이 끝나면 바로 · 시간대를 끈 세계는 바로", async () => {
    await setLetter({ when: "tz" });
    const wait = async () => {
      await sql`delete from app.w_letters`;
      await sql`delete from app.notifications`;
      expect(await send()).toEqual({ ok: true, data: { arrive: null } });
      expect([(await lv()).inbox.length, (await lv("co", P.one)).sent[0]!.arrive]).toEqual([0, null]);
    };
    await wait();
    // 다른 방의 시간대가 바뀌어도 그대로
    const night = (await sql`select id, name from app.w_entries where world_id = ${W.guest} and data::text like '%"mode": "next"%' limit 1`)[0]!;
    await sql`update app.w_entries set place_id = null where id = ${night.id as string}`;
    expect((await press("co2", night.id as string, P.two, R.gm)).ok).toBe(true);
    expect((await lv()).inbox.length).toBe(0);
    expect((await press("co", night.id as string, P.one)).ok).toBe(true);
    expect([(await lv()).inbox.length, await bell("co2")]).toEqual([1, [1]]);
    await wait();
    await good("co", "w_room_done", R.open, true, key());
    expect((await good<LettersView>("co2", "w_letters", P.two, null)).inbox.length).toBe(1);
    await good("co", "w_room_done", R.open, false, key());
    await wait();
    await good("member1", "w_status", W.guest, "live", "done", key());
    expect([(await rows())[0]!.arrive_at !== null, await bell("co2")]).toEqual([true, []]);
    await good("member1", "w_status", W.guest, "done", "live", key());
    await setRules({ tzOn: false });
    expect((await send()).data).toEqual({ arrive: expect.any(String) });
  });
  it("[편지] 블록: 바로면 그 방에 받은 사람 · GM만 보는 카드 · 물건 개수는 굴림 · 한 시간 뒤 · 다음 아침 · 끈 세계는 GM에게만 한 줄", async () => {
    expect((await press("co", await entryOf("할머니께 안부를 전한다"), P.one)).ok).toBe(true);
    const card = (l: MsgLine[]) => l.flatMap((x) => (x.flow?.t === "letter" ? [x.flow] : []));
    expect(card(await msgs("co"))).toEqual([expect.objectContaining({ from: "상인 할머니", to: { id: P.one, n: "하나" }, att: "사탕 ×3", more: false })]);
    expect(card(await msgs("member1"))).toHaveLength(1);
    for (const who of ["co2", "guest", "owner"] as const) expect(JSON.stringify(await call(who, "w_msgs", R.open, null)), who).not.toMatch(/안부 고맙구나|상인 할머니에게서/);
    expect((await lv("co", P.one)).inbox[0]).toMatchObject({ who: "상인 할머니", kind: "mpc", title: "상인 할머니의 편지", item: { n: "사탕", c: 3 }, came: true });
    expect((await press("co", await entryOf("의사에게 약을 부탁한다"), P.one)).ok).toBe(true);
    const hour = await last();
    expect(Math.abs((hour.arrive_at as Date).getTime() - Date.now() - H)).toBeLessThan(5000);
    expect((await msgs("member1")).at(-1)!.text).toMatch(/의사.*→ 하나 편지/);
    expect((await msgs("co")).some((l) => /의사.*→ 하나 편지/.test(l.text))).toBe(false);
    // 다음 아침 9시(한국 시각) — 방의 살아 있는 모두에게 한 통씩
    await putAt(R.open, await placeOf("yard"));
    expect((await press("co", await entryOf("아침 소식을 부탁한다"), P.one)).ok).toBe(true);
    const morning = (await rows()).slice(-2);
    expect(morning.map((l) => l.to_char).sort()).toEqual([P.one, P.two].sort());
    for (const l of morning) expect([(l.arrive_at as Date).toISOString().slice(11, 16), (l.arrive_at as Date).getTime() > Date.now(), (l.arrive_at as Date).getTime() <= Date.now() + 24 * H]).toEqual(["00:00", true, true]);
    await setSys({ letter: false });
    const n = (await rows()).length;
    expect((await press("co", await entryOf("아침 소식을 부탁한다"), P.one)).ok).toBe(true);
    expect([(await rows()).length, (await msgs("member1")).at(-1)!.text]).toEqual([n, "편지 시스템이 꺼져 있어서 편지를 보내지 않고 건너뛰었어요"]);
  });
  it("퀘스트 보상 나중에 편지: 다음 날 아침 9시 · 고른 MPC의 이름으로 · 비우면 퀘스트 이름으로", async () => {
    const quest = (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = 'quest' and name = '사탕 한 알의 답장'`)[0]!.id as string;
    const finish = async () => {
      await sql`insert into app.w_quests (world_id, character_id, quest_id, st, got_at) values (${W.guest}, ${P.one}, ${quest}, 'got', now()) on conflict (character_id, quest_id) do update set st = 'got'`;
      await put(P.one, "사탕", 1);
      const x = { id: "q", t: "quest", v: { mode: "done", quest, to: "presser" } };
      await sql`update app.w_entries set data = data || ${sql.json({ blocks: [x] })} where id = ${await entryOf("할머니께 안부를 전한다")}`;
      expect((await press("co", await entryOf("할머니께 안부를 전한다"), P.one)).ok).toBe(true);
      return last();
    };
    const l = await finish();
    expect(l).toMatchObject({ from_kind: "mpc", from_name: "상인 할머니", to_char: P.one, item_id: null });
    const at = (l.arrive_at as Date).getTime();
    expect([new Date(at).toISOString().slice(11, 16), new Date(at + 9 * H).getUTCDate()]).toEqual(["00:00", new Date(Date.now() + 9 * H + 24 * H).getUTCDate()]);
    await sql`update app.w_list_items set data = data - 'lfrom' where id = ${quest}`;
    expect(await finish()).toMatchObject({ from_kind: "quest", from_name: "사탕 한 알의 답장", title: "\"사탕 한 알의 답장\"에서 온 편지" });
  });
  it("오는 중에 받는 사람이 나가면 물건은 보낸 사람의 받을 것으로 · 이미 도착한 것은 같이 사라짐 · 보낸 사람이 나가도 편지는 남음", async () => {
    await setLetter({ when: "min", m: 30 });
    const row = await put(P.one, "사탕", 5);
    await send({ row, n: 2 });
    await send({ row, n: 1 });
    await arrive((await last()).id as string, -1);
    await sql`insert into app.w_letters (id, world_id, from_kind, from_char, from_name, to_char, title, body, item_id, n, left_n, sent_at, arrive_at) values ('l-pipe', ${W.guest}, 'char', ${P.one}, '하나', ${P.two}, '가', '나', 'i-pipe', 1, 2, now(), now() + interval '1 hour')`;
    await send({ to: P.dead, title: "남는 것" });
    await good("co2", "w_leave", W.guest, key());
    expect(await sql`select character_id, n, src from app.w_claims`).toEqual([{ character_id: P.one, n: 2, src: "letter" }]);
    expect((await sql`select left_n from app.w_inventory where item_id = 'i-pipe' and character_id = ${P.one}`).map((r) => r.left_n)).toEqual([2]);
    expect((await rows()).map((l) => l.title)).toEqual(["남는 것"]);
    await arrive((await last()).id as string, -1);
    await good("co", "w_leave", W.guest, key());
    expect((await lv("world_only", P.dead)).inbox.map((l) => [l.title, l.who])).toEqual([["남는 것", "하나"]]);
  });
  it("도착하면 그 캐릭터만 듣는 채널로 신호 하나(내용 0) · 방 전체 채널에는 아무것도", async () => {
    if (!live) return;
    await sql`delete from realtime.messages`;
    await send();
    const sent = await sentAll(sql);
    expect(sent.length).toBeGreaterThan(0);
    for (const s of sent) expect([s.topic.endsWith(`:c:${P.two}`), s.event, JSON.stringify(s.payload)]).toEqual([true, "room", expect.not.stringMatching(/CANARY|하나/)]);
  });
});

describe("성장 — 훈련 · 교육의 기록", () => {
  it("훈련 진입이 끝나면 한 줄(오른 스탯 · 못 올랐으면 그렇게) · 보통 진입은 안 남음 · 교육도 · 최근 200줄만", async () => {
    const log = async (who: Person = "co") => (await good<GrowthView>(who, "w_growth", P.one, R.open)).log.map((l) => [l.k, l.n, l.res, l.cost]);
    const stat = (await good<GrowthView>("co", "w_growth", P.one, R.open)).stats;
    expect((await press("co", await entryOf("눈썰미를 기른다"), P.one)).ok).toBe(true);
    expect(await log()).toEqual([["train", "눈썰미를 기른다", expect.stringMatching(/ \+1$/), "행동 횟수(훈련) 1"]]);
    expect((await good<GrowthView>("co", "w_growth", P.one, R.open)).stats.map((s, i) => s.v - stat[i]!.v).reduce((a, b) => a + b, 0)).toBe(1);
    _setRollForTests(() => 1);
    await sql`update app.w_entries set data = jsonb_set(data, '{blocks,0,v,dc}', '30') where id = ${await entryOf("눈썰미를 기른다")}`;
    expect((await press("co", await entryOf("눈썰미를 기른다"), P.one)).ok).toBe(true);
    expect((await log())[0]).toEqual(["train", "눈썰미를 기른다", "오르지 않았어요", "행동 횟수(훈련) 1"]);
    await press("co", await entryOf("할머니께 안부를 전한다"), P.one);
    expect(await log()).toHaveLength(2);
    const v = await good<GrowthView>("co", "w_growth", P.one, R.open);
    expect(v.acts).toEqual({ left: 3, max: 5 });
    // GM 쪽도 봄 · 다른 참여자의 창에는 없음
    expect(await log("member1")).toHaveLength(2);
    await sql`insert into app.w_growth_log (id, world_id, character_id, at, day, kind, name, res) select 'g-' || i, ${W.guest}, ${P.one}, now() - i * interval '1 hour', 1, 'edu', '가', '나' from generate_series(1, 250) i`;
    await press("co", await entryOf("눈썰미를 기른다"), P.one);
    expect((await sql`select count(*)::int as n from app.w_growth_log`)[0]!.n).toBe(200);
  });
});

describe("세계 설정 — 편지 · 통신", () => {
  it("GM만 저장 · 서버가 다시 검사 · 통신은 이 세계의 아이템과 장소만", async () => {
    const g = (await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!;
    expect([g.letterSet, g.commSet]).toEqual([{ when: "now", m: 30, att: true }, COMM]);
    const save = (who: Person, k: "letterSet" | "commSet", to: unknown) => call(who, "w_save", W.guest, { [k]: { from: g[k], to } }, key());
    const l = { when: "pick", m: 60, att: false };
    for (const who of ["co", "co2", "owner", "guest"] as const) expect((await save(who, "letterSet", l)).ok, who).toBe(false);
    for (const x of [{ ...l, m: 3 }, { ...l, m: 241 }, { ...l, m: 7 }, { ...l, when: "x" }, { ...l, att: 1 }, { ...l, x: 1 }, null]) expect((await save("member1", "letterSet", x)).ok, JSON.stringify(x)).toBe(false);
    expect((await save("member1", "letterSet", l)).ok).toBe(true);
    const [handy, market, yard] = [await itemOf("무전기"), await placeOf("market"), await placeOf("yard")];
    await sql`insert into app.w_places (id, world_id, name, kind) values ('pl-shut', ${W.closed}, '남의 곳', 'normal')`;
    for (const x of [
      { ...COMM, n: "" }, { ...COMM, n: "가".repeat(9) }, { ...COMM, use: "item" }, { ...COMM, use: "item", item: "no-such" }, { ...COMM, use: "place", pl: [market] }, { ...COMM, use: "place", pl: [market, market] }, { ...COMM, use: "place", pl: [market, "pl-shut"] },
      { ...COMM, lim: "bat" }, { ...COMM, lim: "bat", bat: P.one }, { ...COMM, day: 21 }, { ...COMM, coin: 0 }, { ...COMM, fx: "x" }, { ...COMM, extra: 1 },
    ]) expect((await save("member1", "commSet", x)).ok, JSON.stringify(x)).toBe(false);
    const c = { ...COMM, n: "신호탄", use: "place", pl: [market, yard], lim: "bat", bat: handy, fx: "static" };
    expect((await save("member1", "commSet", c)).ok).toBe(true);
    const now = (await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!;
    expect([now.letterSet, now.commSet, now.sys.quest]).toEqual([l, c, true]);
    expect(await rules()).toMatchObject({ letter: l, comm: c });
  });
});

describe("제때 오는 알림 — DB의 1분 예약(0040)", () => {
  /** 두 확장을 흉내 낸 자리 — 예약 줄 · 부른 것을 표에 적어 둬요 */
  const fake = () =>
    sql.unsafe(`
      create schema if not exists cron; create schema if not exists net;
      create table if not exists cron.job (jobid serial primary key, jobname text unique, schedule text, command text);
      create table if not exists net.asked (url text, body jsonb, headers jsonb);
      truncate cron.job; truncate net.asked;
      create or replace function cron.schedule(a text, b text, c text) returns int language sql as $$ insert into cron.job (jobname, schedule, command) values (a, b, c) on conflict (jobname) do update set schedule = b, command = c returning jobid $$;
      create or replace function cron.unschedule(j int) returns boolean language sql as $$ delete from cron.job where jobid = j returning true $$;
      create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ insert into net.asked values (url, body, headers) returning 1::bigint $$;`);
  const run = async () => (await sql`select app.w_wake_run() as r`)[0]!.r as string;
  const setup = async (url: string | null) => (await sql`select app.w_wake_setup(${url}) as r`)[0]!.r as string;
  const asked = async () => (await sql`select * from net.asked`) as unknown as { url: string; body: unknown; headers: Record<string, string> }[];

  it("확장이 없는 DB에서는 absent · 주소를 모르면 nourl — 오류 없이 꺼져 있어요", async () => {
    if (await realCron()) return;
    await noFake();
    expect([await setup("https://a.example"), await setup(null), await setup("javascript:1"), await run()]).toEqual(["absent", "nourl", "nourl", "nourl"]);
  });
  it("켜면 예약 둘 · 다시 켜도 둘 · 끝난 것이 있을 때만 비밀 값을 붙여 한 번 · 하루에 한 번은 닿는지 확인 · 안 닿으면 열 분에 한 번 · 끄면 예약도 없음", async () => {
    if (await realCron()) return;
    await fake();
    expect([await setup("https://a.example"), await setup("https://a.example")]).toEqual(["ok", "ok"]);
    expect((await sql`select jobname, schedule, command from cron.job order by 1`).map((r) => [r.jobname, r.schedule])).toEqual([["w_wake", "* * * * *"], ["w_wake_tidy", "17 19 * * *"]]);
    expect(JSON.stringify(await sql`select * from cron.job`)).not.toContain(WAKE_KEY);
    // 아직 한 번도 안 닿음 → 확인 한 번 · 바로 다시는 안 부름
    expect([await run(), await run()]).toEqual(["asked", "idle"]);
    expect(await asked()).toEqual([{ url: "https://a.example/api/cron/world", body: {}, headers: { "Content-Type": "application/json", Authorization: `Bearer ${WAKE_KEY}` } }]);
    await wake(`Bearer ${WAKE_KEY}`);
    expect((await sql`select miss, hit_at is not null as hit from app.w_wake`)[0]).toEqual({ miss: 0, hit: true });
    expect(await run()).toBe("idle");
    // 편지가 도착할 때가 됨 → 부름 · 우리 서버가 알리고 나면 다시 조용함
    await setLetter({ when: "min", m: 30 });
    await send();
    expect(await run()).toBe("idle");
    await arrive((await last()).id as string, -1);
    expect(await run()).toBe("asked");
    await wake(`Bearer ${WAKE_KEY}`);
    expect([await run(), await bell("co2")]).toEqual(["idle", [1]]);
    // 우리 서버가 계속 안 닿으면 열 번까지 1분마다 · 그 뒤로는 열 분에 한 번
    await send();
    await arrive((await last()).id as string, -1);
    const got: string[] = [];
    for (let i = 0; i < 12; i++) got.push(await run());
    expect([got.filter((x) => x === "asked").length, got.at(-1)]).toEqual([10, "rest"]);
    await sql`update app.w_wake set asked_at = now() - interval '11 minutes'`;
    expect(await run()).toBe("asked");
    // 부르다 오류가 나도 멈추지 않음(예약은 다음 1분에 또 돌아요)
    await sql.unsafe("drop schema net cascade");
    await sql`update app.w_wake set miss = 0`;
    expect(await run()).toMatch(/^error:/);
    await fake();
    await setup("https://a.example");
    expect([await setup(null), (await sql`select count(*)::int as n from cron.job`)[0]!.n, await run()]).toEqual(["nourl", 0, "nourl"]);
  });
  it("이 홈의 주소: 진짜 홈은 대표 주소 · 시험용 홈은 그 가지의 주소 · 직접 적은 값이 먼저 · 모르면 없음", () => {
    expect([
      homeUrl({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "a.example", VERCEL_BRANCH_URL: "b.example" }), homeUrl({ VERCEL_ENV: "preview", VERCEL_PROJECT_PRODUCTION_URL: "a.example", VERCEL_BRANCH_URL: "b.example" }),
      homeUrl({ WORLD_WAKE_URL: "https://c.example/", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "a.example" }), homeUrl({}), homeUrl({ VERCEL_ENV: "production" }),
    ]).toEqual(["https://a.example", "https://b.example", "https://c.example", null, null]);
  });
});
