import { describe, expect, it } from "vitest";
import { CRAFT_SET_0, FARM_SET_0, checkCraftSet, checkFarmSet, craftSetOf, farmSetOf, farmWhole, readFarm, readRecipe, recipeWhole, resizeGrades, type CraftSet, type FarmDef } from "@/lib/world/crafts";
import { effectsOf, useItem as spendItem } from "@/lib/world/engine/bag";
import { readEntry } from "@/lib/world/engine/blocks";
import { chance, craftWhy, doCraft, gradeRows, pickScore, pickWeight, plainOut, shiftBest, takeJob } from "@/lib/world/engine/craft";
import { careWait, careWhy, doCare, doClear, doPlant, doReap, dueOf, plantWhy, plotNow, plotsOf, reapWhy, slotsOf } from "@/lib/world/engine/farm";
import { payable, takeOpen } from "@/lib/world/engine/quest";
import { boardBase, newOut, press, type BChar, type Board } from "@/lib/world/engine/run";
import type { FxRow, ItemDef, Kit, PlotRow, Sheet } from "@/lib/world/engine/types";
import { LISTS_0, checkItem, methodOf } from "@/lib/world/items";
import { CRAFT, FARM } from "@/lib/world/limits";
import { readQuest } from "@/lib/world/quests";
import { ROLL_0, readSys } from "@/lib/world/rollRules";
import { RULES_0 } from "@/lib/world/rules";
import { KT, spanText } from "@/lib/world/textCraft";

/** 제작 · 키우기(W7-① · D11-W7-1) — DB 없이 엔진만. 진짜 문으로 하는 일은 tests/db/world-craft.test.ts */
const NOW = Date.UTC(2026, 11, 23, 3);
const H = 3_600_000;
const hp = (v: number) => ({ k: "hp", pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v }], min: null, max: null, unit: "n", dur: "now", cond: "none" }) as never;
const item = (id: string, n: string, o: Partial<ItemDef> = {}): ItemDef => ({ id, n, cat: "c1", rar: "r1", pic: null, d: "", say: "", eff: [], effG: null, when: "any", slot: "", left: 1, unit: "turn", stack: 10, noSell: false, buy: null, sell: null, give: true, ...o });
const ITEMS = [
  item("flour", "밀가루", { cat: "c3" }), item("mush", "버섯", { cat: "c3" }), item("dump", "만두", { effG: [[hp(5)], [hp(15)], [hp(30)]] }), item("soup", "수프"), item("gold", "금만두"), item("burnt", "탄 반죽"),
  item("seed", "씨감자", { cat: "c3" }), item("potato", "감자"), item("chick", "병아리", { cat: "c3" }), item("egg", "달걀"), item("rare", "붉은 약초"),
  item("book", "요리책", { cat: "c5", eff: [{ k: "learn_recipe", pick: "soup", tg: "me", parts: [], min: null, max: null, unit: "n", dur: "now", cond: "none" } as never] }),
];
const RECIPES = [
  readRecipe("dump", "만두 빚기", { gm: "world", g0: "dump", g1: "dump", g2: "dump", gN: 2, fail: "burnt", mats: [{ i: "flour", c: 2 }, { i: "mush", c: 1 }], stat: "s1", succ: 8, okT: "김이 난다", ngT: "터졌다" }),
  readRecipe("soup", "수프", { gm: "own", own: [{ n: "묽음", p: 50, i: "soup" }, { n: "특별", p: 50, i: "gold" }], gN: 1, mats: [{ i: "mush", c: 1 }], know: "learn", stat: "s1", succ: 5 }),
  readRecipe("dry", "말리기", { gm: "none", res: "mush", resN: 3, mats: [{ i: "mush", c: 2 }], stat: "s1", succ: 1, time: "min", mins: 30 }),
  readRecipe("fac", "두드리기", { gm: "none", res: "gold", mats: [{ i: "mush", c: 1 }], where: "fac", fac: "bench", facLv: 2, succ: 1 }),
];
const FARMS = [
  readFarm("potato", "감자", { fk: "crop", seed: "seed", stages: [{ n: "싹", h: 2 }, { n: "줄기", h: 3 }], care: true, careN: "물 주기", careH: 1, careB: "amt", careV: 2, yield: [{ i: "potato", a: 2, b: 2, w: 1 }], after: "regrow", regN: 1 }),
  readFarm("herb", "약초", { fk: "crop", seed: "seed", stages: [{ n: "모종", h: 1 }], care: true, careN: "잎 닦기", careH: 1, careB: "chk", careV: 3, hchk: true, hs: "s1", hv: 10, ymode: "one", yield: [{ i: "potato", a: 5, b: 5, w: 1 }, { i: "rare", a: 1, b: 1, w: 9 }], failY: "half", after: "gone" }),
  readFarm("hen", "닭", { fk: "ani", seed: "chick", stages: [{ n: "병아리", h: 1 }], yield: [{ i: "egg", a: 1, b: 1, w: 1 }], after: "prod", prodH: 12 }),
  readFarm("pump", "호박", { fk: "crop", seed: "seed", where: "fac", fac: "bench", stages: [{ n: "싹", h: 1 }], yield: [{ i: "potato", a: 1, b: 1, w: 1 }] }),
];
const RULES = { ...RULES_0, stats: [{ id: "s1", n: "손재주", d: "" }], traits: [] as typeof RULES_0.traits };
const ON: CraftSet = { ...CRAFT_SET_0, craftOn: true };
/** 굴림을 차례대로 — 주사위(1D10)와 확률(1 ~ 10000)을 섞어 넘겨요 */
function kitOf(o: Partial<Kit> = {}, rolls: number[] = []): Kit {
  let n = 0;
  const left = [...rolls];
  return {
    rules: RULES, item: (id) => ITEMS.find((i) => i.id === id), method: (c) => methodOf(LISTS_0, c), now: NOW, roll: (_a, m) => (left.length ? left.shift()! : m), id: () => `id-${++n}`, battle: false,
    recipe: (id) => RECIPES.find((r) => r.id === id), farm: (id) => FARMS.find((f) => f.id === id), craft: ON, plots: FARM_SET_0, questOn: true, today: "r:2026-12-23", actAt: "r:2026-12-23", ...o,
  };
}
const row = (id: string, it: string, n: number, o: object = {}) => ({ id, item: it, grade: null, n, left: null, until: null, slot: null, at: 0, ord: Number(id.replace(/\D/g, "")) || 1, ...o });
const sheet = (o: Partial<Sheet> = {}): Sheet => ({ id: "a", name: "하나", alive: true, stats: { s1: 3 }, traits: {}, bars: { hp: 50, pol: 0, men: 100 }, money: 0, bag: [], fx: [], held: {}, claims: [], ...o });
const ch = (id: string): BChar => ({ id, name: "하나", owner: `u-${id}`, alive: true, busy: null });
const boardOf = (a: Partial<Sheet> = {}, o: Partial<Board> = {}): Board => ({
  room: "r1", sysName: "시스템", chars: [ch("a")], sheets: new Map([["a", sheet(a)]]), flags: { scope: new Map(), names: new Map(), on: new Set() }, coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map(),
  run: null, roll: ROLL_0, sys: readSys(null), out: newOut(), ...boardBase(), place: null, places: new Map(), ...o,
});
const fx = (k: string, amt: number, unit: "n" | "p" = "p", ends: FxRow["ends"] = "next"): FxRow => ({ id: `f-${k}`, k: k as never, pick: "", amt, unit, cond: "none", condP: null, condV: null, ctx: "item", from: "차", ref: null, ends, left: null, until: null, ord: 1 });
const me = (b: Board) => b.sheets.get("a")!;
const count = (s: Sheet, it: string) => s.bag.filter((x) => x.item === it).reduce((a, x) => a + x.n, 0);
const texts = (b: Board) => b.out.lines.map((l) => (l.scope === "gm" ? `[gm] ${l.text}` : l.scope === "chars" ? `[나] ${l.text}` : l.text));
const R = (id: string) => RECIPES.find((r) => r.id === id)!;
const F = (id: string): FarmDef => FARMS.find((f) => f.id === id)!;
const MATS = [row("b1", "flour", 5), row("b2", "mush", 5)];

describe("레시피 · 키울 것 읽기(시안 KD.rc · KD.fm 열쇠 그대로)", () => {
  it("범위를 넘는 수는 자르고 · 틀린 줄 · 겹친 재료는 버려요 · 처음 값은 시안대로", () => {
    const r = readRecipe("r", "가".repeat(40), { gm: "??", gN: 99, mats: [{ i: "x", c: 99 }, { i: "x", c: 1 }, { i: "" }, ...Array.from({ length: 9 }, (_, i) => ({ i: `m${i}`, c: 0 }))], succ: 999, time: "min", mins: 9999, own: Array.from({ length: 9 }, () => ({ n: "가나다라마바사아", p: 500, i: "x" })), okT: "나".repeat(99) });
    expect([[...r.n].length, r.gm, r.gN, r.mats[0], r.mats.length, r.succ, r.mins, r.own.length, [...r.own[0]!.n].length, r.own[0]!.p, [...r.okT].length]).toEqual([CRAFT.name, "world", 20, { i: "x", c: 20 }, 4, 100, 1440, 5, CRAFT.ownN, 100, CRAFT.say]);
    expect(readRecipe("r", "빈", null)).toMatchObject({ gm: "world", know: "start", where: "any", succ: 10, mins: 0, mats: [] });
    // 시설을 안 고른 "시설에서만"은 어디서나로
    expect(readRecipe("r", "빈", { where: "fac" }).where).toBe("any");
    const f = readFarm("f", "빈", { stages: [{ n: "싹", h: 0.3 }, { h: 999 }, { h: 1.26 }], yield: [{ i: "x", a: 5, b: 2, w: 0 }, { i: "" }], careH: 99, prodH: 0, regN: 99 });
    expect([f.stages.map((s) => s.h), f.yield, f.careH, f.prodH, f.regN, f.fk, f.after]).toEqual([[0.5, 168, 1.5], [{ i: "x", a: 5, b: 5, w: 1 }], 48, 1, 20, "crop", "gone"]);
    expect([recipeWhole(r), recipeWhole(R("dump")), recipeWhole(readRecipe("r", "x", { gm: "none", res: "a" })), farmWhole(f), farmWhole(F("hen"))]).toEqual([false, true, false, false, true]);
  });
  it("세계 설정: 처음 값 = 등급 없음 · 작물 3 · 가축 2 / 합 100 · 빈 이름 · 위로 갈수록 큼 / 끄면 안 봐요", () => {
    expect([craftSetOf(null).craftOn, farmSetOf(null)]).toEqual([false, { crop: 3, ani: 2 }]);
    const c = (o: Partial<CraftSet>) => checkCraftSet({ ...ON, ...o });
    expect([c({}), c({ craft: [60, 30, 5] }), c({ craftN: ["보통", " ", "좋음"] }), c({ craftHow: "score", craftSc: [0, 5, 5] })].map((x) => (x.ok ? "ok" : x.why))).toEqual(["ok", "sum", "names", "steps"]);
    expect([c({ craftOn: false, craft: [1, 1, 1] }).ok, c({ craft: [100] }).ok, c({ craftSc: [1, 2, 3] }).ok, checkCraftSet({ ...ON, x: 1 }).ok, checkCraftSet(null).ok]).toEqual([true, false, false, false, false]);
    expect([checkFarmSet({ crop: 0, ani: 0 }), checkFarmSet({ crop: 1, ani: 0 }), checkFarmSet({ crop: 21, ani: 0 }), checkFarmSet({ crop: 5 })]).toEqual([null, { crop: 1, ani: 0 }, null, null]);
    const five = resizeGrades(ON, 5);
    expect([five.craftN.length, five.craft, five.craftSc, resizeGrades(five, 2).craftN]).toEqual([5, [60, 30, 10, 0, 0], [0, 5, 10, 15, 20], ["보통", "좋음"]]);
    expect(craftSetOf({ ...ON, craft: [1, 2] })).toEqual(CRAFT_SET_0);
  });
  it("아이템의 '등급마다 효과 따로'는 다섯까지 · 등급 없이 얻은 것은 첫 등급 · 적힌 것보다 높으면 마지막", () => {
    const w = { stats: RULES.stats, traits: [], bars: RULES.bars };
    const got = checkItem("x", { n: "만두", cat: "c1", rar: "r1", effG: Array.from({ length: 7 }, (_, i) => [hp(i + 1)]) }, LISTS_0, w, []);
    expect(got.ok && got.value.effG!.length).toBe(5);
    const it0 = ITEMS.find((i) => i.id === "dump")!;
    expect([null, 0, 2, 4].map((g) => (effectsOf(it0, g)[0]!.parts[0] as { v: number }).v)).toEqual([5, 5, 30, 30]);
  });
});

describe("등급", () => {
  it("확률표 · 점수 구간 · 효과는 가장 좋은 등급에 더하고 낮은 등급부터 빼요(합은 그대로)", () => {
    expect([shiftBest([60, 30, 10], 5), shiftBest([60, 30, 10], 70), shiftBest([60, 30, 10], 500), shiftBest([100], 5), shiftBest([60, 30, 10], 0)]).toEqual([[55, 30, 15], [0, 20, 80], [0, 0, 100], [100], [60, 30, 10]]);
    const at = (x: number) => pickWeight({ roll: () => x }, [60, 30, 10]);
    expect([at(1), at(6000), at(6001), at(9000), at(9001), at(10000)]).toEqual([0, 0, 1, 1, 2, 2]);
    expect([pickWeight({ roll: () => 1 }, [0, 0]), pickWeight({ roll: () => 1 }, [0, 50])]).toEqual([0, 1]);
    expect([-3, 0, 4, 5, 9, 10, 99].map((m) => pickScore([0, 5, 10], m))).toEqual([0, 0, 0, 1, 1, 2, 2]);
    expect([chance({ roll: () => 1 }, 0), chance({ roll: () => 500 }, 5), chance({ roll: () => 501 }, 5)]).toEqual([false, true, false]);
  });
  it("세계에 등급이 없으면 결과는 하나 · 레시피가 정한 등급은 그대로 · 빈 등급 칸은 가까운 아래 것", () => {
    expect([gradeRows(R("dump"), CRAFT_SET_0), gradeRows(R("dump"), undefined), plainOut(R("dump"))]).toEqual([null, null, { item: "dump", n: 2 }]);
    expect(gradeRows(R("soup"), CRAFT_SET_0)!.rows.map((x) => x.n)).toEqual(["묽음", "특별"]);
    const gap = readRecipe("g", "빈칸", { gm: "world", g1: "soup", mats: [{ i: "mush", c: 1 }] });
    expect(gradeRows(gap, ON)!.rows.map((x) => x.item)).toEqual(["soup", "soup", "soup"]);
  });
});

describe("만들기", () => {
  it("성공: 재료가 빠지고 등급이 붙은 완성품 · 방 줄 · 누른 사람의 결과 글", () => {
    // 1D10 = 7(3 + 7 ≥ 8) · 등급 7000 → 둘째
    const b = boardOf({ bag: MATS });
    const res = doCraft(b, kitOf({}, [7, 7000]), R("dump"), "a");
    expect(res).toEqual({ win: true, text: "손재주 3 + 1D10 (7) = 10 ≥ 8 → 성공 · 좋음 (확률표). 김이 난다" });
    expect([count(me(b), "flour"), count(me(b), "mush"), me(b).bag.find((x) => x.item === "dump")]).toEqual([3, 4, expect.objectContaining({ n: 2, grade: 1 })]);
    expect(texts(b)).toEqual(["하나 — 만두 2개 제작 완료 · 좋음"]);
  });
  it("실패: 재료가 전부 사라지고 '실패하면 나오는 것'이 나와요 · 재료 보존이 걸리면 전부 지키고 아무것도 안 나와요", () => {
    const b = boardOf({ bag: MATS });
    expect(doCraft(b, kitOf({}, [1]), R("dump"), "a")).toEqual({ win: false, text: "손재주 3 + 1D10 (1) = 4 < 8 → 실패. 터졌다 재료 모두 소실." });
    expect([count(me(b), "flour"), count(me(b), "mush"), count(me(b), "burnt")]).toEqual([3, 4, 1]);
    expect(texts(b)).toEqual(["하나 — 제작 실패 · 재료 모두 소실 (만두 빚기) · 탄 반죽 획득"]);
    const k = boardOf({ bag: MATS, fx: [fx("mat_keep", 30)] });
    expect(doCraft(k, kitOf({}, [1, 3000]), R("dump"), "a").text).toContain("재료 유지");
    expect([count(me(k), "flour"), count(me(k), "burnt"), me(k).fx]).toEqual([5, 0, []]);
    const n = boardOf({ bag: MATS, fx: [fx("mat_keep", 30)] });
    doCraft(n, kitOf({}, [1, 3001]), R("dump"), "a");
    expect(count(me(n), "flour")).toBe(3);
  });
  it("효과: 성공률은 실패를 성공으로 · 등급 확률 · 등급 점수 · '다음 한 번'은 만들면 없어져요", () => {
    const b = boardOf({ bag: MATS, fx: [fx("craft_rate", 100), fx("grade_prob", 50)] });
    // 1 → 실패 → 성공률 100% → 등급: 10 + 50 = 60 / 낮은 등급부터 [10, 30, 60] → 4001 = 셋째
    const res = doCraft(b, kitOf({}, [1, 1, 4001]), R("dump"), "a");
    expect([res.win, res.text.includes("성공률 효과"), me(b).bag.find((x) => x.item === "dump")!.grade, me(b).fx]).toEqual([true, true, 2, []]);
    // 점수 구간: 넘은 만큼 2 + 효과 3 = 5 → 둘째(이어지는 효과는 안 없어져요)
    const s = boardOf({ bag: MATS, fx: [fx("grade_score", 3, "n", "perm")] });
    doCraft(s, kitOf({ craft: { ...ON, craftHow: "score" } }, [7]), R("dump"), "a");
    expect([me(s).bag.find((x) => x.item === "dump")!.grade, me(s).fx.length]).toEqual([1, 1]);
  });
  it("등급마다 다른 아이템이면 물건에는 등급을 안 붙여요 · 가방이 가득하면 받을 것으로(그 사람에게만 한 줄)", () => {
    const b = boardOf({ bag: [row("b2", "mush", 5)], know: ["soup"] });
    const kit = kitOf({ rules: { ...RULES, bag: 1 } }, [9, 10_000]);
    doCraft(b, kit, R("soup"), "a");
    expect(me(b).claims).toEqual([expect.objectContaining({ item: "gold", n: 1, grade: null, src: "craft" })]);
    expect(texts(b)).toEqual(["하나 — 금만두 제작 완료 · 특별", expect.stringMatching(/^\[나\].*받을 것/)]);
  });
  it("시간이 걸리는 제작: 시작할 때 정해지고 · 다 되기 전에는 못 받고 · 받으면 줄이 없어져요 · 결과만 보이는 세계는 셈을 안 보여요", () => {
    const b = boardOf({ bag: MATS }, { roll: { ...ROLL_0, show: "res" } });
    const res = doCraft(b, kitOf({}, [5]), R("dry"), "a");
    expect(res.text).toBe('성공. 완성까지 30분 — "만드는 중" 탭에서 수령.');
    const [job] = me(b).jobs!;
    expect([job!.ends - NOW, job!.n, count(me(b), "mush")]).toEqual([30 * 60_000, 3, 3]);
    expect(texts(b)).toEqual(["하나 — 말리기 제작 시작 (30분 소요)"]);
    expect(takeJob(me(b), job!.id, kitOf())).toEqual({ ok: false, why: "job_wait" });
    expect(takeJob(me(b), "none", kitOf())).toEqual({ ok: false, why: "job_gone" });
    const later = kitOf({ now: job!.ends });
    expect(takeJob({ ...me(b), bag: [row("b9", "soup", 10)] }, job!.id, { ...later, rules: { ...RULES, bag: 1 } })).toEqual({ ok: false, why: "no_room" });
    const got = takeJob(me(b), job!.id, later);
    expect(got.ok && [count(got.s, "mush"), got.s.jobs]).toEqual([6, []]);
  });
  it("막는 차례: 안 배움 · 숨김 → 재료 → 시설 → 너무 많음 → 행동 횟수", () => {
    const s = sheet({ bag: MATS });
    const why = (id: string, x: Partial<Sheet> = {}, k: Partial<Kit> = {}) => craftWhy({ ...s, ...x }, RECIPES.find((r) => r.id === id), kitOf(k));
    expect([why("none"), why("soup"), why("soup", { know: ["soup"] }), why("dump"), why("dump", { bag: [MATS[0]!] }), why("fac")]).toEqual(["craft_gone", "craft_gone", null, null, "craft_mats", "craft_fac"]);
    expect(craftWhy(s, { ...R("dump"), hidden: true }, kitOf())).toBe("craft_gone");
    const jobs = Array.from({ length: CRAFT.jobs }, (_, i) => ({ id: `j${i}`, recipe: null, rn: "x", item: "mush", grade: null, gn: "", n: 1, at: NOW, ends: NOW }));
    expect([why("dry", { jobs }), why("dump", { jobs })]).toEqual(["craft_full", null]);
    const acts = { rules: { ...RULES, acts: { ...RULES.acts, craft: 1 } } };
    expect([why("dump", {}, acts), why("dump", { acts: { used: { craft: 1 }, at: "r:2026-12-23" } }, acts)]).toEqual([null, "act_none"]);
    const b = boardOf({ bag: MATS });
    doCraft(b, kitOf(acts, [1]), R("dump"), "a");
    expect([me(b).acts?.used.craft, texts(b).at(-1)]).toEqual([1, "[나] 행동 횟수(제작) 1 사용 · 남은 횟수 0 / 1"]);
  });
  it("재료: 장착 중 · 교환에 건 것 · 퀘스트가 잠근 것은 안 세요 · 등급이 낮은 것부터 써요", () => {
    const q = readQuest("q", "심부름", { from: "block", goals: [{ k: "give", x: "mush", c: 4 }] });
    const quests = { q: { st: "got" as const, prog: [], n: 0, day: "", via: "give" as const, inv: null, at: 0, team: "" } };
    const kit = kitOf({ quest: () => q });
    const s = sheet({ bag: MATS, quests });
    expect([payable(s, "mush", kit), craftWhy(s, R("dry"), kit), craftWhy(s, R("dump"), kit), craftWhy({ ...s, held: { b2: 1 } }, R("dump"), kit)]).toEqual([1, "craft_mats", null, "craft_mats"]);
    const g = sheet({ bag: [row("b1", "dump", 1, { grade: 2 }), row("b2", "dump", 1, { grade: 0 }), row("b3", "dump", 1)] });
    expect(takeOpen(g, "dump", 2).bag.map((x) => x.id)).toEqual(["b1"]);
  });
});

describe("레시피 배우기", () => {
  it("책 — 배우면 하나 줄고 · 이미 알면 안 바뀌고 책도 그대로", () => {
    const s = sheet({ bag: [row("b1", "book", 2)] });
    const read = (x: Sheet, k = kitOf()) => spendItem(new Map([["a", x]]), { me: "a", pick: null, room: ["a"] }, "b1", k, 0);
    const got = read(s);
    expect(got.ok && [got.all.get("a")!.know, got.all.get("a")!.bag[0]!.n, got.changes]).toEqual([["soup"], 1, [{ t: "recipe", who: "a", id: "soup", n: "수프" }]]);
    expect(read({ ...s, know: ["soup"] })).toEqual({ ok: false, why: "no_change" });
    expect(read(s, kitOf({ recipe: () => undefined }))).toEqual({ ok: false, why: "no_change" });
    expect(read(s, kitOf({ recipe: () => R("dump") }))).toEqual({ ok: false, why: "no_change" });
  });
  it("[얻기 · 레시피] — 카드 하나 · 이미 알면 GM에게만 · 없는 레시피 · 제작을 끈 세계는 GM 한 줄", () => {
    const e = (name: string) => readEntry({ id: "e1", place_id: null, name: "요리책", kind: "act", ord: 1, rev: 1, data: { blocks: [{ id: "g", t: "gain", v: { kind: "recipe", name, to: "presser" } }] } });
    const b = boardOf();
    press(b, kitOf(), e("soup"), "a");
    expect(me(b).know).toEqual(["soup"]);
    expect(b.out.lines.find((l) => l.kind === "item")).toMatchObject({ text: '하나 — 레시피 "수프" 습득', card: { act: "gain", rows: [{ n: "하나", t: '레시피 "수프"' }] } });
    press(b, kitOf(), e("soup"), "a");
    expect([b.out.lines.filter((l) => l.kind === "item").length, me(b).know, texts(b).some((t) => t.startsWith("[gm]") && t.includes("이미 습득"))]).toEqual([1, ["soup"], true]);
    const off = boardOf({}, { sys: { ...readSys(null), craft: false } });
    press(off, kitOf(), e("soup"), "a");
    press(off, kitOf(), e("none"), "a");
    expect([me(off).know, texts(off).filter((t) => t.startsWith("[gm]")).length]).toEqual([undefined, 2]);
  });
});

describe("키우기", () => {
  const plant = (id: string, o: Partial<Sheet> = {}, at = 0, k: Partial<Kit> = {}) => {
    const b = boardOf({ bag: [row("b1", "seed", 3), row("b2", "chick", 1)], ...o });
    doPlant(b, kitOf(k), F(id), "a", at);
    return b;
  };
  const plot = (b: Board): PlotRow => me(b).farm![0]!;
  it("심기 → 단계 → 다 자람: 시간은 단계마다 걸리는 시간의 합 · 씨앗 하나 · 방 줄", () => {
    const b = plant("potato");
    const p = plot(b);
    expect([p.ends - NOW, count(me(b), "seed"), texts(b)]).toEqual([5 * H, 2, ["하나 — 감자 심음"]]);
    const at = (h: number) => { const n = plotNow(p, F("potato"), NOW + h * H); return [n.stage, n.next / H, n.ripe]; };
    expect([at(0), at(1.5), at(2), at(4.5), at(5), at(500)]).toEqual([[0, 2, false], [0, 0.5, false], [1, 3, false], [1, 0.5, false], [2, 0, true], [2, 0, true]]);
    expect(texts(plant("hen"))).toEqual(["하나 — 가축 칸에 닭 넣음"]);
  });
  it("막는 것: 씨앗 · 없는 칸 · 찬 칸 · 시설 · 숨김 · 행동 횟수 / 작물 칸은 효과까지 · 가축 칸은 따로", () => {
    const s = me(plant("potato"));
    const why = (id: string, at: number, x: Partial<Sheet> = {}, k: Partial<Kit> = {}) => plantWhy({ ...s, ...x }, FARMS.find((f) => f.id === id), at, kitOf(k));
    expect([why("potato", 0), why("potato", 1), why("potato", 3), why("potato", -1), why("potato", 0.5), why("hen", 0), why("hen", 2), why("pump", 1), why("none", 1), why("potato", 1, { bag: [] })]).toEqual(["farm_full", null, "farm_slot", "farm_slot", "farm_slot", null, "farm_slot", "farm_fac", "farm_gone", "farm_seed"]);
    expect(plantWhy(s, { ...F("potato"), hidden: true }, 1, kitOf())).toBe("farm_gone");
    const plus = { fx: [fx("farm_slots", 2, "n", "perm")] };
    expect([slotsOf(s, kitOf(), "crop"), slotsOf({ ...s, ...plus }, kitOf(), "crop"), slotsOf({ ...s, ...plus }, kitOf(), "ani"), slotsOf({ ...s, fx: [fx("farm_slots", 999, "n", "perm")] }, kitOf(), "crop")]).toEqual([3, 5, 2, FARM.slots]);
    const acts = { rules: { ...RULES, acts: { ...RULES.acts, farm: 1 } } };
    expect(why("potato", 1, { acts: { used: { farm: 1 }, at: "r:2026-12-23" } }, acts)).toBe("act_none");
  });
  it("성장 시간 줄이기는 심는 순간에 정해지고 다시 자랄 때도 그대로", () => {
    const b = plant("potato", { fx: [fx("grow_fast", 50, "p", "perm")] });
    expect([plot(b).ends - NOW, plot(b).fast]).toEqual([2.5 * H, 50]);
    b.sheets.set("a", { ...me(b), fx: [] });
    const later = NOW + 3 * H;
    doReap(b, kitOf({ now: later }), F("potato"), plot(b), "a");
    expect(plot(b).ends - later).toBe(2.5 * H);
    expect(plot(plant("potato", { fx: [fx("grow_fast", 100, "p", "perm")] })).ends - NOW).toBeCloseTo(0.5 * H, -1);
  });
  it("돌보기: 심은 직후부터 간격마다 한 번 · 자라는 동안만 · 수확량에 더해지고 거두면 처음으로 · 행동 횟수를 써요(거두기는 안 씀)", () => {
    const acts = { rules: { ...RULES, acts: { ...RULES.acts, farm: 5 } } };
    const b = plant("potato", {}, 0, acts);
    const f = F("potato");
    doCare(b, kitOf(acts), f, plot(b), "a");
    expect([plot(b).care, careWhy(me(b), plot(b), f, kitOf()), careWait(plot(b), f, NOW + H / 2), careWhy(me(b), plot(b), f, kitOf({ now: NOW + H })), careWhy(me(b), plot(b), f, kitOf({ now: NOW + 5 * H }))]).toEqual([1, "farm_wait", H / 2, null, "farm_grown"]);
    expect(texts(b).at(-2)).toBe("[나] 하나 — 감자 칸 물 주기 완료");
    doCare(b, kitOf({ ...acts, now: NOW + H }), f, plot(b), "a");
    expect([reapWhy(plot(b), f, NOW + 5 * H - 1), reapWhy(plot(b), f, NOW + 5 * H)]).toEqual(["farm_young", null]);
    doReap(b, kitOf({ ...acts, now: NOW + 6 * H }), f, plot(b), "a");
    // 2개 + 돌봄 2번 × 2
    expect([count(me(b), "potato"), plot(b).care, plot(b).careAt, plot(b).got, me(b).acts?.used.farm]).toEqual([6, 0, null, 1, 3]);
    expect(texts(b).at(-1)).toBe("하나 — 감자 수확 · 감자 ×6");
    // 다시 자람 1번 → 두 번째로 거두면 사라져요
    doReap(b, kitOf({ now: NOW + 20 * H }), f, plot(b), "a");
    expect([count(me(b), "potato"), me(b).farm]).toEqual([8, []]);
  });
  it("수확 판정: 돌봄 보너스가 판정에 · 실패하면 절반 / 못 얻음 · 성공률 효과 · 가중치로 하나만", () => {
    const f = F("herb");
    const go = (rolls: number[], o: Partial<Sheet> = {}, care = 0, def: FarmDef = f) => {
      const b = plant("herb", o);
      const res = doReap(b, kitOf({ now: NOW + 2 * H }, rolls), def, { ...plot(b), care }, "a");
      return { b, res };
    };
    // 3 + 4 = 7 < 10 실패 → 가중치 1(첫째) → 5개의 절반
    const lose = go([4, 1]);
    expect([lose.res.win, lose.res.text, count(me(lose.b), "potato"), me(lose.b).farm]).toEqual([false, "손재주 3 + 1D10 (4) = 7 < 10 → 실패", 2, []]);
    expect(texts(lose.b).at(-1)).toBe("하나 — 약초 수확 · 감자 ×2 (판정 실패 · 절반)");
    // 돌봄 한 번(+3)이면 성공
    const win = go([4, 101], {}, 1);
    expect([win.res.win, win.res.text, count(me(win.b), "rare")]).toEqual([true, "손재주 3 + 1D10 (4) + 보너스 3 = 10 ≥ 10 → 성공", 1]);
    const luck = go([1, 1, 101], { fx: [fx("harvest_rate", 100)] });
    expect([luck.res.win, luck.res.text.includes("성공률 효과"), me(luck.b).fx]).toEqual([true, true, []]);
    const none = go([1], {}, 0, { ...f, failY: "none" });
    expect([count(me(none.b), "potato") + count(me(none.b), "rare"), texts(none.b).at(-1)]).toEqual([0, "하나 — 약초 수확 · 얻은 것 없음 (판정 실패)"]);
    const more = go([10, 1], { fx: [fx("harvest_amt", 4, "n")] });
    expect(count(me(more.b), "potato")).toBe(9);
    // 수확량을 빼는 효과로 0개면 실패(절반)해도 0개 — 성공했을 때보다 많이 나오지 않아요(확인 고침 2027-01-02)
    for (const rolls of [[10, 1], [4, 1]]) expect(count(me(go(rolls, { fx: [fx("harvest_amt", -99, "n")] }).b), "potato")).toBe(0);
  });
  it("생산: 며칠 두어도 한 번 치만 · 거둔 때부터 다시 N시간 · 가방이 가득하면 받을 것으로 · 비우기", () => {
    const b = plant("hen");
    const f = F("hen");
    const day3 = NOW + 72 * H;
    doReap(b, kitOf({ now: day3, rules: { ...RULES, bag: 1 } }), f, plot(b), "a");
    expect([me(b).claims.map((c) => [c.item, c.n, c.src]), plot(b).ends - day3, plotNow(plot(b), f, day3 + H)]).toEqual([[["egg", 1, "harvest"]], 12 * H, { ripe: false, stage: 1, next: 11 * H, left: 11 * H, pct: 8, making: true }]);
    expect(reapWhy(plot(b), f, day3)).toBe("farm_young");
    doClear(b, kitOf(), f, plot(b), "a");
    expect([me(b).farm, texts(b).at(-1), count(me(b), "chick")]).toEqual([[], "[나] 하나 — 닭 칸 비움", 0]);
  });
  it("딱지: 다 된 완성품 · 거둘 칸의 수와 다음에 끝나는 때(끈 시스템은 안 세요)", () => {
    const s = me(plant("potato"));
    const jobs = [{ id: "j", recipe: null, rn: "x", item: "mush", grade: null, gn: "", n: 1, at: NOW, ends: NOW + H }];
    expect(dueOf({ ...s, jobs }, NOW, { craft: true, farm: true })).toEqual({ craft: 0, farm: 0, next: NOW + H });
    expect(dueOf({ ...s, jobs }, NOW + 2 * H, { craft: true, farm: true })).toEqual({ craft: 1, farm: 0, next: NOW + 5 * H });
    expect(dueOf({ ...s, jobs }, NOW + 9 * H, { craft: false, farm: true })).toEqual({ craft: 0, farm: 1, next: null });
    expect(plotsOf({ farm: [{ ...s.farm![0]!, place: "camp" }] }, "crop")).toEqual([]);
  });
});

describe("글", () => {
  it("남은 시간 · 조사", () => {
    expect([30_000, 60_000, 60_500, 89_000, 90 * 60_000, 60 * 60_000, 26 * H, 0].map(spanText)).toEqual(["1분 안", "1분", "1분", "1분", "1시간 30분", "1시간", "1일 2시간", "곧"]);
    expect([KT.craft.foundNone("감자"), KT.craft.foundNone("붕")]).toEqual(['"감자"가 들어간 레시피 없음.', '"붕"이 들어간 레시피 없음.']);
    expect(KT.gm.had("하나", "수프")).toBe('하나 — 레시피 "수프" 이미 습득, 건너뜀');
  });
});
