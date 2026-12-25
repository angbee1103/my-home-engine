import { describe, expect, it } from "vitest";
import { fxEnd } from "@/lib/world/bagView";
import { useItem } from "@/lib/world/engine/bag";
import { applyEffects } from "@/lib/world/engine/apply";
import { buffsOf, gaugeRows, givePet, isLow, liveDue, liveFresh, moveGauge, raisePet, sleepOver, splitZero, syncPets, takeSay, turnOver, withPet } from "@/lib/world/engine/lively";
import { scoreOf } from "@/lib/world/engine/sheet";
import type { Effect, FxRow, ItemDef, Kit, LiveKit, PetRow, Sheet } from "@/lib/world/engine/types";
import { LISTS_0, methodOf } from "@/lib/world/items";
import { GAUGE, PET } from "@/lib/world/limits";
import { feedOf, fillOf, growMax, readGauge, readPet, stageAt } from "@/lib/world/pets";
import { readFaces } from "@/lib/world/live";
import { RULES_0 } from "@/lib/world/rules";
import { LV } from "@/lib/world/textPet";

/** 펫 · 생존 게이지(W7-④ · D11-W7-4) — DB 없이 셈만. 진짜 문으로 하는 일은 tests/db/world-pet.test.ts */
const NOW = Date.UTC(2026, 11, 24, 3);
const H = 3_600_000;
const statNow = (s: Sheet, kit: Kit, id: string) => scoreOf(s, kit, "stat", id);
const RULES = { ...RULES_0, stats: [{ id: "s1", n: "힘" }], traits: [] };
const SEEN = { stats: RULES.stats, traits: [], bars: RULES.bars };
const fx = (k: string, v: number, o: object = {}) => ({ k, pick: "", tg: "me", parts: v ? [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }] : [], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const item = (id: string, o: Partial<ItemDef> = {}): ItemDef => ({ id, n: id, cat: "c1", rar: "r1", pic: null, d: "", say: "", eff: [], effG: null, when: "any", slot: "", left: 5, unit: "turn", stack: 10, noSell: false, buy: null, sell: null, give: true, ...o });
const gauge = (id: string, n: string, d: object) => { const g = readGauge(id, n, d); return { ...g, ...splitZero(g.zeroE, SEEN) }; };
const G = {
  food: gauge("food", "배고픔", { start: 20, when: "turn", amt: 10, zeroE: [fx("hp", -5), fx("stat", -2, { pick: "s1", dur: "always" })], fill: [{ i: "can", v: 40 }, { i: "cat:c2", v: 5 }] }),
  warm: gauge("warm", "체온", { start: 80, when: "hour", hours: 2, amt: 30, zeroE: [fx("hp", -7)] }),
  mood: gauge("mood", "기분", { start: 50, when: "day", amt: 20 }),
  wood: gauge("wood", "땔감", { start: 25, when: "sleep", amt: 25, zeroE: [fx("hp", -1)] }),
};
const DOG = readPet("dog", "강아지", { hp: 10, buff: [fx("stat", 1, { pick: "s1", dur: "always" })], byS: true, withN: 4, stages: [{ n: "어른", a: 8, buff: [fx("stat", 3, { pick: "s1", dur: "always" })] }, { n: "새끼", a: 2, buff: [fx("stat", 2, { pick: "s1", dur: "always" })] }], hunger: { when: "hour", every: 1, amt: 3 }, feeds: [{ item: "cat:c1", hp: 1, grow: 1 }, { item: "bone", hp: 5, grow: 3 }] });
const CAT = readPet("cat", "고양이", { hp: 10, hunger: { when: "day", amt: 4 } });
let ids = 0;
const kitOf = (o: Partial<LiveKit> = {}): Kit => ({
  rules: RULES, item: (id: string) => [item("can"), item("bone"), item("tea", { cat: "c2" })].find((i) => i.id === id), method: (c: string) => methodOf(LISTS_0, c), now: NOW, roll: (_n: number, m: number) => m, id: () => `id-${++ids}`, battle: false,
  live: { gauges: Object.values(G), petOn: true, pet: (id: string) => [DOG, CAT].find((p) => p.id === id), flow: NOW, dayN: 3, from: 0, mates: new Map(), far: [], petFx: new Map(), ...o },
}) as unknown as Kit;
const sheet = (o: Partial<Sheet> = {}): Sheet => ({ id: "a", name: "가온", alive: true, stats: { s1: 5 }, traits: {}, bars: { hp: 50, pol: 0, men: 100 }, money: 0, bag: [], fx: [], held: {}, claims: [], ...o });
const at = (v: number, h = 0, d = 3) => ({ v, t: NOW - h * H, d });
const V = (s: Sheet) => Object.fromEntries(Object.entries(s.gauges ?? {}).map(([k, g]) => [k, g.v]));
const petRow = (o: Partial<PetRow> = {}): PetRow => ({ id: "p", pet: "dog", name: "", hp: 10, grow: 0, buff: null, at: NOW, t: NOW, d: 3, low: false, note: null, alertT: null, alertD: null, ...o });

describe("목록 줄 읽기", () => {
  it("틀린 값은 처음 값 · 넘는 수는 잘라요 · 겹친 줄과 모르는 모양은 버려요", () => {
    expect(readGauge("g", "가".repeat(20), { start: 999, when: "week", hours: 0, amt: -3, fill: [{ i: "a", v: 500 }, { i: "a", v: 1 }, { i: "<b>", v: 1 }, null] })).toEqual({ id: "g", n: "가".repeat(GAUGE.name), start: 100, when: "turn", hours: 1, amt: 1, zeroE: [], fill: [{ i: "a", v: 100 }] });
    const p = readPet("p", "펫", { hp: 0, role: "boss", get: "x", hunger: { when: "none", amt: 50 }, feeds: [{ item: "a", hp: 0, grow: 0 }, { item: "b", hp: 3 }], pic: "../x" });
    expect(p).toMatchObject({ hp: PET.hp.min, role: "buff", get: "reward", hunger: { when: "none", amt: 0 }, feeds: [{ item: "b", hp: 3, grow: 0 }], pic: null });
    expect([readGauge("g", "x", null).start, readPet("p", "x", "글자").stages]).toEqual([100, []]);
  });
  it("성장 단계는 기준이 낮은 것부터 · 첫 기준 전에는 단계 없음 · 아이템을 따로 고른 줄이 분류 줄보다 먼저", () => {
    expect(DOG.stages.map((s) => s.n)).toEqual(["새끼", "어른"]);
    expect([0, 1, 2, 7, 8, 99].map((g) => stageAt(DOG, g))).toEqual([-1, -1, 0, 0, 1, 1]);
    expect([growMax(DOG), growMax(CAT)]).toEqual([8, 0]);
    expect([feedOf(DOG, { id: "bone", cat: "c1" })!.hp, feedOf(DOG, { id: "can", cat: "c1" })!.hp, feedOf(DOG, { id: "tea", cat: "c2" })]).toEqual([5, 1, undefined]);
    expect([fillOf(G.food, { id: "can", cat: "c1" }), fillOf(G.food, { id: "tea", cat: "c2" }), fillOf(G.food, { id: "bone", cat: "c1" })]).toEqual([40, 5, 0]);
  });
});

describe("생존 게이지의 셈", () => {
  it("턴마다: 0이 되면 효과 · 0인 동안 차례마다 또 · 줄은 모아 두었다가 한 번에", () => {
    const kit = kitOf();
    let s = sheet({ gauges: { food: at(20) } });
    s = turnOver(s, kit);
    expect([V(s).food, s.bars.hp, s.gsay ?? ""]).toEqual([10, 50, ""]);
    s = turnOver(turnOver(s, kit), kit);
    expect([V(s).food, s.bars.hp]).toEqual([0, 40]);
    const got = takeSay(s);
    expect([got.text, got.s.gsay]).toEqual(["배고픔이 0이 됐어요 · 체력 −5 (45 / 100) · 배고픔 0 · 체력 −5 (40 / 100)", ""]);
    // 사망한 캐릭터는 안 줄어요
    expect(turnOver(sheet({ alive: false, gauges: { food: at(20) } }), kit).gauges!.food!.v).toBe(20);
  });
  it("실제 시간: 밀린 차례만큼 · 남은 시간은 이어서 · 며칠 치도 한 줄로 · 이 앞은 안 세는 때(from)", () => {
    const s = liveFresh(sheet({ gauges: { food: at(20), warm: at(80, 5), mood: at(50), wood: at(25) } }), kitOf());
    expect([V(s).warm, s.gauges!.warm!.t]).toEqual([20, NOW - H]);
    expect(liveFresh(s, kitOf())).toBe(s);
    const long = liveFresh(sheet({ gauges: { food: at(20), warm: at(80, 11), mood: at(50), wood: at(25) } }), kitOf());
    // 5번: 80 → 50 → 20 → 0(효과) → 0(또) → 0(또)
    expect([V(long).warm, long.bars.hp, long.gsay]).toEqual([0, 50 - 21, "체온이 0이 됐어요 · 체력 −21 (29 / 100)"]);
    expect(V(liveFresh(sheet({ gauges: { food: at(20), warm: at(80, 11), mood: at(50), wood: at(25) } }), kitOf({ from: NOW - 2 * H }))).warm).toBe(50);
    // 시계보다 앞선 자리(다른 홈의 백업)는 지금으로
    expect(liveFresh(sheet({ gauges: { food: at(20), warm: at(80, -50), mood: at(50), wood: at(25) } }), kitOf()).gauges!.warm).toEqual({ v: 80, t: NOW, d: 3 });
  });
  it("일차마다는 넘어간 수로 · 잠자기마다는 잠잘 때만 · 처음 보는 캐릭터는 시작값부터", () => {
    const kit = kitOf();
    const s = liveFresh(sheet({ gauges: { food: at(20), warm: at(80), mood: at(50, 0, 1), wood: at(25) } }), kit);
    expect([V(s).mood, s.gauges!.mood!.d]).toEqual([10, 3]);
    expect(V(liveFresh(sheet(), kit))).toEqual({ food: 20, warm: 80, mood: 50, wood: 25 });
    expect(liveFresh(sheet({ alive: false }), kit).gauges).toBeUndefined();
    const slept = sleepOver(s, kit);
    expect([V(slept).wood, V(slept).warm, slept.bars.hp]).toEqual([0, 80, 49]);
  });
  it("덜 줄기: 비율로 줄고 100%면 안 줄어요(그 게이지만)", () => {
    const slow = (amt: number, pick = "food"): FxRow => ({ id: "f", k: "gauge_slow", pick, amt, unit: "p", cond: "none", condP: null, condV: null, ctx: "item", from: "", ref: null, ends: "perm", left: null, until: null, ord: 1 });
    const after = (f: FxRow[]) => V(turnOver(sheet({ gauges: { food: at(20) }, fx: f }), kitOf())).food;
    expect([after([slow(50)]), after([slow(100)]), after([slow(80), slow(80)]), after([slow(50, "warm")])]).toEqual([15, 20, 20, 10]);
  });
  it("0인 동안 이어지는 효과는 저장하지 않고 셀 때만 — 채우면 바로 사라져요", () => {
    const kit = kitOf();
    const s = sheet({ gauges: { food: at(0) } });
    expect(gaugeRows(s, kit).map((r) => [r.id, r.k, r.amt, r.from])).toEqual([["gz:food:0", "stat", -2, "배고픔"]]);
    expect([statNow(s, kit, "s1"), s.fx]).toEqual([3, []]);
    const up = moveGauge(s, kit, "food", 5)!;
    expect([up.by, up.to, statNow(up.s, kit, "s1")]).toEqual([5, 5, 5]);
    expect([fxEnd({ id: "gz:food:0", ends: "move", left: null, until: null }, NOW), fxEnd({ id: "pet:0", ends: "move", left: null, until: null }, NOW)]).toEqual([LV.end.gauge, LV.end.pet]);
  });
  it("게이지의 0 효과가 다른 게이지를 0으로 만들어도 거기서 멈춰요(서로 끝없이 부르지 않음)", () => {
    const A = gauge("ga", "가", { start: 10, when: "turn", amt: 10, zeroE: [fx("gauge", -100, { pick: "gb" })] });
    const B = gauge("gb", "나", { start: 10, when: "sleep", amt: 10, zeroE: [fx("gauge", -100, { pick: "ga" }), fx("hp", -50)] });
    const s = turnOver(sheet({ gauges: { ga: at(10), gb: at(10) } }), kitOf({ gauges: [A, B] }));
    expect([V(s), s.bars.hp]).toEqual([{ ga: 0, gb: 0 }, 50]);
  });
  it("효과 '생존 게이지 ±': 하나만 · 모두 · 없는 게이지면 바뀐 것 없음 / 0이 되면 효과의 상태이상도 이제 돼요(W8-①-나)", () => {
    const kit = kitOf();
    const run = (pick: string, v: number) => applyEffects([fx("gauge", v, { pick }) as unknown as Effect], new Map([["a", sheet({ gauges: { food: at(20), warm: at(80), mood: at(50), wood: at(25) } })]]), { me: "a", pick: null, room: ["a"] }, { ctx: "item", from: "x", ref: null }, kit, 0);
    expect(V(run("warm", -30).all.get("a")!).warm).toBe(50);
    expect(V(run("all", 10).all.get("a")!)).toEqual({ food: 30, warm: 90, mood: 60, wood: 35 });
    expect(run("none", 10).changes).toEqual([]);
    expect(splitZero([fx("ail_add", 0, { pick: "cold" }), fx("hp", -1), "글자", null], SEEN).now.map((e) => e.k)).toEqual(["ail_add", "hp"]);
  });
  it("채우는 아이템: 다 찬 게이지면 못 써요 · 아이템의 효과와 함께 한 번에", () => {
    const kit = kitOf();
    const bag = [{ id: "b", item: "can", grade: null, n: 2, left: null, until: null, slot: null, at: 0, ord: 1 }];
    const use = (v: number) => useItem(new Map([["a", sheet({ bag, gauges: { food: at(v) } })]]), { me: "a", pick: null, room: ["a"] }, "b", kit, 0);
    const got = use(30);
    expect(got.ok && [V(got.all.get("a")!).food, got.all.get("a")!.bag[0]!.n]).toEqual([70, 1]);
    expect(use(100)).toMatchObject({ ok: false, why: "no_change" });
  });
});

describe("펫의 셈", () => {
  it("배고픔: 밀린 만큼 · 30% 아래로 내려가는 순간 한 번 알림 · 0이면 떠남 · 다음에 알릴 때", () => {
    const run = (h: number, o: Partial<PetRow> = {}) => liveFresh(sheet({ pet: petRow({ t: NOW - h * H, ...o }) }), kitOf({ gauges: [] })).pet!;
    expect([run(2).hp, run(2).low, run(2).note]).toEqual([4, false, null]);
    expect(run(3)).toMatchObject({ hp: 1, low: true, note: "low" });
    // 이미 알린 배고픔은 또 안 알려요
    expect(run(1, { hp: 5, low: true })).toMatchObject({ hp: 2, note: null });
    expect(run(9)).toMatchObject({ hp: 0, note: "dead", alertT: null });
    // 10에서 3씩: 30% 아래는 세 번째(1) — 지금부터 세 시간 뒤 / 배고픈 뒤에는 0이 되는 때
    const s = givePet(sheet(), kitOf(), DOG, "block").s.pet!;
    expect([(s.alertT! - NOW) / H, (run(3).alertT! - NOW) / H]).toEqual([3, 1]);
    expect(givePet(sheet(), kitOf(), CAT, "block").s.pet!).toMatchObject({ alertT: null, alertD: 5 });
    expect([isLow(3, 10), isLow(2, 10), isLow(30, 100), isLow(29, 100)]).toEqual([false, true, false, true]);
  });
  it("알릴 때는 늘 '그때 셈하면 정말 알릴 일이 생기는 때' — 체력 · 줄어드는 양을 바꿔 가며", () => {
    for (let hp = 1; hp <= 40; hp += 3)
      for (let amt = 1; amt <= 20; amt += 3) {
        const def = readPet("dog", "펫", { hp, hunger: { when: "hour", every: 2, amt } });
        const kit = (flow: number) => kitOf({ gauges: [], pet: () => def, flow });
        let s = givePet(sheet(), kit(NOW), def, "block").s;
        for (const want of ["low", "dead"] as const) {
          if (s.pet!.hp <= 0) break;
          const t = s.pet!.alertT!;
          const early = liveFresh(s, kit(t - 1)).pet!;
          expect(early.note === null || early.note === s.pet!.note, `${hp}/${amt} ${want}: 그 앞에는 새 일이 없음`).toBe(true);
          s = liveFresh({ ...s, pet: { ...s.pet!, note: null } }, kit(t));
          expect(s.pet!.note, `${hp}/${amt} ${want}`).toBe(s.pet!.hp <= 0 ? "dead" : want);
          s = { ...s, pet: { ...s.pet!, note: null } };
        }
        expect(s.pet!.hp).toBe(0);
      }
  });
  it("이미 있으면 〈받을 것〉에 · 떠난 펫의 자리에는 새로 · 먹이와 함께하기로 자라고 끝에서 멈춰요", () => {
    const kit = kitOf();
    const kept = givePet(sheet({ pet: petRow() }), kit, CAT, "block");
    expect([kept.kept, kept.s.pet!.pet, kept.s.claims.map((c) => [c.item, c.pet])]).toEqual([true, "dog", [["cat", true]]]);
    expect(givePet(sheet({ pet: petRow({ hp: 0 }) }), kit, CAT, "block")).toMatchObject({ kept: false, s: { pet: { pet: "cat", hp: 10 } } });
    const up = raisePet(sheet({ pet: petRow({ grow: 1, hp: 4 }) }), kit, DOG, 3, 99);
    expect([up.up, up.grow, up.hp, up.s.pet!.hp]).toEqual(["새끼", 3, 6, 10]);
    expect(raisePet(sheet({ pet: petRow({ grow: 7 }) }), kit, DOG, 50)).toMatchObject({ up: "어른", grow: 1, hp: 0 });
    expect(withPet(sheet({ pet: petRow({ grow: 6 }) }), kit)).toMatchObject({ up: "어른", n: "강아지" });
    expect([withPet(sheet({ pet: petRow({ grow: 8 }) }), kit), withPet(sheet({ pet: petRow({ pet: "cat" }) }), kit), withPet(sheet(), kit)]).toEqual([null, null, null]);
  });
  it("버프: 단계마다 · 같은 방의 고른 사람에게 · 아니면 주인에게 · 안 실은 주인의 펫도 · 전투 제외면 없음 · 이름은 안 실려요", () => {
    expect([0, 2, 8].map((g) => buffsOf(DOG, g, kitOf()).map((e) => e.parts[0]!.v))).toEqual([[1], [2], [3]]);
    expect(buffsOf({ ...DOG, role: "none" }, 8, kitOf())).toEqual([]);
    const two = () => new Map([["a", sheet({ pet: petRow({ buff: "b", name: "바둑이" }) })], ["b", sheet({ id: "b" })]]);
    const see = (o: Partial<LiveKit>, m = two()) => { const kit = kitOf(o); syncPets(kit, m); return [...m.values()].map((s) => statNow(s, kit, "s1")); };
    expect([see({ mates: new Map([["a", true]]) }), see({ mates: new Map([["a", false]]) })]).toEqual([[5, 6], [6, 5]]);
    expect(see({ far: [{ owner: "z", pet: petRow({ buff: "b", grow: 8 }) }] }, new Map([["b", sheet({ id: "b" })]]))).toEqual([8]);
    const kit = kitOf({ mates: new Map([["a", true]]) });
    expect(syncPets(kit, two())).toEqual(["b"]);
    expect(syncPets(kit, two())).toEqual([]);
    expect(JSON.stringify(kit.live!.petFx.get("b"))).not.toMatch(/바둑이|강아지|dog/);
  });
  it("밀린 것이 있나(싣기 전에 가볍게)는 진짜로 셈했을 때와 같아요", () => {
    for (let h = 0; h < 6; h += 0.5)
      for (const d of [1, 3]) {
        const s = sheet({ gauges: { food: at(20), warm: at(80, h), mood: at(50, 0, d), wood: at(25) }, pet: petRow({ t: NOW - h * H * 0.3 }) });
        const kit = kitOf();
        const cheap = liveDue(s.gauges!, kit.live!.gauges, { def: DOG, t: s.pet!.t, d: 3 }, kit.live!);
        expect(cheap, `${h}시간 · ${d}`).toBe(liveFresh(s, kit) !== s);
      }
  });
  it("실시간으로 온 겉에도 게이지가 실려요 — 모양이 틀린 줄만 빼고 · 끈 세계에는 칸이 없어요", () => {
    const face = { bars: { hp: 1 }, stats: {}, traits: {}, worn: [], fx: [], end: null };
    const news = (o: object) => readFaces({ c: [{ id: "a", face: { ...face, ...o }, stats: {}, traits: {} }] })[0]!.face;
    expect(news({ gauges: [{ id: "g", n: "체온", v: 5, more: 1 }, { id: "x", n: 3, v: 1 }, null] }).gauges).toEqual([{ id: "g", n: "체온", v: 5 }]);
    expect([news({}), news({ gauges: "x" })]).toEqual([face, face]);
  });
  it("글의 조사 — 받침에 맞게", () => {
    expect([LV.zero("체온", true, ""), LV.zero("허기", true, ""), LV.line.up("바둑이", "어른"), LV.line.up("돌", "새끼")]).toEqual(["체온이 0이 됐어요", "허기가 0이 됐어요", '"바둑이"가 어른으로 자랐어요.', '"돌"이 새끼로 자랐어요.']);
  });
});
