import { describe, expect, it } from "vitest";
import { COMM_SET_0, checkCommSet, commSetOf, type CommSet } from "@/lib/world/comms";
import { readEntry } from "@/lib/world/engine/blocks";
import { garble, radioFar, radioKey, radioPay, radioWhy } from "@/lib/world/engine/radio";
import { boardBase, newOut, press, type BChar, type Board } from "@/lib/world/engine/run";
import type { ItemDef, Kit, Sheet } from "@/lib/world/engine/types";
import { LISTS_0, methodOf } from "@/lib/world/items";
import { LETTER_SET_0, arriveOf, atClock, checkLetterSet, isClock, letterSetOf, nextClock, questLetterAt } from "@/lib/world/letters";
import { COMM, LETTER } from "@/lib/world/limits";
import { readMpc } from "@/lib/world/mpcs";
import { ROLL_0, readSys } from "@/lib/world/rollRules";
import { RULES_0 } from "@/lib/world/rules";
import { CMT, LT } from "@/lib/world/textLetter";

/** 편지 · 통신 · 성장(W7-③ · D11-W7-3) — DB 없이 셈만. 진짜 문으로 하는 일은 tests/db/world-letter.test.ts */
const NOW = Date.UTC(2026, 11, 23, 3); // 한국 시각 낮 12시
const H = 3_600_000;

describe("편지 설정과 도착하는 때", () => {
  it("모양이 틀리면 저장 안 함 · 저장된 값이 틀리면 처음 값(바로 · 물건 허용)", () => {
    const ok = { when: "min", m: 60, att: false };
    expect(checkLetterSet(ok)).toEqual(ok);
    for (const x of [null, [], {}, { ...ok, m: 0 }, { ...ok, m: 62 }, { ...ok, m: "60" }, { ...ok, m: LETTER.min.max + LETTER.min.step }, { ...ok, when: "day" }, { ...ok, att: "yes" }, { ...ok, more: 1 }]) expect(checkLetterSet(x), JSON.stringify(x)).toBeNull();
    expect([letterSetOf({ letter: { when: "x" } }), letterSetOf(null), letterSetOf({ letter: ok })]).toEqual([LETTER_SET_0, LETTER_SET_0, ok]);
  });
  it("바로 · N분 뒤 · 다음 시간대(정한 때 없음 — 시간대를 끈 세계는 바로) · 보내는 사람이 정함", () => {
    const S = (when: "now" | "min" | "tz" | "pick") => ({ when, m: 30, att: true });
    const pick = NOW + 5 * H;
    expect([arriveOf(S("now"), NOW, pick, true), arriveOf(S("min"), NOW, pick, true), arriveOf(S("tz"), NOW, pick, true), arriveOf(S("tz"), NOW, pick, false)]).toEqual([NOW, NOW + H / 2, null, NOW]);
    expect([arriveOf(S("pick"), NOW, null, true), arriveOf(S("pick"), NOW, pick, true), arriveOf(S("pick"), NOW, NOW, true), arriveOf(S("pick"), NOW, NOW - 1, true)]).toEqual([NOW, pick, "bad", "bad"]);
    const end = NOW + LETTER.pickDays * 24 * H;
    expect([arriveOf(S("pick"), NOW, end, true), arriveOf(S("pick"), NOW, end + 1, true)]).toEqual([end, "bad"]);
  });
  it("정한 시각에 = 그다음에 오는 그 시각(한국 시각) · 같은 분이면 내일 · 해가 바뀌어도 · 퀘스트는 다음 날 아침 9시", () => {
    const say = (t: number) => new Date(t + 9 * H).toISOString().slice(0, 16);
    expect([say(nextClock(NOW, "13:30")), say(nextClock(NOW, "12:00")), say(nextClock(NOW, "00:00")), say(nextClock(Date.UTC(2026, 11, 31, 14, 30), "08:05"))]).toEqual(["2026-12-23T13:30", "2026-12-24T12:00", "2026-12-24T00:00", "2027-01-01T08:05"]);
    expect([say(questLetterAt(NOW)), say(questLetterAt(Date.UTC(2026, 11, 23, 15, 1))), say(atClock(NOW, 0, 0, 0))]).toEqual(["2026-12-24T09:00", "2026-12-25T09:00", "2026-12-23T00:00"]);
    expect(["00:00", "23:59", "24:00", "9:00", "09:60", "", 9, null].map(isClock)).toEqual([true, true, false, false, false, false, false, false]);
  });
});

const item = (id: string, n: string): ItemDef => ({ id, n, cat: "c1", rar: "r1", pic: null, d: "", say: "", eff: [], effG: null, when: "any", slot: "", left: 5, unit: "turn", stack: 10, noSell: false, buy: null, sell: null, give: true });
const ITEMS = [item("handy", "무전기"), item("cell", "배터리"), item("candy", "사탕")];
const GRAN = readMpc("gran", "할머니", {});
let ids = 0;
const kitOf = (o: Partial<Kit> = {}): Kit =>
  ({ rules: { ...RULES_0, stats: [{ id: "s1", n: "힘" }], traits: [] }, item: (id) => ITEMS.find((i) => i.id === id), method: (c) => methodOf(LISTS_0, c), now: NOW, roll: (_a, m) => m, id: () => `id-${++ids}`, battle: false, mpc: (id) => (id === "gran" ? GRAN : undefined), mpcs: [GRAN], today: "r:2026-12-23", actAt: "r:2026-12-23", ...o });
const row = (id: string, it: string, n: number) => ({ id, item: it, grade: null, n, left: null, until: null, slot: null, at: 0, ord: 1 });
const sheet = (id: string, o: Partial<Sheet> = {}): Sheet => ({ id, name: id, alive: true, stats: { s1: 3 }, traits: {}, bars: { hp: 50, pol: 0, men: 100 }, money: 10, bag: [], fx: [], held: {}, claims: [], ...o });

describe("무전", () => {
  const S = (o: Partial<CommSet> = {}): CommSet => ({ ...COMM_SET_0, ...o });
  it("설정: 고른 것이 없으면 까닭을 알려 주고 · 모양이 틀리면 저장 안 함 · 이름은 여덟 글자까지", () => {
    expect(checkCommSet(S())).toEqual({ ok: true, value: COMM_SET_0 });
    expect([checkCommSet(S({ n: " " })), checkCommSet(S({ use: "item" })), checkCommSet(S({ use: "place", pl: ["a"] })), checkCommSet(S({ lim: "bat" }))]).toEqual((["name", "item", "place", "bat"] as const).map((why) => ({ ok: false, why })));
    for (const x of [S({ n: "가".repeat(COMM.name + 1) }), S({ day: 0 }), S({ coin: 1.5 }), S({ pl: ["a", "a"] }), S({ item: "<b>" }), { ...S(), x: 1 }, null]) expect(checkCommSet(x)).toEqual({ ok: false });
    expect([commSetOf({ comm: S({ use: "item" }) }), commSetOf({ comm: S({ n: "신호탄" }) }).n]).toEqual([COMM_SET_0, "신호탄"]);
  });
  it("보내는 쪽: 아이템 · 장소 · 하루 횟수 · 화폐 · 쓰는 아이템 / 받는 쪽: 아무도 없음 · 안 닿는 장소 · 수단 없음", () => {
    const [kit, bare, full] = [kitOf(), sheet("a", { money: 4 }), sheet("a", { bag: [row("1", "handy", 1), row("2", "cell", 2)] })];
    const why = (o: Partial<CommSet>, s: Sheet, place: string | null = "p1", used = 0) => radioWhy(S(o), s, place, used, kit);
    expect([why({}, bare), why({ use: "item", item: "handy" }, bare), why({ use: "item", item: "handy" }, full)]).toEqual([null, "comm_item", null]);
    expect([why({ use: "place", pl: ["p1", "p2"] }, bare), why({ use: "place", pl: ["p2", "p3"] }, bare), why({ use: "place", pl: ["p2", "p3"] }, bare, null)]).toEqual([null, "comm_here", "comm_here"]);
    expect([why({ lim: "day", day: 2 }, bare, null, 1), why({ lim: "day", day: 2 }, bare, null, 2), why({ lim: "coin", coin: 5 }, bare), why({ lim: "coin", coin: 4 }, bare), why({ lim: "bat", bat: "cell" }, bare), why({ lim: "bat", bat: "cell" }, full)]).toEqual([null, "comm_day", "no_money", null, "comm_bat", null]);
    const far = (o: Partial<CommSet>, place: string | null, n: number, have: number) => radioFar(S(o), place, { n, have });
    expect([far({}, null, 1, 0), far({}, null, 0, 0), far({ use: "place", pl: ["p1", "p2"] }, "p9", 1, 0), far({ use: "item", item: "handy" }, null, 2, 0), far({ use: "item", item: "handy" }, null, 2, 1)]).toEqual([null, "comm_empty", "comm_far", "comm_noitem", null]);
    // 드는 것: 화폐 · 아이템 하나 · 나머지는 그대로
    expect([radioPay(S({ lim: "coin", coin: 4 }), bare).money, radioPay(S({ lim: "bat", bat: "cell" }), full).bag.map((b) => [b.item, b.n]), radioPay(S({ use: "item", item: "handy" }), full)]).toEqual([0, [["handy", 1], ["cell", 1]], full]);
    // 하루 횟수는 한국 시각 밤 12시에 바뀌어요
    expect([radioKey("a", Date.UTC(2026, 11, 23, 14, 59)), radioKey("a", Date.UTC(2026, 11, 23, 15))]).toEqual(["r:comm:c:a:2026-12-23", "r:comm:c:a:2026-12-24"]);
  });
  it("지지직: 글자 수는 그대로 · 늘 하나는 가려요 · 한 글자 낱말뿐이면 전부 · 공백과 문장 부호는 안 가려요", () => {
    const text = "여기는 병원 삼층, 들리나요? 응답  바람";
    for (let seed = 1; seed < 40; seed++) {
      let x = seed;
      const got = garble(text, (a, m) => a + ((x = (x * 48271) % 2147483647) % (m - a + 1)));
      expect([[...got].length, got.includes("▒"), got.replace(/[^\s,?]/g, "")]).toEqual([[...text].length, true, text.replace(/[^\s,?]/g, "")]);
    }
    expect([garble("아 네", () => 1), garble("…!", () => 1), garble("도와줘", (_a, m) => m)]).toEqual(["▒ ▒", "…!", "도와▒"]);
  });
  it("글: 까닭 · 닿는 곳 · 설정 요약의 조사", () => {
    expect(CMT.box.why.comm_item("배터리")).toBe("\"배터리\"가 가방에 있어야 보낼 수 있어요.");
    expect(CMT.box.why.no_money(5, 2, "코인")).toBe("코인이 모자라요 — 보낼 때마다 5코인, 지금 2코인이에요.");
    expect([CMT.box.far.comm_noitem("무전기"), CMT.box.who("하나")]).toEqual(["무전기가 없는 방", "하나로 보내요"]);
    expect([LT.set.say({ when: "pick", m: 30, att: false }), CMT.set.say(S({ lim: "day", day: 3 }))]).toEqual(["보내는 사람이 정함 · 물건 막음", "무전기 · 언제나 · 하루 3번 · 말풍선"]);
  });
});

describe("[편지] 블록 · 훈련 기록", () => {
  const ch = (id: string, alive = true): BChar => ({ id, name: id, owner: `u-${id}`, alive, busy: null });
  const board = (sys: Record<string, boolean> = {}): Board => ({
    room: "r1", sysName: "시스템", chars: [ch("a"), ch("b"), ch("c", false)], sheets: new Map(["a", "b", "c"].map((k) => [k, sheet(k, { alive: k !== "c" })])), flags: { scope: new Map(), names: new Map(), on: new Set() }, coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map([["gran", "할머니"]]),
    run: null, roll: ROLL_0, sys: readSys(sys), out: newOut(), ...boardBase(),
  });
  const entry = (data: object) => readEntry({ id: "e1", place_id: null, name: "버튼", kind: "act", ord: 1, rev: 1, data });
  const go = (v: object, sys?: Record<string, boolean>) => {
    const b = board(sys);
    expect(press(b, kitOf(), entry({ blocks: [{ id: "b1", t: "letter", v: { from: "gran", body: "잘 지내니", item: "candy", icnt: "1d3", wait: 0, to: "room", ...v } }] }), "a", 1).ok).toBe(true);
    return b.out;
  };
  it("바로면 받은 사람마다 카드 · 나중이면 GM에게만 한 줄 · 사망한 사람에게는 안 감 · 물건은 사람마다 따로 굴림", () => {
    const now = go({});
    expect(now.letters.map((l) => [l.to, l.from, l.title, l.item, l.arrive])).toEqual(["a", "b"].map((k) => [k, "할머니", "할머니의 편지", { item: "candy", n: 3 }, NOW]));
    expect(now.lines.filter((l) => l.kind === "letter").map((l) => [l.scope, l.to])).toEqual([["chars", ["a"]], ["chars", ["b"]]]);
    const later = go({ wait: 2 });
    expect([later.letters.map((l) => l.arrive), later.lines.some((l) => l.kind === "letter"), later.lines.filter((l) => l.text.includes("편지 ·")).every((l) => l.scope === "gm")]).toEqual([[NOW + 2 * H, NOW + 2 * H], false, true]);
    expect(go({ by: "at", at: "09:00", wait: 5 }).letters[0]!.arrive).toBe(nextClock(NOW, "09:00"));
  });
  it("끈 세계 · 빈 내용은 GM에게만 한 줄 · 없는 MPC면 시스템 계정 이름으로 · 없는 아이템은 빼고", () => {
    expect([go({}, { letter: false }).letters, go({ body: "  " }).letters]).toEqual([[], []]);
    const odd = go({ from: "none", item: "none" });
    expect(odd.letters.map((l) => [l.kind, l.from, l.item])).toEqual([["sys", "시스템", null], ["sys", "시스템", null]]);
    expect(odd.lines.filter((l) => l.scope === "gm").map((l) => l.text)).toEqual([LT.gm.noFrom, LT.gm.noItem]);
  });
  it("칸 읽기: 옛 자료(by 없음)는 N시간 뒤 · 틀린 시각이면 바로 쪽으로", () => {
    const v = (x: object) => (entry({ blocks: [{ id: "b", t: "letter", v: { from: "gran", body: "가", ...x } }] }).blocks[0]!.v as { by: string; at: string; wait: number });
    expect([v({ wait: 3 }).by, v({ by: "at", at: "25:00" }).by, v({ by: "at", at: "07:30" })]).toEqual(["wait", "wait", expect.objectContaining({ by: "at", at: "07:30" })]);
  });
  it("행동 횟수 훈련을 쓰는 진입만 기록해요 — 오른 점수를 모아서 한 줄", () => {
    const up = (id: string, n: number) => ({ id, t: "effect", v: { list: [{ k: "stat", pick: "s1", tg: "me", parts: [{ sign: 1, kind: "num", v: n }], min: null, max: null, unit: "n", dur: "perm", cond: "none" }], who: "presser" } });
    const b = board({ growth: true });
    expect(press(b, kitOf(), entry({ act: "train", actN: 1, blocks: [up("x", 1), up("y", 2)] }), "a", 1).ok).toBe(true);
    expect(b.out.grow).toEqual([expect.objectContaining({ char: "a", k: "train", name: "버튼", res: "힘 +1 · 힘 +2", cost: "행동 횟수(훈련) 1" })]);
    const off = board({ growth: false });
    press(off, kitOf(), entry({ act: "train", actN: 1, blocks: [up("x", 1)] }), "a", 1);
    expect(off.out.grow).toEqual([]);
    const plain = board({ growth: true });
    press(plain, kitOf(), entry({ blocks: [up("x", 1)] }), "a", 1);
    expect(plain.out.grow).toEqual([]);
  });
});
