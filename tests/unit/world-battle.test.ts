import { describe, expect, it } from "vitest";
import { checkCombatSet, COMBAT_SET_0, FLEE_DICE, fleePick, HEAL_SET_0, type CombatSet } from "@/lib/world/battleSet";
import { readEnemy } from "@/lib/world/enemies";
import { readEntry } from "@/lib/world/engine/blocks";
import { heal } from "@/lib/world/engine/heal";
import { answer, boardBase, newOut, press, type BChar, type Board, type RunRes } from "@/lib/world/engine/run";
import type { ItemDef, Kit, Sheet } from "@/lib/world/engine/types";
import { LISTS_0, methodOf, readItem, type Lists } from "@/lib/world/items";
import { GUN_SLOT } from "@/lib/world/keys";
import { ROLL_0, readSys } from "@/lib/world/rollRules";
import { RULES_0 } from "@/lib/world/rules";
import type { BattleAct, BattleCard } from "@/lib/world/battleCard";
import { battleMine } from "@/lib/world/engine/battle";
import { FT } from "@/lib/world/textBattle";

/** 전투의 셈(W8-① · D11-W8-1) — DB 없이 판만으로, 주사위를 정해 놓고 숫자를 그대로 봐요. 문 · 권한 · 동시성은 tests/db/world-battle.test.ts */
const LISTS: Lists = { ...LISTS_0, cats: [...LISTS_0.cats, { id: "cgun", n: "총", m: "gun", a: "" }, { id: "cammo", n: "탄환", m: "ammo", a: "" }] };
const RULES = { ...RULES_0, stats: [{ id: "s1", n: "힘" }, { id: "s2", n: "민첩" }] };
const num = (v: number) => [{ sign: 1, kind: "num", v }];
const item = (id: string, n: string, d: Record<string, unknown>): ItemDef => readItem(id, n, d, LISTS, { stats: RULES.stats, traits: RULES.traits, bars: RULES.bars }, RULES.eq);
const ITEMS = new Map([
  ["gun", item("gun", "권총", { cat: "cgun", stack: 1, gun: { am: ["round"], hit: { n: 0, m: 0, add: 5 } } })],
  ["round", item("round", "탄환", { cat: "cammo", stack: 30, ammo: { dmg: { n: 1, m: 30, add: 10 } } })],
]);
const FOES = new Map([
  ["zom", readEnemy("zom", "좀비", { hp: 100, atk: num(20), atkN: 1, weak: [] })],
  ["weak", readEnemy("weak", "약한 좀비", { hp: 100, atk: num(20), atkN: 1, weak: [{ x: "s1", m: 1.5 }] })],
]);
type O = { fstat?: string; set?: Partial<CombatSet>; roll?: (n: number, m: number) => number; crit?: boolean };
function kitOf(o: O = {}): Kit {
  let n = 0;
  return {
    rules: RULES, item: (id) => ITEMS.get(id), method: (c) => methodOf(LISTS, c), now: Date.UTC(2026, 11, 25, 3), /* 주사위는 3 · 확률(1만 면)은 안 걸리게 — 특성의 크리티컬 확률이 조금 있어요 */ roll: o.roll ?? ((k, m) => (m >= 1000 ? m : Math.min(3 * k, m))), id: () => `id-${++n}`, battle: false,
    enemy: (id) => FOES.get(id), catA: () => "", fight: { set: { ...COMBAT_SET_0, ...o.set }, heal: HEAL_SET_0, healOn: true, roll: ROLL_0 },
  };
}
const bag = (n: number): Sheet["bag"] => [
  { id: "r-gun", item: "gun", grade: null, n: 1, left: null, until: null, slot: GUN_SLOT, at: 0, ord: 1 },
  ...(n ? [{ id: "r-am", item: "round", grade: null, n, left: null, until: null, slot: null, at: 0, ord: 2 }] : []),
];
const sheet = (id: string, o: Partial<Sheet> = {}): Sheet => ({ id, name: id, alive: true, stats: { s1: 7, s2: 4 }, traits: {}, bars: { hp: 100, pol: 0, men: 100 }, money: 0, bag: bag(2), fx: [], held: {}, claims: [], ...o });
const ch = (id: string): BChar => ({ id, name: id === "a" ? "하나" : "두리", owner: `u-${id}`, alive: true, busy: null });
function start(foe: string, o: O = {}, chars = ["a"], sheets: Partial<Record<string, Partial<Sheet>>> = {}): { b: Board; act: (c: string, a: BattleAct) => RunRes; last: () => BattleCard; k: Kit } {
  const k = kitOf(o);
  const roll = o.crit ? { ...ROLL_0, critOn: true, critHi: 10, fumLo: 1 } : ROLL_0;
  const b: Board = {
    room: "r1", sysName: "시스템", chars: chars.map(ch), sheets: new Map(chars.map((c) => [c, sheet(c, sheets[c])])),
    flags: { scope: new Map(), names: new Map(), on: new Set() }, coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map(), run: null, roll, sys: readSys(null), out: newOut(), ...boardBase(),
  };
  const e = readEntry({ id: "e1", place_id: null, name: "싸운다", kind: "act", ord: 1, rev: 1, data: { blocks: [{ id: "x1", t: "battle", v: { foes: [{ n: foe, c: "1" }], fstat: o.fstat ?? "s2", fdc: 7, intro: "" }, br: [] }] } });
  expect(press(b, k, e, "a").ok).toBe(true);
  const card = () => ([...b.out.lines, ...b.out.fixes] as { card?: unknown }[]).map((l) => l.card).filter((c): c is BattleCard => (c as BattleCard | null)?.t === "battle").sort((x, y) => x.round - y.round).at(-1)!;
  return { b, k, last: card, act: (c, a) => answer(b, k, "x1", c, false, { t: "battle", round: (b.run!.wait as { round: number }).round, a }) };
}
const HIT: BattleAct = { t: "hit", foe: null };

describe("공격과 방어의 숫자", () => {
  it("공격 = 스탯 7 + 1D10(3) = 10 · 적의 공격 20 − 방어(7 + 3) = 피해 10", () => {
    const s = start("zom");
    expect(s.act("a", HIT).ok).toBe(true);
    expect(s.last().foes[0]!.hp).toBe(90);
    expect(s.b.sheets.get("a")!.bars.hp).toBe(90);
    expect(s.last().prev.map((l) => l.t).join("\n")).toMatch(/힘 7 \+ 1D10 \(3\) = 피해 10[\s\S]*공격 20 − 방어 .*= 10 · 피해 10/);
  });
  it("크리티컬(확률 100%) = ×2 → 20 · 주사위 하나 더 → 13 · 주사위 최고값이면 저절로", () => {
    const x2 = start("zom", { set: { crHow: "pct", crPct: 100 } });
    x2.act("a", HIT);
    expect(x2.last().foes[0]!.hp).toBe(80);
    const add = start("zom", { set: { crHow: "pct", crPct: 100, crEff: "add" } });
    add.act("a", HIT);
    expect(add.last().foes[0]!.hp).toBe(87);
    const top = start("zom", { roll: (n, m) => n * m });
    top.act("a", HIT);
    expect(top.last().foes[0]!.hp).toBe(100 - 34);
  });
  it("약점 ×1.5 → 15 · 안 맞는 적에게는 그대로", () => {
    const s = start("weak");
    s.act("a", HIT);
    expect(s.last().foes[0]!.hp).toBe(85);
    expect(s.last().prev.some((l) => l.t.includes("약점 ×1.5"))).toBe(true);
  });
});

describe("총의 숫자 — 스탯 · 크리티컬 · 약점과 상관없어요", () => {
  it("탄환 10 + 1D30(3) = 13 · 한 발만 · 확률 100%와 약점이 있어도 13", () => {
    const s = start("weak", { set: { crHow: "both", crPct: 100 } });
    s.act("a", { t: "gun", foe: null, ammo: "round" });
    expect(s.last().foes[0]!.hp).toBe(87);
    expect(s.b.sheets.get("a")!.bag.find((r) => r.item === "round")!.n).toBe(1);
  });
  it("대성공을 켠 세계: 대성공이면 최대 40 · 대실패면 0(탄환은 줄어요)", () => {
    const best = start("zom", { crit: true, roll: (n, m) => n * m });
    best.act("a", { t: "gun", foe: null, ammo: "round" });
    expect(best.last().foes[0]!.hp).toBe(60);
    const miss = start("zom", { crit: true, roll: () => 1 });
    miss.act("a", { t: "gun", foe: null, ammo: "round" });
    expect(miss.last().foes[0]!.hp).toBe(100);
    expect(miss.b.sheets.get("a")!.bag.find((r) => r.item === "round")!.n).toBe(1);
  });
  it("탄환이 없으면 총에 적은 값 5만", () => {
    const s = start("weak", { set: { crHow: "both", crPct: 100 } }, ["a"], { a: { bag: bag(0) } });
    s.act("a", { t: "gun", foe: null, ammo: null });
    expect(s.last().foes[0]!.hp).toBe(95);
  });
});

describe("도주 · 회복", () => {
  it("도주 4 + 1D10(3) = 7 ≥ 7 성공 → 그 사람만 풀려요(다른 방에서 움직일 수 있게) · 남은 사람은 그대로 묶여요", () => {
    const s = start("zom", {}, ["a", "b"]);
    expect(s.b.run!.bound).toEqual(["a", "b"]);
    s.act("a", { t: "flee" });
    s.act("b", HIT);
    expect(s.b.run!.bound).toEqual(["b"]);
    expect(s.last().party.map((p) => p.st)).toEqual(["fled", "think"]);
    expect(s.act("a", HIT)).toEqual({ ok: false, why: "not_yours" });
  });
  it("회복: 사망한 사람 · 사망한 사람이 · 꽉 찬 것 · 없는 단계는 안 돼요", () => {
    const k = kitOf();
    const all = new Map([["a", sheet("a", { bars: { hp: 50, pol: 0, men: 100 } })], ["f", sheet("f")], ["d", sheet("d", { alive: false, bars: { hp: 0, pol: 0, men: 100 } })]]);
    expect(heal(all, "a", "d", "hp", 0, k)).toEqual({ ok: false, why: "target_gone" });
    expect(heal(all, "d", "a", "hp", 0, k)).toEqual({ ok: false, why: "target_gone" });
    expect(heal(all, "a", "f", "hp", 0, k)).toEqual({ ok: false, why: "no_change" });
    expect(heal(all, "a", "a", "hp", 9, k)).toEqual({ ok: false, why: "bad_pick" });
    expect(heal(all, "a", "a", "hp", 0, k).ok).toBe(true);
  });
  it("회복 횟수: 하는 사람의 것 · 셋을 합쳐서 · 들어갔을 때만 · 다 쓰면 막힘 · 0은 무제한", () => {
    const k0 = kitOf();
    const bar = k0.rules.bars;
    const k: Kit = { ...k0, rules: { ...k0.rules, bars: { ...bar, pol: { ...bar.pol, on: true }, men: { ...bar.men, on: true } }, acts: { ...k0.rules.acts, heal: 2 } } };
    const half = (id: string) => sheet(id, { bars: { hp: 20, pol: 90, men: 20 } });
    let all = new Map([["a", half("a")], ["b", half("b")], ["f", sheet("f")]]);
    const go = (me: string, to: string, what: "hp" | "pol" | "men", kit = k) => {
      const r = heal(all, me, to, what, 0, kit);
      if (r.ok) all = new Map(all).set(to, r.to).set(me, r.me);
      return r.ok ? [all.get("a")!.acts?.used.heal ?? 0, all.get("b")!.acts?.used.heal ?? 0] : r.why;
    };
    expect([go("a", "f", "hp"), go("a", "b", "hp"), go("a", "a", "pol"), go("a", "a", "men"), go("a", "b", "hp"), go("b", "a", "hp")]).toEqual(["no_change", [1, 0], [2, 0], "heal_none", "heal_none", [2, 1]]);
    // 가상 체력 대련(free)과 무제한은 안 세요
    expect(go("a", "b", "hp", { ...k, fight: { ...k.fight!, free: true } })).toEqual([2, 1]);
    expect(go("a", "b", "hp", k0)).toEqual([2, 1]);
  });
  it("전투: 남은 회복이 없으면 낼 때 막혀요 · 내고 나서 없어졌으면 계산할 때 막혀요 · 다른 행동은 그대로", () => {
    const s = start("zom", {}, ["a", "b"], { a: { bars: { hp: 40, pol: 0, men: 100 } } });
    s.k.rules = { ...s.k.rules, acts: { ...s.k.rules.acts, heal: 1 } };
    const H: BattleAct = { t: "heal", k: "hp", to: "a", lv: 0 };
    expect(s.act("a", H).ok).toBe(true);
    s.b.sheets.set("a", { ...s.b.sheets.get("a")!, acts: { used: { heal: 1 }, at: "" } });
    s.act("b", HIT);
    expect(JSON.stringify(s.b.out)).toContain("회복 무효화 (회복 횟수 없음)");
    expect([s.b.sheets.get("a")!.acts?.used.heal, s.act("a", H), s.act("a", HIT).ok]).toEqual([1, { ok: false, why: "heal_none" }, true]);
  });
});

describe("도주 기본 스탯(28 문서 8-14)", () => {
  const said = (o: O) => {
    const s = start("zom", o);
    s.act("a", { t: "flee" });
    return s.last().res.concat(s.last().prev).map((l) => l.t).join("\n");
  };
  it("비움 = 세계 설정의 도주 기본 스탯 · 기본도 비면 첫 주스탯(전과 같음)", () => {
    expect(said({ fstat: "" })).toContain("힘 7 + 1D10 (3) = 10 ≥ 7");
    expect(said({ fstat: "", set: { flee: "s2" } })).toContain("민첩 4 + 1D10 (3) = 7 ≥ 7");
  });
  it("블록에서 고른 스탯이 먼저 · 없어진 스탯이면 기본 스탯으로", () => {
    expect(said({ fstat: "s2", set: { flee: "s1" } })).toContain("민첩 4 +");
    expect(said({ fstat: "s9", set: { flee: "s2" } })).toContain("민첩 4 +");
    expect(fleePick(RULES, "s9", "s8")?.id, "둘 다 없어짐").toBe("s1");
  });
  it("스탯 없이 주사위만 — 스탯도 그 스탯의 보너스도 안 더해요", () => {
    expect(said({ fstat: FLEE_DICE, set: { flee: "s1" } })).toMatch(/— 1D10 \(3\) = 3 < 7/);
    const s = start("zom", { fstat: FLEE_DICE });
    const { flee } = battleMine(s.b, s.k, ["a"])!.mine[0]!;
    expect([flee.stat, flee.sv, flee.dc]).toEqual(["", 0, 7]);
    expect(FT.act.fleeSay(flee.stat, flee.sv, flee.die, flee.dc)).toBe("1D10 ≥ 7이면 도주 성공. 성공한 사람만 이탈.");
  });
  it("그 칸이 없던 때의 저장값은 비움으로 읽어요", () => {
    const { flee: _f, ...old } = { ...COMBAT_SET_0, turn: 9 };
    void _f;
    expect(checkCombatSet(old)).toEqual({ ...COMBAT_SET_0, turn: 9 });
    expect(checkCombatSet({ ...COMBAT_SET_0, flee: "틀린 값" })).toBeNull();
  });
});
