import { describe, expect, it } from "vitest";
import { readEntry, type Entry } from "@/lib/world/engine/blocks";
import { applyEffects } from "@/lib/world/engine/apply";
import { check1 } from "@/lib/world/engine/cond";
import { buyLines, entryMpc, favorOn, favorSay, giftOf, linesNow, moveFavor, mpcHere, pctOf, reactOf, sellLines, stageAt, stageBar, unitPrice } from "@/lib/world/engine/mpc";
import { boardBase, chipsFor, condCtx, newOut, press, type BChar, type Board } from "@/lib/world/engine/run";
import type { Effect, ItemDef, Kit, Sheet } from "@/lib/world/engine/types";
import { readFlow } from "@/lib/world/flowCards";
import { LISTS_0, methodOf, readLists, shopOf } from "@/lib/world/items";
import { FAVOR, MPC, SHOP } from "@/lib/world/limits";
import { readMpc } from "@/lib/world/mpcs";
import { ROLL_0, readSys } from "@/lib/world/rollRules";
import { RULES_0 } from "@/lib/world/rules";
import { DAY_RULES_0 } from "@/lib/world/day";

/** MPC · 상점 · 호감도 · 선물(W6-① · D11-W6-1) — DB 없이 엔진만. 진짜 문으로 하는 일은 tests/db/world-shop.test.ts */
const NOW = Date.UTC(2026, 11, 21, 3);
const item = (id: string, n: string, o: Partial<ItemDef> = {}): ItemDef => ({ id, n, cat: "c1", rar: "r1", pic: null, d: "", say: "", eff: [], effG: null, when: "any", slot: "", left: 1, unit: "turn", stack: 10, noSell: false, buy: null, sell: null, give: true, ...o });
const ITEMS = [
  item("candy", "사탕", { buy: 2, sell: 1 }),
  item("band", "붕대", { buy: 15, sell: 5 }),
  item("rot", "썩은 통조림", { sell: 1 }),
  item("ledger", "장부", { cat: "c4", buy: 9, sell: 9 }),
  item("lock", "봉인 상자", { buy: 40, noSell: true }),
  item("pick", "곡괭이", { cat: "c2", buy: 30, sell: 10 }),
];
const GRAN = readMpc("gran", "상인 할머니", {
  d: "매점 할머니", place: "pl-market", cShop: true, cGift: true, loveOn: true,
  stages: [{ id: "s1", n: "낯섦", a: 0 }, { id: "s2", n: "단골", a: 20 }, { id: "s3", n: "손주 같음", a: 60 }],
  adj: [{ s: "s2", v: -10 }, { s: "s3", v: -20 }],
  likes: [{ i: "candy", v: 10 }, { i: "cat:c2", v: 3 }], hates: [{ i: "rot", v: 5 }], other: 1,
  lines: [{ w: "always", t: "어서 와." }, { w: "st:s2", t: "단골 왔네!" }, { w: "tz:1", t: "밤엔 위험해." }, { w: "st:nope", t: "버려지는 줄" }],
  sell: [{ i: "band", p: "", k: "inf", n: 1 }, { i: "candy", p: "3", k: "n", n: 3 }, { i: "cat:c1", p: "", k: "day", n: 2 }, { i: "band", p: "99", k: "inf", n: 1 }],
  buy: [{ i: "band", p: "" }, { i: "cat:c1", p: "" }, { i: "ledger", p: "5" }, { i: "lock", p: "1" }],
});
const GUARD = readMpc("guard", "경비원", { place: "", cGift: true, loveOn: true, stages: [{ id: "a", n: "낯섦", a: 0 }, { id: "b", n: "말동무", a: 40 }], conds: [{ what: "tz", name: "1", st: "", cmp: "eq", val: 0 }, { what: "coin", name: "", st: "", cmp: "ge", val: 1 }] });
const MPCS = [GRAN, GUARD];
const RULES = { ...RULES_0, stats: [{ id: "s1", n: "힘", d: "" }], traits: [{ id: "t1", n: "흥정", e: "shop_price" as const, u: "p" as const, v: -5 }] };
function kitOf(o: Partial<Kit> = {}): Kit {
  let n = 0;
  return { rules: RULES, item: (id) => ITEMS.find((i) => i.id === id), method: (c) => methodOf(LISTS_0, c), now: NOW, roll: (_a, m) => m, id: () => `id-${++n}`, battle: false, mpc: (id) => MPCS.find((m) => m.id === id), mpcs: MPCS, loveW: true, ...o };
}
const sheet = (id: string, o: Partial<Sheet> = {}): Sheet => ({ id, name: id === "a" ? "하나" : "두리", alive: true, stats: { s1: 3 }, traits: { t1: 0 }, bars: { hp: 50, pol: 0, men: 100 }, money: 100, bag: [], fx: [], held: {}, claims: [], ...o });
const ch = (id: string): BChar => ({ id, name: id === "a" ? "하나" : "두리", owner: `u-${id}`, alive: true, busy: null });
function boardOf(o: Partial<Board> = {}): Board {
  return {
    room: "r1", sysName: "시스템", chars: [ch("a"), ch("b")], sheets: new Map([["a", sheet("a")], ["b", sheet("b")]]),
    flags: { scope: new Map(), names: new Map(), on: new Set() }, coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map(MPCS.map((m) => [m.id, m.n])),
    run: null, roll: ROLL_0, sys: { ...readSys(null), shop: true }, out: newOut(), ...boardBase(), place: "pl-market", dayRules: { ...DAY_RULES_0, tzOn: true, tzN: ["낮", "밤"] }, ...o,
  };
}
const entry = (blocks: unknown[], o: { name?: string; kind?: string; d?: Record<string, unknown> } = {}): Entry =>
  readEntry({ id: "e1", place_id: null, name: o.name ?? "말 걸기", kind: o.kind ?? "mpc", ord: 1, rev: 1, data: { ...(o.d ?? {}), blocks } });
const texts = (b: Board) => b.out.lines.map((l) => (l.scope === "gm" ? `[gm] ${l.text}` : l.scope === "chars" ? `[${l.to.join(",")}] ${l.text}` : l.text));
const fav = (k: string, pick: string, v: number): Effect => ({ k, pick, tg: "me", parts: [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }], min: null, max: null, unit: "n", dur: "now", cond: "none" }) as unknown as Effect;

describe("MPC 읽기(시안 KD.mp 열쇠 그대로)", () => {
  it("범위를 넘는 수는 자르고 · 틀린 줄은 버려요", () => {
    const m = readMpc("m", "가".repeat(40), {
      pm: "many", faces: [{ n: "웃음" }, { n: "" }], stages: Array.from({ length: 12 }, (_, i) => ({ id: `x${i}`, n: `단계${i}`, a: i * 200 })),
      likes: [{ i: "candy", v: 999 }, { i: "bad id!", v: 3 }], other: 99, sell: [{ i: "band", p: 120000, k: "zz", n: 0 }], adj: [{ s: "x1", v: -500 }, { s: "nope", v: 3 }],
      conds: [{ what: "coin", name: "", st: "", cmp: "ge", val: 1 }, { what: "day", name: "", st: "", cmp: "ge", val: 2 }],
    });
    expect(m.n).toBe("가".repeat(MPC.name));
    expect(m.stages.length).toBe(MPC.stages);
    expect(m.stages.at(-1)!.a).toBe(MPC.stageAt.max);
    expect(m.likes).toEqual([{ i: "candy", v: MPC.giftV.max }]);
    expect(m.other).toBe(MPC.other.max);
    expect(m.sell).toEqual([{ i: "band", p: MPC.price.max, k: "inf", n: 1 }]);
    expect(m.adj).toEqual([{ s: "x1", v: MPC.adj.min }]);
    expect(m.faces).toEqual([{ n: "웃음", p: null }]);
    // 캐릭터를 보는 조건은 빠져요(시안 ex)
    expect(m.conds.map((c) => c.what)).toEqual(["day"]);
    expect(m.cTalk).toBe(true);
  });
  it("가격을 비우면 null(아이템의 기본 가격) · 없는 단계를 가리키는 대사는 버려요", () => {
    expect(GRAN.sell[0]!.p).toBeNull();
    expect(GRAN.sell[1]!.p).toBe(3);
    expect(GRAN.lines.map((l) => l.w)).toEqual(["always", "st:s2", "tz:1"]);
  });
  it("세계 설정 › 시스템 › 상점 — 화폐 이름 · 호감도 쓰기(처음 값 켬)", () => {
    expect(LISTS_0.loveW).toBe(true);
    expect(readLists({ loveW: false }).loveW).toBe(false);
    expect(shopOf({ lists: { coin: "금화", loveW: false } })).toEqual({ coin: "금화", loveW: false });
    expect(shopOf(null)).toEqual({ coin: "코인", loveW: true });
  });
});

describe("호감도 · 단계", () => {
  it("단계 = 기준 수치 이상 가운데 가장 높은 것 · 막대는 다음 단계까지", () => {
    expect([0, 19, 20, 59, 60, 999].map((n) => stageAt(GRAN, n))).toEqual([0, 0, 1, 1, 2, 2]);
    expect(stageBar(GRAN, 25)).toEqual({ from: 20, to: 60 });
    expect(stageBar(GRAN, 70)).toEqual({ from: 60, to: null });
    expect(stageAt(readMpc("x", "x", { loveOn: true, stages: [{ id: "a", n: "가", a: 10 }] }), 3)).toBe(-1);
  });
  it("0 ~ 999에서 자르고 · 단계가 바뀌면 오름 / 내림 · 끈 세계 · 끈 MPC는 그대로(Y91)", () => {
    const s = sheet("a");
    const up = moveFavor(s, GRAN, 25, true)!;
    expect([up.s.favor!.gran, up.ch.by, up.ch.stage]).toEqual([25, 25, { from: "낯섦", to: "단골", up: true }]);
    const down = moveFavor(up.s, GRAN, -10, true)!;
    expect([down.s.favor!.gran, down.ch.stage]).toEqual([15, { from: "단골", to: "낯섦", up: false }]);
    expect(moveFavor(sheet("a", { favor: { gran: FAVOR.max } }), GRAN, 5, true)).toBeNull();
    expect(moveFavor(sheet("a"), GRAN, -5, true)).toBeNull();
    expect(moveFavor(s, GRAN, 5, false)).toBeNull();
    expect(moveFavor(s, readMpc("q", "q", {}), 5, true)).toBeNull();
    expect(favorOn(GRAN, undefined)).toBe(true);
  });
  it("호감도 줄 — 숫자는 그 캐릭터에게만 가는 줄로(조사는 받침대로)", () => {
    const got = moveFavor(sheet("a"), GRAN, 25, true)!;
    expect(favorSay(got.ch, GRAN.n, "하나", "like")).toBe('좋아하는 물건 · 상인 할머니 호감도 +25 (25) · 하나 — 상인 할머니와 "단골" 사이로 발전');
    const down = moveFavor(sheet("a", { favor: { gran: 25 } }), GRAN, -10, true)!;
    expect(favorSay(down.ch, "경비원", "하나")).toBe('경비원 호감도 −10 (15) · 하나 — 경비원과의 사이 변화 — "낯섦"');
  });
  it("효과 \"호감도\" — 블록 · 아이템에서 바로 · 방 전체 글에는 숫자가 안 실려요", () => {
    const k = kitOf();
    const got = applyEffects([fav("favor", "gran", 7)], new Map([["a", sheet("a")]]), { me: "a", pick: null, room: ["a"] }, { ctx: "reward", from: "x", ref: null }, k, 0);
    expect(got.all.get("a")!.favor).toEqual({ gran: 7 });
    expect(got.changes).toEqual([{ t: "favor", who: "a", mpc: "gran", by: 7, to: 7, stage: null }]);
    const off = applyEffects([fav("favor", "gran", 7)], new Map([["a", sheet("a")]]), { me: "a", pick: null, room: ["a"] }, { ctx: "reward", from: "x", ref: null }, kitOf({ loveW: false }), 0);
    expect(off.changes).toEqual([]);
  });
  it("조건 \"호감도\"(bond — MPC 번호) · 끈 세계는 0으로 셈 · 모르는 번호는 안 맞음", () => {
    const b = boardOf({ sheets: new Map([["a", sheet("a", { favor: { gran: 30 } })]]) });
    const c = (cmp: "ge" | "le", val: number, name = "gran") => ({ what: "bond" as const, name, st: "" as const, cmp, val });
    expect(check1(c("ge", 20), condCtx(b, kitOf(), "a"))).toBe(true);
    expect(check1(c("ge", 31), condCtx(b, kitOf(), "a"))).toBe(false);
    expect(check1(c("le", 0), condCtx(b, kitOf({ loveW: false }), "a"))).toBe(true);
    expect(check1(c("ge", 0, "someone"), condCtx(b, kitOf(), "a"))).toBe(false);
  });
});

describe("선물 셈", () => {
  it("좋아하는 → 싫어하는 → 그 밖 · 아이템 줄이 분류 줄보다 먼저", () => {
    expect(giftOf(GRAN, ITEMS[0]!)).toEqual({ by: 10, kind: "like" });
    expect(giftOf(GRAN, ITEMS[2]!)).toEqual({ by: -5, kind: "hate" });
    expect(giftOf(GRAN, ITEMS[5]!)).toEqual({ by: 3, kind: "like" });
    expect(giftOf(GRAN, ITEMS[1]!)).toEqual({ by: 1, kind: "other" });
    const both = readMpc("x", "x", { likes: [{ i: "cat:c1", v: 4 }], hates: [{ i: "candy", v: 2 }] });
    expect(giftOf(both, ITEMS[0]!)).toEqual({ by: -2, kind: "hate" });
  });
});

describe("상점 셈", () => {
  const k = kitOf();
  it("파는 물건 — 아이템 줄 먼저 · 같은 아이템은 처음 줄만 · 분류 펼치기에서 '팔 수 없음' 빠짐 · 가격 없으면 빠짐", () => {
    const got = sellLines(GRAN, ITEMS);
    expect(got.map((l) => [l.item, l.base, l.k, l.n])).toEqual([["band", 15, "inf", 1], ["candy", 3, "n", 3]]);
    // 분류 줄만 있으면 "팔 수 없음"(봉인 상자)이 빠지고 · 살 때 가격이 없는 썩은 통조림도 빠져요
    expect(sellLines(readMpc("x", "x", { sell: [{ i: "cat:c1", p: "", k: "day", n: 2 }] }), ITEMS).map((l) => l.item)).toEqual(["candy", "band"]);
  });
  it("사는 물건 — 팔 수 없음 · 중요 아이템은 늘 빠짐(Y88) · 가격을 비우면 '팔 때' 가격", () => {
    expect(buyLines(GRAN, ITEMS, k).map((l) => [l.item, l.base])).toEqual([["band", 5], ["candy", 1], ["rot", 1]]);
  });
  it("가격 보정은 살 때만 — 단계 % + 효과 · 특성(흥정) · −90 ~ +900에서 자름", () => {
    expect(pctOf(GRAN, sheet("a"), k)).toBe(0);
    expect(pctOf(GRAN, sheet("a", { favor: { gran: 25 } }), k)).toBe(-10);
    expect(pctOf(GRAN, sheet("a", { favor: { gran: 25 }, traits: { t1: 2 } }), k)).toBe(-20);
    expect(pctOf(GRAN, sheet("a", { favor: { gran: 25 } }), kitOf({ loveW: false }))).toBe(0);
    expect(pctOf(GRAN, sheet("a", { traits: { t1: 100 } }), k)).toBe(SHOP.pct.min);
    expect([unitPrice(15, -10), unitPrice(3, -20), unitPrice(7, -90), unitPrice(0, 50)]).toEqual([14, 2, 1, 0]);
  });
});

describe("나타나 있나 · 대사 · 진입 잇기", () => {
  it("있는 곳이 다르면 없음 · 비우면 어디서나 · 조건은 캐릭터 없이(시간대 · 화폐는 캐릭터 조건이라 빠짐)", () => {
    const k = kitOf();
    expect(mpcHere(GRAN, condCtx(boardOf(), k, null))).toBe(true);
    expect(mpcHere(GRAN, condCtx(boardOf({ place: "pl-other" }), k, null))).toBe(false);
    expect(mpcHere(GUARD, condCtx(boardOf({ place: "pl-other", tz: 0 }), k, null))).toBe(false);
    expect(mpcHere(GUARD, condCtx(boardOf({ place: "pl-other", tz: 1 }), k, null))).toBe(true);
  });
  it("대사 — 지금 단계 + 이 방의 시간대가 앞 · 평소는 늘 뒤에 섞임 · 다른 단계와 시간대는 안 섞임", () => {
    const say = (...a: Parameters<typeof linesNow>) => linesNow(...a).map((l) => l.t);
    expect(say(GRAN, 0, 0, true)).toEqual(["어서 와."]);
    expect(say(GRAN, 25, 0, true)).toEqual(["단골 왔네!", "어서 와."]);
    expect(say(GRAN, 25, 1, true)).toEqual(["단골 왔네!", "밤엔 위험해.", "어서 와."]);
    expect(say(GRAN, 25, null, false)).toEqual(["어서 와."]);
  });
  it("표정과 반응 — 대사마다 그 표정의 그림(없으면 안 실음) · 사고판 뒤 · 선물한 뒤의 대사는 평소 대사에 안 섞여요", () => {
    const fit = { shape: "sq", crop: { zoom: 150, x: 20, y: 50 } };
    const m = readMpc("m", "상인", {
      pm: "many", pic: "f-0", faces: [{ n: "웃음", p: "f-1", p_fit: fit }, { n: "빈 표정", p: null }],
      lines: [{ w: "always", t: "어서 와", face: "웃음" }, { w: "always", t: "음", face: "빈 표정" }, { w: "always", t: "흠", face: "없는 표정" }, { w: "buy", t: "고마워", face: "웃음" }, { w: "hate", t: "이건 좀" }, { w: "hate", t: "됐어" }, { w: "nope", t: "버려지는 줄" }],
    });
    expect(linesNow(m, 0, null, true)).toEqual([{ t: "어서 와", pic: "f-1", fit }, { t: "음", pic: "f-0" }, { t: "흠", pic: "f-0" }]);
    expect(reactOf(m, "buy")).toEqual({ t: "고마워", pic: "f-1", fit });
    expect([reactOf(m, "hate", () => 0), reactOf(m, "hate", () => 0.99), reactOf(m, "like")]).toEqual([{ t: "이건 좀" }, { t: "됐어" }, null]);
    // 표정을 안 쓰는 MPC면 적어 둔 표정 이름은 안 읽어요
    expect(readMpc("m", "상인", { pm: "one", pic: "f-0", lines: [{ w: "always", t: "a", face: "웃음" }] }).lines).toEqual([{ w: "always", t: "a", face: "" }]);
  });
  it("진입과 MPC — 상점 진입 = 열 상점 · MPC 진입 = 이름이 같은 MPC, 아니면 블록에 처음 나오는 MPC", () => {
    expect(entryMpc(entry([], { kind: "shop", d: { open: "gran" } }), MPCS)).toBe("gran");
    expect(entryMpc(entry([], { name: "경비원" }), MPCS)).toBe("guard");
    expect(entryMpc(entry([{ id: "c", t: "cond", v: { what: "day", cmp: "ge", val: 1 }, br: [{ k: "yes", ch: [{ id: "g", t: "gift", v: { mpc: "guard" } }] }] }]), MPCS)).toBe("guard");
    expect(entryMpc(entry([{ id: "t", t: "text", v: { body: "안녕", who: "mpc", mpc: "gran" } }]), MPCS)).toBe("gran");
    expect(entryMpc(entry([], { kind: "act" }), MPCS)).toBe("");
  });
});

describe("[상점 열기] · [선물 받기] · 진입 종류 \"상점\"", () => {
  it("카드를 남기고 흐름은 이어져요 — 카드에는 겉만(호감도 · 가격 0)", () => {
    const b = boardOf();
    const got = press(b, kitOf(), entry([{ id: "s", t: "shop", v: { shop: "gran", tab: "sell" } }, { id: "t", t: "text", v: { body: "다음 줄" } }]), "a");
    expect(got.ok).toBe(true);
    const card = b.out.lines.find((l) => l.kind === "mpc")!;
    expect(readFlow("mpc", card.card)).toEqual({ v: 1, t: "mpc", mpc: "gran", name: "상인 할머니", what: "shop", tab: "sell", by: "a" });
    expect(card.text).toBe("[상점] 상인 할머니의 상점");
    expect(texts(b).at(-1)).toBe("다음 줄");
    expect(b.run).toBeNull();
  });
  it("못 여는 때는 GM 한 줄만 — 목록에 없음 · 상점 끔 · 선물 끔 · 그 장소에 없음", () => {
    const run = (blocks: unknown[], o: Partial<Board> = {}, k = kitOf()) => {
      const b = boardOf(o);
      press(b, k, entry(blocks, { kind: "act" }), "a");
      return texts(b).filter((t) => t.startsWith("[gm]"));
    };
    expect(run([{ id: "s", t: "shop", v: { shop: "nobody" } }])).toEqual(["[gm] 목록에 없는 MPC — 창 열기 건너뜀"]);
    expect(run([{ id: "s", t: "shop", v: { shop: "gran" } }], { sys: { ...readSys(null), shop: false } })[0]).toContain("상점 꺼짐");
    expect(run([{ id: "s", t: "gift", v: { mpc: "gran" } }], {}, kitOf({ loveW: false }))[0]).toContain("선물 꺼짐");
    expect(run([{ id: "s", t: "shop", v: { shop: "gran" } }], { place: "pl-other" })[0]).toContain("지금 이 장소에 없음");
  });
  it("진입 종류 \"상점\" — 블록이 끝나면 그 상점 카드(사기 탭)", () => {
    const b = boardOf();
    press(b, kitOf(), entry([{ id: "t", t: "text", v: { body: "할머니가 손짓한다." } }], { kind: "shop", d: { open: "gran" } }), "a");
    expect(texts(b).slice(-2)).toEqual(["할머니가 손짓한다.", "[상점] 상인 할머니의 상점"]);
  });
  it("MPC가 안 나타나 있으면 진입이 안 보이고 · 누르기는 없는 진입과 같은 답(Y92) — GM 모드는 그대로", () => {
    const e = entry([{ id: "g", t: "gift", v: { mpc: "guard" } }], { name: "경비원" });
    const k = kitOf();
    const day = boardOf({ place: "pl-x", tz: 0 });
    expect(chipsFor(day, k, [e], "a")).toEqual([]);
    expect(press(day, k, e, "a")).toEqual({ ok: false, why: "entry_gone" });
    expect(press(boardOf({ place: "pl-x", tz: 0 }), k, e, null).ok).toBe(true);
    const night = boardOf({ place: "pl-x", tz: 1 });
    expect(chipsFor(night, k, [e], "a").map((c) => c.name)).toEqual(["경비원"]);
  });
  it("[효과: 호감도] — 그 캐릭터에게만 가는 줄 · 끈 MPC면 GM 한 줄(Y91)", () => {
    const b = boardOf();
    press(b, kitOf(), entry([{ id: "f", t: "effect", v: { list: [fav("favor", "gran", 25)], who: "presser" } }], { kind: "act" }), "a");
    expect(texts(b).filter((t) => t.includes("호감도"))).toEqual(['[a] 상인 할머니 호감도 +25 (25) · 하나 — 상인 할머니와 "단골" 사이로 발전']);
    expect(b.sheets.get("a")!.favor).toEqual({ gran: 25 });
    const off = boardOf();
    press(off, kitOf({ loveW: false }), entry([{ id: "f", t: "effect", v: { list: [fav("favor", "gran", 5)], who: "presser" } }], { kind: "act" }), "a");
    expect(texts(off).filter((t) => t.startsWith("[gm]"))).toEqual(["[gm] 상인 할머니의 호감도를 쓰지 않는 세계 · MPC — 호감도 변화 없음"]);
  });
  it("MPC가 말하는 글 — 이름이 제대로", () => {
    const b = boardOf();
    press(b, kitOf(), entry([{ id: "t", t: "text", v: { body: "어서 와.", who: "mpc", mpc: "gran" } }], { kind: "act" }), "a");
    const l = b.out.lines.find((x) => x.kind === "acct")!;
    expect([l.by, l.name]).toEqual(["mpc", "상인 할머니"]);
  });
});

