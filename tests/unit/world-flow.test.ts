import { describe, expect, it } from "vitest";
import { readEntry, type Entry } from "@/lib/world/engine/blocks";
import { answer, boardBase, newOut, press, settle, voidRun, type BChar, type Board } from "@/lib/world/engine/run";
import { myVotes, stopTimer, tidyTimer, timerFace } from "@/lib/world/engine/flow";
import type { Kit, Sheet } from "@/lib/world/engine/types";
import { methodOf, LISTS_0 } from "@/lib/world/items";
import { RULES_0 } from "@/lib/world/rules";
import { ROLL_0, readSys } from "@/lib/world/rollRules";
import { readFlow } from "@/lib/world/flowCards";
import { dayLabel, dayLine, readDayRules } from "@/lib/world/day";

/** 흐름 블록(W4-③) — 투표 · 퍼즐 · 제한시간 · 시간 넘기기 · 엔딩 · 잠깐 멈춤. DB 없이 판만으로 */
const NOW = Date.UTC(2026, 11, 18, 3);
function kitOf(dice: number[] = [], o: Partial<Kit> = {}): Kit {
  let n = 0;
  const q = [...dice];
  return { rules: RULES_0, item: () => undefined, method: (c) => methodOf(LISTS_0, c), now: NOW, roll: (_a, m) => q.shift() ?? m, id: () => `id-${++n}`, battle: false, ...o };
}
const sheet = (id: string): Sheet => ({ id, name: id, alive: true, stats: {}, traits: {}, bars: { hp: 100, pol: 0, men: 100 }, money: 0, bag: [], fx: [], held: {}, claims: [] });
const ch = (id: string, o: Partial<BChar> = {}): BChar => ({ id, name: id === "a" ? "하나" : id === "b" ? "두리" : "세나", owner: `u-${id}`, alive: true, busy: null, ...o });
const SYS = { vote: true, puzzle: true, timer: true, endings: true };
function boardOf(chars = ["a", "b"], o: Partial<Board> = {}): Board {
  return {
    room: "r1", sysName: "시스템", chars: chars.map((c) => ch(c)), sheets: new Map(chars.map((c) => [c, sheet(c)])),
    flags: { scope: new Map([["safe", "room"], ["key", "char"]]), names: new Map([["safe", "안전"], ["key", "열쇠"]]), on: new Set() }, coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map(),
    run: null, roll: ROLL_0, sys: readSys(SYS), out: newOut(), ...boardBase(), ...o,
  };
}
const entry = (blocks: unknown[], name = "흐름"): Entry => readEntry({ id: "e1", place_id: null, name, kind: "act", ord: 1, rev: 1, data: { blocks } });
const T = (id: string, body: string) => ({ id, t: "text", v: { body: [{ t: body }] } });
const texts = (b: Board) => b.out.lines.map((l) => (l.scope === "gm" ? `[gm] ${l.text}` : l.text));
/** 새 판(같은 세계의 다음 요청) — 흐름 · 제한시간 · 일차는 이어요 */
const again = (b: Board): Board => ({ ...b, out: newOut() });
const at = (k: Kit, ms: number): Kit => ({ ...k, now: NOW + ms });
const lastCard = (b: Board, id: string) => [...b.out.fixes].reverse().find((f) => f.id === id)?.card as Record<string, unknown> | undefined;

describe("투표", () => {
  const V = (v: Record<string, unknown>, br: unknown[] = []) => ({ id: "v", t: "vote", v: { q: "어디로?", opts: ["북", "남"], ...v }, br });
  it("모두 내면 닫혀요 · 이긴 갈래로 가요 · 익명이면 표의 주인이 카드에 안 남아요(P20)", () => {
    const b = boardOf();
    press(b, kitOf(), entry([V({ closeBy: "all", open: false }, [{ k: "0", ch: [T("n", "북으로")] }, { k: "1", ch: [T("s", "남으로")] }])]), "a");
    const card = b.out.lines.find((l) => l.kind === "vote")!;
    expect(b.run?.wait?.t).toBe("vote");
    expect(b.out.notes).toEqual([{ kind: "w_vote", to: "room" }]);
    const b2 = again(b);
    expect(answer(b2, kitOf(), "v", "a", false, { t: "vote", n: 1 }).ok).toBe(true);
    expect(myVotes(b2, ["a"])).toEqual([{ card: card.id, char: "a", pick: 1 }]);
    expect(myVotes(b2, ["b"])).toEqual([]);
    expect(answer(b2, kitOf(), "v", "b", false, { t: "vote", n: 1 }).ok).toBe(true);
    expect(texts(b2)).toContain("남으로");
    expect(b2.run).toBeNull();
    const done = readFlow("vote", lastCard(b2, card.id));
    expect(done && done.t === "vote" && done.st).toBe("done");
    // 낼 수 있는 사람(voters)은 보여도 누가 무엇을 골랐는지는 없어요
    expect(done && done.t === "vote" && done.picks).toEqual([]);
    expect(done && done.t === "vote" && done.tally).toEqual([0, 2]);
  });
  it("공개 투표는 누가 골랐는지 보여요", () => {
    const b = boardOf();
    press(b, kitOf(), entry([V({ closeBy: "all", open: true })]), "a");
    const id = b.out.lines.find((l) => l.kind === "vote")!.id;
    const b2 = again(b);
    answer(b2, kitOf(), "v", "a", false, { t: "vote", n: 0 });
    const c = readFlow("vote", lastCard(b2, id));
    expect(c && c.t === "vote" && c.picks).toEqual([{ id: "a", n: "하나", pick: 0 }]);
  });
  it("동점 — 다시 투표 · GM이 정함(GM에게 알림)", () => {
    const b = boardOf();
    press(b, kitOf(), entry([V({ closeBy: "all", tie: "again" })]), "a");
    const b2 = again(b);
    answer(b2, kitOf(), "v", "a", false, { t: "vote", n: 0 });
    answer(b2, kitOf(), "v", "b", false, { t: "vote", n: 1 });
    expect(texts(b2)).toContain("동점이라 다시 투표해요.");
    expect(b2.run?.wait?.t === "vote" && b2.run.wait.round).toBe(2);

    const g = boardOf();
    press(g, kitOf(), entry([V({ closeBy: "all", tie: "gm" }, [{ k: "1", ch: [T("s", "남으로")] }])]), "a");
    const g2 = again(g);
    answer(g2, kitOf(), "v", "a", false, { t: "vote", n: 0 });
    answer(g2, kitOf(), "v", "b", false, { t: "vote", n: 1 });
    expect(g2.out.notes).toContainEqual({ kind: "w_vote", to: "gm" });
    expect(answer(g2, kitOf(), "v", "a", false, { t: "tie", n: 1 }).ok).toBe(false);
    const g3 = again(g2);
    expect(answer(g3, kitOf(), "v", null, true, { t: "tie", n: 1 }).ok).toBe(true);
    expect(texts(g3)).toContain("남으로");
  });
  it("시간이 끝나면 볼 때 닫혀요 · 아무도 안 냈으면 무작위", () => {
    const b = boardOf();
    press(b, kitOf(), entry([V({ closeBy: "time", close: 5 }, [{ k: "1", ch: [T("s", "남으로")] }])]), "a");
    const b2 = again(b);
    expect(settle(b2, at(kitOf(), 60_000))).toBe(false);
    expect(settle(b2, at(kitOf([2]), 5 * 60_000 + 1))).toBe(true);
    expect(texts(b2)).toContain("남으로");
  });
  it("캐릭터 투표 — 뽑힌 사람이 그 뒤 블록의 \"누른 사람\"(동점이면 모두)", () => {
    const b = boardOf(["a", "b", "c"]);
    press(b, kitOf(), entry([V({ cand: "chars", closeBy: "all" }, [{ k: "picked", ch: [{ id: "t", t: "text", v: { body: [{ t: "뽑혔어요" }], to: "presser" } }] }])]), "a");
    const b2 = again(b);
    answer(b2, kitOf(), "v", "a", false, { t: "vote", n: 1 });
    answer(b2, kitOf(), "v", "b", false, { t: "vote", n: 2 });
    answer(b2, kitOf(), "v", "c", false, { t: "vote", n: 0 });
    const l = b2.out.lines.find((x) => x.text === "뽑혔어요")!;
    expect([...l.to].sort()).toEqual(["a", "b", "c"]);
  });
  it("시스템을 끈 세계는 건너뛰어요(GM에게만)", () => {
    const b = boardOf(["a"], { sys: readSys({}) });
    press(b, kitOf(), entry([V({}), T("n", "다음")]), "a");
    expect(texts(b).slice(1)).toEqual(["[gm] 시스템이 꺼져 있어서 투표를 건너뛰었어요", "다음"]);
  });
});

describe("퍼즐", () => {
  const P = (v: Record<string, unknown>) => ({ id: "p", t: "puzzle", v: { q: "암호는?", ans: ["Open Sesame"], ...v }, br: [{ k: "ok", ch: [T("o", "열렸어요")] }, { k: "fail", ch: [T("f", "잠겼어요")] }] });
  it("정답은 GM 덧칸에만 · 띄어쓰기 · 대소문자를 안 가려요", () => {
    const b = boardOf();
    press(b, kitOf(), entry([P({})]), "a");
    const card = b.out.lines.find((l) => l.kind === "puzzle")!;
    expect(JSON.stringify(card.card)).not.toContain("Sesame");
    expect(JSON.stringify(card.gm)).toContain("Open Sesame");
    const b2 = again(b);
    expect(answer(b2, kitOf(), "p", "b", false, { t: "guess", a: "  open  sesame " }).ok).toBe(true);
    expect(texts(b2)).toEqual(["두리가 정답을 맞혔어요!", "열렸어요"]);
  });
  it("틀리면 기회가 줄고 · 다 쓰면 실패 갈래 · 너무 빨리 다시 내면 막혀요", () => {
    const b = boardOf();
    press(b, kitOf(), entry([P({ tries: 2 })]), "a");
    const b2 = again(b);
    expect(answer(b2, kitOf(), "p", "a", false, { t: "guess", a: "x" }).ok).toBe(true);
    expect(answer(b2, at(kitOf(), 500), "p", "a", false, { t: "guess", a: "y" })).toEqual({ ok: false, why: "too_fast" });
    expect(answer(b2, at(kitOf(), 2000), "p", "a", false, { t: "guess", a: "y" }).ok).toBe(true);
    expect(texts(b2)).toEqual(['하나: "x" — 틀렸어요 (남은 1번)', '하나: "y" — 틀렸어요 (남은 0번)', "기회를 다 썼어요.", "잠겼어요"]);
  });
  it("GM · 방에 없는 사람은 답을 못 내요", () => {
    const b = boardOf();
    press(b, kitOf(), entry([P({})]), "a");
    expect(answer(again(b), kitOf(), "p", "z", false, { t: "guess", a: "x" }).ok).toBe(false);
    expect(answer(again(b), kitOf(), "p", null, true, { t: "guess", a: "x" })).toEqual({ ok: false, why: "not_yours" });
  });
});

describe("제한시간", () => {
  const TM = (v: Record<string, unknown>, after: unknown[] = []) => ({ id: "t", t: "timer", v: { label: "탈출", min: 10, ...v }, br: after.length ? [{ k: "after", ch: after }] : [] });
  it("카드를 내고 흐름은 바로 이어져요 · 시간이 끝나면 \"끝나면\" 갈래", () => {
    const b = boardOf();
    press(b, kitOf(), entry([TM({}, [T("x", "무너졌어요")]), T("n", "달려요")]), "a");
    expect(texts(b)).toEqual(['하나가 "흐름"을 눌렀어요.', "탈출", "달려요"]);
    expect(timerFace(b)).toMatchObject({ label: "탈출", lock: true });
    const b2 = again(b);
    expect(settle(b2, at(kitOf(), 9 * 60_000))).toBe(false);
    expect(settle(b2, at(kitOf(), 10 * 60_000))).toBe(true);
    expect(texts(b2)).toEqual(['"탈출" — 시간이 끝났어요.', "무너졌어요"]);
    expect(b2.timer).toBeNull();
  });
  it("끝나면 갈래가 이겨요 — 기다리던 흐름은 결과 없이 끝(확정 2026-12-19 · D11-W4-3 2장 ③)", () => {
    const b = boardOf();
    press(b, kitOf(), entry([TM({ min: 30, minU: "s" }, [T("x", "무너졌어요")]), { id: "p", t: "puzzle", v: { q: "?", ans: ["a"] }, br: [] }]), "a");
    expect(b.run?.wait?.t).toBe("puzzle");
    const b2 = again(b);
    expect(settle(b2, at(kitOf(), 31_000))).toBe(true);
    expect(texts(b2)).toEqual(['"탈출" — 시간이 끝났어요.', '시간이 끝나 "흐름"이 멈췄어요.', "무너졌어요"]);
  });
  it("멈추는 플래그가 켜지면 결과 없이 멈춰요(같은 거래에서)", () => {
    const b = boardOf();
    press(b, kitOf(), entry([TM({ stop: "flag", stopFlag: "safe" }, [T("x", "무너졌어요")])]), "a");
    expect(JSON.stringify(b.out.lines.find((l) => l.kind === "timer")?.gm)).toContain("멈추는 플래그: 안전");
    const b2 = again(b);
    b2.flags.on.add("safe@r");
    tidyTimer(b2, kitOf());
    expect(texts(b2)).toEqual(['"탈출" — 시간이 멈췄어요.']);
    expect(b2.timer).toBeNull();
  });
  it("새 제한시간은 앞 것을 덮어요 · GM이 멈추면 끝나면 갈래가 안 돌아요", () => {
    const b = boardOf();
    press(b, kitOf(), entry([TM({}), { ...TM({ label: "두 번째" }), id: "t2" }]), "a");
    expect(texts(b)).toContain('[gm] 앞 제한시간 "탈출"을 새 제한시간으로 바꿨어요');
    expect(b.timer?.label).toBe("두 번째");
    const b2 = again(b);
    expect(stopTimer(b2, kitOf()).ok).toBe(true);
    expect(texts(b2)).toEqual(['GM이 제한시간 "두 번째"를 멈췄어요.']);
    expect(stopTimer(again(b2), kitOf())).toEqual({ ok: false, why: "no_run" });
  });
});

describe("시간 넘기기 · 엔딩 · 잠깐 멈춤", () => {
  it("일차 +1 — 모든 방에 한 줄 · 흐름이 본 일차일 때만(R7)", () => {
    const b = boardOf();
    press(b, kitOf(), entry([{ id: "d", t: "time", v: { mode: "day" } }]), "a", 1);
    expect(b.day).toBe(2);
    expect(b.out.day).toBe(2);
    const l = b.out.lines.find((x) => x.kind === "day")!;
    expect(l.room).toBe("*");
    expect(l.text).toBe("2일차가 시작됐어요");
    expect(b.out.notes).toEqual([{ kind: "w_story", to: "world" }]);
    // 다른 방이 1일차를 보고 눌렀으면 넘기지 않아요
    const c = again({ ...b, run: null });
    press(c, kitOf(), entry([{ id: "d", t: "time", v: { mode: "day" } }]), "a", 1);
    expect(c.day).toBe(2);
    expect(texts(c)).toContain("[gm] 이미 2일차라 일차를 넘기지 않았어요");
  });
  it("일차 표시 방식", () => {
    expect(dayLabel(readDayRules({ dayFmt: "day" }), 3)).toBe("DAY 3");
    expect(dayLabel(readDayRules({ dayFmt: "own", dayOwn: "제N막" }), 3)).toBe("제3막");
    expect(dayLine(readDayRules({ dayOn: false }), 3, "")).toBe("다음 날이 됐어요");
    expect(dayLine(readDayRules({}), 3, "{일차}의 아침")).toBe("3일차의 아침");
  });
  it("엔딩 — 카드 · 본 엔딩 기록(엔딩 수집이 켜졌을 때) · 조건 \"본 엔딩\"", () => {
    const b = boardOf(["a", "b"], { endings: new Map([["e9", { n: "탈출 엔딩", card: "모두 빠져나왔다." }]]) });
    press(b, kitOf(), entry([{ id: "x", t: "ending", v: { name: "e9", to: "presser" } }]), "a");
    const l = b.out.lines.find((x) => x.kind === "ending")!;
    expect(readFlow("ending", l.card)).toMatchObject({ name: "탈출 엔딩", who: [{ id: "a", n: "하나" }] });
    expect(b.out.endings).toEqual([{ ending: "e9", chars: ["a"] }]);
    expect(b.seen.has("a:e9")).toBe(true);
    const off = boardOf(["a"], { sys: readSys({ endings: false }), endings: new Map([["e9", { n: "탈출 엔딩", card: "" }]]) });
    press(off, kitOf(), entry([{ id: "x", t: "ending", v: { name: "e9", to: "world" } }]), "a");
    expect(off.out.lines.some((x) => x.kind === "ending")).toBe(true);
    expect(off.out.endings).toEqual([]);
  });
  it("잠깐 멈춤은 빈 표시 줄 하나(서버는 기다리지 않아요)", () => {
    const b = boardOf();
    press(b, kitOf(), entry([T("a1", "가"), { id: "z", t: "pause", v: { sec: 3 } }, T("a2", "나")]), "a");
    expect(b.out.lines.map((l) => l.kind).slice(1)).toEqual(["acct", "pause", "acct"]);
    expect(readFlow("pause", b.out.lines[2]!.card)).toEqual({ v: 1, t: "pause", sec: 3, dots: true });
    expect(b.run).toBeNull();
  });
  it("기다리는 투표를 GM이 끝내면 카드가 무효", () => {
    const b = boardOf();
    press(b, kitOf(), entry([{ id: "v", t: "vote", v: { q: "?", opts: ["가", "나"] } }]), "a");
    const id = b.out.lines.find((l) => l.kind === "vote")!.id;
    const b2 = again(b);
    expect(voidRun(b2, kitOf(), { gm: true }).ok).toBe(true);
    const c = readFlow("vote", lastCard(b2, id));
    expect(c && c.t === "vote" && c.st).toBe("void");
  });
});
