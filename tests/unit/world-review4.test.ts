import { describe, expect, it } from "vitest";
import { readEntry, type Entry } from "@/lib/world/engine/blocks";
import { answer, boardBase, newOut, press, regroup, settle, type BChar, type Board } from "@/lib/world/engine/run";
import type { Kit, Sheet } from "@/lib/world/engine/types";
import { LISTS_0, methodOf } from "@/lib/world/items";
import { LOCK_MAX, ROOM_LIMITS } from "@/lib/world/limits";
import { ROLL_0, readSys } from "@/lib/world/rollRules";
import { RULES_0 } from "@/lib/world/rules";

/**
 * 4단계 뒤 짧은 검토(D11-review-4)에서 찾아 고친 것의 고정 시험 — 블록 무작위 조합 시험(tests/unit/world-fuzz.test.ts)이 찾은 흐름을
 * 가장 짧게 줄여 옮겨 둔 것이에요(28 문서 8-3 "떨어지면 → 고정 시험으로"). DB 없이 판만으로.
 */
const NOW = Date.UTC(2026, 11, 19, 3);
function kitOf(dice: number[] = [], now = NOW): Kit {
  let n = 0;
  const q = [...dice];
  return { rules: RULES_0, item: () => undefined, method: (c) => methodOf(LISTS_0, c), now, roll: (_a, m) => q.shift() ?? m, id: () => `id-${++n}`, battle: false };
}
const NAMES: Record<string, string> = { a: "하나", b: "두리", c: "세나" };
const sheet = (id: string): Sheet => ({ id, name: NAMES[id] ?? id, alive: true, stats: { s1: 3 }, traits: {}, bars: { hp: 100, pol: 0, men: 100 }, money: 0, bag: [], fx: [], held: {}, claims: [] });
const ch = (id: string, o: Partial<BChar> = {}): BChar => ({ id, name: NAMES[id] ?? id, owner: `u-${id}`, alive: true, busy: null, ...o });
function boardOf(chars = ["a", "b"], o: Partial<Board> = {}): Board {
  return {
    room: "r1", sysName: "시스템", chars: chars.map((c) => ch(c)), sheets: new Map(chars.map((c) => [c, sheet(c)])),
    flags: { scope: new Map(), names: new Map(), on: new Set() }, coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map(),
    run: null, roll: ROLL_0, sys: readSys({ vote: true, puzzle: true, timer: true }), out: newOut(), ...boardBase(), ...o,
  };
}
const entry = (blocks: unknown[]): Entry => readEntry({ id: "e1", place_id: null, name: "흐름", kind: "act", ord: 1, rev: 1, data: { blocks } });
const T = (id: string, body: string, v: Record<string, unknown> = {}) => ({ id, t: "text", v: { body: [{ t: body }], ...v } });
const again = (b: Board): Board => ({ ...b, out: newOut() });
const texts = (b: Board) => b.out.lines.map((l) => (l.scope === "gm" ? `[gm] ${l.text}` : l.scope === "chars" ? `[${[...l.to].sort().join(",")}] ${l.text}` : l.text));
/** 방에서 빠짐(진짜 서버의 방 문이 하는 일 — 누른 캐릭터가 아니면 흐름은 그대로 남아요) */
function leave(b: Board, id: string): void {
  b.chars = b.chars.filter((c) => c.id !== id);
  b.sheets.delete(id);
}
const ROLL = (v: Record<string, unknown>, br: unknown[] = [{ k: "ok", ch: [T("o", "성공 갈래")] }, { k: "fail", ch: [T("f", "실패 갈래")] }]) => ({ id: "j", t: "roll", v: { kind: "search", stat: "s1", dc: 0, ...v }, br });

describe("협동 판정", () => {
  it("모인 뒤 방에서 빠진 사람이 있어도 멈추지 않아요(오류로 그 방의 [같이 하기]가 다 막히던 것)", () => {
    const b = boardOf(["a", "b", "c"]);
    press(b, kitOf(), entry([ROLL({ who: "coop", coop: 2 })]), "a");
    const b2 = again(b);
    expect(answer(b2, kitOf(), "j", "b", false, { t: "join" }).ok).toBe(true);
    leave(b2, "b");
    const b3 = again(b2);
    expect(answer(b3, kitOf(), "j", "c", false, { t: "join" }).ok).toBe(true); // 모인 사람 = 세나 하나(두리는 빠짐) → 아직 기다려요
    expect(b3.run?.wait?.t).toBe("roll");
    expect(answer(b3, kitOf(), "j", "a", false, { t: "join" }).ok).toBe(true);
    expect(b3.run).toBeNull();
    expect(texts(b3)).toContain("성공 갈래");
  });
  it("행동할 수 있는 사람이 정한 수보다 적으면 그 사람들이 다 모였을 때 굴려요(혼자 든 방)", () => {
    const b = boardOf(["a"]);
    press(b, kitOf(), entry([ROLL({ who: "coop", coop: 3 })]), "a");
    expect(b.run?.wait?.t).toBe("roll");
    const b2 = again(b);
    expect(answer(b2, kitOf(), "j", "a", false, { t: "join" }).ok).toBe(true);
    expect(b2.run).toBeNull();
    expect(texts(b2)).toContain("성공 갈래");
  });
  it("안 모인 사람이 빠져서 모인 사람이 전부가 되면 볼 때 굴려요", () => {
    const b = boardOf(["a", "b"]);
    press(b, kitOf(), entry([ROLL({ who: "coop", coop: 2 })]), "a");
    const b2 = again(b);
    answer(b2, kitOf(), "j", "a", false, { t: "join" });
    expect(b2.run?.wait?.t).toBe("roll");
    expect(settle(again(b2), kitOf())).toBe(false);
    leave(b2, "b");
    const b3 = again(b2);
    expect(settle(b3, kitOf())).toBe(true);
    expect(b3.run).toBeNull();
  });
  it("굴릴 수 있는 사람이 아무도 없으면 기다리지 않고 실패 쪽으로 지나가요(방에서 정한 사람 · 협동 — 전원 각자와 같게)", () => {
    for (const who of ["picked", "coop", "each"]) {
      const b = boardOf(["a"], { chars: [ch("a", { busy: "r-other" })] });
      press(b, kitOf(), entry([ROLL({ who, coop: 2 }), T("n", "다음 블록")]), null);
      expect(b.run, who).toBeNull();
      expect(texts(b), who).toEqual(expect.arrayContaining(["실패 갈래", "다음 블록"]));
    }
  });
});

describe("기다리는 사이에 방에서 빠진 캐릭터", () => {
  it("\"판정한 사람 · 이 갈래인 사람 · 누른 사람에게만\" 글은 지금 방에 든 캐릭터에게만 가요", () => {
    const b = boardOf(["a", "b"]);
    const flow = [
      ROLL({ who: "each", rule: "any" }, [{ k: "ok", ch: [{ id: "c", t: "choice", v: { q: "계속?", who: "presser", opts: [{ t: "네" }, { t: "아니요" }] } }, T("t1", "갈래의 사람에게", { to: "branch" }), T("t2", "굴린 사람에게", { to: "roller" })] }]),
    ];
    press(b, kitOf(), entry(flow), "a");
    const b2 = again(b);
    answer(b2, kitOf(), "j", "a", false, { t: "roll" });
    answer(b2, kitOf(), "j", "b", false, { t: "roll" });
    expect(b2.run?.wait?.t).toBe("choice");
    leave(b2, "b");
    const b3 = again(b2);
    expect(answer(b3, kitOf(), "c", "a", false, { t: "pick", n: 0 }).ok).toBe(true);
    expect(texts(b3)).toEqual(expect.arrayContaining(["[a] 갈래의 사람에게", "[a] 굴린 사람에게"]));
    expect(b3.out.lines.flatMap((l) => l.to)).not.toContain("b");
  });
  it("숨긴 판정의 감춘 문구도 방에 남은 굴린 사람에게만", () => {
    const b = boardOf(["a", "b"]);
    press(b, kitOf(), entry([ROLL({ who: "each", hide: true, hmsg: "이상한 기분" }, [])]), "a");
    const b2 = again(b);
    answer(b2, kitOf(), "j", "b", false, { t: "roll" });
    leave(b2, "b");
    const b3 = again(b2);
    answer(b3, kitOf(), "j", "a", false, { t: "roll" });
    expect(texts(b3)).toContain("[a] 이상한 기분");
  });
});

describe("남은 사람이 모두 낸 셈", () => {
  it("투표(모두 투표하면): 안 낸 사람이 빠지면 볼 때 닫혀요", () => {
    const b = boardOf(["a", "b"]);
    press(b, kitOf(), entry([{ id: "v", t: "vote", v: { q: "어디로", opts: ["북", "남"], closeBy: "all" }, br: [{ k: "1", ch: [T("s", "남으로")] }] }]), "a");
    const b2 = again(b);
    answer(b2, kitOf(), "v", "a", false, { t: "vote", n: 1 });
    expect(settle(again(b2), kitOf())).toBe(false);
    leave(b2, "b");
    const b3 = again(b2);
    expect(settle(b3, kitOf())).toBe(true);
    expect(texts(b3)).toContain("남으로");
    expect(b3.run).toBeNull();
  });
  it("시간 마감 투표는 다 내도 끝까지 기다려요(그대로) · 낼 수 있는 사람이 하나도 없으면 안 닫아요", () => {
    const b = boardOf(["a", "b"]);
    press(b, kitOf(), entry([{ id: "v", t: "vote", v: { q: "어디로", opts: ["북", "남"], closeBy: "time", close: 5 } }]), "a");
    const b2 = again(b);
    answer(b2, kitOf(), "v", "a", false, { t: "vote", n: 1 });
    leave(b2, "b");
    expect(settle(again(b2), kitOf())).toBe(false);

    const g = boardOf(["a", "b"]);
    press(g, kitOf(), entry([{ id: "v", t: "vote", v: { q: "어디로", opts: ["북", "남"], closeBy: "all" } }]), "a");
    const g2 = again(g);
    g2.chars = g2.chars.map((c) => ({ ...c, busy: "r-other" })); // 둘 다 다른 방의 제한시간에 잠깐 묶임 — 풀리면 다시 낼 수 있어요
    expect(settle(g2, kitOf())).toBe(false);
    expect(g2.run?.wait?.t).toBe("vote");
  });
  it("다수결 선택지: 안 고른 사람이 빠지면 볼 때 정해져요", () => {
    const b = boardOf(["a", "b"]);
    press(b, kitOf(), entry([{ id: "c", t: "choice", v: { q: "문을 열까요?", who: "major", opts: [{ t: "연다" }, { t: "기다린다" }] }, br: [{ k: "0", ch: [T("o", "열었어요")] }] }]), "a");
    const b2 = again(b);
    answer(b2, kitOf(), "c", "a", false, { t: "pick", n: 0 });
    expect(b2.run?.wait?.t).toBe("choice");
    leave(b2, "b");
    const b3 = again(b2);
    expect(settle(b3, kitOf())).toBe(true);
    expect(texts(b3)).toContain("열었어요");
  });
});

describe("제한시간의 \"끝나면\" 갈래와 일차(R7)", () => {
  const flow = [{ id: "w", t: "timer", v: { label: "밤", min: 30, minU: "s" }, br: [{ k: "after", ch: [{ id: "d", t: "time", v: { mode: "day" } }] }] }];
  it("시작할 때 본 일차 그대로면 올라가요", () => {
    const b = boardOf(["a"]);
    press(b, kitOf(), entry(flow), "a", 1);
    expect(b.timer?.day).toBe(1);
    const b2 = again(b);
    expect(settle(b2, kitOf([], NOW + 31_000))).toBe(true);
    expect([b2.day, b2.out.day]).toEqual([2, 2]);
  });
  it("그사이 다른 방이 일차를 넘겼으면 또 올리지 않아요(두 방의 제한시간이 같이 끝나도 한 번)", () => {
    const b = boardOf(["a"]);
    press(b, kitOf(), entry(flow), "a", 1);
    const b2 = { ...again(b), day: 2 }; // 다른 방이 먼저 2일차로
    expect(settle(b2, kitOf([], NOW + 31_000))).toBe(true);
    expect([b2.day, b2.out.day]).toEqual([2, null]);
    expect(texts(b2)).toContain("[gm] 이미 2일차라 일차를 넘기지 않았어요");
  });
});

describe("스토리 진행 알림", () => {
  it("모든 대화방 공지 글도 알려요(일차 · 엔딩과 같이 — D11-W4-3 2장 ④)", () => {
    const b = boardOf(["a"]);
    press(b, kitOf(), entry([T("n", "정전이 시작됐어요", { dest: "all" }), T("m", "방에만 보이는 글")]), "a");
    expect(b.out.notes).toEqual([{ kind: "w_story", to: "world" }]);
    const c = boardOf(["a"]);
    press(c, kitOf(), entry([T("m", "방에만 보이는 글")]), "a");
    expect(c.out.notes).toEqual([]);
  });
});

describe("잠금의 끝", () => {
  it("한 번에 잠글 수 있는 방 수가 한 세계의 열린 방 수보다 커요(공지 · 일차 +1 · 세계 전체 엔딩은 열린 방을 모두 잠가요)", () => {
    expect(LOCK_MAX.rooms).toBeGreaterThan(ROOM_LIMITS.open);
  });
});

describe("방에서 나간 사람을 기다리지 않아요 — 사람이 바뀐 바로 뒤에 다시 세기(고침 2026-12-24)", () => {
  const card = (b: Board) => b.out.fixes.at(-1)!.card as unknown as Record<string, unknown>;
  const ids = (x: unknown) => (x as { id: string }[]).map((c) => c.id);
  /** 누르고 · 답하고 · 한 명이 나간 뒤 다시 세기 */
  const out = (blocks: unknown[], acts: [string, Parameters<typeof answer>[5]][], who: string, sys = readSys({ vote: true })) => {
    const b = boardOf(["a", "b", "c"], { sys });
    press(b, kitOf(), entry(blocks), "a");
    const block = b.run!.wait!.block;
    for (const [c, act] of acts) expect(answer(b, kitOf(), block, c, false, act).ok, c).toBe(true);
    const n = again(b);
    leave(n, who);
    return { b: n, did: regroup(n, kitOf()) };
  };
  const R = { t: "roll" } as const;
  it("전원 각자 판정: 남은 사람이 다 굴렸으면 바로 끝나고 다음 블록으로 · 아직이면 카드의 기다리는 사람에서만 빠져요", () => {
    const end = out([ROLL({ who: "each", rule: "any" })], [["a", R], ["b", R]], "c");
    expect([end.did, end.b.run, texts(end.b)]).toEqual([true, null, ["성공 갈래"]]);
    const more = out([ROLL({ who: "each", rule: "any" })], [["a", R]], "c");
    expect([more.did, more.b.run?.wait?.t, ids(card(more.b).need)]).toEqual([true, "roll", ["b"]]);
    // 줄어든 뒤의 굴림은 "밀린 계산"에 먹히지 않고 바로 굴려져요
    const n = again(more.b);
    expect(settle(n, kitOf())).toBe(false);
    expect(answer(n, kitOf(), "j", "b", false, R).ok).toBe(true);
    expect(n.run).toBeNull();
  });
  it("협동: 모인 사람이 남은 전부면 굴리고 · 모였던 사람이 나가면 모인 수에서 빠져요", () => {
    const end = out([ROLL({ who: "coop", coop: 3 })], [["a", { t: "join" }], ["b", { t: "join" }]], "c");
    expect(end.b.run).toBeNull();
    const more = out([ROLL({ who: "coop", coop: 2 })], [["b", { t: "join" }]], "b");
    expect([more.did, more.b.run?.wait?.t, card(more.b).joined]).toEqual([true, "roll", []]);
  });
  const CH = { id: "p", t: "choice", v: { q: "어디로", who: "major", opts: [{ t: "왼쪽" }, { t: "오른쪽" }] } };
  const VO = { id: "p", t: "vote", v: { q: "누구", cand: "list", opts: ["가", "나"], open: true, closeBy: "all" } };
  it("다수결 · 투표: 남은 사람이 다 냈으면 바로 정해지고 · 아직이면 세는 사람 수와 나간 사람의 표가 줄어요", () => {
    for (const [blk, act] of [[CH, { t: "pick", n: 0 }], [VO, { t: "vote", n: 0 }]] as const) {
      expect(out([blk], [["a", act], ["b", act]], "c").b.run, blk.t).toBeNull();
      const more = out([blk], [["b", act]], "b");
      expect([more.did, more.b.run?.wait?.t, ids(card(more.b).voters)], blk.t).toEqual([true, blk.t, ["a", "c"]]);
      expect((more.b.run!.wait as { votes: object }).votes, blk.t).toEqual({});
    }
  });
  it("들어온 사람은 다수결 카드의 고를 사람에 바로 들어가요 · 받을 사람 단추에서 나간 사람이 빠져요", () => {
    const b = boardOf(["a", "b"]);
    press(b, kitOf(), entry([CH]), "a");
    const n = again(b);
    n.chars.push(ch("c"));
    n.sheets.set("c", sheet("c"));
    expect(regroup(n, kitOf())).toBe(true);
    expect(ids(card(n).voters)).toEqual(["a", "b", "c"]);
    const pick = out([{ id: "p", t: "effect", v: { who: "picked", list: [{ k: "hp", v: "-5" }] } }], [], "b");
    expect([pick.did, pick.b.run?.wait?.t, ids(card(pick.b).cands)]).toEqual([true, "pick", ["a", "c"]]);
  });
  it("기다리는 것이 없거나 · 누른 사람만 고르는 선택지면 아무것도 안 적어요", () => {
    expect(regroup(boardOf(["a"]), kitOf())).toBe(false);
    const one = out([{ ...CH, v: { ...CH.v, who: "presser" } }], [], "b");
    expect([one.did, one.b.out.fixes.length, one.b.run?.wait?.t]).toEqual([false, 0, "choice"]);
  });
});
