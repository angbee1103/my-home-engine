import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { CharBag, EntryView, MpcView, MsgPage, PlayView, QuestBoardView, QuestsView } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { P, R, addRoom, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { addBag, seedState } from "../seed/stateSeed";
import { PERSON_ID } from "../seed/people";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect } from "./helpers";
import { canSend, fakeLiveEnv } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W6-② "교육 · 게시판 · 퀘스트"(D11-W6-2).
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2) · 세엣(사망). 장소 연습실을 열면 장터 · 연습 MPC 넷(상인 할머니 · 경비원 · 밤 손님 · 벙커 관리인)이 놓여요.
 * 열린 방(R.open)을 장터에 두고 시작해요 — 떠돌이 의사(교육 · 퀘스트) · 게시판 둘 · 할머니의 부탁(블록이 주는 퀘스트).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const NONE = { ok: false, error: "notfound" };
const FORBID = { ok: false, error: "forbidden" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
let seq = 0;
const key = () => `t-quest-${String(++seq).padStart(14, "0")}`;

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
const mpcOf = async (name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = 'mpc' and name = ${name}`)[0]!.id as string;
const itemOf = async (name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = 'item' and name = ${name}`)[0]!.id as string;
const moneyOf = async (char: string) => Number((await sql`select money from app.w_char_state where character_id = ${char}`)[0]?.money ?? 0);
const favorOf = async (char: string, mpc: string) => Number((await sql`select n from app.w_favor where character_id = ${char} and mpc_id = ${mpc}`)[0]?.n ?? 0);
const countOf = async (char: string, item: string) => Number((await sql`select coalesce(sum(n), 0)::int as n from app.w_inventory where character_id = ${char} and item_id = ${item}`)[0]!.n);
const bagOf = async (char: string) => (await sql`select id, item_id, n, slot from app.w_inventory where character_id = ${char} order by id`) as unknown as { id: string; item_id: string; n: number; slot: string | null }[];
const setState = (char: string, o: { money?: number; hp?: number }) =>
  sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${char}, ${W.guest}, ${o.hp ?? 100}, 0, 100, ${o.money ?? 0})
      on conflict (character_id) do update set money = ${o.money ?? 0}, hp = ${o.hp ?? 100}`;
const putAt = (room: string, place: string) => sql`update app.w_rooms set place_id = ${place} where id = ${room}`;
const setTz = (room: string, tz: number) => sql`update app.w_rooms set tz = ${tz} where id = ${room}`;
const rules = async () => (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as Record<string, unknown>;
const setRules = async (o: Record<string, unknown>) => sql`update app.w_world_private set rules = ${sql.json({ ...(await rules()), ...o } as never)} where world_id = ${W.guest}`;
const setDay = (day: number) => sql`insert into app.w_world_state (world_id, day, updated_at) values (${W.guest}, ${day}, now()) on conflict (world_id) do update set day = excluded.day`;
const questOf = async (name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = 'quest' and name = ${name}`)[0]!.id as string;
const trainOf = async (name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = 'training' and name = ${name}`)[0]!.id as string;
const setQuest = async (name: string, o: Record<string, unknown>) => sql`update app.w_list_items set data = data || ${sql.json(o as never)} where id = ${await questOf(name)}`;
const setTrain = async (name: string, o: Record<string, unknown>) => sql`update app.w_list_items set data = data || ${sql.json(o as never)} where id = ${await trainOf(name)}`;
const setSys = async (o: Record<string, boolean>) => setRules({ sys: { ...((await rules()).sys as object), ...o } });
const setFavor = (char: string, mpc: string, n: number) => sql`insert into app.w_favor (world_id, character_id, mpc_id, n) values (${W.guest}, ${char}, ${mpc}, ${n}) on conflict (character_id, mpc_id) do update set n = ${n}`;
const qrow = async (char: string, name: string) => (await sql`select st, prog, n, via, inv from app.w_quests where character_id = ${char} and quest_id = ${await questOf(name)}`)[0] as { st: string; prog: string[]; n: number; via: string; inv: unknown } | undefined;
/** 진입을 눌러 창(MPC 카드 · 게시판 카드)을 열어요 */
const open = (name: string, who: Person = "co", char: string = P.one, room: string = R.open) => entryOf(name).then((e) => good(who, "w_press", room, e, char, 1, key()));
const quests = (who: Person, char: string = P.one, room: string | null = R.open) => call(who, "w_quests", char, room);
const mine = (char: string = P.one, who: Person = "co", room: string | null = R.open) => good<QuestsView>(who, "w_quests", char, room);
const board = (id: string, who: Person = "co", char: string | null = null, room: string = R.open) => good<QuestBoardView>(who, "w_board", room, id, char);
const act = async (door: "take" | "done" | "quit", name: string, who: Person = "co", char: string | null = P.one, room: string = R.open) => call(who, `w_quest_${door}`, room, char, await questOf(name), key());
const invite = async (name: string, to: string[], who: Person = "co", char: string = P.one) => call(who, "w_quest_invite", R.open, char, await questOf(name), to, key());
const answer = async (name: string, ok: boolean, who: Person = "co2", char: string = P.two) => call(who, "w_quest_answer", R.open, char, await questOf(name), ok, key());
const edu = async (name: string, who: Person = "co", char: string = P.one, room: string = R.open) => call(who, "w_edu", room, await mpcOf("떠돌이 의사"), char, await trainOf(name), key());
const doc = async (who: Person = "co", char: string | null = P.one, room: string = R.open) => good<MpcView>(who, "w_mpc", room, await mpcOf("떠돌이 의사"), char);
const statOf = async (char: string) => JSON.stringify((await sql`select stats from app.w_characters where id = ${char}`)[0]?.stats ?? null);
const OK = { ok: true, data: { settled: false } };
/** 바뀐 것이 없나(화폐 · 가방 · 퀘스트 · 호감도 · 횟수 · 줄 수) */
async function still(f: () => Promise<unknown>): Promise<void> {
  const shot = async () => JSON.stringify([await moneyOf(P.one), await moneyOf(P.two), await bagOf(P.one), await bagOf(P.two), await sql`select * from app.w_quests order by character_id, quest_id`, await sql`select character_id, mpc_id, n from app.w_favor order by 1, 2`, await sql`select * from app.w_counters order by 1, 2, 3`, (await sql`select count(*)::int as n from app.w_messages where room_id = ${R.open}`)[0]!.n]);
  const before = await shot();
  await f();
  expect(await shot()).toBe(before);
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
  await setState(P.one, { money: 50 });
  await setState(P.two, { money: 50 });
  env.set();
  _setRollForTests(null);
  process.env.WORLD_LAB = "1";
  await good("member1", "w_lab", R.open, "places", null, key());
  await putAt(R.open, await placeOf("market"));
  await setTz(R.open, 0);
});
afterAll(async () => {
  env.clear();
  delete process.env.WORLD_LAB;
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});
/** 하나 · 두울이 "붕대 배달"을 저마다 받고 붕대를 하나씩 — joined면 초대해서 같이 하게 */
async function team(joined: boolean): Promise<void> {
  await open("떠돌이 의사");
  expect([await act("take", "붕대 배달"), await act("take", "붕대 배달", "co2", P.two)]).toEqual([OK, OK]);
  await sql`delete from app.w_inventory where character_id in (${P.one}, ${P.two})`;
  const band = await itemOf("깨끗한 붕대");
  await addBag(sql, "b-one", P.one, band, { n: 1, ord: 9 });
  await addBag(sql, "b-two", P.two, band, { n: 1, ord: 9 });
  if (joined) expect([await invite("붕대 배달", [P.two]), await answer("붕대 배달", true)]).toEqual([OK, OK]);
}
const PROBES: Record<string, () => Promise<void>> = {
  "P5-quest": async () => {
    await open("떠돌이 의사");
    expect(await act("take", "붕대 배달")).toEqual(OK);
    await open("장터 게시판");
    expect(await act("take", "쉼터 둘러보기")).toEqual(OK);
    expect(await invite("쉼터 둘러보기", [P.two])).toEqual(OK);
    // 하나의 주인에게는 진행도 · 기다리는 초대까지
    const v = await mine();
    expect(v.can).toBe(true);
    expect(v.quests.map((q) => [q.n, q.st, q.goals[0]!.have, q.goals[0]!.need, q.wait])).toEqual([["쉼터 둘러보기", "got", 0, 1, ["두울"]], ["붕대 배달", "got", 0, 2, []]]);
    for (const who of peopleOf(line("P5-quest"))) {
      expect(await quests(who), who).toEqual(who === "guest" ? FORBID : NONE);
      expect(await quests(who, P.one, null), who).toEqual(who === "guest" ? FORBID : NONE);
    }
    // 두울은 초대만(하나의 진행도 · 다른 퀘스트는 없음) · 하나는 두울의 창을 못 열어요 · GM 쪽은 보기만
    const two = await mine(P.two, "co2");
    expect([two.quests, two.invs.map((x) => [x.n, x.from])]).toEqual([[], [["쉼터 둘러보기", "하나"]]]);
    expect(await quests("co", P.two)).toEqual(NONE);
    const gm = await mine(P.one, "member1");
    expect([gm.can, gm.quests.length, gm.quests[0]!.wait]).toEqual([false, 2, []]);
  },
  Y93: async () => {
    await open("장터 게시판");
    await setQuest("쉼터 둘러보기", { conds: [{ what: "item", name: "CANARY-COND", st: "", cmp: "ge", val: 1 }] });
    await setQuest("단골만 아는 일", { d: "CANARY-SECRET" });
    const lab = (await sql`select data -> 'goals' -> 0 ->> 'x' as x from app.w_list_items where id = ${await questOf("연구실 소문")}`)[0]!.x as string;
    for (const [who, char] of [["co", P.one], ["co2", P.two]] as const) {
      const v = await board("labnotice", who, char);
      const json = JSON.stringify(v);
      // 받는 조건이 안 맞는 것 · 다른 게시판 것은 없어요 · 받는 조건 · 플래그 번호가 겉에 없어요
      expect(v.quests.map((q) => q.n), who).toEqual(["연구실 소문", "사탕 한 알의 답장"]);
      expect(v.quests[0]!.goals).toEqual([{ t: "숨은 문을 여는 방법 찾기", have: 0, need: 1 }]);
      expect(json).not.toMatch(/CANARY|conds|flag|단골만|몸풀기/);
      expect(json).not.toContain(lab);
    }
    // 보일 글이 없는 플래그 조건은 이름 대신 두루뭉술한 글 · 숨긴 퀘스트는 안 보임(번호를 알아도 없는 것과 같은 답)
    await setQuest("연구실 소문", { goals: [{ k: "flag", x: lab }] });
    expect((await board("labnotice")).quests[0]!.goals[0]!.t).toBe("이야기를 진행해요");
    await sql`update app.w_list_items set hidden = true where id = ${await questOf("연구실 소문")}`;
    expect((await board("labnotice")).quests.map((q) => q.n)).toEqual(["사탕 한 알의 답장"]);
    await still(async () => {
      for (const n of ["연구실 소문", "단골만 아는 일", "쉼터 둘러보기", "몸풀기", "할머니의 장부"]) expect(await act("take", n), n).toEqual(stop("quest_gone"));
      expect(await call("co", "w_quest_take", R.open, P.one, "no-such", key())).toEqual(stop("quest_gone"));
    });
    // 조건이 맞게 되면 보여요
    await setFavor(P.one, await mpcOf("상인 할머니"), 20);
    expect((await board("labnotice")).quests.map((q) => q.n)).toEqual(["단골만 아는 일", "사탕 한 알의 답장"]);
  },
  Y94: async () => {
    const no = async (r: Promise<unknown>, want: unknown, why: string) => still(async () => expect(await r, why).toEqual(want));
    // 창이 없는 방
    await no(act("take", "쉼터 둘러보기"), stop("quest_gone"), "창 없음");
    await no(act("take", "붕대 배달"), stop("quest_gone"), "MPC 창 없음");
    await open("장터 게시판");
    await open("떠돌이 의사");
    // 남의 캐릭터 · 캐릭터 없음 · GM 모드 · 사망 · 손님 · 구경꾼
    await no(act("take", "쉼터 둘러보기", "co", P.two), FORBID, "남의 캐릭터");
    await no(act("take", "쉼터 둘러보기", "member1", null), FORBID, "GM 모드");
    await still(async () => {
      expect((await act("take", "쉼터 둘러보기", "world_only", P.dead)).ok).toBe(false);
      expect((await act("take", "쉼터 둘러보기", "guest", P.one)).ok).toBe(false);
      expect((await act("take", "쉼터 둘러보기", "owner", P.one)).ok).toBe(false);
    });
    // 다른 방의 진행에 묶임
    await sql`insert into app.w_runs (id, world_id, room_id, entry_id, presser, bound, data, created_at, updated_at) values ('run-x', ${W.guest}, ${R.duo}, ${await entryOf("몸을 푼다")}, ${P.one}, ${[P.one]}, '{}'::jsonb, now(), now())`;
    await no(act("take", "쉼터 둘러보기"), stop("char_busy"), "묶임");
    await sql`delete from app.w_runs where id = 'run-x'`;
    // 방이 다른 장소로 옮겨 감 — 게시판 · MPC 둘 다
    await putAt(R.open, await placeOf("yard"));
    await no(act("take", "쉼터 둘러보기"), stop("quest_gone"), "옮긴 방");
    await no(act("take", "붕대 배달"), stop("quest_gone"), "옮긴 방 MPC");
    expect(await call("co", "w_board", R.open, "labnotice", P.one)).toEqual(stop("board_gone"));
    await putAt(R.open, await placeOf("market"));
    // 꺼진 시스템
    await setSys({ quest: false });
    await no(act("take", "쉼터 둘러보기"), stop("quest_off"), "꺼짐");
    expect(await quests("co")).toEqual(stop("quest_off"));
    expect((await doc()).tabs).not.toContain("quest");
    await setSys({ quest: true });
    // 이미 받음 · 한 번짜리를 끝냄
    expect(await act("take", "쉼터 둘러보기")).toEqual(OK);
    await no(act("take", "쉼터 둘러보기"), stop("quest_have"), "이미 받음");
    await sql`update app.w_quests set st = 'done', n = 1`;
    await no(act("take", "쉼터 둘러보기"), stop("quest_once"), "한 번");
  },
  Y95: async () => {
    await open("떠돌이 의사");
    await still(async () => {
      expect(await act("done", "붕대 배달")).toEqual(stop("quest_none"));
      expect(await act("done", "할머니의 장부")).toEqual(stop("quest_none"));
    });
    await act("take", "붕대 배달");
    const band = await itemOf("깨끗한 붕대");
    await sql`delete from app.w_inventory where character_id = ${P.one}`;
    await addBag(sql, "b-band", P.one, band, { n: 1, ord: 9 });
    await still(async () => {
      expect(await act("done", "붕대 배달")).toEqual(stop("quest_short"));
      // 화면이 덧붙인 진행도는 안 봐요
      expect(await call("co", "w_quest_done", R.open, P.one, await questOf("붕대 배달"), key(), ["give:x"], { have: 99 })).toEqual(stop("quest_short"));
    });
    // 다 채웠어도 의사가 없는 곳에서는 안 돼요
    await sql`update app.w_inventory set n = 3 where id = 'b-band'`;
    await putAt(R.open, await placeOf("yard"));
    await still(async () => expect(await act("done", "붕대 배달")).toEqual(stop("quest_away")));
    await putAt(R.open, await placeOf("market"));
    expect(await act("done", "붕대 배달")).toEqual(OK);
    expect([await moneyOf(P.one), await countOf(P.one, band), await favorOf(P.one, await mpcOf("떠돌이 의사"))]).toEqual([80, 1, 20]);
  },
  Y96: async () => {
    await open("할머니의 부탁을 듣는다");
    await open("상인 할머니");
    const [ledger, band, gran] = [await itemOf("낡은 장부"), await itemOf("깨끗한 붕대"), await mpcOf("상인 할머니")];
    await open("떠돌이 의사");
    await act("take", "붕대 배달");
    await sql`delete from app.w_inventory where character_id in (${P.one}, ${P.two})`;
    await addBag(sql, "b-led", P.one, ledger, { n: 1, ord: 8 });
    await addBag(sql, "b-band", P.one, band, { n: 3, ord: 9 });
    await addBag(sql, "b-two", P.two, await itemOf("사탕"), { n: 1, ord: 1 });
    const drop = (n: number) => call("co", "w_item_drop", R.open, P.one, "b-band", n, key());
    expect((await good<CharBag>("co", "w_bag", P.one)).bag.find((i) => i.id === "b-band")).toMatchObject({ quest: 2, questBy: ["붕대 배달"] });
    await still(async () => {
      expect(await drop(2)).toEqual(stop("item_quest"));
      expect(await call("co", "w_trade_offer", R.open, P.one, "b-band", P.two, 2, "", key())).toEqual(stop("item_quest"));
      expect(await call("co", "w_shop_sell", R.open, gran, P.one, "b-led", key())).toMatchObject({ ok: false });
    });
    // 여분 하나는 돼요 — 팔고 나면 나머지 둘은 못 팔고 못 선물해요
    expect((await call("co", "w_shop_sell", R.open, gran, P.one, "b-band", key())).ok).toBe(true);
    await still(async () => {
      expect(await call("co", "w_shop_sell", R.open, gran, P.one, "b-band", key())).toEqual(stop("item_quest"));
      expect(await call("co", "w_gift", R.open, gran, P.one, "b-band", key())).toEqual(stop("item_quest"));
      expect(await drop(1)).toEqual(stop("item_quest"));
    });
    await setState(P.one, { hp: 50 });
    // 쓰기는 돼요(쓰면 덜 채워질 뿐) · 포기하면 풀려요
    expect((await call("co", "w_item_use", R.open, P.one, "b-band", null, key())).ok).toBe(true);
    expect(await countOf(P.one, band)).toBe(1);
    expect(await act("quit", "붕대 배달")).toEqual(OK);
    expect((await drop(1)).ok).toBe(true);
    // 퀘스트를 끈 세계는 안 잠겨요
    await addBag(sql, "b-band2", P.one, band, { n: 2, ord: 10 });
    await act("take", "붕대 배달");
    await setSys({ quest: false });
    expect((await call("co", "w_item_drop", R.open, P.one, "b-band2", 1, key())).ok).toBe(true);
  },
  Y97: async () => {
    await open("장터 게시판");
    await setFavor(P.one, await mpcOf("상인 할머니"), 20);
    await act("take", "쉼터 둘러보기");
    await act("take", "단골만 아는 일");
    const inv = (to: unknown, who: Person = "co", char: string | null = P.one) => questOf("쉼터 둘러보기").then((q) => call(who, "w_quest_invite", R.open, char, q, to, key()));
    await addRoom(sql, "r-far", "다른 방", { made_by: PERSON_ID.co2!, chars: [P.dead] });
    await still(async () => {
      // 다른 방(이 방에 없는) · 자기 · 없는 캐릭터 · 여럿 가운데 하나라도 안 되면 아무에게도 · 빈 목록 · 겹침
      for (const to of [["c-none"], [P.one], [P.two, "c-none"]]) expect(await inv(to), JSON.stringify(to)).toEqual(stop("invite_no"));
      for (const to of [[], [P.two, P.two], "x", null]) expect((await inv(to)).ok, JSON.stringify(to)).toBe(false);
      expect(await invite("단골만 아는 일", [P.two])).toEqual(stop("invite_off"));
      expect(await inv([P.one], "co2", P.two)).toEqual(stop("quest_none"));
      expect(await inv([P.two], "member1", null)).toEqual(FORBID);
      // 없는 초대에 답하기
      expect(await answer("쉼터 둘러보기", true)).toEqual(stop("invite_gone"));
    });
    expect(await inv([P.two])).toEqual(OK);
    // 초대 줄은 두 사람과 GM 쪽만
    const say = (t: string[]) => t.filter((x) => x.includes("초대"));
    expect([say(await texts("co")).length, say(await texts("co2")).length, say(await texts("member1")).length]).toEqual([1, 1, 1]);
    // 이미 초대가 와 있음 · 남에게 온 초대에 답하기
    await still(async () => {
      expect(await inv([P.two])).toEqual(stop("invite_no"));
      expect(await answer("쉼터 둘러보기", true, "co", P.one)).toEqual(stop("invite_gone"));
      expect(await answer("쉼터 둘러보기", true, "co", P.two)).toEqual(FORBID);
    });
    // 거절하면 다시 보낼 수 있고 · 수락하면 받음(초대받아 온 것은 다시 초대 못 함)
    expect(await answer("쉼터 둘러보기", false)).toEqual(OK);
    expect(await inv([P.two])).toEqual(OK);
    expect((await good<EntryView>("co2", "w_entries", R.open)).invs?.[P.two]).toBe(1);
    expect(await answer("쉼터 둘러보기", true)).toEqual(OK);
    expect(await qrow(P.two, "쉼터 둘러보기")).toMatchObject({ st: "got", via: "invite", inv: null });
    await still(async () => {
      expect(await inv([P.one], "co2", P.two)).toEqual(stop("invite_off"));
      expect(await inv([P.two])).toEqual(stop("invite_no"));
    });
  },
  Y98: async () => {
    await open("할머니의 부탁을 듣는다");
    expect(await act("quit", "할머니의 장부")).toEqual(OK);
    // 다시 받기를 끔 — 블록이 줘도 GM에게만 한 줄
    const at = (await texts("co")).length;
    await open("할머니의 부탁을 듣는다");
    expect(await qrow(P.one, "할머니의 장부")).toMatchObject({ st: "quit" });
    expect((await texts("co")).slice(at).some((t) => t.includes("다시"))).toBe(false);
    // 하루마다(무작위 게시판에 뜬 것이 무엇이든 — 모두 거는 방식으로 바꿔 봐요)
    const lists = (await rules()).lists as { boards: { id: string; m: string }[] };
    await setRules({ lists: { ...lists, boards: lists.boards.map((b) => ({ ...b, m: "gm" })) } });
    await open("소문 게시판");
    await addBag(sql, "b-cd", P.one, await itemOf("사탕"), { n: 5, ord: 9 });
    expect(await act("take", "오늘의 단것")).toEqual(OK);
    expect(await act("done", "오늘의 단것")).toEqual(OK);
    await still(async () => expect(await act("take", "오늘의 단것")).toEqual(stop("quest_day")));
    expect((await board("labgossip")).quests.map((q) => q.n)).toEqual(["몸풀기"]);
    await sql`update app.w_quests set day_key = 'r:2000-01-01' where day_key is not null`;
    expect(await act("take", "오늘의 단것")).toEqual(OK);
    // 여러 번 되는 것은 포기해도 바로 다시
    expect([await act("quit", "오늘의 단것"), await act("take", "오늘의 단것")]).toEqual([OK, OK]);
    // 세계 일차 기준이면 일차가 바뀌어야
    await setRules({ refillBase: "day" });
    expect(await act("done", "오늘의 단것")).toEqual(OK);
    expect(await act("take", "오늘의 단것")).toEqual(stop("quest_day"));
    await setDay(2);
    expect(await act("take", "오늘의 단것")).toEqual(OK);
    // 한 번짜리를 끝낸 뒤
    await open("장터 게시판");
    await act("take", "쉼터 둘러보기");
    await putAt(R.open, await placeOf("rest"));
    await sql`update app.w_quests set prog = ${[`place:${await placeOf("rest")}`]} where quest_id = ${await questOf("쉼터 둘러보기")}`;
    await putAt(R.open, await placeOf("market"));
    expect(await act("done", "쉼터 둘러보기")).toEqual(OK);
    await still(async () => expect(await act("take", "쉼터 둘러보기")).toEqual(stop("quest_once")));
  },
  Y99: async () => {
    const no = async (why: string, name = "체력 단련", room?: string) => still(async () => expect(await edu(name, "co", P.one, room), why).toEqual(stop(why)));
    await no("mpc_gone");
    await open("떠돌이 의사");
    await no("edu_stage", "응급 처치 요령");
    await still(async () => expect(await call("co", "w_edu", R.open, await mpcOf("상인 할머니"), P.one, await trainOf("체력 단련"), key())).toMatchObject({ ok: false }));
    await open("상인 할머니");
    await still(async () => expect(await call("co", "w_edu", R.open, await mpcOf("상인 할머니"), P.one, await trainOf("체력 단련"), key())).toEqual(stop("edu_gone")));
    await setState(P.one, { money: 9 });
    await no("no_money");
    await setState(P.one, { money: 100 });
    await setTrain("체력 단련", { conds: [{ what: "coin", name: "", st: "", cmp: "ge", val: 9999 }] });
    await no("edu_cond");
    await setTrain("체력 단련", { conds: [] });
    // 물건(단골 · 붕대 없음) — 퀘스트가 잠근 붕대로도 못 내요
    await setFavor(P.one, await mpcOf("떠돌이 의사"), 20);
    await sql`delete from app.w_inventory where character_id = ${P.one}`;
    await no("edu_item", "응급 처치 요령");
    await act("take", "붕대 배달");
    await addBag(sql, "b-band", P.one, await itemOf("깨끗한 붕대"), { n: 2, ord: 9 });
    await no("edu_item", "응급 처치 요령");
    // 하루 횟수(두 번)
    const s0 = await statOf(P.one);
    expect((await edu("체력 단련")).ok).toBe(true);
    expect(await statOf(P.one)).not.toBe(s0);
    expect((await edu("체력 단련")).ok).toBe(true);
    await no("edu_day");
    expect((await doc()).edu.map((e) => [e.n, e.left, e.day])).toEqual([["체력 단련", 0, 2], ["응급 처치 요령", 1, 1], ["약초 감별", 3, 3]]);
    // 판정에 실패해도 값과 횟수는 써요
    _setRollForTests((min) => min);
    const [s1, m1] = [await statOf(P.one), await moneyOf(P.one)];
    await setTrain("약초 감별", { cv: 40 });
    expect((await edu("약초 감별")).ok).toBe(true);
    expect([await statOf(P.one), await moneyOf(P.one)]).toEqual([s1, m1 - 5]);
    expect((await doc()).edu.find((e) => e.n === "약초 감별")!.left).toBe(2);
    // 행동 횟수(훈련)
    await setRules({ acts: { ...((await rules()).acts as object), train: 3 } });
    await no("act_none", "약초 감별");
    // MPC가 "교육"을 껐으면(교육 줄은 남아 있어도)
    const cEdu = (on: boolean) => sql`update app.w_list_items set data = data || ${sql.json({ cEdu: on })} where kind = 'mpc' and name = '떠돌이 의사' and world_id = ${W.guest}`;
    await cEdu(false);
    await no("edu_gone", "약초 감별");
    await cEdu(true);
    // 성장을 끈 세계
    await setSys({ growth: false });
    await no("edu_off", "약초 감별");
    expect((await doc()).tabs).not.toContain("edu");
  },
  Y100: async () => {
    await open("떠돌이 의사");
    await act("take", "붕대 배달");
    await sql`delete from app.w_inventory where character_id = ${P.one}`;
    await addBag(sql, "b-band", P.one, await itemOf("깨끗한 붕대"), { n: 7, ord: 9 });
    await setState(P.one, { money: 777 });
    await edu("체력 단련");
    await act("done", "붕대 배달");
    await act("take", "붕대 배달");
    await act("quit", "붕대 배달");
    const me = await texts("co");
    expect(me.some((t) => t.includes("떠돌이 의사 호감도 +20"))).toBe(true);
    expect(me.some((t) => t.includes("포기"))).toBe(true);
    expect(me.some((t) => t.includes("남은"))).toBe(true);
    for (const who of peopleOf(line("Y100"))) {
      const page = await good<MsgPage>(who, "w_msgs", R.open, null);
      const cards = page.lines.filter((l) => l.kind === "quest");
      expect(cards).toHaveLength(3);
      // 줄 번호 · 시각에 우연히 "767"이 들어갈 수 있어서 빼고 글과 카드만 봐요
      expect(JSON.stringify(page.lines, (k, x: unknown) => (k === "id" || k === "at" || k === "ends" ? undefined : x))).not.toMatch(/호감도|포기|767|797|남은 횟수|훈련\)|"have"|"prog"/);
      expect(JSON.stringify(cards[1]!.flow)).toContain("30");
    }
  },
  Y101: async () => {
    const names = async () => (await good<EntryView>("co", "w_entries", R.open)).chips[P.one]!.map((c) => c.name);
    const [ask, back] = ["할머니의 부탁을 듣는다", "할머니께 장부 이야기를 한다"];
    expect([(await names()).includes(ask), (await names()).includes(back)]).toEqual([true, false]);
    expect(await press("co", await entryOf(back), P.one)).toEqual(NONE);
    await open(ask);
    expect([(await names()).includes(ask), (await names()).includes(back)]).toEqual([false, true]);
    expect((await press("co", await entryOf(back), P.one)).ok).toBe(true);
    await sql`update app.w_quests set st = 'done', n = 1, prog = '{}'`;
    expect([(await names()).includes(ask), (await names()).includes(back)]).toEqual([false, false]);
    await sql`delete from app.w_quests`;
    await setSys({ quest: false });
    expect([(await names()).includes(ask), (await names()).includes(back)]).toEqual([false, false]);
  },
  Y102: async () => {
    await open("장터 게시판");
    await act("take", "쉼터 둘러보기");
    await still(async () => expect(await answer("쉼터 둘러보기", true)).toEqual(stop("invite_gone")));
    // 두울에게는 받는 조건이 안 맞게 해 둬요(초대로는 받을 수 있어요)
    await setQuest("쉼터 둘러보기", { conds: [{ what: "item", name: "none", st: "", cmp: "ge", val: 1 }] });
    await invite("쉼터 둘러보기", [P.two]);
    await still(async () => {
      expect(await answer("쉼터 둘러보기", true, "co", P.two)).toEqual(FORBID);
      expect(await answer("쉼터 둘러보기", true, "co", P.one)).toEqual(stop("invite_gone"));
      expect(await call("member1", "w_quest_answer", R.open, null, await questOf("쉼터 둘러보기"), true, key())).toEqual(FORBID);
      expect((await answer("쉼터 둘러보기", true, "guest", P.two)).ok).toBe(false);
      expect((await call("co2", "w_quest_answer", R.open, P.two, await questOf("쉼터 둘러보기"), "yes", key())).ok).toBe(false);
    });
    // 숨기면 초대도 없는 것 · 다시 보이면 수락됨 · 두 번째 답은 거절
    const hide = async (on: boolean) => sql`update app.w_list_items set hidden = ${on} where id = ${await questOf("쉼터 둘러보기")}`;
    await hide(true);
    expect((await mine(P.two, "co2")).invs).toEqual([]);
    await still(async () => expect(await answer("쉼터 둘러보기", true)).toEqual(stop("invite_gone")));
    await hide(false);
    expect(await answer("쉼터 둘러보기", true)).toEqual(OK);
    await still(async () => expect(await answer("쉼터 둘러보기", false)).toEqual(stop("invite_gone")));
    // 초대가 와 있는 사이에 한 번짜리를 끝냈으면
    await sql`update app.w_quests set st = 'done', n = 1, prog = '{}', inv = ${sql.json({ from: P.one, n: "하나" })} where character_id = ${P.two}`;
    await still(async () => expect(await answer("쉼터 둘러보기", true)).toEqual(stop("quest_once")));
  },
  Y103: async () => {
    const band = await itemOf("깨끗한 붕대");
    await team(false);
    const none = async (why: string) => still(async () => {
      expect((await mine()).quests[0]!.goals[0], why).toMatchObject({ have: 1, need: 2 });
      expect(await act("done", "붕대 배달"), why).toEqual(stop("quest_short"));
    });
    // 같은 퀘스트를 따로 하는 사람의 붕대는 안 세요(초대만 보내고 아직 수락 안 한 것도)
    await none("따로");
    expect(await invite("붕대 배달", [P.two])).toEqual(OK);
    await none("수락 전");
    expect(await answer("붕대 배달", true)).toEqual(OK);
    // 이제 합쳐서 셈 — 서로 이름과 합친 진행도만(누가 몇 개인지는 없어요)
    const [a, b] = [(await mine()).quests[0]!, (await mine(P.two, "co2")).quests[0]!];
    expect([a.goals[0]!.have, a.mates, a.ready, b.goals[0]!.have, b.mates, b.ready]).toEqual([2, [{ id: P.two, n: "두울" }], true, 2, [{ id: P.one, n: "하나" }], true]);
    // 포기한 사람 · 사망한 사람은 빠져요(남은 사람은 그대로)
    expect(await act("quit", "붕대 배달", "co2", P.two)).toEqual(OK);
    await none("포기");
    await act("take", "붕대 배달", "co2", P.two);
    await none("다시 받음 = 따로");
    await invite("붕대 배달", [P.two]);
    await answer("붕대 배달", true);
    await sql`update app.w_characters set body = 'dead' where id = ${P.two}`;
    await none("사망");
    await sql`update app.w_characters set body = 'ok' where id = ${P.two}`;
    // 두울이 다른 방으로 가도 합쳐 세고 · 그 방에도 완료 카드
    await sql`delete from app.w_room_chars where room_id = ${R.open} and character_id = ${P.two}`;
    expect((await mine()).quests[0]).toMatchObject({ ready: true, mates: [{ id: P.two }] });
    expect((await mine(P.two, "co2", null)).quests[0]).toMatchObject({ ready: true, mates: [{ id: P.one }] });
    expect(await act("done", "붕대 배달")).toEqual(OK);
    expect([await countOf(P.one, band), await countOf(P.two, band), await moneyOf(P.one), await moneyOf(P.two)]).toEqual([0, 0, 80, 80]);
    expect([(await qrow(P.one, "붕대 배달"))!.st, (await qrow(P.two, "붕대 배달"))!.st]).toEqual(["done", "done"]);
    const card = (await good<MsgPage>("co2", "w_msgs", R.gm, null)).lines.filter((l) => l.kind === "quest").at(-1)!.flow;
    expect(card).toMatchObject({ st: "done", name: "붕대 배달", who: [{ n: "하나" }, { n: "두울" }] });
    // 호감도 줄은 저마다 자기 방에서 자기에게만
    expect([(await texts("co2", R.gm)).filter((t) => t.includes("호감도")).length, (await texts("co")).filter((t) => t.includes("호감도")).length]).toEqual([1, 1]);
  },
  R30: async () => {
    const [band, med, q] = [await itemOf("깨끗한 붕대"), await mpcOf("떠돌이 의사"), await questOf("붕대 배달")];
    await team(true);
    await sql`update app.w_inventory set n = 3 where item_id = ${band}`;
    // 하나는 이 방 · 두울은 다른 방(같은 장터 — 의사가 있는 곳)
    await sql`delete from app.w_room_chars where room_id = ${R.open} and character_id = ${P.two}`;
    await putAt(R.gm, await placeOf("market"));
    await open("떠돌이 의사", "co2", P.two, R.gm);
    const both = await Promise.all([act("done", "붕대 배달"), act("done", "붕대 배달", "co2", P.two, R.gm)]);
    expect(both.filter((r) => r.ok), JSON.stringify(both)).toHaveLength(1);
    expect(both.filter((r) => !r.ok)).toEqual([stop("quest_none")]);
    expect((await countOf(P.one, band)) + (await countOf(P.two, band))).toBe(4);
    expect([await moneyOf(P.one), await moneyOf(P.two), await favorOf(P.one, med), await favorOf(P.two, med)]).toEqual([80, 80, 20, 20]);
    expect((await sql`select n from app.w_quests where quest_id = ${q}`).map((r) => r.n)).toEqual([1, 1]);
  },
  R29: async () => {
    await open("떠돌이 의사");
    const [band, med, q] = [await itemOf("깨끗한 붕대"), await mpcOf("떠돌이 의사"), await questOf("붕대 배달")];
    await sql`delete from app.w_inventory where character_id = ${P.one}`;
    await addBag(sql, "b-band", P.one, band, { n: 9, ord: 9 });
    const now = async () => [await moneyOf(P.one), await countOf(P.one, band), await favorOf(P.one, med)];
    await act("take", "붕대 배달");
    // 두 기기에서 동시에(번호표가 다름)
    const two = await Promise.all([act("done", "붕대 배달"), act("done", "붕대 배달")]);
    expect(two.filter((r) => r.ok)).toHaveLength(1);
    expect(two.filter((r) => !r.ok)).toEqual([stop("quest_none")]);
    expect(await now()).toEqual([80, 7, 20]);
    // 같은 번호표로 두 번 = 한 번(답은 둘 다 된 것)
    await act("take", "붕대 배달");
    const k = key();
    const same = await Promise.all([call("co", "w_quest_done", R.open, P.one, q, k), call("co", "w_quest_done", R.open, P.one, q, k)]);
    expect(same.map((r) => r.ok)).toEqual([true, true]);
    expect(await now()).toEqual([110, 5, 40]);
  },
};

describe("정답지 — W6-②(교육 · 게시판 · 퀘스트)", () => {
  for (const l of SHEET.filter((x) => x.since === "W6-2")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("퀘스트 · 교육 연습실", () => {
  it("장소 가기 — 진짜 지도 이동으로 채워져요 · 판정 성공 — 몸을 푼다 · 완료 카드와 보상", async () => {
    await open("장터 게시판");
    await act("take", "쉼터 둘러보기");
    expect((await mine()).quests[0]).toMatchObject({ ready: false, here: true, from: { k: "board", n: "장터 게시판" }, rew: ["사탕 ×3"] });
    // 방이 쉼터로 — 지도에서 이웃한 곳에 두고 진짜로 옮겨 가요
    const rest = await placeOf("rest");
    const links = (await sql`select a, b from app.w_place_links where world_id = ${W.guest}`) as unknown as { a: string; b: string }[];
    const near = links.find((x) => x.a === rest || x.b === rest)!;
    const from = near.a === rest ? near.b : near.a;
    await putAt(R.open, from);
    expect(await call("co", "w_move", R.open, rest, from, key())).toMatchObject({ ok: true });
    expect((await qrow(P.one, "쉼터 둘러보기"))!.prog).toEqual([`place:${rest}`]);
    expect((await mine()).quests[0]).toMatchObject({ ready: true, here: false });
    await putAt(R.open, await placeOf("market"));
    expect(await act("done", "쉼터 둘러보기")).toEqual(OK);
    expect(await countOf(P.one, await itemOf("사탕"))).toBeGreaterThanOrEqual(3);
    const card = (await good<MsgPage>("co2", "w_msgs", R.open, null)).lines.filter((l) => l.kind === "quest").at(-1)!.flow;
    expect(card).toMatchObject({ t: "quest", st: "done", name: "쉼터 둘러보기", rew: ["사탕 ×3"], who: [{ n: "하나" }] });
    // 무작위 게시판에는 하나만 떠요 — 판정 성공은 성공한 판정만
    await open("소문 게시판");
    expect((await board("labgossip")).quests).toHaveLength(1);
    expect((await board("labgossip")).rand).toBe(1);
  });
  it("판정 성공으로 채우고 그 자리에서 완료 · 창 탭의 표시(퀘스트창)", async () => {
    const lists = (await rules()).lists as { boards: { id: string; m: string }[] };
    await setRules({ lists: { ...lists, boards: lists.boards.map((b) => ({ ...b, m: "gm" })) } });
    await open("소문 게시판");
    await act("take", "몸풀기");
    // 낮은 눈이면 실패하게 기준을 올려요
    await sql`update app.w_entries set data = jsonb_set(data, '{blocks,0,v,dc}', '15') where id = ${await entryOf("몸을 푼다")}`;
    _setRollForTests((min) => min);
    await press("co", await entryOf("몸을 푼다"), P.one);
    const roll = async () => {
      const [r] = await sql`select data -> 'wait' ->> 'block' as b from app.w_runs where room_id = ${R.open}`;
      if (r?.b) await good("co", "w_answer", R.open, r.b, { t: "roll" }, P.one, key());
    };
    await roll();
    const low = (await qrow(P.one, "몸풀기"))!.prog.length;
    _setRollForTests((_a, max) => max);
    await press("co", await entryOf("몸을 푼다"), P.one);
    await roll();
    expect([low, (await qrow(P.one, "몸풀기"))!.prog.length]).toEqual([0, 1]);
    expect(await act("done", "몸풀기")).toEqual(OK);
    expect(await moneyOf(P.one)).toBe(60);
    expect((await good<PlayView>("co", "w_play", W.guest)).panes.quest).toBeTruthy();
  });
  it("블록 퀘스트(할머니의 장부) — 받고 · 다른 방에서도 완료 · 보상 호감도", async () => {
    await open("할머니의 부탁을 듣는다");
    await open("낡은 장부를 줍는다");
    await putAt(R.open, await placeOf("yard"));
    expect(await act("done", "할머니의 장부")).toEqual(OK);
    expect([await countOf(P.one, await itemOf("낡은 장부")), await countOf(P.one, await itemOf("에너지 바")), await favorOf(P.one, await mpcOf("상인 할머니"))]).toEqual([0, 1, 5]);
  });
  it("같이 하는 퀘스트 — 장부를 한 명이 주우면 둘 다 완료(따로 받은 뒤 초대) · 완료 처리 블록도 같이", async () => {
    await open("할머니의 부탁을 듣는다");
    await open("할머니의 부탁을 듣는다", "co2", P.two);
    expect([await invite("할머니의 장부", [P.two]), await answer("할머니의 장부", true)]).toEqual([OK, OK]);
    // 이미 같이 하는 사람은 다시 못 불러요
    await still(async () => expect(await invite("할머니의 장부", [P.two])).toEqual(stop("invite_no")));
    await open("낡은 장부를 줍는다", "co2", P.two);
    expect((await mine()).quests[0]).toMatchObject({ ready: true, goals: [{ have: 1, need: 1 }] });
    const ledger = await itemOf("낡은 장부");
    await open("할머니께 장부 이야기를 한다");
    const bar = await itemOf("에너지 바");
    expect([await countOf(P.two, ledger), await countOf(P.one, bar), await countOf(P.two, bar)]).toEqual([0, 1, 1]);
    expect([(await qrow(P.one, "할머니의 장부"))!.st, (await qrow(P.two, "할머니의 장부"))!.st]).toEqual(["done", "done"]);
  });
  it("부른 쪽이 먼저 끝냈거나 포기했으면 수락해도 혼자 해요 · 0037 앞에 보낸 초대(표시 없음)도", async () => {
    await open("장터 게시판");
    await act("take", "쉼터 둘러보기");
    await invite("쉼터 둘러보기", [P.two]);
    await act("quit", "쉼터 둘러보기");
    expect(await answer("쉼터 둘러보기", true)).toEqual(OK);
    expect((await mine(P.two, "co2")).quests[0]!.mates).toEqual([]);
    // 포기한 사람 · 없는 팀에 수락한 사람 — 표시가 안 남아요
    expect((await sql`select team from app.w_quests`).map((r) => r.team)).toEqual(["", ""]);
    await act("quit", "쉼터 둘러보기", "co2", P.two);
    await act("take", "쉼터 둘러보기");
    await sql`update app.w_quests set inv = ${sql.json({ from: P.one, n: "하나" })} where character_id = ${P.two}`;
    expect(await answer("쉼터 둘러보기", true)).toEqual(OK);
    expect((await mine(P.two, "co2")).quests[0]!.mates).toEqual([]);
  });
  it("다른 방에 있는 같이 하는 사람도 잠그고 읽어요 — 그 사람이 막 물건을 버리면 완료가 안 돼요", async () => {
    await team(true);
    await sql`delete from app.w_room_chars where room_id = ${R.open} and character_id = ${P.two}`;
    let done: Promise<unknown> | null = null;
    await sql.begin(async (tx) => {
      await tx`select 1 from app.w_characters where id = ${P.two} for update`;
      done = act("done", "붕대 배달");
      await new Promise((r) => setTimeout(r, 500));
      await tx`delete from app.w_inventory where character_id = ${P.two}`;
    });
    expect(await done).toEqual(stop("quest_short"));
    expect([await moneyOf(P.one), await moneyOf(P.two), await countOf(P.one, await itemOf("깨끗한 붕대"))]).toEqual([50, 50, 1]);
  });
  it("약초 감별은 관찰을 올리고 관찰로 판정해요 — 첫 주스탯이 끝까지 올라도 안 막혀요", async () => {
    await open("떠돌이 의사");
    const [t] = await sql`select data from app.w_list_items where id = ${await trainOf("약초 감별")}`;
    const look = ((await rules()).stats as { id: string; n: string }[] | undefined)?.find((s) => s.n === "관찰")?.id ?? "s3";
    expect(t!.data).toMatchObject({ stat: look, cs: look });
    expect((await doc()).edu.map((e) => e.n)).toContain("약초 감별");
    _setRollForTests((_a, max) => max);
    const before = JSON.parse(await statOf(P.one)) as Record<string, number>;
    expect((await edu("약초 감별")).ok).toBe(true);
    const after = JSON.parse(await statOf(P.one)) as Record<string, number>;
    expect(after[look]).toBe((before[look] ?? 0) + 1);
  });
  it("캐릭터 없이 여는 창(GM 쪽은 보기만) · 방에 없는 캐릭터의 퀘스트창은 보기만", async () => {
    await open("떠돌이 의사");
    await act("take", "붕대 배달");
    await open("장터 게시판");
    const gm = await board("labnotice", "member1");
    expect([gm.can, gm.me, gm.quests.map((q) => q.n)]).toEqual([false, null, ["쉼터 둘러보기", "연구실 소문", "단골만 아는 일", "사탕 한 알의 답장"]]);
    const v = await mine(P.one, "co", null);
    expect([v.can, v.quests.map((q) => [q.n, q.here])]).toEqual([false, [["붕대 배달", false]]]);
  });
  it("세계에서 나가면 퀘스트가 지워져요 · 세계 · 퀘스트를 지우면 같이", async () => {
    await open("떠돌이 의사");
    await act("take", "붕대 배달");
    const count = async () => Number((await sql`select count(*)::int as n from app.w_quests`)[0]!.n);
    expect(await count()).toBe(1);
    await good("co", "w_leave", W.guest, key());
    expect(await count()).toBe(0);
    await sql`insert into app.w_quests (world_id, character_id, quest_id, st) values (${W.guest}, ${P.two}, ${await questOf("붕대 배달")}, 'got')`;
    await sql`delete from app.w_worlds where id = ${W.guest}`;
    expect(await count()).toBe(0);
  });
});
