import { actLeft, actMax } from "@/lib/world/engine/acts";
import { SPAR_SET_0, type SparAskIn, type SparSet, type SparWant } from "@/lib/world/spars";
import { askSpar, betsOf, sparFoes } from "@/lib/world/engine/sparAsk";
import { liveFresh, splitZero, syncPets, takeSay } from "@/lib/world/engine/lively";
import { dayOver } from "@/lib/world/engine/sheet";
import { readGauge, readPet } from "@/lib/world/pets";
import { BOND_0, readStage, sortStages } from "@/lib/world/bonds";
import { linked } from "@/lib/world/pairs";
import { isPair } from "@/lib/world/engine/bond";
import { readCoop, readSkill } from "@/lib/world/skills";
import { readAil } from "@/lib/world/ailments";
import { battleMine } from "@/lib/world/engine/battle";
import { takeAil } from "@/lib/world/engine/ail";
import { fxWorldOf } from "@/lib/world/engine/fxWorld";
import type { EffectWorld } from "@/lib/world/engine/valid";
import { ailKit } from "@/lib/world/kit/ails";
import { AT } from "@/lib/world/textAil";
import { readExplore } from "@/lib/world/explores";
import { readGacha } from "@/lib/world/gacha";
import { COMBAT_SET_0, HEAL_SET_0, type CombatSet, type HealSet } from "@/lib/world/battleSet";
import type { BattleAct, BattleCard } from "@/lib/world/battleCard";
import { reap, revive, wakeOne } from "@/lib/world/engine/death";
import { ammoOf, gunOf } from "@/lib/world/engine/gun";
import { fighting } from "@/lib/world/engine/run";
import { readEnemy } from "@/lib/world/enemies";
import { mindKit } from "@/lib/world/kit/mind";
import { askMut } from "@/lib/world/engine/mutBattle";
import { readTracker } from "@/lib/world/trackers";
import { trackerOf } from "@/lib/world/engine/hunt";
import { BARS, GUN_SLOT, type BarEnd, type BarKey } from "@/lib/world/keys";
import { sideOf } from "@/lib/world/engine/mutBattle";
import { BDT } from "@/lib/world/textBody";
import { FT } from "@/lib/world/textBattle";
import { LV } from "@/lib/world/textPet";
import { readEntry, type Block, type Entry } from "@/lib/world/engine/blocks";
import { stopTimer, tidyTimer } from "@/lib/world/engine/flow";
import { actors, alive, answer, blockOf, boardBase, newOut, press, regroup, settle, voidRun, type Act, type BChar, type Board, type Card, type Run, type Wait } from "@/lib/world/engine/run";
import type { Effect, ItemDef, Kit, PetRow, Sheet } from "@/lib/world/engine/types";
import { LISTS_0, methodOf, readItem, type Lists } from "@/lib/world/items";
import { GUN_EQ } from "@/lib/world/bag";
import { BAG, BAR, FAVOR, FLOW } from "@/lib/world/limits";
import { readMpc } from "@/lib/world/mpcs";
import { readRecipe } from "@/lib/world/crafts";
import { readFacility } from "@/lib/world/bases";
import { lvKey } from "@/lib/world/engine/facLv";
import { readQuest } from "@/lib/world/quests";
import { QROW_0 } from "@/lib/world/engine/quest";
import { ROLL_0, readSys } from "@/lib/world/rollRules";
import { RULES_0 } from "@/lib/world/rules";
import { readFlow } from "@/lib/world/flowCards";
import { takeDex } from "@/lib/world/engine/dex";
import { readHandout } from "@/lib/world/handouts";
import { CANARY, PALETTE_MEM, rngOf, type Palette, type RawBlock, type Rng } from "./gen";
import { readPlace } from "@/lib/world/engine/places";
import { DAY_RULES_0 } from "@/lib/world/day";

/**
 * 블록 무작위 조합 시험의 **돌리는 쪽**(28 문서 8-3 · D11-review-4 2장) — 메모리 판 하나를 진짜 문과 같은 차례로 굴려요.
 *
 * 요청 하나 = 판의 사본에서: 문 앞 검사 → 볼 때 계산(밀린 것이 있었으면 그것만 하고 `settled`) → 일 → 됨이면 사본을 판으로 · 막힘이면 사본을 버려요
 * (lib/world/server/doors/run.ts의 `withBoard`와 같은 차례 — D11-W0-4 4-2). 그래서 같은 요청 줄을 진짜 DB의 문에 보내 답을 견줄 수 있어요(tests/db/world-fuzz.test.ts).
 *
 * 요청마다 판이 지켜야 하는 것을 봐요(`Broken` — 번호는 28 문서 8-3의 "늘 지켜야 하는 것"):
 *   ① 언젠가는 끝남 ② 잠금이 꼭 풀림 ③ 오류로 멈추지 않음 · 끝났을 때 판의 모양이 맞음(+ 겉에 비밀이 안 실림) ④ 메모리 = 진짜 DB(DB 시험이 봐요)
 *   ⑤ 길이 맞음(검토에서 더함 — 돌린 블록의 발자국으로: [끝] 뒤 · 두 갈래 · 같은 블록 두 번 · 부모 없이 갈래 안)
 */

export class Broken extends Error {
  constructor(public code: string, msg: string) {
    super(`[${code}] ${msg}`);
  }
}
const bad = (code: string, msg: string): never => {
  throw new Broken(code, msg);
};

export type SimChar = { id: string; name: string; alive: boolean; busy: boolean; money: number; items: number; hp: number };
export type SimWorld = {
  chars: SimChar[]; sys: Record<string, boolean>; critOn: boolean; show: "calc" | "res"; coop: "a" | "b"; flagsOn: string[];
  /** W5-③-가(메모리 판만): 시간대를 켰나 · 탐색 행동 횟수(0 = 무제한) */
  tz: boolean; acts: number;
  /** W6-①(메모리 판만): 상점 시스템을 켰나 */
  shop: boolean;
  /** W6-②(메모리 판만): 퀘스트 · 성장 시스템을 켰나 */
  quest: boolean;
  /** W7-②(메모리 판만): 거점 시스템을 켰나 */
  base: boolean;
  /** W7-③(메모리 판만): 편지 시스템을 켰나 */
  letter: boolean;
  /** W7-④: 생존 게이지 · 펫 시스템을 켰나 */
  live: boolean;
  /** W7-⑤: 유대 · 뽑기 시스템을 켰나 */
  bond: boolean;
  gacha: boolean;
  /** 처음부터 심부름을 받은 채로 시작하는 캐릭터(완료 처리가 자주 밟히게) */
  got: string[];
  /** W8-①: 전투 설정(처음 값에서 바꾼 칸) · 총을 낀 채로 시작하는 캐릭터와 탄환 수 */
  fight: Partial<CombatSet>;
  guns: Record<string, number>;
  /** W8-①-나: 상태이상 시스템을 켰나 · 부활을 켰나 */
  body: boolean;
  revive: boolean;
  /** 처음부터 같이 싸우는 펫이 있는 캐릭터 · 처음부터 골절인 캐릭터 */
  crow: string[];
  hurt: string[];
  /** W8-②-나: 오염도 · 정신력과 광기 시스템을 켰나 · 상태마다 끝에 닿으면 · 광기를 뽑는 때 */
  mind: boolean;
  ends: Record<BarKey, BarEnd>;
  madWhen: "below" | "zero" | "both";
  /** 처음부터 변이한 채로 시작하는 캐릭터(오염도의 끝이 "변이"인 세계만 — 변이 전투가 자주 밟히게) */
  muts: string[];
  /** W8-③-가: 페어 시스템을 켰나 · 협동 스킬은 누구와 · 첫 두 사람이 페어인가 · 체력 회복을 "페어만"으로 */
  pair: boolean;
  pairCoop: "pair" | "all";
  paired: boolean;
  healPair: boolean;
  /** W8-③-나: 대련 — 다섯에 하나(씨앗의 끝자리로 정해서 다른 씨앗의 옛 결과가 안 바뀌게) */
  spar: SparSet | null;
};

/** 씨앗에서 방 하나의 처음 모습 — 캐릭터 1 ~ 4(가끔 사망 · 다른 방에 묶임) · 켠 시스템 · 판정 설정 */
export function makeWorld(seed: number): SimWorld {
  const r = rngOf(seed ^ 0x5eed);
  const n = r.pick([1, 1, 2, 2, 2, 3, 4]);
  const chars = Array.from({ length: n }, (_, i): SimChar => ({ id: `c${i + 1}`, name: `캐릭터${i + 1}`, alive: !r.chance(0.08), busy: r.chance(0.08), money: r.int(0, 60), items: r.pick([0, 0, 1, 3, 12]), hp: r.pick([100, 100, 60, 5]) }));
  const on = (p: number) => r.chance(p);
  const spar: SparSet | null = seed % 5 ? null : { ...SPAR_SET_0, real: seed % 35 !== 0, dare: seed % 45 !== 0, down: seed % 2 ? "rule" : "faint", day: seed % 3 ? 0 : 1, act: seed % 4 ? "" : "explore", bond: seed % 3 };
  const w: SimWorld = {
    spar,
    chars, sys: { vote: on(0.9), puzzle: on(0.9), timer: on(0.9), endings: on(0.85), search: on(0.95), explore: on(0.5), heal: on(0.5), battle: on(0.5) },
    critOn: on(0.4), show: r.pick(["calc", "calc", "res"]), coop: r.pick(["a", "b"]),
    flagsOn: [...(on(0.2) ? ["fw"] : []), ...(on(0.2) ? ["fr@r"] : []), ...(on(0.2) ? ["fc@c1"] : [])],
    // 위의 값을 그대로 두려고 맨 뒤에서 굴려요(같은 씨앗의 옛 결과가 안 바뀌게)
    tz: on(0.6), acts: r.pick([0, 1, 2]), shop: on(0.7), quest: on(0.85), got: chars.filter(() => on(0.4)).map((c) => c.id), base: on(0.8), letter: on(0.85), live: on(0.85), bond: on(0.85), gacha: on(0.85),
    fight: { miss: r.pick(["skip", "hit"]), wipe: r.pick(["rule", "faint"]), item: on(0.8), log: r.pick(["full", "short"]), crHow: r.pick(["range", "pct", "both"]), crPct: 30, crEff: r.pick(["x2", "add"]), turn: r.pick([1, 10]), pet: seed % 5 !== 0 },
    guns: Object.fromEntries(chars.filter(() => on(0.4)).map((c) => [c.id, r.pick([0, 1, 5])])),
    body: on(0.85), revive: on(0.7), crow: chars.filter(() => on(0.25)).map((c) => c.id), hurt: chars.filter(() => on(0.25)).map((c) => c.id),
    mind: on(0.8), ends: { hp: r.pick(["death", "death", "mut"]), pol: r.pick(["mut", "mut", "mut", "death", "none"]), men: r.pick(["none", "none", "mut", "death"]) }, madWhen: r.pick(["below", "zero", "both"]), muts: chars.filter(() => on(0.35)).map((c) => c.id),
    pair: on(0.8), pairCoop: r.pick(["pair", "all"]), paired: on(0.7), healPair: on(0.3),
  };
  if (spar) Object.assign(w.sys, { battle: true, spar: true });
  return w;
}

/* ── 전투(W8-①) — 적 둘 · 총 · 맞는 탄환 · 안 맞는 탄환의 목록 줄. 진짜 DB와 견주는 시험도 이 줄을 넣어요 ── */
export const FIGHT_LISTS: Lists = { ...LISTS_0, cats: [...LISTS_0.cats, { id: "cgun", n: "총", m: "gun", a: "" }, { id: "cammo", n: "탄환", m: "ammo", a: "" }] };
export const fightRowsOf = (p: Palette): { id: string; kind: "enemy" | "item"; name: string; data: Record<string, unknown> }[] => {
  const F = p.fight;
  if (!F) return [];
  const num = (v: number) => [{ sign: 1, kind: "num", v }];
  return [
    { id: F.weak, kind: "enemy", name: "좀비", data: { drops: [{ kind: "item", ref: p.item, min: 1, max: 2, pct: 50 }, { kind: "coin", min: 1, max: 6, pct: 100 }, { kind: "cat", ref: "c1", min: 1, max: 1, pct: 30 }], rewB: 2, hp: 6, atk: [{ sign: 1, kind: "dice", v: 1, m: 6 }, ...num(4)], atkN: 1, inT: "비틀거리며 다가와요", atkT: [{ t: "팔을 휘둘러요" }, { t: "물려고 해요" }], dieT: "바닥에 쓰러져요", weak: [{ x: p.stat, m: 1.5 }] } },
    { id: F.hard, kind: "enemy", name: "거인", data: { hp: 60, atk: num(45), atkN: 2, hitE: [{ ...FX("men", -5, "now"), tg: "pick", pct: 50 }], meetE: [{ ...FX("hp", -3, "now"), tg: "room", pct: 100 }], meet1: true, spE: [{ ...FX("hp", 5, "now"), tg: "me", pct: 40 }, { ...FX("hp", -4, "now"), tg: "pick", pct: 30 }], weak: [] } },
    { id: F.gun, kind: "item", name: "권총", data: { cat: "cgun", rar: "r1", d: "", say: "", eff: [], when: "any", stack: 1, gun: { am: [F.ammo], hit: { n: 1, m: 4, add: 2 } } } },
    { id: F.ammo, kind: "item", name: "권총 탄환", data: { cat: "cammo", rar: "r1", d: "", say: "", eff: [], when: "any", stack: 20, ammo: { dmg: { n: 1, m: 30, add: 10 } } } },
    { id: F.other, kind: "item", name: "산탄", data: { cat: "cammo", rar: "r1", d: "", say: "", eff: [], when: "any", stack: 20, ammo: { dmg: { n: 0, m: 0, add: 40 } } } },
  ];
};
/** 추적자 셋의 목록 줄(W8-②-가) — 진짜 DB와 견주는 시험도 이 줄을 넣어요. 이름은 나타나면 모두에게 보여서 표식을 안 넣어요 */
export const huntRowsOf = (p: Palette): { id: string; name: string; data: Record<string, unknown> }[] => {
  const H = p.hunt;
  if (!H || !p.fight) return [];
  const dmg = [{ sign: 1, kind: "dice", v: 1, m: 6 }, { sign: 1, kind: "num", v: 3 }];
  return [
    { id: H.run, name: "그림자", data: { inT: "발소리가 뒤따라요", when: "enter", pct: 70, deal: "run", rs: p.stat, rv: 8, fail: "dmg", fDmg: dmg, chase: { on: true, n: 3, unit: "turn" } } },
    { id: H.fight, name: "사냥꾼", data: { when: "pturn", pct: 45, deal: "fight", foe: p.fight.weak, rs: p.stat, rv: 6, fail: p.body ? "ail" : "dmg", fAil: p.body?.bleed ?? "", fDmg: dmg, chase: { on: true, n: 2, unit: "move" } } },
    { id: H.drag, name: "끌고 가는 것", data: { when: "enter", pct: 1, places: ["pl-nowhere"], deal: "run", rs: "", rv: 7, fail: "drag", fPl: p.places?.other ?? "" } },
  ];
};
/** 총을 낀 캐릭터의 가방 줄 */
export const gunBag = (id: string, n: number, p: Palette): Sheet["bag"] =>
  p.fight
    ? [
        { id: `gun-${id}`, item: p.fight.gun, grade: null, n: 1, left: null, until: null, slot: GUN_SLOT, at: 0, ord: 2 },
        ...(n ? [{ id: `am-${id}`, item: p.fight.ammo, grade: null, n, left: null, until: null, slot: null, at: 0, ord: 3 }] : []),
        ...(p.body ? [{ id: `sh-${id}`, item: p.body.shot, grade: null, n: 2, left: null, until: null, slot: null, at: 0, ord: 5 }, { id: `bo-${id}`, item: p.body.bomb, grade: null, n: 2, left: null, until: null, slot: null, at: 0, ord: 6 }] : []),
        ...(p.mind ? [{ id: `cu-${id}`, item: p.mind.cure, grade: null, n: 1, left: null, until: null, slot: null, at: 0, ord: 7 }, { id: `de-${id}`, item: p.mind.delay, grade: null, n: 1, left: null, until: null, slot: null, at: 0, ord: 8 }] : []),
        { id: `ao-${id}`, item: p.fight.other, grade: null, n: 2, left: null, until: null, slot: null, at: 0, ord: 4 },
      ]
    : [];
export const fightSetOf = (p: Palette, x: Partial<CombatSet>): CombatSet => ({ ...COMBAT_SET_0, ...x, wipeTo: p.places?.other ?? "", ...(p.places ? {} : { wipe: "rule" as const }) });

/** 장소 효과 한 줄(대상은 그 장소에 있는 사람) */
const FX = (k: string, v: number, dur: string) => ({ k, pick: "", tg: "room", parts: [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }], min: null, max: null, unit: "n", dur, cond: "none" });
const ITEM = (id: string): ItemDef => ({ id, n: "붕대", cat: "c1", rar: "r1", pic: null, d: "", say: "", eff: [], effG: null, when: "any", slot: "", left: 5, unit: "turn", stack: 10, noSell: false, buy: null, sell: null, give: true });
/** 회복 설정 — 가끔 체력은 "페어만"(W8-③-가) */
export const healOf = (w: SimWorld): HealSet => (w.healPair ? { ...HEAL_SET_0, hp: { ...HEAL_SET_0.hp, who: "pair" } } : HEAL_SET_0);
function fightKitOf(p: Palette, world: SimWorld): Partial<Kit> {
  const foes = new Map(fightRowsOf(p).filter((r) => r.kind === "enemy").map((r) => [r.id, readEnemy(r.id, r.name, r.data)]));
  return { trackers: huntRowsOf(p).map((r) => readTracker(r.id, r.name, r.data)), enemy: (id) => foes.get(id), catA: () => "", fight: { set: fightSetOf(p, world.fight), heal: healOf(world), healOn: world.sys.heal === true, roll: ROLL_0 } };
}
const sheetOf = (c: SimChar, p: Palette): Sheet => ({
  id: c.id, name: c.name, alive: c.alive, stats: { [p.stat]: 3 }, traits: {}, bars: { hp: c.hp, pol: 0, men: 100 }, chk: { hp: c.hp, pol: 0, men: 100 }, money: c.money,
  bag: c.items ? [{ id: `bag-${c.id}`, item: p.item, grade: null, n: Math.min(c.items, 10), left: null, until: null, slot: null, at: 0, ord: 1 }] : [], fx: [], held: {}, claims: [],
});

/* ── 상태이상 · 부활 · 전투 스킬(W8-①-나) — 상태이상 셋 · 부활약 · 폭탄 · 캐릭터마다 같은 스킬 아홉. 진짜 DB와 견주는 시험도 이 줄을 넣어요 ── */
const ONE = (k: string, v: number | null, o: object = {}) => ({ k, pick: "", tg: "me", parts: v === null ? [] : [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
export const bodyRowsOf = (p: Palette): { id: string; kind: "ailment" | "item"; name: string; data: Record<string, unknown> }[] => {
  const B = p.body;
  if (!B) return [];
  const it = { cat: "c1", rar: "r1", d: "", say: "", when: "any", stack: 10 };
  return [
    { id: B.bleed, kind: "ailment", name: "출혈", data: { mark: "혈", dur: "turn", durN: 2, auto: 20, stack: "up", stackN: 3, tick: "turn", eff: [ONE("hp", -4)], cureI: [{ i: p.item }], cureA: "" } },
    { id: B.bone, kind: "ailment", name: "골절", data: { mark: "골", dur: "cure", auto: 10, stack: "no", tick: "turn", eff: [ONE("stat", -1, { pick: p.stat, dur: "always" }), ONE("dodge", 20, { unit: "p", dur: "always" })], cureI: [], cureA: "" } },
    { id: B.daze, kind: "ailment", name: "기절", data: { mark: "절", dur: "turn", durN: 1, auto: 0, stack: "time", tick: "turn", eff: [ONE("stun", null, { pick: "all", dur: "always" })], cureI: [], cureA: "" } },
    { id: B.shot, kind: "item", name: "부활약", data: { ...it, eff: [ONE("revive", null, { tg: "pick" })] } },
    { id: B.bomb, kind: "item", name: "폭탄", data: { ...it, when: "bat", eff: [ONE("aoe", 7, { tg: "foes" })] } },
  ];
};
export const skillRowsOf = (p: Palette): { key: string; name: string; data: Record<string, unknown> }[] => {
  const B = p.body;
  if (!B) return [];
  const use = { cnt: "inf", cntN: 1, cost: "none", stack: 2, use: "any" };
  return [
    { key: "taunt", name: "도발", data: { ...use, cnt: "bat", eff: [ONE("taunt", null, { dur: "turn", durN: 1 }), ONE("dmg_cut", 50, { unit: "p", dur: "turn", durN: 2 })] } },
    { key: "cover", name: "감싸기", data: { ...use, eff: [ONE("cover", null, { tg: "pick", dur: "turn", durN: 2 })] } },
    { key: "multi", name: "몰아치기", data: { ...use, cost: "bar", costB: "hp", costN: 3, eff: [ONE("multi", 2, { dur: "next", durN: 1 }), ONE("sure_crit", null, { dur: "next" })] } },
    { key: "counter", name: "반격", data: { ...use, cnt: "world", eff: [ONE("counter", 50, { unit: "p", dur: "bat" })] } },
    { key: "slash", name: "베기", data: { ...use, cnt: "day", cntN: 2, eff: [ONE("hp", -6, { tg: "foe1" }), ONE("foe_ail", null, { tg: "foe1", pick: B.bleed }), ONE("def", -3, { tg: "foe1", dur: "turn", durN: 2 })] } },
    { key: "daze", name: "눈속임", data: { ...use, eff: [ONE("foe_ail", null, { tg: "foes", pick: B.daze }), ONE("counter", 100, { tg: "foe1", unit: "p", dur: "bat" })] } },
    { key: "stone", name: "돌팔매", data: { ...use, eff: [ONE("aoe", 5, { tg: "foeN", tgN: 2 }), ONE("pet_atk", 2, { tg: "foeN", tgN: 2 })] } },
    { key: "pump", name: "가슴 압박", data: { ...use, eff: [ONE("revive", null, { tg: "pick" }), ONE("hp", 5, { tg: "pick" })] } },
    // 비용이 물건인 스킬(8단계 뒤 검토에서 더함) — 그 물건(붕대)은 대련에 자주 걸리는 것이에요: 걸린 개수만큼은 비용으로도 못 써야 해요(Sim.stakes가 봐요)
    { key: "bind", name: "붕대 감기", data: { ...use, cost: "item", costI: p.item, costN: 1, eff: [ONE("def", 2, { dur: "turn", durN: 1 })] } },
  ];
};
/** 세계 규칙에 더하는 칸(부활 · 저절로 회복) */
export const bodyRulesOf = (w: Pick<SimWorld, "revive" | "mind" | "ends">, stat = RULES_0.stats[0]!.id) => {
  const end = (k: BarKey) => ({ end: w.ends[k], mut: MUT_NAMES[k], grace: 1, mutE: w.ends[k] === "mut" ? [{ ...ONE("atk", 4, { dur: "always" }) }, { ...ONE("stat", -1, { pick: stat, dur: "always" }) }] as Effect[] : [] });
  return { revive: w.revive ? ("self" as const) : ("off" as const), reviveV: 40, bars: { hp: { ...RULES_0.bars.hp, regen: 10, ...end("hp") }, pol: { ...RULES_0.bars.pol, on: w.mind, ...end("pol") }, men: { ...RULES_0.bars.men, on: w.mind, ...end("men") } } };
};
const MUT_NAMES: Record<BarKey, string> = { hp: "반쪽", pol: "그림자", men: "빈껍데기" };
/* ── 광기 셋 · 도달 문구 셋 · 변이 약 둘(W8-②-나) — 진짜 DB와 견주는 시험도 이 줄을 넣어요 ── */
export const mindRowsOf = (p: Palette): { id: string; kind: "madness" | "threshold" | "item"; name: string; data: Record<string, unknown> }[] => {
  const M = p.mind;
  if (!M) return [];
  const it = { cat: "c1", rar: "r1", d: "", say: "", when: "any", stack: 10 };
  return [
    { id: M.echo, kind: "madness", name: "환청", data: { t: "이름을 불러요", dur: "hour", durN: 1, eff: [ONE("roll_search", -1, { dur: "always" })] } },
    { id: M.fear, kind: "madness", name: "공포", data: { t: "손이 떨려요", dur: "turn", durN: 2, eff: [ONE("hp", -3)] } },
    { id: M.wake, kind: "madness", name: "불면", data: { t: "잠이 안 와요", dur: "cure", eff: [ONE("stat", -1, { pick: p.stat, dur: "always" })] } },
    { id: M.hp30, kind: "threshold", name: "체력 30", data: { bar: "hp", at: 30, dir: "down", t: "숨이 가빠요", eff: [] } },
    { id: M.men50, kind: "threshold", name: "정신력 50", data: { bar: "men", at: 50, dir: "down", t: "벽이 움직여요", eff: [ONE("pol", 5)] } },
    { id: M.pol50, kind: "threshold", name: "오염도 50", data: { bar: "pol", at: 50, dir: "up", t: "핏줄이 검어요", eff: [ONE("stat", -1, { pick: p.stat, dur: "always" })] } },
    { id: M.cure, kind: "item", name: "치료제", data: { ...it, eff: [ONE("mut_cure", null, { tg: "pick" })] } },
    { id: M.delay, kind: "item", name: "억제제", data: { ...it, eff: [ONE("mut_delay", 2, { tg: "pick" })] } },
  ];
};
export const madSetOf = (w: Pick<SimWorld, "madWhen">) => ({ when: w.madWhen, n: 30 });
function bodyKitOf(p: Palette, w: SimWorld, rules: Kit["rules"]): { kit: Partial<Kit>; seen: EffectWorld } {
  const defs = bodyRowsOf(p).filter((r) => r.kind === "ailment").map((r) => readAil(r.id, r.name, r.data));
  const seen = fxWorldOf(rules, { ails: w.body ? (id) => defs.some((d) => d.id === id) : null, crit: w.fight.crEff ?? "x2" });
  return { seen, kit: { mind: mindKit(mindRowsOf(p) as never, rules as unknown as typeof RULES_0, madSetOf(w), w.mind, seen), ails: ailKit(defs, w.body, seen), skills: (c) => (w.bond ? skillRowsOf(p).map((s) => readSkill(`sk-${s.key}-${c}`, s.name, s.data, c)) : []) } };
}

/** 생존 게이지 둘 · 펫 둘의 목록 줄(W7-④) — 진짜 DB와 견주는 시험도 이 줄을 넣어요 */
export const liveRowsOf = (p: Palette): { id: string; kind: "gauge" | "pet"; name: string; data: Record<string, unknown> }[] =>
  p.live
    ? [
        { id: p.live.turn, kind: "gauge", name: "배고픔", data: { start: 20, when: "turn", amt: 10, zeroE: [{ ...FX("hp", -5, "now"), tg: "me" }, { ...FX("stat", -1, "always"), tg: "me", pick: p.stat }], fill: [{ i: p.item, v: 30 }] } },
        { id: p.live.day, kind: "gauge", name: "기분", data: { start: 50, when: "day", amt: 30, zeroE: [], fill: [] } },
        { id: p.live.pet, kind: "pet", name: "강아지", data: { hp: 8, role: "buff", buff: [{ ...FX("stat", 1, "always"), tg: "me", pick: p.stat }], withN: 3, hunger: { when: "turn", amt: 4 }, feeds: [], stages: [{ n: "새끼", a: 0, h: "" }, { n: "어른", a: 3, h: "" }] } },
        { id: p.live.summon, kind: "pet", name: "까마귀", data: { hp: 9, role: "atk", atk: [{ sign: 1, kind: "dice", v: 1, m: 4 }], get: "summon", ss: p.stat, sv: 8, hunger: { when: "day", every: 1, amt: 9 }, feeds: [] } },
      ]
    : [];
/** 처음부터 함께하는 까마귀(직접 공격) */
const crowOf = (id: string, p: Palette): PetRow => ({ id: `pet-${id}`, pet: p.live!.summon, name: "", hp: 9, grow: 0, buff: null, at: NOW0, t: NOW0, d: 0, low: false, note: null, alertT: null, alertD: null });
export function liveKitOf(p: Palette, rules: Kit["rules"]): NonNullable<Kit["live"]> {
  const rows = liveRowsOf(p);
  const seen = { stats: rules.stats, traits: rules.traits, bars: rules.bars };
  const pets = new Map(rows.filter((r) => r.kind === "pet").map((r) => [r.id, readPet(r.id, r.name, r.data)]));
  return { gauges: rows.filter((r) => r.kind === "gauge").map((r) => { const g = readGauge(r.id, r.name, r.data); return { ...g, ...splitZero(g.zeroE, seen) }; }), petOn: true, pet: (id) => pets.get(id), flow: NOW0, dayN: 0, from: 0, mates: new Map(), far: [], petFx: new Map() };
}

const COOP_FX = { pick: "", tg: "me", min: null, max: null, unit: "n", dur: "now", cond: "none" };
/** 뽑기 표 셋 · 유대 단계 둘 · 협동 스킬 하나 · 귀한 아이템의 목록 줄(W7-⑤) — 진짜 DB와 견주는 시험도 이 줄을 넣어요 */
export const bondRowsOf = (p: Palette): { id: string; kind: "gacha" | "bond_stage" | "coop_skill" | "item"; name: string; hidden: boolean; data: Record<string, unknown> }[] => {
  const B = p.bond;
  if (!B) return [];
  const rows = [{ i: p.item, c: 2, w: 60 }, { i: B.rare, c: 1, w: 10 }, { i: "cat:c1", c: 1, w: 30 }, { i: p.itemGhost, c: 1, w: 500 }];
  return [
    { id: B.rare, kind: "item", name: "귀한 돌", hidden: false, data: { cat: "c3", rar: "r3", d: "", say: "", eff: [], when: "any", stack: 5 } },
    { id: B.free, kind: "gacha", name: "보급 상자", hidden: false, data: { rows, cost: "reward", ceil: true, ceilN: 4, ceilR: "r3" } },
    { id: B.coin, kind: "gacha", name: "행운 상자", hidden: false, data: { rows, cost: "coin", costN: 5, ceil: false } },
    { id: B.hidden, kind: "gacha", name: `${CANARY.hide}-draw`, hidden: true, data: { rows, cost: "reward" } },
    { id: "bs-fz-1", kind: "bond_stage", name: "낯섦", hidden: false, data: { at: 0 } },
    { id: "bs-fz-2", kind: "bond_stage", name: "믿음", hidden: false, data: { at: 30 } },
    { id: "cp-fz-1", kind: "coop_skill", name: "등 맞대기", hidden: false, data: { bond: 40, eff: [], cnt: "bat" } },
    // 협동 스킬 셋(W8-③-가) — 두 명 · 비용과 유대 조각 / 두 명 · 이어지는 효과(대상 "나" = 모두) / 세 명 이상 · 스탯 합
    { id: "cp-fz-2", kind: "coop_skill", name: "겹친 숨", hidden: false, data: { bond: 0, ppl: "2", eff: [{ ...COOP_FX, k: "aoe", tg: "foes", parts: [{ sign: 1, kind: "num", v: 3 }, { sign: 1, kind: "bond", v: 0 }] }], cnt: "bat", cost: "bar", costB: "hp", costN: 10 } },
    { id: "cp-fz-3", kind: "coop_skill", name: "발맞춤", hidden: false, data: { bond: 0, ppl: "2", eff: [{ ...COOP_FX, k: "atk", parts: [{ sign: 1, kind: "num", v: 2 }], dur: "turn", durN: 2 }], cnt: "day", cntN: 2, cost: "none" } },
    { id: "cp-fz-4", kind: "coop_skill", name: "둥글게 모여", hidden: false, data: { bond: 0, ppl: "3", eff: [{ ...COOP_FX, k: "hp", parts: [{ sign: 1, kind: "stat", v: p.stat, who: "sum" }] }], cnt: "inf", cost: "none" } },
  ];
};
/** 핸드아웃 셋(W10-①-가) — 메모리 판과 진짜 DB가 같은 줄을 써요 */
export const handRowsOf = (p: Palette): { id: string; name: string; data: Record<string, unknown> }[] =>
  p.hand ? [{ id: p.hand.all, name: "안내문", data: { open: "all", body: "모두 보는 글" } }, { id: p.hand.self, name: "쪽지", data: { open: "never", self: true, body: "혼자 보는 글" } }, { id: p.hand.flag, name: "봉투", data: { open: "flag", flag: p.flags.world, body: "때가 되면 보는 글" } }] : [];
/** 탐색 표 넷의 목록 줄(W9-②-나) — 이름은 GM의 것이라 표식 낱말로(방의 줄에 실리면 안 돼요 · Y195). 진짜 DB와 견주는 시험도 이 줄을 넣어요 */
export const exploreRowsOf = (p: Palette): { id: string; name: string; hidden: boolean; data: Record<string, unknown> }[] => {
  const E = p.explore;
  if (!E) return [];
  const it = (ref: string, w: number, min = 1, max = min) => ({ kind: "item", ref, min, max, w });
  const rows = [it(p.item, 5, 1, 3), { kind: "cat", ref: "c1", min: 1, max: 1, w: 3 }, ...(p.bond ? [it(p.bond.rare, 1)] : []), it(p.itemGhost, 100)];
  return [
    { id: E.on, name: `${CANARY.hide}-ex1`, hidden: false, data: { byTz: false, rows, rowsT: [] } },
    { id: E.tz, name: `${CANARY.hide}-ex2`, hidden: false, data: { byTz: true, rows, rowsT: [[it(p.item, 1)], [it(p.item, 1, 2)]] } },
    { id: E.hidden, name: `${CANARY.hide}-ex3`, hidden: true, data: { byTz: false, rows, rowsT: [] } },
    { id: E.empty, name: `${CANARY.hide}-ex4`, hidden: false, data: { byTz: false, rows: [it(p.itemGhost, 1)], rowsT: [] } },
  ];
};
function bondKitOf(p: Palette, on: boolean, item: ItemDef): Partial<Kit> {
  const rows = bondRowsOf(p);
  const of = (k: string) => rows.filter((r) => r.kind === k);
  const finds = new Map(exploreRowsOf(p).map((r) => [r.id, readExplore(r.id, r.name, r.data, r.hidden)]));
  const tables = new Map(of("gacha").map((r) => [r.id, readGacha(r.id, r.name, r.data, r.hidden)]));
  return {
    bond: { on, set: BOND_0, stages: sortStages(of("bond_stage").map((r) => readStage(r.id, r.name, r.data))), coops: of("coop_skill").map((r) => readCoop(r.id, r.name, r.data)) },
    gacha: (id) => tables.get(id), explore: (id) => finds.get(id), itemsOf: (c) => (c === "c1" ? [item] : []), hides: () => false, rars: LISTS_0.rars, catName: (c) => LISTS_0.cats.find((x) => x.id === c)?.n ?? "",
  };
}

export type Req =
  | { t: "press"; char: string | null; day: number | null }
  | { t: "answer"; block: string; char: string | null; act: Act }
  | { t: "tick" }
  /** 변이 전투(W8-②-나) — gm이면 바로 시작 · 아니면 me가 신청 */
  | { t: "mut"; me: string; to: string[]; gm: boolean }
  /** 대련 신청(W8-③-나) */
  | { t: "spar"; me: string; to: string; x: SparAskIn }
  /** 방의 사람이 바뀐 바로 뒤 — 서버가 스스로 다시 세요(lib/world/server/regroup.ts) */
  | { t: "crowd" }
  | { t: "end" }
  | { t: "stop" };
export type Res = { ok: true; settled: boolean } | { ok: false; why: string };
/** 엔진의 막힌 까닭 → 문이 답하는 낱말(lib/world/server/doors/run.ts의 `WHY`와 같은 짝) */
const DOOR_WHY: Record<string, string> = { locked: "entry_locked", no_run: "run_gone", entry_gone: "notfound" };

type Line = { kind: string; scope: string; open: boolean; room: string };
const OPEN = new Set(["wait", "gm", "run", "pause"]);
const stOf = (card: Card | undefined): string | null => (card && "st" in card ? (card.st as string) : null);
/** 기다리는 블록 → 그 카드 줄의 종류 */
const WAIT_KIND: Record<Wait["t"], string> = { choice: "choice", roll: "judge", pick: "item", vote: "vote", puzzle: "puzzle", send: "send", battle: "battle", hunt: "hunt", mutask: "mutask", sparask: "sparask" };

export const NOW0 = Date.UTC(2026, 11, 19, 3);

export class Sim {
  board: Board;
  entry: Entry;
  now = NOW0;
  ids = 0;
  /** 낸 줄(번호 → 종류 · 범위 · 카드가 아직 열려 있나) · 낸 차례 */
  lines = new Map<string, Line>();
  log: { id: string; kind: string; scope: string; to: string[]; text: string; st: string | null; room: string }[] = [];
  /** 방이 생긴 때(그때까지의 줄 수) — 진짜 DB와 견줄 때 "모든 대화방" 줄이 그 방에도 가는지 셈해요(W5-②) */
  born = new Map<string, number>();
  /** 생긴 차례대로의 방(진짜 DB의 새 방 번호와 짝지으려고) */
  made: string[] = [];
  /** 본 것(빠짐 검사 — 어떤 기다림 · 어떤 끝 모양까지 돌았나) */
  seen = new Set<string>();
  /** 사람만으로는 못 끝내는 기다림(GM의 [강제로 끝내기]가 있어야) — 무엇이었나 */
  deadEnds: string[] = [];
  private kitBase: Omit<Kit, "now" | "roll" | "id">;
  private item: ItemDef;
  private arms = new Map<string, ItemDef>();
  /** 블록 → 부모 블록과 갈래(진입의 블록 나무 — 블록 번호는 진입 안에서 겹치지 않아요) · 종류 */
  private up = new Map<string, { p: string; k: string } | null>();
  private kind = new Map<string, string>();
  /**
   * 방 여럿(W5-① — [이동]이 방을 가르면 새 방이 생겨요). 판은 늘 흐름이 있는 방(누른 사람이 있는 방)이고, 나머지 방은 사람 · 장소만 따라가요.
   * 처음 방 = 판의 방 · 갈라진 방은 [이동]이 만든 번호
   */
  rooms = new Map<string, { chars: string[]; place: string | null }>();
  /** 흐름이 떠난 방에 남은 제한시간(방마다 하나 — 그 방에서 시간이 되면 끝나요. 판 밖이라 카드 번호 · 끝나는 때만) */
  away = new Map<string, { card: string; ends: number }>();
  /** 흐름마다: 돌린 블록(차례대로) · 부모마다 들어간 갈래 · 어느 나무를 도나(null = 진입의 뿌리 · 아니면 그 제한시간의 "끝나면" 갈래) · [끝]을 지났나 */
  private walks = new Map<string, { seen: string[]; took: Map<string, string>; root: string | null; ended: boolean }>();

  /** board · kit · entry를 넘기면 그 판에서 시작해요(진짜 DB에서 실은 판 — tests/db/world-fuzz.test.ts) */
  constructor(public world: SimWorld, data: unknown, public p: Palette = PALETTE_MEM, board?: Board, kit?: Omit<Kit, "now" | "roll" | "id">, entry?: Entry) {
    this.entry = entry ?? readEntry({ id: "e-fuzz", place_id: null, name: "무작위", kind: (data as { kind?: string }).kind ?? "act", ord: 1, rev: 1, data });
    this.item = ITEM(p.item);
    const rules = { ...RULES_0, eq: [...RULES_0.eq, GUN_EQ], acts: { ...RULES_0.acts, explore: world.acts, heal: world.acts }, ...bodyRulesOf(world, p.stat) };
    const body = bodyKitOf(p, world, rules);
    for (const r of [...bodyRowsOf(p), ...mindRowsOf(p)]) if (r.kind === "item") this.arms.set(r.id, readItem(r.id, r.name, r.data, FIGHT_LISTS, body.seen, RULES_0.eq));
    for (const r of fightRowsOf(p)) if (r.kind === "item") this.arms.set(r.id, readItem(r.id, r.name, r.data, FIGHT_LISTS, { stats: RULES_0.stats, traits: RULES_0.traits, bars: RULES_0.bars }, RULES_0.eq));
    const walk = (list: readonly Block[], at: { p: string; k: string } | null) => {
      for (const b of list) {
        this.up.set(b.id, at);
        this.kind.set(b.id, b.t);
        for (const br of b.br) walk(br.ch, { p: b.id, k: br.k });
      }
    };
    walk(this.entry.blocks, null);
    // 시설 진입(W7-②)은 엔진이 맨 끝에 시설 카드 블록을 하나 이어 붙여요
    if (this.entry.kind === "facility") {
      this.up.set(`${this.entry.id}~fac`, null);
      this.kind.set(`${this.entry.id}~fac`, "board");
    }
    // 메모리 판(W5-③-가): 탐색 행동 횟수 · 채운 기준(실제 하루)
    // MPC(W6-①): 켠 MPC(호감도 · 상점 · 선물 · 단계 둘 · 어디서나) · 끈 MPC(호감도 끔 · 어디서나)
    const mpcs = p.mpc
      ? [
          readMpc(p.mpc.on, "상인", { cShop: true, cGift: true, cEdu: true, cQuest: true, loveOn: true, stages: [{ id: "a", n: "처음", a: 0 }, { id: "b", n: "단골", a: 20 }], lines: [{ w: "always", t: "어서 와." }] }),
          readMpc(p.mpc.off, "길손", { cShop: true, cGift: true, loveOn: false }),
        ]
      : [];
    // 퀘스트(W6-②): 건네기 하나짜리(여러 번 · 보상 물건 · 화폐 · 호감도 · 효과) · 판정 + 장소 가기 + 받는 조건(한 번 · 포기하면 끝)
    const quests = p.quest
      ? [
          readQuest(p.quest.on, "심부름", { from: "block", goals: [{ k: "give", x: p.item, c: 2 }], rewI: [{ i: p.item, c: 1 }], rewC: 5, rewL: p.mpc ? [{ m: p.mpc.on, v: 10 }] : [], rewE: [{ k: "hp", pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v: 5 }], min: null, max: null, unit: "n", dur: "now", cond: "none" }], rep: "again", letter: true, letT: "고마워요", lfrom: p.mpc?.on ?? "" }),
          readQuest(p.quest.hard, "탐험", { from: "block", conds: [{ what: "coin", name: "", st: "", cmp: "ge", val: 10 }], goals: [{ k: "roll", x: p.stat }, ...(p.places ? [{ k: "place", x: p.places.other }] : []), { k: "flag", x: p.flags.world }], rewB: 5, rep: "once", retake: false }),
        ]
      : [];
    // 레시피(W7-①): 배워야 아는 것 · 처음부터 아는 것
    const recipes = p.recipe ? [readRecipe(p.recipe.on, "죽 끓이기", { know: "learn", gm: "none", res: p.item, mats: [{ i: p.item, c: 1 }] }), readRecipe(p.recipe.start, "묶기", { gm: "none", res: p.item, mats: [{ i: p.item, c: 1 }] })] : [];
    // 시설(W7-②): 판의 방은 베이스캠프 — 2레벨 · 다른 베이스캠프에만 · 안 지음 · 지었지만 숨김. 지금 2레벨인 시설은 그곳에 있는 사람의 스탯 +2(시설 효과)
    const Fa = p.fac;
    const lvs = [{ coin: 0, items: [], eff: [] }, { coin: 5, items: [{ i: p.item, c: 1 }], eff: [{ ...FX("stat", 2, "always"), pick: p.stat, tg: "me" }] }];
    const base = Fa && p.places
      ? {
          on: world.base, facs: [readFacility(Fa.on, "작업대", { maxLv: 2, levels: lvs }), readFacility(Fa.far, "텃밭", { maxLv: 2, levels: lvs }), readFacility(Fa.off, "의무실", { maxLv: 2, levels: lvs }), readFacility(Fa.hidden, `${CANARY.hide}-fac`, { maxLv: 2, levels: lvs }, true)],
          lv: new Map([[lvKey(Fa.on, p.places.here), 2], [lvKey(Fa.far, p.places.other), 1], [lvKey(Fa.hidden, p.places.here), 1]]), camps: new Set([p.places.here, p.places.other]), farmFacs: new Map(), craftFacs: new Set<string>(),
        }
      : undefined;
    this.kitBase = kit ?? {
      ...(base ? { base } : {}),
      rules, item: (id) => (id === p.item ? this.item : p.bond && id === p.bond.rare ? { ...ITEM(p.bond.rare), n: "귀한 돌", cat: "c3", rar: "r3", stack: 5 } : this.arms.get(id)), ...bondKitOf(p, world.bond, this.item), method: (c) => methodOf(FIGHT_LISTS, c), battle: false, actAt: "r:2026-12-19",
      mpc: (id) => mpcs.find((m) => m.id === id), mpcs, loveW: true,
      recipe: (id) => recipes.find((r) => r.id === id),
      ...(p.live && world.live ? { live: liveKitOf(p, RULES_0) } : {}),
      ...fightKitOf(p, world), ...body.kit,
      pair: { on: world.pair, set: { n: 2, coop: world.pairCoop }, of: new Map(world.paired && world.chars.length > 1 ? [["c1", new Set(["c2"])], ["c2", new Set(["c1"])]] : []) },
      spar: world.spar ?? SPAR_SET_0,
      ...(p.hand ? { dex: { on: world.sys.endings !== false, handOn: true, hand: (id: string) => handRowsOf(p).map((h) => readHandout(h.id, h.name, h.data)).find((h) => h.id === id), info: () => undefined } } : {}),
      quest: (id) => quests.find((q) => q.id === id), board: (id) => (id === p.quest?.board ? { id, n: "게시판", m: "gm", c: 3, h: 24 } : undefined), questOn: world.quest, today: "r:2026-12-19",
    };
    this.board = board ?? {
      room: "r-fuzz", sysName: "시스템",
      chars: world.chars.map((c): BChar => ({ id: c.id, name: c.name, owner: `u-${c.id}`, alive: c.alive, busy: c.busy ? "r-other" : null })),
      sheets: new Map(world.chars.map((c) => [c.id, { ...sheetOf(c, p), ...(p.live && world.live && world.crow.includes(c.id) ? { pet: crowOf(c.id, p) } : {}), ...(p.mind && world.mind && world.ends.pol === "mut" && c.alive && world.muts.includes(c.id) ? { mut: { bar: "pol" as const, from: NOW0, until: NOW0 + 3_600_000 }, bars: { ...sheetOf(c, p).bars, pol: 100 }, chk: { ...sheetOf(c, p).bars, pol: 100 } } : {}), ...(p.body && world.body && c.alive && world.hurt.includes(c.id) ? { ails: [{ ail: p.body.bone, n: 1, left: null, until: null, t: NOW0, a: NOW0, at: 1 }] } : {}), ...(c.id in world.guns ? { bag: [...sheetOf(c, p).bag, ...gunBag(c.id, world.guns[c.id]!, p)] } : {}), ...(p.quest && world.got.includes(c.id) ? { quests: { [p.quest.on]: { ...QROW_0, st: "got" as const, team: world.got.length > 1 ? "tm-1" : "" } } } : {}) }])),
      flags: {
        scope: new Map([[p.flags.world, "world"], [p.flags.room, "room"], [p.flags.char, "char"], [p.flags.never, "world"]]),
        names: new Map([[p.flags.world, `${CANARY.flag}-w`], [p.flags.room, `${CANARY.flag}-r`], [p.flags.char, `${CANARY.flag}-c`], [p.flags.never, `${CANARY.flag}-z`]]),
        on: new Set(world.flagsOn),
      },
      coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map(mpcs.map((m) => [m.id, m.n])), run: null,
      roll: { ...ROLL_0, critOn: world.critOn, show: world.show, coop: world.coop }, sys: readSys({ ...world.sys, shop: world.shop, quest: world.quest, growth: world.quest, base: world.base, letter: world.letter, gauge: world.live, pet: world.live, bond: world.bond, gacha: world.gacha, ailment: world.body, madness: world.mind }), out: newOut(),
      ...boardBase(), endings: new Map([[p.ending, { n: "엔딩 하나", card: "카드 글" }]]),
      // 장소(W5-①) — 판의 방은 here에 · 다른 장소 · 핀 없는 장소를 판에 실어요(없는 번호는 안 실음) · 더 열 수 있는 방은 셋까지(끝에 닿는 길도 보려고)
      ...(p.places
        ? {
            place: p.places.here,
            places: new Map([
              [p.places.here, readPlace({ id: p.places.here, name: "여기", kind: "normal", ord: 0, rev: 1, data: { text: "여기예요.", when: "every" } })],
              // 장소 효과(W5-③-가): 들어올 때 · 턴마다
              [p.places.other, readPlace({ id: p.places.other, name: "저기", kind: "normal", ord: 1, rev: 1, data: { text: "저기예요.", eff: { on: true, list: [FX("hp", -2, "enter"), FX("hp", -1, "pturn")] } } })],
              [p.places.hidden, readPlace({ id: p.places.hidden, name: "숨은 곳", kind: "danger", ord: 2, rev: 1, data: { pin: { m: "none" } } })],
              // 지역 하나와 그 처음 장소(W5-②) — 지역을 고르면 처음 장소로 가요
              ...(p.places.area && p.places.inner
                ? ([
                    [p.places.area, readPlace({ id: p.places.area, name: "지역", kind: "normal", ord: 3, rev: 1, is_area: true, data: { area_start: p.places.inner } })],
                    [p.places.inner, readPlace({ id: p.places.inner, name: "안쪽", kind: "normal", ord: 4, rev: 1, area_id: p.places.area, data: { text: "안쪽이에요." } })],
                  ] as const)
                : []),
            ]),
            visited: new Set([p.places.here]), meta: { mode: "members" as const, hidden: false }, roomsLeft: 3,
            dayRules: { ...DAY_RULES_0, tzOn: world.tz, tzN: ["낮", "밤", "새벽"] },
          }
        : {}),
    };
    this.rooms.set(this.board.room, { chars: this.board.chars.map((c) => c.id), place: this.board.place });
  }

  /** 전투의 할 수 있는 일을 고를 때 볼 규칙(주사위는 안 굴려요) */
  fightKit(): Kit {
    return { ...this.kitBase, now: this.now, roll: () => 1, id: () => "x", battle: true };
  }

  /** 요청 하나 — roll = 이 요청의 주사위(씨앗에서) */
  request(req: Req, roll: (n: number, m: number) => number): Res {
    // 문 앞(lib/world/server/doors/run.ts whoOf) — 방에 없는 캐릭터 = 없는 캐릭터 · 사망한 캐릭터로는 못 해요(볼 때 계산보다 먼저)
    if ((req.t === "press" || req.t === "answer") && req.char !== null) {
      const c = this.board.chars.find((x) => x.id === req.char);
      if (!c) return { ok: false, why: "forbidden" };
      if (!c.alive) return { ok: false, why: "char_dead" };
    }
    if ((req.t === "mut" && !req.gm) || req.t === "spar") {
      const c = this.board.chars.find((x) => x.id === req.me);
      if (!c) return { ok: false, why: "forbidden" };
      if (!c.alive) return { ok: false, why: "char_dead" };
    }
    const b = structuredClone(this.board);
    b.out = newOut();
    b.bump = new Map();
    // 펫 버프는 판을 실을 때 다시 셈해요(진짜 문과 같게) · 넘어간 일차 수는 성공한 요청에서만 남아요
    const live = this.kitBase.live && { ...this.kitBase.live, flow: this.now, petFx: new Map() };
    const kit: Kit = { ...this.kitBase, ...(live ? { live } : {}), now: this.now, roll, id: () => `m${++this.ids}` };
    if (live) {
      for (const [id, s] of b.sheets) b.sheets.set(id, liveFresh(s, kit));
      syncPets(kit, b.sheets);
    }
    let res: Res;
    try {
      if (req.t === "crowd" ? regroup(b, kit) : settle(b, kit)) {
        tidyTimer(b, kit);
        res = { ok: true, settled: true };
      } else {
        const got =
          req.t === "press" ? press(b, kit, this.entry, req.char, req.day)
          : req.t === "answer" ? answer(b, kit, req.block, req.char, req.char === null, req.act)
          : req.t === "end" ? voidRun(b, kit, { gm: true })
          : req.t === "mut" ? askMut(b, kit, req.me, req.to, req.gm)
          : req.t === "spar" ? askSpar(b, kit, req.me, req.to, req.x)
          : req.t === "stop" ? stopTimer(b, kit)
          : ({ ok: true } as const);
        if (!got.ok) return { ok: false, why: DOOR_WHY[got.why] ?? got.why };
        tidyTimer(b, kit);
        res = { ok: true, settled: false };
      }
    } catch (e) {
      if (e instanceof Broken) throw e;
      return bad("3-오류", `엔진이 오류를 던졌어요(${req.t}): ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
    }
    // 게이지의 줄(그 캐릭터의 주인 · GM에게만)은 판을 적을 때 나가요 — lib/world/server/board.ts saveBoard와 같게
    for (const c of b.chars) {
      const got = b.sheets.get(c.id)?.gsay ? takeSay(b.sheets.get(c.id)!) : null;
      if (!got) continue;
      b.sheets.set(c.id, got.s);
      b.out.lines.push({ id: kit.id(), room: b.room, kind: "sys", scope: "chars", to: [c.id], by: null, name: "", text: LV.zeroLine(c.name, got.text) });
      this.seen.add("gauge:zero");
    }
    // 상태이상의 줄도(방 전체에 — W8-①-나)
    for (const c of b.chars) {
      const got = b.sheets.get(c.id)?.asay ? takeAil(b.sheets.get(c.id)!) : null;
      if (!got) continue;
      b.sheets.set(c.id, got.s);
      b.out.lines.push({ id: kit.id(), room: b.room, kind: "sys", scope: "room", to: [], by: null, name: "", text: AT.line(c.name, got.text) });
      this.seen.add("ail:tick");
    }
    // 턴이 끝나며 체력이 0이 된 사람도(saveBoard와 같게 — W8-①)
    reap(b, kit);
    // 도감에 적을 것 · 아직 안 보여 준 카드(W10-①-가 — lib/world/kit/board.ts lastLines와 같게)
    const note = takeDex(b.sheets, kit, new Set(b.chars.map((c) => c.id)));
    b.out.dex.push(...note.out);
    for (const l of note.lines) b.out.lines.push({ id: kit.id(), room: b.room, kind: l.kind, scope: l.to.length ? "chars" : "room", to: l.to, by: null, name: "", text: l.text, card: l.card });
    for (const x of note.out) this.seen.add(`dex:${x.k}`);
    // 부활한 사람의 게이지는 다음에 판을 실을 때 처음 값으로 생겨요(진짜 판과 같게 — W8-①-나)
    if (live) for (const [id, s] of b.sheets) if (s.alive && !this.board.sheets.get(id)?.alive) b.sheets.set(id, liveFresh(s, kit));
    this.turns(this.board, b, req);
    this.stakes(this.board, b);
    this.commit(b);
    if (live) this.kitBase = { ...this.kitBase, live: { ...this.kitBase.live!, dayN: live.dayN } };
    // 사망한 사람을 기다리던 흐름은 적은 뒤에 바로 다시 세요(lib/world/server/regroup.ts deathRooms — W8-①).
    // 다시 세다가 또 사망해도 서버는 한 번 더 세요(방에서 한 명을 빼자 남은 사람이 다 낸 셈이 되어 라운드가 풀리고 거기서 누른 사람이 사망 — DB 견주기 씨앗 2280 · 8단계 뒤 검토)
    if (b.out.died.length && this.board.run) this.request({ t: "crowd" }, roll);
    return res;
  }

  /**
   * 턴이 줄어드는 때(W7-⑥ · D11-W7-5 12-7 ②): N턴 효과는 **그 사람이 누른 흐름이 끝난 요청에서만**, 누를 때 있던 것만 정확히 하나 줄어요.
   * 일차로 끝나는 효과는 넘어간 일차의 것이 남아 있지 않고, 앞날의 것도 없어요(걸자마자 사라지지 않게)
   */
  private turns(was: Board, b: Board, req: Req): void {
    const left = (x: Board, id: string) => new Map((x.sheets.get(id)?.fx ?? []).filter((f) => f.ends === "turn").map((f) => [f.id, f.left!]));
    const over = was.run && was.run.id !== b.run?.id ? was.run : null;
    // 전투의 라운드 하나 = 싸우던 사람의 한 턴(W8-① · D6b 9장) — 이 요청에서 라운드가 풀렸나(그 카드가 "지난 라운드"나 "전투 끝"이 됨)
    const fought = was.run?.wait?.t === "battle" && req.t !== "end" ? was.run.wait : null;
    const done = fought && b.out.fixes.some((f) => { const c = f.card as unknown as BattleCard; return f.id === fought.card && (c.st === "done" || c.st === "over"); });
    // 변이 전투는 라운드를 안 풀고도 끝나요 — 유예가 그사이 끝났거나, 변이한 캐릭터나 상대 모두가 밖에서 사망 · 이탈함(W8-②-나)
    const mu = fought?.mut?.id;
    const lost = (id: string) => !was.chars.some((c) => c.id === id && c.alive) || b.out.lines.some((l) => l.text === BDT.late(was.sheets.get(id)?.name ?? ""));
    const cut = mu !== undefined && (lost(mu) || fought!.who.every((id) => fought!.out[id] || lost(id)));
    // 대련(W8-③-나) — 가상 체력이면 진짜 턴이 안 지나요 · 항복했거나 둘 다 안 내서 끝난 라운드도
    const still = fought?.spar && (fought.spar.v || b.out.fixes.some((f) => f.id === fought.card && (f.card as unknown as BattleCard).res.some((l) => / — 항복$|^둘 다 미제출/.test(l.t))));
    const inIt = done && !cut && !still ? [...fought.who, ...(fought.mut && !fought.mut.out ? [fought.mut.id] : [])].filter((id) => !fought.out[id] && was.chars.some((c) => c.id === id && c.alive)) : [];
    const died = (n: string) => b.out.lines.some((l) => l.text === FT.dead(n));
    for (const c of b.chars) {
      const [x, y] = [left(was, c.id), left(b, c.id)];
      const pressed = req.t === "press" && req.char === c.id && !was.run && b.run?.presser !== c.id;
      const marks = over?.presser === c.id ? new Set(over.turn ?? []) : pressed ? new Set(x.keys()) : new Set<string>();
      // 전투 중에 사망한 누른 사람은 흐름에서 빠져요(남은 사람이 이어 가요 — W8-①)
      if (over?.presser === c.id && fought && (fought.out[c.id] || !c.alive)) continue;
      // 도주 판정에 실패해 사망한 누른 사람도(W8-②-가)
      if (over?.presser === c.id && was.run?.wait?.t === "hunt" && !c.alive) continue;
      const round = inIt.includes(c.id) ? 1 : 0;
      // 사망한 사람의 턴은 안 줄어요
      if (round && died(c.name)) continue;
      if (round) this.seen.add("battle:turn");
      for (const [id, n] of x) if ((y.get(id) ?? 0) !== Math.max(0, n - round - (marks.has(id) ? 1 : 0))) bad("5-턴", `${c.id}의 남은 턴이 ${n} → ${y.get(id) ?? 0}(${marks.has(id) ? "하나 줄어야 해요" : "그대로여야 해요"} · ${req.t})`);
      if (x.size && marks.size) this.seen.add("fx:turn");
      if (x.size && b.run?.presser === c.id) this.seen.add("fx:turn:wait");
      for (const f of b.sheets.get(c.id)?.fx ?? []) {
        const dayN = b.sheets.has(c.id) ? (this.kitBase.live?.dayN ?? 0) + (b.out.day !== null ? Math.max(1, b.out.day - was.day) : 0) : 0;
        if (dayOver(f, dayN) || (f.day ?? 0) > dayN) bad("5-일차", `${c.id}에게 일차 ${f.day}의 효과가 남았어요(지금 ${dayN})`);
        if (f.ends === "story") this.seen.add("fx:story");
        if (f.ends === "next") this.seen.add(f.uses ? "fx:next2" : "fx:next");
        if (f.uses !== undefined && f.uses !== null && (f.ends !== "next" || f.uses < 2)) bad("3-모양", `남은 번이 이상해요(${c.id} · ${f.ends} · ${f.uses})`);
      }
    }
  }

  /** 대련에 걸린 것(W8-③-나) — 잠긴 만큼이 도는 흐름의 것과 같고 · 흐름이 없으면 하나도 안 잠겨 있고 · 돈은 어디로도 안 새요 */
  private stakes(was: Board, b: Board): void {
    const bets = betsOf(b.run);
    for (const s of b.sheets.values()) {
      const mine = bets.filter((x) => x.char === s.id).map((x) => x.bet);
      const [coin, held] = [mine.reduce((a, x) => a + x.coin, 0), Object.fromEntries(mine.flatMap((x) => (x.i ? [[x.i.row, x.i.c]] : [])))];
      if ((s.dareC ?? 0) !== coin || JSON.stringify(s.held) !== JSON.stringify(held)) bad("3-모양", `잠긴 것이 걸린 것과 달라요(${s.id} · ${s.dareC ?? 0} ≠ ${coin} · ${JSON.stringify(s.held)} ≠ ${JSON.stringify(held)})`);
      if (mine.some((x) => x.i && (s.bag.find((r) => r.id === x.i!.row)?.n ?? 0) < x.i.c)) bad("3-모양", `걸린 물건이 가방에서 없어졌어요(${s.id})`);
    }
    const w = was.run?.wait;
    if (w?.t !== "sparask" && !(w?.t === "battle" && w.spar)) return;
    const sum = (x: Board) => [...x.sheets.values()].reduce((a, s) => a + s.money + (s.dareC ?? 0), 0);
    if (sum(was) !== sum(b)) bad("3-모양", `대련을 하다가 돈이 늘거나 줄었어요(${sum(was)} → ${sum(b)})`);
    // 가상 체력이면 진짜 몸은 그대로(Y184) — 스킬의 비용(오염도 · 정신력)과 게이지처럼 시간으로 바뀌는 것만 빼고. 체력은 대련으로 안 바뀌어요
    if (w.t !== "battle" || !w.spar!.v) return;
    for (const id of w.who) {
      const [x, y] = [was.sheets.get(id), b.sheets.get(id)];
      if (!x || !y || !y.alive || b.out.lines.some((l) => l.text.includes(y.name) && l.kind === "sys")) continue;
      if (x.bars.hp !== y.bars.hp || JSON.stringify(x.fx) !== JSON.stringify(y.fx) || JSON.stringify(x.ails ?? []) !== JSON.stringify(y.ails ?? [])) bad("3-모양", `가상 체력 대련인데 진짜 몸이 바뀌었어요(${id} · ${x.bars.hp} → ${y.bars.hp})`);
    }
  }

  private commit(b: Board): void {
    // 비밀 핸드아웃(W10-①-가)의 줄은 받은 한 사람에게만 · 비밀이 아니면 방 전체에 · 한 사람이 같은 것을 두 번 안 받아요 · 적고 나면 한 벌에 안 남아요
    for (const l of b.out.lines) {
      const c = l.kind === "handout" ? readFlow("handout", l.card) : null;
      if (c?.t === "handout" && (c.sec ? l.scope !== "chars" || l.to.length !== 1 || c.who.length !== 1 || c.who[0]!.id !== l.to[0] : l.scope !== "room")) bad("3-비밀", `핸드아웃의 줄이 엉뚱한 사람에게 가요: ${l.scope} ${l.to.join(",")}`);
    }
    const got = b.out.dex.flatMap((x) => (x.k === "handout" || x.k === "info" ? [`${x.char} ${x.k} ${x.id}`] : []));
    if (new Set(got).size !== got.length) bad("3-모양", `같은 핸드아웃이나 정보를 두 번 받았어요: ${got.join(" / ")}`);
    for (const s of b.sheets.values()) if (s.dex?.length) bad("3-모양", `도감에 적을 것이 안 적힌 채 남았어요(${s.id})`);
    const leak = (what: string, x: unknown) => {
      const s = JSON.stringify(x);
      if (s.includes("CANARY-")) bad("3-비밀", `참여자가 받는 ${what}에 숨겨야 하는 것이 실렸어요: ${s.slice(0, 300)}`);
    };
    // 방 · 장소가 바뀐 것을 먼저(W5-①) — 줄은 그 일이 일어난 방들에만 가요
    const before = new Map([...this.rooms].map(([k, v]) => [k, { chars: [...v.chars], place: v.place }]));
    this.moves(b);
    for (const x of b.out.stash) {
      if (x.timer) this.away.set(x.room, { card: x.timer.card, ends: x.timer.ends });
      else this.away.delete(x.room);
      this.seen.add("timer:away");
    }
    for (const e of b.out.lines) {
      if (this.lines.has(e.id)) bad("3-모양", `줄 번호가 겹쳐요(${e.id})`);
      if (!this.rooms.has(e.room) && !(e.room === "*" && (e.notice === true || e.kind === "day"))) bad("3-모양", `없는 방으로 간 줄(${e.room} · ${e.kind})`);
      const inRoom = (c: string) => (this.rooms.get(e.room)?.chars ?? []).includes(c) || (before.get(e.room)?.chars ?? []).includes(c)
        // 한 요청에 [이동]이 두 번이면 그사이 잠깐 있던 방의 줄도 있어요(씨앗 2568 — W7-⑥)
        || b.out.moves.some((m) => m.t === "split" && m.room === e.room && m.chars.includes(c));
      if (e.scope === "chars" && (!e.to.length || e.to.some((c) => !inRoom(c)))) bad("3-모양", `"고른 캐릭터에게만" 줄의 받는 사람이 비었거나 방에 없어요(${e.text})`);
      if (e.scope !== "chars" && e.to.length) bad("3-모양", `방 전체 · GM 줄에 받는 사람이 있어요(${e.text})`);
      if (e.scope !== "gm") leak("줄", { text: e.text, rich: e.rich, card: e.card, name: e.name });
      this.checkCard(e.card);
      const st = stOf(e.card);
      this.lines.set(e.id, { kind: e.kind, scope: e.scope, open: st !== null && OPEN.has(st), room: e.room });
      this.log.push({ id: e.id, kind: e.kind, scope: e.scope, to: [...e.to].sort(), text: e.text, st, room: e.room });
      if (st) this.seen.add(`${e.kind}:${st}`);
      if (e.kind === "mpc") this.seen.add("mpc:card");
      if (e.kind === "board") this.seen.add("board:card");
      if (e.kind === "base") this.seen.add("base:card");
    }
    // 편지(W7-③): 켠 세계에서만 · 받는 사람은 이 이야기에 든 캐릭터 · 도착은 지금이거나 그 뒤 · 물건은 목록에 있는 것이 하나 이상 · 글에 숨길 것 0
    for (const l of b.out.letters) {
      if (!b.sys.letter) bad("3-모양", "꺼진 편지 시스템에서 편지가 나갔어요");
      if (![...this.rooms.values()].some((r) => r.chars.includes(l.to))) bad("3-모양", `없는 캐릭터에게 편지가 갔어요(${l.to})`);
      if (l.arrive < this.now || !l.title || !l.from) bad("3-모양", `편지의 도착 · 제목 · 보낸 이가 이상해요(${l.arrive - this.now})`);
      if (l.item && (l.item.item !== this.p.item || !Number.isInteger(l.item.n) || l.item.n < 1)) bad("3-모양", `편지의 물건이 이상해요(${JSON.stringify(l.item)})`);
      leak("편지", { title: l.title, body: l.body, from: l.from });
      this.seen.add(l.body === "고마워요" ? "letter:quest" : l.arrive > this.now ? "letter:way" : "letter:now");
      if (l.item) this.seen.add("letter:item");
    }
    for (const f of b.out.fixes) {
      const l = this.lines.get(f.id);
      if (!l) return bad("3-모양", `없는 카드를 고쳤어요(${f.id})`);
      // 대련 신청 카드는 "대련 중"인 동안 닫혀 있다가 끝날 때 한 번 더 고쳐요(W8-③-나)
      if (!l.open && !(l.kind === "sparask" && this.log.find((x) => x.id === f.id)?.st === "on")) bad("3-모양", `이미 닫힌 카드를 또 고쳤어요(${l.kind} · ${f.text})`);
      leak("카드", { text: f.text, card: f.card });
      this.checkCard(f.card);
      const st = stOf(f.card);
      l.open = st !== null && OPEN.has(st);
      const row = this.log.find((x) => x.id === f.id)!;
      row.st = st;
      row.text = f.text;
      if (st) this.seen.add(`${l.kind}:${st}`);
    }
    this.path(b);
    this.board = b;
    this.check();
  }

  /**
   * [이동]이 바꾼 방(W5-①)을 따라가요 — 지켜야 하는 것: 옮겨진 캐릭터는 원래 방에 있던 사람 · 갈라지면 원래 방과 새 방에 **둘 다 있지 않음** ·
   * 흐름은 늘 누른 사람이 있는 방 · 더 열 수 있는 방 수는 0 아래로 안 내려감
   */
  private moves(b: Board): void {
    for (const m of b.out.moves) {
      if (m.t === "room") {
        const r = this.rooms.get(m.room);
        if (!r) return bad("3-모양", `없는 방을 옮겼어요(${m.room})`);
        r.place = m.place;
        continue;
      }
      const from = this.rooms.get(m.from);
      if (!from) return bad("3-모양", `없는 방에서 갈라졌어요(${m.from})`);
      if (this.rooms.has(m.room)) bad("3-모양", `이미 있는 방 번호로 갈라졌어요(${m.room})`);
      if (!m.chars.length || m.chars.some((c) => !from.chars.includes(c))) bad("3-모양", `그 방에 없던 캐릭터를 옮겼어요(${m.chars.join(",")})`);
      from.chars = from.chars.filter((c) => !m.chars.includes(c));
      this.rooms.set(m.room, { chars: [...m.chars], place: m.place });
      this.born.set(m.room, this.log.length);
      this.made.push(m.room);
      if (from.chars.some((c) => m.chars.includes(c))) bad("3-모양", "옮겨진 캐릭터가 원래 방과 새 방에 둘 다 있어요");
      this.seen.add("move:split");
    }
    if (b.out.moves.some((m) => m.t === "room")) this.seen.add("move:room");
    // 지역(W5-②): 방은 지역 줄에 앉지 않고 처음 장소로 가요
    const pl = this.p.places;
    for (const m of b.out.moves) {
      if (pl?.area && m.place === pl.area) bad("3-모양", "방이 지역 줄에 앉았어요(처음 장소로 가야 해요)");
      if (pl?.inner && m.place === pl.inner) this.seen.add("move:area");
    }
    if (b.roomsLeft < 0) bad("3-모양", `더 열 수 있는 방 수가 음수예요(${b.roomsLeft})`);
    const here = this.rooms.get(b.room);
    if (!here) return bad("3-모양", `판이 없는 방에 있어요(${b.room})`);
    if (JSON.stringify([...b.chars.map((c) => c.id)].sort()) !== JSON.stringify([...here.chars].sort())) bad("3-모양", `판의 캐릭터와 그 방의 캐릭터가 달라요(${b.chars.map((c) => c.id).join(",")} ≠ ${here.chars.join(",")})`);
    if (b.place !== here.place) bad("3-모양", `판의 장소와 그 방의 장소가 달라요(${b.place} ≠ ${here.place})`);
    if (b.run?.presser && b.run.wait?.t !== "battle" && b.run.wait?.t !== "hunt" && !b.chars.some((c) => c.id === b.run!.presser)) bad("2-잠금", "흐름이 누른 사람이 없는 방에 남았어요");
    // 시간대 · 행동 횟수(W5-③-가): 시간대 번호는 늘 시간대 수 안 · 쓴 행동 횟수는 0 이상의 정수이고 하루 끝(+ 효과)을 안 넘어요
    if (b.dayRules.tzOn && (b.tz < 0 || b.tz >= b.dayRules.tzN.length)) bad("3-모양", `시간대 번호가 시간대 수 밖이에요(${b.tz})`);
    if (b.out.tzs.size) this.seen.add("tz");
    // 정한 횟수가 효과로 깎여 0이 돼도 무제한이 되지 않아요(확인 고침 2027-01-02)
    for (const sh of b.sheets.values()) {
      const k0: Kit = { ...this.kitBase, now: this.now, roll: () => 1, id: () => "x" };
      const [cap, left] = [actMax(sh, k0, "explore"), actLeft(sh, k0, "explore")];
      if (((this.kitBase.rules.acts?.explore ?? 0) > 0) !== (cap !== null) || (cap === null) !== (left === null)) bad("3-모양", `행동 횟수의 무제한이 세계 설정과 달라요(${sh.id} · ${cap} · ${left})`);
      if (cap === 0) this.seen.add("act:zero");
    }
    for (const l of b.out.lines) if (l.scope === "chars" && /행동 횟수\(.+\) \d+ (잃음|회복)/.test(l.text)) this.seen.add(l.text.includes("잃음") ? "act:lost" : "act:back");
    for (const sh of b.sheets.values())
      for (const [k, n] of Object.entries(sh.acts?.used ?? {})) {
        if (!Number.isInteger(n) || (n ?? 0) < 0) bad("3-모양", `쓴 행동 횟수가 이상해요(${sh.id} · ${k} · ${n})`);
        if ((n ?? 0) > 0) this.seen.add("act");
        const base = this.kitBase.rules.acts?.[k] ?? 0;
        if (base && (n ?? 0) > base + 10) bad("3-모양", `행동 횟수를 하루 끝보다 많이 썼어요(${sh.id} · ${k} · ${n})`);
      }
  }

  /**
   * ⑤ 길이 맞나 — 돌린 블록의 발자국으로: 한 흐름에서 같은 블록을 두 번 안 돌아요 · [끝] 뒤에는 아무것도 안 돌아요 ·
   * 갈래 안의 블록은 그 부모를 돈 뒤에만 · 한 부모의 두 갈래를 한 흐름이 같이 돌지 않아요 · 제한시간의 "끝나면" 갈래는 그 제한시간이 끝난 흐름에서만.
   */
  private path(b: Board): void {
    // 저절로 나타난 추적자(W8-②-가)의 흐름은 진입에 없는 블록 하나짜리예요 — GM에게 간 굴림 줄의 수만큼만
    let came = b.out.lines.filter((l) => l.scope === "gm" && l.text.startsWith("추적자 굴림")).length;
    for (const t of b.out.trace) {
      const at = this.up.get(t.block);
      if (at === undefined && came > 0) {
        came--;
        this.seen.add("hunt:come");
        continue;
      }
      if (at === undefined) bad("5-길", `진입에 없는 블록을 돌렸어요(${t.block})`);
      let w = this.walks.get(t.run);
      if (!w) {
        // 흐름의 첫 블록 — 진입의 뿌리이거나, 어느 제한시간의 "끝나면" 갈래의 블록
        w = { seen: [], took: new Map(), root: at ? at.p : null, ended: false };
        if (at && !(this.kind.get(at.p) === "timer" && at.k === "after")) bad("5-길", `흐름이 갈래 안의 블록에서 시작했어요(${t.block})`);
        this.walks.set(t.run, w);
      }
      if (w.ended) bad("5-길", `[끝] 뒤에 블록이 돌았어요(${t.block})`);
      if (w.seen.includes(t.block)) bad("5-길", `한 흐름에서 같은 블록을 두 번 돌렸어요(${t.block})`);
      // 위로 올라가며: 부모를 이미 돌았나 · 그 부모에서 같은 갈래로만 들어갔나
      for (let cur = at; cur && cur.p !== w.root; cur = this.up.get(cur.p) ?? null) {
        if (this.kind.get(cur.p) === "timer") bad("5-길", `제한시간의 "끝나면" 갈래가 그 제한시간을 시작한 흐름에서 돌았어요(${t.block})`);
        if (!w.seen.includes(cur.p)) bad("5-길", `부모 블록을 안 돌고 갈래 안의 블록을 돌렸어요(${t.block} ← ${cur.p})`);
        const had = w.took.get(cur.p);
        if (had !== undefined && had !== cur.k) bad("5-길", `한 블록의 두 갈래를 같이 돌았어요(${cur.p}: ${had} · ${cur.k})`);
        w.took.set(cur.p, cur.k);
      }
      if (w.root === null ? false : !this.under(t.block, w.root)) bad("5-길", `"끝나면" 갈래 밖의 블록을 돌렸어요(${t.block})`);
      w.seen.push(t.block);
      if (this.kind.get(t.block) === "end") w.ended = true;
    }
  }
  private under(block: string, root: string): boolean {
    for (let cur = this.up.get(block) ?? null; cur; cur = this.up.get(cur.p) ?? null) if (cur.p === root) return true;
    return false;
  }

  /** 카드 하나의 겉 — 익명 투표에는 누가 무엇을 골랐는지가 없어야 · 숨긴 판정에는 결과 · 숫자가 없어야 */
  private checkCard(card: Card | undefined): void {
    if (!card) return;
    const c = card as unknown as Record<string, unknown>;
    // MPC 카드(W6-①)에는 겉만 — 호감도 · 가격 · 단계가 실리면 안 돼요(Y86 · Y90)
    if (c.t === "mpc" && Object.keys(c).some((k) => !["v", "t", "mpc", "name", "what", "tab", "by"].includes(k))) bad("3-비밀", `MPC 카드에 겉 말고 다른 칸이 실렸어요(${Object.keys(c).join(",")})`);
    // 퀘스트 카드(W6-②)에는 겉만 — 진행도 · 호감도 보상이 실리면 안 돼요(Y100)
    if (c.t === "quest" && (Object.keys(c).some((k) => !["v", "t", "st", "name", "who", "goals", "rew"].includes(k)) || JSON.stringify(c.rew).includes("호감도"))) bad("3-비밀", `퀘스트 카드에 겉 말고 다른 것이 실렸어요(${JSON.stringify(c)})`);
    // [얻기 · 탐색 표](W9-②-나)의 카드에는 나온 것만 — 비율 · 최소와 최대가 실리면 안 돼요(Y195)
    if (c.act === "gain" && c.head === "[얻기] 찾은 것" && c.st === "done") {
      if (/%|비율|~/.test(JSON.stringify(c.rows))) bad("3-비밀", `탐색 표 카드에 나온 것 말고 다른 것이 실렸어요(${JSON.stringify(c.rows)})`);
      this.seen.add((c.rows as { t: string }[]).some((r) => r.t !== "없음") ? "explore:got" : "explore:none");
    }
    // 뽑기 카드(W7-⑤)에는 겉만 — 천장까지 남은 수 · 가중치가 실리면 안 돼요(P5-pity) · 확률은 더해서 100
    if (c.t === "gacha") {
      const g = c as unknown as { rates: { p: number }[]; rows: { t: number }[]; n: number; st: string };
      if (/"(left|pity|w)"/.test(JSON.stringify(c))) bad("3-비밀", `뽑기 카드에 겉 말고 다른 것이 실렸어요(${JSON.stringify(c)})`);
      if (g.rates.length && Math.abs(g.rates.reduce((a, r) => a + r.p, 0) - 100) > 0.1) bad("3-모양", `확률이 더해서 100이 아니에요(${JSON.stringify(g.rates)})`);
      if (g.st === "done" && g.rows.reduce((a, r) => a + r.t, 0) !== g.n) bad("3-모양", `뽑은 수와 결과 수가 달라요(${g.n})`);
    }
    // 변이 전투 신청 카드(W8-②-나)
    if (c.t === "mutask" && (Object.keys(c).some((k) => !["v", "t", "run", "block", "st", "me", "mut", "ends", "party"].includes(k)) || (c.st === "wait") !== (c.ends !== null))) bad("3-모양", `변이 전투 신청 카드가 이상해요(${JSON.stringify(c)})`);
    // 대련 신청 카드(W8-③-나)
    if (c.t === "sparask") {
      if (Object.keys(c).some((k) => !["v", "t", "run", "block", "st", "me", "to", "real", "max", "memo", "bets", "ends", "win"].includes(k)) || (c.st === "wait") !== (c.ends !== null) || (c.st === "end") !== (c.win !== null)) bad("3-모양", `대련 신청 카드가 이상해요(${JSON.stringify(c)})`);
      if (c.st === "end") this.seen.add(c.win ? "spar:win" : "spar:draw");
    }
    if (c.t === "battle" && c.end) for (const f of c.foes as { ch?: string }[]) if (f.ch) this.seen.add(`mut:${String(c.end)}`);
    // 도주 판정 카드(W8-②-가)에는 겉만 — 확률 · 따라붙음 · 끌려갈 곳이 실리면 안 돼요(Y13)
    if (c.t === "hunt") {
      if (Object.keys(c).some((k) => !["v", "t", "run", "block", "st", "n", "pic", "how", "bad", "ends", "party", "res", "end"].includes(k))) bad("3-비밀", `도주 판정 카드에 겉 말고 다른 칸이 실렸어요(${Object.keys(c).join(",")})`);
      if ((c.st === "done") !== (c.end !== "")) bad("3-모양", `끝난 도주 판정의 결과가 이상해요(${String(c.st)} · ${String(c.end)})`);
      if (c.end) this.seen.add(`hunt:${String(c.end)}`);
    }
    // 라운드 카드(W8-①)에는 누가 무엇을 냈는지가 없어요 — "냈어요"뿐(P4)
    if (c.t === "battle") {
      const k = c as unknown as BattleCard;
      if (/"(acts?|ammo|weak|d|hitE|spE|meetE)":/.test(JSON.stringify(k)) || k.party.some((x) => Object.keys(x).some((y) => !["id", "n", "st", "bars", "ails", "pet", "mut", ...(k.spar ? ["dealt"] : [])].includes(y)))) bad("3-비밀", `라운드 카드에 겉 말고 다른 것이 실렸어요(${JSON.stringify(k)})`);
      if (k.st === "over" !== (k.spar ? k.spar.win !== null : k.end !== "") || (k.spar && (k.end || k.foes.length || k.party.some((x) => x.pet)))) bad("3-모양", `끝난 카드의 결과가 이상해요(${k.st} · ${k.end})`);
      if (k.end) this.seen.add(`battle:${k.end}`);
      if (k.spar) {
        this.seen.add(k.spar.real ? "spar:real" : "spar:virt");
        for (const [w, r] of [["yield", / — 항복$/], ["none", /^둘 다 미제출/], ["faint", /기절 \(체력 1\)/], ["fell", / — 쓰러짐$/], ["both", /둘 다 쓰러짐/], ["turns", /끝\] 준 피해/], ["take", /걸린 것 획득/], ["kept", /받을 것〉에 보관/], ["back", /각자에게 반환/], ["counter", /반격 — /], ["shot", /사격 — /], ["skill", / — 스킬 "[^"]*"(?! 무효화)/], ["skillItem", / — 스킬 "붕대 감기"(?! 무효화)/], ["dead", / — 사망$/], ["mut", /^\[변이\]/]] as const)
          if ([...k.prev, ...k.res].some((l) => r.test(l.t))) this.seen.add(`spar:${w}`);
        return;
      }
      for (const [w, r] of [["shot", /사격 —/], ["strike", /타격 —/], ["best", /최대 피해/], ["miss", /빗나감/], ["crit", /크리티컬!/], ["dead", /^[^거좀사].* — 사망$/], ["fled", /→ 도주 성공/], ["wake", /의식 회복/], ["heal", /\[회복\]/], ["late", /시간 내 미제출/], ["meet", / 조우 — /], ["skill", / — 스킬 "[^"]*"(?! 무효화)/], ["skillItem", / — 스킬 "붕대 감기"(?! 무효화)/], ["noskill", / 무효화\.?$/], ["pet", /의 펫\) → /], ["petHit", / → .*의 펫\) — 피해/], ["counter", /반격 — /], ["cover", /대신해서 방어/], ["dodge", /회피 성공|→ (거인|좀비).* — 빗나감$/], ["revive", /부활 \(체력/], ["foeAil", /거인 출혈|좀비 출혈/], ["foeStun", /^(거인|좀비).* — 행동 불가$/], ["coop", / — 협동 스킬 "[^"]*" · /], ["coopNo", / — 협동 스킬 "[^"]*" 불발/], ["coop3", /^\S+ · \S+ · \S+.* — 협동 스킬 "둥글게 모여" · /]] as const)
        if ([...k.prev, ...k.res].some((l) => r.test(l.t))) this.seen.add(`battle:${w}`);
      if (k.res.some((l) => / 획득$/.test(l.t))) this.seen.add("battle:drop");
    }
    if (c.t === "vote" && c.open === false && (c.picks as unknown[]).length) bad("3-비밀", "익명 투표 카드에 누가 무엇을 골랐는지가 실렸어요");
    if ("hidden" in c && c.hidden === true) {
      const rolls = c.rolls as { dice: unknown; total: unknown; res: unknown }[];
      if (c.res !== null || c.dc !== null || rolls.some((r) => r.dice !== null || r.total !== null || r.res !== null)) bad("3-비밀", "숨긴 판정 카드에 결과 · 숫자가 실렸어요");
    }
  }

  /** 요청이 끝난 뒤 판의 모양(늘) */
  private check(): void {
    const b = this.board;
    // 추적자 자리(W8-②-가): 쉬는 굴림은 0 ~ 끝 · 따라붙은 것은 아는 추적자이고 남은 수는 정한 수 안
    const h = b.hunt;
    const tk = h.chase && trackerOf(this.kitBase as Kit, h.chase.id);
    if (h.rest < 0 || h.rest > 1 || (h.chase && (!tk?.chase.on || h.chase.n < 1 || h.chase.n > tk.chase.n))) bad("3-모양", `추적자 자리가 이상해요(${JSON.stringify(h)})`);
    if (h.chase) this.seen.add("hunt:chase");
    if (h.rest) this.seen.add("hunt:rest");
    // 호감도는 늘 0 ~ 999(W6-①) · 끈 MPC · 없는 MPC의 호감도는 생기지 않아요(Y91)
    for (const s of b.sheets.values())
      for (const [m, n] of Object.entries(s.favor ?? {})) {
        if (!Number.isInteger(n) || n < FAVOR.min || n > FAVOR.max) bad("3-모양", `호감도가 범위 밖이에요(${s.id} · ${m} · ${n})`);
        if (m !== this.p.mpc?.on) bad("3-모양", `호감도를 안 쓰는 MPC의 호감도가 생겼어요(${m})`);
        this.seen.add("favor");
      }
    // 배운 레시피(W7-①): 목록에 있고 배워야 아는 것만 · 겹치지 않아요
    for (const s of b.sheets.values()) {
      const know = s.know ?? [];
      if (know.some((id) => this.kitBase.recipe?.(id)?.know !== "learn") || new Set(know).size !== know.length) bad("3-모양", `배운 레시피가 이상해요(${s.id} · ${know.join(",")})`);
      if (know.length) this.seen.add("know");
    }
    // 상태이상(W8-①-나): 켠 세계의 아는 것만 · 겹은 1 ~ 끝 · 남은 턴은 하나 이상 · 사망한 사람에게는 없어요 · 셀 때만 더하는 줄은 안 적혀요 / 몸 상태는 한 벌과 판이 같아요
    for (const s of b.sheets.values()) {
      for (const a of s.ails ?? []) {
        const d = this.kitBase.ails?.get(a.ail);
        if (!d || !this.kitBase.ails?.on) bad("3-모양", `모르는 상태이상이 걸렸어요(${s.id} · ${a.ail})`);
        if (!Number.isInteger(a.n) || a.n < 1 || a.n > (d!.stack === "up" ? d!.stackN : 1) || (a.left !== null && (!Number.isInteger(a.left) || a.left < 1))) bad("3-모양", `상태이상이 이상해요(${s.id} · ${JSON.stringify(a)})`);
        this.seen.add(a.n > 1 ? "ail:stack" : "ail");
      }
      if (new Set((s.ails ?? []).map((a) => a.ail)).size !== (s.ails ?? []).length) bad("3-모양", `같은 상태이상이 두 줄이에요(${s.id})`);
      if (!s.alive && s.ails?.length) bad("3-모양", `사망한 사람에게 상태이상이 남았어요(${s.id})`);
      if (s.fx.some((f) => f.id.startsWith("ail:"))) bad("3-모양", `셀 때만 더하는 상태이상 줄이 적혔어요(${s.id})`);
      const c = b.chars.find((x) => x.id === s.id);
      if (c && c.alive !== s.alive) bad("3-모양", `판의 몸 상태와 한 벌이 달라요(${s.id} · ${c.alive} ≠ ${s.alive})`);
    }
    // 변이 · 광기 · 도달 문구(W8-②-나): 변이는 그 끝이 "변이"인 상태만 · 증상은 아는 것만 하나씩 · 사망한 사람에게는 없어요 · 문구는 한 번씩 · 요청이 끝나면 다 본 뒤예요(마지막으로 본 막대 = 지금 막대)
    for (const s of b.sheets.values()) {
      const M = this.kitBase.mind;
      const bars = this.kitBase.rules.bars;
      if (!s.alive && (s.mut || s.mads?.length)) bad("3-모양", `사망한 사람에게 변이 · 증상이 남았어요(${s.id})`);
      if (s.mut) {
        if (!bars[s.mut.bar].on || bars[s.mut.bar].end !== "mut" || !(s.mut.until > s.mut.from)) bad("3-모양", `변이가 이상해요(${s.id} · ${JSON.stringify(s.mut)})`);
        this.seen.add("mut");
      }
      for (const m of s.mads ?? []) {
        if (!M?.on || !M.get(m.mad) || (m.left !== null && (!Number.isInteger(m.left) || m.left < 1))) bad("3-모양", `증상이 이상해요(${s.id} · ${JSON.stringify(m)})`);
        this.seen.add(m.left !== null ? "mad:turn" : m.until !== null ? "mad:hour" : "mad:cure");
      }
      if (new Set((s.mads ?? []).map((m) => m.mad)).size !== (s.mads ?? []).length || new Set(s.met ?? []).size !== (s.met ?? []).length) bad("3-모양", `같은 증상 · 문구가 두 줄이에요(${s.id})`);
      if (s.met?.length) this.seen.add("reach");
      if (s.fx.some((f) => /^(mut|mad|rch):/.test(f.id))) bad("3-모양", `셀 때만 더하는 변이 · 광기 줄이 적혔어요(${s.id})`);
      if (s.alive && s.chk && b.chars.some((c) => c.id === s.id) && BARS.some((k) => bars[k].on && s.chk![k] !== s.bars[k])) bad("3-모양", `막대가 바뀌었는데 아직 안 봤어요(${s.id} · ${JSON.stringify(s.chk)} → ${JSON.stringify(s.bars)})`);
    }
    // 생존 게이지 · 펫(W7-④): 값은 0 ~ 100 · 펫의 체력은 0 ~ 최대 · 함께하는 펫이 있는데 또 얻은 것은 〈받을 것〉에 · 끈 세계에서는 안 생겨요
    for (const s of b.sheets.values()) {
      const L = this.kitBase.live;
      const gs = Object.entries(s.gauges ?? {});
      if (!L && (gs.length || s.pet || s.claims.some((c) => c.pet))) bad("3-모양", `끈 세계에 게이지 · 펫이 생겼어요(${s.id})`);
      for (const [id, g] of gs) if (!L?.gauges.some((x) => x.id === id) || !Number.isInteger(g.v) || g.v < 0 || g.v > 100) bad("3-모양", `게이지가 이상해요(${s.id} · ${id} · ${g.v})`);
      const def = s.pet && L?.pet(s.pet.pet);
      if (s.pet && (!def || !Number.isInteger(s.pet.hp) || s.pet.hp < 0 || s.pet.hp > def.hp || s.pet.grow < 0)) bad("3-모양", `펫이 이상해요(${s.id} · ${JSON.stringify(s.pet)})`);
      if (s.fx.some((f) => /^(pet|gz):/.test(f.id))) bad("3-모양", `셀 때만 더하는 효과가 걸린 효과로 적혔어요(${s.id})`);
      if (s.pet) this.seen.add(s.pet.hp > 0 ? "pet" : "pet:gone");
      if (s.claims.some((c) => c.pet)) this.seen.add("pet:kept");
    }
    // 유대 · 뽑기 천장(W7-⑤): 유대는 두 사람의 값이 같고 0 ~ 끝 · 자기 자신과는 없어요 · 천장은 끝보다 작아요 · 끈 세계에서는 안 생겨요
    for (const s of b.sheets.values()) {
      const K = this.kitBase.bond;
      for (const [o, n] of Object.entries(s.bonds ?? {})) {
        if (!K?.on && n) bad("3-모양", `끈 세계에 유대가 생겼어요(${s.id} · ${o} · ${n})`);
        if (o === s.id || !Number.isInteger(n) || n < 0 || n > (K?.set.max ?? 0)) bad("3-모양", `유대가 이상해요(${s.id} · ${o} · ${n})`);
        const back = b.sheets.get(o);
        if (back && (back.bonds?.[s.id] ?? 0) !== n) bad("3-모양", `두 사람의 유대가 달라요(${s.id} · ${o} · ${n} ≠ ${back.bonds?.[s.id]})`);
        if (n) this.seen.add(n >= 40 ? "bond:coop" : "bond");
      }
      for (const [t, n] of Object.entries(s.pity ?? {})) {
        const g = this.kitBase.gacha?.(t);
        if (!b.sys.gacha || !g?.ceil || !Number.isInteger(n) || n < 0 || n >= g.ceilN) bad("3-모양", `뽑기 천장이 이상해요(${s.id} · ${t} · ${n})`);
        if (n) this.seen.add("pity");
      }
    }
    // 퀘스트(W6-②): 아는 퀘스트만 · 한 번짜리는 한 번만 · 진행도는 그 퀘스트의 완수 조건만 · 끝낸 뒤에는 비어 있어요
    for (const s of b.sheets.values())
      for (const [id, r] of Object.entries(s.quests ?? {})) {
        const q = this.kitBase.quest?.(id);
        if (!q) return bad("3-모양", `목록에 없는 퀘스트 획득(${s.id} · ${id})`);
        if (q.rep === "once" && r.n > 1) bad("3-모양", `한 번짜리 퀘스트를 여러 번 끝냈어요(${s.id} · ${id} · ${r.n})`);
        if (r.prog.some((k) => !q.goals.some((g) => `${g.k}:${g.x}` === k)) || new Set(r.prog).size !== r.prog.length || (r.st !== "got" && r.prog.length)) bad("3-모양", `진행도가 이상해요(${s.id} · ${id} · ${r.st} · ${r.prog.join(",")})`);
        // 같이 하는 표시는 진행 중일 때만(D11-W6-2 11장)
        if (r.st !== "got" && r.team) bad("3-모양", `끝난 퀘스트에 같이 하는 표시가 남았어요(${s.id} · ${id})`);
        if (r.team) this.seen.add("q:team");
        this.seen.add(`q:${r.st}`);
        if (r.prog.length) this.seen.add("q:prog");
      }
    const run = b.run;
    if (run) {
      const w = run.wait;
      if (!w) return bad("1-멈춰 남음", `기다리는 것도 없는데 흐름이 남았어요("${run.name}" · 자리 ${JSON.stringify(run.pos)})`);
      const at = hereOf(run);
      if (!at || at.id !== w.block) bad("3-모양", `흐름의 자리가 기다리는 블록을 안 가리켜요(${w.t} · ${w.block} · 자리 ${JSON.stringify(run.pos)})`);
      if (!blockOf(run, w.block)) bad("3-모양", `기다리는 블록이 사본에 없어요(${w.block})`);
      const l = this.lines.get(w.card);
      if (!l || l.kind !== WAIT_KIND[w.t]) bad("3-모양", `기다리는 카드가 없거나 종류가 달라요(${w.t} → ${l?.kind ?? "없음"})`);
      else if (!l.open) bad("3-모양", `기다리는 중인데 카드는 닫혀 있어요(${w.t})`);
      const want = w.t === "battle" ? [...w.who.filter((c) => !w.out[c]), ...(w.mut && !w.mut.out ? [w.mut.id] : [])] : w.t === "mutask" ? [w.me, ...w.need.filter((c) => w.got[c])] : w.t === "sparask" ? [w.me] : w.t === "hunt" ? w.need.filter((c) => !w.got.some((g) => g.id === c)) : run.presser ? [run.presser] : [];
      if (w.t === "battle") this.battle(w);
      if (w.t === "sparask") {
        const [me, to] = [w.me, w.to].map((id) => b.chars.find((c) => c.id === id));
        // 이 요청에서 사망 · 변이한 사람은 다음 볼 때 계산이 빼요
        if (!me || !to || me.owner === to.owner) bad("3-모양", "방에 없는 · 같은 주인의 대련 신청이 남았어요");
      }
      if (w.t === "mutask") {
        if (w.need.every((c) => c in w.got)) bad("1-멈춰 남음", "다 대답했는데 신청이 안 끝났어요");
        if (!b.sheets.get(w.me)?.mut) bad("3-모양", "변이하지 않은 캐릭터의 신청이 남았어요");
        if (w.need.includes(w.me)) bad("3-모양", "자기에게 신청했어요");
      }
      if (w.t === "hunt") {
        const left = w.need.filter((c) => !w.got.some((g) => g.id === c));
        if (!left.length) bad("1-멈춰 남음", "다 굴렸는데 도주 판정이 안 끝났어요");
        // 이 요청에서 사망한 사람(게이지 · 턴 효과)은 다음 볼 때 계산이 빼요 — 그 전 요청에서 사망한 사람이 남아 있으면 안 돼요
        if (left.some((c) => !b.out.died.includes(c) && !b.chars.some((x) => x.id === c && x.alive))) bad("5-나간 사람", "방에 없는 · 사망한 사람의 도주 판정을 기다려요");
        if (w.ends === null) bad("2-잠금", "도주 판정에 끝나는 때가 없어요");
      }
      if (JSON.stringify(run.bound) !== JSON.stringify(want)) bad("2-잠금", `묶인 캐릭터가 누른 캐릭터와 달라요(${JSON.stringify(run.bound)} ≠ ${JSON.stringify(want)})`);
      this.seen.add(`wait:${w.t}${w.t === "roll" ? `:${w.mode}` : w.t === "choice" ? `:${w.who}` : w.t === "vote" && w.gm ? ":gm" : ""}`);
    }
    const t = b.timer;
    if (t) {
      if (!Number.isFinite(t.ends) || t.secs <= 0) bad("2-잠금", `제한시간의 끝나는 때가 이상해요(${t.ends})`);
      const l = this.lines.get(t.card);
      if (!l || l.kind !== "timer" || !l.open) bad("3-모양", "도는 제한시간의 시작 카드가 없거나 닫혀 있어요");
      this.seen.add("timer:on");
    }
    // 흐름도 제한시간도 없으면 열린 카드가 하나도 없어야 해요("기다려요"로 남은 카드 = 영영 못 누르는 카드)
    const awayCards = new Set([...this.away.values()].map((x) => x.card));
    for (const x of this.away.values()) if (!Number.isFinite(x.ends)) bad("2-잠금", `떠난 방의 제한시간이 끝나지 않아요(${x.ends})`);
    const open = [...this.lines.entries()].filter(([id, l]) => l.open && !awayCards.has(id)).map(([, l]) => l);
    const max = (run?.wait ? 1 : 0) + (t ? 1 : 0);
    if (open.length > max) bad("3-모양", `주인 없는 열린 카드가 있어요(${open.map((l) => l.kind).join(" · ")} — 흐름 ${run ? "있음" : "없음"} · 제한시간 ${t ? "있음" : "없음"})`);
    // 사망(W8-①) — 체력 0이면 사망이고, 판의 두 자리(사람 · 한 벌)가 같아요
    for (const c of b.chars) {
      const s = b.sheets.get(c.id);
      if (s && c.alive !== s.alive) bad("3-모양", `${c.id}의 사망이 두 자리에서 달라요`);
      if (s?.alive && s.bars.hp <= 0) bad("3-모양", `${c.id}의 체력이 0인데 살아 있어요`);
    }
    for (const [id, s] of b.sheets) {
      if (s.money < 0 || s.money > BAG.moneyMax || !Number.isInteger(s.money)) bad("3-모양", `${id}의 화폐가 이상해요(${s.money})`);
      for (const [k, v] of Object.entries(s.bars)) if (v < BAR.min || v > BAR.max) bad("3-모양", `${id}의 ${k}가 범위를 넘었어요(${v})`);
      if (s.bag.some((x) => x.n < 1 || !Number.isInteger(x.n))) bad("3-모양", `${id}의 가방에 0개짜리 줄이 있어요`);
    }
    for (const [k, n] of b.counts) if (n < 0) bad("3-모양", `횟수가 음수예요(${k})`);
    if (b.day < 1 || b.day > FLOW.time.dayMax) bad("3-모양", `일차가 범위를 넘었어요(${b.day})`);
  }

  /** 전투(W8-①): 적의 체력은 0 ~ 최대 · 살아 있는 적과 싸우는 사람이 있고 · 낸 행동은 싸우는 사람 것뿐 · 다 냈으면 이미 결과가 나 있어야 · 멈춘 동안만 남은 시간이 있어요 */
  private battle(w: Extract<Wait, { t: "battle" }>): void {
    const live = fighting(this.board.run);
    if (w.spar) {
      const S = w.spar;
      if (w.who.length !== 2 || w.foes.length || Object.keys(w.out).length || live.length !== 2) bad("3-모양", `대련의 사람이 이상해요(${JSON.stringify([w.who, w.out])})`);
      if (w.left === null && w.who.every((c) => w.acts[c])) bad("1-멈춰 남음", "다 냈는데 라운드가 안 풀렸어요");
      if ((w.ends === null) !== (w.left !== null)) bad("2-잠금", `대련의 시간이 이상해요(${w.ends} · ${w.left})`);
      if (S.ask.max && w.round > S.ask.max) bad("1-멈춰 남음", `턴 수를 넘었어요(${w.round} / ${S.ask.max})`);
      for (const v of Object.values(S.v ?? {})) if (!Number.isInteger(v.hp) || v.hp < 1 || v.hp > 100 || v.ails.some((a) => a.n < 1 || (a.left !== null && a.left < 1)) || v.fx.some((f) => f.ends === "turn" && (f.left ?? 0) < 1)) bad("3-모양", `가상 체력의 사본이 이상해요(${JSON.stringify(v)})`);
      if (Object.values(S.dealt).some((n) => !Number.isInteger(n) || n < 0)) bad("3-모양", `준 피해가 이상해요(${JSON.stringify(S.dealt)})`);
      if (w.round > 1) this.seen.add("spar:next");
      if (w.left !== null) this.seen.add("spar:paused");
      return;
    }
    if (!live.length || !w.foes.some((f) => f.hp > 0)) bad("1-멈춰 남음", "싸울 사람이나 적이 없는데 전투가 안 끝났어요");
    if (w.foes.some((f) => !Number.isInteger(f.hp) || f.hp < 0 || f.hp > f.d.hp)) bad("3-모양", `적의 체력이 이상해요(${JSON.stringify(w.foes.map((f) => f.hp))})`);
    if (Object.keys(w.acts).some((c) => !live.includes(c))) bad("3-모양", "싸우지 않는 사람의 행동이 남았어요");
    if (w.left === null && live.every((c) => w.acts[c])) bad("1-멈춰 남음", "다 냈는데 라운드가 안 풀렸어요");
    if ((w.ends === null) !== (w.left !== null)) bad("2-잠금", `전투의 시간이 이상해요(${w.ends} · ${w.left})`);
    for (const f of w.foes) for (const a of f.ails ?? []) if (a.n < 1 || (a.left !== null && a.left < 1)) bad("3-모양", `적의 상태이상이 이상해요(${JSON.stringify(a)})`);
    if (w.who.some((c) => w.out[c] === "dead" && this.board.sheets.get(c)?.alive && this.board.chars.some((x) => x.id === c))) bad("3-모양", "살아 있는 사람이 전투에서는 사망으로 남았어요");
    this.seen.add(w.left === null ? "battle:round" : "battle:paused");
    if (w.round > 1) this.seen.add("battle:next");
    // 변이 전투(W8-②-나) — 적 줄은 그 캐릭터 하나 · 체력은 그 한 벌의 거울
    if (w.mut) {
      const f = w.foes[0]!;
      if (w.foes.length !== 1 || f.ch !== w.mut.id || w.who.includes(w.mut.id) || f.hp !== this.board.sheets.get(w.mut.id)?.bars.hp) bad("3-모양", `변이 전투의 적 줄이 이상해요(${JSON.stringify([f.ch, f.hp, w.who])})`);
      this.seen.add("mut:battle");
    }
  }

  /** 다 끝난 뒤 — 흐름 · 제한시간 · 열린 카드가 하나도 없어야 해요(②) */
  final(): void {
    const b = this.board;
    if (b.run) bad("1-끝나지 않음", `흐름이 남았어요(${b.run.wait?.t ?? "기다림 없음"})`);
    if (b.timer) bad("2-잠금", "제한시간이 남았어요(그 방 캐릭터가 다른 방에서 계속 묶여요)");
    // 흐름이 떠난 방의 제한시간 카드는 그 방에서 시간이 되면 끝나요(판 밖 — 끝나는 때가 있는지만 봐요)
    const awayCards = new Set([...this.away.values()].map((x) => x.card));
    if ([...this.lines.entries()].some(([id, l]) => l.open && !awayCards.has(id))) bad("3-모양", "끝났는데 열린 카드가 남았어요");
  }

  /* ── 방의 사람이 바뀌는 일(진짜 서버의 방 문이 하는 것을 흉내) ── */

  /** 사망(몸 상태가 바뀜) */
  kill(id: string): void {
    const c = this.board.chars.find((x) => x.id === id);
    const s = this.board.sheets.get(id);
    if (c) c.alive = false;
    if (s) this.board.sheets.set(id, { ...s, alive: false, ails: [], mut: null, mads: [] });
  }
  /**
   * 부활 버튼(lib/world/server/doors/revive.ts — 8단계 뒤 검토에서 더함) — 부활을 켠 세계에서 · 이 방이 전투 중이 아닐 때 · 사망한 캐릭터만.
   * 볼 때 계산 없이 그 자리에서 살아나요(기다리던 것은 다음 요청의 볼 때 계산이 지금 있는 사람으로 다시 세요). 살아났으면 true
   */
  reviveBtn(id: string): boolean {
    const b = this.board;
    const s = b.sheets.get(id);
    if (!s || !b.chars.some((c) => c.id === id) || b.run?.wait?.t === "battle") return false;
    const got = revive(s, this.kitBase);
    if (!got) return false;
    // 부활한 사람의 게이지는 그때부터 다시 세요(진짜 판은 다음에 실을 때 처음 값으로 생겨요 — 요청의 끝과 같게)
    const live = this.kitBase.live && { ...this.kitBase.live, flow: this.now, petFx: new Map() };
    b.sheets.set(id, live ? liveFresh(got, { ...this.kitBase, live, now: this.now, roll: () => 1, id: () => "x" }) : got);
    wakeOne(b, id);
    this.seen.add(b.run ? "revive:wait" : "revive:idle");
    return true;
  }
  /** 방에서 빠짐 — 누른 캐릭터가 빠지면 그 방의 진행은 결과 없이 끝나요(lib/world/server/board.ts voidRuns) */
  leave(id: string): void {
    const b = this.board;
    b.chars = b.chars.filter((c) => c.id !== id);
    const r = this.rooms.get(b.room);
    if (r) r.chars = r.chars.filter((c) => c !== id);
    b.sheets.delete(id);
    // 전투는 사람이 빠져도 남은 사람으로 이어져요(voidRuns가 건너뛰고 다시 세기가 해요 — W8-①)
    if (b.run && b.run.wait?.t !== "battle" && b.run.wait?.t !== "hunt" && (b.run.presser === id || b.run.bound.includes(id))) {
      const l = b.run.wait ? this.lines.get(b.run.wait.card) : undefined;
      if (l) l.open = false;
      b.run = null;
    }
  }
  /** 나간 사람을 아직 기다리나(고침 2026-12-24) — 행동할 사람이 하나라도 남았으면 기다리는 명단 · 표 · 모인 사람에 없어야 하고, 남은 사람이 다 냈으면 이미 끝났어야 해요 */
  gone(id: string): void {
    const w = this.board.run?.wait;
    const live = actors(this.board).map((c) => c.id);
    if (!w || !live.length) return;
    const inIt = w.t === "roll" ? [...w.need.filter((c) => !w.got.some((g) => g.id === c)), ...w.joined] : (w.t === "vote" && !w.gm) || w.t === "choice" ? Object.keys(w.votes) : [];
    if (inIt.includes(id)) bad("5-나간 사람", `방에서 나간 사람을 아직 기다려요(${w.t})`);
    if (w.t === "roll" && w.mode === "each" && w.need.every((c) => w.got.some((g) => g.id === c))) bad("5-나간 사람", "남은 사람이 다 굴렸는데 안 끝났어요");
  }
  join(c: SimChar): void {
    if (this.board.chars.some((x) => x.id === c.id)) return;
    this.board.chars.push({ id: c.id, name: c.name, owner: `u-${c.id}`, alive: c.alive, busy: null });
    const r = this.rooms.get(this.board.room);
    if (r && !r.chars.includes(c.id)) r.chars.push(c.id);
    this.board.sheets.set(c.id, sheetOf(c, this.p));
  }
  busy(id: string, on: boolean): void {
    const c = this.board.chars.find((x) => x.id === id);
    // 이 방의 흐름에 묶인 캐릭터도 다른 방의 제한시간에는 묶일 수 있어요(그 방에 같이 든 캐릭터 — D6b 8-3)
    if (c) c.busy = on ? "r-other" : null;
  }
}

/** 흐름의 자리가 가리키는 블록(없으면 null) — run.ts의 here와 같은 걸음 */
function hereOf(run: Run): Block | null {
  let list: Block[] = run.snap;
  for (const s of run.pos.slice(0, -1)) {
    const br = list[s.i]?.br.find((x) => x.k === s.k);
    if (!br) return null;
    list = br.ch;
  }
  return list[run.pos[run.pos.length - 1]!.i] ?? null;
}

/* ── 운전(무작위로 누르고 답하는 쪽) ── */

export type Step =
  | { t: "req"; req: Req; /** 먼저 흘려보낼 시간(밀리초) */ adv?: number; /** 일부러 틀리게 보낸 요청 */ hostile?: true }
  | { t: "kill" | "leave" | "busy" | "free" | "revive"; char: string }
  | { t: "join"; char: SimChar }
  | { t: "deadend"; what: string };
export type DriveOpt = {
  /** 방의 사람을 바꾸는 일(사망 · 빠짐 · 들어옴 · 다른 방에 묶임)을 섞나 — 진짜 DB와 견줄 때는 꺼요 */
  mutate?: boolean;
  presses?: number;
  /** 대련 신청을 안 섞어요(false) — 시험 플레이에는 대련을 신청하는 자리가 없어서, 대련을 켠 세계도 끝까지 견주려고(9단계 뒤 검토 · D11-review-9 4장) */
  spar?: boolean;
  /** 시간을 넘길 때 끝나는 때보다 이만큼 더(밀리초 · 처음 값 1) — 진짜 DB와 견줄 때는 두 시계의 작은 차가 답을 가르지 않게 넉넉히 */
  slack?: number;
};
export type DriveState = { left: number; joined: number; /** 막다른 기다림인지 보려고 볼 때 계산을 한 번 불러 봤나 */ probed?: boolean; /** 변이 전투를 신청한 수 */ fought?: number; /** 대련을 신청한 수 */ sparred?: number };

const ansOf = (run: Run, block: string): string[] => {
  const b = blockOf(run, block);
  return b?.t === "puzzle" ? b.v.ans : [];
};
/** 지금 기다리는 블록에 사람(과 GM)이 할 수 있는 바른 답 전부 */
export function validSteps(sim: Sim, r: Rng, slack = 1): Step[] {
  const b = sim.board;
  const run = b.run;
  const w = run?.wait;
  if (!run || !w) return [];
  const act = actors(b).map((c) => c.id);
  const req = (char: string | null, a: Act, adv?: number): Step => ({ t: "req", req: { t: "answer", block: w.block, char, act: a }, ...(adv ? { adv } : {}) });
  switch (w.t) {
    case "choice": {
      const n = () => r.pick(w.open);
      if (w.who === "presser") return [req(run.presser, { t: "pick", n: n() })];
      return act.map((c) => req(c, { t: "pick", n: n() }));
    }
    case "roll": {
      if (w.mode === "each") return w.need.filter((c) => act.includes(c) && !w.got.some((g) => g.id === c)).map((c) => req(c, { t: "roll" }));
      if (w.mode === "coop") return act.filter((c) => !w.joined.includes(c)).map((c) => req(c, { t: "join" }));
      return act.length ? [...act, null].map((c) => req(c, { t: "choose", char: r.pick(act) })) : [];
    }
    case "pick": {
      const to = alive(b).filter((c) => b.sheets.get(c.id)?.alive).map((c) => c.id);
      return to.length ? [...act, null].map((c) => req(c, { t: "choose", char: r.pick(to) })) : [];
    }
    case "send": {
      // 떼어 보낼 사람(한 명 이상 — 방에 든 살아 있는 사람 가운데) · 방에 든 누구든(GM도) 정해요
      const to = alive(b).map((c) => c.id);
      const some = () => { const k = to.filter(() => r.int(0, 1) === 1); return k.length ? k : [r.pick(to)]; };
      return to.length ? [...act, null].map((c) => req(c, { t: "send", chars: some() })) : [];
    }
    case "vote": {
      if (w.gm) return [req(null, { t: "tie", n: r.pick(w.tied) })];
      const blk = blockOf(run, w.block);
      const abst = blk?.t === "vote" && blk.v.abst;
      return act.map((c) => req(c, { t: "vote", n: abst && r.chance(0.2) ? -1 : r.int(0, w.names.length - 1) }));
    }
    case "battle": {
      if (w.left !== null) return [req(null, { t: "pause", on: false })];
      if (w.spar) {
        // 대련(W8-③-나) — 행동 줄이 주는 것 안에서 · 가끔은 항복
        const out = w.who.filter((c) => !w.acts[c] || r.chance(0.1)).map((c): Step => {
          const m = battleMine(b, sim.fightKit(), [c])!.mine[0]!;
          const foe = r.chance(0.5) ? w.who.find((x) => x !== c)! : null;
          const pool: BattleAct[] = [{ t: "hit", foe }, { t: "hit", foe }, { t: "hit", foe }];
          if (m.gun) pool.push(...[1, 2].map((): BattleAct => ({ t: "gun", foe, ammo: m.gun!.ammo[0]?.id ?? null })));
          for (const h of m.heals) if (r.chance(0.4)) pool.push({ t: "heal", k: h.k, to: c, lv: 0 });
          for (const k of m.skills) if (!k.why && !k.back && !k.mut) pool.push({ t: "skill", id: k.id, to: k.aims ? [c] : [], foes: k.foes ? [w.who.find((x) => x !== c)!] : [] });
          for (const i of m.items ?? []) if (!i.back && !i.mut) pool.push({ t: "item", row: i.row, ...((i.aims ?? 1) > 1 ? { to: null, tos: [c] } : { to: i.aim ? c : null }) });
          if (r.chance(0.12)) pool.push({ t: "yield" }, { t: "yield" });
          return req(c, { t: "battle", round: w.round, a: r.pick(pool) });
        });
        return r.chance(0.03) ? [req(null, { t: "pause", on: true })] : out;
      }
      const kit = sim.fightKit();
      const foes0 = w.foes.filter((f) => f.hp > 0).map((f) => f.id);
      const live = fighting(run);
      const fighters0 = live.filter((c) => c !== w.mut?.id);
      const muts = b.chars.filter((x) => x.owner !== null && b.sheets.get(x.id)?.mut).map((x) => x.id);
      const out = live.filter((c) => !w.acts[c] || r.chance(0.1)).map((c): Step => {
        const s = b.sheets.get(c)!;
        // 변이한 캐릭터(W8-②-나)는 상대편 캐릭터들이 적이고 고르는 사람은 자기뿐
        const side = w.mut?.id === c;
        const foes = side ? sideOf(b, kit, w).foes.map((f) => f.id) : foes0;
        const mates = side ? [c] : fighters0;
        const foe = r.chance(0.6) && foes.length ? r.pick(foes) : null;
        const gun = gunOf(s, kit);
        const am = gun ? ammoOf(s, gun, kit) : [];
        const band = s.bag.find((x) => x.item === sim.p.item && x.slot === null);
        const pool: BattleAct[] = [{ t: "hit", foe }, { t: "hit", foe }];
        if (gun) pool.push(...[1, 2, 3].map((): BattleAct => ({ t: "gun", foe, ammo: am[0]?.it.id ?? null })));
        if (band && kit.fight!.set.item) pool.push({ t: "item", row: band.id, to: null });
        if (kit.fight!.healOn && r.chance(0.5)) { const to = r.pick(mates); if (!kit.fight!.heal.hp.who.startsWith("pair") || !kit.pair?.on || isPair(kit, c, to)) pool.push({ t: "heal", k: "hp", to, lv: r.int(0, 2) }); }
        // 스킬 · 부활약 · 폭탄(W8-①-나) — 지금 쓸 수 있는 것만 · 가끔은 덜 골라요
        const downs = b.chars.filter((x) => x.owner !== null && !x.alive && b.sheets.has(x.id)).map((x) => x.id);
        const mine = battleMine(b, kit, [c])?.mine[0];
        for (const k of mine?.skills ?? []) {
          if (k.why || (k.back && (side || !downs.length))) continue;
          const to = k.aims ? [r.pick(k.back ? downs : mates)] : [];
          const from = r.int(0, foes.length - 1);
          const at = [...foes.slice(from), ...foes.slice(0, from)].slice(0, k.foes > 1 ? r.int(1, k.foes) : k.foes && r.chance(0.6) ? 1 : 0);
          pool.push({ t: "skill", id: k.id, to, foes: at });
        }
        // 협동 스킬(W8-③-가) — 누가 먼저 냈으면 대개 같이 · 아니면 같이 쓸 사람을 골라서
        const call = mine?.calls[0];
        if (call && r.chance(0.85) && !mine?.coops.find((k) => k.id === call.id)?.why) return req(c, { t: "battle", round: w.round, a: { t: "coop", id: call.id, with: call.with, to: [], foes: [] } });
        for (const k of mine?.coops ?? []) {
          if (k.why) continue;
          const team = k.ppl === "2" ? [r.pick(k.near)] : k.near;
          if (linked([c, ...team], k.links)) for (let i = 0; i < 3; i++) pool.push({ t: "coop", id: k.id, with: team, to: [], foes: [] });
        }
        for (const i of mine?.items ?? []) {
          const row = s.bag.find((x) => x.id === i.row);
          if (row?.item === sim.p.body?.shot && downs.length && i.aim && !side) pool.push({ t: "item", row: i.row, to: r.pick(downs) }, { t: "item", row: i.row, to: r.pick(downs) });
          if (sim.p.mind && (row?.item === sim.p.mind.cure || row?.item === sim.p.mind.delay) && muts.length) pool.push({ t: "item", row: i.row, to: r.pick(muts) });
          if (row?.item === sim.p.body?.bomb) pool.push({ t: "item", row: i.row, to: null });
        }
        if (r.chance(0.3)) pool.push({ t: "flee" });
        return req(c, { t: "battle", round: w.round, a: r.pick(pool) });
      });
      return r.chance(0.04) ? [req(null, { t: "pause", on: true })] : out;
    }
    case "sparask":
      return [req(w.to, { t: "yes", on: r.chance(0.85), ...(r.chance(0.6) ? { dare: betFor(sim, r, w.to) } : {}) }), ...(r.chance(0.1) ? [req(w.me, { t: "drop" })] : [])];
    case "mutask": {
      const left = w.need.filter((c) => !(c in w.got));
      return [...left.map((c) => req(c, { t: "yes", on: !b.chars.find((x) => x.id === c)?.busy && r.chance(0.75) })), ...(r.chance(0.08) ? [req(w.me, { t: "drop" })] : [])];
    }
    case "hunt":
      return w.need.filter((c) => !w.got.some((g) => g.id === c)).map((c) => req(c, { t: "roll" }));
    case "puzzle": {
      const ans = ansOf(run, w.block);
      return act.map((c) => {
        const last = w.last[c];
        const gap = last === undefined ? 0 : Math.max(0, FLOW.puzzle.gapMs - (sim.now - last));
        return req(c, { t: "guess", a: r.chance(0.35) && ans.length ? `  ${r.pick(ans).toLowerCase()} ` : `틀린 답 ${r.int(1, 99)}` }, gap ? gap + slack : undefined);
      });
    }
  }
}
/** 걸 것 하나 — 가방의 아무 줄(가끔은 걸 수 없는 것)과 돈 */
function betFor(sim: Sim, r: Rng, char: string): SparWant {
  const s = sim.board.sheets.get(char);
  const row = s?.bag.length && r.chance(0.6) ? r.pick(s.bag) : null;
  return { i: row ? { row: row.id, c: r.int(1, Math.max(1, row.n)) } : null, coin: r.chance(0.6) ? 5 * r.int(0, Math.floor((s?.money ?? 0) / 5)) : 0 };
}
/** 일부러 틀리게 보내는 요청(막히거나 아무 일도 없어야 해요) */
function hostile(sim: Sim, r: Rng, spar = true): Step {
  const b = sim.board;
  const w = b.run?.wait;
  const anyone = r.pick([...b.chars.map((c) => c.id), "c-none", null]);
  const acts: Act[] = [{ t: "yes", on: r.chance(0.5) }, { t: "drop" }, { t: "pick", n: 15 }, { t: "roll" }, { t: "choose", char: "c-none" }, { t: "join" }, { t: "vote", n: 63 }, { t: "vote", n: -1 }, { t: "tie", n: 0 }, { t: "guess", a: "" }, { t: "guess", a: "x".repeat(80) }, { t: "pause", on: r.chance(0.5) }, { t: "battle", round: 99, a: { t: "flee" } }, { t: "battle", round: w?.t === "battle" ? w.round : 1, a: { t: "gun", foe: null, ammo: "it-none" } }, { t: "battle", round: 1, a: { t: "item", row: "none", to: null } }];
  const who = b.chars.map((c) => c.id);
  const req: Req = r.pick<Req>([
    ...(spar && sim.world.spar && who.length > 1 ? ([{ t: "spar", me: who[0]!, to: r.pick([...who.slice(1), "c-none"]), x: { real: true, max: 1, memo: "", bet: { i: { row: "none", c: 1 }, coin: 5 } } }] as Req[]) : []),
    { t: "answer", block: w && r.chance(0.7) ? w.block : "b-none", char: anyone, act: r.pick(acts) },
    { t: "press", char: anyone, day: r.pick([null, 1, b.day + 5]) },
    { t: "stop" },
    { t: "tick" },
    { t: "mut", me: anyone ?? "c-none", to: [r.pick([...b.chars.map((c) => c.id), "c-none"])], gm: r.chance(0.5) },
  ]);
  return { t: "req", req, hostile: true };
}
const deadline = (b: Board): number | null => {
  const w = b.run?.wait;
  if (w?.t === "choice") return w.ends;
  if (w?.t === "vote") return w.gm ? null : w.ends;
  if (w?.t === "battle" || w?.t === "hunt" || w?.t === "mutask" || w?.t === "sparask") return w.ends;
  return null;
};
/** 무엇을 기다리다 막혔나(사람만으로는 못 끝내는 자리) */
const stuckName = (w: Wait, by: string | null): string => `${w.t}${w.t === "roll" ? `:${w.mode}` : w.t === "choice" ? `:${w.who}` : ""}${by ? "" : NO_PRESSER}`;
/** 누른 캐릭터가 없는 흐름 — GM이 시스템으로 눌렀거나, 제한시간의 "끝나면" 갈래인데 시작한 캐릭터가 이미 방에 없어요 */
export const NO_PRESSER = " · 누른 캐릭터 없는 흐름";

/** 다음 걸음 — null이면 다 끝났어요 */
export function nextStep(sim: Sim, r: Rng, st: DriveState, o: DriveOpt = {}): Step | null {
  const b = sim.board;
  const run = b.run;
  const slack = o.slack ?? 1;
  const tick = (to: number): Step => ({ t: "req", req: { t: "tick" }, adv: Math.max(0, to - sim.now) + slack });
  const pressNow = (): Step => {
    st.left--;
    const live = b.chars.filter((c) => c.alive);
    const char = r.chance(0.12) || !live.length ? null : r.pick(live).id;
    return { t: "req", req: { t: "press", char, day: r.chance(0.1) ? null : r.chance(0.08) ? Math.max(1, b.day - 1) : b.day } };
  };
  // 변이한 캐릭터가 있으면(W8-②-나) — 유예를 끝까지 흘려보내거나 · 이 방의 사람에게 전투를 신청하거나 · GM이 바로 시작해요
  if (!run && (st.fought ?? 0) < 2) {
    const mu = b.chars.find((c) => c.alive && !c.busy && b.sheets.get(c.id)?.mut);
    const to = mu ? actors(b).filter((c) => c.id !== mu.id && b.sheets.get(c.id)?.alive).map((c) => c.id) : [];
    if (mu && r.chance(0.15)) return st.fought = 2, tick(b.sheets.get(mu.id)!.mut!.until);
    if (mu && to.length && r.chance(0.7)) {
      st.fought = (st.fought ?? 0) + 1;
      const some = to.filter(() => r.chance(0.7));
      return { t: "req", req: { t: "mut", me: mu.id, to: some.length ? some : [r.pick(to)], gm: r.chance(0.3) } };
    }
  }
  // 대련을 켠 세계(W8-③-나) — 이 방의 두 사람이 두 번까지
  if (o.spar !== false && !run && !b.timer && sim.world.spar && (st.sparred ?? 0) < 2 && r.chance(0.5)) {
    const me = actors(b).filter((c) => !b.sheets.get(c.id)?.mut).map((c) => c.id);
    const from = me.length ? r.pick(me) : null;
    const to = from ? sparFoes(b, from) : [];
    if (from && to.length) {
      st.sparred = (st.sparred ?? 0) + 1;
      return { t: "req", req: { t: "spar", me: from, to: r.pick(to), x: { real: r.chance(0.5), max: r.pick([0, 1, 2, 3]), memo: "", bet: r.chance(0.7) ? betFor(sim, r, from) : { i: null, coin: 0 } } } };
    }
  }
  if (!run && !b.timer) return st.left > 0 ? pressNow() : null;
  if (r.chance(0.06)) return hostile(sim, r, o.spar !== false);
  if (o.mutate && r.chance(0.04)) {
    const c = b.chars.length ? r.pick(b.chars) : null;
    const k = r.int(0, 4);
    if (k === 0 && c) return { t: "kill", char: c.id };
    if (k === 1 && c) return { t: "leave", char: c.id };
    if (k === 2 && c) return { t: c.busy ? "free" : "busy", char: c.id };
    // 부활 버튼(8단계 뒤 검토) — 사망한 사람이 있고 이 방이 전투 중이 아니면(버튼은 전투 중에 막혀요)
    const down = sim.world.revive && b.run?.wait?.t !== "battle" ? b.chars.find((x) => !x.alive && b.sheets.has(x.id)) : undefined;
    if (k >= 3 && down) return { t: "revive", char: down.id };
    if (st.joined < 3) return { t: "join", char: { id: `j${++st.joined}`, name: `새 캐릭터${st.joined}`, alive: true, busy: false, money: 10, items: 0, hp: 100 } };
  }
  if (run?.wait) {
    const p = r.int(0, 99);
    if (p < 2) return { t: "req", req: { t: "end" } };
    const dl = deadline(b);
    if (dl !== null && p < 22) return tick(dl);
    if (b.timer && p < 30) return tick(b.timer.ends);
    const ok = validSteps(sim, r, slack);
    if (ok.length) {
      st.probed = false;
      return r.pick(ok);
    }
    if (dl !== null) return tick(dl);
    if (b.timer) return tick(b.timer.ends);
    // 다른 방에 묶인 캐릭터를 기다리는 것일 수 있어요(그 방의 일이 끝나면 풀려요) — 풀어 주고 다시 봐요
    const held = b.chars.find((c) => c.alive && c.busy);
    if (held) return { t: "free", char: held.id };
    // 볼 때 계산이 정리해 줄 수도 있어요(누른 사람이 빠짐 · 남은 사람이 다 낸 셈) — 한 번 불러 보고도 그대로면 막다른 기다림
    if (!st.probed) {
      st.probed = true;
      return tick(sim.now);
    }
    st.probed = false;
    return { t: "deadend", what: stuckName(run.wait, run.presser) };
  }
  // 제한시간만 도는 방 — 다시 누르거나(그 사이의 흐름) · GM이 멈추거나 · 끝날 때까지 기다려요
  const t = b.timer!;
  const p = r.int(0, 99);
  if (st.left > 0 && p < 35) return pressNow();
  if (p < 40) return { t: "req", req: { t: "stop" } };
  // 가끔은 끝나기 전에 한 번 들여다봐요(아직 안 끝났어야 해요) — 끝이 가까우면 그냥 끝까지
  return p < 55 && t.ends - sim.now > slack * 4 ? { t: "req", req: { t: "tick" }, adv: Math.floor((t.ends - sim.now) / 2) } : tick(t.ends);
}

export type RunOut = { steps: number; sim: Sim };
export const STEP_MAX = 400;
/**
 * 씨앗 하나를 끝까지 — 막다른 기다림은 적어 두고 GM의 [강제로 끝내기]로 넘어가요. STEP_MAX 걸음 안에 안 끝나면 ①이 깨진 거예요.
 * blocks = 줄인 흐름을 돌릴 때(같은 씨앗 · 같은 방)
 */
export function runSeed(seed: number, data: unknown, o: DriveOpt = {}, each?: (sim: Sim, step: Step, res: Res | null) => void): RunOut {
  const sim = new Sim(makeWorld(seed), data);
  const r = rngOf(seed * 7919 + 13);
  const st: DriveState = { left: o.presses ?? r.int(1, 3), joined: 0 };
  let steps = 0;
  for (;;) {
    const s = nextStep(sim, r, st, o);
    if (!s) break;
    if (++steps > STEP_MAX) bad("1-끝나지 않음", `${STEP_MAX}걸음 안에 안 끝났어요(${sim.board.run?.wait?.t ?? (sim.board.timer ? "제한시간" : "?")})`);
    const res = applyStep(sim, s, rngOf(seed * 31 + steps));
    each?.(sim, s, res);
  }
  sim.final();
  return { steps, sim };
}
/** 걸음 하나를 메모리 판에(요청이 아니면 null) */
export function applyStep(sim: Sim, s: Step, dice: Rng): Res | null {
  const roll = (n: number, m: number) => Array.from({ length: n }, () => dice.int(1, Math.max(1, m))).reduce((x, y) => x + y, 0);
  const crowd = () => void sim.request({ t: "crowd" }, roll);
  if (s.t === "req") {
    if (s.adv) sim.now += s.adv;
    return sim.request(s.req, roll);
  }
  if (s.t === "kill") sim.kill(s.char);
  else if (s.t === "leave") {
    sim.leave(s.char);
    crowd();
    sim.gone(s.char);
  }
  else if (s.t === "revive") sim.reviveBtn(s.char);
  else if (s.t === "busy" || s.t === "free") sim.busy(s.char, s.t === "busy");
  else if (s.t === "join") {
    sim.join(s.char);
    crowd();
  }
  else if (s.t === "deadend") {
    sim.deadEnds.push(s.what);
    sim.request({ t: "end" }, () => 1);
  }
  return null;
}

/** 떨어진 흐름을 가장 짧게 줄여요 — 같은 씨앗 · 같은 갈래의 깨짐이 그대로 나오는 동안 블록을 하나씩 빼요 */
export function shrink(seed: number, blocks: RawBlock[], data: Record<string, unknown>, o: DriveOpt, code: string, smaller: (b: readonly RawBlock[]) => RawBlock[][]): RawBlock[] {
  const fails = (bs: RawBlock[]): boolean => {
    try {
      runSeed(seed, { ...data, blocks: bs }, o);
      return false;
    } catch (e) {
      return e instanceof Broken && e.code === code;
    }
  };
  let cur = blocks;
  for (let round = 0; round < 200; round++) {
    const next = smaller(cur).find(fails);
    if (!next) break;
    cur = next;
  }
  return cur;
}
