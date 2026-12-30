import { describe, expect, it } from "vitest";
import { dropItem, equipItem, freeOf, useItem } from "@/lib/world/engine/bag";
import { dropClaims, giveTo, grant, pick, swap, takeClaim } from "@/lib/world/engine/trade";
import type { ItemDef, Kit, Sheet } from "@/lib/world/engine/types";
import { LISTS_0, methodOf } from "@/lib/world/items";
import { RULES_0, type CharRules } from "@/lib/world/rules";
import { readTrade, restTrade } from "@/lib/world/trade";

/** 주기 · 교환 · 받을 것의 셈(W3-②) — DB 없이. 진짜 문으로 하는 일은 tests/db/world-trade.test.ts */
const NOW = Date.UTC(2026, 11, 1);
const RULES: CharRules = { ...RULES_0, bag: 3 };
const item = (id: string, o: Partial<ItemDef> = {}): ItemDef => ({ id, n: id, cat: "c1", rar: "r1", pic: null, d: "", say: "", eff: [], effG: null, when: "any", slot: "", left: 5, unit: "turn", stack: 10, noSell: false, buy: null, sell: null, give: true, ...o });
const ITEMS = [item("band"), item("water"), item("pipe", { cat: "c2", stack: 1, slot: "e1" }), item("seal", { give: false }), item("stone", { stack: 1 })];
function kitOf(rules = RULES): Kit {
  let n = 0;
  return { rules, item: (id) => ITEMS.find((i) => i.id === id), method: (c) => methodOf(LISTS_0, c), now: NOW, roll: (a) => a, id: () => `id-${++n}`, battle: false };
}
const sheet = (id: string, o: Partial<Sheet> = {}): Sheet => ({ id, name: id, alive: true, stats: { s1: 5, s2: 5, s3: 5, s4: 5 }, traits: { t1: 1, t2: 1, t3: 1 }, bars: { hp: 50, pol: 0, men: 50 }, money: 0, bag: [], fx: [], held: {}, claims: [], ...o });
const row = (id: string, it: string, o: object = {}) => ({ id, item: it, grade: null, n: 1, left: null, until: null, slot: null, at: 0, ord: 1, ...o });
const count = (s: Sheet, it: string) => s.bag.filter((b) => b.item === it).reduce((a, b) => a + b.n, 0);

describe("주기", () => {
  it("받는 쪽 가방에 다 들어가야 해요 · 같은 물건은 겹쳐요 · 남은 횟수는 따라가요", () => {
    const a = sheet("a", { bag: [row("r1", "band", { n: 5 }), row("r2", "pipe", { left: 2, ord: 2 })] });
    const b = sheet("b", { bag: [row("x1", "band", { n: 8 })] });
    const got = giveTo(a, b, "r1", 4, kitOf());
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect([count(got.from, "band"), got.to.bag.map((r) => r.n)]).toEqual([1, [10, 2]]);
    const pipe = giveTo(a, b, "r2", 1, kitOf());
    expect(pipe.ok && pipe.to.bag.find((r) => r.item === "pipe")!.left, "반쯤 쓴 장비는 남은 2를 들고 따로 한 칸").toBe(2);
    // 받는 쪽이 가득(3칸)
    const full = sheet("b", { bag: [row("y1", "stone"), row("y2", "stone", { ord: 2 }), row("y3", "stone", { ord: 3 })] });
    expect(giveTo(a, full, "r1", 1, kitOf())).toEqual({ ok: false, why: "to_full" });
    expect(giveTo(a, a, "r1", 1, kitOf())).toEqual({ ok: false, why: "item_gone" });
    expect(giveTo(a, b, "r1", 6, kitOf()), "가진 것보다 많이").toEqual({ ok: false, why: "item_gone" });
  });

  it("장착 중 · 주고받기를 끈 것 · 교환에 잠긴 개수는 못 건네요", () => {
    const a = sheet("a", { bag: [row("r1", "pipe", { slot: "e1" }), row("r2", "seal", { ord: 2 }), row("r3", "band", { n: 5, ord: 3 })], held: { r3: 3 } });
    const b = sheet("b");
    expect(giveTo(a, b, "r1", 1, kitOf())).toEqual({ ok: false, why: "item_gone" });
    expect(giveTo(a, b, "r2", 1, kitOf())).toEqual({ ok: false, why: "item_nogive" });
    expect(giveTo(a, b, "r3", 3, kitOf())).toEqual({ ok: false, why: "item_held" });
    expect(giveTo(a, b, "r3", 2, kitOf()).ok, "잠기지 않은 둘은 돼요").toBe(true);
  });
});

describe("교환에 잠긴 개수", () => {
  it("쓰기 · 장착 · 버리기는 잠기지 않은 만큼만", () => {
    const a = sheet("a", { bag: [row("r1", "band", { n: 2 }), row("r2", "pipe", { ord: 2 })], held: { r1: 2, r2: 1 } });
    expect(freeOf(a, "r1")).toBe(0);
    expect(useItem(new Map([["a", a]]), { me: "a", pick: null, room: ["a"] }, "r1", kitOf(), NOW + 3_600_000)).toMatchObject({ ok: false, why: "item_held" });
    expect(equipItem(a, "r2", null, kitOf())).toMatchObject({ ok: false, why: "item_held" });
    expect(dropItem(a, "r1", 1, kitOf())).toMatchObject({ ok: false, why: "item_held" });
    const one = { ...a, held: { r1: 1 } };
    expect(dropItem(one, "r1", 1, kitOf()).ok).toBe(true);
    expect(dropItem(one, "r1", 2, kitOf())).toMatchObject({ ok: false, why: "item_held" });
  });
});

describe("교환", () => {
  it("양쪽을 한 번에 · 빠지는 칸을 셈에 넣어요", () => {
    // 둘 다 가방이 가득(3칸)이어도 한 칸씩 맞바꾸면 돼요
    const a = sheet("a", { bag: [row("a1", "stone"), row("a2", "stone", { ord: 2 }), row("a3", "band", { ord: 3 })] });
    const b = sheet("b", { bag: [row("b1", "stone"), row("b2", "stone", { ord: 2 }), row("b3", "water", { n: 4, ord: 3 })] });
    const got = swap(a, "a3", 1, b, { row: "b3", n: 4 }, kitOf());
    expect(got.ok).toBe(true);
    if (!got.ok) return;
    expect([count(got.a, "water"), count(got.a, "band"), count(got.b, "band"), count(got.b, "water")]).toEqual([4, 0, 1, 0]);
    // 반만 주면 b의 물 줄이 남아 자리가 없어요 = 받는 쪽(b) 탓
    expect(swap(a, "a3", 1, b, { row: "b3", n: 2 }, kitOf())).toEqual({ ok: false, why: "to_full" });
    // a가 덜 비우면 거는 쪽(a) 탓
    const a2 = sheet("a", { bag: [row("a1", "stone"), row("a2", "stone", { ord: 2 }), row("a3", "band", { n: 3, ord: 3 })] });
    const b2 = sheet("b", { bag: [row("b1", "stone"), row("b2", "stone", { ord: 2 })] });
    expect(swap(a2, "a3", 1, b2, { row: "b2", n: 1 }, kitOf())).toEqual({ ok: false, why: "no_room" });
    expect(swap(a, "a3", 1, b, { row: "b3", n: 9 }, kitOf()), "돌려줄 것이 모자람").toEqual({ ok: false, why: "item_gone" });
  });

  it("돌려주는 물건도 주고받기 · 잠김을 봐요 · 아무것도 안 주는 교환도 돼요", () => {
    const a = sheet("a", { bag: [row("a1", "band", { n: 2 })] });
    const b = sheet("b", { bag: [row("b1", "seal"), row("b2", "water", { n: 2, ord: 2 })], held: { b2: 2 } });
    expect(swap(a, "a1", 1, b, { row: "b1", n: 1 }, kitOf())).toEqual({ ok: false, why: "item_nogive" });
    expect(swap(a, "a1", 1, b, { row: "b2", n: 1 }, kitOf())).toEqual({ ok: false, why: "item_held" });
    const gift = swap(a, "a1", 2, b, null, kitOf());
    expect(gift.ok && [gift.got, count(gift.a, "band"), count(gift.b, "band")]).toEqual([null, 0, 2]);
  });

  it("pick은 원래 벌을 안 건드려요", () => {
    const a = sheet("a", { bag: [row("a1", "band", { n: 2 })] });
    const got = pick(a, "a1", 1, kitOf());
    expect([got.ok, a.bag[0]!.n]).toEqual([true, 2]);
  });
});

describe("받을 것", () => {
  it("엔진이 주면 들어가는 만큼 가방에 · 나머지는 받을 것에", () => {
    const s = sheet("a", { bag: [row("a1", "stone"), row("a2", "band", { n: 7, ord: 2 })] });
    const g = grant(s, ITEMS[0]!, 15, kitOf(), "lab");
    // band: 덜 찬 줄에 3 + 빈 한 칸에 10 = 13 · 남은 2는 받을 것
    expect([count(g.s, "band"), g.kept, g.s.claims.map((c) => [c.item, c.n, c.src])]).toEqual([20, 2, [["band", 2, "lab"]]]);
    const more = grant(g.s, ITEMS[1]!, 3, kitOf(), "lab");
    expect([more.kept, more.s.claims.length]).toEqual([3, 2]);
  });

  it("[받기]는 다 들어가야 · [버리기]는 지워요 · 없는 것은 없다고", () => {
    const s = sheet("a", { bag: [row("a1", "stone"), row("a2", "stone", { ord: 2 }), row("a3", "stone", { ord: 3 })], claims: [{ id: "c1", item: "band", grade: null, n: 2, src: "lab", ord: 1 }] });
    expect(takeClaim(s, "c1", kitOf())).toEqual({ ok: false, why: "no_room" });
    const roomy = { ...s, bag: s.bag.slice(1) };
    const got = takeClaim(roomy, "c1", kitOf());
    expect(got.ok && [count(got.s, "band"), got.s.claims]).toEqual([2, []]);
    expect(takeClaim(s, "no", kitOf())).toEqual({ ok: false, why: "item_gone" });
    expect(dropClaims(s, ["c1"])).toEqual({ ok: true, s: { ...s, claims: [] } });
    expect(dropClaims(s, ["c1", "no"])).toEqual({ ok: false, why: "item_gone" });
  });
});

describe("교환 카드", () => {
  const card = { v: 1, id: "t1", st: "wait", from: { id: "a", n: "하나" }, to: { id: "b", n: "두울" }, item: "붕대", n: 2, want: "", got: null };
  it("모양이 맞아야 읽고 · 복원하면 기다리던 것은 저절로 취소", () => {
    expect(readTrade(card)).toEqual(card);
    for (const bad of [null, { ...card, v: 2 }, { ...card, st: "x" }, { ...card, n: 0 }, { ...card, from: null }, { ...card, want: 5 }]) expect(readTrade(bad), JSON.stringify(bad)).toBeNull();
    expect(restTrade(card)).toMatchObject({ st: "void" });
    expect(restTrade({ ...card, st: "ok", got: { item: "물", n: 1 } })).toMatchObject({ st: "ok", got: { item: "물", n: 1 } });
  });
});
