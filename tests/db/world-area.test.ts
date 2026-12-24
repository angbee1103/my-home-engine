import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { MsgPage, PlacesView } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { P, R, addRoom, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { addBag, seedState } from "../seed/stateSeed";
import { addChar } from "../seed/charSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { asReader, connect } from "./helpers";
import { canSend, fakeLiveEnv } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W5-②(지역 · 내보내기 · 연결된 곳만 지도에 · 해금 알림 줄 · 장소 열기) + 기능 테스트 세계의 장면 11.
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2) · 세엣(사망).
 * 장소는 [장소 연습실 열기]로 놓아요 — 폐건물(지역 · 해금 전 · 오염도 50 이하 · 방 전원 · 연결된 곳만 지도에) 안에 1층(처음 · 나갈 수 있음) · 2층 · 지하(나갈 수 있음) ·
 * 벙커 내부(내보내기 — 도장을 잃으면 검문소로).
 * 표식 낱말: CANARY-A1 · A2(해금 전 지역 안 장소 이름) · AMAP(지역 지도 그림) · NF(연결된 곳만에서 안 보일 곳) · UL(볼 수 없는 장소의 해금 알림).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const NONE = { ok: false, error: "notfound" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
let seq = 0;
const key = () => `t-area-${String(++seq).padStart(14, "0")}`;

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
const places = (who: Person, room: string, layer?: string | null) => good<PlacesView>(who, "w_places", W.guest, room, ...(layer === undefined ? [] : [layer]));
const placesRaw = (who: Person, room: string, layer?: string | null) => call(who, "w_places", W.guest, room, ...(layer === undefined ? [] : [layer]));
const texts = async (who: Person, room: string) => (await good<MsgPage>(who, "w_msgs", room, null)).lines.map((l) => l.text);
const press = (who: Person, entry: string, char: string | null, room: string = R.open) => call(who, "w_press", room, entry, char, 1, key());
const move = (who: Person, room: string, to: string, from: string | null) => call(who, "w_move", room, to, from, key());

const placeOf = async (k: string) => (await sql`select id from app.w_places where world_id = ${W.guest} and data ->> 'lab_key' = ${k}`)[0]!.id as string;
const entryOf = async (name: string) => (await sql`select id from app.w_entries where world_id = ${W.guest} and name = ${name}`)[0]!.id as string;
const flagOf = async (name: string) => (await sql`select id from app.w_flag_defs where world_id = ${W.guest} and name = ${name}`)[0]!.id as string;
const itemOf = async (name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = 'item' and name = ${name}`)[0]!.id as string;
const roomPlace = async (room: string) => ((await sql`select place_id from app.w_rooms where id = ${room}`)[0]?.place_id as string | null) ?? null;
const charsOf = async (room: string) => (await sql`select character_id from app.w_room_chars where room_id = ${room} order by character_id`).map((r) => r.character_id as string);
const atRoom = async (char: string) => ((await sql`select at_room from app.w_char_state where character_id = ${char}`)[0]?.at_room as string | null) ?? null;
const money = async (char: string) => Number((await sql`select money from app.w_char_state where character_id = ${char}`)[0]!.money);
const setState = (char: string, o: { pol?: number; money?: number; hp?: number }) =>
  sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${char}, ${W.guest}, ${o.hp ?? 100}, ${o.pol ?? 0}, 100, ${o.money ?? 0})
      on conflict (character_id) do update set pol = ${o.pol ?? 0}, money = ${o.money ?? 0}, hp = ${o.hp ?? 100}`;
const putAt = async (room: string, place: string) => sql`update app.w_rooms set place_id = ${place} where id = ${room}`;
const openRuin = async () => sql`insert into app.w_flag_values (world_id, flag_id) values (${W.guest}, ${await flagOf("폐건물 해금")}) on conflict do nothing`;
const stamp = async (char: string, n = 1) => addBag(sql, `b-stamp-${char}-${++seq}`, char, await itemOf("입김 확인 도장"), { n });

async function openLab(): Promise<void> {
  process.env.WORLD_LAB = "1";
  await good("member1", "w_lab", R.open, "places", null, key());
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
  await setState(P.two, { money: 0 });
  await setState(P.one, { money: 777 });
  env.set();
  delete process.env.WORLD_LAB;
  _setRollForTests(null);
  await openLab();
});
afterAll(async () => {
  env.clear();
  delete process.env.WORLD_LAB;
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

/** 벙커 방 둘(내보내기 장소) — 하나: 하나 + 누리 · 다른 하나: 하나 + 두울(참여자만) */
async function bunkerRooms(): Promise<{ a: string; b: string; bunker: string; gate: string }> {
  const [bunker, gate] = [await placeOf("bunker"), await placeOf("gate")];
  await addChar(sql, { id: "p-nuri", owner: PERSON_ID.co!, name: "누리", world: W.guest });
  await setState("p-nuri", {});
  await addRoom(sql, "r-bk-a", "벙커 방", { made_by: PERSON_ID.co!, chars: [P.one, "p-nuri"] });
  await addRoom(sql, "r-bk-b", "벙커 비밀 방", { made_by: PERSON_ID.co!, mode: "members", chars: [P.one, P.two] });
  await putAt("r-bk-a", bunker);
  await putAt("r-bk-b", bunker);
  await stamp(P.one);
  await stamp(P.two);
  return { a: "r-bk-a", b: "r-bk-b", bunker, gate };
}

const PROBES: Record<string, () => Promise<void>> = {
  P21: async () => {
    await sql`update app.w_places set name = 'CANARY-A1' where world_id = ${W.guest} and data ->> 'lab_key' = 'f1'`;
    await sql`update app.w_places set name = 'CANARY-A2' where world_id = ${W.guest} and data ->> 'lab_key' = 'f2'`;
    const ruin = await placeOf("ruin");
    for (const who of ["co", "co2", "guest", "owner"] as Person[])
      for (const layer of [undefined, "", ruin]) {
        const got = JSON.stringify(await placesRaw(who, R.open, layer));
        expect(got, `${who} ${layer}`).not.toContain("CANARY-A");
        expect(got).not.toContain("폐건물");
      }
    const v = await places("co", R.open, ruin);
    expect(v.layer, "해금 전 지역의 안은 달라고 해도 바깥 지도").toBeNull();
    const face = v.list.find((p) => p.id === ruin)!;
    expect([face.name, face.area]).toEqual([null, undefined]);
    // GM은 그대로 다 봐요(꼬리표로)
    expect(JSON.stringify(await places("member1", R.open, ruin))).toContain("CANARY-A1");
  },
  P22: async () => {
    await sql`update app.w_places set data = data || '{"area_map": "CANARY-AMAP"}' where world_id = ${W.guest} and data ->> 'lab_key' = 'ruin'`;
    const ruin = await placeOf("ruin");
    for (const phase of ["before", "after"]) {
      if (phase === "after") await openRuin();
      for (const who of ["co", "co2", "guest"] as Person[]) expect(JSON.stringify(await placesRaw(who, R.open, ruin)), `${phase} ${who}`).not.toContain("CANARY-AMAP");
    }
  },
  P23: async () => {
    await openRuin();
    await putAt(R.open, await placeOf("f2"));
    const before = await money(P.one);
    expect(await move("co", R.open, await placeOf("yard"), await placeOf("f2"))).toEqual(stop("area_exit"));
    expect(await roomPlace(R.open)).toBe(await placeOf("f2"));
    expect(await money(P.one)).toBe(before);
    const yard = await placeOf("yard");
    const face = (await places("co", R.open, "")).list.find((p) => p.id === yard)!;
    expect([face.go, face.exits]).toEqual(["area_exit", "1층 · 지하"]);
  },
  P24: async () => {
    await openRuin();
    const [yard, f2] = [await placeOf("yard"), await placeOf("f2")];
    // 연결된 곳만 지도에를 꺼서(그러면 안 뜬 곳 = 없는 답) 연결 줄만 봐요
    await sql`update app.w_places set data = data || '{"near_only": false}' where id = ${await placeOf("ruin")}`;
    await sql`insert into app.w_place_links (world_id, a, b, dir) values (${W.guest}, ${yard}, ${f2}, 'both')`;
    expect(await move("co", R.open, f2, yard)).toEqual(stop("area_inside"));
    expect((await places("co", R.open)).list.some((p) => p.id === f2)).toBe(false);
    await putAt(R.open, f2);
    expect(await move("co", R.open, yard, f2), "그 연결로 바로 나갈 수도 없어요").toEqual(stop("area_exit"));
  },
  P25: async () => {
    await openRuin();
    const [yard, ruin, f1, f2] = [await placeOf("yard"), await placeOf("ruin"), await placeOf("f1"), await placeOf("f2")];
    await setState(P.one, { pol: 80, money: 777 });
    expect(await move("co", R.open, ruin, yard)).toEqual(stop("place_locked"));
    expect((await places("co", R.open)).list.find((p) => p.id === ruin)!.lock).toBe("오염된 사람은 들어갈 수 없다.");
    await setState(P.one, { pol: 0, money: 777 });
    expect((await move("co", R.open, ruin, yard)).ok).toBe(true);
    expect(await roomPlace(R.open), "지역을 고르면 처음 장소로").toBe(f1);
    await setState(P.one, { pol: 80, money: 777 });
    expect((await move("co", R.open, f2, f1)).ok, "안에서는 지역 조건을 다시 안 봐요").toBe(true);
  },
  Y3: async () => {
    await openRuin();
    const [f1, f2] = [await placeOf("f1"), await placeOf("f2")];
    await addChar(sql, { id: "p-in", owner: PERSON_ID.co2!, name: "안", world: W.guest });
    await setState("p-in", {});
    await addRoom(sql, "r-in", "안쪽 방", { made_by: PERSON_ID.co!, chars: ["p-in"] });
    await putAt("r-in", f2);
    expect(await call("co", "w_room_chars", "r-in", { add: [P.one], remove: [] }, key())).toEqual(stop("area_inside"));
    expect(await charsOf("r-in")).toEqual(["p-in"]);
    await putAt("r-in", f1);
    await good("co", "w_room_chars", "r-in", { add: [P.one], remove: [] }, key());
    expect(await atRoom(P.one)).toBe("r-in");
  },
  Y6: async () => {
    const { a, b, bunker, gate } = await bunkerRooms();
    expect((await press("co", await entryOf("도장을 버린다"), P.one, a)).ok).toBe(true);
    expect(await charsOf(a), "벙커의 방 전부에서 빠져요").toEqual(["p-nuri"]);
    expect(await charsOf(b)).toEqual([P.two]);
    const now = await atRoom(P.one);
    expect([now, now && (await roomPlace(now))]).toEqual([expect.any(String), gate]);
    expect(await charsOf(now!)).toEqual([P.one]);
    expect(await texts("co", now!)).toContain("하나가 검문소에 왔어요.");
    expect(await texts("member1", a)).toContain("하나가 벙커 내부에서 내보내졌어요.");
    // 다시 못 들어감(도장이 없어서)
    expect(await call("co", "w_room_chars", a, { add: [P.one], remove: [] }, key())).toEqual(stop("place_locked"));
    expect(await roomPlace(a)).toBe(bunker);
    // 지역 조건이 안 맞게 된 캐릭터는 그대로 머묾(지역은 안 내보내요)
    await openRuin();
    await putAt(R.open, await placeOf("f2"));
    expect((await press("co", await entryOf("오염을 뒤집어쓴다"), P.one)).ok).toBe(true);
    expect((await charsOf(R.open)).includes(P.one)).toBe(true);
  },
  Y7: async () => {
    await openRuin();
    const [f1, f2, b1] = [await placeOf("f1"), await placeOf("f2"), await placeOf("b1")];
    await sql`update app.w_places set name = 'CANARY-NF' where id = ${b1}`;
    await putAt(R.open, f2);
    for (const who of ["co", "co2", "guest"] as Person[]) expect(JSON.stringify(await placesRaw(who, R.open)), who).not.toContain("CANARY-NF");
    expect((await places("co", R.open)).list.map((p) => p.id).sort()).toEqual([f1, f2].sort());
    expect(await move("co", R.open, b1, f2), "지도에 안 뜬 곳 = 없는 것과 같은 답").toEqual(NONE);
    // 바깥 지도도 세계 설정으로 — 실험 마당에서 이어진 곳만
    await sql`update app.w_world_private set rules = jsonb_set(rules, '{map,near_only}', 'true') where world_id = ${W.guest}`;
    await putAt(R.open, await placeOf("yard"));
    const outer = (await places("co", R.open)).list.map((p) => p.name);
    expect(outer).not.toContain("벙커 내부");
    expect(outer).toContain("검문소");
    // GM은 늘 전부(꼬리표)
    const gm = await places("member1", R.open);
    expect(gm.list.find((p) => p.name === "벙커 내부")!.far).toBe(true);
  },
  Y72: async () => {
    const ruin = await placeOf("ruin");
    await sql`update app.w_places set name = 'CANARY-UL', data = data || ${sql.json({ pin: { m: "cond", conds: [{ what: "flag", name: await flagOf("튜토리얼 끝"), st: "on", cmp: "eq", val: 0 }] } } as never)} where id = ${ruin}`;
    await sql`insert into app.w_flag_values (world_id, flag_id, character_id) values (${W.guest}, ${await flagOf("튜토리얼 끝")}, ${P.one})`;
    await addChar(sql, { id: "p-far", owner: PERSON_ID.co2!, name: "먼이", world: W.guest });
    await setState("p-far", {});
    await addRoom(sql, "r-far", "먼 방", { made_by: PERSON_ID.co2!, chars: ["p-far"] });
    await putAt("r-far", await placeOf("gate"));
    expect((await press("co", await entryOf("폐건물 열기"), P.one)).ok).toBe(true);
    expect(await texts("co", R.open)).toContain("새 장소가 지도에 나타났어요: CANARY-UL");
    expect(JSON.stringify(await texts("co2", "r-far")), "볼 수 없는 방에는 줄이 없어요").not.toContain("CANARY-UL");
  },
  Y73: async () => {
    const yard = await placeOf("yard");
    const fx = (pick: string) => ({ k: "place_open", pick, tg: "me", parts: [], min: null, max: null, unit: "n", dur: "now", cond: "none" });
    await sql`
      insert into app.w_entries (id, world_id, place_id, name, kind, ord, data)
      values ('e-open-yard', ${W.guest}, ${yard}, '열린 곳 열기', 'act', 900, ${sql.json({ blocks: [{ id: "x-1", t: "effect", v: { list: [fx(yard), fx("nope")], who: "presser" } }] } as never)})`;
    const flags = Number((await sql`select count(*)::int as n from app.w_flag_values where world_id = ${W.guest}`)[0]!.n);
    expect((await press("co", "e-open-yard", P.one)).ok).toBe(true);
    expect(Number((await sql`select count(*)::int as n from app.w_flag_values where world_id = ${W.guest}`)[0]!.n)).toBe(flags);
    expect((await texts("member1", R.open)).join(" ")).toContain("열 것이 없는 장소");
    expect((await texts("co", R.open)).join(" ")).not.toContain("열 것이 없는 장소");
    // 해금 플래그가 있는 곳은 범위대로(세계) — 그 순간 알림 줄
    expect((await press("co", await entryOf("폐건물 열기"), P.one)).ok).toBe(true);
    expect((await sql`select 1 from app.w_flag_values where flag_id = ${await flagOf("폐건물 해금")} and room_id is null and character_id is null`).length).toBe(1);
    expect(await texts("co", R.open)).toContain("새 장소가 지도에 나타났어요: 폐건물");
  },
  Y74: async () => {
    const f1 = await placeOf("f1");
    await addChar(sql, { id: "p-in", owner: PERSON_ID.co!, name: "안", world: W.guest });
    await setState("p-in", {});
    await addRoom(sql, "r-in", "안쪽 방", { made_by: PERSON_ID.co!, chars: ["p-in"] });
    await putAt("r-in", f1);
    expect(await call("co2", "w_msgs", "r-in", null)).toEqual(NONE);
    expect(await call("guest", "w_msgs", "r-in", null)).toEqual(NONE);
    const direct = await asReader(sql, PERSON_ID.co2!, (tx) => tx`select id from app.w_rooms where id = 'r-in'`);
    expect(direct.kind === "rows" ? direct.rows.length : 0, "직접 읽기(안쪽 장소는 늘 보임 · 열림이어도 지역을 따라감)").toBe(0);
    await openRuin();
    expect((await call("co2", "w_msgs", "r-in", null)).ok, "해금 뒤에는 보여요").toBe(true);
  },
  Y75: async () => {
    const [f2, b1, yard] = [await placeOf("f2"), await placeOf("b1"), await placeOf("yard")];
    await putAt(R.open, f2);
    for (const who of ["co", "co2", "guest", "owner"] as Person[]) expect((await move(who, R.open, yard, f2)).ok, who).toBe(false);
    expect((await move("member1", R.open, b1, f2)).ok, "해금 전 지역 안에서도 GM 비상구").toBe(true);
    expect((await move("member1", R.open, yard, b1)).ok).toBe(true);
    expect(await roomPlace(R.open)).toBe(yard);
    expect(Number((await sql`select count(*)::int as n from app.w_gm_log where what = 'room_move'`)[0]!.n)).toBe(2);
  },
  Y76: async () => {
    const { b } = await bunkerRooms();
    expect((await press("co", await entryOf("도장을 버린다"), P.one, b)).ok).toBe(true);
    expect(await call("co", "w_msgs", b, null), "참여자만 방에서 빠진 사람").toEqual(NONE);
    expect((await call("co2", "w_msgs", b, null)).ok).toBe(true);
    expect(await charsOf(b)).toEqual([P.two]);
  },
  R27: async () => {
    // 내보내기(하나 — 벙커 방 둘)와 같은 방들의 진입 누름 · 방 들어가기가 동시에 — 차례대로 · 결과가 한 가지
    for (let i = 0; i < 4; i++) {
      await restoreDb(sql, snap);
      browsers = new Map();
      await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
      await seedWorlds(sql);
      await seedPlay(sql);
      await seedState(sql);
      await setState(P.one, { money: 777 });
      await setState(P.two, { money: 0 });
      await openLab();
      const { a, b } = await bunkerRooms();
      const drop = await entryOf("도장을 버린다");
      const got = await Promise.all([
        press("co", drop, P.one, a),
        press("co2", drop, P.two, b),
        call("co", "w_room_chars", a, { add: [], remove: ["p-nuri"] }, key()),
      ]);
      // 빼기는 하나가 먼저 내보내졌으면 "그 방에 만든 사람의 캐릭터가 하나도 안 남음"(invalid)일 수 있어요 — 그것도 한 가지 결과
      for (const g of got) expect(["ok", "blocked", "invalid"], JSON.stringify(g)).toContain(g.ok ? "ok" : g.error);
      // 하나는 벙커의 어느 방에도 없거나(내보내짐 — 혼자 남은 방은 방째 검문소로) 그대로(누르지 못함) — 반쯤은 없어요
      const bunker = await placeOf("bunker");
      const inA = (await charsOf(a)).includes(P.one) && (await roomPlace(a)) === bunker;
      const inB = (await charsOf(b)).includes(P.one) && (await roomPlace(b)) === bunker;
      expect(inA, `${i}: 방 둘에서 같이 빠지거나 같이 남아요`).toBe(inB);
      if (got[0]!.ok) expect(inA).toBe(false);
      // 누구도 도장 없이 벙커에 남지 않아요
      for (const room of [a, b]) if ((await roomPlace(room)) === bunker) for (const c of await charsOf(room)) if (c !== "p-nuri") expect(Number((await sql`select coalesce(sum(n), 0)::int as n from app.w_inventory where character_id = ${c}`)[0]!.n), `${i}: ${c}`).toBeGreaterThan(0);
    }
  },
};

describe("정답지 — W5-②(지역 · 내보내기 · 연결된 곳만 · 해금 알림 줄 · 장소 열기)", () => {
  for (const l of SHEET.filter((x) => x.since === "W5-2")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("기능 테스트 세계", () => {
  it("장면 11: 연결된 곳만 지도에 — 층을 옮기면 다른 층 핀이 사라짐 · 연결된 곳만을 끈 지역은 다 보임", async () => {
    await openRuin();
    const [yard, ruin, f1, f2, b1] = [await placeOf("yard"), await placeOf("ruin"), await placeOf("f1"), await placeOf("f2"), await placeOf("b1")];
    // 실험 마당 → [이동: 폐건물] = 1층
    expect((await move("co", R.open, ruin, yard)).ok).toBe(true);
    let v = await places("co", R.open);
    expect([v.layer, v.areaName, v.nearOnly]).toEqual([ruin, "폐건물", true]);
    expect(v.list.map((p) => p.id).sort()).toEqual([f1, f2, b1].sort());
    expect(await texts("co", R.open)).toContain("깨진 유리문 너머로 로비가 보인다.");
    // 2층으로 — 지하는 1층하고만 이어져서 사라짐
    expect((await move("co", R.open, f2, f1)).ok).toBe(true);
    v = await places("co", R.open);
    expect(v.list.map((p) => p.id).sort()).toEqual([f1, f2].sort());
    expect(v.list.find((p) => p.id === f1)!.exit).toBe(true);
    // 바깥 지도는 보기만(폐건물이 지금 장소)
    const out = await places("co", R.open, "");
    expect(out.list.find((p) => p.id === ruin)!.here).toBe(true);
    // 연결된 곳만을 끈 지역 = 다 보임
    await sql`update app.w_places set data = data || '{"near_only": false}' where id = ${ruin}`;
    expect((await places("co", R.open)).list.map((p) => p.id).sort()).toEqual([f1, f2, b1].sort());
    // 지하 비상구로 숨어든다([이동: 지하] — 겹 건너뛰기 · 조건을 안 봐요)
    await putAt(R.open, yard);
    expect((await press("co", await entryOf("지하 비상구로 숨어든다"), P.one)).ok).toBe(true);
    expect(await roomPlace(R.open)).toBe(b1);
  });
});

describe("내보내진 사람을 기다리지 않아요(고침 2026-12-24)", () => {
  it("다른 방에서 도장을 잃어 내보내지면, 그 사람의 굴림만 남아 있던 방은 바로 결과가 나와요", async () => {
    const { a, b } = await bunkerRooms();
    const blocks = [{ id: "k1", t: "roll", v: { kind: "search", stat: "", dc: 0, who: "each", rule: "any" }, br: [{ k: "ok", ch: [{ id: "k2", t: "text", v: { body: [{ t: "CANARY-KICK" }] } }] }] }];
    await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values ('e-kick', ${W.guest}, null, '같이 민다', 'act', 99, ${sql.json({ blocks } as never)})`;
    expect((await press("co2", "e-kick", P.two, b)).ok).toBe(true);
    await good("co2", "w_answer", b, "k1", { t: "roll" }, P.two, key());
    expect((await sql`select 1 from app.w_runs where room_id = ${b}`).length).toBe(1);
    expect((await press("co", await entryOf("도장을 버린다"), P.one, a)).ok).toBe(true);
    expect(await charsOf(b)).toEqual([P.two]);
    expect((await sql`select 1 from app.w_runs where room_id = ${b}`).length).toBe(0);
    expect((await texts("co2", b)).at(-1)).toBe("CANARY-KICK");
  });
});
