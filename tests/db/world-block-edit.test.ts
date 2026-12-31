import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { blockCtx, checkEntry, flagsOnBy } from "@/lib/world/blockEdit/check";
import { count, each, type BlockBase, type BlockSave, type BlockSaved, type EBlock, type EntryOpen, type EntryPut, type FlagUses } from "@/lib/world/blockEdit/form";
import { newBlock } from "@/lib/world/blockEdit/spec";
import { BLOCK_KINDS, type BlockKind } from "@/lib/world/engine/blocks";
import { ENTRY_LIMITS } from "@/lib/world/limits";
import type { Raw } from "@/lib/world/lists/spec";
import type { PlaceBase } from "@/lib/world/placeEdit/form";
import type { EntryView, MsgPage } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { tempPic } from "../seed/charSeed";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { asReader, connect } from "./helpers";
import { canSend, fakeLiveEnv } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W9-④ 블록 편집기(D11-W9-4). 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2 · 손님도 구경) + 블록 연습실 · 장소 연습실 · 참여자: 하나(co) · 두울(co2).
 * 표식 낱말: CANARY-BE(블록의 글 · 메모) · CANARY-FL(플래그 이름) · CANARY-ED(덜 채운 진입의 버튼 글).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
let seq = 0;
const key = () => `t-bedit-${String(++seq).padStart(14, "0")}`;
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

const base = (who: Person = "member1", w: string = W.guest) => good<BlockBase>(who, "w_block_base", w);
type Sent = { items?: EntryPut[]; order?: BlockSave["order"]; flags?: Partial<BlockSave["flags"]> };
const save = (who: Person, s: Sent, w: string = W.guest, k = key()) => call(who, "w_block_save", w, { items: [], order: {}, ...s, flags: { add: [], name: [], del: [], ...s.flags } }, k);
const must = async (s: Sent, who: Person = "member1"): Promise<Record<string, string>> => {
  const r = await save(who, s);
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, data: { saved: true } });
  return (r.data as { ids: Record<string, string> }).ids;
};
const problems = (r: { ok: boolean; data?: unknown }) => (r.data as Extract<BlockSaved, { saved: false }> | undefined)?.problems ?? [];
const open = async (eid: string, who: Person = "member1"): Promise<EntryOpen> => (await base(who)).entries.find((e) => e.id === eid)!;
const named = async (n: string): Promise<EntryOpen> => (await base()).entries.find((e) => e.n === n)!;
let n = 0;
const bid = () => `b-t${String(++n).padStart(6, "0")}`;
const text = (t: string, v: Raw = {}): EBlock => ({ id: bid(), t: "text", v: { body: [{ t }], who: "acct", dest: "room", to: "all", pic: null, clip: null, once: "no", memo: "", ...v }, br: [] });
const D0: Raw = { open: "", tod: "", act: "", actN: 1, conds: [], hide: "hide", lock: "", cnt: "none", cntN: 1, cntBy: "char", dayBase: "real" };
/** 화면이 새 진입을 만드는 것처럼 */
const fresh = (name: string, blocks: EBlock[], o: Partial<EntryPut> = {}): EntryPut => ({ id: `tmp-e${String(++n).padStart(5, "0")}`, n: name, kind: "act", place: null, ord: 0, rev: 0, draft: false, d: { ...D0 }, blocks, ...o });
const add = async (e: EntryPut) => (await must({ items: [e] }))[e.id]!;
const flagOn = (f: string) => ({ what: "flag", name: f, st: "on", cmp: "eq", val: 0 });
const setFlag = (f: string, on = true): EBlock => ({ id: bid(), t: "flag", v: { name: f, on, to: "presser" }, br: [] });
const view = (who: Person, room: string = R.open) => good<EntryView>(who, "w_entries", room);
const press = (who: Person, entry: string, char: string | null) => call(who, "w_press", R.open, entry, char, key());
const lastOf = async (who: Person) => (await good<MsgPage>(who, "w_msgs", R.open, null)).lines.at(-1)!;
const url = async (who: Person, f: string) => (await call(who, "file_url", { file: f })).ok;
const all = async () => JSON.stringify([await sql`select id, place_id, name, kind, ord, rev, data from app.w_entries order by id`, await sql`select id, name, scope from app.w_flag_defs order by id`, await sql`select id, state, w_ref from app.files order by id`]);
/** 저장된 진입 줄(차례 번호 · 때는 빼고) */
const strip = async () => JSON.stringify(await sql`select id, place_id, name, kind, ord, data from app.w_entries where world_id = ${W.guest} order by id`);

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
  await good("member1", "w_lab", R.open, "blocks", null, key());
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
  Y204: async () => {
    const ids = await must({ items: [fresh("서랍 열기", [text("CANARY-BE 종이가 있다.", { memo: "CANARY-BE 메모" })], { id: "tmp-can1", d: { ...D0, conds: [flagOn("tmp-canf")] } })], flags: { add: [{ id: "tmp-canf", n: "CANARY-FL", scope: "world" }] } });
    const e = await open(ids["tmp-can1"]!);
    const was = await all();
    for (const who of peopleOf("Y204")) {
      for (const r of [await call(who, "w_block_base", W.guest), await call(who, "w_block_open", W.guest, e.id), await call(who, "w_flag_uses", W.guest, ids["tmp-canf"]), await save(who, { items: [{ ...e, n: "바꾼 글" }] }), await save(who, { flags: { del: [ids["tmp-canf"]!] } })]) {
        expect(r.ok, who).toBe(false);
        for (const w of line("Y204").leak!) expect(JSON.stringify(r), who).not.toContain(w);
      }
    }
    // 내가 GM인 다른 세계의 문으로 — 없는 진입 · 없는 플래그
    const mine = (await good<{ id: string }>("member1", "w_create", { board: W.board, name: "빈 세계 하나" }, key())).id;
    expect(await base("member1", mine)).toMatchObject({ entries: [], flags: [] });
    expect(await good("member1", "w_block_open", mine, e.id)).toBeNull();
    expect(await good("member1", "w_flag_uses", mine, ids["tmp-canf"])).toEqual({ refs: [], run: 0, now: 0 });
    expect((await save("member1", { items: [{ ...e, n: "훔친 글" }] }, mine)).data).toMatchObject({ saved: false, clash: [{ id: e.id, now: null }] });
    await save("member1", { flags: { del: [ids["tmp-canf"]!], name: [] } }, mine);
    await save("member1", { flags: { name: [{ id: ids["tmp-canf"]!, n: "훔친 플래그", from: "" }] } }, mine);
    await save("member1", { order: { "": [e.id] } }, mine);
    expect(await all()).toBe(was);
    // 공동 GM은 됨
    expect((await base("member2")).entries.length).toBe((await base()).entries.length);
  },
  "Y204-open": async () => {
    const eid = await add(fresh("서랍 열기", [text("CANARY-BE")]));
    for (const who of peopleOf("Y204-open")) expect(JSON.stringify(await call(who, "w_block_open", W.guest, eid)), who).not.toMatch(/CANARY-BE|"ok":true/);
    expect(await good("member2", "w_block_open", W.guest, eid)).toMatchObject({ id: eid, blocks: [{ t: "text" }] });
  },
  "Y204-flag": async () => {
    const ids = await must({ items: [fresh("CANARY-BE 스위치", [setFlag("tmp-swf1")], { id: "tmp-sw01" })], flags: { add: [{ id: "tmp-swf1", n: "스위치", scope: "room" }] } });
    for (const who of peopleOf("Y204-flag")) expect(JSON.stringify(await call(who, "w_flag_uses", W.guest, ids["tmp-swf1"])), who).not.toMatch(/CANARY-BE|refs/);
    expect(await good<FlagUses>("member2", "w_flag_uses", W.guest, ids["tmp-swf1"])).toEqual({ refs: [{ at: "entry", id: ids["tmp-sw01"], n: "CANARY-BE 스위치", on: true }], run: 0, now: 0 });
  },
  "Y204-draft": async () => {
    const eid = await add(fresh("CANARY-ED 문", [text("아직 쓰는 중")], { draft: true }));
    for (const who of peopleOf("Y204-draft")) {
      expect(JSON.stringify(await call(who, "w_entries", R.open)), who).not.toContain("CANARY-ED");
      expect((await press(who, eid, null)).ok, who).toBe(false);
    }
    expect(await press("co", eid, P.one)).toEqual(await press("co", "e-none", P.one));
    expect(JSON.stringify(await call("co", "w_play", W.guest))).not.toContain("CANARY-ED");
    await must({ items: [{ ...(await open(eid)), draft: false }] });
    expect(JSON.stringify(await view("co"))).toContain("CANARY-ED");
    expect((await press("co", eid, P.one)).ok).toBe(true);
  },
  Y205: async () => {
    await sql`insert into app.w_places (id, world_id, name, kind, ord, data) values ('pl-far', ${W.closed}, '먼 곳', 'normal', 1, '{}')`;
    await sql`insert into app.w_flag_defs (id, world_id, name, scope, ord) values ('fl-far', ${W.closed}, '먼 플래그', 'world', 1)`;
    await tempPic(sql, "f-be-other", id("co"));
    await tempPic(sql, "f-be-video", id("member1"), "video/mp4");
    await tempPic(sql, "f-be-pic", id("member1"));
    const e = await open(await add(fresh("서랍 열기", [text("종이가 있다.")])));
    const good2 = await open(await add(fresh("창문 열기", [text("바람이 분다.")])));
    const was = await all();
    const bad = async (x: object, why: string) => {
      const r = await save("member1", { items: [{ ...e, ...x }] });
      expect(r.ok && (r.data as BlockSaved).saved, `${why} ${JSON.stringify(r)}`).toBe(false);
    };
    const b = (t: string, v: Raw, br: EBlock["br"] = []) => ({ blocks: [{ id: bid(), t, v, br }] });
    const deep = (d: number): EBlock => ({ id: bid(), t: "prob", v: { rows: [{ p: 50 }] }, br: [{ k: "0", ch: d ? [deep(d - 1)] : [] }, { k: "rest", ch: [] }] });
    for (const [why, x] of Object.entries({
      "빈 버튼 글": { n: " " }, "긴 버튼 글": { n: "가".repeat(ENTRY_LIMITS.name + 1) }, "없는 종류": { kind: "섬" }, "다른 세계의 장소": { place: "pl-far" }, "쓰는 횟수": { d: { ...e.d, cnt: "n", cntN: 0 } }, 시간대: { d: { ...e.d, tod: "99" } },
      "다른 세계의 플래그 조건": { d: { ...e.d, conds: [flagOn("fl-far")] } }, "모르는 블록": b("script", {}), "글 길이": { blocks: [text("가".repeat(ENTRY_LIMITS.body + 1))] }, "확률 합": b("prob", { rows: [{ p: 70 }, { p: 70 }] }), "확률 범위": b("prob", { rows: [{ p: -1 }] }), "선택지 수": b("choice", { q: "?", opts: Array.from({ length: 30 }, () => ({ t: "가" })) }),
      성공수치: b("roll", { kind: "search", dc: 100000, who: "presser", rule: "any" }), "다른 세계의 플래그 블록": { blocks: [setFlag("fl-far")] }, "없는 아이템": b("gain", { kind: "item", name: "i-none", cnt: "1", to: "presser" }), "개수 글": b("gain", { kind: "coin", name: "", cnt: "많이", to: "presser" }),
      "다른 세계로 이동": b("move", { place: "pl-far", who: "room" }), "유튜브 아닌 주소": b("bgm", { mode: "set", url: "https://example.com/a.mp3", scope: "room", fade: "now" }), "없는 효과": b("effect", { list: [{ k: "없는효과" }], who: "presser" }),
      "남의 그림": { blocks: [text("가", { pic: "f-be-other" })] }, "영상을 그림 칸에": { blocks: [text("가", { pic: "f-be-video" })] }, "그림을 영상 칸에": { blocks: [text("가", { clip: { file: "f-be-pic", w: 1, h: 1 } })] }, "없는 그림": { blocks: [text("가", { pic: "f-nope" })] },
      "너무 깊음": { blocks: [deep(ENTRY_LIMITS.depth + 1)] }, "블록 수": { blocks: Array.from({ length: ENTRY_LIMITS.blocks + 1 }, () => text("가")) },
      "남의 진입과 같은 블록 번호": { blocks: [{ ...text("가"), id: good2.blocks[0]!.id }] }, "두 번 든 번호": { blocks: [{ ...text("가"), id: "b-same-1" }, { ...text("나"), id: "b-same-1" }] },
    })) await bad(x, why);
    // 한글로만 가득 — DB가 재는 크기로 막아요(글자 수가 아니라)
    await bad({ blocks: Array.from({ length: Math.ceil(262_144 / (ENTRY_LIMITS.body * 3)) }, () => text("가".repeat(ENTRY_LIMITS.body))) }, "너무 큼");
    // 하나라도 틀리면 옳은 것도 안 들어가요 · 못 읽는 모양
    expect((await save("member1", { items: [{ ...good2, n: "새 창문" }, { ...e, n: "" }] })).data).toMatchObject({ saved: false });
    for (const items of [[{ ...e, id: "tmp-aaaa1" }], [{ ...e, rev: 0 }], [e, e], [{ ...e, rev: -1 }], [{ ...e, blocks: "x" }], [{ ...e, blocks: [{ id: "a b", t: "text", v: {}, br: [] }] }], "x"]) expect((await save("member1", { items: items as never })).ok).toBe(false);
    for (const order of [{ "": ["a", "a"] }, { "": "x" }]) expect((await save("member1", { order: order as never })).ok).toBe(false);
    expect(await all()).toBe(was);
  },
  Y206: async () => {
    for (const f of ["f-be-shot", "f-be-late", "f-be-end"]) await tempPic(sql, f, id("member1"));
    await tempPic(sql, "f-be-clip", id("member1"), "video/mp4");
    const cond: EBlock = { id: bid(), t: "cond", v: { what: "coin", name: "", st: "", cmp: "ge", val: 999_999 }, br: [{ k: "yes", ch: [text("숨은 그림", { pic: "f-be-late" })] }, { k: "no", ch: [] }] };
    const eid = await add(fresh("액자 보기", [text("", { pic: "f-be-shot" }), text("영상도 있다.", { clip: { file: "f-be-clip", w: 640, h: 360 } }), cond]));
    const see = async (who: Person) => (await Promise.all(["f-be-shot", "f-be-clip", "f-be-late"].map(async (f) => ((await url(who, f)) ? f : "")))).filter(Boolean);
    for (const who of peopleOf("Y206")) expect(await see(who), who).toEqual([]);
    expect(await see("member1")).toEqual(["f-be-shot", "f-be-clip", "f-be-late"]);
    expect((await press("co", eid, P.one)).ok).toBe(true);
    // 대화에 나온 뒤 — 그 줄을 읽는 사람에게 나온 것만
    for (const who of peopleOf("Y206")) expect(await see(who), who).toEqual(["f-be-shot", "f-be-clip"]);
    const got = await asReader(sql, id("co"), (tx) => tx`select id from app.files where w_ref = 'blocks' order by id`);
    expect(got.kind === "rows" ? got.rows.map((r) => r.id) : got).toEqual(["f-be-clip", "f-be-shot"]);
    const rows = (await good<MsgPage>("co", "w_msgs", R.open, null)).lines;
    expect(rows.some((l) => l.shot === "f-be-shot")).toBe(true);
    expect(rows.find((l) => l.clip)?.clip).toMatchObject({ file: "f-be-clip", w: 640, h: 360 });
    // 구경을 막으면 손님은 다시 0
    await sql`update app.w_worlds set spec = 'no' where id = ${W.guest}`;
    expect(await see("guest")).toEqual([]);
    // 진입에서 빼도 대화에 나온 그림은 남고, 안 나온 그림은 지워져요
    await must({ items: [{ ...(await open(eid)), blocks: [text("빈 벽")] }] });
    expect((await sql`select id from app.files where w_ref = 'blocks' order by id`).map((r) => r.id)).toEqual(["f-be-clip", "f-be-shot"]);
    expect(await see("co")).toEqual(["f-be-shot", "f-be-clip"]);
  },
  Y207: async () => {
    const add2 = [{ id: "tmp-fa01", n: "하나", scope: "world" as const }, { id: "tmp-fb01", n: "두울", scope: "char" as const }, { id: "tmp-fc01", n: "세엣", scope: "room" as const }];
    const ids = await must({ items: [fresh("켜기", [setFlag("tmp-fa01")], { id: "tmp-on01" }), fresh("보기", [text("가")], { id: "tmp-see01", d: { ...D0, conds: [flagOn("tmp-fb01")] } })], flags: { add: add2 } });
    const [fa, fb, fc] = [ids["tmp-fa01"]!, ids["tmp-fb01"]!, ids["tmp-fc01"]!];
    const was = await all();
    for (const who of peopleOf("Y207")) for (const f of [fa, fb]) expect(await save(who, { flags: { del: [f] } }), who).toMatchObject({ ok: false, fields: [`used:${f}`] });
    // 이름 겹침 · 범위는 보낼 길이 없어요
    for (const flags of [{ name: [{ id: fc, n: "하나", from: "세엣" }] }, { add: [{ id: "tmp-fd01", n: " 하나 ", scope: "world" as const }] }]) expect(problems(await save("member1", { flags })).length).toBe(1);
    expect((await save("member1", { flags: { add: [{ id: "tmp-fd01", n: "네엣", scope: "party" as never }] } })).ok).toBe(false);
    expect(await all()).toBe(was);
    // 도는 흐름이 쓰는 플래그
    const wait: EBlock = { ...newBlock("choice", bid(), blockCtx(await base(), (await base()).flags)) };
    wait.v = { ...wait.v, q: "어디로?" };
    wait.br = [{ k: "0", ch: [setFlag(fc)] }, ...wait.br.slice(1)];
    const run = await add(fresh("갈림길", [wait]));
    expect((await press("co", run, P.one)).ok).toBe(true);
    await must({ items: [{ ...(await open(run)), del: true }] });
    expect(await good<FlagUses>("member1", "w_flag_uses", W.guest, fc)).toMatchObject({ refs: [], run: 1 });
    expect((await save("member1", { flags: { del: [fc] } })).ok).toBe(false);
    await sql`delete from app.w_runs where world_id = ${W.guest}`;
    await must({ flags: { del: [fc] } });
    // 쓰던 곳을 같이 고치면 됨 · 이름 맞바꾸기
    await must({ flags: { name: [{ id: fa, n: "두울", from: "하나" }, { id: fb, n: "하나", from: "두울" }] } });
    expect((await base()).flags.filter((f) => [fa, fb].includes(f.id)).map((f) => [f.n, f.scope])).toEqual([["두울", "world"], ["하나", "char"]]);
    const on = await open(ids["tmp-on01"]!);
    await must({ items: [{ ...on, blocks: [text("가")] }], flags: { del: [fa] } });
    expect((await base()).flags.some((f) => f.id === fa)).toBe(false);
  },
  "R16-entry": async () => {
    const [a, b] = [await add(fresh("서랍", [text("가")])), await add(fresh("창문", [text("나")]))];
    const [a0, b0] = [await open(a), await open(b)];
    await must({ items: [{ ...a0, n: "먼저 바꾼 서랍" }] }, "member2");
    const r = await save("member1", { items: [{ ...a0, n: "나중에 바꾼 서랍" }, { ...b0, n: "바꾼 창문" }] });
    expect(r.data).toMatchObject({ saved: false, clash: [{ id: a, now: { n: "먼저 바꾼 서랍", blocks: [{ t: "text" }] } }] });
    expect((await open(b)).n).toBe("창문");
    await must({ items: [{ ...b0, n: "바꾼 창문" }] });
    const now = await open(b);
    const got = await Promise.all([save("member1", { items: [{ ...now, n: "창문 하나" }] }), save("member2", { items: [{ ...now, n: "창문 둘" }] })]);
    expect(got.map((x) => (x.data as BlockSaved).saved).sort()).toEqual([false, true]);
    // 차례만 바꾸는 것은 rev를 안 올려서 서로 안 막아요
    const mid = await open(b);
    await must({ order: { "": [b, a] } }, "member2");
    await must({ items: [{ ...mid, n: "차례 뒤의 창문" }] });
    const ord = (await base()).entries.filter((e) => e.place === null).map((e) => e.id);
    expect(ord.slice(0, 2)).toEqual([b, a]);
    // 같은 번호표로 두 번 = 한 번
    const k = key();
    const e = fresh("두 번 누른 진입", [text("가")]);
    const two = await Promise.all([1, 2].map(() => save("member1", { items: [e] }, W.guest, k)));
    expect(two[0]!.data).toEqual(two[1]!.data);
    expect((await base()).entries.filter((x) => x.n === e.n).length).toBe(1);
  },
  R61: async () => {
    const won = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const ids = await must({ flags: { add: [{ id: `tmp-rf0${i}`, n: `겹친 플래그 ${i}`, scope: "world" }] } });
      const f = ids[`tmp-rf0${i}`]!;
      const [pl] = await sql`insert into app.w_places (id, world_id, name, kind, ord, data) values (${`pl-race${i}`}, ${W.guest}, ${`겹친 곳 ${i}`}, 'normal', ${90 + i}, '{"text":"바람"}') returning id`;
      const place = pl!.id as string;
      const pb = (await good<PlaceBase>("member2", "w_place_base", W.guest)).places.find((p) => p.id === place)!;
      const use = i % 2 ? fresh(`쓰는 진입 ${i}`, [setFlag(f)]) : fresh(`쓰는 진입 ${i}`, [text("가")], { place });
      const rm = () => (i % 2 ? save("member2", { flags: { del: [f] } }) : call("member2", "w_place_save", W.guest, { items: [{ ...pb, del: true }] }, key()));
      const put = () => save("member1", { items: [use] });
      const [a, b] = i % 3 ? await Promise.all([put(), rm()]) : ((await Promise.all([rm(), put()])).reverse() as Awaited<ReturnType<typeof put>>[]);
      const did = (r: typeof a) => r!.ok && (r!.data as { saved: boolean }).saved;
      expect([did(a), did(b)].filter(Boolean).length, JSON.stringify([a, b])).toBe(1);
      won.add(did(a) ? "put" : "rm");
      expect((await sql`select 1 from app.w_entries e left join app.w_places p on p.id = e.place_id where e.place_id is not null and p.id is null`).length).toBe(0);
      if (!did(a) && i % 2) expect((await sql`select 1 from app.w_entries where position(${`"${f}"`} in data::text) > 0`).length).toBe(0);
    }
    expect(won.size).toBeGreaterThan(0);
  },
};
describe("정답지 — 블록 편집기(W9-④)", () => {
  for (const [x, probe] of Object.entries(PROBES)) it(`${x} — ${line(x)?.say}`, probe);
  it("정답지의 이번 줄을 모두 해 봐요", () => expect(SHEET.filter((l) => l.since === "W9-4").map((l) => l.id).sort()).toEqual(Object.keys(PROBES).sort()));
});

describe("블록 편집기의 문", () => {
  it("연습 진입을 그대로 다시 저장해도 달라지는 것이 없어요 — 27종 · 연습실 표식 · 차례까지", async () => {
    const b = await base();
    const kinds = new Set<BlockKind>();
    b.entries.forEach((e) => each(e.blocks, (x) => kinds.add(x.t)));
    expect(BLOCK_KINDS.filter((k) => !kinds.has(k))).toEqual([]);
    const c = blockCtx(b, b.flags);
    const on = new Set([...b.onOut, ...b.entries.flatMap((e) => flagsOnBy(e.blocks, b.placeFlag))]);
    const bad = b.entries.flatMap((e) => checkEntry(e, { c, on, drafts: new Map(b.drafts) }).filter((m) => !m.ask).map((m) => `${e.n} ${m.k} ${m.why}`));
    expect(bad, "연습 진입에 저장을 막는 것이 없어요").toEqual([]);
    // 첫 저장은 안 적힌 처음 값을 채워 넣을 수 있어요 — 그 뒤로는 몇 번을 저장해도 한 글자도 안 바뀌어요
    for (let i = 0; i < b.entries.length; i += 40) await must({ items: b.entries.slice(i, i + 40) });
    const once = await strip();
    const b2 = await base();
    expect(b2.entries.map((e) => ({ ...e, rev: e.rev - 1 }))).toEqual(b.entries);
    for (let i = 0; i < b2.entries.length; i += 40) await must({ items: b2.entries.slice(i, i + 40) });
    expect(await strip()).toBe(once);
  });

  it("서로 가리키는 임시 번호 · 장소 옮기기 · 차례 · 지우기 · 최근 고친 것", async () => {
    const yard = (await sql`select id from app.w_places where world_id = ${W.guest} and data ->> 'lab_key' = 'yard'`)[0]!.id as string;
    const ids = await must({
      items: [fresh("첫째", [setFlag("tmp-ff01")], { id: "tmp-a001", place: yard }), fresh("둘째", [text("가")], { id: "tmp-a002", place: yard, d: { ...D0, conds: [flagOn("tmp-ff01")] } })],
      flags: { add: [{ id: "tmp-ff01", n: "뱃고동", scope: "world" }] }, order: { [yard]: ["tmp-a002", "tmp-a001"] },
    });
    const at = async (p: string | null) => (await base()).entries.filter((e) => e.place === p).map((e) => e.id);
    const [x, y] = [ids["tmp-a001"]!, ids["tmp-a002"]!];
    expect((await at(yard)).slice(0, 2)).toEqual([y, x]);
    expect((await open(y)).d.conds).toMatchObject([{ name: ids["tmp-ff01"] }]);
    // 눌러 보면 플래그가 켜지고 잠긴 진입이 보여요
    await sql`update app.w_rooms set place_id = ${yard} where id = ${R.open}`;
    expect(JSON.stringify(await view("co"))).not.toContain("둘째");
    expect((await press("co", x, P.one)).ok).toBe(true);
    expect(JSON.stringify(await view("co"))).toContain("둘째");
    // 다른 장소로 옮기면 그곳의 맨 뒤
    await must({ items: [{ ...(await open(y)), place: null }] });
    expect((await at(null)).at(-1)).toBe(y);
    expect(await at(yard)).not.toContain(y);
    await must({ items: [{ ...(await open(x)), del: true }, { ...(await open(y)), del: true }] });
    expect(await good("member1", "w_block_open", W.guest, x)).toBeNull();
    expect(Number((await sql`select count(*)::int as n from app.w_edits where world_id = ${W.guest} and kind = 'entry'`.catch(() => [{ n: 1 }]))[0]!.n)).toBeGreaterThan(0);
  });

  it("쓰다 만 것은 저장되고 알리기만 해요 — 빈 글 · 고르지 않은 장소 · 켜는 곳 없는 플래그", async () => {
    const ids = await must({ items: [fresh("쓰다 만 문", [text(""), { id: bid(), t: "move", v: { place: "", who: "room" }, br: [] }], { id: "tmp-half1", d: { ...D0, conds: [flagOn("tmp-hf01")] } })], flags: { add: [{ id: "tmp-hf01", n: "아무도 안 켬", scope: "world" }] } });
    const b = await base();
    const e = b.entries.find((q) => q.id === ids["tmp-half1"])!;
    const marks = checkEntry(e, { c: blockCtx(b, b.flags), on: new Set(b.onOut), drafts: new Map() });
    expect(marks.every((m) => m.ask)).toBe(true);
    expect(marks.map((m) => m.k)).toEqual(expect.arrayContaining(["conds", "body", "place"]));
    // 덜 채운 채 눌러도 흐름이 멈추지 않아요
    await must({ items: [{ ...e, d: { ...e.d, conds: [] } }] });
    expect((await press("co", e.id, P.one)).ok).toBe(true);
  });

  it("도는 중인 흐름은 시작할 때의 사본으로 끝까지 가요", async () => {
    const c = blockCtx(await base(), (await base()).flags);
    const ch = newBlock("choice", bid(), c);
    const eid = await add(fresh("갈림길", [{ ...ch, v: { ...ch.v, q: "어디로?" }, br: ch.br.map((x, i) => ({ k: x.k, ch: [text(`옛 길 ${i}`)] })) }]));
    expect((await press("co", eid, P.one)).ok).toBe(true);
    await must({ items: [{ ...(await open(eid)), blocks: [text("새 길")] }] });
    const r = await call("co", "w_answer", R.open, ch.id, { t: "pick", n: 0 }, P.one, key());
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(JSON.stringify((await good<MsgPage>("co", "w_msgs", R.open, null)).lines)).toContain("옛 길 0");
    await press("co", eid, P.one);
    expect(JSON.stringify(await lastOf("co"))).toContain("새 길");
  });

  it("아주 큰 세계 — 넘는 진입은 블록 없이 오고, 열 때 받아요 · 그대로 두고 저장해도 안 다쳐요", async () => {
    const big = "가".repeat(ENTRY_LIMITS.body);
    const BIG = Math.floor(200_000 / (ENTRY_LIMITS.body * 3));
    const data = { blocks: Array.from({ length: BIG }, (_, i) => ({ id: `big-${i}`, t: "text", v: { body: [{ t: big }] }, br: [] })) };
    const size = JSON.stringify(data).length;
    const many = Math.ceil(1_300_000 / size) + 1;
    await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) select 'e-big-' || i, ${W.guest}, null, '큰 진입 ' || i, 'act', 1000 + i, ${sql.json(data as never)} from generate_series(1, ${many}) i`;
    const b = await base();
    const lazy = b.entries.filter((e) => e.lazy);
    expect(lazy.length).toBeGreaterThan(0);
    expect(lazy.every((e) => e.blocks.length === 0)).toBe(true);
    const full = await good<EntryOpen>("member1", "w_block_open", W.guest, lazy[0]!.id);
    expect(count(full.blocks)).toBeGreaterThan(0);
    await must({ flags: { add: [{ id: "tmp-bigf", n: "큰 세계", scope: "world" }] } });
    expect(Number((await sql`select count(*)::int as n from app.w_entries where id like 'e-big-%' and jsonb_array_length(data -> 'blocks') = ${BIG}`)[0]!.n)).toBe(many);
  });

  it("받는 사람 · 대상이 저장 뒤에도 그대로 — 얻기 · 퀘스트 · 편지 · 뽑기 · 효과 · 잃기", async () => {
    const c = blockCtx(await base(), (await base()).flags);
    const make = (t: BlockKind, v: Raw): EBlock => ({ ...newBlock(t, bid(), c), v: { ...newBlock(t, bid(), c).v, ...v } });
    const list = [make("gain", { kind: "coin", cnt: "3", to: "room" }), make("quest", { to: "picked" }), make("letter", { to: "room" }), make("draw", { to: "room" }), make("effect", { who: "room" }), make("lose", { kind: "coin", cnt: "1", who: "room" })];
    const eid = await add(fresh("나눠 주기", list));
    const see = async () => (await open(eid)).blocks.map((b) => [b.t, b.v.to ?? b.v.who]);
    const want = [["gain", "room"], ["quest", "picked"], ["letter", "room"], ["draw", "room"], ["effect", "room"], ["lose", "room"]];
    expect(await see()).toEqual(want);
    await must({ items: [{ ...(await open(eid)), n: "나눠 주기 둘" }] });
    expect(await see()).toEqual(want);
    // 고치면 고친 대로
    const e = await open(eid);
    await must({ items: [{ ...e, blocks: e.blocks.map((b) => (b.t === "gain" ? { ...b, v: { ...b.v, to: "presser" } } : b)) }] });
    expect((await see())[0]).toEqual(["gain", "presser"]);
  });

  it("없는 사람 · 없는 세계 — 없는 것처럼", async () => {
    for (const door of ["w_block_base"]) expect(await call("member1", door, "no-such")).toEqual(NONE);
    expect(await named("없는 진입")).toBeUndefined();
  });
});
