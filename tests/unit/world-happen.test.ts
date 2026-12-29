import { describe, expect, it } from "vitest";
import { amtText, readAmt, readBlocks, readEntry, type Entry } from "@/lib/world/engine/blocks";
import { explore } from "@/lib/world/engine/explore";
import { takeItem } from "@/lib/world/engine/happen";
import { readExplore } from "@/lib/world/explores";
import { answer, newOut, boardBase, press, settle, voidRun, type BChar, type Board } from "@/lib/world/engine/run";
import type { ItemDef, Kit, Sheet } from "@/lib/world/engine/types";
import { methodOf, LISTS_0 } from "@/lib/world/items";
import { RULES_0 } from "@/lib/world/rules";
import { ROLL_0, readSys } from "@/lib/world/rollRules";
import { readGive } from "@/lib/world/runCards";
import { bgmPick, readBgmNow } from "@/lib/world/bgm";
import { designDefault } from "@/lib/world/design";
import { HT } from "@/lib/world/textHappen";

/** 일어나는 일 블록(W4-②) — DB 없이 판(Board)만으로. 진짜 문으로 하는 일은 tests/db/world-happen.test.ts */
const NOW = Date.UTC(2026, 11, 18, 3);
const item = (id: string, o: Partial<ItemDef> = {}): ItemDef => ({ id, n: id === "i-band" ? "붕대" : id === "i-pipe" ? "쇠파이프" : id, cat: "c1", rar: "r1", pic: null, d: "", say: "", eff: [], effG: null, when: "any", slot: "", left: 5, unit: "turn", stack: 10, noSell: false, buy: null, sell: null, give: true, ...o });
const ITEMS = new Map([["i-band", item("i-band")], ["i-pipe", item("i-pipe", { cat: "c2", stack: 1, slot: "e1" })]]);
function kitOf(dice: number[] = [], o: Partial<Kit> = {}): Kit {
  let n = 0;
  const q = [...dice];
  return {
    rules: { ...RULES_0, stats: [{ id: "s1", n: "힘" }, { id: "s2", n: "민첩" }], bag: 3 }, item: (id) => ITEMS.get(id), method: (c) => methodOf(LISTS_0, c), now: NOW,
    roll: (_a, m) => q.shift() ?? m, id: () => `id-${++n}`, battle: false, ...o,
  };
}
const sheet = (id: string, o: Partial<Sheet> = {}): Sheet => ({ id, name: id === "a" ? "하나" : id === "b" ? "두리" : "세나", alive: true, stats: { s1: 3, s2: 1 }, traits: {}, bars: { hp: 100, pol: 0, men: 100 }, money: 50, bag: [], fx: [], held: {}, claims: [], ...o });
const ch = (id: string, o: Partial<BChar> = {}): BChar => ({ id, name: id === "a" ? "하나" : id === "b" ? "두리" : "세나", owner: `u-${id}`, alive: true, busy: null, ...o });
function boardOf(chars = ["a", "b"], o: Partial<Board> = {}): Board {
  return {
    room: "r1", sysName: "시스템", chars: chars.map((c) => ch(c)), sheets: new Map(chars.map((c) => [c, sheet(c)])),
    flags: { scope: new Map([["door", "world"], ["lit", "room"], ["key", "char"]]), names: new Map([["door", "문"], ["lit", "불"], ["key", "열쇠"]]), on: new Set() },
    coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map(), run: null, roll: ROLL_0, sys: readSys(null), out: newOut(), ...boardBase(), ...o,
  };
}
const entry = (blocks: unknown[], name = "일어나요"): Entry => readEntry({ id: "e1", place_id: null, name, kind: "act", ord: 1, rev: 1, data: { blocks } });
const texts = (b: Board) => b.out.lines.map((l) => (l.scope === "gm" ? `[gm] ${l.text}` : l.scope === "chars" ? `[${l.to.join(",")}] ${l.text}` : l.text));
const eff = (k: string, v: number, o: Record<string, unknown> = {}) => ({ k, pick: "", tg: "me", parts: [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const roll = (id: string, who: "each" | "presser", br: Record<string, unknown[]>) => ({ id, t: "roll", v: { kind: "search", stat: "", dc: 5, who }, br: Object.entries(br).map(([k, ch]) => ({ k, ch })) });

describe("칸 읽기(★ 열쇠 — 시안 BT · D11 13-3)", () => {
  it("개수 칸: 숫자 · 주사위 · 끝을 넘으면 처음 값", () => {
    expect(readAmt("3")).toEqual({ n: 3, m: 0, add: 0 });
    expect(readAmt("1d3")).toEqual({ n: 1, m: 3, add: 0 });
    expect(readAmt("2D6+1")).toEqual({ n: 2, m: 6, add: 1 });
    expect(readAmt("d20-2")).toEqual({ n: 1, m: 20, add: -2 });
    expect([readAmt("abc"), readAmt("99d6"), readAmt("1000"), readAmt("1d1")]).toEqual([null, null, null, null]);
    expect(amtText({ n: 2, m: 6, add: -1 })).toBe("2d6-1");
    const [g] = readBlocks([{ id: "g", t: "gain", v: { kind: "item", name: "i-band", cnt: "lots", to: "nobody" } }]);
    expect(g!.v).toMatchObject({ kind: "item", name: "i-band", cnt: { n: 1, m: 0, add: 0 }, who: "presser" });
  });
  it("열네 종 모두 정해진 칸만 남아요 · 전투 갈래는 이기면 · 지면 · 도주하면뿐", () => {
    const got = readBlocks([
      { id: "f", t: "flag", v: { name: "door", on: false, to: "branch", junk: 1 } },
      { id: "m", t: "bgm", v: { mode: "set", yt: "dQw4w9WgXcQ", title: "  심장 소리 ", scope: "world", fade: "now", url: "https://evil" } },
      { id: "w", t: "battle", v: { foes: [{ n: "z1", c: "1d3" }, { n: "", c: 1 }], fstat: "s2", fdc: 7 }, br: [{ k: "win", ch: [] }, { k: "boss", ch: [] }] },
      { id: "mv", t: "move", v: { place: "p1", who: "split" } },
      { id: "q", t: "quest", v: { mode: "done", quest: "q1", to: "room" } },
      { id: "s", t: "shop", v: { shop: "s1", tab: "sell" } },
      { id: "l", t: "letter", v: { from: "m1", body: "안녕", item: "i-band", icnt: "2", wait: 3, to: "cond", tw: "item", twn: "i-band" } },
      { id: "d", t: "draw", v: { table: "g1", n: 500 } },
    ]);
    expect(got[0]!.v).toEqual({ memo: "", once: "no", name: "door", on: false, to: "branch", tw: "flag", twn: "" });
    expect(got[1]!.v).toMatchObject({ mode: "set", yt: "dQw4w9WgXcQ", list: "", title: "심장 소리", scope: "world", fade: "now" });
    expect("url" in got[1]!.v).toBe(false);
    expect(got[2]!.v).toMatchObject({ foes: [{ n: "z1", c: { n: 1, m: 3, add: 0 } }], fstat: "s2", fdc: 7 });
    expect(got[2]!.br.map((b) => b.k)).toEqual(["win"]);
    expect(got[3]!.v).toMatchObject({ place: "p1", who: "split" });
    expect(got[4]!.v).toMatchObject({ mode: "done", quest: "q1", who: "room" });
    expect(got[5]!.v).toMatchObject({ shop: "s1", tab: "sell" });
    expect(got[6]!.v).toMatchObject({ from: "m1", body: "안녕", item: "i-band", icnt: { n: 2 }, wait: 3, who: "cond", tw: "item", twn: "i-band" });
    expect(got[7]!.v).toMatchObject({ table: "g1", n: 1 });
  });
  it("효과 줄은 종류가 맞는 것만 · 대상은 늘 '나'(받는 캐릭터)", () => {
    const [b] = readBlocks([{ id: "e", t: "effect", v: { list: [eff("hp", -10, { tg: "room" }), { k: "nope" }, "x"], who: "room" } }]);
    expect(b!.t === "effect" && b!.v.list).toEqual([eff("hp", -10)]);
  });
});

describe("효과", () => {
  it("누른 사람 · 같은 방 전원(다른 방에 묶여 있어도 받아요) — 줄은 방 전체에", () => {
    const b = boardOf(["a", "b"]);
    b.chars[1]!.busy = "r2";
    b.sheets.set("b", sheet("b", { bars: { hp: 60, pol: 0, men: 100 } }));
    press(b, kitOf(), entry([{ id: "e1", t: "effect", v: { list: [eff("hp", -10)], who: "presser" } }, { id: "e2", t: "effect", v: { list: [eff("hp", 5)], who: "room" } }]), "a");
    expect(texts(b).slice(1)).toEqual(["하나 — 체력 −10 (90 / 100)", "하나 체력 +5 (95 / 100) · 두리 체력 +5 (65 / 100)"]);
    expect([b.sheets.get("a")!.bars.hp, b.sheets.get("b")!.bars.hp]).toEqual([95, 65]);
  });
  it("판정 결과가 이 갈래인 사람 · 조건에 맞는 사람(플래그)", () => {
    const b = boardOf(["a", "b"]);
    b.flags.on.add("key@b");
    press(b, kitOf([10, 1]), entry([roll("r", "each", { ok: [{ id: "e", t: "effect", v: { list: [eff("hp", -1)], who: "branch" } }] }), { id: "c", t: "effect", v: { list: [eff("hp", -7)], who: "cond", tw: "flag", twn: "key" } }]), "a");
    // 전원 각자: 하나 = 10(성공) · 두리 = 1(실패)
    answer(b, kitOf([10]), "r", "a", false, { t: "roll" });
    answer(b, kitOf([1]), "r", "b", false, { t: "roll" });
    // 성공 갈래(하나만 −1) 뒤에 조건에 맞는 사람(두리만 −7)
    expect([b.sheets.get("a")!.bars.hp, b.sheets.get("b")!.bars.hp]).toEqual([99, 93]);
  });
  it("버프는 걸린 효과로(3턴) · 이 세계에 안 맞는 효과 · 아직 못 거는 효과는 건너뛰고 GM에게만", () => {
    const b = boardOf(["a"]);
    press(b, kitOf(), entry([{ id: "e", t: "effect", v: { list: [eff("stat", 2, { pick: "s1", dur: "turn", durN: 3 }), eff("stat", 1, { pick: "s9", dur: "turn", durN: 1 }), { k: "bond", pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v: 5 }], min: null, max: null, unit: "n", dur: "now", cond: "none" }, { k: "favor", pick: "m1", tg: "me", parts: [{ sign: 1, kind: "num", v: 5 }], min: null, max: null, unit: "n", dur: "now", cond: "none" }], who: "presser" } }]), "a");
    // 유대(W7-④)는 아직 못 거는 효과 · 호감도(W6-①)는 목록에 없는 MPC라 건너뜀
    expect(texts(b).slice(1)).toEqual(["[gm] 이 세계에 맞지 않는 효과 — 건너뜀(주스탯)", "[gm] 유대 · 스킬 시스템 꺼짐 — 유대 건너뜀", "[gm] 목록에 없는 MPC — 호감도 건너뜀", "하나 — 힘 +2 · 3턴 동안"]);
    expect(b.sheets.get("a")!.fx.map((f) => [f.k, f.amt, f.left, f.ctx])).toEqual([["stat", 2, 3, "reward"]]);
  });
  it("GM이 누른 흐름의 '누른 사람'은 아무도 아니라 건너뛰어요", () => {
    const b = boardOf(["a"]);
    press(b, kitOf(), entry([{ id: "e", t: "effect", v: { list: [eff("hp", -10)], who: "presser" } }]), null);
    expect(texts(b)).toEqual(["[gm] 받을 캐릭터 없음 — 건너뜀"]);
  });
});

describe("얻기 · 잃기", () => {
  it("아이템 1d3 · 같은 방 전원 — 사람마다 따로 굴려요 · 카드 하나(잔액 · 칸 수 없음)", () => {
    const b = boardOf(["a", "b"]);
    press(b, kitOf([2, 3]), entry([{ id: "g", t: "gain", v: { kind: "item", name: "i-band", cnt: "1d3", to: "room" } }]), "a");
    const card = b.out.lines.find((l) => l.kind === "item")!;
    expect(readGive(card.card)).toMatchObject({ act: "gain", head: "[얻기] 붕대 ×1d3", rows: [{ id: "a", n: "하나", t: "2개" }, { id: "b", n: "두리", t: "3개" }], st: "done" });
    expect(card.text).toBe("[얻기] 붕대 ×1d3 — 하나 2개 · 두리 3개");
    expect(b.sheets.get("a")!.bag.map((x) => [x.item, x.n])).toEqual([["i-band", 2]]);
  });
  it("화폐 — 줄에는 받은 만큼만(잔액은 상태 칸에서 · Y53)", () => {
    const b = boardOf(["a"]);
    press(b, kitOf(), entry([{ id: "g", t: "gain", v: { kind: "coin", cnt: "20", to: "presser" } }]), "a");
    expect(b.out.lines.at(-1)!.text).toBe("하나 — 20코인 획득");
    expect(JSON.stringify(b.out.lines)).not.toMatch(/50|70/);
    expect(b.sheets.get("a")!.money).toBe(70);
  });
  it("가방이 가득 차면 받을 것에 맡아 둬요 — 그 줄은 주인에게만", () => {
    const b = boardOf(["a"]);
    b.sheets.set("a", sheet("a", { bag: [1, 2, 3].map((i) => ({ id: `x${i}`, item: "i-pipe", grade: null, n: 1, left: null, until: null, slot: null, at: 0, ord: i })) }));
    press(b, kitOf(), entry([{ id: "g", t: "gain", v: { kind: "item", name: "i-band", cnt: "4", to: "presser" } }]), "a");
    // 얻기 카드는 그대로 뜨고(D6b 18장 ③) 맡아 둔 줄은 주인에게만
    expect(texts(b).slice(1)).toEqual(["[a] 하나 — 가방 가득 참, 붕대 4개 받을 것에 보관", "하나 — 붕대 4개 획득"]);
    expect(b.sheets.get("a")!.claims.map((c) => [c.item, c.n, c.src])).toEqual([["i-band", 4, "block"]]);
  });
  it("아직 못 주는 것(탐색 표 · 정보 · 레시피 · 핸드아웃 · 펫) · 목록에 없는 아이템은 건너뛰어요", () => {
    const b = boardOf(["a"]);
    press(b, kitOf(), entry([{ id: "g1", t: "gain", v: { kind: "info", title: "메모", body: "열쇠는 원장실에", to: "presser" } }, { id: "g2", t: "gain", v: { kind: "item", name: "i-gone", to: "presser" } }]), "a");
    expect(texts(b).slice(1)).toEqual(["[gm] 아직 지원하지 않는 종류 — 건너뜀(얻기 · info)", "[gm] 목록에 없는 아이템 — 건너뜀"]);
  });
  it("잃기 — 가진 만큼만 · 장착 안 한 것부터 · 장착한 것을 가져가면 그 효과도 끝 · 화폐는 '냈어요'", () => {
    const s0 = sheet("a", {
      bag: [
        { id: "p1", item: "i-pipe", grade: null, n: 1, left: 2, until: null, slot: "e1", at: 1, ord: 1 },
        { id: "p2", item: "i-pipe", grade: null, n: 1, left: 4, until: null, slot: null, at: 0, ord: 2 },
      ],
      fx: [{ id: "w", k: "stat", pick: "s1", amt: 2, unit: "n", cond: "none", condP: null, condV: null, ctx: "equip", from: "쇠파이프", ref: "p1", ends: "worn", left: null, until: null, ord: 1 }],
    });
    expect(takeItem(s0, "i-pipe", 1).s.bag.map((x) => x.id)).toEqual(["p1"]);
    const all = takeItem(s0, "i-pipe", 5);
    expect([all.took, all.s.bag.length, all.s.fx.length]).toEqual([2, 0, 0]);
    const b = boardOf(["a"]);
    b.sheets.set("a", s0);
    press(b, kitOf(), entry([{ id: "l", t: "lose", v: { kind: "item", name: "i-pipe", cnt: "9", who: "presser" } }, { id: "l2", t: "lose", v: { kind: "coin", cnt: "80", who: "presser" } }]), "a");
    expect(texts(b).slice(1)).toEqual(["하나 — 쇠파이프 2개 잃음", "하나 — 50코인 지불"]);
    expect(b.sheets.get("a")!.money).toBe(0);
  });
});

describe("방에서 정한 사람(받을 사람 정하기 — 기다리는 블록)", () => {
  it("카드가 기다리고 · 누른 캐릭터는 묶여요 · 방의 누구든(GM도) 정하면 그 사람만 받고 이어서", () => {
    const b = boardOf(["a", "b"]);
    press(b, kitOf(), entry([{ id: "g", t: "gain", v: { kind: "item", name: "i-band", cnt: "1", to: "picked" } }, { id: "t", t: "text", v: { body: [{ t: "끝" }] } }]), "a");
    const card = readGive(b.out.lines.at(-1)!.card)!;
    expect(card).toMatchObject({ st: "wait", head: "[얻기] 붕대 ×1", cands: [{ id: "a", n: "하나" }, { id: "b", n: "두리" }] });
    expect(b.run!.wait).toMatchObject({ t: "pick", block: "g" });
    expect(b.run!.bound).toEqual(["a"]);
    expect(answer(b, kitOf(), "g", null, false, { t: "choose", char: "b" })).toEqual({ ok: false, why: "not_yours" });
    expect(answer(b, kitOf(), "g", "b", false, { t: "choose", char: "c" })).toEqual({ ok: false, why: "bad_pick" });
    expect(answer(b, kitOf(), "g", "b", false, { t: "choose", char: "b" })).toEqual({ ok: true });
    expect(readGive(b.out.fixes.at(-1)!.card)).toMatchObject({ st: "done", rows: [{ id: "b", t: "1개" }], cands: [] });
    expect(b.sheets.get("b")!.bag.length).toBe(1);
    expect([b.run, b.out.lines.at(-1)!.text]).toEqual([null, "끝"]);
  });
  it("강제로 끝내면 카드는 끝난 진행 · 누른 사람이 빠지면 볼 때 계산이 결과 없이 끝내요", () => {
    const b = boardOf(["a", "b"]);
    press(b, kitOf(), entry([{ id: "e", t: "effect", v: { list: [eff("hp", -5)], who: "picked" } }]), "a");
    voidRun(b, kitOf(), { gm: true });
    expect(readGive(b.out.fixes.at(-1)!.card)).toMatchObject({ st: "void", head: "[효과]" });
    const c = boardOf(["a", "b"]);
    press(c, kitOf(), entry([{ id: "l", t: "lose", v: { kind: "coin", cnt: "5", who: "picked" } }]), "a");
    c.chars = c.chars.filter((x) => x.id !== "a");
    expect(settle(c, kitOf())).toBe(true);
    expect(c.run).toBe(null);
  });
});

describe("플래그(장면 12 · R28)", () => {
  it("세계 · 대화방 · 그 캐릭터만(누른 사람 / 같은 방 전원) — 그 순간 방에 든 캐릭터로만 · 참여자 줄은 없고 GM에게만", () => {
    const b = boardOf(["a", "b"]);
    press(b, kitOf(), entry([
      { id: "f1", t: "flag", v: { name: "door", on: true } },
      { id: "f2", t: "flag", v: { name: "lit", on: true } },
      { id: "f3", t: "flag", v: { name: "key", on: true, to: "room" } },
      { id: "f4", t: "flag", v: { name: "key", on: false, to: "presser" } },
    ]), "a");
    expect([...b.out.flags]).toEqual([["door", true], ["lit@r", true], ["key@a", false], ["key@b", true]]);
    expect(texts(b).slice(1)).toEqual([
      '[gm] 플래그 "문" 켜짐 (세계 전체)',
      '[gm] 플래그 "불" 켜짐 (이 대화방)',
      '[gm] 플래그 "열쇠" 켜짐 (하나 · 두리)',
      '[gm] 플래그 "열쇠" 꺼짐 (하나)',
    ]);
    expect(b.out.lines.filter((l) => l.scope !== "gm").length, "참여자 화면에는 누른 줄 말고 아무것도 없어요").toBe(1);
  });
  it("조건에 맞는 사람 · 없는 플래그 · 이미 켜져 있음", () => {
    const b = boardOf(["a", "b"]);
    b.sheets.set("b", sheet("b", { bag: [{ id: "x", item: "i-band", grade: null, n: 1, left: null, until: null, slot: null, at: 0, ord: 1 }] }));
    b.flags.on.add("door");
    press(b, kitOf(), entry([{ id: "f", t: "flag", v: { name: "key", on: true, to: "cond", tw: "item", twn: "i-band" } }, { id: "g", t: "flag", v: { name: "nope", on: true } }, { id: "h", t: "flag", v: { name: "door", on: true } }]), "a");
    expect([...b.out.flags.keys()]).toEqual(["key@b", "door"]);
    expect(texts(b).slice(2)).toEqual(["[gm] 목록에 없는 플래그 — 건너뜀", '[gm] 플래그 "문" 켜짐 (세계 전체) · 이미 켜진 상태']);
  });
});

describe("브금 바꾸기 · 들리는 차례(D6b 14장)", () => {
  it("블록은 범위 · 값만 내놓고 대화창에 카드가 없어요", () => {
    const b = boardOf(["a"]);
    press(b, kitOf(), entry([
      { id: "m1", t: "bgm", v: { mode: "set", yt: "dQw4w9WgXcQ", title: "심장 소리", scope: "room" } },
      { id: "m2", t: "bgm", v: { mode: "off", scope: "world", fade: "now" } },
      { id: "m3", t: "bgm", v: { mode: "world", scope: "room" } },
      { id: "m4", t: "bgm", v: { mode: "set", scope: "room" } },
    ]), "a");
    expect(b.out.bgm).toEqual([
      { scope: "room", v: { yt: "dQw4w9WgXcQ", list: "", title: "심장 소리", by: "일어나요" }, fade: "slow", room: "r1" },
      { scope: "world", v: { off: true, by: "일어나요" }, fade: "now", room: "r1" },
      { scope: "room", v: null, fade: "slow", room: "r1" },
    ]);
    expect(b.out.lines.filter((l) => l.scope !== "gm").length).toBe(1);
    expect(texts(b).at(-1)).toBe("[gm] 브금 주소가 비어 있음 — 건너뜀");
  });
  it("소리 창의 '어디서 왔는지' — 바꾼 진입의 이름 + 받침에 맞는 조사(시안 World-Play)", () => {
    expect([HT.sound.from.room("원장실 문"), HT.sound.from.block("음악"), HT.sound.from.off("브금 · 세계 전체 끄기"), HT.sound.from.room("")]).toEqual([
      '블록 "원장실 문"이 바꾼 브금 · 이 대화방만', '블록 "음악"이 바꾼 브금 · 세계 전체', '블록 "브금 · 세계 전체 끄기"가 브금 끔', "블록이 바꾼 브금 · 이 대화방만",
    ]);
  });
  it("차례: 이 방의 값 → 세계의 값 → 세계 브금 → 조용함(홈 브금을 다시 틀지 않음)", () => {
    const d = { ...designDefault(), bgmOn: true, bgmYt: "aaaaaaaaaaa", bgmT: "세계 곡", bgmVol: 40 };
    const room = readBgmNow({ yt: "bbbbbbbbbbb", title: "방 곡", by: "원장실 문", fade: "now" })!;
    const world = readBgmNow({ off: true })!;
    expect(bgmPick(d, { world: null, rooms: {} }, "r1")).toMatchObject({ url: "https://www.youtube.com/watch?v=aaaaaaaaaaa", title: "세계 곡", vol: 40, from: "world" });
    expect(bgmPick(d, { world: null, rooms: { r1: room } }, "r1")).toMatchObject({ url: "https://www.youtube.com/watch?v=bbbbbbbbbbb", from: "room", by: "원장실 문", fade: "now" });
    expect(bgmPick(d, { world, rooms: { r1: room } }, "r2")).toMatchObject({ url: null, from: "off" });
    expect(bgmPick(designDefault(), { world: null, rooms: {} }, "r1")).toMatchObject({ url: null, from: "none" });
    expect([readBgmNow({ yt: "nope" }), readBgmNow(null), readBgmNow({ list: "PLabcdefghij" })]).toEqual([null, null, { yt: "", list: "PLabcdefghij", title: "", by: "", fade: "slow" }]);
  });
});

describe("[얻기 · 탐색 표](W9-②-나 · D11-W9-2 14장)", () => {
  const RARS = [{ id: "r1", n: "흔함", c: "gray", w: 100 }, { id: "r3", n: "귀함", c: "purple", w: 8 }] as const;
  const it1 = (id: string, n: string, o: object = {}): ItemDef => item(id, { n, stack: 99, ...o });
  const THINGS = [it1("a", "사탕"), it1("b", "가죽", { cat: "c3" }), it1("c", "반지", { rar: "r3" }), it1("z", "숨긴 것")];
  const row = (ref: string, w: number, min = 1, max = min) => ({ kind: ref.startsWith("cat:") ? "cat" : "item", ref: ref.replace("cat:", ""), min, max, w });
  const kitX = (rolls: number[], data: object, o: object = {}): Kit => ({
    ...kitOf(rolls), item: (id: string) => THINGS.find((x) => x.id === id), itemsOf: (cat: string) => THINGS.filter((x) => x.cat === cat && x.id !== "z"), hides: (id: string) => id === "z", rars: RARS,
    explore: (id: string) => (id === "ex1" ? readExplore("ex1", "CANARY 비밀 창고", data) : id === "ex0" ? readExplore("ex0", "숨긴 표", data, true) : undefined), ...o,
  } as unknown as Kit);
  const gain = (v: object) => entry([{ id: "g", t: "gain", v: { kind: "explore", name: "ex1", cnt: "1", to: "presser", ...v } }]);
  const card = (b: Board) => readGive(b.out.lines.find((l) => l.kind === "item")!.card)!;

  it("뽑는 횟수만큼 · 개수는 최소 ~ 최대 · 같은 것은 합쳐서 한 줄 · 카드에는 나온 것만(표 이름 · 비율 0)", () => {
    const b = boardOf(["a"]);
    // 1,000,000 가운데 고르기 → 최소 ~ 최대 굴림을 번갈아
    press(b, kitX([1, 3, 1, 1, 999_999], { rows: [row("a", 9, 1, 3), row("b", 1)] }), gain({ cnt: "3" }), "a");
    expect(card(b)).toMatchObject({ act: "gain", head: "[얻기] 찾은 것", st: "done", rows: [{ id: "a", t: "사탕 4개 · 가죽 1개" }] });
    expect(b.sheets.get("a")!.bag.map((x) => [x.item, x.n])).toEqual([["a", 4], ["b", 1]]);
    expect(JSON.stringify(b.out.lines)).not.toMatch(/CANARY|"w"/);
  });
  it("분류 전체 줄은 그 분류의 하나 · 숨긴 것과 없는 것은 안 나와요 · 귀한 것이 더 잘 나오게는 비율 두 배", () => {
    const odds = (rare: boolean) => { const kit = kitX([], { rows: [] }); const rolled: number[] = []; const got = explore([row("a", 90), row("c", 10), row("z", 500), row("없음", 500)] as never, 1, rare, { ...kit, roll: (_n: number, m: number) => { rolled.push(m); return 900_000; } } as Kit); return got![0]!.it.n; };
    expect([odds(false), odds(true)], "10% → 18.2%라서 90% 자리가 귀한 것으로").toEqual(["사탕", "반지"]);
    const b = boardOf(["a"]);
    press(b, kitX([1, 1], { rows: [row("cat:c3", 1, 2)] }), gain({}), "a");
    expect(card(b).rows[0]!.t).toBe("가죽 2개");
  });
  it("시간대별 표 — 방의 지금 시간대 것 · 비운 시간대와 시간대를 끈 세계는 기본 표", () => {
    const data = { byTz: true, rows: [row("a", 1)], rowsT: [[], [row("b", 1)]] };
    const at = (tz: number, tzOn = true) => { const b = { ...boardOf(["a"]), tz, dayRules: { ...boardOf(["a"]).dayRules, tzOn, tzN: ["낮", "밤"] } } as Board; press(b, kitX([1], data), gain({}), "a"); return card(b).rows[0]!.t; };
    expect([at(0), at(1), at(1, false)]).toEqual(["사탕 1개", "가죽 1개", "사탕 1개"]);
  });
  it("받는 사람마다 따로 · 없는 표 · 숨긴 표 · 나올 것이 없는 표는 GM에게만 한 줄", () => {
    const b = boardOf(["a", "b"]);
    press(b, kitX([1, 999_999], { rows: [row("a", 1), row("b", 1)] }), gain({ to: "room" }), "a");
    expect(card(b).rows.map((r) => [r.id, r.t])).toEqual([["a", "사탕 1개"], ["b", "가죽 1개"]]);
    for (const [v, data, say] of [[{ name: "ghost" }, {}, "없는 탐색 표"], [{ name: "ex0" }, { rows: [row("a", 1)] }, "없는 탐색 표"], [{}, { rows: [row("z", 1)] }, "나올 것이 없어"]] as const) {
      const x = boardOf(["a"]);
      press(x, kitX([1], data), gain(v), "a");
      expect(x.out.lines.filter((l) => l.kind === "item").length).toBe(0);
      expect(x.out.lines.filter((l) => l.scope === "gm" && l.text.includes(say)).length, say).toBe(1);
      expect(JSON.stringify(x.out.lines.filter((l) => l.scope !== "gm"))).not.toContain("CANARY");
    }
  });
  it("방에서 정한 사람 — 기다리는 카드의 머리에도 표 이름이 없어요 · 가방이 가득하면 받을 것으로(본인에게만 한 줄)", () => {
    const b = boardOf(["a", "b"]);
    press(b, kitX([1], { rows: [row("a", 1)] }), gain({ to: "picked" }), "a");
    expect(card(b)).toMatchObject({ st: "wait", head: "[얻기] 찾은 것" });
    const full = boardOf(["a"]);
    const kit = kitX([1], { rows: [row("a", 1, 5)] });
    press(full, { ...kit, rules: { ...kit.rules, bag: 1 } }, gain({}), "a");
    expect(full.sheets.get("a")!.bag.length).toBeLessThanOrEqual(1);
  });
});
