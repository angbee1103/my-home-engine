import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { Raw } from "@/lib/world/lists/spec";
import { newPlace, placeBaseCtx, placeCtx } from "@/lib/world/placeEdit/check";
import type { PlaceBase, PlaceOpen, PlacePut, PlaceSave, PlaceSaved, PlaceUses } from "@/lib/world/placeEdit/form";
import type { PlacesView, PlayView } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { tempPic } from "../seed/charSeed";
import { PERSON_ID } from "../seed/people";
import { P, R, addRoom, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { asReader, connect } from "./helpers";
import { canSend, fakeLiveEnv } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W9-③ 장소 · 지도 편집(D11-W9-3). 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2 · 손님도 구경) + 장소 연습실 · 참여자: 하나(co) · 두울(co2).
 * 방 R.open은 실험 마당에 있어요. 표식 낱말: CANARY-PE(장소의 지문 · 막혔을 때 문구) · CANARY-DR(덜 채운 장소의 이름).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
let seq = 0;
const key = () => `t-pedit-${String(++seq).padStart(14, "0")}`;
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
const NONE = { ok: false, error: "notfound" };
const line = (n: string) => SHEET.find((l) => l.id === n)!;
const peopleOf = (n: string): Person[] => (Array.isArray(line(n).who) ? (line(n).who as Person[]) : [line(n).who as Person]);
const id = (who: Person) => PERSON_ID[who]!;

const base = (who: Person = "member1", w: string = W.guest) => good<PlaceBase>(who, "w_place_base", w);
const save = (who: Person, s: Partial<PlaceSave>, w: string = W.guest, k = key()) => call(who, "w_place_save", w, { items: [], ...s }, k);
const must = async (s: Partial<PlaceSave>, who: Person = "member1"): Promise<Record<string, string>> => {
  const r = await save(who, s);
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, data: { saved: true } });
  return (r.data as { ids: Record<string, string> }).ids;
};
const problems = (r: { ok: boolean; data?: unknown }) => (r.data as Extract<PlaceSaved, { saved: false }> | undefined)?.problems ?? [];
const placeOf = async (k: string) => (await sql`select id from app.w_places where world_id = ${W.guest} and data ->> 'lab_key' = ${k}`)[0]!.id as string;
const open = async (pid: string, who: Person = "member1"): Promise<PlaceOpen> => (await base(who)).places.find((p) => p.id === pid)!;
const lab = async (k: string) => open(await placeOf(k));
let n = 0;
/** 화면이 새 장소를 만드는 것처럼 — 처음 값 + 고친 칸 */
async function fresh(name: string, d: Raw = {}, o: Partial<PlacePut> = {}): Promise<PlacePut> {
  const b = await base();
  const pid = `tmp-p${String(++n).padStart(5, "0")}`;
  const isArea = o.isArea === true;
  return { id: pid, isArea, rev: 0, n: name, draft: false, d: { ...newPlace(isArea, placeCtx(placeBaseCtx(b.base, b.places), { id: pid, isArea })), ...(isArea ? {} : { text: "바람 소리." }), ...d }, ...o };
}
const to = (p: string, d: "both" | "one" = "both") => ({ links: [{ p, d }] });
const all = async () => JSON.stringify([await sql`select id, name, kind, data, rev, is_area, area_id from app.w_places order by id`, await sql`select a, b, dir from app.w_place_links order by 1, 2`, await sql`select rules -> 'map' as m from app.w_world_private where world_id = ${W.guest}`, await sql`select id, state, w_ref from app.files order by id`, await sql`select id, name from app.w_flag_defs order by id`]);
const move = (who: Person, room: string, at: string, from: string | null) => call(who, "w_move", room, at, from, key());
const places = (who: Person, room: string | null, layer?: string) => good<PlacesView>(who, "w_places", W.guest, room, ...(layer === undefined ? [] : [layer]));
const url = async (who: Person, f: string) => (await call(who, "file_url", { file: f })).ok;
const putAt = (room: string, place: string) => sql`update app.w_rooms set place_id = ${place} where id = ${room}`;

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
});
afterAll(async () => {
  env.clear();
  delete process.env.WORLD_LAB;
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  Y200: async () => {
    const [yard, iso] = [await placeOf("yard"), await lab("iso")];
    await must({ items: [{ ...iso, d: { ...iso.d, text: "CANARY-PE 하얀 방", conds: [{ what: "coin", name: "", st: "on", cmp: "ge", val: 5 }], lock: "CANARY-PE 잠김" } }, await fresh("CANARY-DR 터널", to(yard), { draft: true })] });
    const was = await all();
    const it1 = await open(iso.id);
    for (const who of peopleOf("Y200")) {
      for (const r of [await call(who, "w_place_base", W.guest), await call(who, "w_place_uses", W.guest, yard), await save(who, { items: [{ ...it1, n: "바꾼 이름" }] })]) {
        expect(r.ok, who).toBe(false);
        for (const w of line("Y200").leak!) expect(JSON.stringify(r), who).not.toContain(w);
      }
    }
    // 내가 GM인 다른 세계의 문으로 — 없는 장소
    const mine = (await good<{ id: string }>("member1", "w_create", { board: W.board, name: "빈 세계 하나" }, key())).id;
    expect((await base("member1", mine)).places).toEqual([]);
    expect(await good("member1", "w_place_uses", mine, yard)).toEqual({ refs: [], rooms: 0, built: 0, run: 0 });
    expect((await save("member1", { items: [{ ...it1, n: "훔친 이름" }] }, mine)).data).toMatchObject({ saved: false, clash: [{ id: iso.id, now: null }] });
    expect(await all()).toBe(was);
    // 공동 GM은 됨
    expect((await base("member2")).places.length).toBe((await base()).places.length);
  },
  "Y200-uses": async () => {
    const yard = await placeOf("yard");
    for (const who of peopleOf("Y200-uses")) {
      const r = await call(who, "w_place_uses", W.guest, yard);
      expect([r.ok, JSON.stringify(r).includes("refs")], who).toEqual([false, false]);
    }
    expect((await good<PlaceUses>("member2", "w_place_uses", W.guest, yard)).refs.length).toBeGreaterThan(0);
  },
  "Y200-draft": async () => {
    const yard = await placeOf("yard");
    const ids = await must({ items: [await fresh("CANARY-DR 터널", to(yard), { id: "tmp-draft1", draft: true })] });
    const dr = ids["tmp-draft1"]!;
    for (const who of peopleOf("Y200-draft")) {
      for (const args of [[W.guest, R.open], [W.guest, null], [W.guest, R.open, ""]]) expect(JSON.stringify(await call(who, "w_places", ...args)), who).not.toContain("CANARY-DR");
      expect((await move(who, R.open, dr, yard)).ok, who).toBe(false);
    }
    expect(await move("co", R.open, dr, yard)).toEqual(NONE);
    // GM 비상구에도 안 나오고, 못 옮겨요
    expect(JSON.stringify(await places("member1", R.open))).not.toContain("CANARY-DR");
    expect(await move("member1", R.open, dr, yard)).toEqual(NONE);
    expect((await call("co", "w_room_make", W.guest, { name: "몰래", mode: "all", hidden: false, chars: [P.one], place: dr }, key())).ok).toBe(false);
    for (const door of ["w_play", "w_list_base"]) expect(JSON.stringify(await call("co", door, W.guest)), door).not.toContain("CANARY-DR");
    // 덜 채운 지역의 안쪽 장소도 — 바깥 지도로 나오지 않아요
    const deep = await must({ items: [await fresh("CANARY-DR 동굴", { area_start: "tmp-deep2" }, { id: "tmp-deep1", isArea: true, draft: true }), await fresh("CANARY-DR 동굴 입구", { area: "tmp-deep1" }, { id: "tmp-deep2" })] });
    for (const who of ["co", "member1"] as const) expect(JSON.stringify(await places(who, R.open)), who).not.toContain("CANARY-DR");
    expect(await move("member1", R.open, deep["tmp-deep2"]!, yard)).toEqual(NONE);
    // 방이 든 지역 · 방이 있는 장소를 옮겨 넣은 지역은 덜 채움으로 못 돌려요
    const y = await open(yard);
    expect(problems(await save("member1", { items: [{ ...y, d: { ...y.d, area: deep["tmp-deep1"]!, links: [] } }] })).some((p) => p.why.includes("대화방"))).toBe(true);
    const inside = (await base()).places.find((p) => p.d.area && !p.n.startsWith("CANARY"))!;
    const area = await open(inside.d.area as string);
    await putAt(R.open, inside.id);
    expect(problems(await save("member1", { items: [{ ...area, draft: true }] })).map((p) => p.id)).toEqual([area.id]);
    await putAt(R.open, yard);
    // 다 채우면 보여요
    await must({ items: [{ ...(await open(dr)), draft: false }] });
    expect(JSON.stringify(await places("co", R.open))).toContain("CANARY-DR");
  },
  Y201: async () => {
    const [iso, yard, floor1] = [await lab("iso"), await placeOf("yard"), (await base()).places.find((p) => p.d.area)!];
    await sql`insert into app.w_places (id, world_id, name, kind, ord, data) values ('pl-far', ${W.closed}, '먼 곳', 'normal', 1, '{}')`;
    await sql`insert into app.w_flag_defs (id, world_id, name, scope, ord) values ('fl-far', ${W.closed}, '먼 플래그', 'world', 1)`;
    await tempPic(sql, "f-pl-other", id("co"));
    await tempPic(sql, "f-pl-video", id("member1"), "video/mp4");
    const was = await all();
    const pin = iso.d.pin as Raw;
    const bad = async (x: object, why: string) => {
      const r = await save("member1", { items: [{ ...iso, ...x }] });
      expect(r.ok && (r.data as PlaceSaved).saved, `${why} ${JSON.stringify(r)}`).toBe(false);
    };
    const d = (o: Raw) => ({ d: { ...iso.d, ...o } });
    for (const [why, o] of Object.entries({
      "핀 자리": { pin: { ...pin, x: 200 } }, "핀 크기": { pin: { ...pin, z: 5 } }, 색: { pin: { ...pin, c: "red;}" } }, 종류: { kind: "섬" }, 때: { when: "가끔" }, 지문: { text: "가".repeat(301) }, "빈 지문": { text: "" },
      "다른 세계의 장소": to("pl-far"), "다른 겹": to(floor1.id), 자기: to(iso.id), "두 번": { links: [{ p: yard, d: "both" }, { p: yard, d: "one" }] }, "없는 지역": { area: yard }, "다른 세계의 플래그": { unlock: "flag", unlock_flag: "fl-far" },
      비용: { cost: { on: true, rows: [{ k: "coin", x: "", n: 100 }] } }, "없는 아이템": { cost: { on: true, rows: [{ k: "item", x: "i-none", n: 1 }] } }, 효과: { eff: { on: true, list: [{ k: "없는효과" }] } }, 조건: { conds: [{ what: "flag", name: "fl-far", st: "on", cmp: "eq", val: 0 }] },
      "남의 그림": { bg: "f-pl-other" }, 영상: { bg: "f-pl-video" }, "없는 그림": { pic: "f-nope" },
    })) await bad(d(o), why);
    await bad({ n: "실험 마당" }, "같은 이름");
    await bad({ n: " " }, "빈 이름");
    await bad({ isArea: true }, "장소를 지역으로");
    // 방이 있는 장소는 덜 채움으로 못 돌려요 · 처음 장소에 지역 · 안쪽 장소 · 없는 번호
    expect(problems(await save("member1", { items: [{ ...(await open(yard)), draft: true }] })).length).toBe(1);
    const m = (await base()).map;
    for (const start of [floor1.id, floor1.d.area as string, "pl-far"]) expect(problems(await save("member1", { map: { from: m, to: { ...m, start } } })), start).toMatchObject([{ id: "", k: "start" }]);
    expect(await save("member1", { map: { from: m, to: { ...m, pic: { file: "f-pl-other" } } } })).toMatchObject({ ok: false });
    // 하나라도 틀리면 옳은 것도 안 들어가요 · 못 읽는 모양 · 플래그 이름 겹침
    expect((await save("member1", { items: [{ ...(await lab("gate")), n: "새 검문소" }, { ...iso, n: "" }] })).data).toMatchObject({ saved: false });
    for (const items of [[{ ...iso, id: "tmp-aaaa1" }], [{ ...iso, rev: 0 }], [iso, iso], [{ ...iso, rev: -1 }], "x"]) expect((await save("member1", { items: items as never })).ok).toBe(false);
    const flag = (await base()).base.flags[0]!.n;
    expect(problems(await save("member1", { flags: [{ id: "tmp-flag1", n: flag }] })).length).toBe(1);
    expect(await all()).toBe(was);
  },
  Y202: async () => {
    const [yard, gate, iso] = [await placeOf("yard"), await placeOf("gate"), await placeOf("iso")];
    const area = (await base()).places.find((p) => p.isArea)!;
    const m = (await base()).map;
    await must({ map: { from: m, to: { ...m, start: gate } } });
    const was = await all();
    for (const who of peopleOf("Y202"))
      for (const x of [yard, gate, iso, area.id]) expect(await save(who, { items: [{ ...(await open(x, who)), del: true }] }), x).toMatchObject({ ok: false, fields: [`used:${x}`] });
    expect(await all()).toBe(was);
    const u = await good<PlaceUses>("member1", "w_place_uses", W.guest, yard);
    expect(u.rooms).toBeGreaterThan(0);
    // 목록이 쓰는 장소
    const ids = await must({ items: [await fresh("부두", to(yard), { id: "tmp-dock1" }), await fresh("부두 끝", to("tmp-dock1"), { id: "tmp-dock2" })] });
    const [d1, d2] = [ids["tmp-dock1"]!, ids["tmp-dock2"]!];
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, ord, data) values ('m-dock', ${W.guest}, 'mpc', '뱃사공', '뱃사공', 99, ${sql.json({ place: d2 })})`;
    expect(await good("member1", "w_place_uses", W.guest, d2)).toMatchObject({ refs: [{ at: "list", kind: "mpc", id: "m-dock", n: "뱃사공" }] });
    expect((await save("member1", { items: [{ ...(await open(d2)), del: true }] })).ok).toBe(false);
    await sql`delete from app.w_list_items where id = 'm-dock'`;
    // 이어 온 쪽을 같이 지우거나 고치면 됨
    expect((await save("member1", { items: [{ ...(await open(d1)), del: true }] })).ok).toBe(false);
    await must({ items: [{ ...(await open(d1)), del: true }, { ...(await open(d2)), d: { ...(await open(d2)).d, links: [{ p: yard, d: "both" }] } }] });
    await must({ items: [{ ...(await open(d2)), del: true }] });
    expect((await base()).places.some((p) => p.n.startsWith("부두"))).toBe(false);
  },
  Y203: async () => {
    const pics = ["f-bg-day", "f-bg-night", "f-bg-all", "f-bg-iso", "f-area-map"];
    for (const f of pics) await tempPic(sql, f, id("member1"));
    const [yard, iso] = [await lab("yard"), await lab("iso")];
    const inside = (await base()).places.find((p) => p.d.area)!;
    const area = await open(inside.d.area as string);
    await must({ items: [
      { ...yard, d: { ...yard.d, bg: "f-bg-all", bg_at: { pc: { x: 20, y: 30, zoom: 150 } }, bg_tz: { 0: "f-bg-day", 1: "f-bg-night" } } }, { ...iso, d: { ...iso.d, bg: "f-bg-iso" } }, { ...area, d: { ...area.d, area_map: "f-area-map" } },
    ] });
    const see = async (who: Person) => (await Promise.all(pics.map(async (f) => ((await url(who, f)) ? f : "")))).filter(Boolean);
    // 마당의 방을 읽는 사람 — 기본 그림과 지금 시간대(낮) 그림만
    for (const who of peopleOf("Y203")) expect(await see(who), who).toEqual(["f-bg-day", "f-bg-all"]);
    expect(await see("member1")).toEqual(pics);
    const got = await asReader(sql, id("co"), (tx) => tx`select id from app.files where state = 'w_mat' and id = any(${pics}) order by id`);
    expect(got.kind === "rows" ? got.rows.map((r) => r.id) : got).toEqual(["f-bg-all", "f-bg-day"]);
    const back = async (who: Person) => (await good<PlayView>(who, "w_play", W.guest)).rooms.find((r) => r.id === R.open)?.place?.back;
    expect(await back("co")).toEqual({ file: "f-bg-day" });
    // 밤이 되면 밤 그림 · 시간대 그림을 빼면 기본 그림(맞춘 자리까지)
    await sql`update app.w_rooms set tz = 1 where id = ${R.open}`;
    expect(await back("co")).toEqual({ file: "f-bg-night" });
    expect(await see("co")).toEqual(["f-bg-night", "f-bg-all"]);
    const y2 = await open(yard.id);
    await must({ items: [{ ...y2, d: { ...y2.d, bg_tz: {} } }] });
    expect(await back("co")).toMatchObject({ file: "f-bg-all", pc: { x: 20, y: 30, zoom: 150 } });
    expect((await sql`select 1 from app.files where id in ('f-bg-day', 'f-bg-night')`).length, "안 쓰는 그림은 지워져요").toBe(0);
    // 방을 못 읽는 사람 · 방이 떠난 뒤
    await sql`update app.w_worlds set spec = 'no' where id = ${W.guest}`;
    expect(await see("guest")).toEqual([]);
    await putAt(R.open, inside.id);
    await sql`update app.w_rooms set place_id = null where world_id = ${W.guest} and id <> ${R.open}`;
    expect(await see("co")).toEqual(["f-area-map"]);
  },
  "R16-place": async () => {
    const [a, b] = [await lab("iso"), await lab("gate")];
    await must({ items: [{ ...a, n: "먼저 바꾼 방" }] }, "member2");
    const r = await save("member1", { items: [{ ...a, n: "나중에 바꾼 방" }, { ...b, n: "바꾼 문" }] });
    expect(r.data).toMatchObject({ saved: false, clash: [{ id: a.id, now: { n: "먼저 바꾼 방" } }] });
    expect((await open(b.id)).n).toBe(b.n);
    await must({ items: [{ ...b, n: "바꾼 문" }] });
    // 지도 · 공통 — 다른 GM이 바꾼 뒤면 지금 것을 돌려줘요
    const m = (await base()).map;
    await must({ map: { from: m, to: { ...m, start: b.id } } }, "member2");
    expect((await save("member1", { map: { from: m, to: { ...m, nearOnly: true } } })).data).toMatchObject({ saved: false, map: { start: b.id } });
    // 같은 때에 — 하나만
    const now = await open(b.id);
    const got = await Promise.all([save("member1", { items: [{ ...now, n: "문 하나" }] }), save("member2", { items: [{ ...now, n: "문 둘" }] })]);
    expect(got.map((x) => (x.data as PlaceSaved).saved).sort()).toEqual([false, true]);
    // 같은 번호표로 두 번 = 한 번
    const k = key();
    const two = await Promise.all([1, 2].map(async () => save("member1", { items: [await fresh("두 번 누른 곳", {}, { id: "tmp-twice1", draft: true })] }, W.guest, k)));
    expect(two[0]!.data).toEqual(two[1]!.data);
    expect((await base()).places.filter((p) => p.n === "두 번 누른 곳").length).toBe(1);
  },
  R60: async () => {
    const yard = await placeOf("yard");
    const won = new Set<string>();
    for (let i = 0; i < 8; i++) {
      const tmp = `tmp-race${i}`;
      const pid = (await must({ items: [await fresh(`겹친 곳 ${i}`, { ...to(yard, "one"), pin: { m: "always", conds: [], x: 50, y: 50, c: null, s: "", z: 100 } }, { id: tmp })] }))[tmp]!;
      const y = await open(yard);
      await must({ items: [{ ...y, d: { ...y.d, links: [...(y.d.links as object[]), { p: pid, d: "one" }] } }] });
      const y2 = await open(yard);
      const cut = { ...y2, d: { ...y2.d, links: (y2.d.links as { p: string }[]).filter((l) => l.p !== pid) } };
      const gone = { ...(await open(pid)), del: true as const };
      const go = () => move("co", R.open, pid, yard);
      const rm = () => save("member1", { items: [cut, gone] });
      const [a, b] = i % 2 ? await Promise.all([go(), rm()]) : (await Promise.all([rm(), go()])).reverse();
      expect([a!.ok, b!.ok].filter(Boolean).length, JSON.stringify([a, b])).toBe(1);
      won.add(a!.ok ? "go" : "rm");
      expect((await sql`select 1 from app.w_rooms r left join app.w_places p on p.id = r.place_id where r.place_id is not null and p.id is null`).length).toBe(0);
      await putAt(R.open, yard);
      // 옮겨 가기가 이겨서 남은 장소는 걷어요 — 쌓이면 마당의 연결 수 끝에 걸려 준비 저장이 거절돼요(확인 2027-01-03)
      await sql`delete from app.w_place_links where a = ${pid} or b = ${pid}`;
      await sql`delete from app.w_places where id = ${pid}`;
    }
    expect(won.size).toBeGreaterThan(0);
  },
};
describe("정답지 — 장소 · 지도 편집(W9-③)", () => {
  for (const [x, probe] of Object.entries(PROBES)) it(`${x} — ${line(x)?.say}`, probe);
  it("정답지의 이번 줄을 모두 해 봐요", () => expect(SHEET.filter((l) => l.since === "W9-3b").map((l) => l.id).sort()).toEqual(Object.keys(PROBES).sort()));
});

describe("장소 · 지도 편집의 문", () => {
  it("연습 장소를 그대로 다시 저장해도 달라지는 것이 없어요(모든 칸 · 연결 · 연습실 열쇠)", async () => {
    const b = await base();
    const strip = async () => JSON.stringify([await sql`select id, name, kind, data, is_area, area_id from app.w_places where world_id = ${W.guest} order by id`, await sql`select a, b, dir from app.w_place_links where world_id = ${W.guest} order by 1, 2`]);
    const was = await strip();
    await must({ items: b.places });
    expect((await base()).places.map((p) => ({ ...p, rev: p.rev - 1 }))).toEqual(b.places);
    expect(await strip()).toBe(was);
  });

  it("서로 가리키는 임시 번호 — 지역 · 안쪽 장소 · 연결 · 새 플래그가 새 번호로 이어져요 · 최근 고친 것 한 줄", async () => {
    const yard = await placeOf("yard");
    const area = await fresh("가라앉은 배", { ...to(yard), area_start: "tmp-inner1" }, { id: "tmp-area1", isArea: true });
    const deck = await fresh("갑판", { area: "tmp-area1", can_exit: true, unlock: "flag", unlock_flag: "tmp-flag1" }, { id: "tmp-inner1" });
    const hold = await fresh("화물칸", { area: "tmp-area1", ...to("tmp-inner1", "one"), lock: "잠김", conds: [{ what: "flag", name: "tmp-flag1", st: "on", cmp: "eq", val: 0 }] }, { id: "tmp-inner2" });
    const ids = await must({ items: [hold, deck, area], flags: [{ id: "tmp-flag1", n: "뱃고동" }] });
    const got = (await base()).places;
    const by = (n2: string) => got.find((p) => p.n === n2)!;
    expect(by("가라앉은 배")).toMatchObject({ id: ids["tmp-area1"], isArea: true, d: { area_start: ids["tmp-inner1"], links: [{ p: yard, d: "both" }] } });
    expect(by("갑판")).toMatchObject({ d: { area: ids["tmp-area1"], can_exit: true, unlock_flag: ids["tmp-flag1"] } });
    expect(by("화물칸")).toMatchObject({ d: { links: [{ p: ids["tmp-inner1"], d: "one" }], conds: [{ name: ids["tmp-flag1"] }] } });
    expect((await sql`select name, scope from app.w_flag_defs where id = ${ids["tmp-flag1"]!}`)[0]).toMatchObject({ name: "뱃고동", scope: "world" });
    // 지역을 바꾸면 다른 겹이 된 연결은 양쪽 다 빠져요
    const d2 = by("갑판");
    const area2 = by("가라앉은 배");
    await must({ items: [{ ...d2, d: { ...d2.d, area: "", can_exit: false, links: [] } }, { ...area2, d: { ...area2.d, area_start: ids["tmp-inner2"]! } }] });
    expect((await open(ids["tmp-inner2"]!)).d.links).toEqual([]);
    // 지역과 안쪽 장소를 한 번에 지우기
    const left = (await base()).places.filter((p) => ["가라앉은 배", "화물칸"].includes(p.n));
    const start = left.find((p) => p.isArea)!;
    expect((await save("member1", { items: [{ ...start, del: true }] })).ok).toBe(false);
    await must({ items: left.map((p) => ({ ...p, del: true as const })) });
  });

  it("지역만 먼저 저장하고 안쪽 장소를 나중에 더해도 들어가져요(확인 2026-12-31) — 빈 지역은 까닭을 말해요 · GM 비상구 · 참여자 · 덜 채운 처음 장소", async () => {
    const yard = await placeOf("yard");
    const hut = (await must({ items: [await fresh("소금 오두막", to(yard), { id: "tmp-hut001", isArea: true })] }))["tmp-hut001"]!;
    const go = async (who: Person) => (await places(who, R.open)).list.find((p) => p.id === hut)!.go;
    expect([await go("member1"), await go("co")]).toEqual(["area_empty", "area_empty"]);
    for (const who of ["member1", "co"] as const) expect(await move(who, R.open, hut, yard), who).toMatchObject({ ok: false, reason: "area_empty" });
    // 안쪽 장소만 저장 — 지역 줄은 안 건드려요(처음 장소가 빈 채)
    const ids = await must({ items: [await fresh("거실", { area: hut, can_exit: true }, { id: "tmp-room1" }), await fresh("부엌", { area: hut, ...to("tmp-room1") }, { id: "tmp-room2" })] });
    expect((await open(hut)).d.area_start).toBe("");
    const face = (await places("co", R.open)).list.find((p) => p.id === hut)!;
    expect([face.go, face.area]).toEqual(["ok", { inner: expect.any(Number), start: "거실" }]);
    expect(await go("member1")).toBe("ok");
    for (const who of ["member1", "co"] as const) {
      expect(await move(who, R.open, hut, yard), who).toMatchObject({ ok: true });
      expect((await sql`select place_id from app.w_rooms where id = ${R.open}`)[0]!.place_id).toBe(ids["tmp-room1"]);
      await putAt(R.open, yard);
    }
    // 고른 처음 장소가 덜 채움이면 다른 안쪽 장소로 보내지 않고 까닭을 말해요
    const attic = (await must({ items: [await fresh("다락", { area: hut, ...to(ids["tmp-room1"]!) }, { id: "tmp-room3", draft: true })] }))["tmp-room3"]!;
    const now = await open(hut);
    await must({ items: [{ ...now, d: { ...now.d, area_start: attic } }] });
    expect([await go("member1"), await go("co")]).toEqual(["area_empty", "area_empty"]);
  });

  it("지도 그림 · 기본 핀 · 처음 장소는 세계 설정에서도 그대로 보여요 · 세계 설정의 다른 칸은 안 건드려요", async () => {
    await tempPic(sql, "f-map-1", id("member1"));
    await tempPic(sql, "f-map-2", id("member1"));
    const b = await base();
    const gate = await placeOf("gate");
    const rules = async () => { const { map: _m, ...rest } = (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as Raw; void _m; return JSON.stringify(rest); };
    const was = await rules();
    const m1 = { ...b.map, start: gate, pic: { file: "f-map-1" }, pins: { ...b.map.pins!, normal: { c: "#123456", s: "heart" as const } } };
    await must({ map: { from: b.map, to: m1 } });
    expect((await base()).map).toEqual(m1);
    expect((await good<{ gm_side: { map: unknown } }>("member1", "w_get", W.guest)).gm_side.map).toEqual(m1);
    expect((await places("co", R.open)).map?.pic).toEqual({ file: "f-map-1" });
    await must({ map: { from: m1, to: { ...m1, pic: { file: "f-map-2" } } } });
    expect((await sql`select id from app.files where w_ref = 'map' and world_id = ${W.guest}`).map((r) => r.id)).toEqual(["f-map-2"]);
    expect(await rules()).toBe(was);
  });

  it("장소를 새 이름으로 고치면 보고 있던 방의 이름도 · 대화방이 있는 장소의 지문 그림이 줄에 실려요", async () => {
    const [yard, iso] = [await lab("yard"), await lab("iso")];
    await tempPic(sql, "f-in-1", id("member1"));
    await must({ items: [{ ...yard, n: "물 빠진 마당", d: { ...yard.d, links: [...(yard.d.links as object[]), { p: iso.id, d: "both" }] } }, { ...iso, d: { ...iso.d, pic: "f-in-1", when: "every" } }] });
    expect((await good<PlayView>("co", "w_play", W.guest)).rooms.find((r) => r.id === R.open)?.place?.name).toBe("물 빠진 마당");
    expect(await url("co", "f-in-1")).toBe(false);
    expect((await move("co", R.open, iso.id, yard.id)).ok).toBe(true);
    const page = JSON.stringify(await good("co", "w_msgs", R.open, null));
    expect(page).toContain("f-in-1");
    expect(await url("co", "f-in-1")).toBe(true);
    // 그 방에 없던 사람만 읽을 수 있는 다른 방에는 안 열려요
    await addRoom(sql, "r-else", "다른 방", { made_by: PERSON_ID.co2!, chars: [P.two] });
    expect(await url("guest", "f-in-1"), "손님도 구경하는 방의 줄").toBe(true);
  });
});
