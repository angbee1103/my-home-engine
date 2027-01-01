import { describe, expect, it } from "vitest";
import { entryOf, type EBlock, type EntryOpen, type FlagRow } from "@/lib/world/blockEdit/form";
import { chipsFor } from "@/lib/world/engine/run";
import { ctxOf } from "@/lib/world/lists/check";
import { listBaseOf } from "@/lib/world/lists/base";
import { ME, type How, type TryBase, type TryReq, type TrySetup } from "@/lib/world/try/form";
import { itemsOf, toolCharOf, toolOf, worldVals } from "@/lib/world/try/panel";
import { startTry, type TryState } from "@/lib/world/try/state";
import { nextDue, step } from "@/lib/world/try/step";
import { look, shown } from "@/lib/world/try/view";
import { tryWorld } from "@/lib/world/try/world";

/** 시험 플레이의 엔진(W9-⑤-나 · D11-W9-5 5장) — DB 없이 메모리에서. 놀 때와 같은지는 tests/db/world-try.test.ts가 같은 대본으로 견줘요 */
const hp = (v: number, tg = "me") => ({ k: "hp", pick: "", tg, parts: [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }], min: null, max: null, unit: "n", dur: "now", cond: "none" });
let n = 0;
const blk = (t: EBlock["t"], v: Record<string, unknown> = {}, br: Record<string, EBlock[]> = {}): EBlock => ({ id: `b${++n}`, t, v: { memo: "", once: "no", ...v }, br: Object.entries(br).map(([k, ch]) => ({ k, ch })) });
const say = (body: string, x: Record<string, unknown> = {}) => blk("text", { who: "acct", body: [{ t: body }], to: "all", dest: "room", ...x });
const open = (id: string, blocks: EBlock[], d: Record<string, unknown> = {}, o: Partial<EntryOpen> = {}): EntryOpen => ({ id, n: id, kind: "act", place: null, ord: 1, rev: 1, draft: false, d, blocks, ...o });
const base = (x: Partial<TryBase> = {}): TryBase => ({
  id: "w1", status: "prep", sysName: "관측자", day: 1, next: null, on: [], lvs: [], chars: [], links: [], entries: [], rules: { sys: { battle: true, quest: true, base: true, letter: true, gacha: true, timer: true }, ...(x.rules as object) },
  list: [
    { id: "it1", kind: "item", name: "붕대", data: { cat: "c1", stack: 5, eff: [hp(10)] }, hidden: false, draft: false },
    { id: "it2", kind: "item", name: "돌", data: { cat: "c3", stack: 5 }, hidden: false, draft: true },
    { id: "en1", kind: "enemy", name: "쥐", data: { hp: 5, atk: [{ sign: 1, kind: "num", v: 1 }] }, hidden: false, draft: false },
  ],
  places: [
    { id: "p1", name: "마당", kind: "normal", ord: 1, rev: 1, data: { text: "마당이에요.", when: "every" }, is_area: false, area_id: null },
    { id: "p2", name: "창고", kind: "normal", ord: 2, rev: 1, data: { text: "창고예요.", unlock: "flag", unlock_flag: "f1" }, is_area: false, area_id: null },
  ],
  ...x, ...(x.rules ? { rules: { sys: { battle: true, quest: true, base: true, letter: true, gacha: true, timer: true }, ...(x.rules as object) } } : {}),
  flags: x.flags ?? FLAGS,
});
const FLAGS: FlagRow[] = [{ id: "f1", n: "문 열림", scope: "world" }, { id: "f2", n: "방 표시", scope: "room" }, { id: "f3", n: "만남", scope: "char" }];
const SET: TrySetup = { place: "p1", entry: "", judge: "roll", luck: "roll", who: "even", mates: 0, stats: {}, bars: {}, bag: [], copy: "", day: 1, tz: 0, lv: {}, on: [] };
const HOW: How = { judge: "roll", luck: "roll" };
const make = (entries: EntryOpen[], set: Partial<TrySetup> = {}, b = base()) => { const w = tryWorld(b, entries, FLAGS); return { w, s: startTry(w, { ...SET, ...set }, null, Date.parse("2027-01-02T03:00:00Z")), c: ctxOf({ ...listBaseOf(b.rules, { skills: 0, names: b.list, flags: b.flags.map((f) => ({ id: f.id, name: f.n })), places: b.places, chars: [] }) }) }; };
type W = ReturnType<typeof make>["w"];
const go = (w: W, s: TryState, req: TryReq, how = HOW, roll?: (n: number, m: number) => number): TryState => { const r = step(w, s, req, how, [], { roll }); if (!r.ok) throw new Error(JSON.stringify(r)); return r.st; };
const texts = (s: TryState) => s.lines.map((l) => l.l.text);
const press = (entry: string, force = false): TryReq => ({ t: "press", entry, char: ME, force });

describe("누르기 · 고르기 · 되돌리기", () => {
  const roll = blk("roll", { kind: "search", stat: "s1", dc: 10, dice: null, who: "presser", rule: "any", coop: 2, hide: false, hmsg: "", crit: false }, { ok: [say("성공 글")], fail: [say("실패 글")] });
  const e = open("e1", [say("처음"), blk("choice", { q: "어디로?", who: "presser", opts: [{ t: "왼쪽", c: null }, { t: "오른쪽", c: null }], hideMode: "hide", lockMsg: "", lim: 0, limU: "m", tdef: 0 }, { "0": [roll], "1": [say("오른쪽 글")] }), say("끝 글")]);
  it("저장 안 한 진입 그대로 돌고, 카드에 답하면 그 갈래로 · 앞 모습은 그대로예요", () => {
    const { w, s } = make([e]);
    const was = JSON.stringify([...s.sheets, s.rooms, s.lines]);
    const a = go(w, s, press("e1"));
    expect(texts(a)).toEqual(['시험 캐릭터 — "e1" 선택', "처음", "어디로?"]);
    expect(JSON.stringify([...s.sheets, s.rooms, s.lines])).toBe(was);
    const card = a.lines.at(-1)!.l.choice!;
    const b = go(w, a, { t: "answer", block: card.block, act: { t: "pick", n: 1 }, char: ME });
    expect(texts(b)).toEqual(['시험 캐릭터 — "e1" 선택', "처음", "어디로?", "오른쪽 글", "끝 글"]);
    expect([b.lines[2]!.l.choice!.st, b.lines[2]!.l.choice!.pick, a.lines[2]!.l.choice!.st]).toEqual(["done", 1, "wait"]);
    expect(b.rooms[0]!.run).toBeNull();
    expect(b.trail.map((t) => t.entry)).toEqual(["e1", "e1", "e1", "e1"]);
  });
  it("늘 성공 · 늘 실패 · 매번 고르기 — 카드의 숫자도 그 결과가 나오는 주사위로", () => {
    const { w, s } = make([open("r", [roll])]);
    for (const [judge, res, text] of [["ok", "ok", "성공 글"], ["fail", "fail", "실패 글"]] as const)
      for (let i = 0; i < 20; i++) {
        const a = go(w, s, press("r"), { ...HOW, judge });
        const j = a.lines.find((l) => l.l.judge)!.l.judge!;
        expect([j.res, texts(a).includes(text)]).toEqual([res, true]);
        expect(j.rolls[0]!.total! >= 10).toBe(judge === "ok");
        expect(j.rolls[0]!.dice!.reduce((x, y) => x + y, 0) + j.rolls[0]!.stat! + j.rolls[0]!.bonus!).toBe(j.rolls[0]!.total);
      }
    const ask = step(w, s, press("r"), { ...HOW, judge: "ask" });
    if (ask.ok || !("ask" in ask)) throw new Error("물어야 해요");
    expect(ask.ask.t === "judge" && [ask.ask.x.dc, ask.ask.x.can]).toEqual([10, { ok: true, fail: true }]);
    const b = step(w, s, press("r"), { ...HOW, judge: "ask" }, [...ask.cells, { j: "fail" }]);
    expect(b.ok && texts(b.st).includes("실패 글")).toBe(true);
  });
  it("주사위로는 안 나오는 결과면 결과만 정하고 GM에게 한 줄", () => {
    const hard = open("h", [{ ...roll, id: "hard", v: { ...roll.v, dc: 60 } }]);
    const { w, s } = make([hard]);
    const a = go(w, s, press("h"), { ...HOW, judge: "ok" });
    expect(texts(a)).toContain("성공 글");
    expect(a.lines.some((l) => l.l.scope === "gm" && l.l.text.includes("안 나오는 결과"))).toBe(true);
  });
  it("확률을 매번 고르기 — 고른 갈래로 · 확률 0%는 안 물어요", () => {
    const { w, s } = make([open("p", [blk("prob", { rows: [{ p: 30 }, { p: 70 }] }, { "0": [say("서른")], "1": [say("일흔")], rest: [say("나머지")] })])]);
    const ask = step(w, s, press("p"), { ...HOW, luck: "ask" });
    if (ask.ok || !("ask" in ask) || ask.ask.t !== "pick") throw new Error("물어야 해요");
    expect(ask.ask.x.opts).toEqual([{ t: "갈래 1", p: 30 }, { t: "갈래 2", p: 70 }]);
    for (const [p, t] of [[0, "서른"], [1, "일흔"]] as const) {
      const r = step(w, s, press("p"), { ...HOW, luck: "ask" }, [...ask.cells, { p }]);
      expect(r.ok && texts(r.st).includes(t)).toBe(true);
    }
  });
});

describe("진입 줄", () => {
  const list = [
    open("열림", [say("a")]), open("잠김", [say("a")], { conds: [{ what: "flag", name: "f1", st: "on", cmp: "eq", val: 0 }], hide: "lock", lock: "잠겼어요" }), open("숨김", [say("a")], { conds: [{ what: "coin", name: "", st: "", cmp: "ge", val: 10 }], hide: "hide" }),
    open("한 번", [say("a")], { cnt: "n", cntBy: "char", cntN: 1 }), open("딴 곳", [say("a")], {}, { place: "p2" }), open("여기", [say("a")], {}, { place: "p1" }), open("덜 채움", [say("a")], {}, { draft: true }),
  ];
  it("열림 · 잠김 · 숨김 · 횟수 끝과 까닭 — 참여자에게 뜨는 버튼 줄과 같은 답", () => {
    const { w, s, c } = make(list);
    const a = go(w, s, press("한 번"));
    const v = shown(w, a, ME, c);
    expect(v.rows.map((r) => [r.id, r.st])).toEqual([["열림", "open"], ["잠김", "lock"], ["숨김", "hide"], ["한 번", "end"], ["여기", "open"], ["덜 채움", "hide"]]);
    expect(v.rows[1]!.why).toEqual(["필요: 플래그 문 열림 켜짐"]);
    const x = look(w, a);
    const chips = chipsFor(x.b, x.kit, list.filter((e) => !e.draft && e.place !== "p2").map(entryOf), ME);
    expect(chips.filter((k) => k.lock === null && k.left !== 0).map((k) => k.id)).toEqual(v.rows.filter((r) => r.st === "open").map((r) => r.id));
  });
  it("안 되는 것은 까닭을 돌려주고 그대로 · [조건 무시하고 누르기]는 횟수도 안 써요", () => {
    const { w, s } = make(list);
    expect(step(w, s, press("잠김"), HOW)).toMatchObject({ ok: false, no: { why: "entry_locked", msg: "잠겼어요" } });
    expect(step(w, s, press("숨김"), HOW)).toMatchObject({ ok: false, no: { why: "gone" } });
    for (const id of ["잠김", "숨김", "덜 채움"]) expect(texts(go(w, s, press(id, true)))).toContain("a");
    const a = go(w, go(w, s, press("한 번")), press("한 번", true));
    expect([...a.counts.values()]).toEqual([1]);
  });
  it("꺼진 시스템 · 안 지은 시설에 걸린 진입도 무시하고 눌러져요", () => {
    const { w, s } = make([open("시설", [say("지음?")], { open: "fc1", hide: "lock" }, { kind: "facility" }), open("조사", [say("봄")], {}, { kind: "search" })], {}, base({ rules: { sys: { search: false, base: true } } }));
    expect(step(w, s, press("조사"), HOW)).toMatchObject({ ok: false });
    expect(texts(go(w, s, press("조사", true)))).toContain("봄");
    expect(texts(go(w, s, press("시설", true)))).toContain("지음?");
  });
});

describe("세계 쪽 — 플래그 · 이동 · 시간 · 가방 · 동료", () => {
  it("해금 플래그를 켜면 알림 줄 · 그 전에는 못 가고 까닭이 보여요 · 조건을 무시하면 가요", () => {
    const { w, s, c } = make([]);
    expect(shown(w, s, ME, c).dests).toMatchObject([{ id: "p2" }]);
    expect(shown(w, s, ME, c).dests[0]!.why).not.toBeNull();
    expect(step(w, s, { t: "move", to: "p2" }, HOW).ok).toBe(false);
    expect(go(w, s, { t: "move", to: "p2", force: true }).rooms[0]!.place).toBe("p2");
    const a = go(w, s, { t: "flag", key: "f1", on: true });
    expect(texts(a)).toEqual(["새 장소 발견 — 창고"]);
    expect(shown(w, a, ME, c).dests[0]!.why).toBeNull();
    const b = go(w, a, { t: "move", to: "p2" });
    expect([b.rooms[0]!.place, texts(b).at(-1)]).toEqual(["p2", "창고예요."]);
  });
  it("제한시간 — 시계는 멈춰 있고, [시간 보내기]로 끝나면 \"끝나면\" 갈래가 돌아요", () => {
    const { w, s } = make([open("t", [blk("timer", { label: "불", min: 5, minU: "m", show: true, lock: false, stop: "time", stopFlag: "" }, { after: [say("다 탔어요")] }), say("시작")])]);
    const a = go(w, s, press("t"));
    expect(nextDue(a)).toEqual({ ms: 300_000, what: "timer" });
    expect(texts(go(w, a, { t: "wait", ms: 60_000 }))).not.toContain("다 탔어요");
    const b = go(w, a, { t: "wait", ms: 300_000 });
    expect(texts(b)).toContain("다 탔어요");
    expect(nextDue(b)).toBeNull();
  });
  it("아이템 쓰기 · 버리기 · 바로 바꾸기 · 체력 0이면 사망", () => {
    const { w, s } = make([], { who: "set", stats: {}, bars: { hp: 50 }, bag: [{ item: "it1", g: null, n: 2 }] });
    const row = s.sheets.get(ME)!.bag[0]!.id;
    const a = go(w, s, { t: "use", char: ME, row, to: [], n: 1 });
    expect([a.sheets.get(ME)!.bars.hp, a.sheets.get(ME)!.bag[0]!.n]).toEqual([60, 1]);
    expect(go(w, a, { t: "toss", char: ME, row, n: 1 }).sheets.get(ME)!.bag).toEqual([]);
    const b = go(w, a, { t: "put", puts: [{ k: "bar", at: ME, x: "hp", was: 60, to: 0 }] });
    expect([b.sheets.get(ME)!.alive, texts(b).at(-1)]).toEqual([false, expect.stringContaining("[사망] 시험 캐릭터")]);
    expect(go(w, b, { t: "put", puts: [{ k: "life", at: ME, x: "", was: false, to: true }] }).sheets.get(ME)!.alive).toBe(true);
  });
  it("동료 — 스탯은 모두 6 · 흐름이 도는 동안에는 못 바꿔요 · 전원 각자 판정은 셋 다 굴려야 끝나요", () => {
    const each = open("m", [blk("roll", { kind: "search", stat: "s1", dc: 5, dice: null, who: "each", rule: "any", coop: 2, hide: false, hmsg: "", crit: false }, { ok: [say("됨")], fail: [] })]);
    const { w, s } = make([each], { mates: 2 });
    expect([...s.sheets.values()].slice(1).map((x) => Object.values(x.stats))).toEqual([[6, 6, 6, 6], [6, 6, 6, 6]]);
    let a = go(w, s, press("m"));
    expect(step(w, a, { t: "mates", n: 0 }, HOW)).toMatchObject({ ok: false, no: { why: "room_busy" } });
    const card = a.lines.at(-1)!.l.judge!;
    for (const id of s.rooms[0]!.chars) a = go(w, a, { t: "answer", block: card.block, act: { t: "roll" }, char: id });
    expect(texts(a)).toContain("됨");
    expect(go(w, a, { t: "mates", n: 0 }).rooms[0]!.chars).toEqual([ME]);
  });
  it("전투 — 행동 줄이 나오고, 이기면 이긴 갈래로", () => {
    const { w, s, c } = make([open("f", [blk("battle", { foes: [{ n: "en1", c: { n: 1, m: 0, add: 0 } }], fstat: "s1", fdc: 8, intro: "" }, { win: [say("이겼어요")], lose: [], flee: [say("도망")] })])]);
    let a = go(w, s, press("f"));
    const v = shown(w, a, ME, c);
    expect(v.battle!.mine.map((m) => m.id)).toEqual([ME]);
    const fled = go(w, a, { t: "answer", block: v.battle!.block, act: { t: "battle", round: 1, a: { t: "flee" } }, char: ME }, { ...HOW, judge: "ok" });
    expect(texts(fled)).toContain("도망");
    for (let i = 0; i < 30 && a.rooms[0]!.run; i++) { const b = shown(w, a, ME, c).battle!; a = go(w, a, { t: "answer", block: b.block, act: { t: "battle", round: b.round, a: { t: "hit", foe: null } }, char: ME }, HOW, (k, m) => k * m); }
    expect(texts(a)).toContain("이겼어요");
  });
});

describe("창 · 덜 채운 항목 · 페어 · 횟수(W9-⑤-나)", () => {
  it("창을 여는 블록은 〈○○ 창〉이 열린다는 한 줄까지 · 덜 채운 항목을 쓰는 진입은 그 항목으로 가는 줄 하나(두 번 눌러도 한 번)", () => {
    const e = open("shop", [blk("gain", { kind: "item", name: "it2", cnt: "1", to: "presser", branch: false })]);
    const { w, s } = make([e, { ...open("boards", [blk("board", { board: "bd1", fac: "" })]) }], {}, base({ rules: { lists: { boards: [{ id: "bd1", n: "알림판", m: "gm", c: 3, h: 24 }] } } as never }));
    const a = go(w, go(w, s, press("shop")), press("shop"));
    expect(a.lines.filter((l) => l.l.gm?.block === "item:it2").map((l) => l.l.text)).toEqual(['덜 채운 항목 — 아이템 "돌"']);
    const b = go(w, s, press("boards"));
    expect(texts(b).some((t) => t.startsWith("〈알림판 게시판 창〉 열림"))).toBe(true);
  });
  it("페어 — 맺으면 엔진이 페어로 알고, 동료가 나가면 풀려요", () => {
    const { w, s } = make([], { mates: 2 }, base({ rules: { sys: { pair: true } } as never }));
    const a = go(w, s, { t: "pair", a: ME, b: "try-a", on: true });
    expect([...look(w, a).kit.pair!.of.get("try-a")!]).toEqual([ME]);
    expect(go(w, a, { t: "pair", a: "try-a", b: ME, on: false }).pairs).toEqual([]);
    expect(go(w, a, { t: "mates", n: 0 }).pairs).toEqual([]);
  });
  it("쓴 진입 횟수를 돌려주면 다시 눌러져요 · 옆 칸의 값은 GM 도구와 같은 열쇠", () => {
    const { w, s } = make([open("one", [say("한 번")], { cnt: "n", cntN: 1, cntBy: "room" })]);
    const a = go(w, s, press("one"));
    expect(step(w, a, press("one"), HOW)).toMatchObject({ ok: false, no: { why: "count_end" } });
    const vals = worldVals(a, look(w, a));
    const key = `cnt|${a.at}|e:one:r:${a.at}`;
    expect(vals[key]).toBe(1);
    const b = go(w, a, { t: "cnt", key: `e:one:r:${a.at}`, to: 0 });
    expect(texts(go(w, b, press("one"))).filter((t) => t === "한 번")).toHaveLength(2);
    const on = go(w, go(w, a, { t: "flag", key: "f1", on: true }), { t: "flag", key: `f3@${ME}`, on: true });
    expect(worldVals(on, look(w, on))["flag||f1"]).toBe(true);
    expect(toolCharOf(on, look(w, on), ME)!.vals[`flag|${ME}|f3`]).toBe(true);
    expect(toolOf(w, on, look(w, on)).items.map((i) => i.n)).toEqual(["붕대"]);
  });
  it("가방 — 쓸 수 있는 것과 고를 사람", () => {
    const { w, s } = make([], { mates: 1, who: "set", bag: [{ item: "it1", g: null, n: 2 }, { item: "it2", g: null, n: 1 }] });
    const list = itemsOf(look(w, s), ME);
    expect(list.map((x) => [x.i.n, x.can, x.max])).toEqual([["붕대", "use", 0], ["돌", null, 0]]);
  });
});
