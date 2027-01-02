import { describe, expect, it } from "vitest";
import { EFF_0, PART_0, draftOf, effectOf, effectsFor, freshEff, partKinds, targetsOf, type FxPick } from "@/lib/world/engine/effDraft";
import { EFFECT_CTX, EFFECT_KEYS, durationsOf } from "@/lib/world/engine/effects";
import { validEffect } from "@/lib/world/engine/valid";
import { effectLater } from "@/lib/world/engine/apply";
import { readAil } from "@/lib/world/ailments";
import { LISTS_0, readItem } from "@/lib/world/items";
import { LIST_KINDS, METHODS } from "@/lib/world/keys";
import { blocks, checkOne, ctxOf, fieldsOfKind, first, newData, reachName } from "@/lib/world/lists/check";
import { KINDS, LIST_NOW } from "@/lib/world/lists/kinds";
import { previewCfg, previewOf } from "@/lib/world/lists/preview";
import { at, shown, type ListBase, type Raw } from "@/lib/world/lists/spec";
import { sumOf, titleOf } from "@/lib/world/lists/sum";
import { readMad, readReach } from "@/lib/world/minds";
import { LT } from "@/lib/world/textList";
import { readGauge } from "@/lib/world/pets";
import { readSys } from "@/lib/world/rollRules";
import { readRules } from "@/lib/world/rules";
import { readCoop, readSkill } from "@/lib/world/skills";

/** 목록 관리의 칸 정의와 검사 · 큰 효과 창(W9-②-가 · D11-W9-2) */
const RULES = readRules({ v: 1, skill: true, bars: { hp: { on: true, n: "체력", start: 100 }, pol: { on: true, n: "오염도", start: 0 }, men: { on: true, n: "정신력", start: 100 } } });
const METH = METHODS.map((m, i) => ({ id: `k${i}`, n: m, m, a: "" }));
const base = (o: Partial<ListBase> = {}): ListBase => ({
  rules: RULES, lists: { ...LISTS_0, cats: METH }, sys: readSys({ gauge: true, ailment: true, madness: true, bond: true, pet: true }), crit: "x2", craft: "prob", grades: ["보통", "좋음"],
  skills: 0,
  names: { item: [["it1", "붕대", 0, "k0"], ["am1", "9mm", 0, `k${METHODS.indexOf("ammo")}`]], ailment: [["ail1", "출혈", 0]], gauge: [["g1", "허기", 0]] }, infos: [], flags: [{ id: "fl1", n: "문 열림" }], places: [{ id: "pl1", n: "다락" }], tz: ["낮", "밤"], chars: [{ id: "ch1", n: "이슬" }], ...o,
});
const c = ctxOf(base());
const hp = (o: Raw = {}) => ({ k: "hp", pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v: 5 }], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
/** 새 항목에서 꼭 적어야 하는 것만 채운 모습 */
const NEED: Record<string, Raw> = { ailment: { mark: "출" }, madness: { t: "글" }, threshold: { t: "글" }, skill: { owner: "ch1", eff: [hp()] }, coop_skill: { eff: [hp()] },
  recipe: { res: "it1", mats: [{ i: "it1", c: 1 }] }, explore: { rows: [{ kind: "item", ref: "it1", min: 1, max: 2, w: 5 }] }, gacha: { rows: [{ i: "it1", c: 1, w: 1 }] }, tracker: { inT: "긁는 소리" }, quest: { goals: [{ k: "give", x: "it1", c: 1, t: "" }] },
  farm: { seed: "it1", stages: [{ n: "싹", h: 1, t: "", p: null }], yield: [{ i: "it1", a: 1, b: 2, w: 1 }] }, ending: { body: "글" },
};
const pick: FxPick = { rules: RULES, w: c.fx, of: { ail: [{ id: "ail1", n: "출혈" }], gauge: [{ id: "g1", n: "허기" }], flag: [{ id: "fl1", n: "문" }], place: [{ id: "pl1", n: "다락" }] }, tz: ["낮"] };

describe("목록의 칸 정의", () => {
  it("핸드아웃(W10-①)만 빼고 스무 목록 — 열쇠가 겹치지 않고 · 종류는 정해진 스물한 가지 안", () => {
    expect([...LIST_NOW].sort()).toEqual(LIST_KINDS.filter((k) => k !== "handout").sort());
    for (const k of LIST_NOW) {
      expect(LIST_KINDS).toContain(k);
      const keys = fieldsOfKind(k).flatMap(({ f }) => (f.t === "note" ? [] : [f.k]));
      expect(new Set(keys).size, k).toBe(keys.length);
    }
  });
  for (const k of LIST_NOW)
    it(`${k}: 새 항목은 꼭 적을 것만 적으면 저장돼요 · 다시 검사해도 같아요`, () => {
      const d = { ...newData(k, c), ...NEED[k] };
      const got = checkOne(k, "x1", "이름", d, c);
      expect(got.faults).toEqual([]);
      const again = checkOne(k, "x1", got.n, got.d, c);
      expect([again.d, again.faults]).toEqual([got.d, []]);
      // 모르는 열쇠는 떨어져 나가요
      expect(checkOne(k, "x1", "이름", { ...d, extra: 1 }, c).d).not.toHaveProperty("extra");
    });
  it("새 항목의 처음 이름은 이름 칸에 들어가는 길이", () => {
    for (const k of LIST_NOW) if (KINDS[k]!.name) expect([...LT.fresh(k, 99)].length, k).toBeLessThanOrEqual(KINDS[k]!.name);
  });
  it("저장한 모양을 놀이 쪽 읽기 함수가 그대로 읽어요", () => {
    const of = (k: Parameters<typeof checkOne>[0], o: Raw) => checkOne(k, "x", "이름", { ...newData(k, c), ...NEED[k], ...o }, c).d;
    const same = (a: object, d: Raw, keys: string[]) => { for (const x of keys) expect((a as Raw)[x], x).toEqual(d[x]); };
    const a = of("ailment", { dur: "hour", durN: 7, auto: 20, stack: "up", stackN: 4, tick: "min", tickN: 15, eff: [hp()], cureI: [{ i: "it1" }, { i: "cat:k0" }], cureA: "쉬기", d: "설명" });
    same(readAil("x", "이름", a), a, ["mark", "d", "dur", "durN", "auto", "stack", "stackN", "tick", "tickN", "eff", "cureI", "cureA"]);
    const g = of("gauge", { start: 80, when: "hour", hours: 3, amt: 9, zeroE: [hp()], fill: [{ i: "it1", v: 40 }] });
    same(readGauge("x", "이름", g), g, ["start", "when", "hours", "amt", "zeroE", "fill"]);
    const m = of("madness", { dur: "cure", eff: [hp()] });
    same(readMad("x", "이름", m), m, ["t", "dur", "durN", "eff"]);
    const r = of("threshold", { bar: "pol", at: 60, dir: "up", eff: [hp()] });
    same(readReach("x", r)!, r, ["bar", "at", "dir", "t", "eff"]);
    const USE = ["eff", "use", "cnt", "cntN", "cost", "costB", "costI", "costA", "costN", "stack"];
    const s = of("skill", { cnt: "day", cntN: 3, cost: "item", costI: "it1", costN: 2, use: "bat", stack: 2 });
    same(readSkill("x", "이름", s, "ch1"), s, USE);
    const co = of("coop_skill", { ppl: "3", bond: 30, d: "설명", cost: "bar", costB: "men" });
    same(readCoop("x", "이름", co), co, [...USE, "d", "ppl", "bond"]);
    const it1 = of("item", { eff: [hp({ tg: "pick" })], say: "꿀꺽", buy: 100, sell: 0 });
    expect(readItem("x", "이름", it1, c.lists, c.fx, RULES.eq)).toMatchObject(it1);
  });
});

describe("검사", () => {
  const bad = (k: Parameters<typeof checkOne>[0], o: Raw, n = "이름") => checkOne(k, "x", n, { ...newData(k, c), ...NEED[k], ...o }, c).faults.map((f) => f.k);
  it("비어 있는 것은 덜 채운 항목이면 안 막고 · 틀린 값은 덜 채움이어도 막아요", () => {
    const empty = checkOne("ailment", "x", "이름", newData("ailment", c), c).faults;
    expect([empty.map((f) => f.k), blocks(empty, false).length, blocks(empty, true).length]).toEqual([["mark"], 1, 0]);
    const wrong = checkOne("ailment", "x", "이름", { ...newData("ailment", c), durN: 5000 }, c).faults;
    expect(blocks(wrong, true).map((f) => f.k)).toEqual(["durN"]);
    expect(blocks(checkOne("item", "x", "", newData("item", c), c).faults, true).map((f) => f.k), "이름은 늘 있어야 해요").toEqual(["n"]);
  });
  it("범위 · 없는 것 · 겹친 줄 · 효과", () => {
    expect(bad("item", { stack: 0 })).toEqual(["stack"]);
    expect(bad("item", { cat: "없음" })).toEqual(["cat"]);
    expect(bad("item", {}, "가".repeat(21))).toEqual(["n"]);
    expect(bad("gauge", { fill: [{ i: "it1", v: 10 }, { i: "it1", v: 20 }] })).toEqual(["fill"]);
    expect(bad("gauge", { fill: [{ i: "", v: 10 }] })).toEqual(["fill"]);
    expect(bad("ailment", { eff: [hp({ k: "ail_add", pick: "x", parts: [] })] }), "자기 자신을 다시 거는 상태이상").toEqual(["eff"]);
    expect(bad("item", { eff: [hp({ k: "flag_on", pick: "없는것", parts: [] })] })).toEqual(["eff"]);
    expect(bad("item", { eff: [hp({ k: "flag_on", pick: "fl1", parts: [] })] })).toEqual([]);
    expect(bad("skill", { cost: "item", costI: "" })).toEqual(["costI"]);
    expect(bad("skill", { eff: [hp({ k: "stat", pick: "s1", dur: "always" }), hp()] })).toEqual(["eff"]);
    // 제작 등급을 정하는 법과 안 맞는 효과는 고칠 것(저절로 바꾸지 않아요 — D11-W9-2 7장 3번)
    const g = hp({ k: "grade_score", dur: "next", durN: 1 });
    expect([bad("item", { eff: [g] }), checkOne("item", "x", "이름", { ...newData("item", c), eff: [g] }, ctxOf(base({ craft: "score" }))).faults]).toEqual([["eff"], []]);
  });
  it("쓰는 방식을 바꾸면 안 쓰는 칸은 처음 값으로 — 옛 값이 안 남아요", () => {
    const cat = (m: string) => `k${METHODS.indexOf(m as "gun")}`;
    const was = { ...newData("item", c), eff: [hp()], buy: 50, say: "꿀꺽", when: "bat" };
    const mat = checkOne("item", "x", "이름", { ...was, cat: cat("mat") }, c);
    expect([mat.faults, mat.d.eff, mat.d.say, mat.d.when, mat.d.buy]).toEqual([[], [], "", "any", 50]);
    const key = checkOne("item", "x", "이름", { ...was, cat: cat("key") }, c).d;
    expect([key.noSell, key.give, key.buy]).toEqual([true, false, null]);
    const gun = checkOne("item", "x", "이름", { ...was, cat: cat("gun"), gun: { am: ["am1"], hit: { n: 1, m: 4, add: 0 } } }, c);
    expect([gun.faults, gun.d.gun]).toEqual([[], { am: ["am1"], hit: { n: 1, m: 4, add: 0 } }]);
    expect(checkOne("item", "x", "이름", { ...was, cat: cat("gun"), gun: { am: ["it1"], hit: { n: 0, m: 0, add: 1 } } }, c).faults.map((f) => f.k), "탄환이 아닌 것").toEqual(["gun.am"]);
    expect(checkOne("item", "x", "이름", { ...gun.d, cat: cat("use") }, c).d).not.toHaveProperty("gun");
  });
  it("늘 붙어 있는 스킬은 횟수 · 비용이 없어요 · 등급마다 다른 효과 · 도달 문구의 이름", () => {
    const s = checkOne("skill", "x", "이름", { ...newData("skill", c), owner: "ch1", eff: [hp({ k: "stat", pick: "s1", dur: "always" })], cost: "item", costI: "", cnt: "day" }, c);
    expect([s.faults, s.d.cost, s.d.cnt]).toEqual([[], "none", "inf"]);
    const g = checkOne("item", "x", "이름", { ...newData("item", c), effG: [[hp()], [hp(), hp()]] }, c);
    expect([g.faults, (g.d.effG as unknown[][]).map((x) => x.length)]).toEqual([[], [1, 2]]);
    expect(reachName({ bar: "hp", at: 30, dir: "down" })).toBe("hp 30 down");
    expect(titleOf("threshold", "", { bar: "hp", at: 30, dir: "down", t: "숨이 차요" }, c)).toBe("체력 30 ↓ 숨이 차요");
    for (const k of LIST_NOW) expect(typeof sumOf(k, { ...newData(k, c), ...NEED[k] }, c), k).toBe("string");
    expect(sumOf("item", { ...newData("item", c), eff: [{ broken: true }] }, c), "모양이 깨진 효과가 있어도 화면은 멈추지 않아요").toContain("고칠 것");
  });
  it("처음 값은 모두 자기 칸의 범위 안", () => {
    for (const k of LIST_NOW) for (const { f } of fieldsOfKind(k)) if (f.t === "num" && !f.opt) expect([f.d! >= f.min, f.d! <= f.max], `${k} ${f.k}`).toEqual([true, true]);
    for (const k of LIST_NOW) for (const { f } of fieldsOfKind(k)) if (f.t !== "note" && !f.k.includes(".") && shown(f, newData(k, c), c)) expect(at(newData(k, c), f.k), `${k} ${f.k}`).toEqual(first(f, c));
    expect(KINDS.skill!.on({ rules: { ...RULES, skill: false }, sys: c.sys })).toBe(false);
  });
});

describe("큰 효과 창", () => {
  it("고를 수 있는 효과 × 대상 × 지속은 모두 검사를 지나요(자리마다)", () => {
    for (const ctx of ["item", "equip", "skill", "ail", "mad", "gauge", "reach"] as const)
      for (const when of ctx === "item" ? (["any", "bat", "out"] as const) : ([undefined] as const))
        for (const k of effectsFor(ctx, when, pick)) {
          const d = freshEff(k, ctx, when, pick);
          for (const tg of targetsOf(ctx, k, when))
            for (const dur of durationsOf(ctx, k)) {
              if (dur === "always" && tg !== "me") continue;
              if (dur === "bat" && ctx === "item" && when !== "bat") continue; // 창이 까닭을 알려 줘요
              const e = effectOf({ ...d, tg, dur, durN: "2", parts: [{ ...PART_0, v: "3" }] }, ctx);
              expect(validEffect(e, { ctx, when, save: true }, pick.w), `${ctx} ${k} ${tg} ${dur}`).toMatchObject({ ok: true });
            }
        }
  });
  it("아직 안 도는 효과(정보 · 핸드아웃)와 고를 것이 없는 효과는 안 나와요", () => {
    for (const ctx of EFFECT_CTX) for (const k of effectsFor(ctx, undefined, pick)) expect(["info_get", "handout_get", "learn_recipe", "pet_get", "favor"], `${ctx} ${k}`).not.toContain(k);
    expect(effectsFor("item", "any", pick)).toContain("flag_on");
    expect(effectsFor("ail", undefined, pick)).not.toContain("flag_on");
    for (const k of effectsFor("ail", undefined, pick)) expect(effectLater({ k, tg: "me" } as never), k).toBe(false);
    expect(effectsFor("item", "any", pick)).not.toContain("foe_ail");
    expect(effectsFor("item", "bat", pick)).toContain("foe_ail");
    const none = { ...pick, of: {} };
    expect(effectsFor("item", "any", none)).not.toContain("ail_add");
    expect(effectsFor("item", "any", { ...none, make: { ail: () => "x" } })).toContain("ail_add");
  });
  it("저장된 효과를 열었다 그대로 넣으면 같은 효과 — 조각 여섯 · 최소 최대 · 조건까지", () => {
    const raw = hp({ tg: "pick", parts: [{ sign: -1, kind: "num", v: 5 }, { sign: 1, kind: "dice", v: 2, m: 8 }, { sign: 1, kind: "stat", v: "s1", mul: 0.5, who: "tg" }, { sign: 1, kind: "bar", v: "men", who: "me" }, { sign: 1, kind: "bond", v: 0 }, { sign: -1, kind: "foes", v: 0 }], min: -10, max: 30, unit: "p", cond: "le", condP: "men", condV: 40 });
    const once = validEffect(raw, { ctx: "skill" }, c.fx);
    expect(once.ok).toBe(true);
    const back = validEffect(effectOf(draftOf(once.ok && once.value), "skill"), { ctx: "skill", save: true }, c.fx);
    expect(back).toEqual(once);
    for (const k of EFFECT_KEYS) expect(draftOf({ ...raw, k }).k).toBe(k);
    expect([effectOf(EFF_0, "item"), draftOf(null)]).toEqual([null, EFF_0]);
  });
  it("늘 붙어 있으면 주사위가 안 나오고 · 적은 숫자와 주사위만 · 비운 수치는 안 들어가요", () => {
    const d = freshEff("stat", "equip", undefined, pick);
    expect([d.dur, partKinds("equip", d).includes("dice"), partKinds("enemy", d)]).toEqual(["always", false, ["num", "dice"]]);
    expect(validEffect(effectOf(freshEff("hp", "item", "any", pick), "item"), { ctx: "item" }, c.fx).ok).toBe(false);
  });
});

describe("미리보기(시안 11-3) — 참여자에게 보일 모습", () => {
  const see = (k: Parameters<typeof previewOf>[0], n: string, o: Raw = {}) => previewOf(k, n, { ...newData(k, c), ...o }, c);
  const kv = (p: ReturnType<typeof see>) => Object.fromEntries(p.kv);
  it("새 항목(빈 칸투성이)도 깨지지 않아요", () => {
    for (const k of LIST_NOW) {
      const p = see(k, "");
      expect(p.where, k).not.toBe("");
      expect(JSON.stringify(p), k).not.toMatch(/undefined|NaN|null null/);
    }
    for (const k of ["item", "madness"] as const) expect(previewCfg(k, c).t).not.toBe("");
  });
  it("아이템 — 분류 · 희귀도 · 효과 · 겹치기 · 가격 · 사용 문구 / 총은 때릴 때 피해", () => {
    const p = see("item", "붕대", { cat: "k0", d: "감는 것", say: "감았다", eff: [hp()], stack: 10, buy: 20, sell: 8 });
    expect(p.chips[0]!.t).toBe(METHODS[0]);
    expect([p.d, p.say?.text]).toEqual(["감는 것", "감았다"]);
    expect(JSON.stringify(p.kv)).toMatch(/체력.*10.*20.*8/);
    const cat = `k${METHODS.indexOf("gun")}`;
    expect(Object.values(kv(see("item", "총", { cat, gun: { am: ["am1"], hit: { n: 0, m: 0, add: 3 } } }))).slice(0, 2)).toEqual(["9mm", "3"]);
    expect(Object.values(kv(see("item", "총", { cat, gun: { am: [], hit: { n: 1, m: 6, add: 2 } } }))).slice(0, 2)).toEqual(["없음", "2 + 1D6"]);
  });
  it("지워진 것을 가리켜도 글로 보여요 · 광기 표와 수치 도달 문구는 시스템의 말로", () => {
    expect(kv(see("ailment", "출혈", { cureI: [{ i: "gone" }] }))).toBeTruthy();
    expect(see("madness", "웃음", { t: "웃음이 멈추지 않는다" }).say?.text).toBe("웃음이 멈추지 않는다");
    expect(see("threshold", "", { bar: "hp", at: 30, t: "숨이 가쁘다" })).toMatchObject({ t: "체력 30 ↓", say: { text: "숨이 가쁘다" } });
  });
});
