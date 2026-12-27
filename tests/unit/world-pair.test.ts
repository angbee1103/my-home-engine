import { describe, expect, it } from "vitest";
import { readBattleAct } from "@/lib/world/battleCard";
import { HEAL_SET_0, checkHealSet, healOpts } from "@/lib/world/battleSet";
import { effectText } from "@/lib/world/engine/skillText";
import type { Effect } from "@/lib/world/engine/types";
import { PAIR_SET_0, checkPairSet, linkOf, linked, pairSetOf, pplFits, reachOf } from "@/lib/world/pairs";
import { RULES_0 } from "@/lib/world/rules";
import { W_NOTIFY } from "@/lib/world/keys";

/** 페어 · 협동 스킬의 셈(W8-③-가 · D11-W8-3) — 이어졌나 · 설정 검사 · 행동의 모양 · 효과의 글. 문은 tests/db/world-pair.test.ts · 조합은 world-fuzz */
describe("페어 설정", () => {
  it("한 사람의 페어 수 1 ~ 3 · 처음 값은 2 · 페어끼리만 / 틀린 값은 null · 저장값이 이상하면 처음 값", () => {
    expect(PAIR_SET_0).toEqual({ n: 2, coop: "pair" });
    for (const n of [1, 2, 3]) expect(checkPairSet({ n, coop: "all" })).toEqual({ n, coop: "all" });
    for (const x of [null, [], {}, { n: 0, coop: "all" }, { n: 4, coop: "all" }, { n: "2", coop: "all" }, { n: 2, coop: "x" }, { n: 2, coop: "all", y: 1 }]) expect(checkPairSet(x)).toBeNull();
    expect([pairSetOf(null), pairSetOf({ pair: { n: 9 } }), pairSetOf({ pair: { n: 1, coop: "all" } })]).toEqual([PAIR_SET_0, PAIR_SET_0, { n: 1, coop: "all" }]);
  });
  it("회복 \"페어만\" — 저장할 수 있고, 페어를 끈 세계에서는 누구나로 봐요", () => {
    const set = checkHealSet({ ...HEAL_SET_0, hp: { ...HEAL_SET_0.hp, who: "pair" } })!;
    const hp = (pairs: boolean) => healOpts(set, RULES_0, true, false, pairs).find((h) => h.k === "hp")!.pair;
    expect([hp(true), hp(false)]).toEqual([true, undefined]);
  });
  it("페어 알림은 끌 수 없는 종류예요(내 세계 설정의 켬 · 끔 목록에 없음)", () => {
    expect((W_NOTIFY as readonly string[]).includes("w_pair")).toBe(false);
  });
});

describe("한 줄로 이어졌나(확정 2026-12-27 · D11-W8-3 2장 ③)", () => {
  const edge = (m: Record<string, number>) => (a: string, b: string) => m[`${a}${b}`] ?? m[`${b}${a}`] ?? null;
  it("둘 = 그 둘의 유대 · 셋 = 한 줄이면 됨(가장 낮은 이음) · 떨어진 사람이 있으면 안 됨", () => {
    expect(linkOf(["a", "b"], edge({ ab: 40 }))).toBe(40);
    expect(linkOf(["a", "b"], edge({}))).toBeNull();
    expect(linkOf(["a", "b", "c"], edge({ ab: 60, bc: 50 }))).toBe(50);
    // 셋이 다 이어졌으면 꼭 필요한 이음만 봐요(가장 낮은 것은 없어도 됨)
    expect(linkOf(["a", "b", "c"], edge({ ab: 60, bc: 50, ac: 10 }))).toBe(50);
    expect(linkOf(["a", "b", "c", "d"], edge({ ab: 60, cd: 50 }))).toBeNull();
    // 유대가 0이어도 이어진 것이에요(기준이 0인 스킬)
    expect(linkOf(["a", "b"], edge({ ab: 0 }))).toBe(0);
    // 부르는 차례와 상관없이 같은 답
    for (const ids of [["c", "a", "b"], ["b", "c", "a"]]) expect(linkOf(ids, edge({ ab: 60, bc: 50 }))).toBe(50);
  });
  it("화면의 고르기 — 이음 목록으로 같은 답 · 닿는 사람들 · 인원", () => {
    const links: [string, string][] = [["a", "b"], ["b", "c"], ["d", "e"]];
    expect([linked(["a", "b", "c"], links), linked(["a", "c"], links), linked(["a", "b", "d"], links)]).toEqual([true, false, false]);
    expect(reachOf("a", ["a", "b", "c", "d", "e"], links)).toEqual(["b", "c"]);
    expect([pplFits("2", 2), pplFits("2", 3), pplFits("3", 2), pplFits("3", 3), pplFits("3", 5)]).toEqual([true, false, false, true, true]);
  });
});

describe("행동의 모양 · 글", () => {
  it("협동 스킬 — 같이 쓰는 사람이 한 명은 있어야 · 겹친 번호 · 이상한 번호는 안 받아요", () => {
    expect(readBattleAct({ t: "coop", id: "c1", with: ["b"], junk: 1 })).toEqual({ t: "coop", id: "c1", with: ["b"], to: [], foes: [] });
    for (const x of [{ t: "coop", id: "c1" }, { t: "coop", id: "c1", with: [] }, { t: "coop", id: "c1", with: ["b", "b"] }, { t: "coop", id: "c 1", with: ["b"] }, { t: "coop", id: "c1", with: "b" }, { t: "coop", with: ["b"] }, { t: "coop", id: "c1", with: ["b"], foes: [1] }]) expect(readBattleAct(x), JSON.stringify(x)).toBeNull();
  });
  it("효과의 글 — 대상 나 = 함께 쓴 사람 모두 · 스탯 합 · 유대", () => {
    const e = (o: Partial<Effect>): Effect => ({ k: "hp", pick: "", tg: "me", parts: [], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
    const stat = RULES_0.stats[0]!;
    const sum = e({ parts: [{ sign: 1, kind: "stat", v: stat.id, who: "sum" }] });
    expect(effectText(sum, RULES_0, () => "", undefined, true)).toBe(`체력 +${stat.n} 합 · 함께 쓴 사람 모두`);
    expect(effectText(sum, RULES_0, () => "")).toBe(`체력 +${stat.n} 합 · 나`);
    expect(effectText(e({ parts: [{ sign: 1, kind: "dice", v: 2, m: 6 }, { sign: 1, kind: "bond", v: 0 }] }), RULES_0, () => "", undefined, true)).toBe("체력 +2d6 + 유대 · 함께 쓴 사람 모두");
  });
});
