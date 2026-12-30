import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { Tx } from "@/lib/server/db";
import { PASTE } from "@/lib/world/limits";
import { ctxOf } from "@/lib/world/lists/check";
import { LIST_NOW } from "@/lib/world/lists/kinds";
import { tablesOf } from "@/lib/world/lists/paste";
import type { PasteAsk, PasteLook } from "@/lib/world/lists/pasteRun";
import { heldOf } from "@/lib/world/server/lists";
import { heldSet } from "@/lib/world/server/paste";
import type { ListBase, Raw } from "@/lib/world/lists/spec";
import type { ListKind } from "@/lib/world/keys";
import type { BagDone, MsgPage } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { B, I, addBag, addItem, eff, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { MIGRATIONS, asReader, connect } from "./helpers";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W9-②-다 "표 붙여넣기 · 되돌리기 · 여러 개 쓰기"(D11-W9-2 16장). 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2 · 손님도 구경) · 참여자: 하나(co) · 두울(co2).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
let seq = 0;
const key = () => `t-paste-${String(++seq).padStart(15, "0")}`;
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
const line = (n: string) => SHEET.find((l) => l.id === n)!;
const peopleOf = (n: string): Person[] => (Array.isArray(line(n).who) ? (line(n).who as Person[]) : [line(n).who as Person]);
const id = (who: Person) => PERSON_ID[who]!;

const SYS = { gauge: true, ailment: true, madness: true, bond: true, craft: true, quest: true, base: true, pet: true, farm: true, gacha: true, battle: true };
const setRules = (o: Raw) => sql`update app.w_world_private set rules = rules || ${sql.json(o as never)} where world_id = ${W.guest}`;
type Ask = Partial<PasteAsk>;
const ask = (rows: string[][], o: Ask = {}): PasteAsk => ({ kind: "item", table: "main", same: "skip", mode: "add", rows, ...o });
type Put = { saved: boolean; n?: number; look?: PasteLook };
const paste = (who: Person, a: PasteAsk, k = key(), w: string = W.guest) => call(who, "w_paste_put", w, a, k);
const put = async (a: PasteAsk, who: Person = "member1") => { const r = await good<Put>(who, "w_paste_put", W.guest, a, key()); expect(r, JSON.stringify(r)).toMatchObject({ saved: true }); return r; };
type Undone = { n: number; kept: { n: string; why: string }[]; keptN: number } | null;
const undo = (who: Person = "member1") => good<Undone>(who, "w_paste_undo", W.guest, key());
const face = async (who: Person = "member1") => (await good<ListBase>(who, "w_list_base", W.guest)).undo;
/** 기본 표의 한 줄 — 칸 이름으로 적어요 */
let cols: string[] = [];
const main = (...rows: Record<string, string>[]) => rows.map((r) => cols.map((l) => r[l] ?? ""));
const names = async (kind = "item") => (await sql`select name from app.w_list_items where world_id = ${W.guest} and kind = ${kind} order by ord, name`).map((r) => r.name as string);
const one = async (name: string) => (await sql`select * from app.w_list_items where world_id = ${W.guest} and name = ${name}`)[0];
const all = async () => JSON.stringify([await sql`select id, name, data, rev, hidden, draft, ord from app.w_list_items order by id`, await sql`select world_id, member_id from app.w_import_undo order by 1, 2`, await sql`select count(*)::int as n from app.w_recent_edits`, await sql`select id from app.w_places order by id`, await sql`select * from app.w_place_links order by 1, 2`]);

beforeAll(async () => {
  snap = await snapshotDb(sql);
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
  await setRules({ sys: SYS, bars: { hp: { on: true, n: "체력", start: 100 }, pol: { on: true, n: "오염도", start: 0 }, men: { on: true, n: "정신력", start: 100 } }, skill: true });
  cols = tablesOf("item", ctxOf(await good<ListBase>("member1", "w_list_base", W.guest)))[0]!.cols.map((c) => c.l);
});
afterAll(async () => {
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  Y196: async () => {
    const was = await all();
    for (const who of peopleOf("Y196"))
      for (const [door, ...args] of [["w_paste_look", ask(main({ 이름: "붕대" }))], ["w_paste_put", ask(main({ 이름: "새것" })), key()], ["w_paste_undo", key()]] as [string, ...unknown[]][]) {
        const r = await call(who, door, W.guest, ...args);
        expect(r.ok, `${who} ${door}`).toBe(false);
        for (const w of line("Y196").leak ?? []) expect(JSON.stringify(r)).not.toContain(w);
      }
    expect(await all()).toBe(was);
    // GM · 공동 GM은 돼요
    for (const who of ["member1", "member2"] as const) expect((await good<PasteLook>(who, "w_paste_look", W.guest, ask(main({ 이름: `새것 ${who}` })))).st).toEqual(["new"]);
    expect(await all(), "확인만으로는 아무것도 안 바뀌어요").toBe(was);
  },
  "Y196-undo": async () => {
    await put(ask(main({ 이름: "방금 것" })));
    const was = await all();
    for (const who of peopleOf("Y196-undo")) expect((await call(who, "w_paste_undo", W.guest, key())).ok, who).toBe(false);
    expect(await all()).toBe(was);
    // 다른 세계 · 없는 세계의 번호로는 아무것도
    expect((await call("member1", "w_paste_undo", "no-such", key())).ok).toBe(false);
    await addBag(sql, "b-just", P.two, (await one("방금 것"))!.id as string, {});
    expect(await undo()).toEqual({ n: 0, kept: [{ n: "방금 것", why: "held" }], keptN: 1 });
    expect((await one("방금 것"))!.name).toBe("방금 것");
  },
  "Y196-bad": async () => {
    const was = await all();
    const no = async (a: unknown, w: string = W.guest) => { const r = await call("member1", "w_paste_put", w, a, key()); expect(r.ok && (r.data as Put).saved, JSON.stringify(a).slice(0, 80)).toBe(false); expect(await all()).toBe(was); return r; };
    // 맞는 줄이 섞여 있어도 하나라도 틀리면 0
    const r = await no(ask(main({ 이름: "맞는 것" }, { 이름: "틀린 것", "한 칸에 겹치기 (최대)": "열개" })));
    expect((r.data as Put).look).toMatchObject({ st: ["new", "bad"] });
    await no(ask([["없는 항목", "체력"]], { table: "e:eff" }));
    await no(ask(main({ 이름: "x" }), { table: "e:없는 표" }));
    await no(ask([], {}));
    await no({ kind: "item", table: "main", same: "skip", mode: "add", rows: Array.from({ length: PASTE.rows + 1 }, (_, i) => [`x${i}`]) });
    await no({ kind: "item", table: "main", same: "아무거나", mode: "add", rows: [["x"]] });
    await no({ kind: "item", table: "main", same: "skip", mode: "add", rows: [[{ n: 1 }]] });
    // 꺼진 시스템의 목록 · 다른 세계의 항목 이름
    await setRules({ sys: { ...SYS, gauge: false } });
    await no(ask([["배고픔"]], { kind: "gauge" }));
    await setRules({ sys: SYS });
    await addItem(sql, "i-far", "먼 세계의 물건", { cat: "c1" }, W.closed);
    await sql`delete from app.w_list_items where id = 'i-far' and false`;
    const far = await call("member1", "w_paste_put", W.guest, ask([["먼 세계의 물건", "체력", "", "", "", "1"]], { table: "e:eff" }), key());
    expect((far.data as Put).saved).toBe(false);
    // 번호를 이름 자리에 적어도 안 통해요
    expect(((await call("member1", "w_paste_put", W.guest, ask([[I.band, "체력", "", "", "", "1"]], { table: "e:eff" }), key())).data as Put).saved).toBe(false);
  },
  "P18-undo": async () => {
    await sql`update app.w_list_items set data = data || '{"d":"CANARY-OLD 옛 설명"}' where id = ${I.band}`;
    await put(ask(main({ 이름: "붕대", "설명 (가방에 보이는 글)": "새 설명" }), { same: "over" }));
    const read = async (who: Person) => { const r = await asReader(sql, PERSON_ID[who] ?? null, (tx) => tx`select * from app.w_import_undo`); return r.kind === "rows" ? r.rows : []; };
    expect(await read("member1")).toHaveLength(1);
    for (const who of peopleOf("P18-undo")) expect(await read(who), who).toHaveLength(0);
    for (const role of ["anon", "authenticated"]) await expect(sql.begin(async (tx) => { await tx.unsafe(`set local role ${role}`); return tx`select * from app.w_import_undo`; }), role).rejects.toThrow(/permission denied/);
    await expect(sql.begin(async (tx) => { await tx`set local role app_reader`; return tx`delete from app.w_import_undo`; })).rejects.toThrow(/permission denied/);
    // 다른 공동 GM에게는 띠도 안 보이고, 되돌리기를 불러도 남의 것은 그대로예요
    expect(await face("member2")).toBeUndefined();
    expect(await undo("member2")).toBeNull();
    expect((await one("붕대"))!.data.d).toBe("새 설명");
    // GM 쪽이 아니게 되면 바로 못 읽어요
    await sql`update app.w_worlds set gm_id = null where id = ${W.guest}`;
    expect(await read("member1")).toHaveLength(0);
    await sql`update app.w_worlds set gm_id = ${id("member1")} where id = ${W.guest}`;
    // 홈 백업에도 안 담겨요 — 최근 고친 것에도 값은 0
    expect(JSON.stringify(await sql`select what from app.w_recent_edits`)).not.toContain("CANARY-OLD");
  },
  "P24-paste": async () => {
    const was = await all();
    for (const kind of ["place", "place_link", "places"]) expect((await paste("member1", ask([["현관", "마당"]], { kind: kind as never }))).ok, kind).toBe(false);
    for (const table of ["r:links", "links", "e:links"]) expect((await paste("member1", ask([["현관", "마당"]], { table }))).ok, table).toBe(false);
    expect(await all()).toBe(was);
  },
  R58: async () => {
    const n = async (row: string) => Number((await sql`select n from app.w_inventory where id = ${row}`)[0]?.n ?? 0);
    // 열 개뿐인 붕대를 두 기기에서 여덟 개씩 — 체력 10에서 하나에 10씩이라 아홉 개면 가득
    await sql`update app.w_char_state set hp = 10 where character_id = ${P.one}`;
    const two = new Browser();
    await two.signIn("co", false);
    const spend = (b: Browser, k: string, m = 8) => b.call("w_item_use", R.open, P.one, B.band, null, m, k).then((r) => r.body);
    const a = await as("co");
    const [x, y] = await Promise.all([spend(a, key()), spend(two, key())]);
    const used = [x, y].map((r) => (r.ok ? (r.data as BagDone).used! : 0));
    expect(used[0]! + used[1]!, JSON.stringify([x, y]).slice(0, 300)).toBe(9);
    expect([await n(B.band), (await sql`select hp from app.w_char_state where character_id = ${P.one}`)[0]!.hp]).toEqual([1, 100]);
    // 같은 번호표로 두 번 = 한 번
    await sql`update app.w_char_state set hp = 50 where character_id = ${P.one}`;
    await sql`update app.w_inventory set n = 10 where id = ${B.band}`;
    const k = key();
    await Promise.all([spend(a, k, 2), spend(a, k, 2)]);
    expect(await n(B.band)).toBe(8);
    // 여러 개 버리기와 쓰기가 겹침 — 버리기는 화면에서 본 수라, 그사이 줄었으면 통째로 거절
    const rows = [{ id: B.band, n: 8 }, { id: B.herb, n: 3 }];
    const [drop, eat] = await Promise.all([call("co", "w_item_drop", R.open, P.one, rows, 1, key()), spend(two, key(), 1)]);
    expect([await n(B.band), await n(B.herb)], JSON.stringify([drop, eat]).slice(0, 200)).toEqual(drop.ok ? [0, 0] : [7, 3]);
    expect(drop.ok !== eat.ok).toBe(true);
    // 줄은 한 줄로 · 몇 개인지까지
    const lines = (await good<MsgPage>("co2", "w_msgs", R.open, null)).lines.map((l) => l.text);
    expect(lines.filter((t) => t.includes("붕대 2개 사용"))).toHaveLength(1);
  },
};
describe("정답지 — 표 붙여넣기 · 여러 개 쓰기(W9-②-다)", () => {
  for (const [x, probe] of Object.entries(PROBES)) it(`${x} — ${line(x)?.say}`, probe);
  it("정답지의 이번 줄을 모두 해 봐요", () => expect(SHEET.filter((l) => l.since === "W9-2c").map((l) => l.id).sort()).toEqual(Object.keys(PROBES).sort()));
});

describe("붙여넣기의 문", () => {
  it("새로 · 덮어쓰기 · 둘 다 — 차례는 목록 끝에 · 연습실 표시와 그림은 그대로 · 최근 고친 것에 이름만", async () => {
    await sql`update app.w_list_items set data = data || '{"lab_key":"band"}' where id = ${I.band}`;
    const before = (await one("붕대"))!;
    await put(ask(main({ 이름: "성냥", 분류: "소모품" }, { 이름: "밧줄", 분류: "재료" })));
    expect((await names()).slice(-2)).toEqual(["성냥", "밧줄"]);
    await put(ask(main({ 이름: "붕대", "한 칸에 겹치기 (최대)": "7" }), { same: "over" }));
    const after = (await one("붕대"))!;
    expect([after.data.stack, after.data.lab_key, after.data.eff, after.rev]).toEqual([7, "band", before.data.eff, before.rev + 1]);
    await put(ask(main({ 이름: "붕대" }), { same: "both" }));
    expect(await names()).toContain("붕대 (2)");
    const [e] = await sql`select k, what from app.w_recent_edits where world_id = ${W.guest} order by at desc, id desc limit 1`;
    expect(e).toMatchObject({ k: "list", what: ["item:붕대 (2)"] });
  });
  it("같은 번호표로 두 번 = 한 번 · 두 GM이 같은 이름을 동시에 = 하나만", async () => {
    const k = key();
    const a = ask(main({ 이름: "한 번만" }));
    await Promise.all([paste("member1", a, k), paste("member1", a, k)]);
    expect((await names()).filter((x) => x.startsWith("한 번만"))).toHaveLength(1);
    const [x, y] = await Promise.all([paste("member1", ask(main({ 이름: "겹침" }))), paste("member2", ask(main({ 이름: "겹침" })))]);
    expect([x, y].filter((r) => r.ok && (r.data as Put).saved)).toHaveLength(1);
    expect((await names()).filter((q) => q === "겹침")).toHaveLength(1);
  });
  it("효과의 표 · 스킬(주인까지) — 넣은 효과가 놀이에서 그대로 돌고 · 주인에게 알림", async () => {
    await put(ask([["약초", "체력", "", "나", "", "5"]].map((r) => r), { table: "e:eff" })).catch(() => undefined);
    await put(ask(main({ 이름: "뿌리차", 분류: "소모품" })));
    const eff = tablesOf("item", ctxOf(await good<ListBase>("member1", "w_list_base", W.guest))).find((t) => t.id === "e:eff")!;
    const hp = eff.cols.find((c) => c.k === "k")!;
    const at = (o: Record<string, string>) => [eff.cols.map((c) => o[c.k] ?? "")];
    const c = ctxOf(await good<ListBase>("member1", "w_list_base", W.guest));
    const kind = hp.opts!({ c, d: { cat: "c1", when: "any" }, r: {} }).find((x) => x.id === "hp")!.n;
    await put(ask(at({ "@p": "뿌리차", k: kind, tg: "고른 여러 명", tgN: "2", val: "7" }), { table: "e:eff" }));
    const it = (await one("뿌리차"))!;
    expect(it.data.eff).toMatchObject([{ k: "hp", tg: "picks", tgN: 2, parts: [{ kind: "num", v: 7 }] }]);
    await addBag(sql, "b-root", P.one, it.id, { n: 3, ord: 20 });
    await sql`insert into app.w_char_state (character_id, world_id, hp, pol, men) values (${P.two}, ${W.guest}, 40, 0, 100) on conflict (character_id) do update set hp = 40`;
    const no = await call("co", "w_item_use", R.open, P.one, "b-root", null, 1, key());
    expect(no.ok).toBe(false);
    const got = await good<BagDone>("co", "w_item_use", R.open, P.one, "b-root", [P.one, P.two], 2, key());
    expect(got.used).toBe(2);
    expect((await sql`select character_id as c, hp from app.w_char_state where character_id = any(${[P.one, P.two]}) order by 1`).map((r) => r.hp)).toEqual([64, 54]);
    // 스킬 — 주인 캐릭터 이름으로
    const base = await good<ListBase>("member1", "w_list_base", W.guest);
    const t = tablesOf("skill", ctxOf(base))[0]!;
    const who = base.chars.find((x) => x.id === P.one)!.n;
    await sql`delete from app.notifications`;
    await put(ask([t.cols.map((x) => (x.k === "n" ? "새 스킬" : x.k === "owner" ? who : ""))], { kind: "skill" }));
    expect(await one("새 스킬")).toMatchObject({ owner_char: P.one, draft: true });
    expect((await sql`select to_id from app.notifications where kind = 'w_skill'`).map((r) => r.to_id)).toEqual([id("co")]);
  });
  it("2,000줄 — 넣기와 되돌리기가 시간 안에 · 그다음 줄은 한도 초과", async () => {
    const have = (await names()).length;
    const n = 2000 - have;
    const t0 = Date.now();
    await put(ask(main(...Array.from({ length: n }, (_, i) => ({ 이름: `많은 물건 ${i}`, 분류: "재료" })))));
    const t1 = Date.now();
    expect((await names()).length).toBe(2000);
    expect((await good<PasteLook>("member1", "w_paste_look", W.guest, ask(main({ 이름: "하나 더" })))).st).toEqual(["full"]);
    expect(await undo()).toMatchObject({ n, keptN: 0 });
    const t2 = Date.now();
    expect((await names()).length).toBe(have);
    console.log(`붙여넣기 ${n}줄: 넣기 ${t1 - t0}ms · 되돌리기 ${t2 - t1}ms`);
    expect(t1 - t0).toBeLessThan(15_000);
    expect(t2 - t1).toBeLessThan(15_000);
  }, 60_000);
});

describe("방금 넣은 것 되돌리기", () => {
  it("새것은 지우고 · 덮어쓴 것은 옛 값으로 · 한 번만 · 띠가 보였다 사라져요", async () => {
    const was = await sql`select name, data, draft from app.w_list_items where world_id = ${W.guest} order by id`;
    await put(ask(main({ 이름: "붕대", "설명 (가방에 보이는 글)": "바뀐 글" }, { 이름: "새것" }), { same: "over" }));
    expect(await face()).toMatchObject({ kind: "item", n: 2 });
    expect(await undo()).toEqual({ n: 2, kept: [], keptN: 0 });
    expect(await sql`select name, data, draft from app.w_list_items where world_id = ${W.guest} order by id`).toEqual(was);
    expect([await face(), await undo()]).toEqual([undefined, null]);
  });
  it("그사이 캐릭터가 얻은 것 · 다른 곳에서 쓰게 된 것 · 고친 것은 남기고 알려요 — 남긴 것이 가리키는 것도", async () => {
    await put(ask(main({ 이름: "얻은 것" }, { 이름: "쓰는 것" }, { 이름: "고친 것" }, { 이름: "진입이 쓰는 것" }, { 이름: "그냥 것" })));
    const of = async (n: string) => (await one(n))!.id as string;
    await addBag(sql, "b-got", P.two, await of("얻은 것"), {});
    // "고친 것"이 "쓰는 것"을 가리켜요 → 고친 것이 남으니 쓰는 것도 남아요
    await sql`update app.w_list_items set data = data || ${sql.json({ memo: await of("쓰는 것") } as never)}, rev = rev + 1 where id = ${await of("고친 것")}`;
    await sql`insert into app.w_entries (id, world_id, kind, name, data) values ('e-uses', ${W.guest}, 'talk', '간다', ${sql.json({ x: await of("진입이 쓰는 것") } as never)})`;
    const got = (await undo())!;
    expect([got.n, got.keptN]).toEqual([1, 4]);
    expect(Object.fromEntries(got.kept.map((k) => [k.n, k.why]))).toEqual({ "얻은 것": "held", "고친 것": "moved", "쓰는 것": "used", "진입이 쓰는 것": "used" });
    expect(await one("그냥 것")).toBeUndefined();
  });
  it("덮어쓴 뒤 또 고쳤으면 그대로 · 옛 값이 가리키던 것이 없어졌으면 그대로 · 다른 것을 넣으면 먼저 것은 못 되돌림 · 30분이 지나면 못 되돌림", async () => {
    await put(ask(main({ 이름: "붕대", "설명 (가방에 보이는 글)": "하나" }), { same: "over" }));
    await sql`update app.w_list_items set rev = rev + 1 where id = ${I.band}`;
    expect(await undo()).toMatchObject({ n: 0, kept: [{ n: "붕대", why: "moved" }] });
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values ('al-x', ${W.guest}, 'ailment', '출혈', '출혈', '{"mark":"출"}')`;
    await sql`update app.w_list_items set data = data || ${sql.json({ eff: [eff("ail_add", 0, { parts: [], pick: "al-x" })] } as never)} where id = ${I.tea}`;
    const t = tablesOf("item", ctxOf(await good<ListBase>("member1", "w_list_base", W.guest))).find((x) => x.id === "e:eff")!;
    const c = ctxOf(await good<ListBase>("member1", "w_list_base", W.guest));
    const hp = t.cols.find((x) => x.k === "k")!.opts!({ c, d: { cat: "c1", when: "any" }, r: {} }).find((x) => x.id === "hp")!.n;
    await put(ask([t.cols.map((x) => ({ "@p": "따뜻한 차", k: hp, val: "3" })[x.k] ?? "")], { table: "e:eff", mode: "replace" }));
    await sql`delete from app.w_list_items where id = 'al-x'`;
    expect(await undo()).toMatchObject({ n: 0, kept: [{ n: "따뜻한 차", why: "gone" }] });
    await put(ask(main({ 이름: "앞의 것" })));
    await put(ask(main({ 이름: "뒤의 것" })));
    expect(await undo()).toMatchObject({ n: 1 });
    expect([!!(await one("앞의 것")), !!(await one("뒤의 것"))]).toEqual([true, false]);
    await put(ask(main({ 이름: "늦은 것" })));
    await sql`update app.w_import_undo set until_at = now() - interval '1 second'`;
    expect([await face(), await undo(), !!(await one("늦은 것"))]).toEqual([undefined, null, true]);
  });
  it("가진 캐릭터가 있나(묶음)는 하나씩 묻는 답과 같아요", async () => {
    const ids = (await sql`select id, kind from app.w_list_items where world_id = ${W.guest}`) as unknown as { id: string; kind: ListKind }[];
    await sql.begin(async (tx) => {
      const t = tx as unknown as Tx;
      for (const kind of new Set(ids.map((x) => x.kind))) {
        const mine = ids.filter((x) => x.kind === kind).map((x) => x.id);
        const set = await heldSet(t, W.guest, kind, mine);
        for (const x of mine) expect(set.has(x), `${kind} ${x}`).toBe((await heldOf(t, W.guest, kind, x)) > 0);
      }
      for (const kind of LIST_NOW) expect((await heldSet(t, W.guest, kind, ["no-such"])).size, kind).toBe(0);
    });
  });
  it("공동 GM에서 내려가면 묶음도 지워져요 · 변경 파일은 두 번 돌려도 같아요", async () => {
    await put(ask(main({ 이름: "공동의 것" })), "member2");
    expect((await sql`select member_id from app.w_import_undo`).map((r) => r.member_id)).toEqual([id("member2")]);
    await good("member1", "w_cogm_set", W.guest, id("member2"), false, key());
    expect(await sql`select 1 from app.w_import_undo`).toHaveLength(0);
    const file = readFileSync(join(MIGRATIONS, "0053_w_import_undo.sql"), "utf8");
    await sql.unsafe(file);
    await sql.unsafe(file);
  });
});

describe("새 세계의 기본 세트 · 시스템 계정의 그림", () => {
  it("기본 세트로 만든 세계 — 목록이 채워지고 고칠 것 0 · 빈 세계는 그대로 0 · 모르는 시작 방법은 거절", async () => {
    const board = (await sql`select board_id from app.w_worlds where id = ${W.guest}`)[0]!.board_id as string;
    const make = (name: string, how?: unknown) => call("member1", "w_create", { board, name, how }, key());
    const w = ((await make("예시가 든 세계", "base")).data as { id: string }).id;
    const [p] = await sql`select started_from, rules from app.w_world_private where world_id = ${w}`;
    expect([p!.started_from, p!.rules.v]).toEqual(["base", 1]);
    const n = Object.fromEntries((await sql`select kind, count(*)::int as n from app.w_list_items where world_id = ${w} group by 1`).map((r) => [r.kind, r.n]));
    expect(n).toEqual({ item: 3, ailment: 4, threshold: 4, madness: 4, gauge: 3, bond_stage: 3 });
    for (const kind of Object.keys(n)) expect((await good<{ n: number }>("member1", "w_list_rows", w, { kind, q: "", flt: "bad", cat: "", page: 1, per: 8 })).n, kind).toBe(0);
    // 보통 항목이라 붙여넣기로도 이어 써요
    expect((await good<PasteLook>("member1", "w_paste_look", w, ask(main({ 이름: "붕대" })))).st).toEqual(["skip"]);
    const blank = ((await make("빈 세계로")).data as { id: string }).id;
    expect((await sql`select (select count(*) from app.w_list_items where world_id = ${blank})::int as n, started_from, rules from app.w_world_private where world_id = ${blank}`)[0]).toMatchObject({ n: 0, started_from: "blank", rules: { v: 1 } });
    for (const how of ["copy", "file", "아무거나", 3]) expect((await make(`틀린 ${String(how)}`, how)).ok, String(how)).toBe(false);
  });
  it("시스템 계정의 그림 — 고른 그림 · 대표 그림만 놀이 화면에 가고, 기본 마크면 안 가요 · 구경꾼도 그 파일을 볼 수 있어요", async () => {
    const face = async (who: Person) => (await good<{ world: { sys_face: { file: string; crop?: unknown } | null } }>(who, "w_play", W.guest)).world.sys_face;
    expect(await face("co")).toBeNull();
    await sql`insert into app.files (id, owner_id, state, world_id, w_ref, type, bytes, w, h, name, variants) values ('f-sysface', null, 'w_world', ${W.guest}, 'sys', 'image/png', 100, 10, 10, '그림', ${["orig", "view", "thumb"]})`;
    await sql`update app.w_worlds set sys_pic = ${sql.json({ t: "file", file: "f-sysface" })} where id = ${W.guest}`;
    expect([await face("co"), await face("co2")]).toEqual([{ file: "f-sysface" }, { file: "f-sysface" }]);
    // [맞추기]로 정한 자리도 같이
    const crop = { zoom: 180, x: 20, y: 70 };
    await sql`update app.w_worlds set sys_pic = ${sql.json({ t: "file", file: "f-sysface", crop })} where id = ${W.guest}`;
    expect(await face("co")).toEqual({ file: "f-sysface", crop });
    for (const who of ["co", "co2"] as const) { const r = await asReader(sql, PERSON_ID[who]!, (tx) => tx`select id from app.files where id = 'f-sysface'`); expect(r.kind === "rows" ? r.rows.length : 0, who).toBe(1); }
    await sql`update app.w_worlds set sys_pic = '{"t":"pic"}', pic = null where id = ${W.guest}`;
    expect(await face("co")).toBeNull();
    await sql`update app.w_worlds set pic = ${sql.json({ file: "f-sysface" })} where id = ${W.guest}`;
    expect(await face("co")).toEqual({ file: "f-sysface" });
  });
});
