import { describe, expect, it } from "vitest";
import { dropItem, useItem } from "@/lib/world/engine/bag";
import { readEntry, type Entry } from "@/lib/world/engine/blocks";
import { check1, type Cond } from "@/lib/world/engine/cond";
import { doEdu, eduKey, eduWhy } from "@/lib/world/engine/edu";
import { QROW_0, allMet, boardQuests, goalsNow, lockedBy, markPlace, moveFree, questNeed, rowOf, rowWhy, takeWhy, teamOf } from "@/lib/world/engine/quest";
import { finishQuest, giveQuest } from "@/lib/world/engine/questBlock";
import { boardBase, condCtx, mapMove, newOut, noRun, press, type BChar, type Board } from "@/lib/world/engine/run";
import { readPlace } from "@/lib/world/engine/places";
import { giveTo, swap } from "@/lib/world/engine/trade";
import type { ItemDef, Kit, QRow, Sheet } from "@/lib/world/engine/types";
import { readFlow } from "@/lib/world/flowCards";
import { LISTS_0, methodOf, readLists } from "@/lib/world/items";
import { BOARDS, QUEST, TRAIN } from "@/lib/world/limits";
import { readMpc } from "@/lib/world/mpcs";
import { readQuest, readTrain, type QuestDef } from "@/lib/world/quests";
import { ROLL_0, readSys } from "@/lib/world/rollRules";
import { RULES_0 } from "@/lib/world/rules";
import { goalText } from "@/lib/world/textQuest";

/** 퀘스트 · 게시판 · 교육(W6-② · D11-W6-2) — DB 없이 엔진만. 진짜 문으로 하는 일은 tests/db/world-quest.test.ts */
const NOW = Date.UTC(2026, 11, 22, 3);
const item = (id: string, n: string, o: Partial<ItemDef> = {}): ItemDef => ({ id, n, cat: "c1", rar: "r1", pic: null, d: "", say: "", eff: [], effG: null, when: "any", slot: "", left: 1, unit: "turn", stack: 10, noSell: false, buy: null, sell: null, give: true, ...o });
const hp = { k: "hp", pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v: 10 }], min: null, max: null, unit: "n", dur: "now", cond: "none" };
const ITEMS = [item("band", "붕대", { eff: [hp as never] }), item("candy", "사탕"), item("ledger", "장부", { cat: "c4" })];
const DOC = readMpc("doc", "의사", { loveOn: true, cQuest: true, cEdu: true, cGift: true, stages: [{ id: "a", n: "낯섦", a: 0 }, { id: "b", n: "단골", a: 20 }], edu: [{ t: "t1", s: "" }] });
const Q = (id: string, d: Record<string, unknown>, hidden = false): QuestDef => readQuest(id, (d.n as string) ?? id, d, hidden);
const QUESTS = [
  Q("q-band", { n: "붕대 배달", from: "mpc", mpc: "doc", goals: [{ k: "give", x: "band", c: 3 }], rewC: 30, rewI: [{ i: "candy", c: 2 }], rewL: [{ m: "doc", v: 20 }], rewE: [hp], rep: "again" }),
  Q("q-go", { n: "순찰", from: "block", goals: [{ k: "place", x: "pl-b" }, { k: "roll", x: "s1" }, { k: "flag", x: "f1", t: "문 열기" }], rep: "once", retake: false }),
  Q("q-day", { n: "매일", from: "block", goals: [{ k: "give", x: "candy", c: 1 }], rep: "daily" }),
  Q("q-rich", { n: "부자만", from: "block", conds: [{ what: "coin", name: "", st: "", cmp: "ge", val: 500 }], goals: [{ k: "give", x: "candy", c: 1 }] }),
  Q("q-area", { n: "지역", from: "block", goals: [{ k: "place", x: "pl-area" }] }),
];
const TRAINS = [readTrain("t1", "단련", { stat: "s1", amt: 2, coin: 10, day: 2 }), readTrain("t2", "시험", { stat: "s1", amt: 1, item: "candy", itemN: 1, chk: "yes", cs: "s1", cv: 20, day: 3 })];
const RULES = { ...RULES_0, stats: [{ id: "s1", n: "힘", d: "" }], traits: [], acts: { ...RULES_0.acts, train: 2 } };
function kitOf(o: Partial<Kit> = {}): Kit {
  let n = 0;
  return {
    rules: RULES, item: (id) => ITEMS.find((i) => i.id === id), method: (c) => methodOf(LISTS_0, c), now: NOW, roll: (_a, m) => m, id: () => `id-${++n}`, battle: false, mpc: (id) => (id === "doc" ? DOC : undefined), mpcs: [DOC], loveW: true,
    quest: (id) => QUESTS.find((q) => q.id === id), train: (id) => TRAINS.find((t) => t.id === id), board: (id) => (id === "bd" ? { id, n: "알림판", m: "gm", c: 3, h: 24 } : undefined), questOn: true, today: "r:2026-12-22", actAt: "r:2026-12-22", ...o,
  };
}
const row = (id: string, it: string, n: number, o: object = {}) => ({ id, item: it, grade: null, n, left: null, until: null, slot: null, at: 0, ord: 1, ...o });
const got = (o: Partial<QRow> = {}): QRow => ({ ...QROW_0, st: "got", ...o });
const sheet = (id: string, o: Partial<Sheet> = {}): Sheet => ({ id, name: id === "a" ? "하나" : "두리", alive: true, stats: { s1: 3 }, traits: {}, bars: { hp: 50, pol: 0, men: 100 }, money: 100, bag: [], fx: [], held: {}, claims: [], ...o });
const ch = (id: string): BChar => ({ id, name: id === "a" ? "하나" : "두리", owner: `u-${id}`, alive: true, busy: null });
const place = (id: string, name: string, o: object = {}) => readPlace({ id, name, kind: "normal", ord: 0, rev: 1, data: {}, ...o });
function boardOf(a: Partial<Sheet> = {}, o: Partial<Board> = {}): Board {
  return {
    room: "r1", sysName: "시스템", chars: [ch("a"), ch("b")], sheets: new Map([["a", sheet("a", a)], ["b", sheet("b")]]),
    flags: { scope: new Map([["f1", "world"]]), names: new Map([["f1", "CANARY-플래그"]]), on: new Set() }, coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map([["doc", "의사"]]),
    run: null, roll: ROLL_0, sys: { ...readSys(null), quest: true, growth: true }, out: newOut(), ...boardBase(), place: "pl-a",
    places: new Map([["pl-a", place("pl-a", "마당")], ["pl-b", place("pl-b", "쉼터")], ["pl-area", place("pl-area", "폐허", { is_area: true })], ["pl-in", place("pl-in", "안쪽", { area_id: "pl-area" })]]), ...o,
  };
}
const entry = (blocks: unknown[], o: { name?: string; kind?: string } = {}): Entry => readEntry({ id: "e1", place_id: null, name: o.name ?? "말 걸기", kind: o.kind ?? "act", ord: 1, rev: 1, data: { blocks } });
const texts = (b: Board) => b.out.lines.map((l) => (l.scope === "gm" ? `[gm] ${l.text}` : l.scope === "chars" ? `[${l.to.join(",")}] ${l.text}` : l.text));
const cards = (b: Board, kind: string) => b.out.lines.filter((l) => l.kind === kind).map((l) => l.card);

describe("퀘스트 · 교육 · 게시판 읽기(시안 KD.qs · KD.tr 열쇠 그대로)", () => {
  it("범위를 넘는 수는 자르고 · 틀린 줄 · 겹친 완수 조건은 버려요 · 처음 값은 시안대로", () => {
    const q = readQuest("q", "가".repeat(40), {
      d: "나".repeat(500), from: "mpc", mpc: "m1", board: "b1", goals: [{ k: "give", x: "it", c: 999 }, { k: "give", x: "it", c: 1 }, { k: "none", x: "it" }, { k: "place", x: "" }, { k: "place", x: "pl", c: 7, t: "라".repeat(90) }],
      rewI: [{ i: "x", c: 0 }, { i: "" }], rewC: 1e9, rewL: Array.from({ length: 9 }, (_, i) => ({ m: `m${i}`, v: 99 })), rewB: 500, rep: "often",
    });
    expect([[...q.n].length, [...q.d].length, q.mpc, q.board]).toEqual([QUEST.name, QUEST.desc, "m1", ""]);
    expect(q.goals.map((g) => [g.k, g.x, g.c, [...g.t].length])).toEqual([["give", "it", QUEST.goalN.max, 0], ["place", "pl", 1, QUEST.goalT]]);
    expect([q.rewI, q.rewC, q.rewL.length, q.rewL[0]!.v, q.rewB, q.rep, q.retake, q.invite]).toEqual([[{ i: "x", c: 1 }], QUEST.coin.max, QUEST.love, QUEST.loveV.max, QUEST.bond.max, "once", true, true]);
    expect(readQuest("q", "빈", null)).toMatchObject({ from: "block", goals: [], rep: "once", hidden: false });
    const t = readTrain("t", "단련", { stat: "s1", amt: 99, coin: -5, item: "", itemN: 9, cv: 999, day: 0 });
    expect([t.amt, t.coin, t.item, t.itemN, t.chk, t.cv, t.day]).toEqual([TRAIN.amt.max, 0, "", 0, "no", TRAIN.cv.max, TRAIN.day.min]);
    // 게시판 — 목록 설정의 한 줄이라도 틀리면 그 갈래는 처음 값(빈 목록)
    expect(readLists({ boards: [{ id: "b1", n: "알림판", m: "rand", c: 2, h: 6 }] }).boards).toEqual([{ id: "b1", n: "알림판", m: "rand", c: 2, h: 6 }]);
    expect(readLists({ boards: [{ id: "b1", n: "알림판", m: "rand", c: BOARDS.n.max + 1, h: 6 }] }).boards).toEqual([]);
  });
  it("완수 조건의 글 — 보일 글이 있으면 그대로 · 플래그는 이름을 안 적어요", () => {
    const x = { item: () => "붕대", place: () => "쉼터", stat: () => "힘" };
    const g = (k: string, t = "") => goalText({ k, x: "z", c: 2, t } as never, x);
    expect([g("give"), g("place"), g("roll"), g("flag"), g("flag", "문 열기")]).toEqual(["붕대 ×2 건네기", "쉼터 가 보기", "힘 판정 성공하기", "이야기를 진행해요", "문 열기"]);
  });
});

describe("물건 잠금(Y96) — 건네기에 든 물건을 필요한 개수만큼만", () => {
  const kit = kitOf();
  const s = sheet("a", { bag: [row("r1", "band", 3), row("r2", "band", 2, { ord: 2 }), row("r3", "candy", 4, { ord: 3 })], quests: { "q-band": got() } });
  it("여러 줄로 나뉘어도 합쳐서 필요한 만큼 남으면 돼요 · 걸어 둔 교환이 잠근 것은 따로", () => {
    expect([questNeed(s, "band", kit), moveFree(s, "r1", kit), moveFree(s, "r2", kit), moveFree(s, "r3", kit), lockedBy(s, "band", kit)]).toEqual([3, 2, 2, 4, ["붕대 배달"]]);
    expect(moveFree({ ...s, held: { r2: 1 } }, "r2", kit)).toBe(1);
    expect(moveFree({ ...s, held: { r2: 2 } }, "r1", kit)).toBe(0);
    // 퀘스트를 끈 세계 · 끝낸 퀘스트 · 모르는 퀘스트는 안 잠가요
    expect(moveFree(s, "r1", kitOf({ questOn: false }))).toBe(3);
    expect(moveFree({ ...s, quests: { "q-band": { ...got(), st: "done" }, gone: got() } }, "r1", kit)).toBe(3);
  });
  it("버리기 · 주기 · 교환(두 쪽)이 막히고 · 쓰기는 돼요", () => {
    const b = sheet("b", { bag: [row("x1", "candy", 1)] });
    expect(dropItem(s, "r1", 3, kit)).toEqual({ ok: false, why: "item_quest" });
    expect(dropItem(s, "r1", 2, kit).ok).toBe(true);
    expect(giveTo(s, b, "r1", 3, kit)).toEqual({ ok: false, why: "item_quest" });
    expect(swap(s, "r1", 3, b, null, kit)).toEqual({ ok: false, why: "item_quest" });
    expect(swap(b, "x1", 1, s, { row: "r2", n: 2 }, kit).ok).toBe(true);
    expect(swap(b, "x1", 1, { ...s, bag: s.bag.slice(1) }, { row: "r2", n: 1 }, kit)).toEqual({ ok: false, why: "item_quest" });
    expect(useItem(new Map([["a", s]]), { me: "a", pick: null, room: ["a"] }, "r1", kit, 0).ok).toBe(true);
  });
});

describe("받기 · 진행도 · 완료", () => {
  it("받을 수 있나 — 조건이 안 맞음 · 숨김 · 완수 조건 없음은 모두 없는 것과 같은 답 · 내 기록은 까닭마다", () => {
    const b = boardOf();
    const kit = kitOf();
    const why = (q: QuestDef | undefined, r?: Partial<QRow>, today = "r:2026-12-22") => takeWhy(q, sheet("a", r ? { quests: { [q!.id]: { ...QROW_0, ...r } } } : {}), condCtx(b, kit, "a"), today);
    const [band, go, day, rich] = QUESTS as [QuestDef, QuestDef, QuestDef, QuestDef];
    expect([why(undefined), why(rich), why({ ...band, hidden: true }), why({ ...band, goals: [] })]).toEqual(["quest_gone", "quest_gone", "quest_gone", "quest_gone"]);
    expect([why(band), why(band, { st: "got" }), why(band, { st: "done", n: 3 }), why(band, { st: "quit" })]).toEqual([null, "quest_have", null, null]);
    expect([why(go, { st: "done", n: 1 }), why(go, { st: "quit" })]).toEqual(["quest_once", "quest_quit"]);
    expect([why(day, { st: "done", n: 1, day: "r:2026-12-22" }), why(day, { st: "done", n: 1, day: "r:2026-12-21" }), rowWhy(day, { ...QROW_0, st: "quit", n: 1, day: "r:2026-12-22" }, "r:2026-12-22")]).toEqual(["quest_day", null, "quest_day"]);
  });
  it("장소 · 판정은 받은 뒤에 한 것만 · 플래그 · 건네기는 지금 · 지역을 고르면 그 안 어디든", () => {
    const kit = kitOf();
    const go = QUESTS[1]!;
    const x = { flagOn: () => false, place: "pl-a", area: null };
    const s0 = sheet("a", { quests: { "q-go": got() } });
    expect(goalsNow(go, s0, x).map((g) => g.have)).toEqual([0, 0, 0]);
    // 지금 거기 있으면 채운 셈 · 다녀온 뒤에도 남아요
    expect(goalsNow(go, s0, { ...x, place: "pl-b" }).map((g) => g.have)).toEqual([1, 0, 0]);
    const s1 = markPlace(s0, kit, "pl-b", null);
    expect(goalsNow(go, s1, { ...x, flagOn: () => true }).map((g) => g.have)).toEqual([1, 0, 1]);
    expect(markPlace(s1, kit, "pl-b", null)).toBe(s1);
    expect(markPlace(sheet("a"), kit, "pl-b", null).quests).toBeUndefined();
    expect(rowOf(markPlace(sheet("a", { quests: { "q-area": got() } }), kit, "pl-in", "pl-area"), "q-area").prog).toEqual(["place:pl-area"]);
    // GM이 완수 조건을 바꾸면 없어진 자취는 치워요
    expect(rowOf(markPlace(sheet("a", { quests: { "q-go": got({ prog: ["place:old"] }) } }), kit, "pl-b", null), "q-go").prog).toEqual(["place:pl-b"]);
  });
  it("판정에 성공하면 채워지고 · 숨긴 판정은 안 세요 · 지도 이동으로 도착하면 채워져요", () => {
    const roll = (hide: boolean) => {
      const b = boardOf({ quests: { "q-go": got() } });
      press(b, kitOf(), entry([{ id: "r", t: "roll", v: { kind: "search", stat: "s1", dc: 5, hide } }]), "a");
      return rowOf(b.sheets.get("a")!, "q-go").prog;
    };
    expect([roll(false), roll(true)]).toEqual([["roll:s1"], []]);
    const b = boardOf({ quests: { "q-go": got() } });
    expect(mapMove(b, kitOf(), b.places.get("pl-b"), [{ a: "pl-a", b: "pl-b", dir: "both" }], false, "하나").ok).toBe(true);
    expect(rowOf(b.sheets.get("a")!, "q-go").prog).toEqual(["place:pl-b"]);
    expect(b.sheets.get("b")!.quests).toBeUndefined();
  });
  it("[퀘스트 · 주기] 카드는 하나에 받은 사람 모두 · 못 받는 사람은 GM에게만 까닭 · 완료 처리는 조건을 안 봐요", () => {
    const b = boardOf({ quests: { "q-band": got() }, bag: [row("r1", "band", 2)] });
    press(b, kitOf(), entry([{ id: "g", t: "quest", v: { mode: "give", quest: "q-band", to: "room" } }, { id: "d", t: "quest", v: { mode: "done", quest: "q-band", to: "presser" } }, { id: "d2", t: "quest", v: { mode: "done", quest: "q-go", to: "presser" } }]), "a");
    const [g, d] = cards(b, "quest");
    expect(g).toMatchObject({ st: "got", name: "붕대 배달", who: [{ id: "b", n: "두리" }], goals: ["붕대 ×3 건네기"], rew: ["사탕 ×2", "30코인", "체력 +10"] });
    expect(readFlow("quest", g)).toEqual(g);
    expect(d).toMatchObject({ st: "done", who: [{ id: "a", n: "하나" }] });
    // 카드에 호감도 · 진행도가 없어요(Y100) · 호감도는 그 사람에게만 가는 줄
    expect(JSON.stringify([g, d])).not.toMatch(/호감도|prog|have/);
    const a = b.sheets.get("a")!;
    expect([a.money, a.bag.map((x) => [x.item, x.n]), a.bars.hp, a.favor, rowOf(a, "q-band")]).toEqual([130, [["candy", 2]], 60, { doc: 20 }, { ...got(), st: "done", n: 1, day: "r:2026-12-22" }]);
    const t = texts(b);
    expect(t.filter((x) => x.includes("호감도"))).toEqual([expect.stringMatching(/^\[a\] 의사 호감도 \+20 \(20\)/)]);
    expect(t).toContain('[gm] 하나 — 퀘스트 "붕대 배달"을 이미 받아서 건너뛰었어요');
    expect(t).toContain('[gm] 하나 — 퀘스트 "순찰"을 받지 않아서 완료 처리를 건너뛰었어요');
  });
  it("받을 사람을 정하는 블록이면 기다려요 · 꺼진 시스템 · 없는 퀘스트는 묻지 않고 지나가요", () => {
    const e = entry([{ id: "g", t: "quest", v: { mode: "give", quest: "q-band", to: "picked" } }]);
    const b = boardOf();
    press(b, kitOf(), e, "a");
    expect(b.run?.wait).toMatchObject({ t: "pick", block: "g" });
    expect(b.out.lines.at(-1)!.card).toMatchObject({ act: "quest", head: "[퀘스트] 붕대 배달", st: "wait" });
    const off = boardOf({}, { sys: { ...readSys(null), quest: false } });
    press(off, kitOf(), e, "a");
    expect([off.run, texts(off).at(-1)]).toEqual([null, "[gm] 퀘스트 시스템이 꺼져 있어서 건너뛰었어요"]);
    const none = boardOf();
    press(none, kitOf(), entry([{ id: "g", t: "quest", v: { mode: "give", quest: "nope", to: "picked" } }]), "a");
    expect([none.run, texts(none).at(-1)]).toEqual([null, "[gm] 목록에 없는 퀘스트라 건너뛰었어요"]);
  });
  it("보상 물건이 가방에 안 들어가면 받을 것에 · 걸어 둔 교환 · 장착한 것은 건네지지 않아요", () => {
    const kit = kitOf({ rules: { ...RULES, bag: 1 } });
    const b = boardOf({ quests: { "q-band": got() }, bag: [row("w", "band", 1, { slot: "e1" }), row("r1", "band", 4)], held: { r1: 1 } });
    const q = QUESTS[0]!;
    expect(allMet(goalsNow(q, b.sheets.get("a")!, { flagOn: () => false, place: null, area: null }))).toBe(true);
    finishQuest(b, kit, noRun(q.n, "a", NOW), "", q, ["a"]);
    const a = b.sheets.get("a")!;
    expect([a.bag.map((x) => [x.id, x.n]), a.claims.map((c) => [c.item, c.n, c.src])]).toEqual([[["w", 1], ["r1", 1]], [["candy", 2, "reward"]]]);
    expect(texts(b)).toContain("[a] 하나의 가방이 가득 차서 사탕 2개를 받을 것에 맡아 뒀어요.");
  });
  it("받을 때 이미 그 장소면 바로 채워져요 · 조건 '퀘스트 상태'(안 받음 · 받음 · 완료)", () => {
    const b = boardOf({}, { place: "pl-b" });
    const kit = kitOf();
    giveQuest(b, kit, QUESTS[1]!, ["a"]);
    expect(rowOf(b.sheets.get("a")!, "q-go")).toMatchObject({ st: "got", prog: ["place:pl-b"], at: NOW });
    const at = (st: Cond["st"], r?: Partial<QRow>) => {
      b.sheets.set("a", sheet("a", r ? { quests: { "q-go": { ...QROW_0, ...r } } } : {}));
      return check1({ what: "quest", name: "q-go", st, cmp: "eq", val: 0 }, condCtx(b, kit, "a"));
    };
    expect([at("none"), at("none", { st: "quit" }), at("none", { st: "none", inv: { from: "b", n: "두리" } }), at("none", { st: "got" })]).toEqual([true, true, true, false]);
    expect([at("got", { st: "got" }), at("done", { st: "done" }), at("got", { st: "done" }), at("done")]).toEqual([true, true, false, false]);
    b.sys = { ...b.sys, quest: false };
    expect([at("none"), at("got", { st: "got" })]).toEqual([false, false]);
  });
});

describe("같이 하는 퀘스트(D11-W6-2 11장)", () => {
  const off = { flagOn: () => false, place: null, area: null };
  const [band, go] = QUESTS as [QuestDef, QuestDef];
  const with3 = (o: Partial<Board> = {}) => {
    const b = boardOf({ quests: { "q-band": got({ team: "t", at: 2 }) }, bag: [row("a1", "band", 2)] }, o);
    b.sheets.set("b", sheet("b", { quests: { "q-band": got({ team: "t", at: 1 }) }, bag: [row("b1", "band", 5)] }));
    b.sheets.set("c", { ...sheet("c", { quests: { "q-band": got({ team: "t", at: 3 }) } }), name: "세엣" });
    return b;
  };
  it("한 팀 = 같은 퀘스트를 진행 중이고 표시가 같은 살아 있는 사람 — 혼자 · 끝낸 사람 · 다른 퀘스트의 같은 표시 · 사망은 빠져요", () => {
    const a = sheet("a", { quests: { "q-band": got({ team: "t" }), "q-go": got() } });
    const others = [
      sheet("b", { quests: { "q-band": got({ team: "t" }) } }), sheet("c", { quests: { "q-band": got({ team: "u" }) } }), sheet("d", { quests: { "q-go": got({ team: "t" }) } }),
      sheet("e", { alive: false, quests: { "q-band": got({ team: "t" }) } }), sheet("f", { quests: { "q-band": got({ team: "t", st: "quit" }) } }), sheet("g", { quests: { "q-band": got(), "q-go": got() } }),
    ];
    const ids = (q: string, me = a) => teamOf([a, ...others], q, me).map((s) => s.id);
    expect([ids("q-band"), ids("q-go"), ids("q-band", others[4]), ids("none")]).toEqual([["a", "b"], ["a"], ["f"], ["a"]]);
  });
  it("완수 조건 — 건네기는 더하고 · 장소 · 판정 · 플래그는 한 명이라도", () => {
    const b = with3();
    const a = b.sheets.get("a")!;
    expect(goalsNow(band, a, off).map((g) => g.have)).toEqual([2]);
    expect(goalsNow(band, a, off, teamOf(b.sheets.values(), "q-band", a)).map((g) => g.have)).toEqual([3]);
    const x = sheet("a", { quests: { "q-go": got({ team: "t", prog: ["place:pl-b"] }) } });
    const y = sheet("b", { quests: { "q-go": got({ team: "t", prog: ["roll:s1"] }) } });
    expect(goalsNow(go, x, { ...off, flagOn: (_f, c) => c === "b" }, [x, y]).map((g) => g.have)).toEqual([1, 1, 1]);
    expect(goalsNow(go, x, { ...off, flagOn: (_f, c) => c === "b" }).map((g) => g.have)).toEqual([1, 0, 0]);
  });
  it("한 명이 완료하면 모두 끝 — 누른 사람의 물건부터 필요한 만큼만 · 보상은 모두에게 · 카드 하나에 모두", () => {
    const b = with3();
    finishQuest(b, kitOf(), noRun(band.n, "a", NOW), "", band, ["a", "b"]);
    const bags = ["a", "b", "c"].map((id) => b.sheets.get(id)!.bag.map((x) => [x.item, x.n]));
    expect(bags).toEqual([[["candy", 2]], [["band", 4], ["candy", 2]], [["candy", 2]]]);
    expect(["a", "b", "c"].map((id) => { const s = b.sheets.get(id)!; return [s.money, s.bars.hp, s.favor!.doc, rowOf(s, "q-band").st, rowOf(s, "q-band").n, rowOf(s, "q-band").team]; })).toEqual(Array(3).fill([130, 60, 20, "done", 1, ""]));
    expect(cards(b, "quest")).toHaveLength(1);
    expect(cards(b, "quest")[0]).toMatchObject({ st: "done", who: [{ id: "a" }, { id: "b" }, { id: "c" }] });
  });
  it("다른 방에 있는 사람 — 그 방에도 완료 카드 · 그 사람에게만 가는 줄 · 효과 줄은 그 방에 / 방을 모르면 이 방에만", () => {
    const b = with3({ away: new Map([["b", "r2"], ["c", null]]) });
    finishQuest(b, kitOf(), noRun(band.n, "a", NOW), "", band, ["a"]);
    expect(b.out.lines.filter((l) => l.kind === "quest").map((l) => l.room)).toEqual(["r1", "r2"]);
    const fav = b.out.lines.filter((l) => l.scope === "chars" && l.text.includes("호감도")).map((l) => [l.room, l.to]);
    expect(fav).toEqual([["r1", ["a"]], ["r2", ["b"]], ["r1", ["c"]]]);
    const hpLines = b.out.lines.filter((l) => l.scope === "room" && l.text.includes("체력 +10"));
    expect(hpLines.map((l) => [l.room, l.text.includes("두리")])).toEqual([["r1", false], ["r2", true]]);
  });
  it("흐름 가운데 [이동]으로 갈라져도 — 남은 사람(따라간 사람)의 방에 완료 카드와 줄이 가요", () => {
    const split = (who: string) => {
      const b = with3({ roomsLeft: 3 });
      b.sheets.delete("c");
      press(b, kitOf(), entry([{ id: "m", t: "move", v: { place: "pl-b", who } }, { id: "d", t: "quest", v: { mode: "done", quest: "q-band", to: "presser" } }]), "a");
      const at = (id: string) => b.out.lines.filter((l) => l.scope === "chars" && l.to[0] === id && l.text.includes("호감도")).map((l) => l.room);
      return { b, a: at("a"), two: at("b"), cards: b.out.lines.filter((l) => l.kind === "quest").map((l) => l.room) };
    };
    const x = split("presser");
    expect(x.b.room).not.toBe("r1");
    expect([x.a, x.two, x.cards]).toEqual([[x.b.room], ["r1"], [x.b.room, "r1"]]);
  });
  it("[퀘스트 · 주기]로 한 번에 여러 명이 받으면 한 팀 · 한 명이면 혼자 · 완료하거나 다시 받으면 표시가 지워져요", () => {
    const b = boardOf();
    giveQuest(b, kitOf(), band, ["a", "b"]);
    const team = (id: string) => rowOf(b.sheets.get(id)!, "q-band").team;
    expect(team("a")).not.toBe("");
    expect(team("a")).toBe(team("b"));
    finishQuest(b, kitOf(), noRun(band.n, "a", NOW), "", band, ["b"]);
    expect([team("a"), team("b"), rowOf(b.sheets.get("a")!, "q-band").st]).toEqual(["", "", "done"]);
    giveQuest(b, kitOf(), band, ["a"]);
    expect(team("a")).toBe("");
  });
});

describe("게시판", () => {
  it("건 것 모두 · 무작위는 시간 칸마다 같은 것(모두에게) · 숨긴 것 · 다른 게시판 것은 빠져요", () => {
    const list = Array.from({ length: 8 }, (_, i) => Q(`p${i}`, { from: "board", board: "bd", goals: [{ k: "place", x: "z" }] }, i === 7)).concat(Q("other", { from: "board", board: "b2", goals: [{ k: "place", x: "z" }] }));
    expect(boardQuests({ id: "bd", n: "판", m: "gm", c: 3, h: 24 }, list, NOW).map((q) => q.id)).toEqual(["p0", "p1", "p2", "p3", "p4", "p5", "p6"]);
    const rand = { id: "bd", n: "판", m: "rand" as const, c: 3, h: 1 };
    const at = (h: number) => boardQuests(rand, list, NOW + h * 3_600_000).map((q) => q.id);
    expect(at(0)).toHaveLength(3);
    expect(at(0.5)).toEqual(at(0));
    expect(boardQuests(rand, [...list].reverse(), NOW).map((q) => q.id).sort()).toEqual([...at(0)].sort());
    const seen = new Set(Array.from({ length: 48 }, (_, i) => at(i)).flat());
    expect(seen.size).toBe(7);
  });
  it("[게시판 열기] 카드 — 이름 · 방의 장소 · 누른 캐릭터 / 없는 게시판 · 꺼진 시스템은 GM 한 줄", () => {
    const b = boardOf();
    press(b, kitOf(), entry([{ id: "x", t: "board", v: { board: "bd" } }, { id: "y", t: "board", v: { board: "nope" } }]), "a");
    expect(cards(b, "board")).toEqual([{ v: 1, t: "board", board: "bd", name: "알림판", place: "pl-a", by: "a" }]);
    expect([b.run, texts(b).at(-1)]).toEqual([null, "[gm] 목록 설정에 없는 게시판이라 열지 않고 건너뛰었어요"]);
  });
});

describe("교육", () => {
  const T1 = TRAINS[0]!;
  const T2 = TRAINS[1]!;
  it("막는 차례 — 단계 · 조건 · 끝 · 화폐 · 물건 · 하루 횟수 · 행동 횟수", () => {
    const why = (t = T1, stage = "", o: Partial<Sheet> = {}, f?: (b: Board) => void, kit = kitOf()) => {
      const b = boardOf(o);
      f?.(b);
      return eduWhy(b, kit, DOC, t, stage, b.sheets.get("a")!)?.why ?? null;
    };
    expect(why()).toBeNull();
    expect([why(T1, "b"), why(T1, "b", { favor: { doc: 20 } })]).toEqual(["edu_stage", null]);
    // 호감도를 끈 세계는 0으로 셈해요
    expect(why(T1, "b", { favor: { doc: 20 } }, undefined, kitOf({ loveW: false }))).toBe("edu_stage");
    expect(why({ ...T1, conds: [{ what: "coin", name: "", st: "", cmp: "ge", val: 999 }] })).toBe("edu_cond");
    expect(why(T1, "", { stats: { s1: 10 } })).toBe("edu_max");
    expect(why(T1, "", { money: 9 })).toBe("no_money");
    expect([why(T2), why(T2, "", { bag: [row("c", "candy", 1)] })]).toEqual(["edu_item", null]);
    // 퀘스트가 잠근 물건으로는 못 내요
    expect(why(T2, "", { bag: [row("c", "candy", 1)], quests: { "q-day": got() } })).toBe("edu_item");
    expect(why(T1, "", {}, (b) => void b.counts.set(eduKey("t1", "a", "r:2026-12-22"), 2))).toBe("edu_day");
    expect(why(T1, "", { acts: { used: { train: 2 }, at: "r:2026-12-22" } })).toBe("act_none");
  });
  it("값 · 횟수를 쓰고 올라요 · 판정에 실패해도 값과 횟수는 써요 · 남은 횟수는 그 사람에게만", () => {
    const b = boardOf();
    doEdu(b, kitOf(), DOC, T1, "a");
    const a = b.sheets.get("a")!;
    expect([a.stats.s1, a.money, a.acts?.used.train, b.bump.get("t:t1:c:a:r:2026-12-22"), b.counts.get("t:t1:c:a:r:2026-12-22")]).toEqual([5, 90, 1, 0, 1]);
    expect(texts(b)).toEqual(["하나가 의사에게 교육을 받았어요 · 힘 +2 (−10코인)", "[a] 오늘 남은 횟수 1 / 2번 · 행동 횟수(훈련) 1 썼어요 · 남은 1 / 2"]);
    const f = boardOf({ bag: [row("c", "candy", 1)] });
    doEdu(f, kitOf({ roll: () => 1 }), DOC, T2, "a");
    const s = f.sheets.get("a")!;
    expect([s.stats.s1, s.bag, s.acts?.used.train]).toEqual([3, [], 1]);
    expect(cards(f, "judge")).toEqual([expect.objectContaining({ st: "done", res: "fail", label: "힘", dc: 20 })]);
    expect(texts(f)).toContain('하나가 의사에게 "시험" 교육을 받았지만 이번에는 늘지 않았어요 (사탕 −1)');
  });
  it("[교육 열기] 카드 · MPC 진입의 끝에 퀘스트 창(이미 창을 여는 블록이 있으면 안 붙어요)", () => {
    const b = boardOf();
    press(b, kitOf(), entry([{ id: "x", t: "edu", v: { mpc: "doc" } }]), "a");
    expect(cards(b, "mpc")).toEqual([{ v: 1, t: "mpc", mpc: "doc", name: "의사", what: "edu", tab: "edu", by: "a" }]);
    const say = { id: "s", t: "text", v: { body: [{ t: "안녕" }], who: "mpc", mpc: "doc" } };
    const tail = (blocks: unknown[], kind = "mpc", sys = true) => {
      const c = boardOf({}, sys ? {} : { sys: { ...readSys(null), quest: false } });
      press(c, kitOf(), entry(blocks, { kind, name: "의사" }), "a");
      return cards(c, "mpc").map((x) => (x as { tab: string }).tab);
    };
    expect([tail([say]), tail([say, { id: "g", t: "gift", v: { mpc: "doc" } }]), tail([say], "act"), tail([say], "mpc", false)]).toEqual([["quest"], ["gift"], [], []]);
  });
});
