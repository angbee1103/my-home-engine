import { describe, expect, it } from "vitest";
import { validEffect } from "@/lib/world/engine/valid";
import { dropMany, foldChanges, useMany } from "@/lib/world/engine/bag";
import { gotTexts } from "@/lib/world/engine/happen";
import { targetsOf } from "@/lib/world/engine/effDraft";
import { dropClaims } from "@/lib/world/engine/trade";
import type { Change, Effect, ItemDef, Kit, Sheet } from "@/lib/world/engine/types";
import { readBattleAct } from "@/lib/world/battleCard";
import { LISTS_0, checkItem, methodOf } from "@/lib/world/items";
import { checkEffects, ctxOf } from "@/lib/world/lists/check";
import type { Field } from "@/lib/world/lists/spec";
import { RULES_0 } from "@/lib/world/rules";
import { BT } from "@/lib/world/textBag";
import { KINDS } from "@/lib/world/lists/kinds";

/** 여러 개 쓰기 · 여러 명에게 · 여러 개 버리기(W9-②-다 · D11-W9-2 3-5) — 진짜 문으로 하는 일은 tests/db/world-many.test.ts */
const NOW = Date.UTC(2026, 11, 30);
const eff = (k: Effect["k"], v: number | null, o: Partial<Effect> = {}): Effect => ({ k, pick: "", tg: "me", parts: v === null ? [] : [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const item = (id: string, o: Partial<ItemDef> = {}): ItemDef => ({ id, n: id, cat: "c1", rar: "r1", pic: null, d: "", say: "", eff: [], effG: null, when: "any", slot: "", left: 5, unit: "turn", stack: 10, noSell: false, buy: null, sell: null, give: true, ...o }) as ItemDef;
let rolls: number[] = [];
const kitOf = (items: ItemDef[], o: Partial<Kit> = {}): Kit => { let n = 0; return { rules: RULES_0, item: (id) => items.find((i) => i.id === id), method: (c) => methodOf(LISTS_0, c), now: NOW, roll: () => rolls.shift() ?? 1, id: () => `id-${++n}`, battle: false, ...o }; };
const sheet = (id: string, o: Partial<Sheet> = {}): Sheet => ({ id, name: id, alive: true, stats: {}, traits: {}, bars: { hp: 50, pol: 0, men: 100 }, money: 0, bag: [], fx: [], held: {}, claims: [], chk: { hp: 50, pol: 0, men: 100 }, ...o });
const row = (id: string, it: string, n: number, o: object = {}) => ({ id, item: it, grade: null, n, left: null, until: null, slot: null, at: 0, ord: 1, ...o });
const map = (...s: Sheet[]) => new Map(s.map((x) => [x.id, x]));
const use = (all: Map<string, Sheet>, it: ItemDef, n: number, to: { pick?: string | null; picks?: string[] } = {}, o: Partial<Kit> = {}) => useMany(all, { me: "a", pick: to.pick ?? null, picks: to.picks, room: [...all.keys()] }, "r1", n, kitOf([it], o), NOW + 1);

describe("한 번에 여러 개 쓰기", () => {
  const band = item("붕대", { eff: [eff("hp", 20)] });
  it("고른 수만큼 · 가득 차면 멈추고 실제로 쓴 수만 줄어요", () => {
    const got = use(map(sheet("a", { bag: [row("r1", "붕대", 6)] })), band, 2);
    expect(got).toMatchObject({ ok: true, used: 2, changes: [{ t: "bar", k: "hp", by: 40, to: 90 }] });
    expect(got.ok && got.all.get("a")!.bag[0]!.n).toBe(4);
    const all = use(map(sheet("a", { bag: [row("r1", "붕대", 6)] })), band, 6);
    expect(all).toMatchObject({ ok: true, used: 3, changes: [{ by: 50, to: 100 }] });
    expect(all.ok && all.all.get("a")!.bag[0]!.n).toBe(3);
    // 가진 것보다 많이 불러도 있는 만큼 · 처음부터 바뀔 것이 없으면 안 쓴 것
    expect(use(map(sheet("a", { bars: { hp: 1, pol: 0, men: 0 }, bag: [row("r1", "붕대", 2)] })), band, 9)).toMatchObject({ ok: true, used: 2 });
    expect(use(map(sheet("a", { bars: { hp: 100, pol: 0, men: 0 }, bag: [row("r1", "붕대", 2)] })), band, 2)).toEqual({ ok: false, why: "no_change" });
  });
  it("주사위는 개수만큼 따로 굴려요 · 교환이 잠근 것은 안 써요", () => {
    rolls = [1, 5, 3];
    const dice = item("약", { eff: [{ ...eff("hp", null), parts: [{ sign: 1, kind: "dice", v: 1, m: 6 }] }] });
    expect(use(map(sheet("a", { bag: [row("r1", "약", 5)], held: { r1: 2 } })), dice, 5)).toMatchObject({ ok: true, used: 3, changes: [{ by: 9, to: 59 }] });
  });
  it("쓰다가 사망하면 거기서 멈춰요 · 살리는 약은 한 번 살리면 끝 · 플래그 물건은 하나만", () => {
    const poison = item("독", { eff: [eff("hp", -30), eff("stat", 1, { pick: "s1", dur: "perm" })] });
    const fatal = { ...RULES_0, bars: { ...RULES_0.bars, hp: { ...RULES_0.bars.hp, on: true, end: "death" as const } } };
    expect(use(map(sheet("a", { bag: [row("r1", "독", 5)] })), poison, 5, {}, { rules: fatal })).toMatchObject({ ok: true, used: 2 });
    const back = item("살리는 약", { eff: [eff("revive", null, { tg: "pick" }), eff("hp", 5, { tg: "pick" })] });
    expect(use(map(sheet("a", { bag: [row("r1", "살리는 약", 3)] }), sheet("b", { alive: false, bars: { hp: 0, pol: 0, men: 0 } })), back, 3, { pick: "b" }, { rules: { ...RULES_0, revive: "gm" } })).toMatchObject({ ok: true, used: 1 });
    const flag = item("열쇠", { eff: [eff("flag_on", null, { pick: "f1" })] });
    expect(use(map(sheet("a", { bag: [row("r1", "열쇠", 3)] })), flag, 3)).toMatchObject({ ok: true, used: 1, flags: [{ pick: "f1" }] });
  });
  it("고른 여러 명 — 사람마다 온전히 · 물건은 하나씩 · 아무도 안 고르면 안 써져요 · 한 사람이라도 바뀌면 이어서 써요", () => {
    const tea = item("차", { eff: [eff("hp", 10, { tg: "picks", tgN: 2 })] });
    const all = map(sheet("a", { bag: [row("r1", "차", 9)] }), sheet("b", { bars: { hp: 95, pol: 0, men: 0 } }), sheet("c"));
    const got = use(all, tea, 3, { picks: ["b", "c"] });
    expect(got.ok && [...got.all.values()].map((s) => s.bars.hp)).toEqual([50, 100, 80]);
    expect(got).toMatchObject({ used: 3 });
    expect(got.ok && got.all.get("a")!.bag[0]!.n).toBe(6);
    expect(use(all, tea, 1)).toEqual({ ok: false, why: "need_target" });
    expect(readBattleAct({ t: "item", row: "r1", to: null, tos: ["b", "c"] })).toEqual({ t: "item", row: "r1", to: null, tos: ["b", "c"] });
    expect(readBattleAct({ t: "item", row: "r1", to: null, tos: ["b", "b"] })).toBeNull();
  });
  it("걸린 버프 · 너프도 사람마다 — 여러 개면 더한 값과 하나하나의 값(2026-12-30 확인 고침)", () => {
    rolls = [3, 6, 5, 1, 2, 4];
    const trait = { ...RULES_0.traits[0]!, id: "t9", n: "의술" };
    const kit = { rules: { ...RULES_0, traits: [trait] } };
    const candy = item("사탕", { eff: [{ ...eff("trait", null, { pick: "t9", tg: "picks", tgN: 3, dur: "turn", durN: 3 }), parts: [{ sign: 1, kind: "dice", v: 1, m: 6 }] }] });
    const all = map(sheet("a", { name: "물결", bag: [row("r1", "사탕", 3)] }), sheet("b", { name: "조약돌" }));
    const name = (id: string) => all.get(id)!.name;
    const got = use(all, candy, 3, { picks: ["a", "b"] }, kit);
    expect(got).toMatchObject({ ok: true, used: 3 });
    const texts = got.ok ? gotTexts(got.changes, "a", name, kitOf([candy], kit)) : [];
    const sum = (id: string) => (got.ok ? got.all.get(id)!.fx.reduce((n, f) => n + f.amt, 0) : 0);
    expect(texts.map((t) => t.replace(/\(.*\)/, "()"))).toEqual([`물결 의술 +${sum("a")} () · 3턴 동안`, `조약돌 의술 +${sum("b")} () · 3턴 동안`]);
    expect(texts[0]).toMatch(/\(\+\d, \+\d, \+\d\)/);
    expect(BT.line.use("물결", "사탕", "", texts, 3).split("\n")).toEqual(["물결 — 사탕 3개 사용", ...texts]);
    // 하나만 · 나만이면 이름도 하나하나의 값도 없이 한 줄
    rolls = [4];
    const one = use(map(sheet("a", { name: "물결", bag: [row("r1", "사탕", 3)] })), candy, 1, { picks: ["a"] }, kit);
    expect(one.ok && gotTexts(one.changes, "a", () => "물결", kitOf([candy], kit))).toEqual(["의술 +4 · 3턴 동안"]);
  });
  it("대화창에는 한 번처럼 — 막대는 더하고 · 상태이상은 마지막 · 오르내려 제자리면 0", () => {
    const bar = (by: number, to: number): Change => ({ t: "bar", who: "a", k: "hp", by, to });
    const ail = (how: "add" | "up" | "resist", lv: number): Change => ({ t: "ail", who: "a", id: "x", n: "출혈", how, lv });
    expect(foldChanges([bar(5, 55), ail("add", 1), bar(7, 62), ail("up", 2), ail("resist", 2)])).toEqual([bar(12, 62), ail("add", 2)]);
    expect(BT.line.use("하나", "붕대", "", ["체력 +40 (90 / 100)"], 2)).toBe("하나 — 붕대 2개 사용 · 체력 +40 (90 / 100)");
    expect(BT.usedN("붕대", 2, 5)).toContain("2개만");
  });
});

describe("아이템의 대상 〈고른 여러 명〉", () => {
  const W = { stats: [], traits: [], bars: RULES_0.bars };
  it("쓰는 아이템에서 고를 수 있고 · 한 아이템에서 고르는 사람은 한 가지로만", () => {
    expect(targetsOf("item", "hp", "any")).toEqual(["me", "pick", "picks", "room"]);
    expect(targetsOf("equip", "hp", "any")).toEqual(["me"]);
    const e = (o: Partial<Effect>) => eff("hp", 5, o);
    expect(validEffect(e({ tg: "picks", tgN: 3 }), { ctx: "item", when: "any", save: true }, W).ok).toBe(true);
    const f = KINDS.item!.tabs.flatMap((s) => [...s.fields]).find((x) => x.t === "eff" && x.k === "eff") as Extract<Field, { t: "eff" }>;
    const c = ctxOf({ rules: { bars: RULES_0.bars, stats: [], traits: [], eq: [] }, lists: LISTS_0, sys: {}, names: {} } as never);
    const bad = (...l: Effect[]) => checkEffects(l, f, { cat: "c1", when: "any" }, c, "i").bad;
    expect(bad(e({ tg: "picks", tgN: 2 }), e({ tg: "picks", tgN: 2 }))).toEqual([]);
    expect(bad(e({ tg: "pick" }), e({ tg: "picks", tgN: 2 }))).toEqual([{ i: 1, why: "mix" }]);
    void checkItem;
  });
});

describe("여러 개 골라 버리기", () => {
  const kit = kitOf([item("돌"), item("열쇠", { cat: "c4" })], { method: (c) => (c === "c4" ? "key" : "use") });
  const s = sheet("a", { bag: [row("r1", "돌", 3), row("r2", "돌", 10), row("r3", "열쇠", 1), row("r4", "돌", 2)], held: { r4: 1 } });
  it("고른 줄을 한 번에 · 하나라도 못 버리면 아무것도 안 버려요", () => {
    const got = dropMany(s, [{ id: "r1", n: 3 }, { id: "r2", n: 10 }], kit);
    expect(got.ok && got.s.bag.map((b) => b.id)).toEqual(["r3", "r4"]);
    expect(dropMany(s, [{ id: "r1", n: 3 }, { id: "r3", n: 1 }], kit)).toEqual({ ok: false, why: "item_key" });
    expect(dropMany(s, [{ id: "r1", n: 3 }, { id: "r4", n: 2 }], kit)).toEqual({ ok: false, why: "item_held" });
    expect(dropMany(s, [{ id: "r1", n: 4 }], kit)).toEqual({ ok: false, why: "item_gone" });
  });
  it("받을 것도 — 하나라도 없으면 그대로", () => {
    const c = (id: string) => ({ id, item: "돌", grade: null, n: 1, src: "", ord: 1 });
    const t = sheet("a", { claims: [c("c1"), c("c2"), c("c3")] });
    expect(dropClaims(t, ["c1", "c3"])).toMatchObject({ ok: true, s: { claims: [{ id: "c2" }] } });
    expect(dropClaims(t, ["c1", "없음"])).toEqual({ ok: false, why: "item_gone" });
  });
});
