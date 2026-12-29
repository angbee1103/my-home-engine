import { describe, expect, it } from "vitest";
import { bagOf, faceOf } from "@/lib/world/bag";
import { amountOf, applyEffects } from "@/lib/world/engine/apply";
import { begin, dropItem, equipItem, giveItem, unequipItem, useItem as spendItem, usedSlots } from "@/lib/world/engine/bag";
import { EFFECT_CTX, EFFECT_KEYS, TRAIT_EFFECTS, classOf, durationsOf, unitOf, type EffectCtx, type EffectKey } from "@/lib/world/engine/effects";
import { condOk, endOf, passTurn, scoreOf, stunned, sumOf, tidy } from "@/lib/world/engine/sheet";
import type { Effect, ItemDef, Kit, Sheet } from "@/lib/world/engine/types";
import { validEffect, type EffectSpot } from "@/lib/world/engine/valid";
import { LISTS_0, checkItem, methodOf, readItem, readLists } from "@/lib/world/items";
import { LAB_SLOT, labItems } from "@/lib/world/lab";
import { BAG, EFFECT } from "@/lib/world/limits";
import { RULES_0, bagShort, checkRule, lockedChange, readRules, type CharRules } from "@/lib/world/rules";
import { EFFECT_NAME, GROUP_NAME, effectName, fxText, signed } from "@/lib/world/textEffect";
import { groupOf } from "@/lib/world/engine/effects";

/** 규칙 엔진의 셈(W3-①) — DB 없이. 진짜 문으로 하는 일은 tests/db/world-state.test.ts */
const NOW = Date.UTC(2026, 11, 1);
const H = 3_600_000;
const num = (v: number) => ({ sign: (v < 0 ? -1 : 1) as 1 | -1, kind: "num" as const, v: Math.abs(v) });
const eff = (k: EffectKey, v: number | null, o: Partial<Effect> = {}): Effect => ({ k, pick: "", tg: "me", parts: v === null ? [] : [num(v)], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const RULES: CharRules = { ...RULES_0, bag: 5, bars: { hp: { on: true, n: "체력", start: 100, regen: 0, end: "death" as const, mut: "", grace: 24, mutE: [] }, pol: { on: true, n: "오염도", start: 0, regen: 0, end: "none" as const, mut: "", grace: 24, mutE: [] }, men: { on: true, n: "정신력", start: 100, regen: 0, end: "none" as const, mut: "", grace: 24, mutE: [] } } };
const item = (id: string, o: Partial<ItemDef> = {}): ItemDef => ({ id, n: id, cat: "c1", rar: "r1", pic: null, d: "", say: "", eff: [], effG: null, when: "any", slot: "", left: 5, unit: "turn", stack: 10, noSell: false, buy: null, sell: null, give: true, ...o });
function kitOf(items: ItemDef[], o: Partial<Kit> = {}, rules = RULES): Kit {
  let n = 0;
  return { rules, item: (id) => items.find((i) => i.id === id), method: (c) => methodOf(LISTS_0, c), now: NOW, roll: (a) => a, id: () => `id-${++n}`, battle: false, ...o };
}
const sheet = (o: Partial<Sheet> = {}): Sheet => ({ id: "a", name: "하나", alive: true, stats: { s1: 5, s2: 5, s3: 5, s4: 5 }, traits: { t1: 1, t2: 1, t3: 1 }, bars: { hp: 50, pol: 50, men: 50 }, money: 0, bag: [], fx: [], held: {}, claims: [], ...o });
const row = (id: string, it: string, o: object = {}) => ({ id, item: it, grade: null, n: 1, left: null, until: null, slot: null, at: 0, ord: 1, ...o });
const map = (...s: Sheet[]) => new Map(s.map((x) => [x.id, x]));
const me = { me: "a", pick: null, room: ["a"] };
const run = (e: Effect[], s: Sheet, kit = kitOf([])) => applyEffects(e, map(s), me, { ctx: "item", from: "물건", ref: "i" }, kit, NOW + H);
const W = { stats: RULES.stats, traits: RULES.traits, bars: RULES.bars };

describe("효과 종류 예순넷", () => {
  it("수 · 갈래 · 단위가 정한 그대로이고, 배포 뒤 못 바꾸는 열쇠 이름이 그대로예요", () => {
    expect(EFFECT_KEYS.length).toBe(64);
    expect(EFFECT_KEYS.join(" ")).toMatchInlineSnapshot(`"hp pol men ail_add ail_cure ail_resist revive mut_cure mut_delay stat trait roll_stat roll_search roll_explore roll_craft roll_flee roll_summon roll_heal dice_adv reroll atk crit_rate crit_mult crit_dice aoe multi counter sure_crit def dodge dmg_cut taunt cover foe_atk_down foe_ail pet_atk heal_dice heal_amt craft_rate grade_prob grade_score mat_keep harvest_rate harvest_amt grow_fast farm_slots explore_bonus gauge gauge_slow pol_slow men_slow shop_price favor gacha_luck bond act_max act_refill stun learn_recipe flag_on place_open info_get handout_get pet_get"`);
    expect(new Set(EFFECT_KEYS.map(groupOf)).size).toBe(12);
    expect(EFFECT_KEYS.every((k) => EFFECT_NAME[k] && GROUP_NAME[groupOf(k)])).toBe(true);
    // 숫자만 되는 것(D11 7장 2번 + 판정 보너스 일곱 — 확정 2026-12-25 · D11-W7-5 12-8 ⓒ)
    expect(EFFECT_KEYS.filter((k) => unitOf(k) === "N")).toEqual(["mut_delay", "roll_stat", "roll_search", "roll_explore", "roll_craft", "roll_flee", "roll_summon", "roll_heal", "grade_score", "harvest_amt", "farm_slots", "explore_bonus", "act_max"]);
    expect(TRAIT_EFFECTS.length, "특성에 붙이는 효과(시안 World-Set의 서른둘)").toBe(32);
    expect(TRAIT_EFFECTS.some((k) => unitOf(k) === "x" || classOf(k) === "one")).toBe(false);
  });

  it("놓이는 곳마다 고를 수 있는 지속(시안 durIds)", () => {
    const D = (c: EffectCtx, k: EffectKey) => durationsOf(c, k).join();
    expect([D("item", "hp"), D("place", "hp"), D("equip", "hp"), D("ail", "hp")]).toEqual(["now", "enter,pturn,phour", "", "now"]);
    expect([D("item", "stat"), D("reward", "stat"), D("skill", "stat"), D("equip", "stat")]).toEqual(["turn,bat,hour,move,story,perm", "turn,hour,move,story,perm", "turn,bat,hour,move,story,always", "always"]);
    expect([D("item", "roll_search"), D("item", "shop_price"), D("item", "reroll"), D("equip", "reroll")]).toEqual(["next,turn,bat,hour,move,story,perm", "next,hour,move,story,perm", "next", ""]);
    expect([D("item", "act_max"), D("item", "stun"), D("ail", "stun"), D("equip", "stun"), D("skill", "stun")]).toEqual(["day,hour,story,perm", "turn,bat,hour", "always", "", "turn,bat,hour"]);
    // 어느 자리에서도 못 쓰는 효과는 없어요
    for (const k of EFFECT_KEYS) expect(EFFECT_CTX.some((c) => durationsOf(c, k).length), k).toBe(true);
  });
});

describe("효과 한 줄의 검사", () => {
  const why = (raw: unknown, at: EffectSpot = { ctx: "item", when: "any" }, w: object = {}) => {
    const r = validEffect(raw, at, { ...W, ...w });
    return r.ok ? [] : r.why;
  };
  it("바른 것은 정해진 칸만 남아요", () => {
    const r = validEffect({ ...eff("stat", 2, { pick: "s1", dur: "turn", durN: 3 }), evil: 1, parts: [{ ...num(2), evil: 1 }] }, { ctx: "item", when: "any" }, W);
    expect(r).toEqual({ ok: true, value: { k: "stat", pick: "s1", tg: "me", parts: [{ sign: 1, kind: "num", v: 2 }], min: null, max: null, unit: "n", dur: "turn", durN: 3, cond: "none" } });
  });
  it.each([
    ["모르는 효과", eff("xx" as EffectKey, 1), ["kind"]],
    ["물려받은 이름", eff("constructor" as EffectKey, 1), ["kind"]],
    ["고를 것을 안 고름", eff("stat", 2, { dur: "perm" }), ["pick"]],
    ["없는 스탯", eff("stat", 2, { pick: "zz", dur: "perm" }), ["pick"]],
    ["한 번 바뀌는 것을 N턴", eff("hp", 2, { dur: "turn", durN: 3 }), ["dur"]],
    ["턴 수 0", eff("stat", 2, { pick: "s1", dur: "turn", durN: 0 }), ["dur"]],
    ["조각 없음", eff("hp", null), ["parts"]],
    ["조각이 너무 많음", eff("hp", 1, { parts: Array.from({ length: EFFECT.parts + 1 }, () => num(1)) }), ["parts"]],
    ["없는 면의 주사위", eff("hp", 1, { parts: [{ sign: 1, kind: "dice", v: 1, m: 7 }] }), ["parts"]],
    ["숫자가 아님", eff("hp", 1, { parts: [{ sign: 1, kind: "num", v: Number.NaN }] }), ["parts"]],
    ["숫자만 되는 효과에 %", eff("act_max", 1, { pick: "search", dur: "day", unit: "p" }), ["unit"]],
    ["최소가 최대보다 큼", eff("hp", 1, { min: 5, max: 2 }), ["range"]],
    ["전투 밖에서도 쓰는 것에 이번 전투", eff("stat", 1, { pick: "s1", dur: "bat" }), ["bat_when"]],
    ["적에게 · 전투 밖", eff("hp", -5, { tg: "foe1" }), ["foe_when"]],
    ["나를 부활", eff("revive", null), ["self_revive"]],
    ["조건의 상태가 없음", eff("hp", 1, { cond: "le", condV: 30 }), ["cond"]],
  ] as const)("%s = 거절", (_n, raw, want) => expect(why(raw)).toEqual(want));
  it("자리 · 세계에 따라", () => {
    expect(why(eff("hp", 1), { ctx: "equip" })).toEqual(["ctx"]);
    expect(why(eff("stat", 1, { pick: "s1", dur: "always", tg: "pick" }), { ctx: "equip" })).toEqual(["target"]);
    expect(why(eff("pol", 1), undefined, { bars: { ...W.bars, pol: { on: false } } })).toEqual(["off"]);
    expect(why(eff("crit_mult", 1, { dur: "next" }), undefined, { crit: "add" })).toEqual(["off"]);
    expect(why(eff("ail_add", null, { pick: "x1" }), { ctx: "ail", self: "x1" })).toEqual(["self_ail"]);
    expect(why(eff("hp", -5, { tg: "foe1" }), { ctx: "item", when: "bat" })).toEqual([]);
    for (const raw of [null, 3, "hp", [], {}]) expect(why(raw)).toEqual(["kind"]);
  });
});

describe("효과 걸기", () => {
  it("값: 조각을 차례로 더하고 빼고 · 최소와 최대 · 스탯의 배수 · 상태의 지금 값 · 대상의 값", () => {
    const [a, b] = [sheet(), sheet({ id: "b", stats: { s1: 9 }, bars: { hp: 10, pol: 0, men: 0 } })];
    const v = (parts: Effect["parts"], min: number | null = null, max: number | null = null) => amountOf({ parts, min, max }, a, b, kitOf([], { roll: (n, m) => n * m }));
    expect(v([num(5), num(-2)])).toBe(3);
    expect(v([{ sign: 1, kind: "dice", v: 2, m: 6 }, num(3)])).toBe(15);
    expect(v([{ sign: 1, kind: "stat", v: "s1", mul: 1.5 }])).toBe(7.5);
    expect(v([{ sign: 1, kind: "stat", v: "s1", who: "tg" }])).toBe(9);
    expect(v([{ sign: 1, kind: "stat", v: "s1", who: "hi" }])).toBe(9);
    expect(v([{ sign: 1, kind: "bar", v: "hp" }])).toBe(50);
    expect([v([num(50)], null, 20), v([num(1)], 5)]).toEqual([20, 5]);
  });
  it("상태는 0 ~ 100에서 멈추고 · 안 바뀌면 바뀐 것이 없다고 해요 · 끈 상태는 안 바뀌어요", () => {
    expect(run([eff("hp", 80)], sheet()).changes).toEqual([{ t: "bar", who: "a", k: "hp", by: 50, to: 100 }]);
    expect(run([eff("hp", -80)], sheet()).all.get("a")!.bars.hp).toBe(0);
    expect(run([eff("hp", 5)], sheet({ bars: { hp: 100, pol: 0, men: 0 } })).changes).toEqual([]);
    const off = kitOf([], {}, { ...RULES, bars: { ...RULES.bars, pol: { ...RULES.bars.pol, on: false } } });
    expect(run([eff("pol", 5)], sheet(), off).changes).toEqual([]);
  });
  it("덜 오르기 · 덜 깎이기: 오염도는 오를 때만 · 정신력은 깎일 때만 줄어요(100%를 넘어도 거꾸로 안 가요)", () => {
    const slow = (k: EffectKey, amt: number) => ({ id: "f", k, pick: "", amt, unit: "p" as const, cond: "none" as const, condP: null, condV: null, ctx: "equip" as const, from: "", ref: "r", ends: "worn" as const, left: null, until: null, ord: 1 });
    const bar = (fx: Sheet["fx"], k: "pol" | "men", by: number) => run([eff(k, by)], sheet({ fx })).all.get("a")!.bars[k];
    expect([bar([slow("pol_slow", 50)], "pol", 20), bar([slow("pol_slow", 50)], "pol", -20), bar([slow("men_slow", 50)], "men", -20), bar([slow("men_slow", 50)], "men", 20)]).toEqual([60, 30, 40, 70]);
    expect(bar([slow("pol_slow", 80), slow("pol_slow", 80)], "pol", 20)).toBe(50);
  });
  it("버프: 겹쳐 쓰면 더해지고 · 숫자 다음에 % · 0 밑으로는 안 내려가요 · 값은 걸린 순간 그대로예요", () => {
    const kit = kitOf([], { roll: () => 4 });
    const two = run([eff("stat", 2, { pick: "s1", dur: "turn", durN: 2 }), eff("stat", 20, { pick: "s1", dur: "hour", durN: 1, unit: "p" }), eff("stat", 0, { pick: "s1", dur: "story", parts: [{ sign: 1, kind: "dice", v: 1, m: 6 }] })], sheet(), kit).all.get("a")!;
    expect(scoreOf(two, kit, "stat", "s1")).toBe(5 + 2 + 4 + 1);
    expect(two.fx.map((f) => [f.ends, f.left, f.until])).toEqual([["turn", 2, null], ["time", null, NOW + H], ["story", null, null]]);
    expect(scoreOf(run([eff("stat", -9, { pick: "s1", dur: "turn", durN: 1 })], sheet()).all.get("a")!, kit, "stat", "s1")).toBe(0);
    expect(scoreOf(two, kit, "stat", "s2")).toBe(5);
  });
  it("영구 스탯은 원래 점수를 올리고 설정의 끝(1 ~ 10)에서 멈춰요", () => {
    const up = (v: number, was = 5) => run([eff("stat", v, { pick: "s1", dur: "perm" })], sheet({ stats: { s1: was } }));
    expect([up(1).all.get("a")!.stats.s1, up(1).all.get("a")!.fx.length, up(99).all.get("a")!.stats.s1, up(-99).all.get("a")!.stats.s1, up(1, 10).changes.length]).toEqual([6, 0, 10, 1, 0]);
  });
  it("조건: 상태가 N 이하일 때만 · 걸린 뒤에도 볼 때마다 다시 봐요", () => {
    const kit = kitOf([]);
    const s = run([eff("stat", 3, { pick: "s1", dur: "turn", durN: 5, cond: "le", condP: "hp", condV: 30 })], sheet()).all.get("a")!;
    expect([scoreOf(s, kit, "stat", "s1"), scoreOf({ ...s, bars: { ...s.bars, hp: 30 } }, kit, "stat", "s1")]).toEqual([5, 8]);
    expect(run([eff("hp", 5, { cond: "le", condP: "hp", condV: 30 })], sheet()).changes).toEqual([]);
    expect([condOk({ cond: "inBat", condP: null, condV: null }, s, kit), condOk({ cond: "outBat", condP: null, condV: null }, s, kit), condOk({ cond: "tz", condP: null, condV: "x" }, s, kit)]).toEqual([false, true, false]);
  });
  it("특성이 늘 주는 것: 점수 × 1점당 값", () => {
    const r = { ...RULES, traits: [{ id: "t1", n: "의술", d: "", e: "heal_dice" as const, u: "n" as const, v: 2 }] };
    expect(sumOf(sheet({ traits: { t1: 3 } }), kitOf([], {}, r), "heal_dice")).toEqual({ n: 6, p: 0 });
  });
  it("사망한 사람에게는 안 걸려요 · 같은 방 전원은 모두에게", () => {
    const got = applyEffects([eff("hp", 5, { tg: "room" })], map(sheet(), sheet({ id: "b" }), sheet({ id: "c", alive: false })), { me: "a", pick: null, room: ["a", "b", "c"] }, { ctx: "item", from: "", ref: null }, kitOf([]), 0);
    expect(got.changes.map((c) => c.who)).toEqual(["a", "b"]);
  });
});

describe("턴 · 시간", () => {
  const fx = (o: object) => ({ id: "f", k: "stat" as const, pick: "s1", amt: 1, unit: "n" as const, cond: "none" as const, condP: null, condV: null, ctx: "item" as const, from: "", ref: null, ends: "turn" as const, left: 1, until: null, ord: 1, ...o });
  it("한 턴: N턴 효과와 장착 중인 턴제 장비만 줄고 · 0이면 장비와 그 효과가 같이 사라져요", () => {
    const pipe = item("pipe", { cat: "c2", slot: "e1" });
    const mask = item("mask", { cat: "c2", slot: "e2", unit: "hour" });
    const s = sheet({
      bag: [row("w1", "pipe", { slot: "e1", left: 2 }), row("w2", "mask", { slot: "e2", left: 100, until: NOW + H }), row("b1", "pipe", { left: 3 })],
      fx: [fx({ id: "x1", left: 2 }), fx({ id: "x2", ends: "worn", ref: "w1", left: null }), fx({ id: "x3", ends: "story", left: null })],
    });
    const kit = kitOf([pipe, mask]);
    const one = passTurn(s, kit);
    expect([one.bag.map((b) => b.left), one.fx.map((f) => f.left)]).toEqual([[1, 100, 3], [1, null, null]]);
    const two = passTurn(one, kit);
    expect([two.bag.map((b) => b.id), two.fx.map((f) => f.id)]).toEqual([["w2", "b1"], ["x3"]]);
  });
  it("시간: 지난 것만 치우고 · 바뀐 것이 없으면 그대로(같은 것)를 돌려줘요", () => {
    const s = sheet({ bag: [row("w2", "mask", { slot: "e2", left: 10, until: NOW })], fx: [fx({ id: "x2", ends: "worn", ref: "w2", left: null }), fx({ id: "x3", ends: "time", left: null, until: NOW + 1 })] });
    expect(tidy(s, NOW - 1)).toBe(s);
    expect([tidy(s, NOW).bag, tidy(s, NOW).fx.map((f) => f.id)]).toEqual([[], ["x3"]]);
    expect(endOf(s, "story")).toBe(s);
    expect(endOf(sheet({ fx: [fx({ ends: "story", left: null })] }), "story").fx).toEqual([]);
  });
  it("행동 못 함: 고른 일과 '모든 행동'만 막아요", () => {
    const s = (pick: string) => sheet({ fx: [fx({ k: "stun", pick })] });
    expect([stunned(s("item"), "item", kitOf([])), stunned(s("item"), "move", kitOf([])), stunned(s("all"), "battle", kitOf([])), stunned(sheet(), "item", kitOf([]))]).toEqual([true, false, true, false]);
  });
});

describe("가방", () => {
  const herb = item("herb", { stack: 10 });
  it("넣기: 덜 찬 줄부터 · 칸이 모자라면 사람이 고르는 일은 하나도 안 넣고 · 엔진은 들어가는 만큼", () => {
    const kit = kitOf([herb]);
    const s = sheet({ bag: [row("b1", "herb", { n: 8 })] });
    const ok = giveItem(s, herb, 5, kit, "strict");
    expect([ok.s.bag.map((b) => b.n), ok.rest]).toEqual([[10, 3], 0]);
    expect(giveItem(s, herb, 99, kit, "strict")).toEqual({ s, rest: 99 });
    const part = giveItem(s, herb, 99, kit, "engine");
    expect([part.s.bag.map((b) => b.n), part.rest]).toEqual([[10, 10, 10, 10, 10], 57]);
    expect(giveItem(s, herb, 99, kit, "force").rest, "시작 아이템은 칸을 안 봐요").toBe(0);
    expect(giveItem(s, herb, 99_999, kitOf([herb], {}, { ...RULES, bag: 0 }), "engine").s.bag.length, "제한 없음의 안전 끝").toBe(BAG.safe);
    // 등급이 다르거나 쓰던 것과는 안 겹쳐요
    expect(giveItem(s, herb, 1, kit, "strict", 2).s.bag.length).toBe(2);
    expect(giveItem(sheet({ bag: [row("b1", "herb", { left: 2 })] }), herb, 1, kit, "strict").s.bag.length).toBe(2);
  });
  it("쓰기: 하나 줄고 · 바뀔 것이 없거나 아직 못 하는 효과면 물건도 그대로예요", () => {
    const band = item("band", { eff: [eff("hp", 10)] });
    const kit = kitOf([band, item("candy"), item("book", { cat: "c5", eff: [eff("learn_recipe", null, { pick: "r" })] }), item("bomb", { when: "bat" }), item("mix", { eff: [eff("hp", 5), eff("flag_on", null, { pick: "x" })] })]);
    const s = sheet({ bag: ["band", "candy", "book", "bomb", "mix"].map((i, n) => row(`b${n}`, i, { n: i === "band" ? 2 : 1 })) });
    const eat = (r: string, x: Sheet = s) => spendItem(map(x), me, r, kit, 0);
    const a = eat("b0");
    expect(a.ok && [a.all.get("a")!.bars.hp, a.all.get("a")!.bag[0]!.n]).toEqual([60, 1]);
    const c = eat("b1");
    expect(c.ok && [c.changes, c.all.get("a")!.bag.length], "효과가 없는 물건은 그냥 먹어져요").toEqual([[], 4]);
    expect([eat("b2"), eat("b3"), eat("zz")].map((r) => !r.ok && r.why)).toEqual(["no_change", "item_bat", "item_gone"]); // 없는 레시피의 책은 바뀔 것이 없어서 안 사라져요(W7-①)
    // 플래그 켜기 · 장소 열기는 문이 범위대로 켜요(W5-② · D11-W5-2 6장 5번) — 물건은 쓰이고 켤 것을 돌려줘요
    const mix = eat("b4");
    expect(mix.ok && [mix.flags, mix.all.get("a")!.bars.hp]).toEqual([[{ k: "flag_on", pick: "x", who: ["a"] }], 55]);
    expect(eat("b0", { ...s, bars: { hp: 100, pol: 0, men: 0 } })).toEqual({ ok: false, why: "no_change" });
    expect(s.bag[0]!.n, "넘겨준 한 벌은 안 바뀌어요").toBe(2);
  });
  it("장착 → 해제 → 장착: 시간제 장비의 남은 시간이 안 늘어나요", () => {
    const mask = item("mask", { cat: "c2", slot: "e2", unit: "hour", left: 2, stack: 5, eff: [eff("pol_slow", 50, { unit: "p", dur: "always" })] });
    const s = sheet({ bag: [row("b1", "mask", { n: 2 })] });
    const on = equipItem(s, "b1", null, kitOf([mask]));
    if (!on.ok) throw new Error(on.why);
    const w = on.s.bag.find((b) => b.slot)!;
    expect([on.slot, w.until, w.left, on.s.bag[0]!.n, on.s.fx.length]).toEqual(["방어구", NOW + 2 * H, 7200, 1, 1]);
    const off = unequipItem(on.s, w.id, kitOf([mask], { now: NOW + H }));
    if (!off.ok) throw new Error(off.why);
    const b = off.s.bag.find((x) => x.id === w.id)!;
    expect([b.left, b.slot, b.until, off.s.fx.length]).toEqual([3600, null, null, 0]);
    const again = equipItem(off.s, w.id, null, kitOf([mask], { now: NOW + 5 * H }));
    expect(again.ok && again.s.bag.find((x) => x.slot)!.until).toBe(NOW + 6 * H);
  });
  it("하나도 안 쓴 장비를 벗으면 새것으로 돌아가 다시 겹쳐져요 · 다 찼으면 고른 칸과 바꿔요", () => {
    const pipe = item("pipe", { cat: "c2", slot: "e1", stack: 5 });
    const knife = item("knife", { cat: "c2", slot: "e1", stack: 1 });
    const kit = kitOf([pipe, knife]);
    const on = equipItem(sheet({ bag: [row("b1", "pipe", { n: 3 }), row("b2", "knife", { ord: 2 })] }), "b1", null, kit);
    if (!on.ok) throw new Error(on.why);
    const swap = equipItem(on.s, "b2", null, kit);
    expect(swap.ok && [swap.off?.id, swap.s.bag.filter((b) => !b.slot).map((b) => [b.item, b.n]), swap.s.bag.find((b) => b.slot)!.item]).toEqual(["pipe", [["pipe", 3]], "knife"]);
    const two = kitOf([pipe, knife], {}, { ...RULES, eq: [{ id: "e1", n: "무기", c: 2, k: "txt" }] });
    const both = equipItem(on.s, "b2", null, two);
    expect(both.ok && both.s.bag.filter((b) => b.slot).map((b) => b.at)).toEqual([0, 1]);
    expect(equipItem(sheet({ bag: [row("b1", "x")] }), "b1", null, kitOf([item("x", { cat: "c2", slot: "zz" })]))).toEqual({ ok: false, why: "no_slot" });
  });
  it("가방이 가득이면: 벗기 · 여러 개 든 줄에서 바꾸기는 막히고 · 한 개짜리와 바꾸기는 돼요", () => {
    const pipe = item("pipe", { cat: "c2", slot: "e1", stack: 5 });
    const knife = item("knife", { cat: "c2", slot: "e1", stack: 1 });
    const full = (first: ReturnType<typeof row>) => sheet({ bag: [first, ...[1, 2, 3, 4].map((i) => row(`h${i}`, "herb", { n: 10, ord: i + 1 })), row("w", "knife", { slot: "e1", left: 2, ord: 9 })] });
    const kit = kitOf([pipe, knife, herb]);
    expect(unequipItem(full(row("b1", "pipe")), "w", kit)).toEqual({ ok: false, why: "bag_full" });
    expect(equipItem(full(row("b1", "pipe", { n: 2 })), "b1", null, kit)).toEqual({ ok: false, why: "bag_full" });
    const ok = equipItem(full(row("b1", "pipe")), "b1", null, kit);
    expect(ok.ok && usedSlots(ok.s)).toBe(5);
  });
  it("버리기: 가진 만큼만 · 중요 아이템은 못 버려요 · 장착한 것은 먼저 벗어야 해요", () => {
    const kit = kitOf([herb, item("key", { cat: "c4" })]);
    const s = sheet({ bag: [row("b1", "herb", { n: 3 }), row("b2", "key"), row("w", "herb", { slot: "e1" })] });
    const got = dropItem(s, "b1", 2, kit);
    expect(got.ok && got.s.bag[0]!.n).toBe(1);
    expect([dropItem(s, "b1", 4, kit), dropItem(s, "b2", 1, kit), dropItem(s, "w", 1, kit)].map((r) => !r.ok && r.why)).toEqual(["item_gone", "item_key", "item_gone"]);
  });
  it("처음 상태: 시작값 · 시작 화폐 · 시작 아이템(지워진 것은 건너뜀)", () => {
    const r = { ...RULES, money: 30, bag: 1, items: [{ item: "herb", n: 12 }, { item: "none", n: 1 }], bars: { ...RULES.bars, hp: { on: true, n: "체력", start: 70, regen: 0, end: "death" as const, mut: "", grace: 24, mutE: [] } } };
    const s = begin({ id: "a", name: "하나", stats: {}, traits: {} }, kitOf([herb], {}, r));
    expect([s.bars.hp, s.money, s.bag.map((b) => b.n)]).toEqual([70, 30, [10, 2]]);
  });
});

describe("아이템 · 목록 설정 · 규칙", () => {
  const eq = RULES.eq;
  const bad = (o: object) => {
    const r = checkItem("i", { n: "물건", cat: "c1", ...o }, LISTS_0, W, eq);
    return r.ok ? [] : r.why;
  };
  it("틀린 칸의 이름을 알려 주고 · 안 쓰는 칸은 비워요", () => {
    expect([bad({ n: "" }), bad({ cat: "zz" }), bad({ rar: "zz" }), bad({ eff: [eff("hp", null)] }), bad({ cat: "c2", slot: "zz" }), bad({ stack: 0 }), bad({ buy: -1 }), bad({ pic: "../x" }), bad({ when: "x" })]).toEqual([["n"], ["cat"], ["rar"], ["eff"], ["slot"], ["stack"], ["price"], ["pic"], ["when"]]);
    const key = checkItem("i", { n: "열쇠", cat: "c4", buy: 5, eff: [eff("hp", 1)] }, LISTS_0, W, eq);
    expect(key.ok && [key.value.buy, key.value.eff, key.value.give, key.value.noSell]).toEqual([null, [], false, true]);
  });
  it("저장된 뒤 규칙이 바뀌면 안 맞게 된 효과 줄만 빠지고 물건은 남아요", () => {
    const data = { cat: "c1", eff: [eff("hp", 5), eff("stat", 1, { pick: "gone", dur: "perm" })] };
    expect(readItem("i", "물건", data, LISTS_0, W, eq).eff.map((e) => e.k)).toEqual(["hp"]);
    expect(readItem("i", "칼", { cat: "c2", slot: "gone" }, LISTS_0, W, eq)).toMatchObject({ cat: "c2", slot: "", eff: [] });
    for (const junk of [null, 3, [], { cat: 1, eff: "x", stack: "y" }]) expect(readItem("i", "물건", junk, LISTS_0, W, eq).n).toBe("물건");
  });
  it("목록 설정은 없거나 틀리면 기본 세트", () => {
    expect(readLists(undefined)).toEqual(LISTS_0);
    expect(readLists({ cats: [{ id: "c1", n: "물약", m: "use" }], rars: "x", coin: "골드" })).toEqual({ boards: [], cats: [{ id: "c1", n: "물약", m: "use", a: "" }], rars: LISTS_0.rars, coin: "골드", loveW: true, madness: { when: "below", n: 30 }, bond: LISTS_0.bond });
  });
  it("연습 물건 스물여섯 가지가 모두 검사를 지나요(처음 세계의 규칙 + 켠 상태 + 그림형 장비칸 · W3-②의 주고받기 끈 도장 · 돌멩이 포함)", () => {
    const eq3 = [...eq, { id: "e3", n: LAB_SLOT }];
    const list = labItems(RULES_0, { arm: "e1", body: "e2", ring: "e3" });
    expect(list.length).toBe(26);
    expect(new Set(list.map((x) => x.n)).size).toBe(26);
    for (const x of list) expect(checkItem("i", { ...x.data, n: x.n }, LISTS_0, W, eq3), x.n).toMatchObject({ ok: true });
  });
  it("세계 규칙의 새 칸: 처음 값 · 틀린 값 · 캐릭터가 있을 때 잠긴 것 · 옛 특성 줄도 읽혀요", () => {
    expect(readRules({})).toEqual(RULES_0);
    expect(checkRule("traits", [{ id: "t1", n: "의술", d: "" }])?.value).toEqual([{ id: "t1", n: "의술", d: "", e: "", u: "n", v: 1 }]);
    const t = (o: object) => checkRule("traits", [{ id: "t1", n: "의술", d: "", e: "dodge", u: "p", v: 1, ...o }]);
    expect([t({}) !== null, t({ e: "hp" }), t({ u: "n" }), t({ v: 0 }), t({ v: "1" })]).toEqual([true, null, null, null, null]);
    const b = RULES_0.bars;
    expect([checkRule("bars", { ...b, hp: { ...b.hp, on: false } }), checkRule("bars", { ...b, pol: { on: true, n: "체력", start: 0, regen: 0, end: "death" as const, mut: "", grace: 24, mutE: [] } }), checkRule("bars", { ...b, hp: { ...b.hp, start: 101 } })], "모두 끔 · 겹친 이름 · 범위 밖").toEqual([null, null, null]);
    expect([checkRule("eq", [{ id: "e1", n: "무기", c: 4, k: "txt" }]), checkRule("items", [{ item: "a", n: 1 }, { item: "a", n: 1 }]), checkRule("bag", 61), checkRule("money", 1.5)]).toEqual([null, null, null, null]);
    expect(lockedChange(RULES, { ...RULES, bars: { ...RULES.bars, men: { ...RULES.bars.men, on: false } } })).toBe("bars");
    expect(lockedChange(RULES, { ...RULES, eq: [RULES.eq[0]!] })).toBe("eq");
    expect(lockedChange(RULES, { ...RULES, money: 10, bag: 3, eq: RULES.eq.map((e) => ({ ...e, n: `${e.n}!`, k: "img" as const })) })).toBeNull();
    expect([bagShort(4, 5), bagShort(5, 5), bagShort(0, 5)], "0 = 제한 없음").toEqual([true, false, false]);
  });
});

describe("화면으로 나가는 모양", () => {
  it("겉에는 막대 · 올라간 점수 · 장착한 것의 이름 · 걸린 효과까지 · 가방과 돈은 안에만", () => {
    const pipe = item("pipe", { n: "쇠파이프", cat: "c2", slot: "e1", eff: [eff("stat", 2, { pick: "s1", dur: "always" })] });
    const kit = kitOf([pipe, item("band", { eff: [eff("hp", 1, { tg: "pick" })] })]);
    const on = equipItem(sheet({ money: 7, bag: [row("b1", "pipe"), row("b2", "band", { n: 3 })] }), "b1", null, kit);
    if (!on.ok) throw new Error(on.why);
    const s = run([eff("stat", 5, { pick: "s1", dur: "turn", durN: 2 })], on.s, kit).all.get("a")!;
    const f = faceOf(s, kit, RULES);
    expect([f.bars, f.worn, f.end]).toEqual([{ hp: 50, pol: 50, men: 50 }, [{ slot: "e1", at: 0, n: "쇠파이프", pic: null }], null]);
    expect([f.stats.s1, s.stats.s1], "올라간 값 · 원래 점수").toEqual([12, 5]);
    expect(f.fx.map((x) => [x.from, x.amt, x.ends, x.left, x.good, x.on])).toEqual([["쇠파이프", 2, "worn", null, true, true], ["물건", 5, "turn", 2, true, true]]);
    expect(JSON.stringify(f), "가방 속 · 화폐는 0").not.toMatch(/band|money|"item"/);
    const b = bagOf(s, kit, LISTS_0, RULES, true);
    expect([b.money, b.used, b.max, b.bag.map((i) => [i.n, i.c, i.aim]), b.worn.length]).toEqual([7, 1, 5, [["band", 3, true]], 1]);
    expect(JSON.stringify(b), "아이템의 효과 줄은 안 실려요").not.toContain("parts");
  });
  it("효과의 글: 세계 설정의 이름을 따라가요", () => {
    const r = { ...RULES, bars: { ...RULES.bars, hp: { on: true, n: "생명", start: 100, regen: 0, end: "death" as const, mut: "", grace: 24, mutE: [] } } };
    const f = (k: EffectKey, pick: string, amt: number, unit: "n" | "p" = "n") => fxText({ k, pick, amt, unit }, r);
    expect([effectName("hp", r), f("stat", "s1", 2), f("stat", "s1", -10, "p"), f("stun", "item", 0), f("pol_slow", "", 50, "p"), f("roll_stat", "s3", 1)]).toEqual(["생명 ±", "힘 +2", "힘 −10%", "행동 못 함 (아이템 쓰기)", "오염도 덜 오르기 +50%", "관찰 판정 +1"]);
    expect([signed(1234.567), signed(-0.5), signed(0)]).toEqual(["+1,234.57", "−0.5", "+0"]);
  });
});
