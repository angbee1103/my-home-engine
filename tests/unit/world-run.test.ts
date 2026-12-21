import { describe, expect, it } from "vitest";
import { readBlocks, readEntry, type Entry } from "@/lib/world/engine/blocks";
import { check1 } from "@/lib/world/engine/cond";
import { answer, chipsFor, dayKey, entryKey, keysFor, newOut, boardBase, press, settle, voidRun, type BChar, type Board } from "@/lib/world/engine/run";
import type { Kit, Sheet } from "@/lib/world/engine/types";
import { methodOf, LISTS_0 } from "@/lib/world/items";
import { RULES_0 } from "@/lib/world/rules";
import { ROLL_0, readRoll, readSys } from "@/lib/world/rollRules";
import { readChoice, readJudge } from "@/lib/world/runCards";

/** 블록 엔진(W4-①) — DB 없이 판(Board)만으로. 진짜 문으로 하는 일은 tests/db/world-run.test.ts */
const NOW = Date.UTC(2026, 11, 18, 3); // 한국 12시
function kitOf(dice: number[] = [], o: Partial<Kit> = {}): Kit {
  let n = 0;
  const q = [...dice];
  return { rules: { ...RULES_0, stats: [{ id: "s1", n: "힘" }, { id: "s2", n: "민첩" }] }, item: () => undefined, method: (c) => methodOf(LISTS_0, c), now: NOW, roll: (_a, m) => q.shift() ?? m, id: () => `id-${++n}`, battle: false, ...o };
}
const sheet = (id: string, o: Partial<Sheet> = {}): Sheet => ({ id, name: id, alive: true, stats: { s1: 3, s2: 1 }, traits: {}, bars: { hp: 100, pol: 0, men: 100 }, money: 0, bag: [], fx: [], held: {}, claims: [], ...o });
const ch = (id: string, o: Partial<BChar> = {}): BChar => ({ id, name: id === "a" ? "하나" : id === "b" ? "두리" : "세나", owner: `u-${id}`, alive: true, busy: null, ...o });
function boardOf(chars = ["a", "b"], o: Partial<Board> = {}): Board {
  return {
    room: "r1", sysName: "시스템", chars: chars.map((c) => ch(c)), sheets: new Map(chars.map((c) => [c, sheet(c)])),
    flags: { scope: new Map([["door", "world"], ["lit", "room"], ["key", "char"]]), names: new Map([["door", "문"], ["lit", "불"], ["key", "열쇠"]]), on: new Set() }, coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map(),
    run: null, roll: ROLL_0, sys: readSys(null), out: newOut(), ...boardBase(), ...o,
  };
}
const entry = (blocks: unknown[], d: Record<string, unknown> = {}, name = "문 열기"): Entry => readEntry({ id: "e1", place_id: null, name, kind: "search", ord: 1, rev: 1, data: { ...d, blocks } });
const T = (id: string, body: string, v: Record<string, unknown> = {}) => ({ id, t: "text", v: { body: [{ t: body }], ...v } });
const texts = (b: Board) => b.out.lines.map((l) => (l.scope === "gm" ? `[gm] ${l.text}` : l.scope === "chars" ? `[${l.to.join(",")}] ${l.text}` : l.text));

describe("블록 묶음 읽기", () => {
  it("모르는 종류 · 겹친 번호 · 그 블록에 없는 갈래는 버려요", () => {
    const b = readBlocks([
      T("x1", "가"), T("x1", "겹침"), { id: "x2", t: "nope" },
      { id: "x3", t: "roll", v: { kind: "search", dc: 12 }, br: [{ k: "ok", ch: [T("x4", "성공")] }, { k: "zzz", ch: [T("x5", "버림")] }] },
    ]);
    expect(b.map((x) => x.id)).toEqual(["x1", "x3"]);
    expect(b[1]!.br.map((x) => x.k)).toEqual(["ok"]);
  });
  it("깊이 · 개수에 끝이 있어요", () => {
    let deep: unknown = [T("z", "끝")];
    for (let i = 0; i < 12; i++) deep = [{ id: `d${i}`, t: "cond", v: { what: "flag", name: "door", st: "on" }, br: [{ k: "yes", ch: deep }] }];
    let n = 0;
    const count = (l: ReturnType<typeof readBlocks>): void => l.forEach((x) => { n++; x.br.forEach((y) => count(y.ch)); });
    count(readBlocks(deep));
    expect(n).toBeLessThan(13);
  });
});

describe("누르기 · 이야기 블록", () => {
  it("누른 줄 → 글 → 끝, 턴이 한 번 지나요", () => {
    const b = boardOf();
    const r = press(b, kitOf(), entry([T("t1", "문이 열렸어요."), T("t2", "하나에게만", { to: "presser" })]), "a");
    expect(r).toEqual({ ok: true, run: null });
    expect(texts(b)).toEqual(['하나가 "문 열기"를 눌렀어요.', "문이 열렸어요.", "[a] 하나에게만"]);
    expect(b.out.turned.has("a")).toBe(true);
    expect(b.run).toBeNull();
  });
  it("GM이 누르면 누른 줄 · 턴 · 횟수가 없어요", () => {
    const b = boardOf();
    press(b, kitOf(), entry([T("t1", "가")], { cnt: "n", cntN: 1 }), null);
    expect(texts(b)).toEqual(["가"]);
    expect(b.out.turned.size).toBe(0);
    expect(b.bump.size).toBe(0);
  });
  it("조건이 안 맞으면 숨김은 없는 것처럼, 잠금은 잠긴 문구", () => {
    const cond = [{ what: "flag", name: "door", st: "on" }];
    expect(press(boardOf(), kitOf(), entry([], { conds: cond }), "a")).toEqual({ ok: false, why: "entry_gone" });
    expect(press(boardOf(), kitOf(), entry([], { conds: cond, hide: "lock", lock: "열쇠가 필요해요" }), "a")).toEqual({ ok: false, why: "locked", msg: "열쇠가 필요해요" });
    const b = boardOf();
    b.flags.on.add("door");
    expect(press(b, kitOf(), entry([], { conds: cond }), "a").ok).toBe(true);
  });
  it("횟수 — 캐릭터마다 · 방마다 · 세계 하나 · 하루 N번(새벽 5시에 바뀜)", () => {
    const e = entry([], { cnt: "n", cntN: 1, cntBy: "room" });
    const b = boardOf();
    expect(press(b, kitOf(), e, "a").ok).toBe(true);
    expect(press(b, kitOf(), e, "b")).toEqual({ ok: false, why: "count_end" });
    expect([...b.bump]).toEqual([["e:e1:r:r1", 0]]);
    const d = entry([], { cnt: "daily", cntN: 2 });
    expect(entryKey(d, "a", "r1", NOW, 1)).toBe("e:e1:c:a:d:2026-12-18");
    // 한국 새벽 4시 59분은 아직 어제, 5시부터 오늘
    expect(dayKey(Date.UTC(2026, 11, 17, 19, 59))).toBe("2026-12-17");
    expect(dayKey(Date.UTC(2026, 11, 17, 20, 0))).toBe("2026-12-18");
    const chips = chipsFor(boardOf(), kitOf(), [d], "a");
    expect(chips).toEqual([{ id: "e1", name: "문 열기", kind: "search", left: 2, daily: true, lock: null }]);
  });
  it("진입 종류의 시스템이 꺼져 있으면 숨고 못 눌러요", () => {
    const b = boardOf();
    b.sys = { ...b.sys, search: false };
    expect(chipsFor(b, kitOf(), [entry([])], "a")).toEqual([]);
    expect(press(b, kitOf(), entry([]), "a")).toEqual({ ok: false, why: "entry_gone" });
  });
  it("한 번만 실행 — 두 번째에는 그 블록을 건너뛰어요", () => {
    const b = boardOf();
    const e = entry([T("t1", "처음만", { once: "room" }), T("t2", "늘")]);
    press(b, kitOf(), e, "a");
    b.out = newOut();
    press(b, kitOf(), e, "b");
    expect(texts(b)).toEqual(['두리가 "문 열기"를 눌렀어요.', "늘"]);
    expect(keysFor([e], e.blocks, ["a"], "r1", NOW, 1)).toContain("o:t1:r:r1");
  });
  it("모든 대화방 공지는 방 '*'로 나가요", () => {
    const b = boardOf();
    press(b, kitOf(), entry([T("t1", "공지", { dest: "all" })]), null);
    expect(b.out.lines[0]).toMatchObject({ room: "*", notice: true, text: "공지" });
  });
  it("랜덤 대사는 무게로 하나", () => {
    const b = boardOf();
    press(b, kitOf([3]), entry([{ id: "r", t: "rand", v: { list: [{ t: "가", w: 2 }, { t: "나", w: 1 }, { t: "다", w: 1 }] } }]), null);
    expect(texts(b)).toEqual(["나"]);
  });
});

describe("선택지", () => {
  const C = (who: string, extra: Record<string, unknown> = {}) => ({
    id: "c1", t: "choice", v: { q: "어디로?", who, opts: [{ t: "왼쪽" }, { t: "오른쪽" }, { t: "비밀", c: { what: "flag", name: "door", st: "on" } }], ...extra },
    br: [{ k: "0", ch: [T("l", "왼쪽 길")] }, { k: "1", ch: [T("r", "오른쪽 길")] }],
  });
  it("누른 사람이 골라요 — 다른 사람은 못 골라요 · 다른 방 행동이 묶여요", () => {
    const b = boardOf();
    const e = entry([C("presser"), T("after", "합류")]);
    press(b, kitOf(), e, "a");
    expect(b.run?.bound).toEqual(["a"]);
    const card = readChoice(b.out.lines[1]!.card);
    expect(card?.opts.map((o) => o.t)).toEqual(["왼쪽", "오른쪽"]);
    expect(answer(b, kitOf(), "c1", "b", false, { t: "pick", n: 0 })).toEqual({ ok: false, why: "not_yours" });
    expect(answer(b, kitOf(), "c1", "a", false, { t: "pick", n: 2 })).toEqual({ ok: false, why: "bad_pick" });
    expect(answer(b, kitOf(), "nope", "a", false, { t: "pick", n: 0 })).toEqual({ ok: false, why: "late" });
    b.out = newOut();
    expect(answer(b, kitOf(), "c1", "a", false, { t: "pick", n: 1 }).ok).toBe(true);
    expect(texts(b)).toEqual(["오른쪽 길", "합류"]);
    expect(b.out.fixes[0]!.card).toMatchObject({ st: "done", pick: 1 });
    expect(b.run).toBeNull();
  });
  it("이 방에 다른 진입이 도는 중이면 못 눌러요", () => {
    const b = boardOf();
    press(b, kitOf(), entry([C("presser")]), "a");
    expect(press(b, kitOf(), entry([], {}, "다른 것"), "b")).toEqual({ ok: false, why: "room_busy", msg: "문 열기" });
  });
  it("잠긴 선택지는 잠금 모드면 잠긴 문구와 보여요", () => {
    const b = boardOf();
    press(b, kitOf(), entry([C("presser", { hideMode: "lock", lockMsg: "아직" })]), "a");
    expect(readChoice(b.out.lines[1]!.card)?.opts).toEqual([{ n: 0, t: "왼쪽" }, { n: 1, t: "오른쪽" }, { n: 2, t: "비밀", lock: "아직" }]);
  });
  it("다수결 — 동점이면 다시, 모두 고르면 결과", () => {
    const b = boardOf(["a", "b"]);
    press(b, kitOf(), entry([C("major")]), "a");
    answer(b, kitOf(), "c1", "a", false, { t: "pick", n: 0 });
    answer(b, kitOf(), "c1", "b", false, { t: "pick", n: 1 });
    expect(b.out.fixes.at(-1)!.card).toMatchObject({ tie: true, st: "wait" });
    expect(b.run?.wait).toBeTruthy();
    answer(b, kitOf(), "c1", "a", false, { t: "pick", n: 1 });
    b.out = newOut();
    answer(b, kitOf(), "c1", "b", false, { t: "pick", n: 1 });
    expect(texts(b)).toEqual(["오른쪽 길"]);
  });
  it("제한시간이 지나면 볼 때 계산으로 정해요(누른 사람 = 기본 선택지)", () => {
    const b = boardOf();
    press(b, kitOf(), entry([C("presser", { lim: 1, limU: "m", tdef: 1 })]), "a");
    expect(settle(b, kitOf([], { now: NOW + 30_000 }))).toBe(false);
    b.out = newOut();
    expect(settle(b, kitOf([], { now: NOW + 61_000 }))).toBe(true);
    expect(texts(b)).toEqual(["오른쪽 길"]);
    expect(b.out.fixes[0]!.card).toMatchObject({ st: "time" });
  });
  it("누른 사람이 방을 나가면 결과 없이 끝나요", () => {
    const b = boardOf();
    press(b, kitOf(), entry([C("presser")]), "a");
    b.chars = b.chars.filter((c) => c.id !== "a");
    b.out = newOut();
    expect(settle(b, kitOf())).toBe(true);
    expect(b.run).toBeNull();
    expect(b.out.lines).toEqual([]);
    expect(b.out.fixes[0]!.card).toMatchObject({ st: "void" });
  });
  it("고를 수 있는 것이 없으면 멈추지 않고 넘어가요", () => {
    const b = boardOf();
    press(b, kitOf(), entry([{ id: "c1", t: "choice", v: { q: "?", opts: [{ t: "비밀", c: { what: "flag", name: "door", st: "on" } }] } }, T("n", "다음")]), "a");
    expect(texts(b).at(-1)).toBe("다음");
    expect(b.run).toBeNull();
  });
});

describe("판정", () => {
  const R = (v: Record<string, unknown>) => ({
    id: "j1", t: "roll", v: { kind: "search", stat: "s1", dc: 8, ...v },
    br: [{ k: "ok", ch: [T("ok", "성공 갈래", { to: "branch" })] }, { k: "fail", ch: [T("no", "실패 갈래", { to: "branch" })] }, { k: "great", ch: [T("gr", "대성공 갈래")] }],
  });
  it("누른 사람 — 주사위 + 스탯 ≥ 목표면 성공 갈래", () => {
    const b = boardOf();
    press(b, kitOf([5]), entry([R({})]), "a");
    const j = readJudge(b.out.lines[1]!.card)!;
    expect(j.rolls[0]).toMatchObject({ n: "하나", dice: [5], stat: 3, total: 8, res: "ok" });
    expect(texts(b).at(-1)).toBe("[a] 성공 갈래");
  });
  it("결과만 보이기 · 숨긴 판정은 숫자가 카드에 없고 GM 덧칸에만", () => {
    const b = boardOf();
    b.roll = readRoll({ show: "result" });
    press(b, kitOf([1]), entry([R({ hide: true, hmsg: "뭔가 느꼈어요" })]), "a");
    const line = b.out.lines[1]!;
    const j = readJudge(line.card)!;
    expect([j.dc, j.die, j.rolls[0]!.dice, j.rolls[0]!.total, j.res]).toEqual([null, null, null, null, null]);
    expect(line.gm).toMatchObject({ t: "judge", judge: { dc: 8, res: "fail" } });
    expect(texts(b)).toContain("[a] 뭔가 느꼈어요");
  });
  it("대성공 · 대실패는 주사위 합으로(켰을 때만) — 대성공 갈래가 있으면 그쪽", () => {
    const b = boardOf();
    b.roll = { ...ROLL_0, critOn: true };
    press(b, kitOf([10]), entry([R({ crit: true })]), "a");
    expect(texts(b).at(-1)).toBe("대성공 갈래");
    const c = boardOf();
    c.roll = { ...ROLL_0, critOn: true };
    press(c, kitOf([1]), entry([R({ crit: true, dc: 0 })]), "a");
    expect(texts(c).at(-1)).toBe("[a] 실패 갈래");
  });
  it("전원 각자 — 과반(절반 넘게)", () => {
    const b = boardOf(["a", "b"]);
    press(b, kitOf(), entry([R({ who: "each", rule: "half" })]), "a");
    expect(answer(b, kitOf([5]), "j1", "a", false, { t: "roll" }).ok).toBe(true);
    expect(answer(b, kitOf([5]), "j1", "a", false, { t: "roll" })).toEqual({ ok: false, why: "not_yours" });
    b.out = newOut();
    answer(b, kitOf([1]), "j1", "b", false, { t: "roll" });
    // 하나 성공 · 두리 실패 → 절반이지 절반 넘지 않아요 → 실패 갈래, 그 갈래의 사람 = 두리
    expect(texts(b)).toEqual(["[b] 실패 갈래"]);
  });
  it("방에서 정한 사람 — GM이 골라요", () => {
    const b = boardOf(["a", "b"]);
    press(b, kitOf(), entry([R({ who: "picked" })]), null);
    expect(answer(b, kitOf([9]), "j1", null, true, { t: "choose", char: "zz" })).toEqual({ ok: false, why: "bad_pick" });
    expect(answer(b, kitOf([9]), "j1", null, true, { t: "choose", char: "b" }).ok).toBe(true);
    expect(texts(b).at(-1)).toBe("[b] 성공 갈래");
  });
  it("협동 — 정한 수가 모이면 스탯 합 + 주사위 하나(방법 가)", () => {
    const b = boardOf(["a", "b", "c"]);
    press(b, kitOf(), entry([R({ who: "coop", coop: 2, dc: 9 })]), "a");
    answer(b, kitOf(), "j1", "a", false, { t: "join" });
    expect(b.run?.wait).toBeTruthy();
    answer(b, kitOf([3]), "j1", "c", false, { t: "join" });
    const fix = b.out.fixes.at(-1)!;
    expect(readJudge(fix.card)!.rolls[0]).toMatchObject({ dice: [3], stat: 6, total: 9, res: "ok" });
    expect(texts(b).at(-1)).toBe("[a,c] 성공 갈래");
  });
  it("판정 종류의 시스템이 꺼져 있으면 건너뛰어요(GM에게만 한 줄)", () => {
    const b = boardOf();
    b.sys = { ...b.sys, battle: false };
    press(b, kitOf(), entry([R({ kind: "flee" }), T("n", "다음")]), "a");
    expect(texts(b).slice(1)).toEqual(["[gm] 시스템이 꺼져 있어서 판정을 건너뛰었어요", "다음"]);
  });
});

describe("확률 · 조건 · 끝 · 강제로 끝내기", () => {
  it("확률 갈래 · 조건 갈래 · 끝내기", () => {
    const b = boardOf();
    b.flags.on.add("key@a");
    press(b, kitOf([70]), entry([
      { id: "p", t: "prob", v: { rows: [{ p: 50 }, { p: 30 }] }, br: [{ k: "1", ch: [T("p1", "30% 갈래")] }] },
      { id: "c", t: "cond", v: { what: "flag", name: "key", st: "on" }, br: [{ k: "yes", ch: [T("y", "열쇠 있음"), { id: "end", t: "end", v: {} }] }] },
      T("never", "안 나와요"),
    ]), "a");
    expect(texts(b).slice(1)).toEqual(["[gm] 확률 70 → 2번째 갈래(30%)", "30% 갈래", "[gm] 조건 → 맞으면", "열쇠 있음"]);
  });
  it("조건 — 아이템 · 돈 · 스탯 · 방 인원", () => {
    const k = kitOf();
    const x = { char: sheet("a", { money: 50, bag: [{ id: "i", item: "apple", grade: null, n: 2, left: null, until: null, slot: null, at: 0, ord: 1 }] }), flagOn: () => false, roomN: 3, sysOn: () => true, kit: k };
    expect(check1({ what: "coin", name: "", st: "", cmp: "ge", val: 50 }, x)).toBe(true);
    expect(check1({ what: "item", name: "apple", st: "", cmp: "ge", val: 2 }, x)).toBe(true);
    expect(check1({ what: "item", name: "apple", st: "", cmp: "le", val: 0 }, x)).toBe(false);
    expect(check1({ what: "stat", name: "s1", st: "", cmp: "le", val: 3 }, x)).toBe(true);
    expect(check1({ what: "room", name: "", st: "", cmp: "eq", val: 3 }, x)).toBe(true);
    // 아직 생기지 않은 시스템의 조건은 "안 맞음"
    expect(check1({ what: "quest", name: "q1", st: "done", cmp: "ge", val: 0 }, x)).toBe(false);
  });
  it("GM의 강제로 끝내기 — 결과 없이 끝나고 한 줄", () => {
    const b = boardOf();
    press(b, kitOf(), entry([{ id: "c1", t: "choice", v: { q: "?", opts: [{ t: "가" }, { t: "나" }] } }]), "a");
    b.out = newOut();
    expect(voidRun(b, kitOf(), { gm: true }).ok).toBe(true);
    expect(texts(b)).toEqual(['GM이 진행 중이던 "문 열기"를 끝냈어요.']);
    expect(voidRun(b, kitOf(), { gm: true })).toEqual({ ok: false, why: "no_run" });
  });
  it("아직 돌리지 않는 블록은 지나가요(GM에게만 한 줄)", () => {
    const b = boardOf();
    press(b, kitOf(), entry([{ id: "g", t: "quest", v: { quest: "x" } }, T("n", "다음")]), "a");
    // 시스템이 생기는 묶음에서 도는 블록(퀘스트 = W6-② · 상점 · 선물은 W6-①부터 돌아요 — world-mpc 시험)
    expect(texts(b).slice(1)).toEqual(["[gm] 아직 이 세계에서 돌지 않는 블록이라 건너뛰었어요(quest)", "다음"]);
  });
  it("행동 못 함(모든 행동)에 걸리면 못 누르지만 턴은 지나요", () => {
    const b = boardOf();
    b.sheets.set("a", sheet("a", { fx: [{ id: "f", k: "stun", pick: "all", n: 0, unit: "n", dur: "turn", left: 1, until: null, src: "x", from: "", at: 0 } as unknown as Sheet["fx"][number]] }));
    const r = press(b, kitOf(), entry([T("t", "가")]), "a");
    expect(r).toMatchObject({ ok: true, stuck: true });
    expect(texts(b)).toEqual([]);
  });
});
