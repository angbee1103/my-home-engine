import { describe, expect, it } from "vitest";
import { castsOf, faceOf } from "@/lib/world/bag";
import { fxLineEnd, fxLines } from "@/lib/world/bagView";
import { BOND_0 } from "@/lib/world/bonds";
import { aimed, applyEffects, moveBar } from "@/lib/world/engine/apply";
import { BLOCKS, BLOCK_PICKS, EFFECT_CTX, EFFECT_KEYS, FOE_ONLY, NO_MINUS, durationsOf, foeOk, groupOf, isFoe, skillTargets, type EffectCtx, type EffectKey, type TargetKey } from "@/lib/world/engine/effects";
import { useItem } from "@/lib/world/engine/bag";
import { moveGauge } from "@/lib/world/engine/lively";
import { useSkill as castSkill, skillAims, skillRows, skillWhy } from "@/lib/world/engine/skill";
import { effectText } from "@/lib/world/engine/skillText";
import { turnOver } from "@/lib/world/engine/lively";
import type { Effect, FxRow, ItemDef, Kit, Sheet } from "@/lib/world/engine/types";
import { validEffect, type EffectSpot } from "@/lib/world/engine/valid";
import { LISTS_0, methodOf, readItem } from "@/lib/world/items";
import { EFFECT } from "@/lib/world/limits";
import { readFaces } from "@/lib/world/live";
import { RULES_0, checkRule, oldPct, readRules, type CharRules } from "@/lib/world/rules";
import { checkSkill, outOfBattle, readSkill, skillEffects, skillKind, skillLater } from "@/lib/world/skills";
import { BT } from "@/lib/world/textBag";
import { UT } from "@/lib/world/textBond";
import type { FxView } from "@/lib/world/types";
import { errorsOf } from "@/features/world/set/fields";

/** 효과 창과 조합(W7-⑦ · D11-W7-5 12-7 ⑤ ~ ⑦ · D11-W7-7) — 말이 안 되는 조합 · 고른 여러 명 · 겹 묶음. 진짜 문으로 하는 일은 tests/db/world-fx-window.test.ts */
const NOW = Date.UTC(2026, 11, 25, 6);
const RULES = { ...RULES_0, stats: [{ id: "s1", n: "힘", d: "" }, { id: "s2", n: "민첩", d: "" }], traits: [{ id: "t1", n: "의술", d: "", e: "", u: "n", v: 1 }], bars: { hp: { on: true, n: "체력", start: 100 }, pol: { on: true, n: "오염도", start: 0 }, men: { on: true, n: "정신력", start: 100 } } } as unknown as CharRules;
const W = { stats: RULES.stats, traits: RULES.traits, bars: RULES.bars };
let ids = 0;
const kitOf = (o: object = {}): Kit => ({
  rules: RULES, item: () => undefined, method: (c: string) => methodOf(LISTS_0, c), now: NOW, roll: (n: number, m: number) => n * m, id: () => `n${String(++ids).padStart(5, "0")}`, battle: false, bond: { on: true, set: BOND_0, stages: [], coops: [] }, ...o,
}) as unknown as Kit;
const sheet = (id: string, o: Partial<Sheet> = {}): Sheet => ({ id, name: id, alive: true, stats: { s1: 5, s2: 3 }, traits: { t1: 2 }, bars: { hp: 50, pol: 50, men: 50 }, money: 0, bag: [], fx: [], held: {}, claims: [], ...o });
const map = (...l: Sheet[]) => new Map(l.map((s) => [s.id, s]));
const num = (v: number) => ({ sign: (v < 0 ? -1 : 1) as 1 | -1, kind: "num" as const, v: Math.abs(v) });
const dice = (v: number, m: number, sign: 1 | -1 = 1) => ({ sign, kind: "dice" as const, v, m });
const stat = (id: string, sign: 1 | -1 = 1) => ({ sign, kind: "stat" as const, v: id, mul: 1, who: "me" as const });
/** 그 효과가 바르게 저장되는 모양 하나 */
const base = (k: EffectKey, o: object = {}) => {
  const pick = { stat: "s1", trait: "t1", gauge: "g1", act: "search", block: "all" } as Record<string, string>;
  const kind = (["stat", "roll_stat"].includes(k) && "stat") || (k === "trait" && "trait") || (["gauge", "gauge_slow"].includes(k) && "gauge") || (["act_max", "act_refill"].includes(k) && "act") || (k === "stun" && "block") || "";
  const unit = PCT.has(k) ? "p" : "n";
  const dur = durationsOf("skill", k)[0]!;
  return { k, pick: pick[kind] ?? "", tg: skillTargets(k)[0]!, parts: NONE.has(k) ? [] : [num(5)], min: null, max: null, unit, dur, ...(dur === "turn" ? { durN: 2 } : {}), cond: "none", ...o };
};
const PCT = new Set<EffectKey>(["ail_resist", "crit_rate", "counter", "dodge", "dmg_cut", "heal_amt", "craft_rate", "grade_prob", "mat_keep", "harvest_rate", "grow_fast", "gauge_slow", "pol_slow", "men_slow", "shop_price", "gacha_luck"]);
const NONE = new Set<EffectKey>(["revive", "mut_cure", "dice_adv", "reroll", "sure_crit", "taunt", "cover", "act_refill", "stun"]);
const why = (e: object, at: EffectSpot = { ctx: "skill", save: true }) => { const r = validEffect(e, at, W); return r.ok ? [] : r.why; };
const SKILL_KEYS = EFFECT_KEYS.filter((k) => checkable(k));
function checkable(k: EffectKey): boolean {
  return !["ail_add", "ail_cure", "ail_resist", "foe_ail", "favor", "learn_recipe", "flag_on", "place_open", "info_get", "handout_get", "pet_get"].includes(k);
}
const RAW = { n: "기합", cnt: "inf", cntN: 1, cost: "none" };
const save = (...eff: object[]) => { const r = checkSkill({ ...RAW, eff }, W, { item: () => true }); return r.ok ? "ok" : r.fault ?? r.why; };

describe("말이 안 되는 조합(M · B2 · B5 · S2)", () => {
  it("창에서 고를 수 있는 효과의 처음 모양은 모두 저장돼요 · 고를 수 있는 대상도 모두", () => {
    for (const k of SKILL_KEYS) {
      if (k === "revive") continue; // 자기 자신을 부활 — 따로
      for (const tg of skillTargets(k)) expect(save(base(k, { tg, ...(tg === "picks" || tg === "foeN" ? { tgN: 2 } : {}) })), `${k} ${tg}`).toBe("ok");
    }
  });
  it("적에게 걸 수 있는 것은 체력 · 행동 못 함 · 전투 묶음 셋뿐 — 그 밖은 적 거절 · 아이템과 펫도 같게", () => {
    const ok = SKILL_KEYS.filter(foeOk);
    expect(ok.map((k) => (k === "hp" || k === "stun" ? k : groupOf(k))).filter((x, i, a) => a.indexOf(x) === i)).toEqual(["hp", "atk", "def", "bat", "stun"]);
    for (const k of SKILL_KEYS.filter((x) => !foeOk(x))) for (const tg of ["foe1", "foeN", "foes"]) expect(save(base(k, { tg, tgN: 2 })), `${k} ${tg}`).toBe("foe");
    expect(why(base("craft_rate", { tg: "foe1" }), { ctx: "item", when: "bat" })).toEqual(["foe"]);
    expect(why(base("craft_rate", { tg: "foes" }), { ctx: "pet" })).toEqual(["foe"]);
    // 적을 세게 만들거나 아군을 다치게 하는 것은 돼요
    expect([save(base("atk", { tg: "foes" })), save(base("hp", { tg: "foe1", parts: [num(50)] })), save(base("hp", { tg: "room", parts: [num(-30)] }))]).toEqual(["ok", "ok", "ok"]);
  });
  it("적에게만 되는 효과는 나 · 아군 거절 · 늘 붙는 것으로도 못 골라요 · 적이 가진 효과는 안 건드려요", () => {
    for (const k of SKILL_KEYS.filter((x) => FOE_ONLY.has(x))) {
      for (const tg of ["me", "pick", "picks", "room"]) expect(save(base(k, { tg, tgN: 2 })), `${k} ${tg}`).toBe("foe_only");
      expect(durationsOf("skill", k), k).not.toContain("always");
    }
    expect(why({ ...base("foe_atk_down"), tg: "me", pct: 50 }, { ctx: "enemy" })).toEqual([]);
    expect(why({ ...base("craft_rate"), parts: [num(-5)], tg: "foe1", pct: 50 }, { ctx: "enemy" })).toEqual([]);
  });
  it("빼기가 안 먹는 효과: 아무리 해도 0보다 못 커지면 거절 · '−10 + 힘'이나 '1D6 − 2'는 돼요 · 덜 줄기 셋은 빼기도 돼요", () => {
    for (const k of NO_MINUS) {
      for (const parts of [[num(-5)], [dice(1, 6, -1)], [num(3), num(-3)], [stat("s1", -1)], [dice(1, 6), num(-6)], [{ sign: 1, kind: "num", v: -5 }]]) expect(save(base(k, { parts })), `${k} ${JSON.stringify(parts)}`).toBe("minus");
      for (const parts of [[num(-10), stat("s1")], [dice(1, 6), num(-2)], [num(5)]]) expect(save(base(k, { parts })), k).toBe("ok");
      expect([save(base(k, { parts: [num(-5)], min: 1 })), save(base(k, { parts: [num(5), num(-1)], max: 0 }))], k).toEqual(["ok", "minus"]);
      expect(why(base(k, { parts: [num(-5)], dur: "always" }), { ctx: "equip" }), "장비는 그대로").toEqual([]);
    }
    for (const k of ["gauge_slow", "pol_slow", "men_slow", "grade_score", "shop_price", "harvest_amt"] as const) expect(save(base(k, { parts: [num(-50)] })), k).toBe("ok");
  });
  it("판정 보너스 일곱의 %는 거절 · 읽을 때는 그 줄만 빠져요(스킬 · 아이템)", () => {
    const seven = EFFECT_KEYS.filter((k) => k.startsWith("roll_"));
    expect(seven.length).toBe(7);
    for (const k of seven) expect(save(base(k, { unit: "p" })), k).toBe("unit");
    const old = readSkill("k", "옛 스킬", { eff: [base("roll_search", { unit: "p" }), base("hp")], cnt: "inf" }, "a");
    expect(skillEffects(old, W).map((e) => e.k)).toEqual(["hp"]);
    const it = readItem("i", "옛 사탕", { cat: "c1", rar: "r1", eff: [{ ...base("roll_search"), unit: "p", dur: "next" }, base("hp", { tg: "me" })] }, LISTS_0, W, []);
    expect(it.eff.map((e) => e.k)).toEqual(["hp"]);
  });
  it("'말하기' 막기는 새로 못 고르고(열쇠는 남아요) · 스탯과 특성의 '계속'은 스킬에서만 안 돼요", () => {
    expect([BLOCKS.includes("talk"), BLOCK_PICKS.includes("talk"), BLOCK_PICKS.length]).toEqual([true, false, 4]);
    for (const ctx of ["skill", "item", "reward"] as const) expect(why({ ...base("stun"), pick: "talk", dur: "turn", durN: 1 }, { ctx, when: "any" }), ctx).toEqual(["pick"]);
    for (const k of ["stat", "trait"] as const) {
      expect(save(base(k, { dur: "perm" })), k).toBe("dur");
      expect(why({ ...base(k), dur: "perm" }, { ctx: "item", when: "any" }), "학습지").toEqual([]);
      expect(why({ ...base(k), dur: "perm" }, { ctx: "reward" }), "교육 · 보상").toEqual([]);
    }
    expect(save(base("roll_search", { dur: "perm" }))).toBe("ok");
  });
  it("늘 붙어 있는 효과의 주사위: 새로는 거절 · 전에 붙인 것은 지금처럼 평균으로", () => {
    const e = base("stat", { dur: "always", parts: [dice(1, 6)] });
    expect([save(e), why(e, { ctx: "skill" }), save(base("stat", { dur: "always", parts: [num(2), stat("s2")] }))]).toEqual(["dice", [], "ok"]);
    expect(skillRows([readSkill("k", "버릇", { eff: [e], cnt: "inf" }, "a")], sheet("a"), kitOf()).map((r) => r.amt)).toEqual([4]);
  });
  it("모든 자리에서 고를 수 있는 것은 저장도 돼요(고르는 목록과 검사가 어긋나지 않게)", () => {
    for (const c of EFFECT_CTX as readonly EffectCtx[]) for (const k of EFFECT_KEYS.filter(checkable)) for (const dur of durationsOf(c, k)) {
      const tg: TargetKey = c === "place" ? "room" : FOE_ONLY.has(k) && ["item", "skill", "pet"].includes(c) ? "foe1" : k === "revive" || k === "cover" ? "room" : "me";
      const e = { ...base(k), dur, durN: 2, tg, ...(c === "enemy" ? { pct: 50 } : {}) };
      expect(why(e, { ctx: c, when: "bat", save: true }), `${c} ${k} ${dur}`).toEqual([]);
    }
  });
});

describe("고른 여러 명(G)", () => {
  const picks = (o: object = {}) => base("hp", { tg: "picks", tgN: 3, ...o });
  it("수의 범위 · 스킬에만 · 한 스킬에 고르는 대상은 하나씩", () => {
    expect([save(picks({ tgN: 2 })), save(picks({ tgN: 99 })), save(picks({ tgN: 1 })), save(picks({ tgN: 100 })), save(picks({ tgN: "3" })), save(picks({ tgN: undefined })), save(picks({ tgN: 2.5 }))]).toEqual(["ok", "ok", "tgn", "tgn", "tgn", "tgn", "tgn"]);
    expect([save(base("hp", { tg: "foeN", tgN: 1 })), save(base("hp", { tg: "foeN", tgN: 0 }))]).toEqual(["ok", "tgn"]);
    for (const c of ["item", "pet", "reward"] as const) expect(why({ ...picks(), dur: "now" }, { ctx: c, when: "any" }), c).toEqual(["target"]);
    const one = base("hp", { tg: "pick" });
    expect([save(one, picks()), save(picks(), picks({ tgN: 2 })), save(picks(), picks()), save(one, one), save(picks(), base("hp", { tg: "me" }), base("hp", { tg: "room" }))]).toEqual(["aim", "aim", "ok", "ok", "ok"]);
    const foe = (tg: string, tgN?: number) => base("hp", { tg, ...(tgN ? { tgN } : {}) });
    expect([save(foe("foe1"), foe("foeN", 2)), save(foe("foeN", 3), foe("foeN", 2)), save(foe("foeN", 2), foe("foeN", 2)), save(foe("foe1"), foe("foes")), save(picks(), foe("foeN", 2))]).toEqual(["aim", "aim", "ok", "ok", "ok"]);
    // 같은 효과 줄 둘(숫자 + 주사위)은 돼요
    expect(save(base("stat", { parts: [num(2)] }), base("stat", { parts: [dice(1, 6)] }))).toBe("ok");
  });
  const SK = (eff: object[], o: object = {}) => readSkill("sk", "둘러앉기", { eff, cnt: "inf", cost: "bar", costB: "men", costN: 5, ...o }, "a");
  const room = ["a", "b", "c", "d"];
  const all = () => map(...room.map((x) => sheet(x)));
  it("고른 사람마다 온전히 · 비용은 한 번 · 덜 골라도 되고 나도 돼요 · 아무도 안 고르면 안 써져요", () => {
    const d = SK([picks()]);
    expect(skillAims(skillEffects(d, W))).toBe(3);
    const use = (list: string[]) => castSkill(all(), { me: "a", pick: list[0] ?? null, picks: list, room }, d, 0, kitOf(), NOW);
    const got = use(["a", "c"]);
    expect(got.ok && room.map((x) => got.all.get(x)!.bars.hp)).toEqual([55, 50, 55, 50]);
    expect(got.ok && [got.all.get("a")!.bars.men, got.changes.filter((c) => c.t !== "bond").length]).toEqual([45, 2]);
    expect(use(["b"]).ok).toBe(true);
    expect(use([])).toEqual({ ok: false, why: "need_target" });
    // 한 사람은 이미 가득이어도 나머지에게는 걸려요 · 모두 가득이면 안 써요
    const full = { bars: { hp: 100, pol: 0, men: 100 } };
    const part = castSkill(map(sheet("a"), sheet("b", full), sheet("c")), { me: "a", pick: "b", picks: ["b", "c"], room }, d, 0, kitOf(), NOW);
    expect(part.ok && part.changes.filter((c) => c.t !== "bond").map((c) => c.who)).toEqual(["c"]);
    expect(castSkill(map(sheet("a"), sheet("b", full)), { me: "a", pick: "b", picks: ["b"], room }, d, 0, kitOf(), NOW)).toEqual({ ok: false, why: "no_change" });
  });
  it("주사위는 사람마다 따로 · 유대는 나와 고른 사람들 하나하나 · 겹도 사람마다", () => {
    let i = 0;
    const kit = kitOf({ roll: () => [3, 6][i++ % 2]! });
    const got = castSkill(all(), { me: "a", pick: "b", picks: ["b", "c"], room }, SK([picks({ parts: [dice(1, 6)] })]), 0, kit, NOW);
    expect(got.ok && [got.all.get("b")!.bars.hp, got.all.get("c")!.bars.hp]).toEqual([53, 56]);
    const bond = castSkill(all(), { me: "a", pick: "a", picks: ["a", "b", "c"], room }, SK([base("bond", { tg: "picks", tgN: 3 })]), 0, kitOf(), NOW);
    expect(bond.ok && [bond.all.get("a")!.bonds, bond.all.get("b")!.bonds]).toEqual([{ b: 5, c: 5 }, { a: 5 }]);
    let m = all();
    for (const list of [["b"], ["b", "c"], ["b"]]) { const g = castSkill(m, { me: "a", pick: list[0]!, picks: list, room }, SK([base("stat", { tg: "picks", tgN: 3 })], { stack: 2 }), 0, kitOf(), NOW); if (g.ok) m = g.all; }
    expect([m.get("b")!.fx.length, m.get("c")!.fx.length, m.get("a")!.fx.length]).toEqual([2, 1, 0]);
  });
  it("적이 대상인 것은 아무에게도 안 걸려요(전투가 생기기 전 — 아군 전원에게 새지 않게)", () => {
    const c = { me: "a", pick: "b", picks: ["b", "c"], room };
    expect((["me", "pick", "picks", "room", "pet", "foe1", "foeN", "foes"] as const).map((t) => aimed(t, c))).toEqual([["a"], ["b"], ["b", "c"], room, [], [], [], []]);
    expect(applyEffects([base("hp", { tg: "foes", parts: [num(-30)] }) as Effect], all(), c, { ctx: "skill", from: "x", ref: null }, kitOf(), NOW).changes).toEqual([]);
    expect(isFoe("foeN") && !isFoe("picks")).toBe(true);
  });
  it("글: 몇 명까지인지", () => {
    expect([effectText(picks() as Effect, RULES, () => ""), effectText(base("hp", { tg: "foeN", tgN: 2, parts: [num(-5)] }) as Effect, RULES, () => "")]).toEqual(["체력 +5 · 고른 여러 명 (3명까지)", "체력 −5 · 고른 적 2마리"]);
  });
});

describe("스킬의 갈래(M4 · M5 · S3)", () => {
  const kind = (eff: object[], cnt = "inf") => skillKind({ cnt: cnt as "inf", use: "any" }, eff as Effect[]);
  it("읽는 곳이 아직 없는 효과가 하나라도 있으면 '아직 안 됨' — 전투용과 갈라요", () => {
    for (const k of SKILL_KEYS) {
      // 전투용은 W8-①-나 · 변이 둘은 W8-②-나부터 돼요 — 이제 종류로는 안 되는 것이 없어요
      expect(skillLater(base(k) as Effect), k).toBe(false);
      expect(kind([base("hp"), base(k)]), k).toBe(FOE_ONLY.has(k) ? "bat" : "use");
    }
    // 펫을 고르는 줄은 아직
    expect(kind([base("hp"), base("hp", { tg: "pet" })])).toBe("later");
    expect([kind([base("hp", { tg: "foe1" })]), kind([base("stun", { pick: "battle" })]), kind([base("stun")]), kind([base("hp")], "bat"), kind([base("hp", { cond: "inBat" })]), kind([base("stat", { dur: "bat" })])]).toEqual(["bat", "use", "use", "bat", "bat", "use"]);
    const d = readSkill("k", "부활", { eff: [base("revive", { tg: "pick" })], cnt: "world" }, "a");
    // 부활(W8-①-나) — 끈 세계에서는 없는 스킬과 같고, 켠 세계에서는 사망한 사람에게만
    expect(skillWhy(d, sheet("a"), 0, kitOf())).toBe("skill_none");
    const k = kitOf();
    const on = { ...k, rules: { ...k.rules, revive: "gm" as const, reviveV: 50 } } as typeof k;
    const cast = { me: "a", pick: "b", room: ["a", "b"] };
    expect(castSkill(map(sheet("a"), sheet("b")), cast, d, 0, on, NOW)).toEqual({ ok: false, why: "no_change" });
    const got = castSkill(map(sheet("a"), { ...sheet("b"), alive: false, bars: { hp: 0, pol: 0, men: 100 } }), cast, d, 0, on, NOW);
    expect(got.ok && [got.all.get("b")!.alive, got.all.get("b")!.bars.hp]).toEqual([true, 50]);
  });
  it("전투 중에는 쓸 일이 없는 효과", () => {
    expect((["craft_rate", "harvest_amt", "shop_price", "gacha_luck", "farm_slots", "roll_search", "act_refill"] as const).every(outOfBattle)).toBe(true);
    expect((["hp", "stat", "atk", "roll_flee", "roll_heal", "stun", "gauge"] as const).some(outOfBattle)).toBe(false);
  });
});

describe("덜 줄기의 빼기 = 더 빨리(M3)", () => {
  const slow = (k: EffectKey, amt: number): FxRow => ({ id: `f${amt}`, k, pick: "", amt, unit: "p", cond: "none", condP: null, condV: null, ctx: "skill", from: "저주", ref: "x", ends: "turn", left: 9, until: null, ord: 1 });
  it("오염도 · 정신력: 합이 −100%면 두 배 · 그 밑으로는 안 가요 · 반대쪽으로 움직일 때는 상관없어요", () => {
    const by = (list: FxRow[], k: "pol" | "men", n: number) => moveBar(sheet("a", { fx: list }), kitOf(), k, n).by;
    expect([by([slow("pol_slow", -50)], "pol", 10), by([slow("pol_slow", -100)], "pol", 10), by([slow("pol_slow", -80), slow("pol_slow", -81)], "pol", 10), by([slow("pol_slow", -50)], "pol", -10)]).toEqual([15, 20, 20, -10]);
    expect([by([slow("men_slow", -50)], "men", -10), by([slow("men_slow", 50), slow("men_slow", -50)], "men", -10), by([slow("men_slow", -50)], "men", 10)]).toEqual([-15, -10, 10]);
  });
  it("생존 게이지: 줄어드는 차례마다 그만큼 더", () => {
    const g = { id: "g1", n: "배고픔", start: 50, when: "turn", hours: 1, amt: 10, now: [], stay: [], fill: [] };
    const kit = (): Kit => kitOf({ live: { gauges: [g], petOn: false, pet: () => undefined, flow: NOW, dayN: 1, from: 0, mates: new Map(), far: [], petFx: new Map() } });
    const v = (fx: FxRow[]) => turnOver(sheet("a", { fx, gauges: { g1: { v: 50, t: NOW, d: 1 } } }), kit()).gauges!.g1!.v;
    expect([v([]), v([slow("gauge_slow", -50)]), v([slow("gauge_slow", -300)]), v([slow("gauge_slow", 50)])]).toEqual([40, 35, 30, 45]);
    expect(moveGauge(sheet("a", { gauges: { g1: { v: 50, t: NOW, d: 1 } } }), kit(), "g1", 5)!.to).toBe(55);
  });
});

describe("상태 칸의 겹 묶음(〈힘 +6 · 기합 ×3〉)", () => {
  const two = [base("stat", { parts: [num(2)], durN: 3 }), base("stat", { parts: [num(1)], durN: 3 })];
  const cast = (d: ReturnType<typeof readSkill>, n: number, s: Sheet) => { let m = map(s); for (let i = 0; i < n; i++) { const g = castSkill(m, { me: "a", pick: null, room: ["a"] }, d, 0, kitOf(), NOW); if (!g.ok) throw new Error(g.why); m = g.all; } return m.get("a")!; };
  const say = (s: Sheet) => fxLines(faceOf(s, kitOf(), RULES).fx).map((l) => [l.f.k, l.f.amt, BT.fxFrom(l.f.from, l.n), fxLineEnd(l, NOW)]);
  it("같은 스킬 · 같은 효과는 한 줄(값은 더하고 ×는 쓴 번) · 다른 스킬 · 아이템 · 다른 스탯은 따로", () => {
    const one = cast(readSkill("k1", "기합", { eff: two, cnt: "inf" }, "a"), 3, sheet("a"));
    expect(say(one)).toEqual([["stat", 9, "기합 ×3", "3턴"]]);
    const item: FxRow = { ...one.fx[0]!, id: "z", ctx: "item", ref: "i1", from: "기합", amt: 1, ord: 99 };
    const more = cast(readSkill("k2", "기합", { eff: [two[0]!, base("stat", { pick: "s2", parts: [num(1)] })], cnt: "inf" }, "a"), 1, { ...one, fx: [...one.fx, item, { ...item, id: "y" }] });
    expect(say(more)).toEqual([["stat", 9, "기합 ×3", "3턴"], ["stat", 1, "기합", "3턴"], ["stat", 1, "기합", "3턴"], ["stat", 2, "기합", "3턴"], ["stat", 1, "기합", "2턴"]]);
  });
  it("남은 턴이 겹마다 다르면 '1턴 ~ 3턴' · 더해서 음수면 나쁜 쪽 색 · 화면으로 나가는 것에 스킬 번호는 없어요", () => {
    const d = readSkill("sk-secret", "기합", { eff: [two[0]!], cnt: "inf" }, "a");
    const worn = { ...cast(d, 1, sheet("a")) };
    const s = cast(d, 1, { ...worn, fx: worn.fx.map((f) => ({ ...f, left: 1 })) });
    expect(say(s)).toEqual([["stat", 4, "기합 ×2", "1턴 ~ 3턴"]]);
    const face = faceOf(s, kitOf(), RULES);
    expect([JSON.stringify(face).includes("sk-secret"), face.fx.map((f) => f.cast)]).toEqual([false, [[0, 1], [0, 2]]]);
    const v = (id: string, amt: number, c: [number, number]): FxView => ({ id, k: "stat", pick: "s1", amt, unit: "n", from: "x", ends: "turn", left: 1, until: null, cast: c, good: amt >= 0, on: true });
    expect(fxLines([v("1", 2, [0, 1]), v("2", -5, [0, 2])]).map((l) => [l.f.amt, l.f.good])).toEqual([[-3, false]]);
    expect(castsOf([{ id: "1", ctx: "item", ref: "a", ord: 1 }, { id: "2", ctx: "skill", ref: null, ord: 1 }]).size).toBe(0);
  });
  it("실시간으로 온 겉도 겹을 그대로 읽고 · 모양이 틀린 줄은 빼요", () => {
    const s = cast(readSkill("k1", "기합", { eff: two, cnt: "inf" }, "a"), 2, sheet("a"));
    const face = faceOf(s, kitOf(), RULES);
    const got = readFaces(JSON.parse(JSON.stringify({ c: [{ id: "a", face, stats: s.stats, traits: s.traits }] })));
    expect(got[0]!.face.fx).toEqual(face.fx);
    const bad = JSON.parse(JSON.stringify({ c: [{ id: "a", face: { ...face, fx: [{ ...face.fx[0]!, cast: ["x", 1] }, { ...face.fx[0]!, cast: 3 }] }, stats: s.stats, traits: s.traits }] }));
    expect(readFaces(bad)[0]!.face.fx).toEqual([]);
  });
});

describe("특성의 판정 보너스 %(ⓒ)", () => {
  const t = (o: object = {}) => [{ id: "t1", n: "감각", d: "", e: "roll_search", u: "p", v: 5, ...o }];
  it("전에 저장된 것은 그대로 읽혀요(특성 목록이 처음 값으로 바뀌지 않게) · 새로 저장하면 거절하고 '고칠 것'으로 알려요", () => {
    const r = readRules({ traits: t() });
    expect([r.traits, oldPct(r.traits[0]!)]).toEqual([t(), true]);
    expect([checkRule("traits", t()), checkRule("traits", t({ u: "n" }))?.value]).toEqual([null, t({ u: "n" })]);
    expect(checkRule("traits", t({ e: "act_max" }), true), "다른 숫자 효과의 %는 전부터 틀린 값").toBeNull();
    const f = { ...RULES, traits: t() } as never;
    expect(errorsOf(f, { traits: { from: t(), to: t() } } as never, null).traits).toBe(BT.set.trait.pct);
    expect(errorsOf(f, {} as never, null).traits).toBeUndefined();
  });
});

describe("쓰는 아이템은 그대로", () => {
  it("고른 한 명 · 같은 방 전원", () => {
    const def = { id: "i", n: "붕대", cat: "c1", rar: "r1", pic: null, d: "", say: "", eff: [base("hp", { tg: "pick" })], effG: null, when: "any", slot: "", left: 5, unit: "turn", stack: 10, noSell: false, buy: null, sell: null, give: true } as unknown as ItemDef;
    const bag = [{ id: "b1", item: "i", grade: null, n: 1, left: null, until: null, slot: null, at: 0, ord: 1 }];
    const got = useItem(map(sheet("a", { bag }), sheet("b")), { me: "a", pick: "b", room: ["a", "b"] }, "b1", kitOf({ item: () => def }), NOW);
    expect(got.ok && got.all.get("b")!.bars.hp).toBe(55);
  });
  it("글과 한도", () => {
    expect([EFFECT.picks, UT.toN(3, 1), UT.set.picks(3)]).toEqual([{ min: 2, max: 99 }, "사용 대상 — 3명까지 · 지금 1명", "고른 여러 명 (3명까지)"]);
  });
});
