import { describe, expect, it } from "vitest";
import { BOND_0, bondPair, bondSetOf, bondStageAt, readStage, sortStages } from "@/lib/world/bonds";
import { bondAll, bondLines, bondOf, bondTop, coopsAt, moveBond } from "@/lib/world/engine/bond";
import { ceiling, draw, drawRows, payDraw, pityLeft, pool, rates } from "@/lib/world/engine/gacha";
import { paySkill, skillKey, skillLeft, skillRows, skillWhy, useSkill as castSkill } from "@/lib/world/engine/skill";
import { scoreOf } from "@/lib/world/engine/sheet";
import { effectText } from "@/lib/world/engine/skillText";
import type { FxRow, ItemDef, Kit, Sheet } from "@/lib/world/engine/types";
import { readFlow, type GachaCard } from "@/lib/world/flowCards";
import { readGacha } from "@/lib/world/gacha";
import { LISTS_0, methodOf } from "@/lib/world/items";
import { GACHA, SKILL } from "@/lib/world/limits";
import { RULES_0 } from "@/lib/world/rules";
import { checkSkill, readCoop, readSkill, skillKind, type SkillDef } from "@/lib/world/skills";
import { UT } from "@/lib/world/textBond";

/** 유대 · 스킬 · 뽑기(W7-⑤ · D11-W7-5) — DB 없이 셈만. 진짜 문으로 하는 일은 tests/db/world-bond.test.ts */
const NOW = Date.UTC(2026, 11, 24, 3);
const RULES = { ...RULES_0, stats: [{ id: "s1", n: "힘" }, { id: "s2", n: "관찰" }], traits: [{ id: "t1", n: "의술", d: "" }], bars: { ...RULES_0.bars, men: { ...RULES_0.bars.men, on: true } } } as typeof RULES_0;
const fx = (k: string, v: number, o: object = {}) => ({ k, pick: "", tg: "me", parts: v ? [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }] : [], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const item = (id: string, rar: string, o: Partial<ItemDef> = {}): ItemDef => ({ id, n: id, cat: "c1", rar, pic: null, d: "", say: "", eff: [], effG: null, when: "any", slot: "", left: 5, unit: "turn", stack: 10, noSell: false, buy: null, sell: null, give: true, ...o });
const ITEMS = [item("a", "r1"), item("b", "r1"), item("c", "r2"), item("d", "r3", { cat: "c3" }), item("hid", "r4")];
const STAGES = sortStages([readStage("x2", "믿음", { at: 30 }), readStage("x1", "낯섦", { at: 0 }), readStage("x3", "공명", { at: 50 }), readStage("x4", "", { at: 70 })]);
const COOPS = [readCoop("c1", "등 맞대기", { bond: 30 }), readCoop("c2", "겹친 숨", { bond: 50 })];
let ids = 0;
const kitOf = (o: object = {}): Kit => ({
  rules: RULES, item: (id: string) => ITEMS.find((i) => i.id === id), method: (c: string) => methodOf(LISTS_0, c), now: NOW, roll: (_n: number, m: number) => m, id: () => `n${++ids}`, battle: false,
  bond: { on: true, set: BOND_0, stages: STAGES, coops: COOPS }, itemsOf: (c: string) => ITEMS.filter((i) => i.cat === c && i.id !== "hid"), hides: (id: string) => id === "hid", rars: LISTS_0.rars, catName: () => "소모품", ...o,
}) as unknown as Kit;
const sheet = (id: string, o: Partial<Sheet> = {}): Sheet => ({ id, name: id, alive: true, stats: { s1: 5, s2: 3 }, traits: { t1: 2 }, bars: { hp: 50, pol: 0, men: 100 }, money: 0, bag: [], fx: [], held: {}, claims: [], ...o });
const map = (...l: Sheet[]) => new Map(l.map((s) => [s.id, s]));

describe("유대", () => {
  it("설정과 단계: 틀린 값은 처음 값 · 넘는 수는 잘라요 · 단계는 낮은 것부터(이름 없는 줄은 빠짐) · 쌍은 번호가 작은 쪽이 앞", () => {
    expect(bondSetOf(null)).toEqual(BOND_0);
    expect(bondSetOf({ lists: { bond: { name: "인연", max: 5_000, upChk: "3", upBat: -4 } } })).toMatchObject({ name: "인연", max: 999, upChk: 3, upBat: 0 });
    expect(STAGES.map((s) => s.n)).toEqual(["낯섦", "믿음", "공명"]);
    expect([0, 29, 30, 50, 999].map((n) => bondStageAt(STAGES, n))).toEqual([0, 0, 1, 2, 2]);
    expect(bondStageAt([{ at: 10 }], 5)).toBe(-1);
    expect([bondPair("b", "a"), bondPair("a", "b")]).toEqual([["a", "b"], ["a", "b"]]);
  });
  it("두 사람의 값이 늘 같아요 · 0과 끝에서 멈춰요 · 단계와 협동 스킬이 바뀐 것을 알려요 · 자기 자신 · 없는 사람 · 끈 세계는 그대로", () => {
    const kit = kitOf();
    const m = map(sheet("a"), sheet("b"));
    expect(moveBond(m, kit, "a", "b", 29)).toMatchObject({ by: 29, to: 29, stage: null, open: [] });
    expect(moveBond(m, kit, "b", "a", 25)).toMatchObject({ by: 25, to: 54, stage: { n: "공명", up: true }, open: ["등 맞대기", "겹친 숨"] });
    expect([m.get("a")!.bonds, m.get("b")!.bonds]).toEqual([{ b: 54 }, { a: 54 }]);
    expect(coopsAt(kit, 49).map((c) => c.n)).toEqual(["등 맞대기"]);
    expect(moveBond(m, kit, "a", "b", 999)).toMatchObject({ by: 46, to: 100 });
    expect(moveBond(m, kit, "a", "b", 5)).toBeNull();
    expect(moveBond(m, kit, "a", "b", -500)).toMatchObject({ to: 0, stage: { n: "낯섦", up: false } });
    expect([moveBond(m, kit, "a", "a", 5), moveBond(m, kit, "a", "zz", 5)]).toEqual([null, null]);
    const off = kitOf({ bond: { on: false, set: BOND_0, stages: [], coops: [] } });
    expect([moveBond(m, off, "a", "b", 5), bondOf(sheet("a", { bonds: { b: 40 } }), "b", off)]).toEqual([null, 0]);
  });
  it("서로 모두 · 쌍이 많으면 한 줄로 묶고 단계가 바뀐 쌍은 따로 · 조건은 같은 방 사람 가운데 가장 높은 값(혼자면 안 맞음)", () => {
    const kit = kitOf();
    const m = map(...["a", "b", "c", "d"].map((x) => sheet(x)));
    const got = bondAll(m, kit, ["a", "b", "c", "d", "a", "zz"], 5);
    expect(got.length).toBe(6);
    expect(bondLines(got, (x) => x, kit)).toEqual(["a · b · c · d — 서로의 유대 +5"]);
    expect(bondLines(bondAll(map(sheet("a", { bonds: { b: 28 } }), sheet("b", { bonds: { a: 28 } })), kit, ["a", "b"], 5), (x) => x, kit)).toEqual(['a · b 유대 +5 (33) · "믿음" 달성 · 협동 스킬 "등 맞대기" 해금']);
    const s = sheet("a", { bonds: { b: 12, c: 40 } });
    expect([bondTop(s, ["a", "b"], kit), bondTop(s, ["b", "c"], kit), bondTop(s, ["a"], kit), bondTop(s, [], kit)]).toEqual([12, 40, null, null]);
    // 끈 세계에서는 0이 아니라 "모름" — "N 이하" 조건도 안 맞아요
    expect(bondTop(s, ["b"], kitOf({ bond: { on: false, set: BOND_0, stages: [], coops: [] } }))).toBeNull();
  });
});

const SK = (o: object = {}): SkillDef => readSkill("sk", "응급처치", { eff: [fx("hp", 10, { tg: "pick" })], cnt: "day", cntN: 2, cost: "bar", costB: "men", costN: 5, ...o }, "a");
describe("스킬", () => {
  const W = { stats: RULES.stats, traits: RULES.traits, bars: RULES.bars };
  const has = { item: (id: string) => id === "a" };
  it("붙이기 검사: 한 군데라도 틀리면 통째로 거절 · 모르는 칸은 떨어져요", () => {
    const ok = { n: " 응급처치 ", eff: [fx("hp", 10, { tg: "pick", evil: 1 })], cnt: "day", cntN: 2, cost: "bar", costB: "men", costN: 5, pic: "x", owner: "b" };
    const got = checkSkill(ok, W, has);
    expect(got.ok && Object.keys(got.value).sort()).toEqual(["cnt", "cntN", "cost", "costA", "costB", "costI", "costN", "eff", "n", "stack", "use"]);
    expect(got.ok && "evil" in got.value.eff[0]!).toBe(false);
    const why = (o: object) => { const r = checkSkill({ ...ok, ...o }, W, has); return r.ok ? "ok" : r.why; };
    expect([
      why({ n: "" }), why({ eff: [] }), why({ eff: Array(SKILL.eff + 1).fill(fx("hp", 1)) }), why({ eff: [fx("learn_recipe", 0)] }), why({ eff: [fx("stat", 1, { pick: "none", dur: "turn", durN: 1 })] }), why({ eff: [fx("stat", 1, { pick: "s1", dur: "always", tg: "room" })] }),
      why({ eff: [fx("stat", 1, { pick: "s1", dur: "always" }), fx("hp", 1)] }), why({ cntN: 0 }), why({ cnt: "week" }), why({ costN: 101 }), why({ cost: "item", costI: "zz" }), why({ cost: "item", costI: "a" }), why({ cost: "act", costA: "sleep" }),
    ]).toEqual(["n", "eff", "eff", "eff", "eff", "eff", "mix", "cost", "cost", "cost", "cost", "ok", "cost"]);
  });
  it("갈래: 효과 없음 · 늘 붙음 · 전투용(전투당 1회 · 전투 중에만) · 적이 대상 · 누르면 씀", () => {
    const k = (eff: object[], cnt = "inf") => skillKind({ cnt: cnt as "inf", use: "any" }, eff as never);
    expect([k([]), k([fx("stat", 1, { dur: "always" })]), k([fx("hp", 1)], "bat"), k([fx("atk", 1, { tg: "foes", dur: "turn", durN: 1 })]), k([fx("hp", 1, { cond: "inBat" })]), k([fx("hp", 1)])]).toEqual(["none", "always", "bat", "bat", "bat", "use"]);
  });
  it("쓰기: 횟수 → 비용 → 효과 · 바뀔 것이 없으면 아무것도 안 써요 · 체력 비용은 1을 남겨요", () => {
    const kit = kitOf();
    const m = map(sheet("a"), sheet("b"));
    const cast = { me: "a", pick: "b", room: ["a", "b"] };
    const got = castSkill(m, cast, SK(), 0, kit, NOW);
    expect(got.ok && [got.all.get("a")!.bars.men, got.all.get("b")!.bars.hp, got.changes.filter((c) => c.t !== "bond").length]).toEqual([95, 60, 1]);
    expect(castSkill(m, cast, SK(), 2, kit, NOW)).toEqual({ ok: false, why: "skill_cnt" });
    expect(castSkill(m, { ...cast, pick: null }, SK(), 0, kit, NOW)).toEqual({ ok: false, why: "need_target" });
    expect(castSkill(map(sheet("a"), sheet("b", { bars: { hp: 100, pol: 0, men: 100 } })), cast, SK(), 0, kit, NOW)).toEqual({ ok: false, why: "no_change" });
    expect(skillWhy(SK({ cost: "bar", costB: "hp", costN: 50 }), sheet("a"), 0, kit)).toBe("skill_cost");
    expect(paySkill(sheet("a"), SK({ cost: "bar", costB: "hp", costN: 49 }), kit)!.bars.hp).toBe(1);
    expect(paySkill(sheet("a", { bars: { hp: 50, pol: 98, men: 100 } }), SK({ cost: "bar", costB: "pol", costN: 5 }), kitOf({ rules: { ...RULES, bars: { ...RULES.bars, pol: { ...RULES.bars.pol, on: true } } } }))).toBeNull();
    expect([skillWhy(SK({ eff: [] }), sheet("a"), 0, kit), skillWhy(undefined, sheet("a"), 0, kit)]).toEqual(["skill_none", "skill_none"]);
  });
  it("횟수의 열쇠와 남은 수: 하루 · 세계 · 무제한 — 네 번째 칸이 캐릭터", () => {
    const kit = kitOf({ today: "d:3" });
    expect([skillKey(SK(), "a", kit), skillKey(SK({ cnt: "world" }), "a", kit), skillKey(SK({ cnt: "inf" }), "a", kit)]).toEqual(["k:sk:c:a:d:3", "k:sk:c:a", null]);
    expect([skillLeft(SK(), 1), skillLeft(SK({ cnt: "world" }), 0), skillLeft(SK({ cnt: "world" }), 1), skillLeft(SK({ cnt: "inf" }), 99)]).toEqual([1, 1, 0, null]);
  });
  it("늘 붙어 있는 스킬은 셀 때만 더해요 — 죽으면 없음 · 값은 원래 점수로", () => {
    const d = SK({ eff: [fx("stat", 0, { pick: "s1", dur: "always", parts: [{ sign: 1, kind: "stat", v: "s2", mul: 1, who: "me" }] })], cost: "none" });
    const s = sheet("a");
    const rows = skillRows([d], s, kitOf());
    // 스킬을 공개하지 않는 세계(처음 값)면 이름 대신 〈스킬 효과〉 · 몇 번째 스킬인지도 모르게 · 공개하면 이름(28 문서 8-9)
    expect(rows).toMatchObject([{ id: "sk:0", k: "stat", pick: "s1", amt: 3, from: "스킬 효과", ends: "perm" }]);
    const open = kitOf();
    expect(skillRows([SK(), d], s, { ...open, rules: { ...open.rules, skillOpen: true } })).toMatchObject([{ id: "sk:1:0", from: "응급처치", amt: 3 }]);
    expect(scoreOf(s, kitOf({ skillFx: new Map([["a", rows]]) }), "stat", "s1")).toBe(8);
    expect([skillRows([d], { ...s, alive: false }, kitOf()), skillRows([SK()], s, kitOf()), skillRows([], s, kitOf())]).toEqual([[], [], []]);
  });
  it("효과의 글: 무엇을 · 얼마 동안 · 누구에게", () => {
    const t = (e: object) => effectText(e as never, RULES, () => "배고픔");
    expect(t(fx("hp", 10, { tg: "pick" }))).toBe("체력 +10 · 고른 한 명");
    expect(t(fx("stat", 2, { pick: "s1", dur: "turn", durN: 3 }))).toContain("3턴 동안 · 나");
    expect(t(fx("atk", 2, { tg: "foes", dur: "turn", durN: 3 }))).toContain("적 전체");
  });
});

describe("뽑기", () => {
  const G = (o: object = {}) => readGacha("g", "상자", { rows: [{ i: "a", c: 2, w: 60 }, { i: "c", c: 1, w: 30 }, { i: "d", c: 1, w: 10 }], cost: "reward", ...o });
  const at = (list: number[]) => { let i = 0; return kitOf({ roll: (_n: number, m: number) => Math.max(1, Math.round((list[i++ % list.length] ?? 0) * m)) }); };
  it("확률표: 더해서 100 · 숨긴 것 · 없는 것은 빼고 · 분류 전체는 무엇이 들었는지 안 알려요 · 자동 가중치는 희귀도로", () => {
    expect(rates(G(), kitOf()).map((r) => [r.n, r.c, r.r, r.p])).toEqual([["a", 2, "흔함", 60], ["c", 1, "드묾", 30], ["d", 1, "귀함", 10]]);
    const mixed = rates(G({ rows: [{ i: "cat:c1", c: 1, w: 50 }, { i: "d", c: 1, w: 50 }, { i: "hid", c: 1, w: 900 }, { i: "none", c: 1, w: 900 }] }), kitOf());
    expect(mixed.map((r) => [r.n, r.r, r.p])).toEqual([["소모품 가운데 하나", "", 50], ["d", "귀함", 50]]);
    const auto = rates(G({ autoW: true }), kitOf());
    expect(auto.map((r) => r.p)).toEqual([72.46, 21.74, 5.8]);
    expect(pool(G({ rows: [{ i: "hid", c: 1, w: 1 }] }), kitOf())).toEqual([]);
  });
  it("뽑으면 가방에 · 같은 주사위면 같은 결과 · 확률의 경계", () => {
    const got = draw(sheet("a"), G(), 3, at([0.59, 0.61, 0.95]))!;
    expect(got.got.map((x) => x.it.id)).toEqual(["a", "c", "d"]);
    expect(got.s.bag.map((b) => [b.item, b.n]).sort()).toEqual([["a", 2], ["c", 1], ["d", 1]]);
    expect(draw(sheet("a"), G({ rows: [] }), 1, kitOf())).toBeNull();
  });
  it("천장: N번째는 꼭 그 희귀도 이상 · 나오면 0부터 · 표에 그 희귀도가 없으면 천장이 없는 표", () => {
    const g = G({ ceil: true, ceilN: 4, ceilR: "r3" });
    const low = at([0.01]);
    const one = draw(sheet("a"), g, 3, low)!;
    expect([one.got.map((x) => x.it.id), one.s.pity, pityLeft(g, one.s, low)]).toEqual([["a", "a", "a"], { g: 3 }, 1]);
    const two = draw(one.s, g, 1, low)!;
    expect([two.got[0]!.it.id, two.s.pity, pityLeft(g, two.s, low)]).toEqual(["d", { g: 0 }, 4]);
    expect([ceiling(G({ ceil: true, ceilN: 4, ceilR: "r4" }), low), pityLeft(G(), sheet("a"), low)]).toEqual([null, null]);
  });
  it("좋은 결과 +%: 가장 흔한 희귀도가 아닌 것의 몫만 · 다음 한 번만", () => {
    const luck: FxRow = { id: "l", k: "gacha_luck", pick: "", amt: 200, unit: "p", cond: "none", condP: null, condV: null, ctx: "item", from: "부적", ref: null, ends: "next", left: null, until: null, ord: 1 } as unknown as FxRow;
    // 60 : 90 : 30 → a는 1/3까지
    const s = sheet("a", { fx: [luck] });
    expect(draw(s, G(), 1, at([0.32]))!.got[0]!.it.id).toBe("a");
    const got = draw(s, G(), 1, at([0.35]))!;
    expect([got.got[0]!.it.id, got.s.fx]).toEqual(["c", []]);
    expect(draw(sheet("a"), G(), 1, at([0.35]))!.got[0]!.it.id).toBe("a");
  });
  it("비용: 모자라면 null · 아이템은 잠긴 것을 빼고 · 고르지 않은 아이템 비용은 공짜가 아니에요", () => {
    expect([payDraw(sheet("a", { money: 29 }), G({ cost: "coin", costN: 10 }), 3, kitOf()), payDraw(sheet("a", { money: 30 }), G({ cost: "coin", costN: 10 }), 3, kitOf())!.money]).toEqual([null, 0]);
    const bag = [{ id: "b1", item: "a", grade: null, n: 3, left: null, until: null, slot: null, at: 0, ord: 1 }];
    expect(payDraw(sheet("a", { bag }), G({ cost: "item", costI: "a", costIN: 1 }), 3, kitOf())!.bag).toEqual([]);
    expect(payDraw(sheet("a", { bag, held: { b1: 1 } }), G({ cost: "item", costI: "a", costIN: 1 }), 3, kitOf())).toBeNull();
    expect(payDraw(sheet("a", { bag }), G({ cost: "item" }), 1, kitOf())).toBeNull();
  });
  it("많이 뽑으면 같은 것끼리 묶고 희귀한 것부터 · 카드는 저장한 그대로 읽혀요(모르는 칸은 떨어짐)", () => {
    const got = draw(sheet("a"), G(), GACHA.merge + 2, at([0.1, 0.2, 0.95, 0.7]))!.got;
    const rows = drawRows(got, kitOf());
    expect([rows.map((r) => r.n), rows.reduce((a, r) => a + r.t, 0)]).toEqual([["d", "c", "a"], GACHA.merge + 2]);
    expect(drawRows(got.slice(0, 3), kitOf()).every((r) => r.t === 1)).toBe(true);
    const card: GachaCard = { v: 1, t: "gacha", st: "done", table: "g", name: "상자", n: 12, place: "", who: [{ id: "a", n: "가" }], cost: "", sure: { n: 4, r: "귀함" }, rates: rates(G(), kitOf()), rows, fx: true };
    expect(readFlow("gacha", JSON.parse(JSON.stringify({ ...card, pity: 3, left: 1 })))).toEqual(card);
    expect(readFlow("vote", card)).toBeNull();
  });
  it("글: 천장 · 확률", () => {
    expect([UT.draw.left(1, "x"), UT.draw.left(7, "x"), UT.draw.p(0.001), UT.draw.p(5.8)]).toEqual(["다음 한 번은 확정 (x)", "천장까지 7번 남음 (x)", "0.01% 미만", "5.8%"]);
  });
});
