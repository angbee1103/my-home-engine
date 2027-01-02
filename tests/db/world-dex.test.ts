import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { TransactionSql } from "postgres";
import { takeSnapshot } from "../../db/snapshot.mjs";
import { applyBackup } from "@/lib/server/backup/apply";
import { pickBackup, tableCols } from "@/lib/server/backup/read";
import { GUEST } from "@/lib/server/door";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { HEAL_SET_0 } from "@/lib/world/battleSet";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { CharBag, DexRow, DexView, EntryView, GrowthView, HandWho, MsgLine, MsgPage, PlayView } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { P, R, addRoom, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { addBag, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect, rolledBack } from "./helpers";
import { canSend, fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W10-①-가 "도감 · 핸드아웃 · 정보 · 배울 곳 · 회복 횟수"(D11-W10-1).
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2) · 세엣(사망 — world_only). 블록 연습실이 열려 있어요(핸드아웃 셋 · 정보 하나).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const NONE = { ok: false, error: "notfound" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const DONE = { ok: true, data: { done: true } };
let seq = 0;
const key = () => `t-dex${String(++seq).padStart(16, "0")}`;
const H = { all: "연습 안내문", self: "연습 쪽지(본인 공개)", flag: "연습 쪽지(플래그 공개)" } as const;
const E = { info: "정보 얻기", all: "핸드아웃 · 비밀 아님", self: "핸드아웃 · 비밀(본인 공개)", flag: "핸드아웃 · 비밀(플래그 공개)", open: "플래그 켜서 공개하기" } as const;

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
const call = async (who: Person, door: string, ...args: unknown[]) => (await (await as(who)).call(door, ...args)).body as { ok: boolean; data?: unknown; error?: string; reason?: string };
const good = async <T,>(who: Person, door: string, ...args: unknown[]): Promise<T> => {
  const r = await call(who, door, ...args);
  expect(r.ok, `${who} ${door} ${JSON.stringify(r)}`).toBe(true);
  return r.data as T;
};
const line = (id: string) => SHEET.find((l) => l.id === id)!;
const peopleOf = (l: (typeof SHEET)[number]): Person[] => (Array.isArray(l.who) ? (l.who as Person[]) : [l.who as Person]);
const msgs = async (who: Person, room: string = R.open) => (await good<MsgPage>(who, "w_msgs", room, null)).lines;
const hands = (l: MsgLine[]) => l.flatMap((x) => (x.flow?.t === "handout" ? [x.flow] : []));
const entryOf = async (name: string) => (await sql`select id from app.w_entries where world_id = ${W.guest} and name = ${name}`)[0]!.id as string;
const press = async (who: Person, name: string, char: string | null, room: string = R.open) => call(who, "w_press", room, await entryOf(name), char, 1, key());
const listOf = async (kind: string, name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = ${kind} and name = ${name} and owner_char is null`)[0]!.id as string;
const hand = (k: keyof typeof H) => listOf("handout", H[k]);
const addList = (id: string, kind: string, name: string, data: object, o: { hidden?: boolean; world?: string } = {}) =>
  sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data, hidden) values (${id}, ${o.world ?? W.guest}, ${kind}, ${name}, ${name}, ${sql.json(data as never)}, ${o.hidden ?? false})`;
const rules = async () => (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as Record<string, unknown>;
const setRules = async (o: object) => { const r = await rules(); await sql`update app.w_world_private set rules = ${sql.json({ ...r, ...o } as never)} where world_id = ${W.guest}`; };
const setSys = async (o: Record<string, boolean>) => setRules({ sys: { ...((await rules()).sys as object), ...o } });
const dex = (who: Person = "co", char: string | null = P.one, gm = false) => good<DexView>(who, "w_dex", W.guest, char, gm);
const names = (l: DexRow[], k: DexRow["k"]) => l.filter((r) => r.k === k).map((r) => r.n);
const give = (who: Person, h: string, chars: string[], k = key()) => call(who, "w_hand_give", W.guest, h, chars, k);
const reveal = (who: Person, h: string, char: string | null = P.one, room: string = R.open) => call(who, "w_hand_open", room, char, h, key());
const handRows = async () => (await sql`select character_id, handout_id, open from app.w_handouts order by 1, 2`).map((r) => ({ ...r }));
const learn = async (who: Person = "co", char: string = P.one) => (await good<GrowthView>(who, "w_growth", char, R.open)).learn.map((x) => `${x.place}:${x.name}:${x.n}`).sort();
const url = async (who: Person, f: string) => (await call(who, "file_url", { file: f })).ok;
const pic = (x: string, ref: string) => sql`insert into app.files (id, owner_id, state, world_id, w_ref, type, bytes, w, h, name, variants) values (${x}, null, 'w_mat', ${W.guest}, ${ref}, 'image/png', 100, 10, 10, '그림', ${["orig", "view", "thumb"]})`;
const setHp = (char: string, n: number) => sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${char}, ${W.guest}, ${n}, 0, 100, 0) on conflict (character_id) do update set hp = ${n}`;
const setActs = async (o: Record<string, number>) => setRules({ acts: { ...((await rules()).acts as object), ...o } });
const healOnce = (who: Person = "co", char: string = P.one, to: string = P.two) => call(who, "w_heal", R.open, char, "hp", to, 0, key());
/** 바뀐 것이 없나 */
async function no(r: () => Promise<unknown>, want: unknown, why: string): Promise<void> {
  const shot = async () => JSON.stringify([
    await sql`select * from app.w_handouts order by character_id, handout_id`, await sql`select * from app.w_dex order by character_id, kind, ref_id`, await sql`select id, body, card from app.w_messages order by 1`,
    await sql`select character_id, hp, acts from app.w_char_state order by 1`, await sql`select count(*)::int as n from app.notifications`,
  ]);
  const before = await shot();
  expect(await r(), why).toEqual(want);
  expect(await shot(), why).toBe(before);
}
const NO = expect.objectContaining({ ok: false });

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
  await sql`delete from realtime.messages`;
  await seedWorlds(sql);
  await seedPlay(sql);
  await seedState(sql);
  env.set();
  _setRollForTests((n, m) => n * m);
  process.env.WORLD_LAB = "1";
  await good("member1", "w_lab", R.open, "blocks", null, key());
  // 두 사람 모두 지금 R.open에 있는 것으로(주기의 카드가 나오는 방)
  for (const c of [P.one, P.two]) {
    await setHp(c, 100);
    await sql`update app.w_char_state set at_room = ${R.open} where character_id = ${c}`;
  }
});
/** 장소 연습실을 열고 이 방을 장터로 */
const placesLab = async () => {
  await good("member1", "w_lab", R.open, "places", null, key());
  const at = async (k: string) => (await sql`select id from app.w_places where world_id = ${W.guest} and data ->> 'lab_key' = ${k}`)[0]!.id as string;
  await sql`update app.w_rooms set place_id = ${await at("market")} where id = ${R.open}`;
  return at;
};
afterAll(async () => {
  env.clear();
  delete process.env.WORLD_LAB;
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const TESTS: Record<string, () => Promise<void>> = {
  P8: async () => {
    await addList("en-x", "enemy", "CANARY-DX 안 만난 적", { hp: 10, dex: "CANARY-DX 글" });
    await addList("it-x", "item", "CANARY-DX 안 얻은 것", { cat: "c1", d: "CANARY-DX" });
    await setRules({ dex: { info: "q", enemy: "q", item: "q", end: "q" } });
    await press("co2", E.info, P.two);
    // 못 얻은 것 = 수만 · 남이 얻은 것 = 0 · 누가 얻었나는 안 실림
    const a = await dex();
    expect(names(a.rows, "info")).toEqual([]);
    expect([a.all.info! >= 1, a.all.enemy! >= 2, a.all.item! > names(a.rows, "item").length]).toEqual([true, true, true]);
    expect(JSON.stringify(a)).not.toMatch(/CANARY-DX|연습 정보|두울|"who"|en-x|it-x/);
    // 숨김 = 수도 안 옴(엔딩의 전체 수만 늘)
    await setRules({ dex: { info: "hide", enemy: "hide", item: "hide", end: "hide" } });
    const b = await dex();
    expect([b.all, b.endAll >= 1]).toEqual([{ info: null, enemy: null, item: null }, true]);
    // 구경꾼 · 캐릭터를 안 고르면 수도 내용도 없음
    for (const who of ["guest", "co2"] as const) {
      const g = await dex(who, null);
      expect([g.rows, g.ends, g.all], who).toEqual([[], [], { info: null, enemy: null, item: null }]);
      expect(JSON.stringify(g), who).not.toMatch(/CANARY-DX/);
    }
    // GM 모드에는 모두 · 누가 얻었나
    const gm = await dex("member1", null, true);
    expect(gm.rows.find((r) => r.n === "연습 정보")!.who).toEqual(["두울"]);
    expect(gm.rows.some((r) => r.n.startsWith("CANARY-DX") && r.who!.length === 0)).toBe(true);
  },
  Y215: async () => {
    await setHp(P.two, 10);
    await setRules({ heal: HEAL_SET_0 });
    await setActs({ heal: 1 });
    expect((await healOnce()).ok).toBe(true);
    await no(() => healOnce(), stop("heal_none"), "다 씀");
    const left = async (who: Person) => ((await good<CharBag>(who, "w_bag", P.one)).acts ?? []).find((a) => a.k === "heal");
    expect([await left("co"), await left("member1")]).toEqual([{ k: "heal", left: 0, max: 1 }, { k: "heal", left: 0, max: 1 }]);
    expect(await call("co2", "w_bag", P.one)).toEqual(NONE);
    expect(JSON.stringify(await good<PlayView>("co2", "w_play", W.guest))).not.toMatch(/"heal","left"|"k":"heal"/);
    // 안 바뀌는 회복은 횟수도 그대로 · 횟수를 안 정한 세계는 끝이 없음
    await setActs({ heal: 2 });
    await setHp(P.two, 100);
    await no(() => healOnce(), stop("no_change"), "이미 가득");
    await setActs({ heal: 0 });
    await setHp(P.two, 1);
    for (let i = 0; i < 2; i++) expect((await healOnce()).ok).toBe(true);
  },
  Y216: async () => {
    await sql`update app.w_list_items set data = data || ${sql.json({ body: "CANARY-HO 글" })}, name = 'CANARY-HO', name_key = 'canary-ho' where id = ${await hand("self")}`;
    expect((await press("co", E.self, P.one)).ok).toBe(true);
    const ids = await sql`select id from app.w_messages where kind = 'handout'`;
    expect(ids.length).toBe(1);
    expect(hands(await msgs("co"))[0]).toMatchObject({ name: "CANARY-HO", sec: true, who: [{ n: "하나" }] });
    for (const who of ["member1", "member2"] as const) expect(hands(await msgs(who)), who).toHaveLength(1);
    for (const who of peopleOf(line("Y216"))) {
      expect(JSON.stringify(await msgs(who)), who).not.toMatch(/CANARY-HO|handout/);
      expect(JSON.stringify(await good(who, "w_play", W.guest)), who).not.toMatch(/CANARY-HO/);
      expect(JSON.stringify(await dex(who, who === "co2" ? P.two : null)), who).not.toMatch(/CANARY-HO/);
    }
    expect(JSON.stringify(await sql`select * from app.notifications`)).not.toMatch(/CANARY-HO/);
    if (live) for (const s of await sentAll(sql)) if (JSON.stringify(s).includes("CANARY-HO")) expect(s.topic).toMatch(/:(g|c:p-one)$/); // 실시간도 받은 사람 · GM의 통로로만
    // 표는 아무도 직접 못 읽음
    for (const t of ["w_dex", "w_handouts"]) await expect(sql.begin(async (tx) => { await tx`set local role app_reader`; return tx`select * from ${tx(`app.${t}`)}`; }), t).rejects.toThrow(/permission denied/);
    // 두 사람이 같이 받으면 줄도 따로 — 누가 같이 받았는지도 비밀
    expect((await give("member1", ids.length ? (await sql`select id from app.w_list_items where name = 'CANARY-HO'`)[0]!.id as string : "", [P.two])).ok).toBe(true);
    expect(JSON.stringify(hands(await msgs("co2")))).toMatch(/두울/);
    expect(JSON.stringify(hands(await msgs("co2")))).not.toMatch(/하나/);
    expect(JSON.stringify((await dex("co2", P.two)).rows)).not.toMatch(/하나/);
  },
  "Y216-pic": async () => {
    const h = await hand("self");
    await pic("f-ho", h);
    await sql`update app.w_list_items set data = data || ${sql.json({ pic: "f-ho" })} where id = ${h}`;
    for (const who of ["co", ...peopleOf(line("Y216-pic"))] as Person[]) expect(await url(who, "f-ho"), `${who} — 아직 아무도 안 받음`).toBe(false);
    await press("co", E.self, P.one);
    expect([await url("co", "f-ho"), await url("member1", "f-ho")]).toEqual([true, true]);
    for (const who of peopleOf(line("Y216-pic"))) expect(await url(who, "f-ho"), who).toBe(false);
    // 대화방의 줄이 지워져도 받은 사람의 도감에는 그림이 남음
    await sql`delete from app.w_messages where kind = 'handout'`;
    expect([await url("co", "f-ho"), await url("co2", "f-ho")]).toEqual([true, false]);
    expect(await reveal("co", h)).toEqual(DONE);
    for (const who of ["co2", "guest"] as const) expect(await url(who, "f-ho"), who).toBe(true);
    // 적 · 아이템의 그림은 얻은 사람에게만
    await addList("en-pic", "enemy", "그림 적", { hp: 1, pic: "f-en" });
    await pic("f-en", "en-pic");
    expect(await url("co", "f-en")).toBe(false);
    await sql`insert into app.w_dex (world_id, character_id, kind, ref_id) values (${W.guest}, ${P.one}, 'enemy', 'en-pic')`;
    expect([await url("co", "f-en"), await url("co2", "f-en"), await url("guest", "f-en")]).toEqual([true, false, false]);
  },
  Y217: async () => {
    const [self, flag, all] = [await hand("self"), await hand("flag"), await hand("all")];
    await no(() => reveal("co", self), stop("hand_gone"), "안 받음");
    await press("co", E.self, P.one);
    await press("co", E.flag, P.one);
    await press("co", E.all, P.one);
    await no(() => reveal("co", flag), stop("hand_self"), "본인 공개가 꺼짐");
    await no(() => reveal("co", all), stop("hand_open"), "이미 공개");
    await no(() => reveal("co2", self, P.two), stop("hand_gone"), "남이 받은 것");
    for (const who of ["co2", "guest", "member1", "owner"] as const) await no(() => reveal(who, self, P.one), NO, `${who} — 남의 캐릭터로`);
    for (const who of ["co", "co2", "guest", "owner"] as const) await no(() => reveal(who, self, null), NO, `${who} — GM으로`);
    await no(() => reveal("co", self, P.one, R.gm), stop("not_in_room"), "그 방에 없음");
    // 됨 — 카드는 방 전체에 · 도감에는 세계 모두
    expect(await reveal("co", self)).toEqual(DONE);
    expect(hands(await msgs("guest")).filter((c) => c.shown)).toMatchObject([{ id: self, sec: false, who: [{ n: "하나" }] }]);
    for (const who of ["co2", "guest"] as const) expect(names((await dex(who, null)).rows, "ho"), who).toContain(H.self);
    await no(() => reveal("co", self), stop("hand_open"), "두 번");
  },
  Y218: async () => {
    const h = await hand("self");
    for (const who of peopleOf(line("Y218"))) await no(() => call(who, "w_hand_who", W.guest, h), NO, who);
    await press("co", E.self, P.one);
    expect(await good<HandWho>("member2", "w_hand_who", W.guest, h)).toMatchObject({ n: H.self, open: "never", chars: [{ n: "하나", had: true }, { n: "두울", had: false }] });
    expect(await call("member1", "w_hand_who", W.closed, h), "다른 세계의 번호로").toEqual(expect.objectContaining({ ok: false }));
  },
  "Y218-give": async () => {
    const h = await hand("self");
    for (const who of peopleOf(line("Y218-give"))) await no(() => give(who, h, [P.two]), NO, who);
    for (const [why, c] of [["다른 세계", P.shut], ["사망", P.dead], ["없음", "no-such"]] as const) await no(() => give("member1", h, [P.two, c]), stop("target_gone"), why);
    await sql`update app.w_list_items set hidden = true where id = ${h}`;
    await no(() => give("member1", h, [P.two]), stop("hand_gone"), "숨김");
    await sql`update app.w_list_items set hidden = false, draft = true where id = ${h}`;
    await no(() => give("member1", h, [P.two]), stop("hand_gone"), "덜 채움");
    await sql`update app.w_list_items set draft = false where id = ${h}`;
    const band = await listOf("item", "연습 붕대").catch(() => "b-none");
    await no(() => give("member1", band, [P.two]), stop("hand_gone"), "핸드아웃이 아닌 것");
    for (const bad of [[], [5], [""], "p-two", Array.from({ length: 101 }, (_, i) => `p${i}`)]) await no(() => call("member1", "w_hand_give", W.guest, h, bad, key()), expect.objectContaining({ ok: false, error: "invalid" }), JSON.stringify(bad).slice(0, 30));
    await setSys({ handout: false });
    await no(() => give("member1", h, [P.two]), stop("dex_off"), "꺼진 시스템");
    await setSys({ handout: true });
    // 됨 — 이미 받은 사람은 건너뜀 · 지금 있는 방에 카드 · 알림에는 이름과 내용이 없음
    await press("co", E.self, P.one);
    await sql`update app.w_list_items set data = data || ${sql.json({ body: "CANARY-HO" })} where id = ${h}`;
    expect(await give("member1", h, [P.one, P.two])).toEqual({ ok: true, data: { n: 1 } });
    expect((await handRows()).length).toBe(2);
    expect((await sql`select to_id, kind from app.notifications`).map((r) => ({ ...r }))).toEqual([{ to_id: PERSON_ID.co2, kind: "w_hand" }]);
    expect(JSON.stringify(await sql`select * from app.notifications`)).not.toMatch(/CANARY-HO|쪽지|두울/);
  },
  Y219: async () => {
    await press("co", E.self, P.one);
    await press("co", E.info, P.one);
    for (const who of peopleOf(line("Y219"))) {
      expect(await call(who, "w_dex", W.guest, P.one, false), who).toEqual(who === "member1" ? expect.objectContaining({ ok: true }) : NONE);
      if (who !== "member1") expect(await call(who, "w_dex", W.guest, P.one, true), `${who} — GM 모드`).toEqual(NO);
    }
    expect(await call("co2", "w_dex", W.guest, P.one, false)).toEqual(await call("co2", "w_dex", W.guest, "no-such", false));
    for (const who of ["guest", "co2", "owner"] as const) {
      const g = await dex(who, null);
      expect([g.char, g.gm, g.rows, g.ends, g.lore.t.length > 0], who).toEqual([null, false, [], [], true]);
    }
    expect(names((await dex()).rows, "ho")).toEqual([H.self]);
    // 꺼진 시스템 · 준비 중인 세계
    await setSys({ dex: false, endings: false });
    expect(await call("co", "w_dex", W.guest, P.one, false)).toEqual(stop("dex_off"));
  },
  Y220: async () => {
    const at = await placesLab();
    const seen = (who: Person = "co", char: string = P.one, mpc: string | null = null) => call(who, "w_learn_seen", R.open, char, mpc);
    for (const who of peopleOf(line("Y220"))) await no(() => seen(who), NO, who);
    await no(() => seen("member1"), NO, "GM도 남의 캐릭터로는");
    await no(() => seen("co", P.one, "no-such"), NO, "없는 MPC");
    expect(await learn()).toEqual([]);
    // 지금 방(장터)에서 보이는 훈련만 — 안 가 본 쉼터의 훈련은 이름도 없음
    expect(await seen()).toEqual(DONE);
    expect(await learn()).toEqual(["장터:눈썰미를 기른다:1"]);
    expect(await learn("co2", P.two)).toEqual([]);
    await sql`update app.w_rooms set place_id = ${await at("rest")} where id = ${R.open}`;
    await seen();
    expect(await learn()).toEqual(["쉼터:쉼터 앞을 달린다:1", "장터:눈썰미를 기른다:1"]);
    // 숨긴 진입은 안 적힘 · 나중에 이름이 바뀌어도 마지막으로 본 모습 그대로
    await sql`delete from app.w_dex`;
    const flag = (await sql`select id from app.w_flag_defs where world_id = ${W.guest} order by id limit 1`)[0]!.id as string;
    await sql`update app.w_entries set data = data || ${sql.json({ conds: [{ what: "flag", name: flag, st: "on", cmp: "eq", val: 0 }], hide: "hide", lock: "" })} where name = '쉼터 앞을 달린다'`;
    await seen();
    expect(await learn()).toEqual([]);
    await sql`update app.w_entries set data = data || ${sql.json({ conds: [] })} where name = '쉼터 앞을 달린다'`;
    await seen();
    await sql`update app.w_entries set name = 'CANARY-NEW' where name = '쉼터 앞을 달린다'`;
    expect(await learn()).toEqual(["쉼터:쉼터 앞을 달린다:1"]);
  },
  R65: async () => {
    await setRules({ heal: HEAL_SET_0 });
    await setActs({ heal: 1 });
    await setHp(P.two, 1);
    const both = await Promise.all([healOnce(), healOnce()]);
    expect(both.map((r) => r.ok).sort()).toEqual([false, true]);
    expect(both.find((r) => !r.ok)).toEqual(stop("heal_none"));
    expect((await sql`select acts from app.w_char_state where character_id = ${P.one}`)[0]!.acts).toEqual({ heal: 1 });
  },
  R66: async () => {
    const h = await hand("self");
    const got = await Promise.all([give("member1", h, [P.one]), give("member2", h, [P.one])]);
    expect(got.map((r) => (r.data as { n: number }).n).sort()).toEqual([0, 1]);
    expect([(await handRows()).length, hands(await msgs("co")).length]).toEqual([1, 1]);
    const open = await Promise.all([reveal("co", h), reveal("member1", h, null)]);
    expect(open.map((r) => r.ok).sort()).toEqual([false, true]);
    expect(hands(await msgs("co2"))).toHaveLength(1);
  },
};

describe("정답지(W10-①-가)", () => {
  it("새 줄마다 해 보는 일이 있어요", () => expect(Object.keys(TESTS).sort()).toEqual(SHEET.filter((l) => l.since === "W10-1").map((l) => l.id).sort()));
  for (const [id, run] of Object.entries(TESTS)) it(`${id} ${line(id)?.say ?? ""}`, run);
});

describe("얻기와 도감", () => {
  it("정보 — 카드는 방 전체에 · 도감에 글과 얻은 곳 · 두 번 얻어도 하나(카드는 처음만)", async () => {
    expect((await press("co", E.info, P.one)).ok).toBe(true);
    const c = (await msgs("guest")).flatMap((l) => (l.flow?.t === "info" ? [l.flow] : []));
    expect(c).toMatchObject([{ name: "연습 정보", who: [{ n: "하나" }] }]);
    const r = (await dex()).rows.find((x) => x.k === "info")!;
    expect(r).toMatchObject({ n: "연습 정보", b: expect.stringContaining("도감에 남아요"), day: 1 });
    await press("co", E.info, P.one);
    expect(names((await dex()).rows, "info")).toEqual(["연습 정보"]);
    expect((await msgs("co")).filter((l) => l.flow?.t === "info")).toHaveLength(1);
  });
  it("아이템 — 가방에 들어온 길과 상관없이 적히고 · 다 써도 남아요 · 목록에서 지우면 도감에서도", async () => {
    const before = names((await dex()).rows, "item");
    await addList("it-new", "item", "새 물건", { cat: "c1", d: "설명" });
    await addBag(sql, "b-new", P.one, "it-new", { n: 2, ord: 90 });
    expect((await dex()).rows.find((r) => r.n === "새 물건")).toMatchObject({ have: 2, b: "설명" });
    await sql`delete from app.w_inventory where id = 'b-new'`;
    expect((await dex()).rows.find((r) => r.n === "새 물건")).toMatchObject({ have: 0 });
    await sql`delete from app.w_list_items where id = 'it-new'`;
    expect(names((await dex()).rows, "item")).toEqual(before);
    expect((await sql`select 1 from app.w_dex where ref_id = 'it-new'`).length).toBe(0);
  });
  it("적 — 만나면 적히고 물리친 수가 쌓여요 · 체력과 공격은 안 와요", async () => {
    const id = (await sql`select id, name from app.w_list_items where world_id = ${W.guest} and kind = 'enemy' order by ord limit 1`)[0]!;
    await sql`update app.w_entries set data = ${sql.json({ blocks: [{ id: "bt9", t: "battle", v: { foes: [{ n: id.id, c: "2" }], fstat: "", fdc: 0, intro: "" }, br: [] }] } as never)} where id = ${await entryOf(E.info)}`;
    await sql`update app.w_list_items set data = data || ${sql.json({ hp: 1, dex: "도감 글" })} where id = ${id.id as string}`;
    await press("co", E.info, P.one);
    expect((await dex()).rows.find((r) => r.k === "enemy")).toMatchObject({ n: id.name, b: "도감 글", kill: 0 });
    for (let i = 1; i <= 3; i++) {
      const run = (await sql`select data from app.w_runs where room_id = ${R.open}`)[0]?.data as { wait?: { round?: number } } | undefined;
      if (!run) break;
      await call("co", "w_answer", R.open, "bt9", { t: "battle", round: run.wait?.round ?? i, a: { t: "hit", foe: null } }, P.one, key());
      await call("co2", "w_answer", R.open, "bt9", { t: "battle", round: run.wait?.round ?? i, a: { t: "hit", foe: null } }, P.two, key());
    }
    const r = (await dex()).rows.find((x) => x.k === "enemy")!;
    expect(r.kill).toBeGreaterThan(0);
    expect(Object.keys(r).sort()).not.toContain("hp");
    expect(JSON.stringify(r)).not.toMatch(/"hp"|"atk"/);
  });
  it("플래그가 켜지면 비밀 핸드아웃이 저절로 공개 · 꺼도 그대로 · 아무도 안 받은 것은 안 나와요", async () => {
    await press("co", E.open, P.one);
    expect(names((await dex("guest", null)).rows, "ho")).toEqual([]);
    expect((await press("co", E.flag, P.one)).ok).toBe(true);
    expect(hands(await msgs("co2"))).toEqual([]);
    await press("co2", E.open, P.two);
    expect((await msgs("guest")).some((l) => l.text === `비밀 핸드아웃 "${H.flag}" 모두에게 공개됨`)).toBe(true);
    expect((await dex("guest", null)).rows.find((r) => r.k === "ho")).toMatchObject({ n: H.flag, sec: false });
    await sql`delete from app.w_flag_values`;
    expect(names((await dex("guest", null)).rows, "ho")).toEqual([H.flag]);
  });
  it("GM 도구로 플래그를 켜도 공개돼요", async () => {
    await press("co", E.flag, P.one);
    const flag = (await sql`select id from app.w_flag_defs where world_id = ${W.guest} and name = '연습 공개'`)[0]!.id as string;
    await good("member1", "w_tool_save", W.guest, { puts: [{ k: "flag", at: "", x: flag, was: false, to: true }], many: [], why: "", tell: true }, key());
    expect(names((await dex("guest", null)).rows, "ho")).toEqual([H.flag]);
    expect((await msgs("guest")).some((l) => l.text.includes("모두에게 공개됨")), "어느 방의 일이 아니라서 줄은 없어요").toBe(false);
  });
  it("사망해도 그 캐릭터가 받은 비밀은 주인이 계속 봐요(공개하기만 못 해요) · 받은 사람이 있는 핸드아웃은 못 지워요", async () => {
    await press("co", E.self, P.one);
    await sql`update app.w_characters set body = 'dead' where id = ${P.one}`;
    expect(hands(await msgs("co"))).toHaveLength(1);
    const r = (await dex()).rows.find((x) => x.k === "ho")!;
    expect([r.n, r.sec, r.can]).toEqual([H.self, true, false]);
    await no(async () => reveal("co", r.id), stop("char_dead"), "사망");
    const open = (await good<{ kind: string }>("member1", "w_list_open", W.guest, r.id)) as Record<string, unknown>;
    const gone = await call("member1", "w_list_save", W.guest, { items: [{ ...((open.item as object | undefined) ?? open), del: true }], cfg: {} }, key());
    expect(JSON.stringify(gone)).not.toContain('"saved":true');
    expect((await sql`select 1 from app.w_list_items where id = ${r.id}`).length).toBe(1);
  });
  it("방에 없는 캐릭터에게 주면 도감과 알림만 · 줄은 어디에도 없어요", async () => {
    await sql`delete from app.w_room_chars where character_id = ${P.two}`;
    const n = Number((await sql`select count(*)::int as n from app.w_messages`)[0]!.n);
    expect(await give("member1", await hand("all"), [P.two])).toEqual({ ok: true, data: { n: 1 } });
    expect(Number((await sql`select count(*)::int as n from app.w_messages`)[0]!.n)).toBe(n);
    expect(names((await dex("co2", P.two)).rows, "ho")).toEqual([H.all]);
  });
  it("세계에서 나가면 도감과 받은 핸드아웃이 같이 사라져요 · 같은 번호표로 두 번은 한 번", async () => {
    const [h, k] = [await hand("self"), key()];
    expect([await give("member1", h, [P.one], k), await give("member1", h, [P.one], k)]).toEqual([{ ok: true, data: { n: 1 } }, { ok: true, data: { n: 1 } }]);
    expect((await handRows()).length).toBe(1);
    await addRoom(sql, "r-dx", "다른 방", { made_by: PERSON_ID.co!, chars: [P.one] });
    expect((await call("co", "w_leave", W.guest, key())).ok).toBe(true);
    expect([(await sql`select 1 from app.w_handouts where character_id = ${P.one}`).length, (await sql`select 1 from app.w_dex where character_id = ${P.one}`).length]).toEqual([0, 0]);
  });
  it("훈련을 하면 배울 곳에 지난번 결과가 남아요", async () => {
    await placesLab();
    await call("co", "w_learn_seen", R.open, P.one, null);
    const e = (await good<EntryView>("co", "w_entries", R.open)).chips[P.one]!.find((c) => c.name === "눈썰미를 기른다")!;
    expect(await call("co", "w_press", R.open, e.id, P.one, 1, key())).toMatchObject({ ok: true });
    expect((await good<GrowthView>("co", "w_growth", P.one, R.open)).learn.find((x) => x.name === "눈썰미를 기른다")!.up).not.toBe("");
  });
});

describe("홈 백업 — 도감 · 받은 핸드아웃", () => {
  it("들어가고 되돌아와요(처음 얻은 때와 곳까지) · 틀린 줄은 버려요 · 글은 다시 읽은 모양", async () => {
    await press("co", E.info, P.one);
    await press("co", E.self, P.one);
    await reveal("co", await hand("self"));
    await sql`update app.w_dex set at = '2026-01-02T03:04:05Z', place = '옛 집', day = 7 where character_id = ${P.one}`;
    await sql`insert into app.w_dex (world_id, character_id, kind, ref_id, n) values (${W.guest}, ${P.one}, 'enemy', ${(await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = 'enemy' limit 1`)[0]!.id as string}, 3)`;
    const all = (q: TransactionSql | typeof sql) => q`select character_id, kind, ref_id, n, place, day, data, at from app.w_dex order by 1, 2, 3`.then((l) => l.map((r) => ({ ...r })));
    const got = (q: TransactionSql | typeof sql) => q`select character_id, handout_id, open, place, day, at from app.w_handouts order by 1, 2`.then((l) => l.map((r) => ({ ...r })));
    const [d0, h0] = [await all(sql), await got(sql)];
    expect([d0.some((r) => r.kind === "item"), h0.length]).toEqual([true, 1]);
    const cut = (await sql.begin("isolation level repeatable read read only", (tx) => takeSnapshot(tx))) as unknown as { data: Record<string, Record<string, unknown>[]> };
    const cols = await tableCols(sql);
    const run = async (data: typeof cut.data, see: (tx: TransactionSql) => Promise<void>, how: "replace" | "merge" = "replace") => {
      const picked = pickBackup(JSON.parse(JSON.stringify(data)), cols, true)!;
      await rolledBack(sql, async (tx) => {
        if (how === "merge") await tx`delete from app.w_worlds where id = ${W.guest}`;
        await applyBackup({ tx, store: () => memoryStore(), afterCommit: () => {} }, picked, { mode: how, same: true, viewer: { ...GUEST, id: PERSON_ID.owner, role: "owner" as const }, uploads: new Map(), now: new Date(), cols });
        await see(tx);
      });
      return picked.skipped;
    };
    for (const how of ["replace", "merge"] as const) expect(await run(cut.data, async (tx) => { expect(await all(tx)).toEqual(d0); expect(await got(tx)).toEqual(h0); }, how), how).toBe(0);
    // 옛 백업(도감이 없던 때)도 들어와요 — 도감은 가진 물건으로 채워져요
    const old = JSON.parse(JSON.stringify(cut.data)) as typeof cut.data;
    delete old.w_dex;
    delete old.w_handouts;
    for (const e of old.w_endings ?? []) { delete e.day; delete e.place; }
    await run(old, async (tx) => expect([(await got(tx)).length, (await all(tx)).every((r) => r.kind === "item")]).toEqual([0, true]));
    const bad = JSON.parse(JSON.stringify(cut.data)) as typeof cut.data;
    const info = bad.w_dex!.find((r) => r.kind === "info")!;
    const foe = bad.w_dex!.find((r) => r.kind === "enemy")!;
    bad.w_dex = [
      { ...info, data: { ...(info.data as object), hack: 1 } }, { ...info, ref_id: "모르는 종류", kind: "hack" }, { ...info, ref_id: "제목 없음", data: { b: "글" } }, { ...foe, ref_id: "no-such" }, { ...foe, character_id: P.shut }, { ...foe, n: -1 },
    ];
    bad.w_handouts = [{ ...bad.w_handouts![0]!, character_id: P.shut }, { ...bad.w_handouts![0]!, handout_id: "no-such" }];
    await run(bad, async (tx) => {
      const l = (await all(tx)).filter((r) => r.kind !== "item");
      expect(l.map((r) => [r.kind, Object.keys(r.data as object).sort()])).toEqual([["info", ["b", "t"]]]);
      expect(await got(tx)).toEqual([]);
    });
  });
});
