import { describe, expect, it } from "vitest";
import { readFarm, readRecipe, type CraftSet, CRAFT_SET_0, FARM_SET_0 } from "@/lib/world/crafts";
import { actMax } from "@/lib/world/engine/acts";
import { applyEffects } from "@/lib/world/engine/apply";
import { readEntry } from "@/lib/world/engine/blocks";
import { doCraft } from "@/lib/world/engine/craft";
import { NO_TURN, durationsOf } from "@/lib/world/engine/effects";
import { doPlant, doReap } from "@/lib/world/engine/farm";
import { changeText } from "@/lib/world/engine/happen";
import { fxLine } from "@/lib/world/engine/happenText";
import { turnOver } from "@/lib/world/engine/lively";
import { answer, boardBase, newOut, press, settle, voidRun, type BChar, type Board } from "@/lib/world/engine/run";
import { scoreOf, sumOf, tidy, spendNext } from "@/lib/world/engine/sheet";
import { useSkill as castSkill } from "@/lib/world/engine/skill";
import { effectText } from "@/lib/world/engine/skillText";
import type { FxRow, ItemDef, Kit, Sheet } from "@/lib/world/engine/types";
import { validEffect } from "@/lib/world/engine/valid";
import { fxEnd } from "@/lib/world/bagView";
import { LISTS_0, methodOf } from "@/lib/world/items";
import { SKILL } from "@/lib/world/limits";
import { ROLL_0, readSys } from "@/lib/world/rollRules";
import { RULES_0 } from "@/lib/world/rules";
import { readJudge } from "@/lib/world/runCards";
import { checkSkill, readSkill } from "@/lib/world/skills";

/** 효과 규칙(W7-⑥ · D11-W7-5 12-7) — 턴이 줄어드는 때 · "다음 N번" · 일차로 끝나기 · 겹. 진짜 문으로 하는 일은 tests/db/world-fx-rules.test.ts */
const NOW = Date.UTC(2026, 11, 25, 3);
const RULES = { ...RULES_0, stats: [{ id: "s1", n: "힘", d: "" }, { id: "s2", n: "민첩", d: "" }], traits: [] as typeof RULES_0.traits, acts: { search: 3 } } as unknown as typeof RULES_0;
const W = { stats: RULES.stats, traits: RULES.traits, bars: RULES.bars };
const item = (id: string, o: Partial<ItemDef> = {}): ItemDef => ({ id, n: id, cat: "c3", rar: "r1", pic: null, d: "", say: "", eff: [], effG: null, when: "any", slot: "", left: 5, unit: "turn", stack: 10, noSell: false, buy: null, sell: null, give: true, ...o });
const ITEMS = [item("mush"), item("soup"), item("gold"), item("seed"), item("potato"), item("bar", { cat: "c2", slot: "arm" })];
const RECIPES = [
  readRecipe("prob", "수프", { gm: "own", own: [{ n: "묽음", p: 50, i: "soup" }, { n: "특별", p: 50, i: "gold" }], gN: 1, mats: [{ i: "mush", c: 1 }], stat: "s1", succ: 8 }),
  readRecipe("plain", "말리기", { gm: "none", res: "soup", resN: 1, mats: [{ i: "mush", c: 1 }], stat: "s1", succ: 8 }),
];
const FARMS = [
  readFarm("half", "감자", { fk: "crop", seed: "seed", stages: [{ n: "싹", h: 2 }], hchk: true, hs: "s1", hv: 10, yield: [{ i: "potato", a: 4, b: 4, w: 1 }], failY: "half" }),
  readFarm("none", "약초", { fk: "crop", seed: "seed", stages: [{ n: "싹", h: 2 }], hchk: true, hs: "s1", hv: 10, yield: [{ i: "potato", a: 4, b: 4, w: 1 }], failY: "none" }),
];
const live = (dayN = 3) => ({ gauges: [], petOn: false, pet: () => undefined, flow: NOW, dayN, from: 0, mates: new Map(), far: [], petFx: new Map() });
let ids = 0;
function kitOf(rolls: number[] = [], o: Partial<Kit> = {}): Kit {
  const q = [...rolls];
  return {
    rules: RULES, item: (id) => ITEMS.find((i) => i.id === id), method: (c) => methodOf(LISTS_0, c), now: NOW, roll: (_a, m) => (q.length ? q.shift()! : m), id: () => `n${String(++ids).padStart(5, "0")}`, battle: false,
    recipe: (id) => RECIPES.find((r) => r.id === id), farm: (id) => FARMS.find((f) => f.id === id), craft: { ...CRAFT_SET_0, craftOn: true } as CraftSet, plots: FARM_SET_0, today: "r:2026-12-25", live: live(), ...o,
  };
}
const row = (k: string, o: Partial<FxRow> = {}): FxRow => ({ id: `f-${k}-${o.pick ?? ""}`, k: k as never, pick: "", amt: 5, unit: "n", cond: "none", condP: null, condV: null, ctx: "item", from: "차", ref: null, ends: "turn", left: 1, until: null, ord: 1, ...o });
const nextRow = (k: string, o: Partial<FxRow> = {}) => row(k, { ends: "next", left: null, ...o });
const sheet = (o: Partial<Sheet> = {}): Sheet => ({ id: "a", name: "하나", alive: true, stats: { s1: 3, s2: 1 }, traits: {}, bars: { hp: 50, pol: 0, men: 100 }, money: 0, bag: [], fx: [], held: {}, claims: [], ...o });
const ch = (id: string): BChar => ({ id, name: id === "a" ? "하나" : "두리", owner: `u-${id}`, alive: true, busy: null });
const boardOf = (a: Partial<Sheet> = {}): Board => ({
  room: "r1", sysName: "시스템", chars: [ch("a"), ch("b")], sheets: new Map([["a", sheet(a)], ["b", sheet({ id: "b", name: "두리" })]]), flags: { scope: new Map(), names: new Map(), on: new Set() }, coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map(),
  run: null, roll: ROLL_0, sys: readSys(null), out: newOut(), ...boardBase(), place: null, places: new Map(),
});
const entry = (blocks: unknown[]) => readEntry({ id: "e1", place_id: null, name: "문", kind: "search", ord: 1, rev: 1, data: { blocks } });
const roll = (v: object = {}, id = "j1") => ({ id, t: "roll", v: { kind: "search", stat: "s1", dc: 8, ...v } });
const wait = { id: "c1", t: "choice", v: { q: "?", opts: [{ t: "가" }, { t: "나" }], who: "presser" } };
const fxE = (k: string, v: number, o: object = {}) => ({ k, pick: "", tg: "me", parts: v ? [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }] : [], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const effect = (e: object, id = "x1") => ({ id, t: "effect", v: { list: [e], who: "presser" } });
const me = (b: Board) => b.sheets.get("a")!;
const bonuses = (b: Board) => b.out.lines.flatMap((l) => readJudge(l.card)?.rolls.map((r) => r.bonus) ?? []);
const left = (b: Board) => me(b).fx.map((f) => [f.k, f.left]);

describe("턴은 흐름이 끝날 때 줄어요(B1)", () => {
  it("'조사 +5 · 1턴'이 그 진입의 판정 모두에 붙고, 끝나면 사라져요 · 2턴은 진입 두 번", () => {
    const b = boardOf({ fx: [row("roll_search")] });
    press(b, kitOf([5, 5]), entry([roll(), roll({}, "j2")]), "a");
    expect([bonuses(b), me(b).fx]).toEqual([[5, 5], []]);
    const c = boardOf({ fx: [row("roll_search", { left: 2 })] });
    for (let i = 0; i < 3; i++) press(c, kitOf([5]), entry([roll()]), "a");
    expect(bonuses(c)).toEqual([5, 5, 0]);
  });
  it("기다리는 동안에는 안 줄고, 흐름 중에 새로 걸린 것은 그 흐름 끝에서도 안 줄어요", () => {
    const b = boardOf({ fx: [row("roll_search", { left: 1 })] });
    press(b, kitOf(), entry([effect(fxE("stat", 2, { pick: "s1", dur: "turn", durN: 1 })), wait]), "a");
    expect(left(b)).toEqual([["roll_search", 1], ["stat", 1]]);
    expect(b.run?.turn).toEqual(["f-roll_search-"]);
    answer(b, kitOf(), "c1", "a", false, { t: "pick", n: 0 });
    expect(b.run).toBeNull();
    expect(left(b)).toEqual([["stat", 1]]);
    // 다음 진입의 판정에 붙고 끝나요
    b.out = newOut();
    press(b, kitOf([5]), entry([roll()]), "a");
    expect([b.out.lines.flatMap((l) => readJudge(l.card)?.rolls.map((r) => r.stat) ?? []), left(b)]).toEqual([[5], []]);
  });
  it("함정의 '1턴 기절'은 다음 누름을 막고 풀려요(막힌 누름은 그 자리에서 한 턴)", () => {
    const b = boardOf();
    press(b, kitOf(), entry([effect(fxE("stun", 0, { pick: "all", dur: "turn", durN: 1 }))]), "a");
    expect(left(b)).toEqual([["stun", 1]]);
    expect(press(b, kitOf(), entry([roll()]), "a")).toEqual({ ok: true, run: null, stuck: true });
    expect(left(b)).toEqual([]);
    expect(press(b, kitOf([5]), entry([roll()]), "a")).toEqual({ ok: true, run: null });
  });
  it("장비의 남은 턴도 흐름이 끝날 때 — 남은 1턴 장비가 그 판정에 붙고 사라져요", () => {
    const worn = { id: "g1", item: "bar", grade: null, n: 1, left: 1, until: null, slot: "arm", at: 0, ord: 1 };
    const b = boardOf({ bag: [worn], fx: [row("stat", { pick: "s1", amt: 2, ends: "worn", left: null, ref: "g1", ctx: "equip" })] });
    press(b, kitOf([5]), entry([roll()]), "a");
    expect([b.out.lines.flatMap((l) => readJudge(l.card)?.rolls.map((r) => r.stat) ?? []), me(b).bag, me(b).fx]).toEqual([[5], [], []]);
  });
  it("강제로 끝내도 한 턴 · 누른 사람이 나가면 그 사람 것은 그대로 · 같이 있던 사람 것은 안 줄어요 · turn이 없는 옛 흐름은 두 번 안 줄어요", () => {
    const b = boardOf({ fx: [row("roll_search", { left: 2 })] });
    b.sheets.set("b", sheet({ id: "b", fx: [row("roll_search", { left: 2 })] }));
    press(b, kitOf(), entry([wait]), "a");
    voidRun(b, kitOf(), { gm: true });
    expect([left(b), b.sheets.get("b")!.fx[0]!.left]).toEqual([[["roll_search", 1]], 2]);
    press(b, kitOf(), entry([wait]), "a");
    delete b.run!.turn;
    answer(b, kitOf(), "c1", "a", false, { t: "pick", n: 0 });
    expect(left(b)).toEqual([["roll_search", 1]]);
    press(b, kitOf(), entry([wait]), "a");
    b.chars = b.chars.filter((c) => c.id !== "a");
    b.sheets.delete("a");
    expect(settle(b, kitOf())).toBe(true);
    expect([b.run, b.sheets.has("a")]).toEqual([null, false]);
  });
  it("장소 옮기기 · 연습실은 시작과 끝을 한꺼번에", () => {
    expect(turnOver(sheet({ fx: [row("stat", { pick: "s1", left: 2 })] }), kitOf()).fx[0]!.left).toBe(1);
  });
});

describe("다음 N번(T1 · T3 · B3)", () => {
  const plus = (o: Partial<FxRow> = {}, k = "roll_search") => nextRow(k, o);
  it("쓰일 때마다 하나 줄고 다 쓰면 사라져요 · 남은 한 번은 수를 안 적어요", () => {
    let s = sheet({ fx: [plus({ uses: 3 })] });
    const seen: (number | null | undefined)[] = [];
    for (let i = 0; i < 3; i++) { s = spendNext(s, kitOf(), "roll_search"); seen.push(s.fx[0]?.uses); }
    expect(seen).toEqual([2, null, undefined]);
    expect(s.fx).toEqual([]);
    expect(spendNext(s, kitOf(), "roll_search")).toBe(s);
  });
  it("민첩 판정 보너스는 힘 판정에서 안 줄고, 조건이 안 맞는 줄도 안 줄어요", () => {
    const b = boardOf({ fx: [nextRow("roll_stat", { pick: "s2", amt: 3 }), plus({ cond: "le", condP: "hp", condV: 10 })] });
    press(b, kitOf([5]), entry([roll()]), "a");
    expect([bonuses(b), me(b).fx.length]).toEqual([[0], 2]);
    b.out = newOut();
    press(b, kitOf([5]), entry([roll({ stat: "s2" })]), "a");
    expect([bonuses(b), me(b).fx.map((f) => f.k)]).toEqual([[3], ["roll_search"]]);
  });
  it("다시 굴리기는 실패해서 실제로 다시 굴릴 때만", () => {
    const b = boardOf({ fx: [nextRow("reroll", { amt: 0, uses: 2 })] });
    press(b, kitOf([9]), entry([roll()]), "a");
    expect(me(b).fx[0]!.uses).toBe(2);
    press(b, kitOf([1, 9]), entry([roll()]), "a");
    expect(me(b).fx[0]!.uses).toBeNull();
  });
  const CRAFT = ["craft_rate", "grade_prob", "grade_score", "mat_keep"];
  const craft = (r: string, rolls: number[]) => {
    const b = boardOf({ bag: [{ id: "m1", item: "mush", grade: null, n: 5, left: null, until: null, slot: null, at: 0, ord: 1 }], fx: CRAFT.map((k) => nextRow(k, { amt: k === "craft_rate" ? 10 : 100, unit: "p", uses: 2 })) });
    const res = doCraft(b, kitOf(rolls), RECIPES.find((x) => x.id === r)!, "a");
    return [res.win, me(b).fx.filter((f) => f.uses !== 2).map((f) => f.k)];
  };
  it("제작: 성공하면 등급만 · 실패하면 성공률(확률을 굴림)과 재료 보존만 · 등급이 없는 레시피는 등급을 안 써요", () => {
    expect(craft("prob", [9])).toEqual([true, ["grade_prob"]]);
    expect(craft("plain", [9])).toEqual([true, []]);
    // 판정 실패 → 확률도 실패(10000) → 재료 보존
    expect(craft("prob", [1, 10_000])).toEqual([false, ["craft_rate", "mat_keep"]]);
    // 판정은 실패했지만 확률로 성공
    expect(craft("prob", [1, 1])).toEqual([true, ["craft_rate", "grade_prob"]]);
  });
  it("수확: 성공률은 판정이 실패했을 때 · 수확량은 거둘 것이 나올 때 · 성장 빠르게는 심을 때", () => {
    const farm = (id: string, rolls: number[]) => {
      const f = FARMS.find((x) => x.id === id)!;
      const b = boardOf({ bag: [{ id: "m1", item: "seed", grade: null, n: 5, left: null, until: null, slot: null, at: 0, ord: 1 }], fx: [nextRow("harvest_rate", { amt: 10, unit: "p", uses: 2 }), nextRow("harvest_amt", { amt: 2, uses: 2 }), nextRow("grow_fast", { amt: 50, unit: "p" })] });
      doPlant(b, kitOf(), f, "a", 0);
      const plot = me(b).farm![0]!;
      const grown = [plot.fast, me(b).fx.some((x) => x.k === "grow_fast")];
      doReap(b, kitOf(rolls, { now: NOW + 9 * 3_600_000 }), f, plot, "a");
      return [grown, me(b).fx.filter((x) => x.uses !== 2).map((x) => x.k), me(b).bag.filter((x) => x.item === "potato").reduce((a, x) => a + x.n, 0)];
    };
    expect(farm("half", [9])).toEqual([[50, false], ["harvest_amt"], 6]);
    expect(farm("half", [1, 10_000])).toEqual([[50, false], ["harvest_rate", "harvest_amt"], 3]);
    expect(farm("none", [1, 10_000])).toEqual([[50, false], ["harvest_rate"], 0]);
  });
  it("턴으로 안 세는 효과는 'N턴'을 못 골라요 · 전에 저장된 'N턴'은 '다음 N번'으로 읽어요(끝은 99) · 수의 범위", () => {
    for (const k of NO_TURN) for (const c of ["item", "reward", "skill", "pet"] as const) expect(durationsOf(c, k), `${c} ${k}`).toEqual(expect.not.arrayContaining(["turn"]));
    for (const k of NO_TURN) expect(durationsOf("skill", k)).toContain("next");
    const rd = (o: object, k = "craft_rate") => { const r = validEffect(fxE(k, 5, { unit: k === "craft_rate" ? "p" : "n", ...o }), { ctx: "skill" }, W); return r.ok ? [r.value.dur, r.value.durN] : r.why; };
    expect([rd({ dur: "turn", durN: 3 }), rd({ dur: "turn", durN: 1 }), rd({ dur: "turn", durN: 500 }), rd({ dur: "next" }), rd({ dur: "next", durN: 1 }), rd({ dur: "next", durN: 99 })]).toEqual([["next", 3], ["next", undefined], ["next", 99], ["next", undefined], ["next", undefined], ["next", 99]]);
    expect([rd({ dur: "next", durN: 0 }), rd({ dur: "next", durN: 100 }), rd({ dur: "next", durN: "2" }), rd({ dur: "turn", durN: 0 }), rd({ dur: "turn", durN: 3 }, "roll_search")]).toEqual([["dur"], ["dur"], ["dur"], ["dur"], ["turn", 3]]);
  });
  it("걸면 남은 번이 적히고 글에도 나와요", () => {
    const got = (n?: number) => applyEffects([fxE("roll_search", 5, { dur: "next", ...(n ? { durN: n } : {}) }) as never], new Map([["a", sheet()]]), { me: "a", pick: null, room: ["a"] }, { ctx: "item", from: "차", ref: null }, kitOf(), 0).all.get("a")!.fx[0]!;
    expect([got().uses ?? null, got(3).uses]).toEqual([null, 3]);
    expect([fxLine(got(), kitOf()), fxLine(got(3), kitOf()), fxEnd({ ends: "next", left: null, until: null, uses: 2 }, NOW), fxEnd({ ends: "next", left: null, until: null }, NOW)]).toEqual(["조사 판정 +5 · 다음 한 번", "조사 판정 +5 · 다음 3번", "다음 2번", "다음 한 번"]);
    expect(effectText(fxE("roll_search", 5, { dur: "next", durN: 2 }) as never, RULES, () => "")).toContain("다음 2번");
  });
});

describe("일차로 끝나는 효과(B4 · T4)", () => {
  const put = (e: object, kit: Kit) => applyEffects([e as never], new Map([["a", sheet()]]), { me: "a", pick: null, room: ["a"] }, { ctx: "item", from: "차", ref: null }, kit, NOW + 1).all.get("a")!;
  it("'다음 스토리까지'는 걸릴 때의 일차 수를 적고, 세계의 수가 더 크면 볼 때 사라져요", () => {
    const s = put(fxE("stat", 2, { pick: "s1", dur: "story" }), kitOf());
    expect(s.fx[0]).toMatchObject({ ends: "story", day: 3, until: null });
    expect([tidy(s, NOW, 3), tidy(s, NOW, 4).fx]).toEqual([s, []]);
    expect(fxLine(s.fx[0]!, kitOf())).toBe("힘 +2 · 다음 일차까지");
    // 일차 수를 모르는 줄은 안 치워요
    expect(tidy({ ...s, fx: [{ ...s.fx[0]!, day: null }] }, NOW, 9).fx.length).toBe(1);
  });
  it("일차를 넘긴 그 흐름에서: 전에 걸린 것은 끝나고 그 뒤에 걸린 것은 남아요", () => {
    const kit = kitOf();
    const b = boardOf({ fx: [row("stat", { pick: "s1", ends: "story", left: null, day: 3 }), row("def", { ends: "perm", left: null })] });
    b.sheets.set("b", sheet({ id: "b", fx: [row("stat", { pick: "s1", ends: "story", left: null, day: 3 })] }));
    press(b, kit, entry([{ id: "t1", t: "time", v: { mode: "day" } }, effect(fxE("stat", 1, { pick: "s2", dur: "story" }))]), "a");
    expect([b.day, me(b).fx.map((f) => [f.k, f.pick, f.day ?? null]), b.sheets.get("b")!.fx]).toEqual([2, [["def", "", null], ["stat", "s2", 4]], []]);
    expect(tidy(me(b), NOW, 4).fx.length).toBe(2);
  });
  it("'오늘 하루'는 행동 횟수를 세계 일차로 채우는 세계에서만 일차로 끝나요", () => {
    const e = fxE("act_max", 1, { pick: "search", dur: "day" });
    const [real, day] = [put(e, kitOf()), put(e, kitOf([], { today: "d:3" }))];
    expect([real.fx[0]!.ends, real.fx[0]!.until, day.fx[0]!.ends, day.fx[0]!.until, day.fx[0]!.day]).toEqual(["time", NOW + 1, "story", null, 3]);
    expect([actMax(day, kitOf(), "search"), actMax(tidy(day, NOW, 4), kitOf(), "search")]).toEqual([4, 3]);
  });
});

describe("겹(S1)", () => {
  const skill = (eff: object[], stack?: number) => readSkill("k1", "기합", { eff, cnt: "inf", cost: "none", ...(stack ? { stack } : {}) }, "a");
  const cast = (d: ReturnType<typeof skill>, n: number, s = sheet(), kit = kitOf()) => {
    let all = new Map([["a", s], ["b", sheet({ id: "b" })]]);
    for (let i = 0; i < n; i++) { const g = castSkill(all, { me: "a", pick: null, room: ["a", "b"] }, d, 0, kit, 0); if (!g.ok) throw new Error(g.why); all = g.all; }
    return all;
  };
  const str = fxE("stat", 2, { pick: "s1", dur: "turn", durN: 3 });
  it("겹치면 더해지고, 정한 겹을 넘으면 가장 오래된 겹이 새것으로 · 처음 값은 다섯 · 하나면 안 겹쳐요", () => {
    const at = (n: number, stack?: number) => scoreOf(cast(skill([str], stack), n).get("a")!, kitOf(), "stat", "s1") - 3;
    expect([at(1), at(5), at(6), at(9), at(3, 2), at(4, 1)]).toEqual([2, 10, 10, 10, 4, 2]);
    // 새것으로 바뀌었으니 남은 턴도 새로
    const worn = cast(skill([str], 2), 2).get("a")!;
    const old = { ...worn, fx: worn.fx.map((f) => ({ ...f, left: 1 })) };
    expect(cast(skill([str], 2), 1, old).get("a")!.fx.map((f) => f.left)).toEqual([1, 3]);
  });
  it("숫자 + 주사위 두 줄짜리도 한 번 쓰면 한 겹 · 다른 효과 줄은 따로 세요 · 방 사람마다", () => {
    const two = skill([str, { ...str, parts: [{ sign: 1, kind: "dice", v: 1, m: 6 }] }], 2);
    const s = cast(two, 3).get("a")!;
    expect([s.fx.length, new Set(s.fx.map((f) => f.ord)).size, s.fx.map((f) => f.amt).sort()]).toEqual([4, 2, [2, 2, 6, 6]]);
    const all = cast(skill([{ ...str, tg: "room" }, fxE("roll_search", 1, { dur: "hour", durN: 1 })], 2), 4);
    expect([all.get("a")!.fx.map((f) => f.k).sort(), all.get("b")!.fx.map((f) => f.k)]).toEqual([["roll_search", "roll_search", "stat", "stat"], ["stat", "stat"]]);
  });
  it("대화의 줄: 같은 종류가 둘이어도 저마다 제 값이 나와요(힘 +2 · 힘 +1 · 민첩 +1)", () => {
    const kit = kitOf();
    const one = (pick: string, v: number) => fxE("stat", v, { pick, dur: "turn", durN: 3 });
    const got = applyEffects([one("s1", 2), one("s1", 1), one("s2", 1)] as never, new Map([["a", sheet()]]), { me: "a", pick: null, room: ["a"] }, { ctx: "skill", from: "기합", ref: "k1" }, kit, 0);
    expect(changeText(got.changes, kit)).toBe("힘 +2 · 3턴 동안 · 힘 +1 · 3턴 동안 · 민첩 +1 · 3턴 동안");
  });
  it("다른 스킬 · 아이템으로 건 것은 안 건드리고, 체력 ±는 겹과 상관없어요", () => {
    const base = sheet({ fx: [row("stat", { id: "z1", pick: "s1", amt: 1 }), row("stat", { id: "z2", pick: "s1", amt: 1, ctx: "skill", ref: "other" })] });
    const s = cast(skill([str], 1), 3, base).get("a")!;
    expect(s.fx.map((f) => f.id).slice(0, 2)).toEqual(["z1", "z2"]);
    expect([s.fx.length, sumOf(s, kitOf(), "stat", "s1").n]).toEqual([3, 4]);
    expect(cast(skill([fxE("hp", 5)], 1), 3).get("a")!.bars.hp).toBe(65);
  });
  it("붙일 때의 검사: 겹 수가 범위 밖이면 거절 · 없으면 다섯", () => {
    const ok = { n: "기합", eff: [str], cnt: "inf", cntN: 1, cost: "none" };
    const got = (o: object) => { const r = checkSkill({ ...ok, ...o }, W, { item: () => true }); return r.ok ? r.value.stack : r.why; };
    expect([got({}), got({ stack: 1 }), got({ stack: 99 }), got({ stack: 0 }), got({ stack: 100 }), got({ stack: "3" }), got({ stack: 2.5 })]).toEqual([SKILL.stack0, 1, 99, "cost", "cost", "cost", "cost"]);
  });
});
