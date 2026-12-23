import { describe, expect, it } from "vitest";
import { BOX_SET_0, boxSetOf, checkBoxSet, facAt, facItems, paysOf, readFacility } from "@/lib/world/bases";
import { FARM_SET_0, readFarm } from "@/lib/world/crafts";
import { buildNo, campSlots, doBuild, facEffects, facRows, facsHere, newEntries } from "@/lib/world/engine/base";
import { readEntry } from "@/lib/world/engine/blocks";
import { check1, readConds } from "@/lib/world/engine/cond";
import { facLv, facName, lvKey } from "@/lib/world/engine/facLv";
import { boardBase, chipsFor, condCtx, newOut, press, type BChar, type Board } from "@/lib/world/engine/run";
import { storeHave, storePay, storePut, storeTake, type StoreRow } from "@/lib/world/engine/store";
import { readPlace } from "@/lib/world/engine/places";
import type { BaseKit, ItemDef, Kit, Sheet } from "@/lib/world/engine/types";
import { LISTS_0, methodOf } from "@/lib/world/items";
import { BASE, STORE } from "@/lib/world/limits";
import { ROLL_0, readSys } from "@/lib/world/rollRules";
import { RULES_0 } from "@/lib/world/rules";
import { ET } from "@/lib/world/textBase";

/** 거점 · 공동 창고(W7-② · D11-W7-2) — DB 없이 엔진만. 진짜 문으로 하는 일은 tests/db/world-base.test.ts */
const NOW = Date.UTC(2026, 11, 23, 3);
const fx = (k: string, v: number, o: object = {}) => ({ k, pick: "", tg: "me", parts: [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }], min: null, max: null, unit: "n", dur: "always", cond: "none", ...o });
const item = (id: string, n: string, o: Partial<ItemDef> = {}): ItemDef => ({ id, n, cat: "c1", rar: "r1", pic: null, d: "", say: "", eff: [], effG: null, when: "any", slot: "", left: 5, unit: "turn", stack: 10, noSell: false, buy: null, sell: null, give: true, ...o });
const ITEMS = [item("wood", "나무"), item("iron", "고철"), item("tag", "이름표", { give: false }), item("sword", "검", { slot: "e1", stack: 1, left: 5 })];
const FACS = [
  readFacility("bench", "작업대", { maxLv: 3, pay: "both", levels: [{ coin: 0, items: [{ i: "iron", c: 2 }], eff: [fx("craft_rate", 5, { unit: "p" })] }, { coin: 5, items: [{ i: "wood", c: 2 }], eff: [fx("grade_prob", 5, { unit: "p" })] }, { coin: 0, items: [], eff: [] }] }),
  readFacility("garden", "텃밭", { maxLv: 2, pay: "both", levels: [{ coin: 0, items: [], eff: [] }, { coin: 0, items: [], eff: [fx("farm_slots", 2)] }] }),
  readFacility("clinic", "의무실", { maxLv: 1, who: "gm", pay: "inv", conds: [{ what: "flag", name: "f1", st: "on", cmp: "eq", val: 0 }, { what: "fac", name: "bench", st: "", cmp: "ge", val: 2, at: "here" }], levels: [{ coin: 1, items: [], eff: [fx("stat", 2, { pick: "s1" }), fx("stat", 2, { pick: "s-none" })] }] }),
  readFacility("hearth", "화로", { maxLv: 1, pay: "box", camps: ["rest"], levels: [{ coin: 0, items: [{ i: "wood", c: 1 }], eff: [] }] }),
  readFacility("ghost", "숨은 시설", { maxLv: 1 }, true),
];
const RULES = { ...RULES_0, bag: 3, stats: [{ id: "s1", n: "손재주", d: "" }], traits: [] as typeof RULES_0.traits };
const baseOf = (lv: Record<string, number> = {}, o: Partial<BaseKit> = {}): BaseKit => ({ on: true, facs: FACS, lv: new Map(Object.entries(lv)), camps: new Set(["market", "rest"]), farmFacs: new Map([["garden", new Set(["crop"] as const)]]), craftFacs: new Set(["bench"]), ...o });
function kitOf(base: BaseKit = baseOf(), o: Partial<Kit> = {}): Kit {
  let n = 0;
  return { rules: RULES, item: (id) => ITEMS.find((i) => i.id === id), method: (c) => methodOf(LISTS_0, c), now: NOW, roll: (_a, m) => m, id: () => `id-${++n}`, battle: false, plots: FARM_SET_0, base, today: "r:2026-12-23", actAt: "r:2026-12-23", ...o };
}
const row = (id: string, it: string, n: number, o: object = {}) => ({ id, item: it, grade: null, n, left: null, until: null, slot: null, at: 0, ord: Number(id.replace(/\D/g, "")) || 1, ...o });
const sheet = (o: Partial<Sheet> = {}): Sheet => ({ id: "a", name: "하나", alive: true, stats: { s1: 3 }, traits: {}, bars: { hp: 50, pol: 0, men: 100 }, money: 10, bag: [row("b1", "iron", 5), row("b2", "wood", 5)], fx: [], held: {}, claims: [], ...o });
const ch = (id: string): BChar => ({ id, name: "하나", owner: `u-${id}`, alive: true, busy: null });
const camp = (id: string) => readPlace({ id, name: id, kind: "camp", ord: 0, rev: 1, data: {} });
const boardOf = (a: Partial<Sheet> = {}, o: Partial<Board> = {}): Board => ({
  room: "r1", sysName: "시스템", chars: [ch("a")], sheets: new Map([["a", sheet(a)]]), flags: { scope: new Map([["f1", "world"]]), names: new Map([["f1", "비밀"]]), on: new Set() }, coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map(),
  run: null, roll: ROLL_0, sys: readSys({ base: true, storage: true }), out: newOut(), ...boardBase(), place: "market", places: new Map([["market", camp("market")], ["rest", camp("rest")]]), ...o,
});
const F = (id: string) => FACS.find((f) => f.id === id)!;
const st = (id: string, it: string, n: number, left: number | null = null): StoreRow => ({ id, item: it, grade: null, n, left, ord: Number(id.replace(/\D/g, "")) || 1 });
const say = (l: readonly { k: string }[]) => l.map((e) => e.k).join("+");

describe("시설 · 창고 설정 읽기(시안 KD.fc 열쇠 그대로)", () => {
  it("범위를 넘는 수는 자르고 · 틀린 줄 · 겹친 물건은 버려요 · 레벨은 늘 최대 레벨 수만큼", () => {
    const f = readFacility("f", "가".repeat(80), { maxLv: 99, who: "??", pay: "??", camps: ["a", "a", "", 3], pic: "javascript:x", levels: [{ coin: -5, items: [{ i: "x", c: 0 }, { i: "x", c: 5 }, { i: "" }], eff: "x" }, null] });
    expect([[...f.n].length, f.maxLv, f.levels.length, f.who, f.pay, f.camps, f.pic, f.levels[0], f.levels[1]]).toEqual([BASE.name, BASE.lv.max, BASE.lv.max, "all", "inv", ["a"], null, { coin: 0, items: [{ i: "x", c: 1 }], eff: [] }, { coin: 0, items: [], eff: [] }]);
    expect(readFacility("f", "빈", null)).toMatchObject({ maxLv: 1, who: "all", pay: "inv", camps: [], conds: [] });
    expect([facItems(F("bench")), facAt(F("bench"), "any"), facAt(F("hearth"), "market"), facAt(F("hearth"), "rest")]).toEqual([["iron", "wood"], true, false, true]);
    // 창고를 끈 세계 = 내 가방만
    expect([paysOf(F("bench"), true), paysOf(F("bench"), false), paysOf(F("hearth"), true), paysOf(F("hearth"), false)]).toEqual([["inv", "box"], ["inv"], ["box"], ["inv"]]);
  });
  it("공동 창고: 처음 50칸 · 어디서나 · 누구나 / 모르는 칸 · 범위 밖 · 열 칸 단위 아님 = 처음 값", () => {
    expect([boxSetOf(null), boxSetOf({ box: { n: STORE.slots.min, where: "camp", take: "gm" } })]).toEqual([BOX_SET_0, { n: STORE.slots.min, where: "camp", take: "gm" }]);
    for (const x of [null, [], { n: 50 }, { n: 55, where: "any", take: "all" }, { n: STORE.slots.max + 10, where: "any", take: "all" }, { n: "50", where: "any", take: "all" }, { ...BOX_SET_0, y: 1 }]) expect(checkBoxSet(x), JSON.stringify(x)).toBeNull();
  });
});

describe("시설 레벨 · 조건 · 효과", () => {
  const lv = { [lvKey("bench", "market")]: 2, [lvKey("ghost", "market")]: 1, [lvKey("hearth", "market")]: 1, [lvKey("garden", "rest")]: 9, [lvKey("bench", "yard")]: 3 };
  it("레벨은 베이스캠프마다 · 끔 · 베이스캠프 아님 · 숨김 · 못 짓는 곳 = 0 · 최대를 줄이면 최대까지만", () => {
    const k = kitOf(baseOf(lv));
    expect([facLv(k, "bench", "market"), facLv(k, "bench", "rest"), facLv(k, "ghost", "market"), facLv(k, "hearth", "market"), facLv(k, "garden", "rest"), facLv(k, "bench", null), facLv(k, "bench", "yard"), facLv({ base: baseOf(lv, { on: false }) }, "bench", "market"), facLv({}, "bench", "market")]).toEqual([2, 0, 0, 0, 2, 0, 0, 0, 0]);
    expect([facName(k, "ghost", "?"), facName(k, "none", "?"), facName(k, "bench", "?")]).toEqual(["?", "?", "작업대"]);
  });
  it("조건 \"시설 레벨\": 지금 장소 / 고른 베이스캠프 · 이상 · 이하 · 딱", () => {
    const b = boardOf({}, { place: "rest" });
    const ok = (o: object) => check1(readConds([{ what: "fac", name: "bench", st: "", cmp: "ge", val: 2, at: "here", ...o }], 9)[0]!, condCtx(b, kitOf(baseOf(lv)), "a"));
    expect([ok({}), ok({ at: "market" }), ok({ at: "market", cmp: "eq" }), ok({ at: "market", cmp: "le", val: 1 }), ok({ cmp: "le", val: 0 }), ok({ name: "ghost", at: "market", val: 1 }), ok({ name: "none", at: "market", val: 1 })]).toEqual([false, true, true, false, true, false, false]);
  });
  it("지금 레벨의 효과만 · 이 세계에 없는 스탯은 빼고 · 이름은 \"시설 효과\"로만 · 키우기 칸은 따로", () => {
    const k = kitOf(baseOf({ ...lv, [lvKey("clinic", "market")]: 1, [lvKey("garden", "market")]: 2 }));
    const rows = facRows(k, "market", sheet());
    expect(rows.map((r) => [r.k, r.amt, r.from, r.ends])).toEqual([["grade_prob", 5, ET.fxHead, "move"], ["stat", 2, ET.fxHead, "move"]]);
    expect(JSON.stringify(rows)).not.toMatch(/작업대|의무실|텃밭/);
    expect([facRows(k, "yard", sheet()), facRows(k, null, sheet()), facEffects(F("clinic"), 1, k).length, facEffects(F("bench"), 9, k)]).toEqual([[], [], 1, []]);
  });
  it("베이스캠프의 칸 = 그 종류를 키우는 시설을 지은 곳에만 · 기본 + 시설 효과", () => {
    const at = (l: number) => kitOf(baseOf(l ? { [lvKey("garden", "market")]: l } : {}));
    expect([campSlots(sheet(), at(0), "crop", "market"), campSlots(sheet(), at(1), "crop", "market"), campSlots(sheet(), at(2), "crop", "market"), campSlots(sheet(), at(2), "ani", "market"), campSlots(sheet(), at(2), "crop", "rest")]).toEqual([0, FARM_SET_0.crop, FARM_SET_0.crop + 2, 0, 0]);
    expect(readFarm("x", "x", { where: "fac", fac: "garden" }).where).toBe("fac");
  });
});

describe("짓기", () => {
  it("막는 차례: 베이스캠프 아님 → 없는 시설 → 최대 → 조건 → 내는 곳 → 비용", () => {
    const no = (id: string, o: { lv?: Record<string, number>; pay?: "inv" | "box"; s?: Partial<Sheet>; b?: Partial<Board>; store?: StoreRow[] } = {}) => buildNo(boardOf(o.s, o.b), kitOf(baseOf(o.lv)), FACS.find((f) => f.id === id), "a", o.pay ?? "inv", o.store ?? [])?.why ?? null;
    expect([no("bench", { b: { place: null } }), no("bench", { b: { place: "yard" } }), no("none"), no("ghost"), no("hearth"), no("bench", { lv: { "bench@market": 3 } })]).toEqual(["base_place", "base_place", "base_gone", "base_gone", "base_gone", "base_max"]);
    const on = { flags: { scope: new Map([["f1", "world"]]), names: new Map(), on: new Set(["f1"]) } } as unknown as Partial<Board>;
    expect([no("clinic"), no("clinic", { b: on }), no("clinic", { b: on, lv: { "bench@market": 2 }, pay: "box" }), no("clinic", { b: on, lv: { "bench@market": 2 } }), no("clinic", { b: on, lv: { "bench@market": 2 }, s: { money: 0 } })]).toEqual(["base_cond", "base_cond", "base_pay", null, "base_cost"]);
    expect([no("bench"), no("bench", { s: { bag: [] } }), no("bench", { pay: "box" }), no("bench", { pay: "box", store: [st("s1", "iron", 1), st("s2", "iron", 1)] })]).toEqual([null, "base_cost", "base_cost", null]);
  });
  it("안 맞는 조건은 시설 레벨 줄을 먼저 알려 줘요(플래그 이름은 안 나감) · 모자란 수까지", () => {
    expect(buildNo(boardOf(), kitOf(), F("clinic"), "a", "inv", [])).toMatchObject({ why: "base_cond", need: { what: "fac", name: "bench" } });
    expect(buildNo(boardOf({ money: 2, bag: [row("b2", "wood", 1)] }), kitOf(baseOf({ "bench@market": 1 })), F("bench"), "a", "inv", [])).toEqual({ why: "base_cost", lack: [{ n: "나무", have: 1, need: 2 }], coin: { have: 2, need: 5 } });
  });
  it("비용을 빼고 레벨 하나 · 창고에서 내도 돈은 내 돈 · 방 줄에 효과와 새로 열린 \"잠김\" 진입만", () => {
    const E = (name: string, o: object, kind = "act") => readEntry({ id: name, place_id: "market", name, kind, ord: 0, rev: 1, data: { blocks: [], ...o } });
    const c = (val: number) => [{ what: "fac", name: "bench", st: "", cmp: "ge", val, at: "here" }];
    const entries = [E("무기 손질", { conds: c(2), hide: "lock" }), E("비밀 상자", { conds: c(2), hide: "hide" }), E("벌써 열림", { conds: c(1), hide: "lock" }), E("더 뒤", { conds: c(3), hide: "lock" }), E("앉기", { open: "bench", hide: "lock" }, "facility")];
    const b = boardOf();
    const kit = kitOf(baseOf({ "bench@market": 1 }));
    expect(newEntries(b, kit, entries, "bench", 0, 1)).toEqual(["벌써 열림", "앉기"]);
    const got = doBuild(b, kit, F("bench"), "a", "box", [st("s1", "wood", 3)], entries, say);
    expect([got.lv, got.store.map((r) => r.n), b.sheets.get("a")!.money, b.sheets.get("a")!.bag.map((r) => r.n), facLv(kit, "bench", "market")]).toEqual([2, [1], 5, [5, 5], 2]);
    expect(b.out.lines.map((l) => [l.scope, l.text])).toEqual([["room", '하나가 작업대를 2레벨로 올렸어요 · grade_prob · 새 진입 "무기 손질"이 열렸어요']]);
    const b2 = boardOf();
    doBuild(b2, kitOf(), F("bench"), "a", "inv", [], [], say);
    expect(b2.sheets.get("a")!.bag.map((r) => [r.item, r.n])).toEqual([["iron", 3], ["wood", 5]]);
    expect(facsHere(kitOf(), "market").map((f) => f.n)).toEqual(["작업대", "텃밭", "의무실"]);
  });
  it("시설 진입: 안 지었으면 까닭과 같이 잠김 / 숨김 · 지었으면 블록 뒤에 시설 카드", () => {
    const e = (hide: string, open = "bench") => readEntry({ id: "e1", place_id: "market", name: "앉기", kind: "facility", ord: 0, rev: 1, data: { open, hide, blocks: [{ id: "x", t: "text", v: { body: [{ t: "의자가 삐걱인다." }] } }] } });
    const chip = (k: Kit, x: ReturnType<typeof e>) => chipsFor(boardOf(), k, [x], "a").map((c) => c.lock);
    const built = () => kitOf(baseOf({ "bench@market": 1 }));
    expect([chip(kitOf(), e("lock")), chip(kitOf(), e("hide")), chip(built(), e("lock")), chip(kitOf(), e("lock", "ghost"))]).toEqual([["작업대를 아직 안 지었어요"], [], [null], ["지금은 쓸 수 없는 시설이에요"]]);
    expect(press(boardOf(), kitOf(), e("hide"), "a", null)).toMatchObject({ ok: false, why: "entry_gone" });
    const b = boardOf();
    expect(press(b, built(), e("lock"), "a", null).ok).toBe(true);
    expect(b.out.lines.map((l) => l.kind)).toEqual(["sys", "acct", "base"]);
    expect(b.out.lines[2]!.card).toMatchObject({ t: "base", fac: "bench", lv: 1, what: "craft" });
    // GM이 시스템으로 누르면 안 지었어도 지나가고 GM에게만 한 줄
    const g = boardOf();
    press(g, kitOf(), e("lock"), null, null);
    expect(g.out.lines.filter((l) => l.kind === "base")).toEqual([]);
    expect(g.out.lines.at(-1)).toMatchObject({ scope: "gm" });
  });
});

describe("공동 창고 — 가방과 같은 규칙", () => {
  const k = kitOf();
  it("넣기: 겹쳐 쌓고 · 가득이면 막힘 · 주고받을 수 없는 것 · 없는 줄 · 가진 것보다 많이 = 막힘(아무것도 안 바뀜)", () => {
    const s = sheet({ bag: [row("b1", "iron", 5), row("b2", "tag", 1), row("b3", "sword", 1, { left: 2 })] });
    const a = storePut(s, [st("s1", "iron", 8)], "b1", 5, 10, k);
    expect(a.ok && [a.rows.map((r) => r.n), a.s.bag.map((r) => r.item)]).toEqual([[10, 3], ["tag", "sword"]]);
    expect([storePut(s, [st("s1", "iron", 8)], "b1", 5, 1, k), storePut(s, [], "b2", 1, 10, k), storePut(s, [], "none", 1, 10, k), storePut(s, [], "b1", 6, 10, k)].map((r) => !r.ok && r.why)).toEqual(["store_full", "item_nogive", "item_gone", "item_gone"]);
    // 칸이 모자라도 겹칠 자리가 있으면 들어가요(칸 수를 줄인 뒤에도)
    expect(storePut(s, [st("s1", "iron", 5), st("s2", "wood", 1)], "b1", 5, 1, k).ok).toBe(true);
    // 반쯤 쓴 장비는 남은 횟수 그대로 따로 한 칸
    const w = storePut(s, [st("s1", "sword", 1, 4)], "b3", 1, 10, k);
    expect(w.ok && w.rows.map((r) => r.left)).toEqual([4, 2]);
  });
  it("꺼내기: 가방에 다 들어가야 해요 · 비용은 여러 칸에서 나눠 빼요", () => {
    const rows = [st("s1", "iron", 8), st("s2", "sword", 1, 2), st("s3", "iron", 4)];
    const a = storeTake(rows, sheet(), "s2", 1, k);
    expect(a.ok && [a.rows.map((r) => r.id), a.s.bag.at(-1)]).toEqual([["s1", "s3"], expect.objectContaining({ item: "sword", left: 2, slot: null })]);
    const full = sheet({ bag: [row("b1", "wood", 10), row("b2", "wood", 10), row("b3", "wood", 10)] });
    expect([storeTake(rows, full, "s1", 1, k), storeTake(rows, sheet(), "s1", 9, k), storeTake(rows, sheet(), "none", 1, k)].map((r) => !r.ok && r.why)).toEqual(["no_room", "store_gone", "store_gone"]);
    expect([storeHave(rows, "iron", k), storePay(rows, [{ i: "iron", c: 9 }]).filter((r) => r.item === "iron").reduce((n, r) => n + r.n, 0), rows.map((r) => r.n)]).toEqual([12, 3, [8, 1, 4]]);
  });
});

describe("글 — 조사 · 쉼표", () => {
  it("이름의 받침에 맞춰 붙어요 · 부탁 · 기록", () => {
    expect([ET.line.built("하람", "의무실", 1, "", []), ET.ask.head("build", "하나", "텃밭", 2), ET.ask.head("take", "하람", "고철", 3), ET.entry.none("텃밭")]).toEqual(["하람이 의무실을 지었어요", "[승인] 하나가 텃밭을 2레벨로 올리려고 해요", "[승인] 하람이 공동 창고에서 고철 ×3을 꺼내려고 해요", "텃밭을 아직 안 지었어요"]);
    expect(ET.store.did1("pay", [{ n: "나무", c: 2 }], "화로")).toBe("화로 비용으로 나무 ×2를 썼어요");
  });
});
