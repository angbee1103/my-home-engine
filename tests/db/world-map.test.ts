import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { PIN_KIND_0 } from "@/lib/world/engine/places";
import type { PlacesView, WorldDetail } from "@/lib/world/types";
import { tempPic } from "../seed/charSeed";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { seedState } from "../seed/stateSeed";
import { PERSON_ID } from "../seed/people";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { asReader, connect } from "./helpers";
import { canSend, fakeLiveEnv } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W5-③-나 "지도 화면"(지도 그림 · 핀 · 자동 지도의 선 · 종류 기본 핀 — D11-W5-3 15장).
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2). 장소는 [장소 연습실 열기]로(핀 자리가 적혀 있어요).
 * 표식 낱말: CANARY-MP(지도 그림 파일 번호).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
let seq = 0;
const key = () => `t-map-${String(++seq).padStart(15, "0")}`;
const PIC = "CANARY-MP";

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
const placeOf = async (k: string) => (await sql`select id from app.w_places where world_id = ${W.guest} and data ->> 'lab_key' = ${k}`)[0]!.id as string;
/** 연습실 장소 번호를 이름(lab_key)으로 한꺼번에 */
const ids = async <K extends string>(...ks: K[]): Promise<Record<K, string>> => Object.fromEntries(await Promise.all(ks.map(async (k) => [k, await placeOf(k)] as const))) as Record<K, string>;
const putAt = (room: string, place: string) => sql`update app.w_rooms set place_id = ${place} where id = ${room}`;
const places = (who: Person, mode?: "char") => good<PlacesView>(who, "w_places", W.guest, R.open, null, ...(mode ? [mode] : []));
/** 세계 설정 › 지도 저장(내가 본 값 → 새 값) */
async function saveMap(who: Person, to: (m: NonNullable<WorldDetail["gm_side"]>["map"]) => Record<string, unknown>) {
  const g = (await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!;
  return call(who, "w_save", W.guest, { map: { from: g.map, to: to(g.map) } }, key());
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
  process.env.WORLD_LAB = "1";
  await good("member1", "w_lab", R.open, "places", null, key());
  await putAt(R.open, await placeOf("yard"));
});
afterAll(async () => {
  env.clear();
  delete process.env.WORLD_LAB;
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  Y82: async () => {
    // GM이 지도 그림을 올려 두면 볼 수 있는 사람(참여자)에게는 주소가 열려요(먼저 확인)
    await tempPic(sql, PIC, PERSON_ID.member1!);
    expect((await saveMap("member1", (m) => ({ ...m, pic: { file: PIC } }))).ok).toBe(true);
    expect((await places("co")).map?.pic).toEqual({ file: PIC });
    expect((await call("co", "file_url", { file: PIC })).ok).toBe(true);
    // 구경을 막은 세계 — 손님 · 승인 대기는 지도 문 · 그림 주소 · 파일 줄 모두 0
    await sql`update app.w_worlds set spec = 'no' where id = ${W.guest}`;
    for (const who of peopleOf(line("Y82"))) {
      const seen = JSON.stringify([await call(who, "w_places", W.guest, R.open), await call(who, "w_places", W.guest, R.open, ""), await call(who, "file_url", { file: PIC }), await call(who, "w_get", W.guest)]);
      expect(await call(who, "w_places", W.guest, R.open), who).toEqual({ ok: false, error: "notfound" });
      expect((await call(who, "file_url", { file: PIC })).ok, who).toBe(false);
      for (const no of line("Y82").leak!) expect(seen.includes(no), `${who} ${no}`).toBe(false);
      for (const c of ["#3fb8c8", "#3c8d5a", "#c0563f"]) expect(seen.includes(c), `${who} ${c}`).toBe(false);
      if (who !== "guest") {
        const got = await asReader(sql, PERSON_ID[who], (tx) => tx`select id from app.files where id = ${PIC}`);
        expect(got.kind === "rows" ? got.rows.length : 0, who).toBe(0);
      }
    }
    // 세계 설정의 그림 · 종류 기본 핀(gm_side)은 참여자에게도 0
    const co = await good<WorldDetail>("co", "w_get", W.guest);
    expect(co.gm_side ?? null).toBeNull();
  },
};

describe("정답지 — W5-③-나(지도 화면)", () => {
  for (const l of SHEET.filter((x) => x.since === "W5-4")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("지도 핀 · 선(w_places)", () => {
  it("참여자: 보이는 장소는 자리 · 색 · 모양 · 크기 / \"?\"는 자리만 / 핀 없는 곳 · 안 보이는 곳은 0 / 선은 보이는 핀끼리 · 한쪽만 · 해금 전 회색", async () => {
    const { yard, gate, bunker, secret, alley, hall, ruin, rest, rad } = await ids("yard", "gate", "bunker", "secret", "alley", "hall", "ruin", "rest", "rad");
    const v = await places("co");
    const by = new Map(v.list.map((p) => [p.id, p]));
    expect(v.map?.on).toBe(true);
    expect(v.map?.pic).toBeNull();
    expect(by.get(yard)?.pin).toEqual({ x: 48, y: 52, c: PIN_KIND_0.normal.c, s: "circle", z: 100 });
    expect(by.get(bunker)?.pin).toEqual({ x: 11, y: 20, c: PIN_KIND_0.camp.c, s: "square", z: 130 });
    expect(by.get(rest)?.pin).toMatchObject({ c: "#d0569a", s: "heart" });
    expect(by.get(rad)?.pin?.z).toBe(70);
    // 해금 전(비밀 연구실 · 폐건물) = 자리만 · 지역 꼬리표도 없음
    expect(by.get(secret)).toMatchObject({ name: null, pin: { x: 46, y: 14, c: null, s: null } });
    expect(by.get(ruin)).toMatchObject({ name: null, pin: { c: null, s: null } });
    expect(by.get(ruin)?.area).toBeUndefined();
    // 핀 없는 곳(뒷골목) · 핀 조건 전(안내소)은 목록에도 없어요
    expect(by.has(alley)).toBe(false);
    expect(by.has(hall)).toBe(false);
    const lines = v.map!.lines;
    expect(lines.find((l) => l.a === gate && l.b === bunker)).toEqual({ a: gate, b: bunker, one: true, unk: false });
    expect(lines.find((l) => (l.a === yard && l.b === secret) || (l.b === yard && l.a === secret))).toMatchObject({ one: false, unk: true });
    expect(lines.some((l) => [l.a, l.b].includes(hall) || [l.a, l.b].includes(alley))).toBe(false);
    for (const l of lines) expect(by.get(l.a)?.pin && by.get(l.b)?.pin, JSON.stringify(l)).toBeTruthy();
  });

  it("GM 모드: 해금 전 · 핀 조건 장소도 이름째 핀 · 선은 플레이어에게 안 보이는 곳이면 회색 / 캐릭터 모드면 참여자와 같아요", async () => {
    const { secret, alley, hall } = await ids("secret", "alley", "hall");
    const g = await places("member1");
    const by = new Map(g.list.map((p) => [p.id, p]));
    expect(by.get(secret)).toMatchObject({ name: "비밀 연구실", pin: { c: PIN_KIND_0.danger.c, s: "diamond" } });
    expect(by.get(hall)?.pin).toMatchObject({ x: 32, y: 84 });
    expect(by.get(alley)?.pin).toBeUndefined();
    expect(g.map!.lines.some((l) => (l.a === hall || l.b === hall) && l.unk)).toBe(true);
  });

  it("지역 안 지도 = 자동 지도(그림 없음) · 안쪽 장소끼리만 선", async () => {
    await sql`insert into app.w_flag_values (world_id, flag_id) select ${W.guest}, id from app.w_flag_defs where world_id = ${W.guest} and name = '폐건물 해금'`;
    const { ruin, f1, f2, b1 } = await ids("ruin", "f1", "f2", "b1");
    const out = await places("member1");
    expect(out.list.find((p) => p.id === ruin)).toMatchObject({ area: { inner: 3 }, pin: { x: 82, y: 16 } });
    const inside = await good<PlacesView>("member1", "w_places", W.guest, R.open, ruin);
    expect(inside.list.map((p) => p.id).sort()).toEqual([f1, f2, b1].sort());
    expect(inside.map?.pic).toBeNull();
    expect(inside.map!.lines.length).toBe(2);
    for (const l of inside.map!.lines) expect([f1, f2, b1]).toContain(l.a);
  });

  it("지도를 끈 세계 = map.on false · 선 없음", async () => {
    await sql`update app.w_world_private set rules = jsonb_set(rules, '{sys,map}', 'false') where world_id = ${W.guest}`;
    const v = await places("co");
    expect(v.map).toEqual({ on: false, pic: null, lines: [] });
  });
});

describe("세계 설정 › 지도 — 지도 그림 · 종류 기본 핀", () => {
  it("내가 올린 그림만 붙어요(w_design · map) · 바꾸면 옛 그림은 지워짐 · 빼면 자동 지도 · 지역 안은 늘 자동 지도", async () => {
    await tempPic(sql, "f-map-1", PERSON_ID.member1!);
    await tempPic(sql, "f-map-2", PERSON_ID.member1!);
    await tempPic(sql, "f-map-co", PERSON_ID.co!);
    expect(await saveMap("member1", (m) => ({ ...m, pic: { file: "f-map-co" } }))).toEqual({ ok: false, error: "invalid", fields: ["map"] });
    expect((await saveMap("member1", (m) => ({ ...m, pic: { file: "f-map-1" } }))).ok).toBe(true);
    expect((await sql`select state, world_id, w_ref from app.files where id = 'f-map-1'`)[0]).toEqual({ state: "w_design", world_id: W.guest, w_ref: "map" });
    expect((await places("co2")).map?.pic).toEqual({ file: "f-map-1" });
    // 그림이 있으면 선은 안 보내요
    expect((await places("co2")).map?.lines).toEqual([]);
    expect((await saveMap("member1", (m) => ({ ...m, pic: { file: "f-map-2" } }))).ok).toBe(true);
    expect((await sql`select id from app.files where id = 'f-map-1'`).length).toBe(0);
    // 파일이 사라졌으면(백업 · 다른 곳에서 지움) 자동 지도로
    await sql`delete from app.files where id = 'f-map-2'`;
    expect((await places("co")).map?.pic).toBeNull();
    expect((await saveMap("member1", (m) => ({ ...m, pic: null }))).ok).toBe(true);
    expect((await places("co")).map?.pic).toBeNull();
    // 다른 칸만 바꾸는 옛 화면(그림 · 핀 칸 없이)은 그림을 그대로 둬요
    await tempPic(sql, "f-map-3", PERSON_ID.member1!);
    expect((await saveMap("member1", (m) => ({ ...m, pic: { file: "f-map-3" } }))).ok).toBe(true);
    const g = (await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!;
    const old = { linkOnly: g.map.linkOnly, start: g.map.start, nearOnly: g.map.nearOnly };
    expect((await call("member1", "w_save", W.guest, { map: { from: g.map, to: { ...old, linkOnly: !old.linkOnly } } }, key())).ok).toBe(true);
    expect((await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!.map.pic).toEqual({ file: "f-map-3" });
  });

  it("종류 기본 핀을 바꾸면 따로 정하지 않은 장소의 핀이 그 색 · 모양으로 · 참여자 · 구경꾼은 저장 못 함", async () => {
    const { yard, rest } = await ids("yard", "rest");
    const pins = { ...PIN_KIND_0, normal: { c: "#112233", s: "cross" } };
    for (const who of ["co", "guest", "owner"] as const) expect((await saveMap(who, (m) => ({ ...m, pins }))).ok, who).toBe(false);
    expect((await saveMap("member2", (m) => ({ ...m, pins }))).ok).toBe(true);
    const by = new Map((await places("co")).list.map((p) => [p.id, p]));
    expect(by.get(yard)?.pin).toMatchObject({ c: "#112233", s: "cross" });
    expect(by.get(rest)?.pin).toMatchObject({ c: "#d0569a", s: "heart" });
    expect(P.one).toBeTruthy();
  });
});
