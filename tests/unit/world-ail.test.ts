import { describe, expect, it } from "vitest";
import { ailViews } from "@/lib/world/bag";
import { readAil } from "@/lib/world/ailments";
import { COMBAT_SET_0, HEAL_SET_0, type CombatSet } from "@/lib/world/battleSet";
import type { BattleAct, BattleCard } from "@/lib/world/battleCard";
import { readEnemy } from "@/lib/world/enemies";
import { settleBattle } from "@/lib/world/engine/battle";
import { afflict, ailDue, ailFresh, ailUse, takeAil } from "@/lib/world/engine/ail";
import { useItem as spend } from "@/lib/world/engine/bag";
import { readEntry } from "@/lib/world/engine/blocks";
import { die, revive } from "@/lib/world/engine/death";
import { fxWorldOf } from "@/lib/world/engine/fxWorld";
import { turnOver } from "@/lib/world/engine/lively";
import { answer, boardBase, newOut, press, type BChar, type Board, type RunRes } from "@/lib/world/engine/run";
import { applyEffects } from "@/lib/world/engine/apply";
import { scoreOf } from "@/lib/world/engine/sheet";
import type { AilUse, Effect, ItemDef, Kit, Sheet } from "@/lib/world/engine/types";
import { LISTS_0, methodOf, readItem } from "@/lib/world/items";
import { readPet } from "@/lib/world/pets";
import { bondSetOf } from "@/lib/world/bonds";
import { readQuest } from "@/lib/world/quests";
import { ROLL_0, readSys } from "@/lib/world/rollRules";
import { RULES_0 } from "@/lib/world/rules";
import { readSkill, type SkillDef } from "@/lib/world/skills";

/** 상태이상의 셈 · 전투 스킬과 효과 · 싸우는 펫 · 전투의 끝(W8-①-나 · D11-W8-1b) — DB 없이 숫자 그대로. 문 · 권한 · 동시성은 tests/db/world-ail.test.ts */
const H = 3_600_000;
const NOW = Date.UTC(2026, 11, 26, 3);
const RULES = { ...RULES_0, stats: [{ id: "s1", n: "힘", d: "" }, { id: "s2", n: "민첩", d: "" }], traits: [], revive: "gm" as const, reviveV: 50, bars: { ...RULES_0.bars, hp: { ...RULES_0.bars.hp, on: true, start: 100 } } };
const num = (v: number) => [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }];
const fx = (k: string, v: number | null, o: object = {}) => ({ k, pick: "", tg: "me", parts: v === null ? [] : num(v), min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const AIL_IDS = ["bleed", "bone", "poison", "daze", "slow"];
const SEEN = fxWorldOf(RULES, { ails: (id) => AIL_IDS.includes(id), crit: "x2" });
const ail = (id: string, n: string, d: object): AilUse => ailUse(readAil(id, n, d), SEEN);
const AILS = new Map<string, AilUse>([
  ail("bleed", "출혈", { mark: "혈", dur: "turn", durN: 3, stack: "up", stackN: 3, tick: "turn", eff: [fx("hp", -2)], cureI: [{ i: "band" }], cureA: "붕대 감기" }),
  ail("bone", "골절", { mark: "골", dur: "cure", stack: "no", tick: "turn", eff: [fx("stat", -2, { pick: "s1", dur: "always" })] }),
  ail("poison", "중독", { mark: "독", dur: "hour", durN: 2, stack: "time", tick: "min", tickN: 30, eff: [fx("hp", -10)] }),
  ail("daze", "기절", { mark: "절", dur: "turn", durN: 1, stack: "no", tick: "turn", eff: [fx("stun", null, { pick: "all", dur: "always" })] }),
  ail("slow", "둔화", { dur: "cure", stack: "up", stackN: 2, tick: "turn", eff: [fx("atk", -3, { dur: "always" }), fx("stat", -1, { pick: "s2", dur: "always" })] }),
].map((a) => [a.id, a]));
const item = (id: string, n: string, d: Record<string, unknown>): ItemDef => readItem(id, n, { cat: "c1", stack: 10, when: "any", ...d }, LISTS_0, SEEN, RULES.eq);
const ITEMS = new Map([
  item("band", "붕대", { eff: [] }), item("tea", "나눠 먹는 약", { eff: [fx("hp", 10, { tg: "picks", tgN: 2 })] }), item("shot", "부활약", { eff: [fx("revive", null, { tg: "pick" })] }), item("bomb", "폭탄", { when: "bat", eff: [fx("aoe", 8, { tg: "foes" })] }), item("flash", "섬광탄", { when: "bat", eff: [fx("stun", null, { pick: "battle", tg: "foes", dur: "turn", durN: 1 })] }),
].map((i) => [i.id, i]));
const FOES = new Map([
  ["zom", readEnemy("zom", "좀비", { hp: 100, atk: num(20), atkN: 1, weak: [] })],
  ["four", readEnemy("four", "거미", { hp: 100, atk: num(20), atkN: 4, weak: [] })],
  ["frail", readEnemy("frail", "허수아비", { hp: 5, atk: num(1), atkN: 1, weak: [] })],
]);
const PET = readPet("crow", "까마귀", { hp: 30, role: "atk", atk: num(4), hunger: { when: "none", every: 1, amt: 1 }, feeds: [], stages: [{ n: "아기", a: 0 }, { n: "어른", a: 20 }], withN: 5 });
const SK = (id: string, eff: object[], o: object = {}): SkillDef => readSkill(id, id, { eff, cnt: "inf", cost: "none", ...o }, "a");
type O = { set?: Partial<CombatSet>; roll?: Kit["roll"]; skills?: SkillDef[]; off?: boolean; pet?: boolean; flow?: number; bond?: boolean };
function kitOf(o: O = {}): Kit {
  let n = 0;
  return {
    rules: RULES, item: (id: string) => ITEMS.get(id), method: (c: string) => methodOf(LISTS_0, c), now: NOW, roll: o.roll ?? ((k, m) => (m >= 100 ? m : Math.min(3 * k, m))), id: () => `id-${++n}`, battle: false,
    enemy: (id: string) => FOES.get(id), catA: () => "", fight: { set: { ...COMBAT_SET_0, crHow: "pct", crPct: 0, ...o.set }, heal: HEAL_SET_0, healOn: true, roll: ROLL_0 },
    ails: { on: !o.off, get: (id: string) => AILS.get(id), curer: (it: { id: string }) => it.id === "band" }, skills: (c: string) => (c === "a" ? (o.skills ?? []) : []),
    live: { gauges: [], petOn: true, pet: (id: string) => (id === "crow" ? PET : undefined), flow: o.flow ?? NOW, dayN: 0, from: 0, mates: new Map(), far: [], petFx: new Map() },
    quest: (id: string) => (id === "hunt" ? readQuest("hunt", "좀비 사냥", { from: "block", goals: [{ k: "kill", x: "frail", c: 3 }] }) : undefined),
    ...(o.bond === false ? {} : { bond: { on: true, set: bondSetOf({}), stages: [], coops: [] } }),
  } as unknown as Kit;
}
const sheet = (id: string, o: Partial<Sheet> = {}): Sheet => ({ id, name: id, alive: true, stats: { s1: 7, s2: 4 }, traits: {}, bars: { hp: 100, pol: 0, men: 100 }, money: 0, bag: [], fx: [], held: {}, claims: [], ...o });
const row = (it: string, n = 1): Sheet["bag"][number] => ({ id: `b-${it}`, item: it, grade: null, n, left: null, until: null, slot: null, at: 0, ord: 1 });
const crow = (hp = 30) => ({ id: "p1", pet: "crow", name: "", hp, grow: 0, buff: null, at: NOW, t: NOW, d: 0, low: false, note: null, alertT: null, alertD: null }) as Sheet["pet"];
const hit = (s: Sheet, k: Kit, id: string): Sheet => afflict(s, k, id)?.s ?? s;
const lv = (s: Sheet) => (s.ails ?? []).map((a) => [a.ail, a.n, a.left]);

describe("상태이상 — 걸기 · 풀기", () => {
  it("또 걸리면: 세짐은 겹이 늘고 길이는 처음부터 · 끝까지 차면 길이만 · 시간만 늘어남은 더함 · 안 겹침은 그대로", () => {
    const k = kitOf();
    let s = hit(sheet("a"), k, "bleed");
    s = turnOver(s, k);
    expect(lv(s)).toEqual([["bleed", 1, 2]]);
    for (let i = 0; i < 4; i++) s = hit(s, k, "bleed");
    expect(lv(s)).toEqual([["bleed", 3, 3]]);
    const p = hit(hit(sheet("a"), k, "poison"), k, "poison");
    expect((p.ails![0]!.until! - NOW) / H).toBe(4);
    expect(afflict(hit(sheet("a"), k, "bone"), k, "bone")).toBeNull();
  });
  it("저항 100%면 안 걸리고 한 줄 · 끈 시스템 · 없는 상태이상 · 사망한 사람 = 아무 일도 없음", () => {
    const k = kitOf({ roll: () => 100 });
    const s = sheet("a", { fx: [{ id: "f", k: "ail_resist", pick: "bleed", amt: 100, unit: "p", cond: "none", condP: null, condV: null, ctx: "item", from: "", ref: null, ends: "perm", left: null, until: null, ord: 1 }] });
    expect(afflict(s, k, "bleed")!.ch).toMatchObject({ how: "resist" });
    expect(afflict(s, k, "bleed")!.s.ails ?? []).toEqual([]);
    expect(afflict(s, k, "bone")!.ch).toMatchObject({ how: "add" });
    expect([afflict(sheet("a"), kitOf({ off: true }), "bleed"), afflict(sheet("a"), k, "없음"), afflict(sheet("a", { alive: false }), k, "bleed")]).toEqual([null, null, null]);
  });
  it("푸는 아이템은 풀기 효과가 없어도 풀려요 · 안 걸렸으면 이 물건의 효과대로(바뀔 것이 없으면 안 써짐)", () => {
    const k = kitOf();
    const s = hit(sheet("a", { bag: [row("band", 2)] }), k, "bleed");
    const got = spend(new Map([["a", s]]), { me: "a", pick: null, room: ["a"] }, "b-band", k, 0);
    expect(got.ok && [lv(got.all.get("a")!), got.all.get("a")!.bag[0]!.n, got.changes.map((c) => c.t)]).toEqual([[], 1, ["ail"]]);
  });
  it("사망하면 모두 풀려요 · 부활하면 세계 설정의 체력으로 빈 몸(D11-W8-1b 2장 ④)", () => {
    const d = die(hit(hit(sheet("a", { bars: { hp: 0, pol: 30, men: 10 } }), kitOf(), "bleed"), kitOf(), "bone"));
    expect([d.alive, d.ails]).toEqual([false, []]);
    expect(revive(d, kitOf())).toMatchObject({ alive: true, bars: { hp: 50, pol: 30, men: 10 } });
    expect([revive(sheet("a"), kitOf()), revive(d, { rules: { ...RULES, revive: "off" } })]).toEqual([null, null]);
  });
});

describe("상태이상 — 효과 나는 때", () => {
  it("턴마다: 3턴 동안 체력 −2 × 겹 · 줄 하나로 모아 적고 끝나면 풀려요", () => {
    const k = kitOf();
    let s = hit(hit(sheet("a"), k, "bleed"), k, "bleed");
    const hp: number[] = [];
    for (let i = 0; i < 4; i++) hp.push((s = turnOver(s, k)).bars.hp);
    expect([hp, lv(s)]).toEqual([[96, 92, 88, 88], []]);
    expect(takeAil(s).text).toBe("출혈 · 체력 −4 (96 / 100) · 출혈 · 체력 −4 (92 / 100) · 출혈 · 체력 −4 (88 / 100) · 출혈 해제");
  });
  it("걸려 있는 동안: 겹만큼 · 저장하지 않아서 풀리면 바로 없어지고 화면에는 한 줄로만", () => {
    const k = kitOf();
    const s = hit(hit(hit(sheet("a"), k, "bone"), k, "slow"), k, "slow");
    expect([scoreOf(s, k, "stat", "s1"), scoreOf(s, k, "stat", "s2"), s.fx]).toEqual([5, 2, []]);
    expect(ailViews(s, k, RULES).map((a) => [a.n, a.lv, a.left, a.until, a.eff])).toEqual([["골절", 1, null, null, "힘 −2"], ["둔화", 2, null, null, "공격값 −3 · 민첩 −1"]]);
  });
  it("실제 시간: 2시간짜리 · 30분마다 = 네 번 · 나눠서 봐도 한 번에 봐도 같아요 · 쉬는 세계의 시계면 안 깎여요", () => {
    const s = hit(sheet("a"), kitOf(), "poison");
    const once = ailFresh(s, kitOf({ flow: NOW + 5 * H }));
    expect([once.bars.hp, lv(once)]).toEqual([60, []]);
    const two = [0.4, 0.5, 1.2, 1.9, 2, 5].reduce((x, h) => ailFresh(x, kitOf({ flow: NOW + h * H })), s);
    expect([two.bars.hp, lv(two)]).toEqual([60, []]);
    expect(ailFresh(s, kitOf({ flow: NOW }))).toBe(s);
    expect([ailDue(s.ails!, (id) => AILS.get(id), NOW + H / 4), ailDue(s.ails!, (id) => AILS.get(id), NOW + H / 2)]).toEqual([false, true]);
  });
  it("실제 시간으로도 0까지 가요(확정 2026-12-26 · 1에서 안 멈춤)", () => {
    const s = hit(sheet("a", { bars: { hp: 15, pol: 0, men: 100 } }), kitOf(), "poison");
    const got = ailFresh(s, kitOf({ flow: NOW + 3 * H }));
    expect(got.bars.hp).toBe(0);
    // 쓰러진 자리에서 멈춰요 — 그 뒤의 "풀렸어요"는 없음
    expect(got.asay).not.toContain("해제");
  });
});

const ch = (id: string): BChar => ({ id, name: ({ a: "하나", b: "두리", c: "세나" } as Record<string, string>)[id]!, owner: `u-${id}`, alive: true, busy: null });
type Fight = { b: Board; k: Kit; act: (c: string, a: BattleAct) => RunRes; card: () => BattleCard; all: (a: Partial<Record<string, BattleAct>>) => void; log: () => string; hp: (c: string) => number };
function start(foes: string[], o: O = {}, chars = ["a"], sheets: Partial<Record<string, Partial<Sheet>>> = {}): Fight {
  const k = kitOf(o);
  const b: Board = {
    room: "r1", sysName: "시스템", chars: chars.map(ch), sheets: new Map(chars.map((c) => [c, sheet(c, { name: ch(c).name, ...sheets[c] })])),
    flags: { scope: new Map(), names: new Map(), on: new Set() }, coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map(), run: null, roll: ROLL_0, sys: readSys(null), out: newOut(), ...boardBase(),
  };
  const e = readEntry({ id: "e1", place_id: null, name: "싸운다", kind: "act", ord: 1, rev: 1, data: { blocks: [{ id: "x1", t: "battle", v: { foes: foes.map((n) => ({ n, c: "1" })), fstat: "s2", fdc: 7, intro: "" }, br: [{ k: "win", ch: [{ id: "w", t: "text", v: { body: [{ t: "이김" }] } }] }] }] } });
  expect(press(b, k, e, "a").ok).toBe(true);
  const card = () => ([...b.out.lines, ...b.out.fixes] as { card?: unknown }[]).map((l) => l.card).filter((c): c is BattleCard => (c as BattleCard | null)?.t === "battle").sort((x, y) => x.round - y.round).at(-1)!;
  const act = (c: string, a: BattleAct) => answer(b, k, "x1", c, false, { t: "battle", round: (b.run!.wait as { round: number }).round, a });
  return { b, k, act, card, all: (a) => { for (const [c, x] of Object.entries(a)) expect(act(c, x!), JSON.stringify(x)).toMatchObject({ ok: true }); }, log: () => [...card().prev, ...card().res].map((l) => l.t).join("\n"), hp: (c) => b.sheets.get(c)!.bars.hp };
}
const HIT: BattleAct = { t: "hit", foe: null };
const skill = (id: string, to: string[] = [], foes: string[] = []): BattleAct => ({ t: "skill", id, to, foes });

describe("전투 스킬", () => {
  it("연출: 쓴 차례대로 스킬 카드(전투 밖과 같은 모양) → 새 라운드 카드 · 결과 줄에는 결과만 · 무효화된 스킬은 카드 없이 줄만", () => {
    const say = { ...SK("창", [fx("hp", -6, { tg: "foe1" })], { cnt: "bat" }), say: "받아라", desc: "길게 찌른다", pic: "f-1" };
    const s = start(["zom"], { skills: [say, SK("숨", [fx("hp", 5)])], set: { miss: "skip" } }, ["a", "b"]);
    const from = s.b.out.lines.length;
    s.all({ a: skill("창"), b: { t: "flee" } });
    const out = s.b.out.lines.slice(from);
    expect(out.map((l) => l.kind)).toEqual(["skill", "battle"]);
    expect(out[0]).toMatchObject({ scope: "room", by: null, text: '하나 — 스킬 "창" 사용\n"받아라"\n길게 찌른다', card: { t: "skill", who: { id: "a", n: "하나" }, name: "창", pic: "f-1", head: '하나 — 스킬 "창" 사용', say: "받아라", desc: "길게 찌른다", fx: [] } });
    const line = s.card().prev.find((l) => l.t.includes("스킬"))!;
    expect(line).toEqual({ t: '하나 — 스킬 "창" · 좀비 체력 −6 (94 / 100)', c: "ok" });
    // 체력이 가득이라 바뀔 것이 없는 스킬
    const next = s.b.out.lines.length;
    s.b.sheets.set("a", { ...s.b.sheets.get("a")!, bars: { hp: 100, pol: 0, men: 100 } });
    const was = s.b.out.lines.filter((l) => l.kind === "skill").length;
    s.act("a", skill("창")); // 전투당 1회 — 못 냄
    s.b.run!.wait = { ...(s.b.run!.wait as object), acts: { a: skill("창") } } as never;
    settleBattle(s.b, s.k, s.b.run!);
    expect([s.b.out.lines.slice(next).map((l) => l.kind), s.b.out.lines.filter((l) => l.kind === "skill").length, s.log().split("\n")[0]]).toEqual([["battle"], was, '하나 — 스킬 "창" 무효화.']);
  });
  it("마지막 라운드: 스킬을 썼으면 스킬 카드 → 결과 카드(새로) · 안 썼으면 떠 있는 카드에 그대로", () => {
    const end = (a: BattleAct) => {
      const s = start(["zom"], { skills: [SK("벼락", [fx("hp", -500, { tg: "foe1" })])], set: { miss: "skip" } });
      s.b.run!.wait = { ...(s.b.run!.wait as { foes: { hp: number }[] }), foes: (s.b.run!.wait as { foes: { hp: number }[] }).foes.map((f) => ({ ...f, hp: 1 })) } as never;
      const from = s.b.out.lines.length;
      s.all({ a });
      const cards = [...s.b.out.lines.slice(from)].filter((l) => l.kind === "skill" || l.kind === "battle");
      return { kinds: cards.map((l) => l.kind), over: cards.map((l) => l.card as BattleCard).find((c) => c.t === "battle"), fixes: s.b.out.fixes.map((f) => f.card as BattleCard).filter((c) => c.t === "battle").map((c) => [c.st, c.end]) };
    };
    const cast = end(skill("벼락"));
    expect([cast.kinds, cast.fixes.at(-1), cast.over]).toEqual([["skill", "battle"], ["done", ""], expect.objectContaining({ st: "over", end: "win", prev: [], res: expect.arrayContaining([expect.objectContaining({ t: expect.stringContaining('스킬 "벼락"') })]) })]);
    const hit = end({ t: "hit", foe: null });
    expect([hit.kinds, hit.fixes.at(-1)]).toEqual([[], ["over", "win"]]);
  });

  it("적이 대상인 것은 적에게만 — 우리 편은 그대로(Y164) · 적 전체 · 고른 적만", () => {
    const s = start(["zom", "zom"], { skills: [SK("돌", [fx("aoe", 9, { tg: "foes" })]), SK("창", [fx("hp", -6, { tg: "foeN", tgN: 1 }), fx("foe_ail", null, { tg: "foeN", tgN: 1, pick: "bleed" })])], set: { miss: "skip" } }, ["a", "b"]);
    const f = s.card().foes.map((x) => x.id);
    s.all({ a: skill("돌"), b: { t: "flee" } });
    expect(s.card().foes.map((x) => x.hp)).toEqual([91, 91]);
    s.all({ a: skill("창", [], [f[1]!]) });
    expect([s.card().foes.map((x) => [x.hp, x.ails?.map((a) => a.n) ?? []]), s.b.sheets.get("b")!.bars.hp, s.b.sheets.get("b")!.ails ?? [], s.b.sheets.get("a")!.ails ?? []]).toEqual([[[91, []], [85, ["출혈"]]], 100, [], []]);
    expect(s.log()).toContain('하나 — 스킬 "창"');
    // 다음 라운드 끝부터 적의 출혈이 나요
    s.all({ a: { t: "hit", foe: f[0]! } });
    expect(s.card().foes[1]!.hp).toBe(83);
  });
  it("낼 수 없는 것: 남의 스킬 · 없는 적 · 전투 밖에서만 · 늘 붙음 · 이미 쓴 전투당 1회(R46) — 그리고 판은 그대로", () => {
    const list = [SK("한번", [fx("dodge", 50, { unit: "p", dur: "bat" })], { cnt: "bat" }), SK("밖", [fx("hp", 5)], { use: "out" }), SK("늘", [fx("atk", 1, { dur: "always" })]), SK("돌", [fx("aoe", 9, { tg: "foeN", tgN: 1 })])];
    const s = start(["zom"], { skills: list }, ["a", "b"]);
    expect([s.act("b", skill("한번")), s.act("a", skill("밖")), s.act("a", skill("늘"))]).toEqual([{ ok: false, why: "skill_no" }, { ok: false, why: "skill_no" }, { ok: false, why: "skill_no" }]);
    expect([s.act("a", skill("돌", [], ["f9"])), s.act("a", skill("한번", ["b"]))]).toEqual([{ ok: false, why: "bad_pick" }, { ok: false, why: "bad_pick" }]);
    s.all({ a: skill("한번"), b: HIT });
    expect(s.act("a", skill("한번"))).toEqual({ ok: false, why: "skill_no" });
  });
  it("도발: 적의 네 번 가운데 세 번까지 그 사람에게 · 넷째는 다른 사람에게", () => {
    const s = start(["four"], { skills: [SK("도발", [fx("taunt", null, { dur: "turn", durN: 1 })])] }, ["a", "b"]);
    s.all({ a: skill("도발"), b: HIT });
    // 피해 20 − (7 + 3) = 10
    expect([s.hp("a"), s.hp("b")]).toEqual([70, 90]);
  });
  it("대신 맞기: 두리에게 갈 공격을 하나가 하나의 방어로 · 나에게 거는 것은 저장부터 안 돼요", () => {
    const s = start(["zom"], { skills: [SK("감싸기", [fx("cover", null, { tg: "pick", dur: "turn", durN: 2 })])], roll: (n, m) => (m === 2 ? 2 : m >= 100 ? m : Math.min(3 * n, m)) }, ["a", "b"], { a: { stats: { s1: 9, s2: 4 } } });
    s.all({ a: skill("감싸기", ["b"]), b: HIT });
    expect([s.hp("a"), s.hp("b")]).toEqual([92, 100]);
    expect(s.log()).toContain("하나가 두리를 대신해서 방어");
  });
  it("대신 맞기도 한 라운드에 세 번까지 — 네 번째는 원래 사람이 맞아요", () => {
    const s = start(["four"], { skills: [SK("감싸기", [fx("cover", null, { tg: "pick", dur: "turn", durN: 2 })])], roll: (n, m) => (m === 2 ? 2 : m >= 100 ? m : Math.min(3 * n, m)) }, ["a", "b"], { a: { stats: { s1: 9, s2: 4 } } });
    s.all({ a: skill("감싸기", ["b"]), b: HIT });
    expect([s.hp("a"), s.hp("b")]).toEqual([76, 90]);
    expect(s.log().split("대신해서 방어").length - 1).toBe(3);
  });
  it("연속 공격 +2 = 세 번 · 한 번 쓰면 끝 · 회피 100%면 안 맞고 · 받는 피해 줄이기 50%", () => {
    const s = start(["zom"], { skills: [SK("몰아", [fx("multi", 2, { dur: "next", durN: 1 }), fx("dodge", 100, { unit: "p", dur: "turn", durN: 1 })]), SK("버티", [fx("dmg_cut", 50, { unit: "p", dur: "turn", durN: 1 })])], roll: (n, m) => (m === 100 ? 1 : m > 100 ? m : Math.min(3 * n, m)) });
    s.all({ a: skill("몰아") });
    expect([s.hp("a"), s.log()]).toEqual([100, expect.stringContaining("회피 성공")]);
    s.all({ a: HIT });
    expect([s.card().foes[0]!.hp, s.hp("a")]).toEqual([70, 90]);
    s.all({ a: HIT });
    expect(s.card().foes[0]!.hp).toBe(60);
    s.all({ a: skill("버티") });
    expect(s.hp("a")).toBe(80 - 5);
  });
  it("반격 50%: 때린 적에게 받은 피해의 절반 · 크리티컬 배율 +1 = ×3 · 확정 크리티컬", () => {
    const s = start(["zom"], { skills: [SK("반격", [fx("counter", 50, { unit: "p", dur: "bat" })]), SK("노림", [fx("sure_crit", null, { dur: "next" }), fx("crit_mult", 1, { dur: "next" })])] });
    s.all({ a: skill("반격") });
    expect([s.hp("a"), s.card().foes[0]!.hp]).toEqual([90, 95]);
    s.all({ a: skill("노림") });
    s.all({ a: HIT });
    expect(s.card().foes[0]!.hp).toBe(95 - 5 - 30 - 5);
    s.all({ a: HIT });
    expect(s.card().foes[0]!.hp).toBe(55 - 10 - 5);
  });
  it("수치 조각: 이번 전투 받은 피해 합 · 적의 수가 진짜 값이에요(전투 밖에서는 0)", () => {
    const s = start(["zom", "frail"], { skills: [SK("되갚기", [{ ...fx("hp", null, { tg: "foe1" }), parts: [{ sign: -1, kind: "dmg", v: 0 }, { sign: -1, kind: "foes", v: 0 }] }])], set: { log: "full" } });
    const [z] = s.card().foes;
    s.all({ a: { t: "hit", foe: z!.id } });
    const took = 100 - s.hp("a");
    s.all({ a: skill("되갚기", [], [z!.id]) });
    expect([took, s.card().foes[0]!.hp]).toEqual([10, 90 - 10 - 2]);
  });
  it("행동 못 함: 기절한 사람은 못 하고 · 섬광탄을 맞은 적은 안 때려요 · 폭탄은 적에게만", () => {
    const s = start(["zom"], {}, ["a", "b"], { a: { bag: [row("flash"), row("bomb")] } });
    s.b.sheets.set("b", hit(s.b.sheets.get("b")!, s.k, "daze"));
    s.all({ a: { t: "item", row: "b-flash", to: null }, b: HIT });
    expect([s.card().foes[0]!.hp, s.hp("a"), s.hp("b"), lv(s.b.sheets.get("b")!)]).toEqual([100, 100, 100, []]);
    s.all({ a: { t: "item", row: "b-bomb", to: null }, b: HIT });
    expect([s.card().foes[0]!.hp, s.hp("b") + s.hp("a")]).toEqual([82, 190]);
  });
});

describe("전투의 N턴 — 그 효과가 쓰이는 차례 N번", () => {
  it("도발 1턴 = 이번 적의 차례 한 번 · 공격값 1턴 = 다음 내 공격 한 번 · 적의 방어값 −5 1턴 = 다음 라운드까지", () => {
    const list = [SK("도발", [fx("taunt", null, { dur: "turn", durN: 1 })]), SK("기합", [fx("atk", 10, { dur: "turn", durN: 1 })]), SK("틈", [fx("def", -5, { tg: "foe1", dur: "turn", durN: 1 })])];
    const s = start(["zom"], { skills: list });
    s.all({ a: skill("도발") });
    expect(s.b.sheets.get("a")!.fx).toEqual([]);
    s.all({ a: skill("기합") });
    expect(s.b.sheets.get("a")!.fx).toHaveLength(1);
    s.all({ a: HIT });
    expect([s.card().foes[0]!.hp, s.b.sheets.get("a")!.fx]).toEqual([80, []]);
    s.all({ a: skill("틈") });
    expect(s.card().foes[0]!.fx).toEqual(["방어값 −5 · 1턴 동안"]);
    s.all({ a: HIT });
    expect([s.card().foes[0]!.hp, s.card().foes[0]!.fx]).toEqual([65, undefined]);
  });
});

describe("전투 중 〈고른 여러 명〉에게 쓰는 물건(W9-②-다)", () => {
  it("정한 수까지 · 안 고르거나 넘으면 못 내요 · 라운드에 하나만 써지고 한 줄로 적혀요", () => {
    const low = { bars: { hp: 50, pol: 0, men: 100 } };
    const s = start(["zom"], {}, ["a", "b", "c"], { a: { ...low, bag: [row("tea", 3)] }, b: low, c: low });
    const use = (tos?: string[]) => ({ t: "item" as const, row: "b-tea", to: null, ...(tos ? { tos } : {}) });
    expect(s.card().party.length).toBe(3);
    for (const bad of [use(), use(["a", "b", "c"]), use(["없는 사람"])]) expect(s.act("a", bad)).toEqual({ ok: false, why: "bad_pick" });
    s.all({ a: use(["b", "c"]), b: HIT, c: HIT });
    expect(s.b.sheets.get("a")!.bag[0]!.n).toBe(2);
    expect(s.log()).toMatch(/나눠 먹는 약.*체력 \+10.*체력 \+10/);
  });
});

describe("부활", () => {
  it("전투 중 부활약: 사망한 사람만 고르고 · 다음 라운드부터 행동하고 · 그 라운드에는 안 맞아요 · 산 사람에게는 못 써요", () => {
    const s = start(["zom"], {}, ["a", "b"], { a: { bag: [row("shot", 2)] }, b: { bars: { hp: 5, pol: 0, men: 100 } } });
    expect(s.act("a", { t: "item", row: "b-shot", to: "b" })).toEqual({ ok: false, why: "bad_pick" });
    // 1라운드: 적은 b를(1D2 = 2) 때려요
    s.k.roll = ((n, m) => (m === 2 ? 2 : m >= 100 ? m : Math.min(3 * n, m))) as Kit["roll"];
    s.all({ a: HIT, b: HIT });
    expect([s.b.sheets.get("b")!.alive, s.card().party.map((p) => p.st)]).toEqual([false, ["think", "dead"]]);
    s.all({ a: { t: "item", row: "b-shot", to: "b" } });
    expect([s.b.sheets.get("b")!.alive, s.hp("b"), s.card().party.map((p) => p.st), s.b.sheets.get("a")!.bag[0]!.n]).toEqual([true, 50, ["think", "think"], 1]);
    expect(s.log()).toContain("부활 (체력 50)");
    s.all({ a: HIT, b: HIT });
  });
});

describe("펫 · 유대 · 처치", () => {
  it("라운드마다 저절로 한 번(주인이 무엇을 내든) · 카드에 체력까지 · 펫도 맞고 0이면 떠나요", () => {
    const s = start(["zom"], { roll: (n, m) => (m === 3 ? 3 : m >= 100 ? m : Math.min(3 * n, m)) }, ["a"], { a: { pet: crow() } });
    expect(s.card().party[0]!.pet).toEqual({ n: "까마귀", hp: 30, max: 30 });
    s.all({ a: { t: "heal", k: "hp", to: "a", lv: 0 } });
    expect([s.card().foes[0]!.hp, s.b.sheets.get("a")!.pet!.hp, s.hp("a")]).toEqual([96, 10, 100]);
    s.all({ a: HIT });
    expect([s.b.sheets.get("a")!.pet!.hp, s.card().party[0]!.pet]).toEqual([0, undefined]);
    expect(s.log()).toContain("까마귀 사망, 전투 이탈");
  });
  it("펫 참여를 끈 세계: 안 때리고 안 맞고 카드에도 없어요", () => {
    const s = start(["zom"], { set: { pet: false } }, ["a"], { a: { pet: crow() } });
    s.all({ a: HIT });
    expect([s.card().foes[0]!.hp, s.b.sheets.get("a")!.pet!.hp, s.card().party[0]!.pet]).toEqual([90, 30, undefined]);
  });
  it("이긴 전투의 끝: 남은 사람끼리 유대 · 펫 성장 · 처치 수 — 도주한 사람은 없음", () => {
    const quest = { hunt: { st: "got", prog: [], n: 0, day: "", via: "give", inv: null, at: 0, team: "" } };
    const s = start(["frail", "frail"], {}, ["a", "b", "c"], { a: { pet: crow(), quests: quest as never }, b: { quests: quest as never }, c: { quests: quest as never } });
    s.all({ a: HIT, b: HIT, c: { t: "flee" } });
    expect(s.card().end).toBe("win");
    const of = (c: string) => s.b.sheets.get(c)!;
    expect([of("a").pet!.grow, Object.values(of("a").bonds ?? {}), Object.values(of("c").bonds ?? {})]).toEqual([5, [bondSetOf({}).upBat], []]);
    expect([of("a"), of("b"), of("c")].map((x) => (x.quests as unknown as Record<string, { prog: string[] }>).hunt!.prog)).toEqual([["kill:frail--2"], ["kill:frail--2"], []]);
  });
  it("한 명은 도주하고 나머지는 사망한 전투 = 유대 없음", () => {
    const low = { bars: { hp: 5, pol: 0, men: 100 } };
    const s = start(["four"], {}, ["a", "b", "c"], { a: low, b: low });
    s.all({ a: HIT, b: HIT, c: { t: "flee" } });
    expect([s.card().end, s.b.sheets.get("a")!.alive, s.b.sheets.get("b")!.alive]).toEqual(["flee", false, false]);
    expect(["a", "b", "c"].flatMap((c) => Object.values(s.b.sheets.get(c)!.bonds ?? {}))).toEqual([]);
  });
});

it("전투 밖에서는 적 대상 효과가 아무에게도 안 가요(Y164) · 전투용 물건은 못 써요", () => {
  const k = kitOf();
  const s = sheet("a", { bag: [row("bomb")] });
  const all = new Map([["a", s], ["b", sheet("b")]]);
  expect(spend(all, { me: "a", pick: null, room: ["a", "b"] }, "b-bomb", k, 0)).toEqual({ ok: false, why: "item_bat" });
  const got = applyEffects(["foe1", "foeN", "foes"].map((tg) => ({ ...fx("hp", -10), tg })) as unknown as Effect[], all, { me: "a", pick: "b", picks: ["b"], room: ["a", "b"] }, { ctx: "skill", from: "x", ref: null }, k, 0);
  expect([got.changes, [...got.all.values()].map((x) => x.bars.hp)]).toEqual([[], [100, 100]]);
});
