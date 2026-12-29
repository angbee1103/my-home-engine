import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { newData, ctxOf } from "@/lib/world/lists/check";
import type { ListBase, Raw } from "@/lib/world/lists/spec";
import type { ListOpen, ListPut, ListRows, ListSaved, ListUses } from "@/lib/world/lists/types";
import type { ListKind } from "@/lib/world/keys";
import type { CharBag } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { tempPic } from "../seed/charSeed";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { B, I, addItem, eff, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect } from "./helpers";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W9-②-가 "목록 관리"(D11-W9-2). 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2 · 손님도 구경) · 참여자: 하나(co) · 두울(co2).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
let seq = 0;
const key = () => `t-list-${String(++seq).padStart(15, "0")}`;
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

const base = (who: Person = "member1") => good<ListBase>(who, "w_list_base", W.guest);
const rows = (kind: ListKind, o: object = {}, who: Person = "member1") => good<ListRows>(who, "w_list_rows", W.guest, { kind, q: "", flt: "all", cat: "", page: 1, per: 8, ...o });
const open = async (item: string, who: Person = "member1") => (await good<ListOpen | null>(who, "w_list_open", W.guest, item))!;
const save = (who: Person, items: unknown[], cfg: object = {}, k = key(), w: string = W.guest) => call(who, "w_list_save", w, { items, cfg }, k);
const must = async (items: unknown[], cfg: object = {}, who: Person = "member1"): Promise<Record<string, string>> => {
  const r = await save(who, items, cfg);
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, data: { saved: true } });
  return (r.data as { ids: Record<string, string> }).ids;
};
let n = 0;
/** 화면이 새 항목을 만드는 것처럼 — 처음 값 + 고친 칸 */
async function fresh(kind: ListKind, name: string, d: Raw = {}, o: Partial<ListPut> = {}): Promise<ListPut> {
  return { id: `tmp-t${String(++n).padStart(5, "0")}`, kind, rev: 0, n: name, d: { ...newData(kind, ctxOf(await base())), ...d }, draft: false, hidden: false, ...o };
}
const row = async (item: string) => (await sql`select * from app.w_list_items where id = ${item}`)[0];
const all = async () => JSON.stringify([await sql`select id, name, data, rev, hidden, draft from app.w_list_items order by id`, await sql`select rules from app.w_world_private order by world_id`, await sql`select id, state, w_ref from app.files order by id`]);
const setRules = (o: Raw) => sql`update app.w_world_private set rules = rules || ${sql.json(o as never)} where world_id = ${W.guest}`;
const SYS = { gauge: true, ailment: true, madness: true, bond: true };
const problems = (r: { ok: boolean; data?: unknown }) => (r.data as Extract<ListSaved, { saved: false }> | undefined)?.problems ?? [];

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
});
afterAll(async () => {
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

/** 그 줄의 사람들에게 닫혀 있어요 — 답에 이름도 내용도 없음 */
async function shut(n: string, ...args: unknown[]): Promise<void> {
  for (const who of peopleOf(n)) {
    const r = await call(who, line(n).action, W.guest, ...args);
    expect(r.ok, `${who} ${n}`).toBe(false);
    for (const w of line(n).leak ?? []) expect(JSON.stringify(r), `${who} ${n}`).not.toContain(w);
  }
}
const PROBES: Record<string, () => Promise<void>> = {
  Y191: async () => {
    const was = await all();
    for (const who of peopleOf("Y191")) {
      for (const [door, ...args] of [["w_list_base"], ["w_list_rows", { kind: "item" }], ["w_list_open", I.kit], ["w_list_uses", I.kit]] as const) {
        const r = await call(who, door, W.guest, ...args);
        expect(r.ok, `${who} ${door}`).toBe(false);
        for (const w of line("Y191").leak ?? []) expect(JSON.stringify(r), `${who} ${door}`).not.toContain(w);
      }
      expect((await save(who, [{ ...(await open(I.herb)), n: "바꾼 이름" }])).ok, who).toBe(false);
    }
    expect(await all()).toBe(was);
  },
  "Y191-base": () => shut("Y191-base"),
  "Y191-open": async () => {
    await shut("Y191-open", I.kit);
    // 내가 GM인 다른 세계의 문으로 이 세계의 항목을 — 없는 것
    const mine = (await good<{ id: string }>("member1", "w_create", { board: W.board, name: "빈 세계 하나" }, key())).id;
    expect(await good("member1", "w_list_open", mine, I.kit)).toBeNull();
    expect(await good("member1", "w_list_uses", mine, I.kit)).toEqual({ refs: [], n: 0, held: 0 });
    expect((await save("member1", [{ ...(await open(I.kit)), n: "훔친 이름" }], {}, key(), mine)).data).toMatchObject({ saved: false, clash: [{ id: I.kit, now: null }] });
    expect((await row(I.kit))!.name).toBe("CANARY-BAG 구급상자");
  },
  "Y191-uses": () => shut("Y191-uses", I.kit),
  Y192: async () => {
    await addItem(sql, "i-far", "먼 세계의 것", { cat: "c1" }, W.closed);
    await tempPic(sql, "f-list-other", id("co"));
    await tempPic(sql, "f-list-video", id("member1"), "video/mp4");
    const was = await all();
    const it1 = await open(I.band);
    const bad = async (x: unknown, why: string) => {
      const r = await save("member1", [x]);
      expect(r.ok && (r.data as ListSaved).saved, `${why} ${JSON.stringify(r)}`).toBe(false);
    };
    for (const [k, v] of Object.entries({ stack: 0, buy: -1, cat: "c99", rar: "없음", when: "가끔", d: "가".repeat(201), pic: "f-list-other" })) await bad({ ...it1, d: { ...it1.d, [k]: v } }, k);
    await bad({ ...it1, d: { ...it1.d, pic: "f-list-video" } }, "영상");
    for (const e of [{ ...eff("hp", 5), k: "없는효과" }, eff("hp", 5, { tg: "foe1" }), eff("stat", 1, { pick: "s99", dur: "turn", durN: 2 }), eff("hp", 5, { dur: "always" }), eff("learn_recipe", 0, { parts: [], pick: "없는레시피" }), eff("ail_add", 0, { parts: [], pick: "i-far" })])
      await bad({ ...it1, d: { ...it1.d, eff: [e] } }, JSON.stringify(e));
    await bad({ ...(await fresh("ailment", "출혈", { mark: "출" })), d: { ...(await fresh("ailment", "x", { mark: "출" })).d, cureI: [{ i: "i-far" }] } }, "다른 세계의 아이템");
    await bad(await fresh("item", "붕대"), "같은 이름");
    await bad(await fresh("item", " "), "빈 이름");
    await bad(await fresh("skill", "주인 없는 스킬", { eff: [eff("hp", 5)] }), "주인 없음");
    await bad({ ...(await open(I.herb)), id: "i-far", rev: 1 }, "다른 세계의 항목");
    for (const kind of ["handout", "enemy", "없는 종류"]) expect((await save("member1", [{ ...(await fresh("item", "x")), kind }])).ok, kind).toBe(false);
    const g = await fresh("gauge", "배고픔");
    await setRules({ sys: { ...SYS, gauge: false } });
    await bad(g, "끈 시스템");
    await setRules({ sys: SYS });
    for (const cfg of [{ cats: [] }, { rars: [{ id: "r1", n: "흔함", c: "분홍", w: 1 }] }, { madness: { when: "늘", n: 3 } }]) {
      const [k, to] = Object.entries(cfg)[0]!;
      expect((await save("member1", [], { [k]: { from: ((await base()).lists as unknown as Raw)[k], to } })).data, k).toMatchObject({ saved: false });
    }
    expect(await all()).toBe(was);
  },
  Y193: async () => {
    await sql`insert into app.w_claims (id, world_id, character_id, item_id, n, src) values ('cl-1', ${W.guest}, ${P.two}, ${I.key}, 1, 'block')`.catch(async () => {
      const cols = (await sql`select column_name from information_schema.columns where table_schema = 'app' and table_name = 'w_claims'`).map((r) => r.column_name);
      throw new Error(cols.join(" "));
    });
    const ids = await must([await fresh("ailment", "출혈", { mark: "출", cureI: [{ i: I.sleep }] })]);
    const ail = Object.values(ids)[0]!;
    await sql`insert into app.w_char_ails (world_id, character_id, ail_id, n, tick_at, auto_at) values (${W.guest}, ${P.two}, ${ail}, 1, now(), now())`;
    const was = await all();
    for (const who of peopleOf("Y193"))
      for (const item of [I.band /* 가방 */, I.pipe /* 장착 */, I.key /* 받을 것 */, I.sleep /* 다른 목록 */, ail /* 걸림 */]) {
        const r = await save(who, [{ ...(await open(item)), del: true }]);
        expect(r, `${who} ${item}`).toEqual({ ok: false, error: "invalid", fields: [`used:${item}`] });
      }
    const l = (await base()).lists;
    expect(await save("member1", [], { cats: { from: l.cats, to: l.cats.filter((c) => c.id !== "c3") } })).toEqual({ ok: false, error: "invalid", fields: ["cats:c3"] });
    expect(await all()).toBe(was);
    expect((await good<ListUses>("member1", "w_list_uses", W.guest, I.sleep)).refs).toEqual([{ at: "list", kind: "ailment", id: ail, n: "출혈" }]);
    expect((await good<ListUses>("member1", "w_list_uses", W.guest, I.band)).held).toBe(1);
    // 숨기기는 돼요 · 쓰는 곳을 같이 고치면 지울 수 있어요
    await must([{ ...(await open(I.band)), hidden: true }]);
    const a = await open(ail);
    await must([{ ...a, d: { ...a.d, cureI: [] } }, { ...(await open(I.sleep)), del: true }]);
    expect(await row(I.sleep)).toBeUndefined();
    expect(JSON.stringify(await good<CharBag>("co", "w_bag", P.one))).toContain("붕대");
  },
  "R16-list": async () => {
    const [mine, theirs] = [await open(I.herb), await open(I.herb, "member2")];
    await must([{ ...theirs, n: "말린 약초" }], {}, "member2");
    const r = await save("member1", [{ ...mine, d: { ...mine.d, d: "내 설명" } }, { ...(await open(I.tea)), n: "식은 차" }]);
    expect(r.data).toMatchObject({ saved: false, clash: [{ id: I.herb, now: { n: "말린 약초", rev: 2 } }], problems: [] });
    expect((await row(I.tea))!.name, "겹친 것이 있으면 하나도 안 들어가요").toBe("따뜻한 차");
    // 다른 항목은 둘 다
    await Promise.all([must([{ ...(await open(I.tea)), n: "식은 차" }]), must([{ ...(await open(I.dice)), n: "이상한 물약" }], {}, "member2")]);
    expect([(await row(I.tea))!.name, (await row(I.dice))!.name]).toEqual(["식은 차", "이상한 물약"]);
    // 동시에 같은 항목 — 하나만
    const k1 = await open(I.key);
    const got = await Promise.all([save("member1", [{ ...k1, n: "열쇠 하나" }]), save("member2", [{ ...k1, n: "열쇠 둘" }])]);
    expect(got.map((x) => (x.data as ListSaved).saved).sort()).toEqual([false, true]);
    // 남이 지운 것을 고침 → 그 항목만 물음 / 둘 다 지움 → 됨
    const [d1, d2] = [await open(I.dice), await open(I.dice, "member2")];
    await must([{ ...d2, del: true }], {}, "member2");
    expect((await save("member1", [{ ...d1, n: "늦은 이름" }])).data).toMatchObject({ saved: false, clash: [{ id: I.dice, now: null }] });
    await must([{ ...d1, del: true }]);
    // 목록 설정도 같은 약속
    const l = (await base()).lists;
    await must([], { madness: { from: l.madness, to: { when: "zero", n: 30 } } }, "member2");
    expect((await save("member1", [], { madness: { from: l.madness, to: { when: "both", n: 20 } } })).data).toMatchObject({ saved: false, cfg: [{ key: "madness", now: { when: "zero", n: 30 } }] });
  },
  R57: async () => {
    const won = new Set<string>();
    for (let i = 0; i < 8; i++) {
      // 가게에 놓인 물건 — 목록을 지우는 것과 받을 것에서 가방으로 옮기는 것이 겹쳐요. 받을 것에 있는 동안은 못 지우니, 지우기가 이기려면 버리기가 먼저여야 해요
      const item = `i-race-${i}`;
      await addItem(sql, item, `겹친 물건 ${i}`, { cat: "c3" });
      await sql`insert into app.w_claims (id, world_id, character_id, item_id, n, src) values (${`cl-${i}`}, ${W.guest}, ${P.two}, ${item}, 1, 'block')`;
      const a = await open(item);
      const move = i % 2 ? call("co2", "w_claim_take", P.two, `cl-${i}`, key()) : call("co2", "w_claim_drop", P.two, `cl-${i}`, key());
      const [del, took] = await Promise.all([save("member1", [{ ...a, del: true }]), move]);
      expect(took.ok, JSON.stringify(took)).toBe(true);
      won.add(del.ok ? "del" : "keep");
      if (i % 2) expect(del.ok, "받는 중인 물건은 못 지워요").toBe(false);
      const held = (await sql`select (select count(*) from app.w_inventory where item_id = ${item})::int + (select count(*) from app.w_claims where item_id = ${item})::int as n`)[0]!.n as number;
      expect([!!(await row(item)), held > 0], `${i}`).toEqual(i % 2 ? [true, true] : [!del.ok, false]);
      expect((await sql`select 1 from app.w_inventory v left join app.w_list_items l on l.id = v.item_id where l.id is null`).length).toBe(0);
    }
    expect(won.has("keep")).toBe(true);
  },
};
describe("정답지 — 목록 관리(W9-②-가)", () => {
  for (const [x, probe] of Object.entries(PROBES)) it(`${x} — ${line(x)?.say}`, probe);
  it("정답지의 이번 줄을 모두 해 봐요", () => expect(SHEET.filter((l) => l.since === "W9-2").map((l) => l.id).sort()).toEqual(Object.keys(PROBES).sort()));
});

describe("목록 관리의 문", () => {
  it("일곱 목록의 새 항목 — 서로 가리키는 임시 번호가 새 번호로 이어져요 · 최근 고친 것 한 줄(이름만)", async () => {
    const ail = await fresh("ailment", "출혈", { mark: "출", eff: [eff("hp", -5)] });
    const knife = await fresh("item", "녹슨 칼", { eff: [eff("ail_add", 0, { parts: [], pick: ail.id, tg: "pick" })] });
    const put = [
      ail, knife,
      await fresh("gauge", "배고픔", { when: "hour", hours: 6, fill: [{ i: knife.id, v: 30 }, { i: "cat:c1", v: 5 }], zeroE: [eff("hp", -5)] }),
      await fresh("madness", "환청", { t: "소리가 들려요" }),
      await fresh("threshold", "", { bar: "hp", at: 30, dir: "down", t: "숨이 가빠요" }),
      await fresh("skill", "급소 찌르기", { owner: P.one, eff: [eff("hp", 5)], cost: "item", costI: knife.id, costN: 1 }),
      await fresh("coop_skill", "공명", { eff: [eff("hp", 10)] }),
      await fresh("item", "이름만", {}, { draft: true }),
    ];
    const ids = await must(put);
    expect(Object.keys(ids).length).toBe(put.length);
    expect((await row(ids[knife.id]!))!.data).toMatchObject({ eff: [{ k: "ail_add", pick: ids[ail.id] }] });
    const g = await row(ids[put[2]!.id]!);
    expect(g!.data.fill).toEqual([{ i: ids[knife.id], v: 30 }, { i: "cat:c1", v: 5 }]);
    const s = (await row(ids[put[5]!.id]!))!;
    expect([s.owner_char, s.data.costI, s.data.owner]).toEqual([P.one, ids[knife.id], undefined]);
    expect((await rows("item", { flt: "draft" })).rows.map((r) => r.n)).toEqual(["이름만"]);
    expect((await rows("threshold")).rows.map((r) => r.n)).toEqual(["체력 30 ↓ 숨이 가빠요"]);
    const [e] = await sql`select k, what from app.w_recent_edits where world_id = ${W.guest} order by at desc limit 1`;
    expect([e!.k, e!.what.length]).toEqual(["list", put.length]);
    expect(e!.what).toContain("item:녹슨 칼");
    // 같은 도달 문구는 하나만
    expect(problems(await save("member1", [await fresh("threshold", "", { bar: "hp", at: 30, dir: "down", t: "다른 글" })]))[0]).toMatchObject({ k: "at" });
  });

  it("여기서 만든 것이 놀이에서 그대로 돌아요 — 아이템을 쓰면 체력이 오르고 상태이상이 걸려요 · 스킬도 써져요", async () => {
    const ail = await fresh("ailment", "멀미", { mark: "멀" });
    const pill = await fresh("item", "배표", { eff: [eff("hp", 7), eff("ail_add", 0, { parts: [], pick: ail.id })] });
    const ids = await must([ail, pill, await fresh("skill", "심호흡", { owner: P.one, eff: [eff("hp", 5)], cnt: "inf" })]);
    await sql`insert into app.w_inventory (id, world_id, character_id, item_id, n, ord) values ('b-pill', ${W.guest}, ${P.one}, ${ids[pill.id]!}, 1, 9)`;
    await good("co", "w_item_use", R.open, P.one, "b-pill", null, key());
    expect((await sql`select hp from app.w_char_state where character_id = ${P.one}`)[0]!.hp).toBe(57);
    expect((await sql`select ail_id from app.w_char_ails where character_id = ${P.one}`).map((r) => r.ail_id)).toEqual([ids[ail.id]]);
    const s = (await sql`select id from app.w_list_items where kind = 'skill' and owner_char = ${P.one} and name = '심호흡'`)[0]!.id;
    await good("co", "w_skill_use", R.open, P.one, s, null, key());
    expect((await sql`select hp from app.w_char_state where character_id = ${P.one}`)[0]!.hp).toBe(62);
  });

  it("찾기 · 분류 · 쪽 · 고칠 것 거르기", async () => {
    const a = await rows("item");
    expect([a.all, a.n, a.pages, a.rows.length]).toEqual([10, 10, 2, 8]);
    expect((await rows("item", { page: 9 })).page).toBe(2);
    expect((await rows("item", { q: "물약" })).rows.map((r) => r.n).sort()).toEqual(["주사위 물약", "힘의 물약"]);
    expect((await rows("item", { cat: "c2" })).n).toBe(2);
    expect((await rows("item", { flt: "bad" })).n).toBe(0);
    await sql`update app.w_list_items set data = data || '{"slot":"없는칸"}'::jsonb where id = ${I.knife}`;
    expect((await rows("item", { flt: "bad" })).rows.map((r) => r.id)).toEqual([I.knife]);
    expect((await rows("item", { q: "%_" })).n).toBe(0);
    // 설명에 적힌 글로도(확정 2026-12-29) · 줄에 희귀도(색 점)가 같이 와요
    await sql`update app.w_list_items set data = data || '{"d":"Cold 파도 소리"}'::jsonb where id = ${I.knife}`;
    expect((await rows("item", { q: "cold 파도" })).rows.map((r) => [r.id, typeof r.rar])).toEqual([[I.knife, "string"]]);
  });

  it("이름을 서로 맞바꿔 한 번에 저장 · 같은 번호표로 두 번 = 한 번 · 연습실의 표시와 스킬 주인이 넣은 것은 그대로", async () => {
    const [a, b] = [await open(I.herb), await open(I.tea)];
    await sql`update app.w_list_items set data = data || '{"lab_key":"x"}'::jsonb where id = ${I.herb}`;
    const k = key();
    for (let i = 0; i < 2; i++) expect((await save("member1", [{ ...a, n: b.n }, { ...b, n: a.n }], {}, k)).data).toEqual({ saved: true, ids: {} });
    expect([(await row(I.herb))!.name, (await row(I.herb))!.rev, (await row(I.herb))!.data.lab_key]).toEqual(["따뜻한 차", 2, "x"]);
    const s = Object.values(await must([await fresh("skill", "노래", { owner: P.one, eff: [eff("hp", 5)] })]))[0]!;
    await good("co", "w_skill_text", P.one, s, { say: "불러 볼게", desc: "" }, key());
    const o = await open(s);
    await must([{ ...o, rev: o.rev, n: "큰 노래", d: { ...o.d, owner: P.two, say: "바꿔치기" } }]);
    expect([(await row(s))!.name, (await row(s))!.owner_char, (await row(s))!.data.say]).toEqual(["큰 노래", P.one, "불러 볼게"]);
  });

  it("그림 — 붙이면 그 항목의 것 · 바꾸면 옛 그림이 지워지고 · 항목을 지우면 같이", async () => {
    await tempPic(sql, "f-list-new", id("member1"));
    const files = async () => (await sql`select id from app.files where state = 'w_mat' and w_ref in (${I.kit}, ${I.herb}) order by id`).map((r) => r.id);
    const kit = await open(I.kit);
    await must([{ ...kit, d: { ...kit.d, pic: "f-list-new" } }]);
    expect(await files()).toEqual(["f-list-new"]);
    await tempPic(sql, "f-list-herb", id("member1"));
    const herb = await open(I.herb);
    await must([{ ...herb, d: { ...herb.d, pic: "f-list-herb" } }]);
    // 다른 항목의 그림은 못 가져와요
    const tea = await open(I.tea);
    expect(await save("member1", [{ ...tea, d: { ...tea.d, pic: "f-list-herb" } }])).toEqual({ ok: false, error: "invalid", fields: ["pic"] });
    await sql`delete from app.w_inventory where id = ${B.herb}`;
    await must([{ ...(await open(I.herb)), del: true }]);
    expect(await files()).toEqual(["f-list-new"]);
  });

  it("목록 설정 — 분류를 더하고 이름을 바꿔요 · 상점 설정(화폐 이름)은 그대로", async () => {
    const l = (await base()).lists;
    const cats = [...l.cats.map((c) => (c.id === "c3" ? { ...c, n: "잡동사니" } : c)), { id: "c6", n: "총", m: "gun" as const, a: "" }, { id: "c7", n: "탄환", m: "ammo" as const, a: "" }];
    await setRules({ lists: { coin: "은화" } });
    const ammo = await fresh("item", "9mm", { cat: "c7", ammo: { dmg: { n: 1, m: 6, add: 0 } } });
    const ids = await must([ammo, await fresh("item", "권총", { cat: "c6", gun: { am: [ammo.id], hit: { n: 0, m: 0, add: 2 } } })], { cats: { from: l.cats, to: cats } });
    const now = (await base()).lists;
    expect([now.coin, now.cats.length, now.cats.find((c) => c.id === "c3")!.n]).toEqual(["은화", 7, "잡동사니"]);
    expect((await sql`select data from app.w_list_items where name = '권총'`)[0]!.data.gun).toEqual({ am: [ids[ammo.id]], hit: { n: 0, m: 0, add: 2 } });
  });

  it("게이지의 줄어드는 때를 바꾸거나 숨겼다 다시 보이면 지금부터 세요 · 게이지는 열둘까지", async () => {
    const g = Object.values(await must([await fresh("gauge", "배고픔", { when: "hour", hours: 1 })]))[0]!;
    await sql`update app.w_char_state set gauges = ${sql.json({ [g]: { v: 80, t: 1000, d: 0 } })} where character_id = ${P.one}`;
    const at = async () => (await sql`select gauges from app.w_char_state where character_id = ${P.one}`)[0]!.gauges[g].t as number;
    await must([{ ...(await open(g)), n: "허기" }]);
    expect(await at(), "이름만 바꾼 것은 시계를 안 건드려요").toBe(1000);
    const o = await open(g);
    await must([{ ...o, d: { ...o.d, when: "hour", hours: 2 } }]);
    expect(await at()).toBeGreaterThan(1000);
    expect(await save("member1", [{ ...(await open(g)), del: true }])).toEqual({ ok: false, error: "invalid", fields: [`used:${g}`] });
    const many = await Promise.all(Array.from({ length: 12 }, (_, i) => fresh("gauge", `게이지${i}`)));
    expect(problems(await save("member1", many)).length).toBe(1);
    await must(many.slice(0, 11));
  });
});
