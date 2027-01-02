import { describe, expect, it } from "vitest";
import { readEntry, type Entry } from "@/lib/world/engine/blocks";
import { actLeft, actMax, actsView, backAct, fillAct, giveAct, loseAct, nextEdge, realDay, refillActs, refillKey, spendAct } from "@/lib/world/engine/acts";
import { applyEffects } from "@/lib/world/engine/apply";
import { hourOn, placeEffects, placeOn, stayRows } from "@/lib/world/engine/placeFx";
import { costLack, costText, moveCheck, payCost, readPlace, type PlaceDef } from "@/lib/world/engine/places";
import { answer, boardBase, chipsFor, newOut, press, type BChar, type Board } from "@/lib/world/engine/run";
import { condOk, scoreOf } from "@/lib/world/engine/sheet";
import type { Effect, Kit, Sheet } from "@/lib/world/engine/types";
import { DAY_RULES_0, readDayRules, tzFit, tzLine, tzName, tzNext, tzOf } from "@/lib/world/day";
import { LISTS_0, methodOf } from "@/lib/world/items";
import { ROLL_0, readSys } from "@/lib/world/rollRules";
import { RULES_0 } from "@/lib/world/rules";
import { placeFxFace } from "@/lib/world/textTime";

/** 시간대 · 행동 횟수 · 장소 효과(W5-③-가 · D11-W5-3) — DB 없이 엔진만. 진짜 문으로 하는 일은 tests/db/world-time.test.ts */
const H = 3_600_000;
const NOW = Date.UTC(2026, 11, 20, 3); // 한국 12시
const RULES = { ...RULES_0, stats: [{ id: "s1", n: "힘", d: "" }], acts: { search: 0, explore: 2, craft: 0, farm: 0, train: 0, heal: 0 } };
function kitOf(o: Partial<Kit> = {}): Kit {
  let n = 0;
  return { rules: RULES, item: () => undefined, method: (c) => methodOf(LISTS_0, c), now: NOW, roll: (_a, m) => m, id: () => `id-${++n}`, battle: false, actAt: "r:2026-12-20", ...o };
}
const sheet = (id: string, o: Partial<Sheet> = {}): Sheet => ({ id, name: id === "a" ? "하나" : "두리", alive: true, stats: { s1: 3 }, traits: {}, bars: { hp: 50, pol: 0, men: 100 }, money: 10, bag: [], fx: [], held: {}, claims: [], ...o });
const ch = (id: string): BChar => ({ id, name: id === "a" ? "하나" : "두리", owner: `u-${id}`, alive: true, busy: null });
const TZ = { ...DAY_RULES_0, tzOn: true, tzN: ["낮", "밤"] };
function boardOf(o: Partial<Board> = {}): Board {
  return {
    room: "r1", sysName: "시스템", chars: [ch("a"), ch("b")], sheets: new Map([["a", sheet("a")], ["b", sheet("b")]]),
    flags: { scope: new Map(), names: new Map(), on: new Set() }, coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map(),
    run: null, roll: ROLL_0, sys: { ...readSys(null), explore: true }, out: newOut(), ...boardBase(), dayRules: TZ, ...o,
  };
}
const entry = (blocks: unknown[], d: Record<string, unknown> = {}, name = "쉬기"): Entry => readEntry({ id: "e1", place_id: null, name, kind: "explore", ord: 1, rev: 1, data: { ...d, blocks } });
const texts = (b: Board) => b.out.lines.map((l) => (l.scope === "gm" ? `[gm] ${l.text}` : l.scope === "chars" ? `[${l.to.join(",")}] ${l.text}` : l.text));
const P = (id: string, name: string, data: Record<string, unknown> = {}): PlaceDef => readPlace({ id, name, kind: "normal", ord: 0, rev: 1, data });
const num = (v: number) => [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }];
const fx = (k: string, v: number, dur: string, o: Record<string, unknown> = {}) => ({ k, pick: "", tg: "room", parts: num(v), unit: "n", dur, cond: "none", ...o });

describe("시간대 규칙(day.ts)", () => {
  it("처음 값은 끔 · 이름은 2 ~ 6개 · 6자", () => {
    expect(DAY_RULES_0.tzOn).toBe(false);
    expect(readDayRules({ tzOn: true, tzN: ["새벽", "낮", "저녁", "밤"] }).tzN).toEqual(["새벽", "낮", "저녁", "밤"]);
    expect(readDayRules({ tzOn: true, tzN: ["하나"] }).tzN).toEqual(DAY_RULES_0.tzN);
    expect(readDayRules({ tzOn: true, tzN: ["1", "2", "3", "4", "5", "6", "7"] }).tzN).toEqual(DAY_RULES_0.tzN);
    expect(readDayRules({ tzOn: "yes" }).tzOn).toBe(false);
  });
  it("다음 시간대는 한 바퀴 돌아요 — 일차는 그대로(확정 2026-12-20 · D11-W5-3 2장 ①)", () => {
    expect(tzNext(TZ, 0)).toBe(1);
    expect(tzNext(TZ, 1)).toBe(0);
    expect(tzFit(TZ, 5)).toBe(0);
    expect(tzOf(TZ, "1")).toBe(1);
    expect(tzOf(TZ, "2")).toBeNull();
    expect(tzName(TZ, 1)).toBe("밤");
    expect(tzName({ ...TZ, tzOn: false }, 1)).toBe("");
  });
  it("알림 문구 — {시간대}에 이름 · 조사는 받침대로", () => {
    expect(tzLine(TZ, 3, 1, "")).toBe("이 방의 시간대 — 밤");
    expect(tzLine({ ...TZ, tzN: ["낮", "새벽"] }, 3, 1, "")).toBe("이 방의 시간대 — 새벽");
    expect(tzLine({ ...TZ, tzN: ["낮", "저녁노을"] }, 3, 1, "")).toBe("이 방의 시간대 — 저녁노을");
    expect(tzLine({ ...TZ, tzN: ["밤", "아침해"] }, 3, 0, "{시간대}이 되었다.")).toBe("밤이 되었다.");
  });
  it("알림 문구 — {시간대} · {일차} 뒤에 쓴 조사도 값의 받침대로 다시 붙여요(D11-W5-3 14장 ①)", () => {
    const O = { ...TZ, tzN: ["밤", "오후"] };
    expect(tzLine(O, 3, 1, "{시간대}이 되었다.")).toBe("오후가 되었다.");
    expect(tzLine(O, 3, 1, "{시간대}이가 됐어요.")).toBe("오후가 됐어요.");
    expect(tzLine(O, 3, 1, "{시간대}(이)가 왔다")).toBe("오후가 왔다");
    expect(tzLine(O, 3, 0, "{시간대}가 왔다! {시간대}를 조심해")).toBe("밤이 왔다! 밤을 조심해");
    expect(tzLine(O, 3, 1, "{시간대}은 길다, {시간대}와 함께, {시간대}으로 간다, {시간대}이에요")).toBe("오후는 길다, 오후와 함께, 오후로 간다, 오후예요");
    expect(tzLine({ ...O, tzN: ["밤", "저녁별"] }, 3, 1, "{시간대}로 간다")).toBe("저녁별로 간다");
    // 뒤에 한글이 이어지면 조사가 아니에요
    expect(tzLine(O, 3, 1, "{시간대}에는 조용해")).toBe("오후에는 조용해");
    expect(tzLine(O, 3, 1, "{시간대}이다")).toBe("오후이다");
    expect(tzLine(O, 3, 1, "{일차}이 되고 {시간대}")).toBe("3일차가 되고 오후");
    // 일차를 끈 세계 — 값과 조사를 같이 비워요
    expect(tzLine({ ...O, dayOn: false }, 3, 1, "{일차}이 시작, {시간대}")).toBe("시작, 오후");
  });
});

describe("[시간 넘기기] 다음 · 정한 시간대", () => {
  const time = (v: Record<string, unknown>) => entry([{ id: "t", t: "time", v }]);
  it("다음 시간대 — 이 방만 · 일차 그대로 · 줄 하나", () => {
    const b = boardOf({ day: 3 });
    press(b, kitOf(), time({ mode: "next" }), "a");
    expect(b.tz).toBe(1);
    expect([...b.out.tzs]).toEqual([["r1", 1]]);
    expect(b.day).toBe(3);
    expect(b.out.day).toBeNull();
    expect(texts(b)).toContain("이 방의 시간대 — 밤");
  });
  it("정한 시간대 — 같으면 GM에게만 한 줄 · 없는 시간대면 GM에게만", () => {
    const b = boardOf({ tz: 1 });
    press(b, kitOf(), time({ mode: "set", tod: "1" }), "a");
    expect(b.out.tzs.size).toBe(0);
    expect(texts(b).some((t) => t.startsWith("[gm] 시간대 변경 없음"))).toBe(true);
    const c = boardOf();
    press(c, kitOf(), time({ mode: "set", tod: "4" }), "a");
    expect(c.out.tzs.size).toBe(0);
    expect(texts(c)).toContain("[gm] 이 세계에 없는 시간대 — 건너뜀");
  });
  it("시간대를 끈 세계 — GM에게만 한 줄 · 잠자기로 치는 것은 따로 돼요(W8-①-나)", () => {
    const b = boardOf({ dayRules: DAY_RULES_0 });
    press(b, kitOf(), time({ mode: "next", sleep: true }), "a");
    expect(b.out.tzs.size).toBe(0);
    expect(texts(b)).toContain("[gm] 시간대를 끈 세계 — 건너뜀");
    expect(texts(b).some((t) => t.startsWith("수면 회복")), "저절로 회복을 끈 세계").toBe(false);
    const kit = kitOf();
    const on = { ...kit, rules: { ...kit.rules, bars: { ...kit.rules.bars, hp: { ...kit.rules.bars.hp, regen: 10 }, pol: { ...kit.rules.bars.pol, on: true, regen: -5 } } } } as typeof kit;
    const c = boardOf({ dayRules: DAY_RULES_0 });
    for (const [id, s] of c.sheets) c.sheets.set(id, { ...s, bars: { hp: 50, pol: 3, men: 50 } });
    press(c, on, time({ mode: "next", sleep: true }), "a");
    expect([...c.sheets.values()].map((s) => [s.bars.hp, s.bars.pol])).toEqual([...c.sheets.values()].map(() => [60, 0]));
    expect(texts(c).filter((t) => t.startsWith("수면 회복 — "))).toHaveLength(1);
  });
});

describe("진입의 시간대 칸 · 조건 시간대(Y78)", () => {
  it("안 맞으면 숨고 누르면 없는 진입 · 끈 세계는 안 봐요", () => {
    const e = entry([], { tod: "1" }, "별자리를 본다");
    expect(chipsFor(boardOf(), kitOf(), [e], "a")).toEqual([]);
    expect(press(boardOf(), kitOf(), e, "a")).toEqual({ ok: false, why: "entry_gone" });
    expect(press(boardOf(), kitOf(), e, null)).toEqual({ ok: false, why: "entry_gone" });
    expect(chipsFor(boardOf({ tz: 1 }), kitOf(), [e], "a").map((c) => c.name)).toEqual(["별자리를 본다"]);
    expect(chipsFor(boardOf({ dayRules: DAY_RULES_0 }), kitOf(), [e], "a")).toHaveLength(1);
    // 없는 시간대를 가리키면 안 맞음
    expect(chipsFor(boardOf(), kitOf(), [entry([], { tod: "4" })], "a")).toEqual([]);
  });
  it("조건 블록 · 진입 조건의 '시간대'는 그 방의 것 · 끈 세계는 안 맞음", () => {
    const e = entry([], { conds: [{ what: "tz", name: "1" }] });
    expect(chipsFor(boardOf(), kitOf(), [e], "a")).toEqual([]);
    expect(chipsFor(boardOf({ tz: 1 }), kitOf(), [e], "a")).toHaveLength(1);
    expect(chipsFor(boardOf({ tz: 1, dayRules: { ...TZ, tzOn: false } }), kitOf(), [e], "a")).toEqual([]);
  });
  it("효과의 조건 '시간대 · 장소'는 그 캐릭터가 지금 있는 방의 것", () => {
    const at = new Map([["a", { tz: 1, place: "p1" }]]);
    expect(condOk({ cond: "tz", condP: null, condV: "1" }, sheet("a"), { ...kitOf(), where: at })).toBe(true);
    expect(condOk({ cond: "tz", condP: null, condV: "0" }, sheet("a"), { ...kitOf(), where: at })).toBe(false);
    expect(condOk({ cond: "tz", condP: null, condV: "1" }, sheet("b"), { ...kitOf(), where: at })).toBe(false);
    expect(condOk({ cond: "place", condP: null, condV: "p1" }, sheet("a"), { ...kitOf(), where: at })).toBe(true);
    expect(condOk({ cond: "place", condP: null, condV: "p1" }, sheet("a"), kitOf())).toBe(false);
  });
});

describe("행동 횟수(acts.ts)", () => {
  it("가득 = 세계 설정 + 효과 '행동 횟수 +N' · 0 = 무제한", () => {
    const k = kitOf();
    expect(actMax(sheet("a"), k, "explore")).toBe(2);
    expect(actLeft(sheet("a"), k, "search")).toBeNull();
    const plus = sheet("a", { fx: [{ id: "f", k: "act_max", pick: "explore", amt: 1, unit: "n", cond: "none", condP: null, condV: null, ctx: "item", from: "에너지 바", ref: null, ends: "time", left: null, until: NOW + H, ord: 1 }] });
    expect(actMax(plus, k, "explore")).toBe(3);
    expect(actLeft(plus, k, "explore")).toBe(3);
  });
  it("쓰기 — 모자라면 null(안 바뀜) · 무제한은 그대로 · 쓸 때 기준을 적어요", () => {
    const k = kitOf();
    const s1 = spendAct(sheet("a"), k, "explore", 1)!;
    expect(s1.acts).toEqual({ used: { explore: 1 }, at: "r:2026-12-20" });
    const s2 = spendAct(s1, k, "explore", 1)!;
    expect(actLeft(s2, k, "explore")).toBe(0);
    expect(spendAct(s2, k, "explore", 1)).toBeNull();
    expect(spendAct(s2, k, "search", 5)).toBe(s2);
  });
  it("채우기 기준 — 실제 하루(채우는 시각) · 세계 일차 · GM만이면 없음", () => {
    expect(refillKey({ refill: "day", refillH: 5, refillBase: "real" }, Date.UTC(2026, 11, 19, 19, 59), 3)).toBe("r:2026-12-19");
    expect(refillKey({ refill: "day", refillH: 5, refillBase: "real" }, Date.UTC(2026, 11, 19, 20, 0), 3)).toBe("r:2026-12-20");
    expect(refillKey({ refill: "both", refillH: 0, refillBase: "day" }, NOW, 3)).toBe("d:3");
    expect(refillKey({ refill: "gm", refillH: 5, refillBase: "real" }, NOW, 3)).toBeNull();
    expect(realDay(Date.UTC(2026, 11, 19, 15), 0)).toBe("2026-12-20");
    expect(nextEdge(NOW, 5)).toBe(Date.UTC(2026, 11, 20, 20));
  });
  it("볼 때 채우기는 앞으로 갈 때만 한 번(R25) — GM이 일차를 낮췄다 올려도 같은 일차에서 또 안 채워져요", () => {
    const used = sheet("a", { acts: { used: { explore: 2 }, at: "d:3" } });
    expect(refillActs(used, "d:4").acts).toEqual({ used: {}, at: "d:4" });
    const down = refillActs(used, "d:2");
    expect(down).toBe(used);
    // 낮춘 사이에 써도 기준은 뒤로 안 가요
    const more = spendAct(sheet("a", { acts: { used: { explore: 1 }, at: "d:3" } }), kitOf({ actAt: "d:2" }), "explore", 1)!;
    expect(more.acts!.at).toBe("d:3");
    expect(refillActs(more, "d:3")).toBe(more);
    // 쓴 것이 없으면 아무것도 안 해요(적을 것 없음)
    const none = sheet("a", { acts: { used: {}, at: "" } });
    expect(refillActs(none, "d:9")).toBe(none);
  });
  it("기준의 갈래를 바꾼 뒤 처음 보면 안 채우고 기준만 새로", () => {
    const s = sheet("a", { acts: { used: { explore: 2 }, at: "r:2026-12-19" } });
    expect(refillActs(s, "d:3").acts).toEqual({ used: { explore: 2 }, at: "d:3" });
  });
  it("가득 채우기 · 상태 칸의 겉(켜진 시스템 · 무제한 빼고)", () => {
    const s = sheet("a", { acts: { used: { explore: 2 }, at: "r:2026-12-20" } });
    expect(fillAct(s, "explore").acts!.used).toEqual({});
    expect(fillAct(fillAct(s, "all"), "all")).toEqual(fillAct(s, "all"));
    expect(actsView(s, kitOf(), (k) => k === "explore")).toEqual([{ k: "explore", left: 0, max: 2 }]);
    expect(actsView(s, kitOf(), () => false)).toEqual([]);
  });
  it("GM 채우기 — n번(쓴 수에서 빼고 하루 끝은 못 넘음) · 가득 · 안 쓴 종류는 그대로(D11-W5-3 14장)", () => {
    const s = sheet("a", { acts: { used: { explore: 2, search: 1 }, at: "r:2026-12-20" } });
    expect(giveAct(s, "explore", 1).acts).toEqual({ used: { explore: 1, search: 1 }, at: "r:2026-12-20" });
    expect(giveAct(s, "explore", 5).acts!.used).toEqual({ search: 1 });
    expect(giveAct(s, "search", "full").acts!.used).toEqual({ explore: 2 });
    expect(giveAct(s, "craft", 3)).toBe(s);
    expect(giveAct(sheet("b"), "explore", "full")).toEqual(sheet("b"));
  });
  it("효과 '행동 횟수 채우기'(act_refill) — 가득 · 이미 가득이면 바뀐 것 없음", () => {
    const s = sheet("a", { acts: { used: { explore: 2 }, at: "r:2026-12-20" } });
    const e: Effect = { k: "act_refill", pick: "explore", tg: "me", parts: [], min: null, max: null, unit: "n", dur: "now", cond: "none" };
    const got = applyEffects([e], new Map([["a", s]]), { me: "a", pick: null, room: ["a"] }, { ctx: "item", from: "각성제", ref: null }, kitOf(), 0);
    expect(got.changes).toEqual([{ t: "act", who: "a", k: "explore", to: 2, max: 2 }]);
    expect(actLeft(got.all.get("a")!, kitOf(), "explore")).toBe(2);
    const again = applyEffects([e], got.all, { me: "a", pick: null, room: ["a"] }, { ctx: "item", from: "각성제", ref: null }, kitOf(), 0);
    expect(again.changes).toEqual([]);
  });
});

/** 하루 가득을 by만큼 바꾸는 줄 */
const capFx = (by: number): Sheet["fx"][number] => ({ id: "cap", k: "act_max", pick: "explore", amt: by, unit: "n", cond: "none", condP: null, condV: null, ctx: "reward", from: "비탈", ref: null, ends: "time", left: null, until: NOW + H, ord: 1 });
describe("깎여서 0이 된 것은 무제한이 아니라 0 / 0(확인 고침 2027-01-02)", () => {
  const zero = (by = -2) => sheet("a", { fx: [capFx(by)] });
  it("남은 수 0 · 못 씀 · 상태 칸에 0 / 0 · 세계 설정이 0이면 그대로 무제한", () => {
    const k = kitOf();
    for (const by of [-2, -9]) expect([actMax(zero(by), k, "explore"), actLeft(zero(by), k, "explore"), spendAct(zero(by), k, "explore", 1)]).toEqual([0, 0, null]);
    expect(actsView(zero(), k, () => true)).toEqual([{ k: "explore", left: 0, max: 0 }]);
    const free = sheet("a", { fx: [{ ...capFx(-5), pick: "search" }] });
    expect([actMax(free, k, "search"), actLeft(free, k, "search"), spendAct(free, k, "search", 3)]).toEqual([null, null, free]);
  });
  it("진입 · 이동 비용 · [효과] 블록으로 깎은 바로 뒤에도 막혀요", () => {
    const k = kitOf();
    const e = entry([], { act: "explore", actN: 1 }, "잔해 뒤지기");
    const b = boardOf({ sheets: new Map([["a", zero()], ["b", sheet("b")]]) });
    expect([chipsFor(b, k, [e], "a")[0]!.lock, press(b, k, e, "a")]).toEqual(["행동 횟수(탐색) 없음", { ok: false, why: "act_none", msg: "explore" }]);
    const c = boardOf();
    press(c, k, entry([{ id: "x", t: "effect", v: { list: [{ k: "act_max", pick: "explore", tg: "me", parts: [{ sign: -1, kind: "num", v: 2 }], min: null, max: null, unit: "n", dur: "day", cond: "none" }], who: "presser" } }]), "a");
    expect(texts(c).some((t) => t.includes("탐색 행동 횟수 최대 −2"))).toBe(true);
    expect(press(c, k, e, "a").ok).toBe(false);
    const p = P("p2", "창고", { cost: { on: true, rows: [{ k: "act", x: "explore", n: 1 }] } });
    expect(costLack(p, [zero()], { kit: k, on: () => true })).toEqual([expect.objectContaining({ k: "act", have: 0, need: 1 })]);
  });
});

describe("[잃기] · [얻기]의 행동 횟수(확인 고침 2027-01-02)", () => {
  const lose = (cnt: string, o: object = {}) => entry([{ id: "l", t: "lose", v: { kind: "act", name: "explore", cnt, who: "presser", ...o } }]);
  const gain = (cnt: string, o: object = {}) => entry([{ id: "g", t: "gain", v: { kind: "act", name: "explore", cnt, to: "presser", ...o } }]);
  const act = (e: Entry): Entry => ({ ...e, kind: "act" }); // 탐색을 끈 세계에서도 눌리는 버튼
  const left = (b: Board, k = kitOf()) => [actLeft(b.sheets.get("a")!, k, "explore"), actMax(b.sheets.get("a")!, k, "explore")];
  it("최대는 그대로 남은 수만 — 2/2 → 1/2 → 0/2(막힘) · 더 잃을 것이 없으면 GM에게만 · 돌려주면 다시 됨", () => {
    const b = boardOf();
    press(b, kitOf(), lose("1"), "a");
    expect([left(b), texts(b).at(-1)]).toEqual([[1, 2], "[a] 하나 — 행동 횟수(탐색) 1 잃음 · 남은 횟수 1 / 2"]);
    press(b, kitOf(), lose("5"), "a"); // 남은 것보다 많으면 남은 만큼만
    expect([left(b), texts(b).at(-1)]).toEqual([[0, 2], "[a] 하나 — 행동 횟수(탐색) 1 잃음 · 남은 횟수 0 / 2"]);
    expect(press(b, kitOf(), entry([], { act: "explore", actN: 1 }), "a").ok).toBe(false);
    press(b, kitOf(), lose("1"), "a");
    expect(texts(b).at(-1)).toMatch(/^\[gm\] .*하나 — 행동 횟수\(탐색\) 남은 것 없음, 그대로/);
    press(b, kitOf(), gain("1"), "a");
    expect([left(b), texts(b).at(-1)]).toEqual([[1, 2], "[a] 하나 — 행동 횟수(탐색) 1 회복 · 남은 횟수 1 / 2"]);
    press(b, kitOf(), gain("9"), "a"); // 하루 끝을 못 넘어요
    expect(left(b)).toEqual([2, 2]);
  });
  it("무제한 · 끈 시스템 · 안 고른 종류는 아무것도 안 바뀌고 GM에게만 한 줄", () => {
    for (const [e, o] of [[lose("1", { name: "search" }), {}], [lose("1", { name: "" }), {}], [gain("1", { name: "search" }), {}], [lose("1"), { sys: { ...readSys(null), explore: false } }]] as const) {
      const b = boardOf(o);
      expect(press(b, kitOf(), act(e), "a").ok).toBe(true);
      expect([b.sheets.get("a")!.acts, texts(b).some((t) => t.includes("남은 횟수")), texts(b).at(-1)!.startsWith("[gm]")]).toEqual([undefined, false, true]);
    }
  });
  it("숫자는 그 사람의 줄에만 — 방에서 정한 사람의 카드에는 이름만(P5)", () => {
    const b = boardOf();
    press(b, kitOf(), lose("1", { who: "picked" }), "a");
    expect(b.run?.wait?.t).toBe("pick");
    answer(b, kitOf(), "l", "a", false, { t: "choose", char: "b" });
    const card = b.out.fixes.at(-1)!.card as { st: string; rows: { n: string; t: string }[] };
    expect([card.st, card.rows.map((r) => [r.n, r.t])]).toEqual(["done", [["두리", "행동 횟수(탐색)"]]]);
    expect(b.out.lines.filter((l) => l.text.includes("남은 횟수")).map((l) => [l.scope, l.to])).toEqual([["chars", ["b"]]]);
  });
  it("같은 방 전원 · 주사위 · 최대가 줄어 쓴 수가 더 많을 때도 돌려준 만큼 남아요", () => {
    const b = boardOf();
    press(b, kitOf({ roll: () => 1 }), lose("1d2", { who: "room" }), "a");
    expect([...b.sheets.values()].map((s) => s.acts?.used.explore)).toEqual([1, 1]);
    const s = sheet("a", { fx: [capFx(-1)], acts: { used: { explore: 2 }, at: "r:2026-12-20" } });
    const got = backAct(s, kitOf(), "explore", 1);
    expect([actLeft(s, kitOf(), "explore"), got.got, actLeft(got.s, kitOf(), "explore")]).toEqual([0, 1, 1]);
    expect([loseAct(s, kitOf(), "explore", 1).took, loseAct(s, kitOf(), "search", 1).took]).toEqual([0, 0]);
  });
});

describe("진입의 행동 횟수 소모(Y77)", () => {
  const e = entry([], { act: "explore", actN: 1 }, "잔해 뒤지기");
  it("칩에 꼬리표 · 쓰면 누른 사람에게만 남은 수 · 모자라면 막힘(횟수 · 턴 · 줄 0)", () => {
    const b = boardOf();
    expect(chipsFor(b, kitOf(), [e], "a")[0]!.act).toEqual({ k: "explore", n: 1 });
    expect(press(b, kitOf(), e, "a").ok).toBe(true);
    expect(texts(b)).toContain("[a] 행동 횟수(탐색) 1 사용 · 남은 횟수 1 / 2");
    press(b, kitOf(), e, "a");
    expect(chipsFor(b, kitOf(), [e], "a")[0]!.lock).toBe("행동 횟수(탐색) 없음");
    const n = b.out.lines.length;
    b.out.turned.clear();
    expect(press(b, kitOf(), e, "a")).toEqual({ ok: false, why: "act_none", msg: "explore" });
    expect(b.out.lines.length).toBe(n);
    expect(b.out.turned.size).toBe(0);
  });
  it("GM이 누르면 행동 횟수를 안 써요 · 시스템이 꺼져 있으면 칸을 안 봐요", () => {
    const b = boardOf();
    press(b, kitOf(), e, null);
    expect(b.sheets.get("a")!.acts).toBeUndefined();
    const off = boardOf({ sys: { ...readSys(null), search: true, explore: false } });
    const s = readEntry({ id: "e2", place_id: null, name: "뒤지기", kind: "search", ord: 1, rev: 1, data: { act: "explore", actN: 1, blocks: [] } });
    expect(chipsFor(off, kitOf(), [s], "a")[0]!.act).toBeUndefined();
    expect(press(off, kitOf(), s, "a").ok).toBe(true);
    expect(off.sheets.get("a")!.acts).toBeUndefined();
  });
});

describe("이동 비용 '행동 횟수'", () => {
  const p = P("p2", "창고 뒤편", { cost: { on: true, rows: [{ k: "act", x: "explore", n: 1 }, { k: "coin", n: 2 }] } });
  const act = { kit: kitOf(), on: (k: string) => k === "explore" };
  it("모자라면 막힘 · 내면 함께 빠져요 · 글에 같이", () => {
    const empty = sheet("a", { acts: { used: { explore: 2 }, at: "r:2026-12-20" } });
    expect(costLack(p, [empty], act)).toEqual([{ id: "a", name: "하나", k: "act", x: "explore", have: 0, need: 1 }]);
    const paid = payCost(p, sheet("a"), act);
    expect(paid.money).toBe(8);
    expect(paid.acts!.used).toEqual({ explore: 1 });
    expect(costText(p, "코인", () => "", act.on)).toBe("행동 횟수(탐색) 1 · 코인 2");
  });
  it("시스템이 꺼졌거나 셈할 것이 없으면 행동 횟수 줄은 안 봐요(옛 부르는 곳 = 건너뛴 비용)", () => {
    expect(costLack(p, [sheet("a", { acts: { used: { explore: 2 }, at: "" } })], { ...act, on: () => false })).toEqual([]);
    expect(costText(p, "코인", () => "", () => false)).toBe("코인 2");
    const got = moveCheck({ from: null, to: p, links: [], linkOnly: false, look: { chars: [], cond: () => ({ char: null, flagOn: () => false, roomN: 1, sysOn: () => true, kit: kitOf(), day: 1, seen: () => false, place: null }) }, movers: [sheet("a")] });
    expect(got.ok && got.skipped.map((r) => r.k)).toEqual(["act"]);
  });
});

describe("장소 효과(placeFx.ts)", () => {
  const herb = P("herb", "약초밭", { eff: { on: true, list: [fx("hp", 5, "enter"), fx("hp", -2, "pturn"), fx("hp", -3, "phour", { durN: 2 }), fx("stat", 1, "always", { pick: "s1" })] } });
  it("때마다 나눠요 · 이 세계에서 아직 걸 수 없는 효과는 따로", () => {
    expect(placeEffects(herb, kitOf(), "enter").list.map((e) => e.k)).toEqual(["hp"]);
    expect(placeEffects(herb, kitOf(), "always").list.map((e) => e.k)).toEqual(["stat"]);
    const later = P("x", "x", { eff: { on: true, list: [fx("gauge_slow", 10, "enter", { pick: "" })] } });
    expect(placeEffects(later, kitOf(), "enter").list).toEqual([]);
    expect(placeEffects(P("off", "off", { eff: { on: false, list: [fx("hp", 5, "enter")] } }), kitOf(), "enter").list).toEqual([]);
  });
  it("들어올 때 한 번 · 한 줄", () => {
    const got = placeOn(herb, placeEffects(herb, kitOf(), "enter").list, sheet("a"), kitOf());
    expect(got.s.bars.hp).toBe(55);
    expect(got.text).toContain("하나");
  });
  it("머무는 동안 — 저장하지 않고 셀 때만(떠나면 저절로 끝)", () => {
    const k = kitOf();
    const rows = stayRows(herb, sheet("a"), k);
    expect(rows).toHaveLength(1);
    expect(scoreOf(sheet("a"), { ...k, stay: new Map([["a", rows]]) }, "stat", "s1")).toBe(4);
    expect(scoreOf(sheet("a"), k, "stat", "s1")).toBe(3);
  });
  it("실제 N시간마다 — 처음 보면 세기 시작 · 밀린 만큼 한꺼번에 · 쉬는 중엔 안 흘러요 · 다른 장소면 다시", () => {
    const k0 = kitOf();
    const start = hourOn(herb, sheet("a"), k0, false);
    expect(start.s.pat).toEqual({ p: "herb", t: NOW, l: NOW, c: [0] });
    expect(start.text).toBe("");
    const later = hourOn(herb, start.s, kitOf({ now: NOW + 5 * H }), false);
    expect(later.s.bars.hp).toBe(44); // 2시간마다 −3 × 2
    expect(later.text).toContain("2번");
    expect(later.s.pat!.c).toEqual([2]);
    // 같은 때에 다시 보면 또 안 걸려요
    expect(hourOn(herb, later.s, kitOf({ now: NOW + 5 * H }), false).s.bars.hp).toBe(44);
    // 쉬는 중 3시간 → 그만큼 뒤로 밀려요
    const rest = hourOn(herb, later.s, kitOf({ now: NOW + 8 * H }), true);
    expect(rest.s.bars.hp).toBe(44);
    const back = hourOn(herb, rest.s, kitOf({ now: NOW + 9 * H }), false);
    expect(back.s.bars.hp).toBe(41); // 쉰 3시간을 빼면 6시간 = 3번째
    // 다른 장소의 자리는 처음부터
    const other = hourOn(herb, { ...back.s, pat: { p: "zz", t: 0, l: 0, c: [9] } }, kitOf({ now: NOW + 99 * H }), false);
    expect(other.s.bars.hp).toBe(41);
    expect(other.s.pat!.p).toBe("herb");
  });
  it("턴마다 — 그 캐릭터의 턴에 그 캐릭터에게만", () => {
    const b = boardOf({ place: "herb", places: new Map([["herb", herb]]) });
    press(b, kitOf(), entry([], {}, "그냥"), "a");
    expect(b.sheets.get("a")!.bars.hp).toBe(48);
    expect(b.sheets.get("b")!.bars.hp).toBe(50);
    expect(texts(b).some((t) => t.startsWith("약초밭: "))).toBe(true);
  });
  it("장소 카드의 겉 — 언제 · 무엇", () => {
    const list = placeEffects(herb, kitOf(), "phour").list;
    expect(placeFxFace(list[0]!, RULES)).toEqual({ when: "실제 2시간마다", text: expect.stringContaining("−3") });
    expect(placeFxFace(placeEffects(herb, kitOf(), "always").list[0]!, RULES)).toEqual({ when: "머무는 동안", text: "힘 +1" });
  });
});
