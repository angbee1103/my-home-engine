import { describe, expect, it } from "vitest";
import { readAil } from "@/lib/world/ailments";
import { COMBAT_SET_0, HEAL_SET_0, type CombatSet } from "@/lib/world/battleSet";
import { readBattle, readBattleAct, turnsIn, type BattleAct, type BattleCard } from "@/lib/world/battleCard";
import { bondSetOf } from "@/lib/world/bonds";
import { ailUse } from "@/lib/world/engine/ail";
import { battleMine } from "@/lib/world/engine/battle";
import { fxWorldOf } from "@/lib/world/engine/fxWorld";
import { answer, boardBase, newOut, regroup, runFace, settle, voidRun, type Act, type BChar, type Board, type RunRes } from "@/lib/world/engine/run";
import { askSpar, betsOf, sparFoes, sparKey } from "@/lib/world/engine/sparAsk";
import type { AilUse, FxRow, ItemDef, Kit, Sheet } from "@/lib/world/engine/types";
import { checkField } from "@/lib/world/input";
import { LISTS_0, methodOf, readItem } from "@/lib/world/items";
import { readPet } from "@/lib/world/pets";
import { ROLL_0, readSys } from "@/lib/world/rollRules";
import { RULES_0, readRules } from "@/lib/world/rules";
import { readSkill, type SkillDef } from "@/lib/world/skills";
import { SPAR_SET_0, checkSparSet, coinMax, readSparAsk, readWant, sparSetOf, type SparAskIn, type SparSet } from "@/lib/world/spars";
import { readSparCard, type SparAskCard } from "@/lib/world/sparCard";
import { betText } from "@/lib/world/textSpar";
import { fieldsOf, say as say_ } from "@/features/world/set/fields";
import type { WorldDetail } from "@/lib/world/types";

/** 대련의 셈(W8-③-나 · D11-W8-3 1-3 · 2장 ④ ⑤ · 3장) — DB 없이 숫자 그대로. 문 · 권한 · 잠금 표 · 동시성은 tests/db/world-spar.test.ts */
const NOW = Date.UTC(2026, 11, 28, 3);
const MIN = 60_000;
const MUTANT = { on: true, n: "오염도", start: 0, end: "mut", mut: "그림자", grace: 24, mutE: [] };
const RULES = { ...RULES_0, bag: 3, stats: [{ id: "s1", n: "힘", d: "" }, { id: "s2", n: "민첩", d: "" }, { id: "s4", n: "정신", d: "" }], traits: [], bars: readRules({ bars: { hp: { on: true, n: "체력", start: 100 }, pol: MUTANT, men: { on: true, n: "정신력", start: 100 } } }).bars };
const num = (v: number) => [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }];
const fx = (k: string, v: number | null, o: object = {}) => ({ k, pick: "", tg: "me", parts: v === null ? [] : num(v), min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const SEEN = fxWorldOf(RULES, { ails: (id) => ["bleed", "daze"].includes(id), crit: "x2" });
const ail = (id: string, n: string, d: object): AilUse => ailUse(readAil(id, n, d), SEEN);
const AILS = new Map([
  ail("bleed", "출혈", { mark: "혈", dur: "turn", durN: 2, stack: "up", stackN: 3, tick: "turn", eff: [fx("hp", -5)] }),
  ail("daze", "기절", { mark: "절", dur: "turn", durN: 1, stack: "no", tick: "turn", eff: [fx("stun", null, { pick: "all", dur: "always" })] }),
].map((a) => [a.id, a]));
const item = (id: string, n: string, d: Record<string, unknown>): ItemDef => readItem(id, n, { cat: "c1", stack: 10, when: "any", ...d }, { ...LISTS_0, cats: [...LISTS_0.cats, { id: "cgun", n: "총", m: "gun", a: "" }, { id: "cammo", n: "탄환", m: "ammo", a: "" }] }, SEEN, RULES.eq);
const ITEMS = new Map([
  item("band", "붕대", { eff: [fx("hp", 10)] }), item("ring", "반지", { stack: 1 }), item("seal", "봉인된 상자", { give: false }), item("coat", "외투", { cat: "c2", stack: 1, left: 9, unit: "turn", slot: "e1" }),
  item("ammo", "권총 탄환", { cat: "cammo", ammo: { dmg: { n: 0, m: 0, add: 30 } } }), item("pistol", "권총", { cat: "cgun", stack: 1, gun: { am: ["ammo"], hit: { n: 0, m: 0, add: 9 } } }),
].map((i) => [i.id, i]));
const PET = readPet("crow", "까마귀", { hp: 30, role: "atk", atk: num(40), hunger: { when: "none", every: 1, amt: 1 }, feeds: [], stages: [{ n: "아기", a: 0 }], withN: 5 });
const SK = (id: string, eff: object[], o: object = {}): SkillDef => readSkill(id, id, { eff, cnt: "inf", cost: "none", ...o }, "a");
type O = { set?: Partial<CombatSet>; spar?: Partial<SparSet>; roll?: Kit["roll"]; skills?: SkillDef[]; now?: number; rules?: object };
let seq = 0;
function kitOf(o: O = {}): Kit {
  const now = o.now ?? NOW;
  return {
    rules: { ...RULES, ...o.rules }, item: (id: string) => ITEMS.get(id), method: (c: string) => methodOf(LISTS_0, c), now, roll: o.roll ?? ((k, m) => Math.min(3 * k, m)), id: () => `id-${++seq}`, battle: false, today: "r:2026-12-28", actAt: "r:2026-12-28",
    catA: () => "", fight: { set: { ...COMBAT_SET_0, atk: "s1", def: "s2", crHow: "pct", crPct: 0, ...o.set }, heal: HEAL_SET_0, healOn: true, roll: ROLL_0 },
    ails: { on: true, get: (id: string) => AILS.get(id), curer: () => false }, skills: (c: string) => (c === "a" ? (o.skills ?? []) : []), spar: { ...SPAR_SET_0, ...o.spar }, questOn: false,
    live: { gauges: [], petOn: true, pet: (id: string) => (id === "crow" ? PET : undefined), flow: now, dayN: 0, from: 0, mates: new Map(), far: [], petFx: new Map() },
    bond: { on: true, set: bondSetOf({}), stages: [], coops: [] },
  } as unknown as Kit;
}
/** 기본: 힘 7 + 주사위 3 = 공격 10 · 민첩 4 + 3 = 방어 7 → 피해 3 */
const sheet = (id: string, o: Partial<Sheet> = {}): Sheet => ({ id, name: { a: "가온", b: "이슬", c: "다솜" }[id] ?? id, alive: true, stats: { s1: 7, s2: 4, s4: 2 }, traits: {}, bars: { hp: 100, pol: 0, men: 100 }, money: 50, bag: [], fx: [], held: {}, claims: [], ...o });
const row = (it: string, n = 1, o: object = {}): Sheet["bag"][number] => ({ id: `b-${it}`, item: it, grade: null, n, left: null, until: null, slot: null, at: 0, ord: 1, ...o });
const buff = (o: Partial<FxRow>): FxRow => ({ id: "f1", k: "atk", pick: "", amt: 5, unit: "n", cond: "none", condP: null, condV: null, ctx: "item", from: "약", ref: null, ends: "turn", left: 1, until: null, ord: 1, ...o });
function boardOf(sheets: Sheet[], o: Partial<Board> = {}): Board {
  const chars: BChar[] = sheets.map((s) => ({ id: s.id, name: s.name, owner: `m-${s.id}`, alive: s.alive, busy: null }));
  return { ...boardBase(), room: "r", sysName: "", chars, sheets: new Map(sheets.map((s) => [s.id, s])), flags: { scope: new Map(), names: new Map(), on: new Set() }, coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map(), run: null, roll: ROLL_0, sys: { ...readSys(null), battle: true, spar: true, craft: true }, out: newOut(), ...o };
}
const ASK = (o: Partial<SparAskIn> = {}): SparAskIn => ({ real: false, max: 3, memo: "", bet: { i: null, coin: 0 }, ...o });
const W = (b: Board) => b.run!.wait as Extract<NonNullable<NonNullable<Board["run"]>["wait"]>, { t: "battle" }>;
const say = (r: RunRes) => (r.ok ? "ok" : r.why);
const yes = (b: Board, k: Kit, who = "b", dare?: Extract<Act, { t: "yes" }>["dare"]): string => say(answer(b, k, b.run!.wait!.block, who, false, { t: "yes", on: true, ...(dare ? { dare } : {}) }));
const act = (b: Board, k: Kit, who: string, a: BattleAct): string => say(answer(b, k, b.run?.wait?.block ?? "-", who, false, { t: "battle", round: W(b)?.round ?? 0, a }));
const HIT: BattleAct = { t: "hit", foe: null };
/** 시작한 대련 */
function start(sheets: Sheet[], k: Kit, ask: Partial<SparAskIn> = {}, dare?: Extract<Act, { t: "yes" }>["dare"]): Board {
  const b = boardOf(sheets);
  expect(askSpar(b, k, "a", "b", ASK(ask))).toEqual({ ok: true });
  expect(yes(b, k, "b", dare)).toBe("ok");
  b.out = newOut();
  return b;
}
/** 지금 전투 카드의 겉(새 줄 → 고친 것의 차례로) — 끝났으면 끝난 카드 */
function last(b: Board): BattleCard {
  const now = new Map([...b.out.lines, ...b.out.fixes].flatMap((x) => ((x.card as { t?: string } | undefined)?.t === "battle" ? [[x.id, x.card as BattleCard] as const] : [])));
  return b.run ? now.get(W(b).card)! : [...now.values()].filter((c) => c.st === "over" || c.st === "void").pop()!;
}
const texts = (b: Board) => { const c = last(b); return (c.st === "wait" ? c.prev : c.res).map((l) => l.t); };
const askCard = (b: Board) => b.out.fixes.map((f) => f.card).filter((c): c is SparAskCard => (c as { t?: string })?.t === "sparask").pop();
const hp = (b: Board, id: string) => b.sheets.get(id)!.bars.hp;
const two = (o: Partial<Sheet> = {}, p: Partial<Sheet> = {}) => [sheet("a", o), sheet("b", p)];

describe("설정 · 모양", () => {
  it("세계 규칙: 없거나 틀리면 처음 값 · 모르는 칸 · 범위 밖이면 저장 거절", () => {
    expect([sparSetOf(null), sparSetOf({ spar: { day: 99 } }), sparSetOf({ spar: { ...SPAR_SET_0, day: 3 } })]).toEqual([SPAR_SET_0, SPAR_SET_0, { ...SPAR_SET_0, day: 3 }]);
    const ok = (o: object) => checkSparSet({ ...SPAR_SET_0, ...o }) !== null;
    expect([ok({}), ok({ act: "craft", actN: 2 }), ok({ act: "sleep" }), ok({ down: "x" }), ok({ day: -1 }), ok({ day: 1.5 }), ok({ bond: 21 }), ok({ more: 1 }), ok({ real: 1 })]).toEqual([true, true, false, false, false, false, false, false, false]);
    expect(checkField("sparSet", { ...SPAR_SET_0, bond: 2 })).toEqual({ value: { ...SPAR_SET_0, bond: 2 } });
    expect(fieldsOf({ design: {} } as WorldDetail).sparSet).toEqual(SPAR_SET_0);
    expect(say_("sparSet", { ...SPAR_SET_0, real: false, day: 2, bond: 3 })).toBe("가상 체력만 · 걸기 됨 · 하루 2번 · 유대 +3");
  });
  it("보낸 신청 · 거는 것 — 돈은 5씩 · 개수는 1부터 · 턴은 0 ~ 10 · 글은 80자", () => {
    expect([readWant(undefined), readWant({ coin: 15 }), readWant({ i: { row: "r1", c: 2 }, coin: 0 })]).toEqual([{ i: null, coin: 0 }, { i: null, coin: 15 }, { i: { row: "r1", c: 2 }, coin: 0 }]);
    for (const bad of [{ coin: 7 }, { coin: -5 }, { coin: "5" }, { i: { row: "r1", c: 0 } }, { i: { row: "../x", c: 1 } }, { i: "r1" }]) expect(readWant(bad)).toBeNull();
    expect(readSparAsk({ real: false, max: 0, memo: "  한 판\n더 ", bet: null })).toEqual({ real: false, max: 0, memo: "한 판 더", bet: { i: null, coin: 0 } });
    for (const bad of [{}, { real: false, max: 11 }, { real: false, max: 1.5 }, { real: 1, max: 3 }, { real: false, max: 3, memo: "가".repeat(81) }, { real: false, max: 3, bet: { coin: 1 } }]) expect(readSparAsk(bad)).toBeNull();
    expect([coinMax(0), coinMax(4), coinMax(23)]).toEqual([0, 0, 20]);
    expect([betText({ i: { row: "r", n: "붕대", c: 2 }, coin: 10 }, "코인"), betText({ i: null, coin: 0 }, "코인")]).toEqual(["붕대 ×2 · 10코인", "없음"]);
  });
  it("카드는 이상한 값이 와도 읽어요 · 옛 전투 카드에는 대련 칸이 없음", () => {
    expect(readSparCard({})).toMatchObject({ t: "sparask", st: "void", bets: { me: "", to: null }, win: null });
    expect("spar" in readBattle({})).toBe(false);
    expect(readBattle({ spar: { real: 1, max: -3, bets: [null, { n: 3, t: "x" }], win: 5 } }).spar).toEqual({ real: false, max: 0, bets: [{ n: "", t: "x" }], win: null });
    expect([readBattleAct({ t: "yield" }), readBattleAct({ t: "flee", x: 1 })]).toEqual([{ t: "yield" }, { t: "flee" }]);
  });
});

describe("신청 · 대답", () => {
  it("못 하는 때 — 끈 세계 · 진행 중인 방 · 제한시간 · 묶인 캐릭터 · 변이 · 내 캐릭터끼리 · 다른 방 사람 · 사망", () => {
    const k = kitOf();
    const why = (mk: () => Board, x: Partial<SparAskIn> = {}, kit = k) => { const got = askSpar(mk(), kit, "a", "b", ASK(x)); return got.ok ? "ok" : got.why; };
    const base = (o: Partial<Board> = {}, s = two()) => () => boardOf(s, o);
    const sys = readSys(null);
    expect(why(base({ sys: { ...sys, battle: true, spar: false } }))).toBe("spar_off");
    expect(why(base({ sys: { ...sys, battle: false, spar: true } }))).toBe("spar_off");
    expect(why(base({ timer: {} as Board["timer"] }))).toBe("room_busy");
    expect(why(() => { const b = boardOf(two()); askSpar(b, k, "b", "a", ASK()); return b; })).toBe("room_busy");
    expect(why(() => { const b = boardOf(two()); b.chars[0]!.busy = "r2"; return b; })).toBe("char_busy");
    expect(why(() => { const b = boardOf(two()); b.chars[1]!.busy = "r2"; return b; })).toBe("spar_who");
    expect(why(() => { const b = boardOf(two()); b.chars[1]!.owner = "m-a"; return b; })).toBe("spar_who");
    const mut = { mut: { bar: "pol" as const, from: NOW, until: NOW + 9e7 } };
    expect([why(base({}, two(mut))), why(base({}, two({}, mut)))]).toEqual(["spar_mut", "spar_who"]);
    expect([why(base({}, two({ alive: false }))), why(base({}, two({}, { alive: false }))), why(base({}, [sheet("b")]))]).toEqual(["char_dead", "spar_who", "not_in_room"]);
    expect(why(base(), { real: true }, kitOf({ spar: { real: false } }))).toBe("spar_real");
    expect([why(base(), { bet: { i: null, coin: 5 } }, kitOf({ spar: { dare: false } })), why(base(), {}, kitOf({ spar: { dare: false } }))]).toEqual(["spar_dare", "ok"]);
    const b = boardOf([sheet("a"), sheet("b"), sheet("c", mut)]);
    expect([sparFoes(b, "a"), sparFoes(b, "b")]).toEqual([["b"], ["a"]]);
  });
  it("걸 수 없는 것(Y9-spar) — 주고받기를 끈 것 · 장착 중 · 이미 잠긴 것 · 가진 것보다 많이 · 없는 돈 · 상대 가방에 자리 없음", () => {
    const k = kitOf();
    const bag = [row("seal"), row("coat", 1, { slot: "e1" }), row("band", 3)];
    const why = (row_: string, c = 1, o: Partial<Sheet> = {}, p: Partial<Sheet> = {}) => { const got = askSpar(boardOf(two({ bag, ...o }, p)), k, "a", "b", ASK({ bet: { i: { row: row_, c }, coin: 0 } })); return got.ok ? "ok" : got.why; };
    expect([why("b-seal"), why("b-coat"), why("b-band", 4), why("b-band", 3), why("b-band", 2, { held: { "b-band": 2 } }), why("없는줄")]).toEqual(["item_nogive", "item_gone", "item_gone", "ok", "item_held", "item_gone"]);
    const full = { bag: [row("ring", 1, { id: "x1" }), row("ring", 1, { id: "x2" }), row("ring", 1, { id: "x3" })] };
    expect(why("b-band", 1, {}, full)).toBe("to_full");
    expect((askSpar(boardOf(two()), k, "a", "b", ASK({ bet: { i: null, coin: 55 } })) as { why: string }).why).toBe("no_money");
  });
  it("신청하면 건 것이 잠기고 신청한 사람만 묶임 · 거절 · 취소 · 시간 끝 · 이탈이면 그대로 풀림", () => {
    const k = kitOf();
    const mk = () => { const b = boardOf(two({ bag: [row("band", 3)] })); expect(askSpar(b, k, "a", "b", ASK({ bet: { i: { row: "b-band", c: 2 }, coin: 20 } }))).toEqual({ ok: true }); return b; };
    const b = mk();
    const a = b.sheets.get("a")!;
    expect([a.held, a.money, a.dareC, b.run!.bound, betsOf(b.run)]).toEqual([{ "b-band": 2 }, 30, 20, ["a"], [{ char: "a", bet: { i: { row: "b-band", n: "붕대", c: 2 }, coin: 20 } }]]);
    expect(b.out.lines[0]).toMatchObject({ kind: "sparask", scope: "room", text: "[대련 신청] 가온 → 이슬", card: { st: "wait", bets: { me: "붕대 ×2 · 20코인", to: null }, max: 3 } });
    expect([b.out.notes, runFace(b)?.wait]).toEqual([[{ kind: "w_battle", to: "room", chars: ["b"] }], "sparask"]);
    const free = (x: Board) => { const s = x.sheets.get("a")!; return [s.held, s.money, s.dareC, x.run, askCard(x)!.st]; };
    const say2_ = (x: Board, who: string | null, act_: Act, gm = false) => say(answer(x, k, x.run!.wait!.block, who, gm, act_));
    // 두 사람이 아닌 사람 · 신청한 사람의 수락 · 상대의 취소 · GM(Y182)
    expect([say2_(b, "a", { t: "yes", on: true }), say2_(b, "b", { t: "drop" }), say2_(b, null, { t: "yes", on: true }, true), say2_(b, "b", { t: "roll" })]).toEqual(["not_yours", "not_yours", "not_yours", "bad_pick"]);
    expect([say2_(b, "b", { t: "yes", on: false }), free(b)]).toEqual(["ok", [{}, 50, 0, null, "no"]]);
    const c = mk();
    expect([say2_(c, "a", { t: "drop" }), free(c)]).toEqual(["ok", [{}, 50, 0, null, "cancel"]]);
    const d = mk();
    expect([settle(d, kitOf({ now: NOW + 9 * MIN })), settle(d, kitOf({ now: NOW + 10 * MIN })), free(d)]).toEqual([false, true, [{}, 50, 0, null, "no"]]);
    const e = mk();
    e.chars = e.chars.filter((x) => x.id !== "b");
    expect([regroup(e, k), free(e)]).toEqual([true, [{}, 50, 0, null, "void"]]);
  });
  it("수락: 상대도 걸 수 있고 · 이긴 쪽이 받을 자리를 다시 봄 · 시작 줄 · 둘 다 묶임", () => {
    const k = kitOf();
    const full = [row("ring", 1, { id: "x1" }), row("ring", 1, { id: "x2" })];
    const b = boardOf(two({ bag: [row("band", 1), ...full] }, { bag: [row("ammo", 5)] }));
    askSpar(b, k, "a", "b", ASK({ bet: { i: { row: "b-band", c: 1 }, coin: 0 } }));
    // 가온의 가방은 가득 차서 이슬의 탄환을 받을 수 없음(이슬에게는 "상대의 가방")
    expect([yes(b, k, "b", { i: { row: "b-ammo", c: 1 }, coin: 0 }), yes(b, k, "b", { i: null, coin: 60 }), yes(b, k, "b", { i: { row: "없음", c: 1 }, coin: 0 })]).toEqual(["to_full", "no_money", "item_gone"]);
    expect(yes(b, k, "b", { i: null, coin: 10 })).toBe("ok");
    expect([b.sheets.get("b")!.money, b.sheets.get("b")!.dareC, b.run!.bound, W(b).round]).toEqual([40, 10, ["a", "b"], 1]);
    expect(last(b)).toMatchObject({ st: "wait", round: 1, foes: [], spar: { real: false, max: 3, bets: [{ n: "가온", t: "붕대" }, { n: "이슬", t: "10코인" }], win: null }, prev: [{ t: "이슬이 대련 수락 — 가온 vs 이슬 (가상 체력 · 3턴)" }] });
    expect([askCard(b)!.st, askCard(b)!.bets]).toEqual(["on", { me: "붕대", to: "10코인" }]);
  });
  it("횟수(Y185): 수락하는 순간 둘 다 셈 · 다 썼거나 모자라면 신청도 수락도 막힘 · 거절하면 안 셈", () => {
    const k = kitOf({ spar: { day: 1, act: "craft", actN: 2 }, rules: { acts: { ...RULES.acts, craft: 3 } } });
    const b = boardOf(two());
    expect(askSpar(b, k, "a", "b", ASK())).toEqual({ ok: true });
    expect([b.counts.size, b.sheets.get("a")!.acts]).toEqual([0, undefined]);
    expect(yes(b, k)).toBe("ok");
    expect([[...b.counts], b.sheets.get("a")!.acts!.used, b.sheets.get("b")!.acts!.used]).toEqual([[["s:spar:c:a:r:2026-12-28", 1], ["s:spar:c:b:r:2026-12-28", 1]], { craft: 2 }, { craft: 2 }]);
    const used = new Map([[sparKey("a", "r:2026-12-28"), 1]]);
    const ask = (o: Partial<Board>, s = two(), who = "a", to = "b") => { const x = boardOf(s, o); const got = askSpar(x, k, who, to, ASK()); return { x, why: got.ok ? "ok" : got.why }; };
    expect(ask({ counts: used }).why).toBe("spar_day");
    const tired = { acts: { used: { craft: 2 }, at: "r:2026-12-28" } };
    expect([ask({}, two(tired)).why, ask({ sys: { ...readSys(null), battle: true, spar: true, craft: false } }, two(tired)).why]).toEqual(["act_none", "ok"]);
    // 상대가 다 썼으면 신청은 되지만 수락이 막힘
    const y = ask({ counts: used }, two(), "b", "a");
    expect([y.why, yes(y.x, k, "a")]).toEqual(["ok", "spar_day"]);
    const z = ask({}, two({}, tired));
    expect([z.why, yes(z.x, k), z.x.counts.size]).toEqual(["ok", "act_none", 0]);
    // 신청한 사람이 그사이 모자라졌으면 까닭 없이
    const q = ask({});
    q.x.sheets.set("a", { ...q.x.sheets.get("a")!, ...tired });
    expect(yes(q.x, k)).toBe("spar_gone");
  });
});

describe("라운드 — 동시에", () => {
  it("둘 다 공격: 공격값 − 방어값 · 결과는 다음 카드 맨 위 · 준 피해가 쌓임 · 결과 전에는 냈다는 것만(P4)", () => {
    const k = kitOf();
    const b = start(two(), k);
    expect(act(b, k, "a", HIT)).toBe("ok");
    const c = b.out.fixes[b.out.fixes.length - 1]!.card as BattleCard;
    expect([c.party.map((p) => p.st), JSON.stringify(c).includes("hit"), turnsIn(c)]).toEqual([["in", "think"], false, { all: 2, done: 1 }]);
    expect(act(b, k, "b", HIT)).toBe("ok");
    expect(texts(b)).toEqual(["가온 → 이슬 — 공격 힘 7 + 1D10 (3) = 10 − 방어 민첩 4 + 1D10 (3) = 7 · 피해 3 · 체력 97", "이슬 → 가온 — 공격 힘 7 + 1D10 (3) = 10 − 방어 민첩 4 + 1D10 (3) = 7 · 피해 3 · 체력 97"]);
    expect([last(b).party.map((p) => [p.bars, p.dealt]), W(b).round]).toEqual([[[[{ k: "hp", n: "체력", v: 97 }], 3], [[{ k: "hp", n: "체력", v: 97 }], 3]], 2]);
    expect([hp(b, "a"), hp(b, "b")]).toEqual([100, 100]);
  });
  it("같이 쓰러질 만큼 때리면 무승부 — 먼저 맞았다고 내 공격이 사라지지 않음", () => {
    const k = kitOf({ spar: { down: "faint" } });
    const b = start(two({ bars: { hp: 3, pol: 0, men: 100 } }, { bars: { hp: 2, pol: 0, men: 100 } }), k, { real: true, max: 0 });
    act(b, k, "a", HIT);
    act(b, k, "b", HIT);
    expect(texts(b).slice(2)).toEqual(["가온 — 기절 (체력 1)", "이슬 — 기절 (체력 1)", "[대련 끝] 둘 다 쓰러짐 → 무승부"]);
    expect([hp(b, "a"), hp(b, "b"), b.run, askCard(b)!.st, askCard(b)!.win]).toEqual([1, 1, null, "end", ""]);
  });
  it("회복 · 스킬이 먼저, 공격이 나중 · 스킬로 건 기절은 다음 라운드부터", () => {
    const daze = SK("눈찌르기", [fx("foe_ail", null, { pick: "daze", tg: "foe1" })]);
    const k = kitOf({ skills: [daze] });
    const b = start(two(), k);
    act(b, k, "b", HIT);
    expect(act(b, k, "a", { t: "skill", id: "눈찌르기", to: [], foes: ["b"] })).toBe("ok");
    expect(texts(b).map((t) => t.split(" — ")[0])).toEqual(["가온", "이슬 → 가온"]); // 이슬의 공격은 나감
    act(b, k, "a", HIT);
    act(b, k, "b", HIT);
    expect(texts(b)[0]).toBe("이슬 — 행동 불가");
    act(b, k, "a", HIT);
    act(b, k, "b", HIT);
    expect(texts(b).some((t) => t.includes("행동 불가"))).toBe(false);
  });
  it("회복은 나에게만(페어만인 세계도) · 도주 · 협동 스킬 · 남에게 쓰는 것은 못 냄 · 일반 전투에는 항복이 없음", () => {
    const pick = SK("응급처치", [fx("hp", 5, { tg: "pick" })]);
    const k = { ...kitOf({ skills: [pick] }), pair: { on: true, set: { n: 2, coop: "pair" }, of: new Map() } } as Kit;
    k.fight!.heal = { ...HEAL_SET_0, hp: { ...HEAL_SET_0.hp, who: "pair" } };
    const b = start(two(), k);
    act(b, k, "a", HIT); act(b, k, "b", HIT);
    expect([act(b, k, "a", { t: "heal", k: "hp", to: "b", lv: 0 }), act(b, k, "a", { t: "heal", k: "pol", to: "a", lv: 0 }), act(b, k, "a", { t: "flee" }), act(b, k, "a", { t: "coop", id: "x", with: ["b"], to: [], foes: [] }), act(b, k, "a", { t: "skill", id: "응급처치", to: ["b"], foes: [] })]).toEqual(["bad_pick", "bad_pick", "bad_pick", "skill_no", "bad_pick"]);
    expect([act(b, k, "c", HIT), act(b, k, "a", { t: "hit", foe: "a" }), act(b, k, "a", { t: "hit", foe: "b" })]).toEqual(["not_in_room", "bad_pick", "ok"]);
    expect(act(b, k, "b", { t: "heal", k: "hp", to: "b", lv: 0 })).toBe("ok");
    // 97에서 회복(97 → 100) 뒤 맞음
    expect(last(b).party.map((p) => p.bars[0]!.v)).toEqual([97, 97]);
  });
  it("총도 상대의 방어를 지남 · 탄환은 빗나가도 줄어듦 · 가상 체력이어도 진짜로 줄어듦", () => {
    const gun = [row("pistol", 1, { slot: "gun" }), row("ammo", 2)];
    const k = kitOf({ set: { log: "full" } });
    const b = start(two({ bag: gun }), k);
    expect(act(b, k, "a", { t: "gun", foe: null, ammo: "ammo" })).toBe("ok");
    act(b, k, "b", { t: "heal", k: "hp", to: "b", lv: 0 });
    expect(texts(b)).toContain("가온 → 이슬 · 권총 사격 — 피해 30 − 방어 민첩 4 + 1D10 (3) = 7 · 피해 23 · 체력 77 · 권총 탄환 1발 남음");
    expect(b.sheets.get("a")!.bag.find((r) => r.item === "ammo")!.n).toBe(1);
  });
  it("탄환이 없어 총으로 타격해도 상대의 방어를 지남", () => {
    const k = kitOf({ set: { log: "full" } });
    const b = start(two({ bag: [row("pistol", 1, { slot: "gun" })] }), k);
    expect(act(b, k, "a", { t: "gun", foe: null, ammo: null })).toBe("ok");
    act(b, k, "b", { t: "heal", k: "hp", to: "b", lv: 0 });
    expect(texts(b)).toContain("가온 → 이슬 · 권총 타격 — 피해 9 − 방어 민첩 4 + 1D10 (3) = 7 · 피해 2 · 체력 98");
  });
  it("안 낸 사람은 공격만 못 함 · 둘 다 안 내면 무승부로 끝", () => {
    const k = kitOf();
    const b = start(two(), k);
    act(b, k, "a", HIT);
    const late = kitOf({ now: NOW + 10 * MIN });
    expect([settle(b, late), texts(b)[0]]).toEqual([true, "이슬 — 시간 내 미제출, 공격 포기"]);
    expect([settle(b, kitOf({ now: NOW + 20 * MIN })), texts(b), b.run]).toEqual([true, ["둘 다 미제출 — 대련 종료", "[대련 끝] 둘 다 미제출 → 무승부"], null]);
  });
  it("반격 · 이번 라운드의 방어 스킬이 바로 막음(N턴은 한 번 쓴 것으로 셈)", () => {
    const wall = SK("버티기", [fx("def", 50, { dur: "turn", durN: 1 }), fx("counter", 100, { unit: "p", dur: "turn", durN: 2 })]);
    const k = kitOf({ skills: [wall] });
    const b = start(two(), k);
    act(b, k, "a", { t: "skill", id: "버티기", to: [], foes: [] });
    act(b, k, "b", HIT);
    expect(texts(b)[1]).toContain("방어 성공");
    // 방어는 한 번 쓰고 끝 · 반격은 한 번 더
    act(b, k, "a", HIT); act(b, k, "b", HIT);
    expect([texts(b).some((t) => t.includes("반격 — 피해 3")), last(b).party.map((p) => p.dealt)]).toEqual([true, [6, 3]]);
  });
  it("펫은 안 나옴 — 때리지도 카드에 보이지도 않음", () => {
    const pet = { id: "p1", pet: "crow", name: "", hp: 30, grow: 0, buff: null, at: NOW, t: NOW, d: 0, low: false, note: null, alertT: null, alertD: null } as Sheet["pet"];
    const k = kitOf();
    const b = start(two({ pet }), k);
    act(b, k, "a", HIT); act(b, k, "b", HIT);
    expect([texts(b).length, JSON.stringify(last(b)).includes("까마귀"), b.sheets.get("a")!.pet]).toEqual([2, false, pet]);
  });
});

describe("가상 체력 — 진짜는 그대로(Y184)", () => {
  it("체력 · 상태이상 · 걸린 효과의 남은 턴이 안 바뀜 · 상태이상 없이 시작 · 걸려 있던 버프는 들고 감", () => {
    const k = kitOf({ set: { log: "full" } });
    const a0 = sheet("a", { bars: { hp: 40, pol: 20, men: 70 }, fx: [buff({}), buff({ id: "f2", k: "def", ends: "bat", left: null, amt: 2 })], ails: [{ ail: "bleed", n: 2, left: 2, until: null, t: NOW, a: NOW, at: 1 }], bag: [row("coat", 1, { slot: "e1", left: 5 })] });
    const b = start([a0, sheet("b")], k, { max: 2 });
    expect([W(b).spar!.v!.a!.ails, W(b).spar!.v!.a!.hp], "출혈 없이 100에서").toEqual([[], 100]);
    for (let i = 0; i < 2; i++) { act(b, k, "a", HIT); act(b, k, "b", HIT); if (i === 0) expect(texts(b)[0]).toContain("+ 5"); }
    // 둘째 턴에는 1턴짜리 버프가 사본에서 끝남
    expect(texts(b)[0]).not.toContain("+ 5");
    expect(texts(b).pop()).toBe("[대련 끝] 준 피해 가온 11 · 이슬 2 → 가온 승리");
    expect([b.run, b.sheets.get("a")]).toEqual([null, { ...a0 }]);
  });
  it("스킬의 비용 · 횟수는 진짜로 — 체력 비용만 가상 체력에서 · 아이템은 못 씀 · 오염도나 정신력만 바꾸는 스킬도", () => {
    const list = [
      SK("피의 칼", [fx("aoe", 20, { tg: "foes" })], { cost: "bar", costB: "hp", costN: 30, cnt: "day", cntN: 1 }), SK("집중", [fx("aoe", 5, { tg: "foes" }), fx("pol", 30)], { cost: "bar", costB: "men", costN: 10 }),
      SK("붕대질", [fx("hp", 5)], { cost: "item", costI: "band", costN: 1 }), SK("명상", [fx("men", 30)]),
    ];
    const k = kitOf({ skills: list });
    const b = start(two({ bag: [row("band", 2)], bars: { hp: 60, pol: 0, men: 50 } }), k, { max: 0 });
    const mine = battleMine(b, k, ["a"])!.mine[0]!;
    expect([mine.items, mine.skills.map((s) => [s.id, s.why]), mine.heals.map((h) => h.k), mine.side]).toEqual([null, [["피의 칼", null], ["집중", null], ["붕대질", null]], ["hp"], { foes: [{ id: "b", n: "이슬" }], who: [{ id: "a", n: "가온" }] }]);
    expect([act(b, k, "a", { t: "item", row: "b-band", to: "a" }), act(b, k, "a", { t: "skill", id: "명상", to: [], foes: [] })]).toEqual(["bad_pick", "skill_no"]);
    const use = (id: string) => { expect(act(b, k, "a", { t: "skill", id, to: [], foes: [] })).toBe("ok"); act(b, k, "b", { t: "heal", k: "hp", to: "b", lv: 0 }); };
    use("피의 칼");
    expect([b.sheets.get("a")!.bars, last(b).party.map((p) => p.bars[0]!.v), [...b.counts.keys()], act(b, k, "a", { t: "skill", id: "피의 칼", to: [], foes: [] })]).toEqual([{ hp: 60, pol: 0, men: 50 }, [70, 80], ["k:피의 칼:c:a:r:2026-12-28"], "skill_no"]);
    use("집중");
    expect(b.sheets.get("a")!.bars).toEqual({ hp: 60, pol: 0, men: 40 }); // 오염도 +30은 안 걸림
    use("붕대질");
    expect([b.sheets.get("a")!.bag[0]!.n, b.sheets.get("a")!.bars.hp]).toEqual([1, 60]);
  });
  it("대련 중에 걸린 상태이상은 사본에만 — 턴마다 깎이고 끝나면 없음", () => {
    const k = kitOf({ skills: [SK("할퀴기", [fx("foe_ail", null, { pick: "bleed", tg: "foe1" })])] });
    const b = start(two(), k);
    act(b, k, "a", { t: "skill", id: "할퀴기", to: [], foes: [] }); act(b, k, "b", HIT);
    expect(last(b).party[1]!.ails).toEqual([{ m: "혈", n: "출혈", lv: 1 }]);
    act(b, k, "a", HIT); act(b, k, "b", HIT);
    expect(texts(b).some((t) => t.includes("이슬") && t.includes("출혈"))).toBe(true);
    expect([last(b).party[1]!.bars[0]!.v, b.sheets.get("b")!.ails, b.sheets.get("b")!.bars.hp]).toEqual([92, undefined, 100]);
  });
});

describe("실제 상태", () => {
  it("다친 채로 끝나고 한 번 주고받을 때마다 1턴 · 이번 전투 효과가 끝남", () => {
    const k = kitOf();
    const b = start(two({ fx: [buff({ left: 2 }), buff({ id: "f2", ends: "bat", left: null, amt: 0, k: "def" })], bag: [row("coat", 1, { slot: "e1", left: 5 })] }, { ails: [{ ail: "bleed", n: 1, left: 2, until: null, t: NOW, a: NOW, at: 1 }] }), k, { real: true, max: 1 });
    act(b, k, "a", HIT); act(b, k, "b", HIT);
    const a = b.sheets.get("a")!;
    expect([a.bars.hp, a.fx.map((f) => [f.id, f.left]), a.bag[0]!.left, hp(b, "b"), b.sheets.get("b")!.ails![0]!.left]).toEqual([97, [["f1", 1]], 4, 87, 1]);
  });
  it("쓰러지면 기절(처음 값) — 체력 1 · 사망도 변이도 없음 / 규칙대로면 사망 · 이긴 쪽 승리", () => {
    const weak = { bars: { hp: 2, pol: 0, men: 100 } };
    const go = (down: SparSet["down"]) => { const k = kitOf({ spar: { down } }); const b = start(two({}, weak), k, { real: true, max: 0 }); act(b, k, "a", HIT); act(b, k, "b", HIT); return b; };
    const f = go("faint");
    expect([hp(f, "b"), f.sheets.get("b")!.alive, texts(f).slice(-2), f.out.died]).toEqual([1, true, ["이슬 — 기절 (체력 1)", "[대련 끝] 이슬 쓰러짐 → 가온 승리"], []]);
    const r = go("rule");
    expect([hp(r, "b"), r.sheets.get("b")!.alive, texts(r).slice(-2), r.out.died, r.out.lines.filter((l) => l.kind === "sys").map((l) => l.text)]).toEqual([0, false, ["이슬 — 사망", "[대련 끝] 이슬 쓰러짐 → 가온 승리"], ["b"], ["[사망] 이슬 — 이 방의 글은 계속 열람 가능."]]);
  });
  it("오염도가 끝에 닿아도 기절이면 변이하지 않고 라운드가 시작할 때의 값으로 · 규칙대로면 변이", () => {
    const curse = SK("저주", [fx("pol", 50)]);
    const go = (down: SparSet["down"]) => { const k = kitOf({ skills: [curse], spar: { down } }); const b = start(two({ bars: { hp: 100, pol: 60, men: 100 }, chk: { hp: 100, pol: 60, men: 100 } }), k, { real: true, max: 0 }); act(b, k, "a", { t: "skill", id: "저주", to: [], foes: [] }); act(b, k, "b", { t: "heal", k: "hp", to: "b", lv: 0 }); return b; };
    const f = go("faint");
    expect([f.sheets.get("a")!.mut ?? null, f.sheets.get("a")!.bars.pol, texts(f).pop()]).toEqual([null, 60, "[대련 끝] 가온 쓰러짐 → 이슬 승리"]);
    expect([go("rule").sheets.get("a")!.mut?.bar, texts(go("rule")).pop()]).toEqual(["pol", "[대련 끝] 가온 쓰러짐 → 이슬 승리"]);
  });
});

describe("끝 · 정산", () => {
  const bet = { i: { row: "b-band", c: 2 }, coin: 20 };
  const mk = (k: Kit, ask: Partial<SparAskIn> = {}, p: Partial<Sheet> = {}) => start(two({ bag: [row("band", 3)] }, { bag: [row("ammo", 5)], ...p }), k, { bet, ...ask }, { i: { row: "b-ammo", c: 5 }, coin: 10 });
  const own = (b: Board, id: string) => { const s = b.sheets.get(id)!; return [s.bag.map((r) => [r.item, r.n]), s.money, s.dareC ?? 0, s.held]; };
  it("항복하면 바로 끝 · 상대의 행동도 안 나감 · 이긴 쪽이 걸린 것을 모두", () => {
    const k = kitOf();
    const b = mk(k);
    act(b, k, "a", HIT);
    expect(act(b, k, "b", { t: "yield" })).toBe("ok");
    expect(texts(b)).toEqual(["이슬 — 항복", "[대련 끝] 이슬 항복 → 가온 승리", "가온 — 걸린 것 획득: 권총 탄환 ×5 · 10코인"]);
    expect([own(b, "a"), own(b, "b"), b.run]).toEqual([[[["band", 3], ["ammo", 5]], 60, 0, {}], [[], 40, 0, {}], null]);
    expect(askCard(b)).toMatchObject({ st: "end", win: "가온", bets: { me: "붕대 ×2 · 20코인", to: "권총 탄환 ×5 · 10코인" } });
    expect(last(b)).toMatchObject({ st: "over", end: "", spar: { win: "가온" } });
  });
  it("둘 다 항복 · 준 피해가 같음 = 무승부 — 각자에게", () => {
    const k = kitOf();
    const b = mk(k);
    act(b, k, "a", { t: "yield" }); act(b, k, "b", { t: "yield" });
    expect(texts(b)).toEqual(["가온 — 항복", "이슬 — 항복", "[대련 끝] 둘 다 항복 → 무승부", "걸린 것은 각자에게 반환"]);
    expect([own(b, "a"), own(b, "b")]).toEqual([[[["band", 3]], 50, 0, {}], [[["ammo", 5]], 50, 0, {}]]);
    const c = mk(k, { max: 1 });
    act(c, k, "a", HIT); act(c, k, "b", HIT);
    expect(texts(c)[2]).toBe("[대련 끝] 준 피해 가온 3 · 이슬 3 → 무승부");
  });
  it("그사이 가방이 찼으면 〈받을 것〉으로 · 걸린 물건이 없어졌으면 그것만 건너뜀", () => {
    const k = kitOf();
    const b = mk(k);
    b.sheets.set("a", { ...b.sheets.get("a")!, bag: [row("band", 3), row("ring", 1, { id: "x1" }), row("ring", 1, { id: "x2" })] });
    act(b, k, "a", HIT); act(b, k, "b", { t: "yield" });
    expect([b.sheets.get("a")!.claims.map((c) => [c.item, c.n, c.src]), texts(b).slice(-1)]).toEqual([[["ammo", 5, "spar"]], ["가온 — 가방이 가득 차 〈받을 것〉에 보관: 권총 탄환 ×5"]]);
    const c = mk(k);
    c.sheets.set("b", { ...c.sheets.get("b")!, bag: [] });
    act(c, k, "a", HIT); act(c, k, "b", { t: "yield" });
    expect([own(c, "a"), texts(c).slice(-1)]).toEqual([[[["band", 3]], 60, 0, {}], ["가온 — 걸린 것 획득: 10코인"]]);
  });
  it("강제로 끝내기 · 방을 떠남 · 대련 밖의 까닭으로 사망 = 결과 없이 각자 · 유대도 안 오름", () => {
    const k = kitOf({ spar: { bond: 4 } });
    const back = (b: Board) => [own(b, "a")[1], own(b, "b")[1], own(b, "a")[3], b.run, last(b).st, askCard(b)!.st, b.sheets.get("a")!.bonds ?? null];
    const free = [50, 50, {}, null, "void", "void", null];
    const b = mk(k);
    expect([voidRun(b, k, { gm: true }).ok, back(b)]).toEqual([true, free]);
    const c = mk(k);
    c.chars = c.chars.filter((x) => x.id !== "b");
    expect([settle(c, k), back(c)]).toEqual([true, free]);
    const d = mk(k);
    d.sheets.set("b", { ...d.sheets.get("b")!, bars: { hp: 0, pol: 0, men: 0 } });
    expect([settle(d, k), d.sheets.get("b")!.alive, back(d)]).toEqual([true, false, free]);
  });
  it("유대 +N은 끝까지 한 대련에만 · 일시정지는 GM만 · 멈춘 동안에는 못 냄 · 진 라운드로는 못 냄", () => {
    const k = kitOf({ spar: { bond: 4 } });
    const b = start(two(), k);
    const pause = (gm: boolean, on: boolean, who: string | null = null) => say(answer(b, k, b.run!.wait!.block, who, gm, { t: "pause", on }));
    expect([pause(false, true, "a"), pause(true, true), act(b, k, "a", HIT), pause(true, false)]).toEqual(["not_yours", "ok", "paused", "ok"]);
    expect(b.out.lines.map((l) => l.text)).toEqual(["[대련 일시정지] 1턴 · 남은 시간 10:00", "[대련 재개] 제출한 행동은 그대로 유지."]);
    expect(say(answer(b, k, b.run!.wait!.block, "a", false, { t: "battle", round: 2, a: HIT }))).toBe("late");
    act(b, k, "a", { t: "yield" }); act(b, k, "b", HIT);
    expect([b.sheets.get("a")!.bonds, b.sheets.get("b")!.bonds, texts(b).pop()]).toEqual([{ b: 4 }, { a: 4 }, `가온 · 이슬 — ${bondSetOf({}).name} +4 (4)`]);
  });
  it("무엇을 냈나는 그 사람에게만 — 상대의 행동 줄에는 없음", () => {
    const k = kitOf();
    const b = start(two(), k);
    act(b, k, "a", { t: "yield" });
    expect([battleMine(b, k, ["a"])!.mine[0]!.act, JSON.stringify(battleMine(b, k, ["b"])).includes("yield"), battleMine(b, k, ["b"])!.spar]).toEqual([{ t: "yield" }, false, { real: false }]);
  });
});
