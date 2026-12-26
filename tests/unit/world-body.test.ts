import { describe, expect, it } from "vitest";
import { afflict } from "@/lib/world/engine/ail";
import { bodyDue, bodyRows, bodyStep, cureMut, delayMut, dies, madEnd, madFresh, madUse, mutUse, reachUse } from "@/lib/world/engine/body";
import { die, rise } from "@/lib/world/engine/death";
import { fxWorldOf } from "@/lib/world/engine/fxWorld";
import type { Kit, MindKit, Sheet } from "@/lib/world/engine/types";
import { effectOff, validEffect } from "@/lib/world/engine/valid";
import { MAD, MUT } from "@/lib/world/limits";
import { readMad, readMadSet, readReach, type MadSet } from "@/lib/world/minds";
import { readMutAsk } from "@/lib/world/mutCard";
import { RULES_0, readRules, type CharRules } from "@/lib/world/rules";
import { checkField } from "@/lib/world/input";
import { fieldsOf, errorsOf, say } from "@/features/world/set/fields";
import { leftOf } from "@/lib/world/textBody";
import type { CharFace, FaceNews, PlayChar, WorldDetail } from "@/lib/world/types";
import { faceOf } from "@/lib/world/bag";
import { withFaces } from "@/lib/world/bagView";
import { readFaces } from "@/lib/world/live";

/** 변이 · 광기 · 수치 도달 문구의 셈(W8-②-나 · D11-W8-2) — DB 없이. 진짜 문으로 하는 일은 tests/db/world-body.test.ts */
const NOW = Date.UTC(2026, 11, 26);
const H = 3_600_000;
const FX = (k: string, v: number | null, o: object = {}) => ({ k, pick: "", tg: "me", parts: v === null ? [] : [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const ALWAYS = { dur: "always" };
type Ends = Partial<Record<"hp" | "pol" | "men", object>>;
const rulesOf = (e: Ends = {}): CharRules => readRules({ bars: { hp: { on: true, n: "체력", start: 100, ...e.hp }, pol: { on: true, n: "오염도", start: 10, ...e.pol }, men: { on: true, n: "정신력", start: 80, ...e.men } } });
const MUTANT = { end: "mut", mut: "그림자", grace: 24, mutE: [FX("atk", 3, ALWAYS), FX("stat", -2, { pick: "s1", ...ALWAYS })] };
type KitOpt = { ends?: Ends; mads?: [string, object][]; reach?: [string, object][]; set?: MadSet; on?: boolean; dice?: number[]; now?: number; flow?: number };
function kitOf(o: KitOpt = {}): Kit {
  const rules = rulesOf(o.ends);
  const w = fxWorldOf(rules);
  const mads = (o.mads ?? []).map(([id, d]) => madUse(readMad(id, id, d), w));
  const mind: MindKit = { on: o.on ?? true, set: o.set ?? readMadSet(null), mads, get: (id) => mads.find((m) => m.id === id), reach: (o.reach ?? []).map(([id, d]) => reachUse(readReach(id, d)!, w)), mut: mutUse(rules.bars, w) };
  const cue = [...(o.dice ?? [])];
  let n = 0;
  return { rules, item: () => undefined, method: () => "use", now: o.now ?? NOW, roll: (_n: number, m: number) => cue.shift() ?? m, id: () => `n${++n}`, battle: false, mind, ...(o.flow !== undefined ? { live: { flow: o.flow, gauges: [], petOn: false } } : {}) } as unknown as Kit;
}
/** was = 마지막으로 본 막대 · bars = 지금 */
const sheet = (was: [number, number, number], bars: [number, number, number], o: Partial<Sheet> = {}): Sheet => {
  const of = ([hp, pol, men]: [number, number, number]) => ({ hp, pol, men });
  return { id: "a", name: "하나", alive: true, stats: { s1: 3 }, traits: {}, bars: of(bars), chk: of(was), money: 0, bag: [], fx: [], held: {}, claims: [], ...o };
};
const T = (dur: string, durN = 2, eff: object[] = []) => ({ t: "글", dur, durN, eff });

describe("끝에 닿으면", () => {
  it("처음 값: 체력만 사망 · 나머지는 아무 일 없음 — 이 칸이 없던 규칙도 그대로", () => {
    expect([RULES_0.bars.hp.end, RULES_0.bars.pol.end, RULES_0.bars.men.end]).toEqual(["death", "none", "none"]);
    const r = rulesOf();
    expect([r.bars.hp.end, r.bars.pol.end, r.bars.men.end, r.bars.pol.grace, r.bars.pol.mutE]).toEqual(["death", "none", "none", MUT.grace0, []]);
    const k = kitOf();
    const s = sheet([50, 50, 50], [50, 100, 0]);
    expect([dies(s, k), bodyStep(s, k).s.mut ?? null, bodyStep(s, k).lines]).toEqual([false, null, []]);
    expect(dies(sheet([50, 0, 50], [0, 0, 50]), k)).toBe(true);
  });
  it("오염도 · 정신력은 새로 닿을 때만 · 체력 0은 늘", () => {
    const k = kitOf({ ends: { pol: { end: "death" }, men: { end: "death" } } });
    expect([dies(sheet([50, 90, 50], [50, 100, 50]), k), dies(sheet([50, 100, 50], [50, 100, 50]), k), dies(sheet([50, 0, 5], [50, 0, 0]), k), dies(sheet([50, 0, 0], [50, 0, 0]), k), dies(sheet([0, 0, 50], [0, 0, 50]), k)]).toEqual([true, false, true, false, true]);
  });
  it("변이: 유예는 세계의 시계 · 유예가 끝나면 사망 · 이미 변이한 사람은 또 변이하지 않음", () => {
    const k = kitOf({ ends: { pol: MUTANT, men: { ...MUTANT, mut: "빈껍데기" } }, now: NOW, flow: NOW - 5 * H });
    const got = bodyStep(sheet([50, 90, 50], [50, 100, 50]), k);
    expect([got.s.mut, got.died, got.lines]).toEqual([{ bar: "pol", from: NOW - 5 * H, until: NOW + 19 * H }, false, ["[변이] 하나 — 그림자. 남은 유예 24시간."]]);
    const low = { ...got.s, bars: { ...got.s.bars, men: 0 } };
    expect(bodyStep(low, k).s.mut!.bar).toBe("pol");
    const late = kitOf({ ends: { pol: MUTANT }, flow: NOW + 19 * H });
    expect([dies(got.s, late), bodyStep(got.s, late).lines, bodyDue(got.s, late), bodyDue(got.s, k)]).toEqual([true, ["[변이] 하나 — 유예 종료."], true, false]);
  });
  it("체력의 끝이 변이면 체력 1로 · 다시 0이면 사망", () => {
    const k = kitOf({ ends: { hp: MUTANT } });
    const one = bodyStep(sheet([50, 0, 50], [0, 0, 50]), k);
    expect([one.s.bars.hp, one.s.mut!.bar, one.died]).toEqual([1, "hp", false]);
    expect(bodyStep({ ...one.s, bars: { ...one.s.bars, hp: 0 } }, k).died).toBe(true);
  });
  it("변이한 동안 효과는 셀 때만 · 사망하면 변이와 증상이 사라지고 닿은 문구는 남음 · 부활하면 끝에 닿은 수치만 시작값", () => {
    const k = kitOf({ ends: { pol: MUTANT }, mads: [["m1", T("cure", 1, [FX("stat", -1, { pick: "s1", ...ALWAYS })])]] });
    const s = sheet([50, 100, 0], [50, 100, 0], { mut: { bar: "pol", from: NOW, until: NOW + H }, mads: [{ mad: "m1", left: null, from: NOW, until: null, at: 1 }], met: ["t1"] });
    expect(bodyRows(s, k).map((r) => [r.k, r.pick, r.amt])).toEqual([["atk", "", 3], ["stat", "s1", -2], ["stat", "s1", -1]]);
    const dead = die(s);
    expect([dead.alive, dead.mut ?? null, dead.mads ?? [], dead.met]).toEqual([false, null, [], ["t1"]]);
    // 정신력의 끝은 "아무 일 없음"이라 0 그대로 — 일이 일어나는 끝만 되돌려요
    const up = rise(dead, k, 30);
    expect([up.alive, up.bars, up.chk]).toEqual([true, { hp: 30, pol: 10, men: 0 }, { hp: 30, pol: 10, men: 0 }]);
    const mid = rise({ ...dead, bars: { hp: 0, pol: 60, men: 40 } }, k, 30);
    expect(mid.bars).toEqual({ hp: 30, pol: 60, men: 40 });
  });
  it("풀기: 그 상태만 시작값 · 늦추기: 남은 유예가 72시간까지 · 유예가 끝난 사람에게는 안 됨", () => {
    const k = kitOf({ ends: { pol: MUTANT } });
    const s = sheet([50, 100, 20], [50, 100, 20], { mut: { bar: "pol", from: NOW, until: NOW + 24 * H } });
    const c = cureMut(s, k)!;
    expect([c.s.mut, c.s.bars, c.ch.map((x) => x.t)]).toEqual([null, { hp: 50, pol: 10, men: 20 }, ["mut", "bar"]]);
    expect([delayMut(s, k, 10)!.s.mut!.until - NOW, delayMut(s, k, 100)!.s.mut!.until - NOW, delayMut(delayMut(s, k, 100)!.s, k, 1)]).toEqual([34 * H, 72 * H, null]);
    const late = { ...s, mut: { ...s.mut!, until: NOW } };
    expect([cureMut(late, k), delayMut(late, k, 5), cureMut({ ...s, mut: null }, k), delayMut(s, k, -5)]).toEqual([null, null, null, null]);
    // 푼 사람이 다른 상태 때문에 곧바로 다시 변이하지 않아요
    const both = kitOf({ ends: { pol: MUTANT, men: MUTANT } });
    const x = cureMut({ ...s, bars: { hp: 50, pol: 100, men: 0 }, chk: { hp: 50, pol: 100, men: 0 } }, both)!;
    expect(bodyStep(x.s, both).s.mut ?? null).toBeNull();
  });
});

describe("광기", () => {
  const LIST: [string, object][] = [["m1", T("hour", 2)], ["m2", T("cure")], ["m3", T("turn", 2, [FX("hp", -5)])]];
  const men = (a: number, b: number) => sheet([100, 0, a], [100, 0, b]);
  it("뽑는 때 셋 — N을 지나 내려갈 때 한 번 · 0이 될 때 · 둘 다(한꺼번에 지나면 두 번)", () => {
    const n = (when: MadSet["when"], a: number, b: number) => bodyStep(men(a, b), kitOf({ mads: LIST, set: { when, n: 30 }, dice: [1, 2] })).s.mads?.length ?? 0;
    expect([n("below", 40, 30), n("below", 40, 31), n("below", 30, 5), n("below", 40, 0)]).toEqual([1, 0, 0, 1]);
    expect([n("zero", 40, 5), n("zero", 5, 0), n("zero", 0, 0)]).toEqual([0, 1, 0]);
    expect([n("both", 40, 5), n("both", 5, 0), n("both", 40, 0)]).toEqual([1, 1, 2]);
  });
  it("시스템을 껐거나 · 표가 비었거나 · 정신력을 끈 세계는 안 뽑음", () => {
    expect(bodyStep(men(40, 0), kitOf({ mads: LIST, on: false })).s.mads).toBeUndefined();
    expect(bodyStep(men(40, 0), kitOf()).s.mads).toBeUndefined();
    expect(bodyStep(men(40, 0), kitOf({ mads: LIST, ends: { men: { on: false } } })).s.mads).toBeUndefined();
  });
  it("같은 증상이 또 뽑히면 기간만 새로(한 번 바뀌는 효과는 처음만) · 정신력이 오르면 '풀 때까지'만 풀림", () => {
    const one = bodyStep(men(40, 20), kitOf({ mads: LIST, dice: [3] }));
    expect([one.s.bars.hp, one.s.mads, one.lines[0]]).toEqual([95, [{ mad: "m3", left: 2, from: NOW, until: null, at: 1 }], "[광기] 하나 — m3: 글 · 체력 −5 (95 / 100)"]);
    const less = { ...one.s, mads: [{ ...one.s.mads![0]!, left: 1 }, { mad: "m2", left: null, from: NOW, until: null, at: 2 }], chk: { hp: 95, pol: 0, men: 40 }, bars: { hp: 95, pol: 0, men: 10 } };
    const two = bodyStep(less, kitOf({ mads: LIST, dice: [3] }));
    expect([two.s.bars.hp, two.s.mads!.map((m) => [m.mad, m.left])]).toEqual([95, [["m3", 2], ["m2", null]]]);
    const up = bodyStep({ ...two.s, bars: { ...two.s.bars, men: 31 } }, kitOf({ mads: LIST }));
    expect([up.s.mads!.map((m) => m.mad), up.lines.length]).toEqual([["m3"], 1]);
  });
  it("턴 · 실제 시간으로 끝남 · 목록에서 없어진 증상은 치움", () => {
    const k = kitOf({ mads: LIST });
    const s = sheet([100, 0, 20], [100, 0, 20], { mads: [{ mad: "m3", left: 2, from: NOW, until: null, at: 1 }, { mad: "m1", left: null, from: NOW - 2 * H, until: NOW, at: 2 }, { mad: "gone", left: 1, from: NOW, until: null, at: 3 }] });
    const a = madEnd(s, k);
    expect(a.mads!.map((m) => [m.mad, m.left])).toEqual([["m3", 1], ["m1", null], ["gone", 1]]);
    expect(madEnd(a, k).mads!.map((m) => m.mad)).toEqual(["m1", "gone"]);
    const f = madFresh(s, k);
    expect([f.mads!.map((m) => m.mad), f.asay]).toEqual([["m3"], "m1 해제"]);
  });
  it("증상이 정신력을 또 깎아도 끝이 있어요(이어서 보는 것은 정한 번까지)", () => {
    const k = kitOf({ mads: [["m1", T("cure", 1, [FX("men", -1)])]], reach: Array.from({ length: 40 }, (_, i): [string, object] => [`t${i}`, { bar: "men", at: 29 - (i % 30), dir: "down", t: `${i}`, eff: [FX("men", -1)] }]) });
    const got = bodyStep(men(40, 30), k);
    expect(got.s.bars.men).toBeGreaterThanOrEqual(30 - 1 - 40);
    expect(got.lines.length).toBeLessThanOrEqual(1 + MAD.steps * 40);
  });
});

describe("수치 도달 문구", () => {
  const R: [string, object][] = [["d1", { bar: "hp", at: 30, dir: "down", t: "셋" }], ["d2", { bar: "hp", at: 60, dir: "down", t: "여섯" }], ["u1", { bar: "pol", at: 50, dir: "up", t: "오염", eff: [FX("stat", -1, { pick: "s1", ...ALWAYS }), FX("hp", -5)] }]];
  it("처음 한 번 · 여럿을 한꺼번에 지나면 지나간 차례대로 · 이어지는 효과는 넘어 있는 동안", () => {
    const k = kitOf({ reach: R, on: false });
    const a = bodyStep(sheet([100, 0, 80], [20, 0, 80]), k);
    expect([a.lines, a.s.met]).toEqual([["[체력 60] 하나 — 여섯", "[체력 30] 하나 — 셋"], ["d2", "d1"]]);
    const again = bodyStep({ ...a.s, chk: { hp: 100, pol: 0, men: 80 } }, k);
    expect(again.lines).toEqual([]);
    const p = bodyStep(sheet([100, 40, 80], [100, 50, 80]), k);
    expect([p.lines, p.s.bars.hp, bodyRows(p.s, k).map((r) => r.amt), bodyRows({ ...p.s, bars: { ...p.s.bars, pol: 49 } }, k)]).toEqual([["[오염도 50] 하나 — 오염 · 체력 −5 (95 / 100)"], 95, [-1], []]);
  });
  it("틀린 줄은 없는 줄 · 방향을 안 적으면 오염도는 올라가서 · 나머지는 내려가서", () => {
    expect([readReach("x", { bar: "no", at: 3, t: "a" }), readReach("x", { bar: "hp", at: "3", t: "a" }), readReach("x", { bar: "hp", at: 3, t: "" }), readReach("x", null)]).toEqual([null, null, null, null]);
    expect([readReach("x", { bar: "pol", at: 300, t: "a" }), readReach("x", { bar: "men", at: -3, t: "a" })]).toMatchObject([{ dir: "up", at: 100 }, { dir: "down", at: 0 }]);
  });
});

describe("읽기 · 설정 · 효과의 검사", () => {
  it("실시간 소식: 변이 · 증상이 그대로 닿고(빠지는 칸 0) 이름표도 같이 바뀜 · 틀린 모양은 버림", () => {
    const k = kitOf({ ends: { pol: MUTANT }, mads: [["m1", T("cure", 1, [FX("stat", -1, { pick: "s1", ...ALWAYS })])]] });
    const s = sheet([50, 100, 0], [50, 100, 0], { mut: { bar: "pol", from: NOW, until: NOW + H }, mads: [{ mad: "m1", left: null, from: NOW, until: null, at: 1 }] });
    const face = faceOf(s, k, k.rules as CharRules);
    const sent = JSON.parse(JSON.stringify({ c: [{ id: "a", face, stats: s.stats, traits: {}, dead: false }] })) as { c: FaceNews[] };
    const got = readFaces(sent);
    expect(got[0]!.face).toEqual(sent.c[0]!.face);
    expect([got[0]!.face.mut!.n, got[0]!.face.mads!.length]).toEqual(["그림자", 1]);
    const c = { id: "a", body: "ok", face: { ...face, mut: undefined } as CharFace } as unknown as PlayChar;
    const on = withFaces([c], new Map([["a", got[0]!]]))[0]!;
    expect(on.body).toBe("mutated");
    const off = withFaces([on], new Map([["a", { ...got[0]!, face: { ...face, mut: undefined } }]]))[0]!;
    expect(off.body).toBe("ok");
    for (const bad of [{ mut: 3 }, { mut: { n: "x" } }, { mads: [{ id: 3 }, null] }, { mads: "x" }]) expect(Object.keys(readFaces({ c: [{ ...sent.c[0], face: { ...sent.c[0]!.face, mut: undefined, mads: undefined, ...bad } }] })[0]!.face)).not.toEqual(expect.arrayContaining(["mut"]));
  });
  it("광기 표 · 뽑는 때 · 신청 카드는 무엇이 와도 바른 모양", () => {
    for (const junk of [null, 3, [], "x", { dur: 1, durN: "a", eff: "b", t: 5 }]) expect(readMad("m", "이름", junk)).toMatchObject({ n: "이름", dur: "turn", durN: MAD.durN0, eff: [] });
    expect([readMadSet(null), readMadSet({ when: "zero", n: 500 }), readMadSet({ when: "?", n: 0 })]).toEqual([{ when: "below", n: MAD.n0 }, { when: "zero", n: 99 }, { when: "below", n: 1 }]);
    for (const junk of [{}, { st: "?", party: 3 }, { me: [], party: [null, { id: 3 }, { id: "a", st: "x" }] }]) expect(readMutAsk(junk)).toMatchObject({ v: 1, t: "mutask", st: "void" });
  });
  it("변이가 없는 세계에서는 변이 풀기 · 늦추기를 못 골라요 · 변이한 동안 효과는 늘 · 나에게만", () => {
    const [plain, mu] = [fxWorldOf(rulesOf()), fxWorldOf(rulesOf({ pol: MUTANT }))];
    expect([effectOff("mut_cure", plain), effectOff("mut_delay", plain), effectOff("mut_cure", mu), effectOff("mut_delay", mu)]).toEqual([true, true, false, false]);
    const ok = (e: object) => validEffect(e, { ctx: "mut", save: true }, mu).ok;
    expect([ok(FX("atk", 1, ALWAYS)), ok(FX("atk", 1)), ok(FX("hp", 1)), ok(FX("atk", 1, { ...ALWAYS, tg: "room" })), ok(FX("stat", 1, { ...ALWAYS, pick: "no" }))]).toEqual([true, false, false, false, false]);
  });
  it("세계 설정의 칸: 틀린 끝은 저장 못 함 · 까닭과 '바뀐 것' 글", () => {
    const bars = rulesOf({ pol: MUTANT }).bars;
    const good = (o: object) => checkField("bars", { ...bars, pol: { ...bars.pol, ...o } }) !== null;
    expect([good({}), good({ mut: "" }), good({ grace: 0 }), good({ grace: 73 }), good({ end: "x" }), good({ mutE: [{ k: "nope" }] }), good({ mutE: Array(7).fill(FX("atk", 1, ALWAYS)) })]).toEqual([true, false, false, false, false, false, false]);
    expect(checkField("bars", { ...bars, hp: { ...bars.hp, end: "none" } })).toBeNull();
    const d = { design: {}, gm_side: { rules: { ...RULES_0, bars } } } as unknown as WorldDetail;
    const f = { ...fieldsOf(d) };
    const err = (o: object) => { const to = { ...bars, pol: { ...bars.pol, ...o } }; return errorsOf({ ...f, name: "n", bars: to } as never, { bars: { from: bars, to } } as never, null).bars; };
    expect([err({}), err({ mut: " " }), err({ mutE: [FX("stat", 1, { pick: "gone", ...ALWAYS })] })]).toEqual([undefined, "오염도 — 변이 이름을 써 주세요", "변이한 동안 효과를 다시 골라 주세요"]);
    expect(say("bars", bars)).toContain("끝에서 변이 그림자 24시간");
  });
  it("남은 시간의 글 · 사망한 사람에게는 상태이상도 변이도 안 걸림", () => {
    expect([leftOf(5 * H + 20 * 60_000), leftOf(H), leftOf(40 * 60_000), leftOf(10), leftOf(-5)]).toEqual(["5시간 20분", "1시간", "40분", "1분 미만", "1분 미만"]);
    const k = kitOf({ ends: { pol: MUTANT } });
    const dead = sheet([50, 90, 50], [0, 100, 50], { alive: false });
    expect([bodyStep(dead, k), afflict(dead, k, "x")]).toEqual([{ s: dead, lines: [], died: false }, null]);
  });
});
