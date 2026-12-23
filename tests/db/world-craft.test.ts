import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { CharBag, CraftView, EntryView, FarmView, MsgPage, PlayView, WorldDetail } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { addBag, seedState } from "../seed/stateSeed";
import { PERSON_ID } from "../seed/people";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect } from "./helpers";
import { canSend, fakeLiveEnv } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W7-① "제작 · 키우기"(D11-W7-1).
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2) · 세엣(사망). 장소 연습실을 열면 연습 재료 · 레시피 여섯 · 키울 것 셋이 놓여요.
 * 굴림은 늘 끝까지 높게(판정 성공 · 등급은 마지막)로 두고 시작해요. 시간은 DB의 때를 옮겨서 지나가게 해요.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const NONE = { ok: false, error: "notfound" };
const FORBID = { ok: false, error: "forbidden" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
let seq = 0;
const key = () => `t-craft-${String(++seq).padStart(14, "0")}`;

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
const setActs = async (o: Record<string, number>) => setRules({ acts: { ...((await rules()).acts as object), ...o } });
const listOf = async (kind: string, name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = ${kind} and name = ${name}`)[0]!.id as string;
const rec = (name: string) => listOf("recipe", name);
const farm = (name: string) => listOf("farm", name);
const setList = async (kind: string, name: string, o: Record<string, unknown>) => sql`update app.w_list_items set data = data || ${sql.json(o as never)} where id = ${await listOf(kind, name)}`;
const countOf = async (char: string, name: string) => Number((await sql`select coalesce(sum(n), 0)::int as n from app.w_inventory where character_id = ${char} and item_id = ${await listOf("item", name)}`)[0]!.n);
let ord = 50;
const put = async (char: string, name: string, n: number, id = `b-${++ord}`): Promise<string> => {
  await addBag(sql, id, char, await listOf("item", name), { n, ord: ++ord });
  return id;
};
const empty = (char: string) => sql`delete from app.w_inventory where character_id = ${char}`;
const craft = (who: Person = "co", char: string = P.one, room: string | null = R.open) => call(who, "w_craft", char, room);
const farmV = (who: Person = "co", char: string = P.one, room: string | null = R.open) => call(who, "w_farm", char, room);
const cv = (who: Person = "co", char: string = P.one, room: string | null = R.open) => good<CraftView>(who, "w_craft", char, room);
const fv = (who: Person = "co", char: string = P.one, room: string | null = R.open) => good<FarmView>(who, "w_farm", char, room);
const make = async (name: string, who: Person = "co", char: string | null = P.one, room: string = R.open) => call(who, "w_craft_make", room, char, await rec(name), key());
const take = (job: string, who: Person = "co", char: string | null = P.one) => call(who, "w_craft_take", R.open, char, job, key());
const plant = async (name: string, at = 0, who: Person = "co", char: string | null = P.one, room: string = R.open) => call(who, "w_farm_plant", room, char, await farm(name), at, key());
const plot = (door: "care" | "reap" | "clear", id: string, who: Person = "co", char: string | null = P.one) => call(who, `w_farm_${door}`, R.open, char, id, key());
const jobsOf = async (char: string = P.one) => (await sql`select id, item_id, grade, n, at, ends_at, noted from app.w_crafting where character_id = ${char} order by ends_at, id`) as unknown as { id: string; item_id: string; grade: number | null; n: number; at: Date; ends_at: Date; noted: boolean }[];
const plotsOf = async (char: string = P.one) => (await sql`select id, kind, slot, farm_id, from_at, ends_at, care, care_at, got, noted from app.w_farm_slots where character_id = ${char} order by kind, slot`) as unknown as { id: string; kind: string; slot: number; farm_id: string; from_at: Date; ends_at: Date; care: number; care_at: Date | null; got: number; noted: boolean }[];
/** 시간이 지난 것처럼 — 만드는 중 · 심은 것의 때를 앞으로 옮겨요 */
const pass = async (hours: number) => {
  const by = `${hours * 3600} seconds`;
  await sql`update app.w_crafting set at = at - ${by}::interval, ends_at = ends_at - ${by}::interval`;
  await sql`update app.w_farm_slots set from_at = from_at - ${by}::interval, ends_at = ends_at - ${by}::interval, care_at = care_at - ${by}::interval`;
};
const runWith = (o: object = {}) => ({ ok: true, data: expect.objectContaining({ settled: false, ...o }) });
const OK = { ok: true, data: { settled: false } };
/** 바뀐 것이 없나(가방 · 만드는 중 · 심은 칸 · 배운 레시피 · 횟수 · 줄 수) */
async function still(f: () => Promise<unknown>): Promise<void> {
  const shot = async () => JSON.stringify([await sql`select * from app.w_inventory order by id`, await sql`select * from app.w_claims order by 1`, await jobsOf(), await jobsOf(P.two), await plotsOf(), await plotsOf(P.two), await sql`select character_id, recipe_id from app.w_recipes order by 1, 2`, await sql`select character_id, money, acts from app.w_char_state order by 1`, (await sql`select count(*)::int as n from app.w_messages`)[0]!.n]);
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
});
afterAll(async () => {
  env.clear();
  delete process.env.WORLD_LAB;
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

/** 하나가 감자 · 닭을 하나씩 심어 둔 것 — [닭, 감자] */
async function grow() {
  await put(P.one, "씨감자", 2);
  await put(P.one, "병아리", 1);
  await plant("감자");
  await plant("닭");
  const [hen, pot] = await plotsOf();
  return [hen!, pot!] as const;
}
/** 남의 칸 · 없는 칸 = 거절 · 아무것도 안 바뀜 */
const others = (d: "care" | "reap" | "clear", id: string) =>
  still(async () => {
    expect(await plot(d, id, "co2", P.two), d).toEqual(stop("farm_empty"));
    expect(await plot(d, id, "co2", P.one), d).toEqual(FORBID);
    expect(await plot(d, "no-such"), d).toEqual(stop("farm_empty"));
  });
const PROBES: Record<string, () => Promise<void>> = {
  "P5-craft": async () => {
    await put(P.one, "버섯", 4);
    expect((await make("버섯 말리기")).ok).toBe(true);
    const v = await cv();
    expect([v.can, v.char.name, v.jobs.map((j) => [j.n, j.c, j.done])]).toEqual([true, "하나", [["말린 버섯", 3, false]]]);
    expect(v.recipes.find((r) => r.n === "버섯 말리기")).toMatchObject({ mats: [{ n: "버섯", have: 2, need: 2 }], ready: true, why: null, mins: 1 });
    for (const who of peopleOf(line("P5-craft"))) for (const room of [R.open, null]) expect(await craft(who, P.one, room), who).toEqual(who === "guest" ? FORBID : NONE);
    // GM 쪽은 보기만 · 두울의 창에는 하나의 것이 없음
    const gm = await cv("member1");
    expect([gm.can, gm.jobs.length]).toEqual([false, 1]);
    expect((await cv("co2", P.two)).jobs).toEqual([]);
    // 다른 사람의 진입 줄 · 플레이 화면에도 없음(시스템 탭의 수는 자기 캐릭터만)
    await pass(1);
    expect((await good<EntryView>("co", "w_entries", R.open)).due).toEqual({ [P.one]: { craft: 1, farm: 0, letter: 0 } });
    for (const who of ["co2", "member1", "owner"] as const) {
      const e = await call(who, "w_entries", R.open);
      expect(JSON.stringify([e, await call(who, "w_play", W.guest)]), who).not.toMatch(/말린 버섯|"craft":1/);
      if (e.ok) expect([(e.data as EntryView).due, (e.data as EntryView).dueNext], who).toEqual([{}, null]);
    }
  },
  "P5-farm": async () => {
    await put(P.one, "씨감자", 2);
    expect(await plant("감자")).toEqual(OK);
    const v = await fv();
    expect([v.can, v.crop.slots, v.crop.plots.map((p) => p.p?.n ?? null), v.crop.seeds.map((s) => [s.n, s.have]), v.ani.slots, v.ani.seeds]).toEqual([true, 3, ["감자", null, null], [["감자", 1]], 2, []]);
    for (const who of peopleOf(line("P5-farm"))) for (const room of [R.open, null]) expect(await farmV(who, P.one, room), who).toEqual(who === "guest" ? FORBID : NONE);
    const gm = await fv("member1");
    expect([gm.can, gm.crop.plots[0]!.p!.n]).toEqual([false, "감자"]);
    const two = await fv("co2", P.two);
    expect([two.crop.plots.every((p) => p.p === null), two.crop.seeds]).toEqual([true, []]);
  },
  Y104: async () => {
    await setList("recipe", "버섯 수프 끓이기", { okT: "CANARY-OK", ngT: "CANARY-NG" });
    await setList("recipe", "만두 빚기", { ngT: "CANARY-NG2" });
    await sql`update app.w_list_items set hidden = true where id = ${await rec("횃불 묶기")}`;
    const all = Object.fromEntries(await Promise.all(["만두 빚기", "버섯 수프 끓이기", "붕대 감기", "횃불 묶기"].map(async (n) => [n, await rec(n)])));
    for (const [who, char] of [["co", P.one], ["co2", P.two]] as const) {
      const v = await cv(who, char);
      const json = JSON.stringify(v);
      expect(v.recipes.map((r) => r.n).sort(), who).toEqual(["만두 빚기", "버섯 말리기", "철판 두드리기", "칼날 갈기"].sort());
      expect(json).not.toMatch(/CANARY|탄 반죽|수프|붕대|횃불|"fail"|hidden/);
      for (const n of ["버섯 수프 끓이기", "붕대 감기", "횃불 묶기"]) expect(json).not.toContain(all[n]!);
    }
    await put(P.one, "버섯", 9);
    await put(P.one, "천 조각", 9);
    await put(P.one, "약초 잎", 9);
    // 번호를 알아도 없는 레시피와 같은 답
    for (const n of ["버섯 수프 끓이기", "붕대 감기", "횃불 묶기"]) await no(() => make(n), stop("craft_gone"), n);
    await no(() => call("co", "w_craft_make", R.open, P.one, "no-such", key()), stop("craft_gone"), "없는 번호");
    // 다른 세계의 레시피도 없는 것
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values ('r-shut', ${W.closed}, 'recipe', '남의 것', '남의 것', ${sql.json({ gm: "none", res: "x", mats: [{ i: "x", c: 1 }] })})`;
    await no(() => call("co", "w_craft_make", R.open, P.one, "r-shut", key()), stop("craft_gone"), "다른 세계");
    // 배우면 보여요 — 배운 것 표시 · 등급 확률은 특성(가장 좋은 등급 +5)까지 셈한 값
    await sql`insert into app.w_recipes (world_id, character_id, recipe_id) values (${W.guest}, ${P.one}, ${all["버섯 수프 끓이기"]!})`;
    expect((await cv()).recipes.find((r) => r.n === "버섯 수프 끓이기")).toMatchObject({ learned: true, grade: { how: "prob", rows: [{ n: "묽음", p: 45 }, { n: "진함", p: 40 }, { n: "특별한 맛", p: 15 }] } });
    expect(JSON.stringify(await cv("co2", P.two))).not.toMatch(/수프/);
  },
  Y105: async () => {
    await no(() => make("만두 빚기"), stop("craft_mats"), "재료 없음");
    await put(P.one, "밀가루", 1);
    await put(P.one, "버섯", 5);
    await put(P.one, "고철", 5);
    await no(() => make("만두 빚기"), stop("craft_mats"), "하나 모자람");
    await put(P.one, "밀가루", 9);
    await no(() => make("버섯 수프 끓이기"), stop("craft_gone"), "안 배움");
    await no(() => make("철판 두드리기"), stop("craft_fac"), "시설");
    await no(() => make("만두 빚기", "co", P.two), FORBID, "남의 캐릭터");
    await no(() => make("만두 빚기", "member1", null), FORBID, "GM 모드");
    await still(async () => {
      expect((await make("만두 빚기", "member1", P.one)).ok, "GM이 남의 캐릭터로").toBe(false);
      expect((await make("만두 빚기", "guest")).ok, "구경꾼").toBe(false);
      expect((await make("만두 빚기", "world_only", P.dead)).ok, "사망").toBe(false);
      expect((await make("만두 빚기", "co", P.one, R.gm)).ok, "방에 없음").toBe(false);
      expect((await make("만두 빚기", "co", P.one, R.done)).ok, "완료한 방").toBe(false);
    });
    await sql`insert into app.w_runs (id, world_id, room_id, entry_id, presser, bound, data, created_at, updated_at) values ('run-x', ${W.guest}, ${R.duo}, ${await entryOf("재료 꾸러미를 챙긴다")}, ${P.one}, ${[P.one]}, '{}'::jsonb, now(), now())`;
    await no(() => make("만두 빚기"), stop("char_busy"), "묶임");
    await sql`delete from app.w_runs where id = 'run-x'`;
    await setSys({ craft: false });
    await no(() => make("만두 빚기"), stop("craft_off"), "꺼짐");
    expect(await craft()).toEqual(stop("craft_off"));
    await setSys({ craft: true });
    await setActs({ craft: 1 });
    expect((await make("만두 빚기")).ok).toBe(true);
    await no(() => make("만두 빚기"), stop("act_none"), "행동 횟수");
    expect((await cv()).recipes.find((r) => r.n === "만두 빚기")!.why).toContain("행동 횟수");
  },
  Y106: async () => {
    await put(P.one, "밀가루", 4);
    await put(P.one, "버섯", 8);
    _setRollForTests((min) => min);
    const id = await rec("만두 빚기");
    // 판정 실패 — 화면이 성공 · 등급을 적어 보내도
    const lose = await call("co", "w_craft_make", R.open, P.one, id, key(), { ok: true, grade: 2, n: 99 });
    expect(lose).toMatchObject({ ok: true, data: { settled: false, res: { win: false } } });
    expect([await countOf(P.one, "만두"), await countOf(P.one, "탄 반죽"), await countOf(P.one, "밀가루")]).toEqual([0, 1, 2]);
    _setRollForTests((_a, max) => (max === 10 ? 10 : 6500));
    await call("co", "w_craft_make", R.open, P.one, id, key(), { grade: 2, n: 99 });
    expect((await sql`select grade, n from app.w_inventory where character_id = ${P.one} and item_id = ${await listOf("item", "만두")}`)[0]).toMatchObject({ grade: 1, n: 2 });
    const t = Date.now();
    await call("co", "w_craft_make", R.open, P.one, await rec("버섯 말리기"), key(), { ends: "2020-01-01T00:00:00Z", mins: 0 });
    const [job] = await jobsOf();
    expect([job!.n, Math.abs(job!.ends_at.getTime() - t - 60_000) < 20_000]).toEqual([3, true]);
  },
  Y107: async () => {
    await put(P.one, "버섯", 2);
    await make("버섯 말리기");
    const [job] = await jobsOf();
    await no(() => take(job!.id), stop("job_wait"), "아직");
    await pass(1);
    await still(async () => {
      expect(await take(job!.id, "co2", P.two)).toEqual(stop("job_gone"));
      expect(await take(job!.id, "co2", P.one)).toEqual(FORBID);
      expect(await take("no-such")).toEqual(stop("job_gone"));
    });
    // 가방이 가득
    await setRules({ bag: 1 });
    await put(P.one, "사탕", 1);
    await no(() => take(job!.id), stop("no_room"), "가득");
    await setRules({ bag: 10 });
    expect(await take(job!.id)).toEqual(OK);
    expect([await countOf(P.one, "말린 버섯"), await jobsOf()]).toEqual([3, []]);
    await no(() => take(job!.id), stop("job_gone"), "이미 받음");
  },
  Y108: async () => {
    await no(() => plant("감자"), stop("farm_seed"), "씨앗 없음");
    await put(P.one, "씨감자", 5);
    await put(P.one, "병아리", 2);
    expect(await plant("감자")).toEqual(OK);
    await no(() => plant("감자", 0), stop("farm_full"), "찬 칸");
    await no(() => plant("감자", 3), stop("farm_slot"), "칸 수 밖");
    await no(() => plant("닭", 2), stop("farm_slot"), "가축 칸은 둘");
    await still(async () => {
      for (const at of [-1, 0.5, 100, "0", null]) expect((await call("co", "w_farm_plant", R.open, P.one, await farm("감자"), at, key())).ok, String(at)).toBe(false);
      expect(await plant("감자", 1, "co", P.two)).toEqual(FORBID);
      expect(await plant("감자", 1, "member1", null)).toEqual(FORBID);
      expect((await plant("감자", 1, "member1", P.one)).ok).toBe(false);
      expect((await plant("감자", 1, "co", P.one, R.gm)).ok).toBe(false);
    });
    await setList("farm", "닭", { where: "fac", fac: await listOf("facility", "작업대"), facLv: 1 });
    await no(() => plant("닭"), stop("farm_fac"), "시설");
    await sql`update app.w_list_items set hidden = true where id = ${await farm("감자")}`;
    await no(() => plant("감자", 1), stop("farm_gone"), "숨김");
    expect((await fv()).crop.seeds).toEqual([]);
    await sql`update app.w_list_items set hidden = false where id = ${await farm("감자")}`;
    await no(async () => call("co", "w_farm_plant", R.open, P.one, "no-such", 1, key()), stop("farm_gone"), "없는 것");
    await setSys({ farm: false });
    await no(() => plant("감자", 1), stop("farm_off"), "꺼짐");
    expect(await farmV()).toEqual(stop("farm_off"));
    await setSys({ farm: true });
    await setActs({ farm: 1 });
    expect(await plant("감자", 1)).toEqual(OK);
    await no(() => plant("감자", 2), stop("act_none"), "행동 횟수");
  },
  Y109: async () => {
    const [hen, pot] = await grow();
    await no(() => plot("reap", pot.id), stop("farm_young"), "덜 자람");
    // 화면이 덧붙인 때는 안 봐요
    await no(() => call("co", "w_farm_reap", R.open, P.one, pot.id, key(), "2099-01-01T00:00:00Z", { ripe: true }), stop("farm_young"), "앞당긴 시계");
    await others("reap", pot.id);
    await plot("care", pot.id);
    await pass(72);
    // 닭은 사흘을 두어도 한 번 치(달걀 2 — 돌본 적 없음)
    expect((await plot("reap", hen.id)).ok).toBe(true);
    expect(await countOf(P.one, "달걀")).toBe(2);
    await no(() => plot("reap", hen.id), stop("farm_young"), "이어서");
    const next = (await plotsOf())[0]!;
    expect([next.got, next.ends_at.getTime() - next.from_at.getTime()]).toEqual([1, 3_600_000]);
    // 감자: 4 + 돌봄 1 · 다시 자라요
    expect((await plot("reap", pot.id)).ok).toBe(true);
    expect([await countOf(P.one, "감자"), (await plotsOf())[1]]).toEqual([5, expect.objectContaining({ got: 1, care: 0, care_at: null })]);
  },
  "Y109-care": async () => {
    const [, pot] = await grow();
    await others("care", pot.id);
    expect(await plot("care", pot.id)).toEqual(OK);
    await no(() => plot("care", pot.id), stop("farm_wait"), "간격 전");
    await pass(72);
    await no(() => plot("care", pot.id), stop("farm_grown"), "다 자람");
  },
  "Y109-clear": async () => {
    const [, pot] = await grow();
    await others("clear", pot.id);
    // 씨앗은 안 돌아와요
    expect(await plot("clear", pot.id)).toEqual(OK);
    expect([await countOf(P.one, "씨감자"), (await plotsOf()).length]).toEqual([1, 1]);
    await no(() => plot("clear", pot.id), stop("farm_empty"), "빈 칸");
  },
  Y110: async () => {
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values ('i-book', ${W.guest}, 'item', '요리책', '요리책', ${sql.json({ cat: "c5", rar: "r1", stack: 5, when: "any", eff: [{ k: "learn_recipe", pick: await rec("버섯 수프 끓이기"), tg: "me", parts: [], min: null, max: null, unit: "n", dur: "now", cond: "none" }] })})`;
    await put(P.one, "요리책", 2, "b-book");
    const read = () => call("co", "w_item_use", R.open, P.one, "b-book", null, key());
    const point = async (pick: string) => sql`update app.w_list_items set data = jsonb_set(data, '{eff,0,pick}', to_jsonb(${pick}::text)) where id = 'i-book'`;
    await point("no-such");
    await no(read, stop("no_change"), "없는 레시피");
    await point(await rec("만두 빚기"));
    await no(read, stop("no_change"), "처음부터 앎");
    await point(await rec("버섯 수프 끓이기"));
    expect((await read()).ok).toBe(true);
    expect([await countOf(P.one, "요리책"), (await cv()).recipes.some((r) => r.n === "버섯 수프 끓이기")]).toEqual([1, true]);
    await no(read, stop("no_change"), "이미 앎");
    await setSys({ craft: false });
    await empty(P.two);
    await put(P.two, "요리책", 1, "b-book2");
    await no(() => call("co2", "w_item_use", R.open, P.two, "b-book2", null, key()), stop("no_change"), "제작을 끈 세계");
  },
  Y111: async () => {
    await put(P.one, "버섯", 4, "b-mush");
    await put(P.one, "씨감자", 1, "b-seed");
    const q = await listOf("quest", "할머니의 장부");
    await sql`update app.w_list_items set data = data || ${sql.json({ goals: [{ k: "give", x: await listOf("item", "버섯"), c: 3 }, { k: "give", x: await listOf("item", "씨감자"), c: 1 }] })} where id = ${q}`;
    await putAt(R.open, await placeOf("market"));
    await press("co", await entryOf("할머니의 부탁을 듣는다"), P.one);
    await no(() => make("버섯 말리기"), stop("craft_mats"), "퀘스트가 잠금");
    await no(() => plant("감자"), stop("farm_seed"), "씨앗도");
    expect([(await cv()).recipes.find((r) => r.n === "버섯 말리기")!.mats, (await fv()).crop.seeds]).toEqual([[{ n: "버섯", have: 1, need: 2 }], []]);
    expect(await call("co", "w_quest_quit", R.open, P.one, q, key())).toEqual(OK);
    // 교환에 건 물건
    expect((await call("co", "w_trade_offer", R.open, P.one, "b-mush", P.two, 3, "", key())).ok).toBe(true);
    expect((await call("co", "w_trade_offer", R.open, P.one, "b-seed", P.two, 1, "", key())).ok).toBe(true);
    await no(() => make("버섯 말리기"), stop("craft_mats"), "교환에 검");
    await no(() => plant("감자"), stop("farm_seed"), "교환에 검");
    await sql`delete from app.w_trades`;
    expect([(await make("버섯 말리기")).ok, (await plant("감자")).ok]).toEqual([true, true]);
  },
  Y112: async () => {
    const DONE = { ok: true, data: { done: true } };
    const bell = async (who: Person) => (await sql`select ref_id, count, actor_id from app.notifications where to_id = ${PERSON_ID[who as "co"]!} and kind = 'w_done' and read_at is null`).map((r) => [r.ref_id, r.count, r.actor_id]);
    const due = (who: Person) => call(who, "w_due", W.guest);
    await put(P.one, "버섯", 4);
    await put(P.one, "씨감자", 1);
    await put(P.two, "버섯", 2);
    await make("버섯 말리기");
    await plant("감자");
    expect(await due("co2"), "아직").toEqual(DONE);
    expect(await bell("co")).toEqual([]);
    await pass(5);
    // 누가 불러도 같은 답 · 둘이 동시에 불러도 한 번
    expect(await Promise.all([due("co2"), due("member1"), due("owner")])).toEqual([DONE, DONE, DONE]);
    expect([await bell("co"), await bell("co2"), await bell("member1")]).toEqual([[[W.guest, 2, null]], [], []]);
    expect(JSON.stringify(await sql`select * from app.notifications where kind = 'w_done'`)).not.toMatch(/하나|버섯|감자|p-one/);
    expect(await due("co2")).toEqual(DONE);
    expect((await bell("co"))[0]![1], "한 번만").toBe(2);
    expect((await call("guest", "w_due", W.guest)).ok, "로그인 안 한 손님").toBe(false);
    // 부른 사람 자신에게는 안 가요(딱지로 보여요) · 그 뒤에 남이 불러도 다시 안 가요
    await sql`delete from app.notifications where kind = 'w_done'`;
    await make("버섯 말리기");
    await pass(1);
    await due("co");
    await due("co2");
    expect(await bell("co")).toEqual([]);
    // 끈 사람 · 끈 시스템
    await good("co2", "w_pref_set", W.guest, { kind: { key: "w_done", on: false } });
    await make("버섯 말리기", "co2", P.two);
    await pass(1);
    await due("co");
    expect(await bell("co2")).toEqual([]);
    await put(P.one, "버섯", 2);
    await make("버섯 말리기");
    await pass(1);
    await setSys({ craft: false });
    await due("co2");
    expect(await bell("co")).toEqual([]);
    await setSys({ craft: true });
    await due("co2");
    expect(await bell("co")).toEqual([[W.guest, 1, null]]);
    // 거둬서 다시 자라면 새로 알려요
    await sql`delete from app.notifications where kind = 'w_done'`;
    expect((await plot("reap", (await plotsOf())[0]!.id)).ok).toBe(true);
    await pass(3);
    await due("co2");
    expect(await bell("co")).toEqual([[W.guest, 1, null]]);
  },
  R31: async () => {
    await setActs({ craft: 5 });
    await put(P.one, "밀가루", 2);
    await put(P.one, "버섯", 1);
    const both = await Promise.all([make("만두 빚기"), make("만두 빚기")]);
    expect(both.filter((r) => r.ok), JSON.stringify(both)).toHaveLength(1);
    expect(both.filter((r) => !r.ok)).toEqual([stop("craft_mats")]);
    expect([await countOf(P.one, "밀가루"), await countOf(P.one, "버섯"), await countOf(P.one, "만두")]).toEqual([0, 0, 2]);
    expect((await sql`select acts from app.w_char_state where character_id = ${P.one}`)[0]!.acts).toMatchObject({ craft: 1 });
  },
  R32: async () => {
    await put(P.one, "씨감자", 2);
    const two = await Promise.all([plant("감자"), plant("감자")]);
    expect(two.filter((r) => r.ok)).toHaveLength(1);
    expect(two.filter((r) => !r.ok)).toEqual([stop("farm_full")]);
    expect([await countOf(P.one, "씨감자"), (await plotsOf()).length]).toEqual([1, 1]);
    await pass(5);
    const id = (await plotsOf())[0]!.id;
    const reap = await Promise.all([plot("reap", id), plot("reap", id)]);
    expect(reap.filter((r) => r.ok)).toHaveLength(1);
    expect(reap.filter((r) => !r.ok)).toEqual([stop("farm_young")]);
    expect([await countOf(P.one, "감자"), (await plotsOf())[0]!.got]).toEqual([4, 1]);
    // DB도 한 칸에 하나만
    const p = (await plotsOf())[0]!;
    await expect(sql`insert into app.w_farm_slots (id, world_id, character_id, kind, slot, farm_id, from_at, ends_at) values ('f-x', ${W.guest}, ${P.one}, 'crop', 0, ${p.farm_id}, now(), now())`).rejects.toThrow(/w_farm_slots_one/);
  },
  "R15-craft": async () => {
    await put(P.one, "버섯", 6);
    const [k1, k2, id] = [key(), key(), await rec("버섯 말리기")];
    const a = await Promise.all([1, 2].map(() => call("co", "w_craft_make", R.open, P.one, id, k1)));
    expect(a[0]).toEqual(runWith());
    expect(a[1]).toEqual(a[0]);
    expect([await countOf(P.one, "버섯"), (await jobsOf()).length]).toEqual([4, 1]);
    await pass(1);
    const job = (await jobsOf())[0]!.id;
    const b = [await call("co", "w_craft_take", R.open, P.one, job, k2), await call("co", "w_craft_take", R.open, P.one, job, k2)];
    expect(b).toEqual([OK, OK]);
    expect(await countOf(P.one, "말린 버섯")).toBe(3);
  },
  "R15-reap": async () => {
    await put(P.one, "씨감자", 3);
    const [k1, k2, id] = [key(), key(), await farm("감자")];
    expect(await Promise.all([1, 2].map(() => call("co", "w_farm_plant", R.open, P.one, id, 0, k1)))).toEqual([OK, OK]);
    expect([await countOf(P.one, "씨감자"), (await plotsOf()).length]).toEqual([2, 1]);
    await pass(5);
    const p = (await plotsOf())[0]!.id;
    const b = [await call("co", "w_farm_reap", R.open, P.one, p, k2), await call("co", "w_farm_reap", R.open, P.one, p, k2)];
    expect([b[0]!.ok, b[1]]).toEqual([true, b[0]]);
    expect(await countOf(P.one, "감자")).toBe(4);
  },
};

describe("정답지 — W7-①(제작 · 키우기)", () => {
  for (const l of SHEET.filter((x) => x.since === "W7-1")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("제작 · 키우기 연습실", () => {
  it("재료 꾸러미 → 만두(방 줄 · 등급 · 등급마다 다른 회복) · 장인의 차 · 요리책을 펼친다", async () => {
    await putAt(R.open, await placeOf("market"));
    expect((await press("co", await entryOf("재료 꾸러미를 챙긴다"), P.one)).ok).toBe(true);
    expect([await countOf(P.one, "밀가루"), await countOf(P.one, "버섯"), await countOf(P.one, "씨감자"), await countOf(P.one, "장인의 차")]).toEqual([6, 10, 2, 1]);
    const got = await make("만두 빚기");
    expect((got.data as { res: { win: boolean; text: string } }).res.text).toMatch(/성공 · 훌륭함|성공 · /);
    expect((await texts("co2")).at(-1)).toMatch(/^하나가 만두 2개를 만들었어요 · /);
    await setState(P.one, { hp: 10 });
    const b = (await good<CharBag>("co", "w_bag", P.one)).bag.find((i) => i.n === "만두")!;
    expect((await call("co", "w_item_use", R.open, P.one, b.id, null, key())).ok).toBe(true);
    expect(Number((await sql`select hp from app.w_char_state where character_id = ${P.one}`)[0]!.hp)).toBe(40);
    expect((await press("co", await entryOf("낡은 요리책을 펼친다"), P.one)).ok).toBe(true);
    expect((await cv()).recipes.map((r) => r.n)).toContain("버섯 수프 끓이기");
    // 차를 마시면 다음 제작이 꼭 성공 · 작물 칸 +1
    const tea = (await good<CharBag>("co", "w_bag", P.one)).bag.find((i) => i.n === "장인의 차")!;
    await call("co", "w_item_use", R.open, P.one, tea.id, null, key());
    expect([(await fv()).crop.slots, (await cv()).recipes.find((r) => r.n === "만두 빚기")!.grade!.rows.map((r) => r.p)]).toEqual([4, [5, 30, 65]]);
    _setRollForTests((min) => min);
    expect(await make("만두 빚기")).toMatchObject({ ok: true, data: { res: { win: true } } });
    expect((await cv()).recipes.find((r) => r.n === "만두 빚기")!.grade!.rows.map((r) => r.p)).toEqual([55, 30, 15]);
  });
  it("시간 당기기(연습실) — 이 방 캐릭터의 만드는 중 · 심은 것이 다 됨", async () => {
    await put(P.one, "버섯", 2);
    await put(P.one, "씨감자", 1);
    await make("버섯 말리기");
    await plant("감자");
    const e0 = await good<EntryView>("co", "w_entries", R.open);
    expect([e0.due, e0.dueNext !== null]).toEqual([{}, true]);
    expect((await call("co", "w_lab", R.open, "ripe", null, key())).ok, "참여자는 못 눌러요").toBe(false);
    expect((await good<{ n: number }>("member1", "w_lab", R.open, "ripe", null, key())).n).toBe(2);
    const e = await good<EntryView>("co", "w_entries", R.open);
    expect([e.due, e.dueNext]).toEqual([{ [P.one]: { craft: 1, farm: 1, letter: 0 } }, null]);
    expect((await cv()).jobs[0]!.done).toBe(true);
    expect((await fv()).crop.plots[0]!.p!.ripe).toBe(true);
  });
  it("돌본 만큼 약초 판정에 더해지고 · 실패하면 절반 · 돌보기 줄은 그 사람과 GM에게만", async () => {
    await put(P.one, "약초 모종", 2);
    await setList("farm", "약초", { hv: 11 });
    await plant("약초");
    const p = (await plotsOf())[0]!.id;
    const before = (await texts("co2")).length;
    await plot("care", p);
    expect([(await texts("co2")).length, (await texts("co")).at(-1), (await texts("member1")).at(-1)]).toEqual([before, "하나가 약초 칸에서 잎 닦기를 했어요.", "하나가 약초 칸에서 잎 닦기를 했어요."]);
    await pass(2);
    _setRollForTests((min) => min);
    expect(await plot("reap", p)).toMatchObject({ ok: true, data: { res: { win: false } } });
    // 2 ~ 3개 가운데 2 → 절반 = 1 · 한 번으로 끝나는 작물이라 칸이 비어요
    expect([await countOf(P.one, "약초 잎"), await plotsOf()]).toEqual([1, []]);
  });
  it("방에 없어도 · 방 없이도 창은 볼 수 있어요(보기만)", async () => {
    await put(P.one, "버섯", 2);
    const v = await cv("co", P.one, null);
    expect([v.can, v.recipes.length > 0]).toEqual([false, true]);
    expect((await cv("co", P.one, R.gm)).can).toBe(false);
    expect((await fv("co", P.one, null)).can).toBe(false);
  });
  it("사망 · 완결하면 만들 수 없어도 만들던 것은 남아요 · 되살아나면 받아요", async () => {
    await put(P.one, "버섯", 2);
    await make("버섯 말리기");
    await pass(1);
    const job = (await jobsOf())[0]!.id;
    await sql`update app.w_characters set body = 'dead' where id = ${P.one}`;
    await still(async () => expect((await take(job)).ok).toBe(false));
    await sql`update app.w_characters set body = 'ok' where id = ${P.one}`;
    expect(await take(job)).toEqual(OK);
  });
  it("나가면 셋 다 지워져요 · 연습실 [처음 상태로]도 · 세계를 지우면 같이", async () => {
    const count = async () => (await Promise.all(["w_recipes", "w_crafting", "w_farm_slots"].map(async (t) => Number((await sql.unsafe(`select count(*)::int as n from app.${t}`))[0]!.n))));
    const fill = async (who: Person, char: string) => {
      await put(char, "버섯", 2);
      await put(char, "씨감자", 1);
      await make("버섯 말리기", who, char);
      await plant("감자", 0, who, char);
      await sql`insert into app.w_recipes (world_id, character_id, recipe_id) values (${W.guest}, ${char}, ${await rec("붕대 감기")})`;
    };
    await fill("co", P.one);
    await fill("co2", P.two);
    expect(await count()).toEqual([2, 2, 2]);
    // 퀘스트까지 처음으로(되살아나지 않게)
    await sql`insert into app.w_quests (world_id, character_id, quest_id, st) values (${W.guest}, ${P.one}, ${await listOf("quest", "붕대 배달")}, 'got')`;
    await good("member1", "w_lab", R.open, "reset", P.one, key());
    expect([await count(), Number((await sql`select count(*)::int as n from app.w_quests`)[0]!.n)]).toEqual([[1, 1, 1], 0]);
    await fill("co", P.one);
    await good("co", "w_leave", W.guest, key());
    expect(await count()).toEqual([1, 1, 1]);
    await sql`delete from app.w_worlds where id = ${W.guest}`;
    expect(await count()).toEqual([0, 0, 0]);
  });
});

describe("세계 설정 — 제작 · 키우기", () => {
  it("GM만 저장 · 서버가 다시 검사(합 100 · 점수가 커지는 차례) · 저장하면 제작창 · 칸 수에 바로", async () => {
    const g = (await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!;
    const save = (who: Person, patch: Record<string, unknown>) => call(who, "w_save", W.guest, Object.fromEntries(Object.entries(patch).map(([k, to]) => [k, { from: (g as Record<string, unknown>)[k], to }])), key());
    const next = { ...g.craftSet, craftN: ["거침", "고움"], craft: [70, 30], craftSc: [0, 4] };
    for (const who of ["co", "co2", "owner", "guest"] as const) expect((await save(who, { craftSet: next })).ok, who).toBe(false);
    for (const craftSet of [{ ...next, craft: [70, 20] }, { ...next, craftN: ["거침", ""] }, { ...next, craftHow: "score", craftSc: [0, 0] }, { ...next, x: 1 }, null]) expect((await save("member1", { craftSet })).ok, JSON.stringify(craftSet)).toBe(false);
    expect((await save("member1", { farmSet: { crop: 99, ani: 0 } })).ok).toBe(false);
    expect((await save("member1", { craftSet: next, farmSet: { crop: 1, ani: 4 } })).ok).toBe(true);
    expect((await cv()).recipes.find((r) => r.n === "만두 빚기")!.grade!.rows).toEqual([{ n: "거침", p: 65 }, { n: "고움", p: 35 }]);
    const v = await fv();
    expect([v.crop.slots, v.ani.slots]).toEqual([1, 4]);
    // 다른 규칙은 그대로
    expect((await rules()).sys).toMatchObject({ craft: true, farm: true });
    // 칸이 줄어도 심어 둔 것은 거둘 수 있어요
    await put(P.one, "병아리", 1);
    expect(await plant("닭", 3)).toEqual(OK);
    await setRules({ farm: { crop: 1, ani: 1 } });
    expect((await fv()).ani.plots.map((p) => [p.at, p.p?.n ?? null])).toEqual([[0, null], [3, "닭"]]);
    await pass(5);
    expect((await plot("reap", (await plotsOf())[0]!.id)).ok).toBe(true);
  });
  it("플레이 화면은 켠 시스템만 알려요(시스템 탭의 줄)", async () => {
    expect((await good<PlayView>("co", "w_play", W.guest)).panes).toMatchObject({ craft: true, farm: true });
    await setSys({ craft: false });
    expect((await good<PlayView>("co", "w_play", W.guest)).panes).toMatchObject({ craft: false, farm: true });
  });
});
